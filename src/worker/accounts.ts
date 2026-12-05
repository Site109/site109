import { normalizedUsername, validPassword } from '../account-contract';
import type { AccountError, AccountResponse } from '../account-contract';

interface Env {
  ACCOUNTS_DB: D1Database;
  AUTH_LIMIT: RateLimit;
  PASSWORD_PEPPER: string;
  ASSETS: Fetcher;
}

interface Credentials {
  id: string;
  username: string;
  salt: string;
  password_hash: string;
}

const cookieName = '__Host-site109_session';
const sessionAge = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function unhex(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(value.match(/../g) ?? [], byte => parseInt(byte, 16));
}

function reply(body: AccountResponse, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  return Response.json(body, { status, headers: responseHeaders });
}

function failure(error: AccountError, status: number, headers?: HeadersInit): Response {
  return reply({ error }, status, headers);
}

function cookie(token: string, age: number): string {
  return `${cookieName}=${token}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
}

async function tokenHash(token: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(token))));
}

function sessionToken(request: Request): string | undefined {
  return request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-site109_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

async function passwordHash(password: string, salt: Uint8Array<ArrayBuffer>, pepper: string) {
  if (!pepper) throw new Error('Missing password pepper');
  const key = await crypto.subtle.importKey('raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const keyed = await crypto.subtle.sign('HMAC', key, encoder.encode(password));
  const input = await crypto.subtle.importKey('raw', keyed, 'PBKDF2', false, ['deriveBits']);
  // Workers caps a PBKDF2 operation at 100,000 iterations. The keyed step uses a secret outside D1.
  const digest = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, input, 256);
  return new Uint8Array(digest);
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (request.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json' || !request.body) return null;
  const body = new Uint8Array(2048);
  const reader = request.body.getReader();
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > body.length) { await reader.cancel(); return null; }
      body.set(value, length);
      length += value.length;
    }
    const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(body.subarray(0, length)));
    return input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function currentAccount(request: Request, db: D1Database): Promise<Response> {
  const token = sessionToken(request);
  if (!token) return reply({ username: null });
  const account = await db.prepare(`
    SELECT u.username FROM account_sessions s JOIN account_users u ON u.id = s.user_id
    WHERE s.token_hash = ?1 AND s.expires_at > ?2
  `).bind(await tokenHash(token), Date.now()).first<{ username: string }>();
  return reply({ username: account?.username ?? null });
}

async function authenticate(request: Request, env: Env): Promise<Response> {
  if (request.headers.get('Origin') !== new URL(request.url).origin) return failure('invalid_request', 403);
  const body = await readBody(request);
  const db = env.ACCOUNTS_DB;
  if (body?.action === 'logout') {
    const token = sessionToken(request);
    if (token) await db.prepare('DELETE FROM account_sessions WHERE token_hash = ?1').bind(await tokenHash(token)).run();
    return reply({ username: null }, 200, { 'Set-Cookie': cookie('', 0) });
  }
  if (body?.action !== 'register' && body?.action !== 'login') return failure('invalid_request', 400);
  const register = body.action === 'register';
  const username = typeof body.username === 'string' ? normalizedUsername(body.username) : null;
  const password = body.password;
  if (!username) return failure(register ? 'invalid_username' : 'invalid_credentials', register ? 400 : 401);
  if (typeof password !== 'string' || !validPassword(password)) return failure(register ? 'invalid_password' : 'invalid_credentials', register ? 400 : 401);

  const nameKey = username.toLowerCase();
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const capacity = await Promise.all([env.AUTH_LIMIT.limit({ key: 'ip:' + ip }), env.AUTH_LIMIT.limit({ key: 'name:' + nameKey })]);
  if (capacity.some(entry => !entry.success)) return failure('rate_limited', 429, { 'Retry-After': '60' });

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenKey = await tokenHash(token), now = Date.now();
  const insertSession = db.prepare(`
    INSERT INTO account_sessions (token_hash, user_id, expires_at)
    SELECT ?1, id, ?2 FROM account_users WHERE id = ?3
  `);
  let name = username;
  if (register) {
    const userId = crypto.randomUUID();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await passwordHash(password, salt, env.PASSWORD_PEPPER);
    const [user] = await db.batch([
      db.prepare(`
        INSERT INTO account_users (id, username, username_key, salt, password_hash)
        VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (username_key) DO NOTHING
      `).bind(userId, username, nameKey, hex(salt), hex(hash)),
      insertSession.bind(tokenKey, now + sessionAge * 1000, userId),
    ]);
    if (!user.meta.changes) return failure('username_taken', 409);
  } else {
    const account = await db.prepare('SELECT id, username, salt, password_hash FROM account_users WHERE username_key = ?1')
      .bind(nameKey).first<Credentials>();
    const actual = await passwordHash(password, account ? unhex(account.salt) : new Uint8Array(16), env.PASSWORD_PEPPER);
    const correct = crypto.subtle.timingSafeEqual(actual, account ? unhex(account.password_hash) : new Uint8Array(32));
    if (!account || !correct) return failure('invalid_credentials', 401);
    await db.batch([
      insertSession.bind(tokenKey, now + sessionAge * 1000, account.id),
      db.prepare(`DELETE FROM account_sessions WHERE token_hash IN (
        SELECT token_hash FROM account_sessions WHERE expires_at <= ?1 ORDER BY expires_at LIMIT 100
      )`).bind(now),
    ]);
    name = account.username;
  }
  return reply({ username: name }, register ? 201 : 200, { 'Set-Cookie': cookie(token, sessionAge) });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (path !== '/api/account') return failure('invalid_request', 404);
    try {
      if (request.method === 'GET') return await currentAccount(request, env.ACCOUNTS_DB);
      if (request.method === 'POST') return await authenticate(request, env);
      return failure('invalid_request', 405, { Allow: 'GET, POST' });
    } catch {
      return failure('unavailable', 503);
    }
  },
} satisfies ExportedHandler<Env>;
