import type {
  AccountError,
  AnnouncementItem,
  AnnouncementLevel,
  AnnouncementsResponse,
} from '../account-contract';
import { sendWebPush } from './web-push';

export interface PushEnv {
  ACCOUNTS_DB: D1Database;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  PUSH_ADMIN_SECRET?: string;
}

export interface NoticeDeps {
  readBody: (request: Request, maxBytes?: number) => Promise<Record<string, unknown> | null>;
  sessionUser: (request: Request, db: D1Database) => Promise<{ id: string } | null>;
  failure: (error: AccountError, status: number, headers?: HeadersInit) => Response;
}

interface AnnouncementRow {
  id: string;
  level: AnnouncementLevel;
  pinned: number;
  title_en: string;
  title_zh: string;
  body_en: string;
  body_zh: string;
  ends_at: number | null;
  published_at: number;
}

interface PushSubRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: string;
}

const ANNOUNCEMENT_LEVELS = new Set<AnnouncementLevel>(['info', 'event', 'maintenance', 'urgent']);
const encoder = new TextEncoder();

export async function getAnnouncements(db: D1Database): Promise<Response> {
  const now = Date.now();
  const rows = await db.prepare(
    `SELECT id, level, pinned, title_en, title_zh, body_en, body_zh, ends_at, published_at
     FROM announcements
     WHERE starts_at <= ?1 AND (ends_at IS NULL OR ends_at > ?1)
     ORDER BY pinned DESC, published_at DESC
     LIMIT 20`,
  ).bind(now).all<AnnouncementRow>();
  const items: AnnouncementItem[] = (rows.results || []).map(row => ({
    id: String(row.id),
    level: ANNOUNCEMENT_LEVELS.has(row.level) ? row.level : 'info',
    pinned: Boolean(row.pinned),
    title: { en: String(row.title_en), zh: String(row.title_zh) },
    body: { en: String(row.body_en), zh: String(row.body_zh) },
    publishedAt: Number(row.published_at),
    endsAt: row.ends_at == null ? null : Number(row.ends_at),
  }));
  const payload: AnnouncementsResponse = { items, serverTime: now };
  return Response.json(payload, {
    headers: {
      'Cache-Control': 'public, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function isSafePushEndpoint(endpoint: string): boolean {
  if (typeof endpoint !== 'string' || endpoint.length < 16 || endpoint.length > 1024) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function getPushKey(env: PushEnv): Response {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() || '';
  if (!publicKey || !env.VAPID_PRIVATE_KEY?.trim()) {
    return Response.json({ enabled: false, publicKey: null }, {
      headers: { 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  return Response.json({ enabled: true, publicKey }, {
    headers: { 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' },
  });
}

export async function subscribePush(request: Request, env: PushEnv, deps: NoticeDeps): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return deps.failure('invalid_request', 403);
  const body = await deps.readBody(request, 2048);
  const keys = body && typeof body.keys === 'object' && body.keys !== null ? body.keys as Record<string, unknown> : null;
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
  const p256dh = typeof keys?.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = typeof keys?.auth === 'string' ? keys.auth.trim() : '';
  const lang = body?.lang === 'en' ? 'en' : 'zh';
  if (!isSafePushEndpoint(endpoint) || p256dh.length < 40 || p256dh.length > 200 || auth.length < 16 || auth.length > 100) {
    return deps.failure('invalid_request', 400);
  }
  const user = await deps.sessionUser(request, env.ACCOUNTS_DB).catch(() => null);
  const now = Date.now();
  await env.ACCOUNTS_DB.prepare(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, lang, user_id, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
     ON CONFLICT(endpoint) DO UPDATE SET
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       lang = excluded.lang,
       user_id = COALESCE(excluded.user_id, push_subscriptions.user_id),
       updated_at = excluded.updated_at`,
  ).bind(endpoint, p256dh, auth, lang, user?.id ?? null, now).run();
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function unsubscribePush(request: Request, env: PushEnv, deps: Pick<NoticeDeps, 'readBody' | 'failure'>): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return deps.failure('invalid_request', 403);
  const body = await deps.readBody(request, 2048);
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
  if (!isSafePushEndpoint(endpoint)) return deps.failure('invalid_request', 400);
  await env.ACCOUNTS_DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(endpoint).run();
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function sendPushBroadcast(request: Request, env: PushEnv, deps: Pick<NoticeDeps, 'readBody' | 'failure'>): Promise<Response> {
  const adminSecret = env.PUSH_ADMIN_SECRET?.trim() || '';
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() || '';
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() || '';
  const subject = env.VAPID_SUBJECT?.trim() || 'mailto:daum12569@gmail.com';
  if (!adminSecret || !publicKey || !privateKey) return deps.failure('unavailable', 503);

  const authHeader = request.headers.get('Authorization') || '';
  const expected = `Bearer ${adminSecret}`;
  const a = encoder.encode(authHeader);
  const b = encoder.encode(expected);
  const equal = a.length === b.length && timingSafeEqualBytes(a, b);
  if (!equal) return deps.failure('unauthorized', 401);

  const body = await deps.readBody(request, 4096);
  const titleZh = typeof body?.titleZh === 'string' ? body.titleZh.trim().slice(0, 120) : '';
  const titleEn = typeof body?.titleEn === 'string' ? body.titleEn.trim().slice(0, 120) : titleZh;
  const bodyZh = typeof body?.bodyZh === 'string' ? body.bodyZh.trim().slice(0, 400) : '';
  const bodyEn = typeof body?.bodyEn === 'string' ? body.bodyEn.trim().slice(0, 400) : bodyZh;
  const url = typeof body?.url === 'string' && body.url.startsWith('/') ? body.url.slice(0, 200) : '/';
  const tag = typeof body?.tag === 'string' ? body.tag.trim().slice(0, 64) : 'site109-notice';
  if (!titleZh && !titleEn) return deps.failure('invalid_request', 400);

  const rows = await env.ACCOUNTS_DB.prepare(
    'SELECT endpoint, p256dh, auth, lang FROM push_subscriptions ORDER BY updated_at DESC LIMIT 500',
  ).all<PushSubRow>();
  const subs = rows.results || [];
  let sent = 0;
  let failed = 0;
  const gone: string[] = [];
  const vapid = { publicKey, privateKey, subject };

  await Promise.all(subs.map(async sub => {
    const isZh = sub.lang === 'zh';
    const payload = JSON.stringify({
      title: isZh ? (titleZh || titleEn) : (titleEn || titleZh),
      body: isZh ? (bodyZh || bodyEn) : (bodyEn || bodyZh),
      url,
      tag,
    });
    try {
      const res = await sendWebPush(sub, payload, vapid);
      if (res.ok) sent++;
      else {
        failed++;
        if (res.gone) gone.push(sub.endpoint);
      }
    } catch {
      failed++;
    }
  }));

  if (gone.length) {
    await Promise.all(gone.map(ep =>
      env.ACCOUNTS_DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(ep).run().catch(() => null),
    ));
  }

  return Response.json({ ok: true, total: subs.length, sent, failed, pruned: gone.length }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
