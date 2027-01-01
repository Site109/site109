// @vitest-environment node
import { timingSafeEqual } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pkg from '../package.json';
import { WEAPONS } from '../src/data';
import worker from '../src/worker/accounts';
import { MockDurableObjectState, SqliteD1Database } from './helpers/worker-env';

if (typeof (crypto.subtle as { timingSafeEqual?: unknown }).timingSafeEqual !== 'function') {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', {
    configurable: true,
    value: (a: ArrayBufferView, b: ArrayBufferView) => timingSafeEqual(
      new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
      new Uint8Array(b.buffer, b.byteOffset, b.byteLength),
    ),
  });
}

function createEnv() {
  const db = new SqliteD1Database();
  const rooms = new Map<string, MockDurableObjectState>();
  const env = {
    ACCOUNTS_DB: db as unknown as D1Database,
    PASSWORD_PEPPER: '0123456789abcdef'.repeat(4),
    AUTH_LIMIT: {
      limit: vi.fn(async () => ({ success: true })),
    } as unknown as RateLimit,
    COOP_ROOM: {
      idFromName(name: string) {
        return { name } as unknown as DurableObjectId;
      },
      get(id: DurableObjectId) {
        const name = (id as unknown as { name: string }).name;
        if (!rooms.has(name)) rooms.set(name, new MockDurableObjectState());
        return {
          fetch: async (req: RequestInfo | URL) => {
            const url = new URL(typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url);
            if (url.pathname === '/lobby/rooms') return Response.json({ ok: true, rooms: [] });
            if (url.pathname === '/meta') return Response.json({ ok: true, code: 'ABCDEF' });
            return new Response('Not found', { status: 404 });
          },
        } as unknown as DurableObjectStub;
      },
    } as unknown as DurableObjectNamespace,
    ASSETS: {
      fetch: vi.fn(async (req: Request) => new Response(`ASSET:${new URL(req.url).pathname}`, { status: 200 })),
    } as unknown as Fetcher,
  };
  return { env, db };
}

function makeCookieHelper() {
  let cookie = '';
  return {
    capture(res: Response) {
      const setCookie = res.headers.get('Set-Cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
    },
    headers(extra: Record<string, string> = {}) {
      return {
        Origin: 'https://site109.click',
        ...(cookie ? { Cookie: cookie } : {}),
        ...extra,
      };
    },
  };
}

describe('Cloudflare Worker (accounts, saves, anticheat run verification, leaderboard & portal)', () => {
  let env: ReturnType<typeof createEnv>['env'];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
    env = createEnv().env;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('serves static assets, portal host routing, coop HTTP routes, and portal stats', async () => {
    const assetRes = await worker.fetch(new Request('https://site109.click/index.html'), env);
    expect(await assetRes.text()).toBe('ASSET:/index.html');

    const portalRes = await worker.fetch(new Request('https://www.site109.click/'), env);
    expect(await portalRes.text()).toBe('ASSET:/portal/');

    const redirRes = await worker.fetch(new Request('https://www.site109.click/play'), env);
    expect(redirRes.status).toBe(302);

    const roomsRes = await worker.fetch(new Request('https://site109.click/api/coop/rooms'), env);
    expect(roomsRes.status).toBe(200);

    const createRes = await worker.fetch(new Request('https://site109.click/api/coop/rooms', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ difficulty: 'euclid', endless: false, isPublic: true }),
    }), env);
    expect(createRes.status).toBe(200);

    const now = Date.now();
    (env.ACCOUNTS_DB as unknown as SqliteD1Database).raw.prepare(
      `INSERT INTO announcements (id, level, pinned, title_en, title_zh, body_en, body_zh, starts_at, ends_at, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('n1', 'urgent', 1, 'Notice', '公告', 'Body', '正文', now - 1000, now + 60_000, now - 500);
    (env.ACCOUNTS_DB as unknown as SqliteD1Database).raw.prepare(
      `INSERT INTO announcements (id, level, pinned, title_en, title_zh, body_en, body_zh, starts_at, ends_at, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('expired', 'info', 0, 'Old', '旧', 'Old', '旧', now - 10_000, now - 1000, now - 5000);
    const annRes = await worker.fetch(new Request('https://site109.click/api/announcements'), env);
    expect(annRes.status).toBe(200);
    const annBody = (await annRes.json()) as { items: Array<{ id: string; pinned: boolean }> };
    expect(annBody.items).toHaveLength(1);
    expect(annBody.items[0].id).toBe('n1');
    expect(annBody.items[0].pinned).toBe(true);

    const statsRes = await worker.fetch(new Request('https://site109.click/api/portal/stats'), env);
    expect(statsRes.status).toBe(200);
    expect((await statsRes.json() as { sorties: number }).sorties).toBe(0);

    // Push endpoints: key disabled -> subscribe -> unsubscribe -> send unauthorized
    const keyOff = await worker.fetch(new Request('https://site109.click/api/push/key'), env);
    expect(await keyOff.json()).toEqual({ enabled: false, publicKey: null });

    const subPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    const subPub = Buffer.from(await crypto.subtle.exportKey('raw', subPair.publicKey) as ArrayBuffer).toString('base64url');
    const subAuth = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
    const subRes = await worker.fetch(new Request('https://site109.click/api/push/subscribe', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/test123456', keys: { p256dh: subPub, auth: subAuth }, lang: 'zh' }),
    }), env);
    expect(subRes.status).toBe(200);

    const vapidPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const pushEnv = {
      ...env,
      VAPID_PUBLIC_KEY: Buffer.from(await crypto.subtle.exportKey('raw', vapidPair.publicKey) as ArrayBuffer).toString('base64url'),
      VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey('jwk', vapidPair.privateKey) as JsonWebKey).d!,
      PUSH_ADMIN_SECRET: 'test-push-secret',
    };
    const keyOn = await worker.fetch(new Request('https://site109.click/api/push/key'), pushEnv);
    expect((await keyOn.json() as { enabled: boolean }).enabled).toBe(true);

    const unauthSend = await worker.fetch(new Request('https://site109.click/api/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titleZh: '测试' }),
    }), pushEnv);
    expect(unauthSend.status).toBe(401);

    const unsubRes = await worker.fetch(new Request('https://site109.click/api/push/subscribe', {
      method: 'DELETE',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/test123456' }),
    }), pushEnv);
    expect(unsubRes.status).toBe(200);
  });

  it('registers, authenticates, syncs cloud save/settings, runs full wave verification and ranks on leaderboard', async () => {
    const session = makeCookieHelper();

    // Register
    const regRes = await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ action: 'register', username: 'Nu7_Tester', password: 'password123' }),
    }), env);
    expect(regRes.status).toBe(201);
    session.capture(regRes);
    const regJson = await regRes.json() as { username: string };
    expect(regJson.username).toBe('Nu7_Tester');

    // Client cannot forge records directly via PUT /api/save (400); only settings & clearing checkpoint are accepted
    const badSave = await worker.fetch(new Request('https://site109.click/api/save', {
      method: 'PUT',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ records: { operation_euclid: 99999 } }),
    }), env);
    expect(badSave.status).toBe(400);

    const putSave = await worker.fetch(new Request('https://site109.click/api/save', {
      method: 'PUT',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        settings: { master: 0.7, music: 0.4, sfx: 0.9, shake: 0.5, difficulty: 1, dmgNums: true, hints: true, rumble: false, cleanHud: false, lang: 'zh' },
      }),
    }), env);
    expect(putSave.status).toBe(200);

    const getSave = await worker.fetch(new Request('https://site109.click/api/save', {
      headers: session.headers(),
    }), env);
    expect((await getSave.json() as { save: { settings: { lang: string } } }).save.settings.lang).toBe('zh');

    // Run lifecycle: /api/run/start -> /api/run/wave -> /api/run/armory -> /api/run/next -> /api/run/resume -> /api/run/finish
    const startRes = await worker.fetch(new Request('https://site109.click/api/run/start', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mode: 'operation', difficulty: 'euclid', clientVersion: pkg.version }),
    }), env);
    expect(startRes.status).toBe(200);
    const startData = await startRes.json() as { runId: string; waveToken: string; reinforceArmed: boolean; airdropArmed?: boolean };
    expect(startData.runId.length).toBeGreaterThanOrEqual(8);
    expect(startData.waveToken.length).toBeGreaterThan(8);

    // Advance realistic wall-clock wave clear duration
    vi.advanceTimersByTime(25_000);

    const checkpoint = {
      version: 1,
      wave: 1,
      endless: false,
      collective: false,
      difficulty: 'euclid',
      score: 650,
      credits: 210,
      kills: 7,
      shots: 25,
      hits: 18,
      best: 3,
      bonus: 170,
      restored: 0,
      waveKills: 7,
      waveShots: 25,
      waveHits: 18,
      updatedAt: Date.now(),
      time: 18.5,
      cells: [100, 100, 100],
      up: { dmg: 0, reload: 0, hp: 0, armor: 0, dash: 0, ammo: 0 },
      inventory: { frag: 3, scp500: 1, scp018: 0, scp207: 0, sentry: 0 },
      anomalies: [],
      devices: [],
      player: {
        x: 1500, y: 600, angle: 0, hp: 100, armor: 50, weapon: 1, cola: 0, warned: false,
        arms: WEAPONS.map((w, i) => ({ owned: i < 2, mag: w.mag, reserve: i === 0 ? -1 : w.reserve })),
      },
    };

    const waveRes = await worker.fetch(new Request('https://site109.click/api/run/wave', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        runId: startData.runId,
        waveToken: startData.waveToken,
        wave: 1,
        score: 650,
        credits: 210,
        kills: 7,
        shots: 25,
        hits: 18,
        time: 18.5,
        waveTime: 18.5,
        waveKills: 7,
        waveShots: 25,
        waveHits: 18,
        cells: [100, 100, 100],
        reinforced: startData.reinforceArmed,
        airdropped: Boolean(startData.airdropArmed),
        checkpoint,
        tamperFlags: [],
        clientVersion: pkg.version,
      }),
    }), env);
    const waveData = await waveRes.json() as { ok: boolean; waveToken: string };
    expect(waveData, `status=${waveRes.status} body=${JSON.stringify(waveData)}`).toMatchObject({ ok: true });

    // Verify /api/run/armory, /api/run/next, and /api/run/resume checkpoint chain
    const armRes = await worker.fetch(new Request('https://site109.click/api/run/armory', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ runId: startData.runId, waveToken: waveData.waveToken, checkpoint, clientVersion: pkg.version }),
    }), env);
    expect(armRes.status).toBe(200);

    const nextRes = await worker.fetch(new Request('https://site109.click/api/run/next', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ runId: startData.runId, waveToken: waveData.waveToken, checkpoint, clientVersion: pkg.version }),
    }), env);
    const nextData = await nextRes.json() as { ok: boolean; waveToken: string; reinforceArmed: boolean; airdropArmed?: boolean };
    expect(nextData.ok).toBe(true);

    const resumeRes = await worker.fetch(new Request('https://site109.click/api/run/resume', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ runId: startData.runId, clientVersion: pkg.version }),
    }), env);
    const resumeData = await resumeRes.json() as { ok: boolean; waveToken: string };
    expect(resumeData.ok).toBe(true);

    vi.advanceTimersByTime(60_000);
    const finishRes = await worker.fetch(new Request('https://site109.click/api/run/finish', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        runId: startData.runId,
        waveToken: resumeData.waveToken,
        mode: 'operation',
        difficulty: 'euclid',
        wave: 2,
        score: 1400,
        credits: 420,
        kills: 18,
        shots: 60,
        hits: 42,
        accuracy: 70,
        intact: 3,
        time: 65,
        waveTime: 46.5,
        cells: [100, 100, 100],
        reinforced: nextData.reinforceArmed,
        airdropped: Boolean(nextData.airdropArmed),
        outcome: 'kia',
        tamperFlags: [],
        clientVersion: pkg.version,
      }),
    }), env);
    const finishJson = await finishRes.json() as { ok: boolean; recordUpdated: boolean; leaderboard?: { entry: { rank: number; version: string } } };
    expect(finishJson.ok).toBe(true);
    expect(finishJson.recordUpdated).toBe(true);
    expect(finishJson.leaderboard?.entry.rank).toBe(1);

    // Fetch leaderboard
    const lbRes = await worker.fetch(new Request('https://site109.click/api/leaderboard?mode=operation&difficulty=euclid', {
      headers: session.headers(),
    }), env);
    const lbJson = await lbRes.json() as { entries: Array<{ username: string; score: number }> };
    expect(lbJson.entries).toHaveLength(1);
    expect(lbJson.entries[0].username).toBe('Nu7_Tester');

    // Outdated client version succeeds locally but does not submit leaderboard entry
    const oldStart = await worker.fetch(new Request('https://site109.click/api/run/start', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mode: 'operation', difficulty: 'euclid', clientVersion: '0.1.0' }),
    }), env);
    const oldStartData = await oldStart.json() as { runId: string; waveToken: string };
    vi.advanceTimersByTime(50_000);
    const oldFinish = await worker.fetch(new Request('https://site109.click/api/run/finish', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        runId: oldStartData.runId,
        waveToken: oldStartData.waveToken,
        mode: 'operation',
        difficulty: 'euclid',
        wave: 2,
        score: 900,
        credits: 300,
        kills: 15,
        shots: 50,
        hits: 35,
        accuracy: 70,
        intact: 3,
        time: 45,
        waveTime: 45,
        cells: [100, 100, 100],
        reinforced: false,
        airdropped: false,
        outcome: 'kia',
        tamperFlags: [],
        clientVersion: '0.1.0',
      }),
    }), env);
    const oldFinishJson = await oldFinish.json() as { ok: boolean; versionOutdated: boolean; leaderboard: unknown };
    expect(oldFinishJson.ok).toBe(true);
    expect(oldFinishJson.versionOutdated).toBe(true);
    expect(oldFinishJson.leaderboard).toBeNull();

    // Logout & wrong-origin CSRF rejection
    const badCsrf = await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    }), env);
    expect(badCsrf.status).toBe(403);

    // Duplicate registration rejected (409), logout + bad password (401) + valid login (200)
    const dupReg = await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ action: 'register', username: 'Nu7_Tester', password: 'password123' }),
    }), env);
    expect(dupReg.status).toBe(409);

    const logoutRes = await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ action: 'logout' }),
    }), env);
    expect(logoutRes.status).toBe(200);

    const wrongLogin = await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', username: 'Nu7_Tester', password: 'wrongpassword' }),
    }), env);
    expect(wrongLogin.status).toBe(401);

    const okLogin = await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', username: 'Nu7_Tester', password: 'password123' }),
    }), env);
    expect(okLogin.status).toBe(200);
    session.capture(okLogin);

    // Tampered client stats trigger anticheat rejection + moderation flagging -> auto-ban
    const cheaterStart = await worker.fetch(new Request('https://site109.click/api/run/start', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mode: 'operation', difficulty: 'euclid', clientVersion: pkg.version }),
    }), env);
    const cheatData = await cheaterStart.json() as { runId: string; waveToken: string; reinforceArmed: boolean };
    const cheatFinish = await worker.fetch(new Request('https://site109.click/api/run/finish', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        runId: cheatData.runId,
        waveToken: cheatData.waveToken,
        mode: 'operation',
        difficulty: 'euclid',
        wave: 2,
        score: 99_999_999,
        credits: 500,
        kills: 10,
        shots: 20,
        hits: 10,
        accuracy: 50,
        intact: 3,
        time: 5,
        waveTime: 5,
        cells: [100, 100, 100],
        reinforced: cheatData.reinforceArmed,
        airdropped: false,
        outcome: 'kia',
        tamperFlags: ['score_tamper'],
        clientVersion: pkg.version,
      }),
    }), env);
    expect(cheatFinish.status).toBe(200);
    const cheatJson = await cheatFinish.json() as { ok: boolean; flaggedWarning?: boolean; leaderboard?: { entry: { flagged?: boolean } } };
    expect(cheatJson.ok).toBe(true);
    expect(cheatJson.flaggedWarning).toBe(true);
    expect(cheatJson.leaderboard?.entry.flagged).toBe(true);

    // Additional HTTP validation, method guards, auth checks, coop create, and rate limit
    expect((await worker.fetch(new Request('https://site109.click/api/unknown'), env)).status).toBe(404);
    expect((await worker.fetch(new Request('https://site109.click/api/account', { method: 'DELETE' }), env)).status).toBe(405);
    expect((await worker.fetch(new Request('https://site109.click/api/save', { method: 'POST' }), env)).status).toBe(405);
    expect((await worker.fetch(new Request('https://site109.click/api/save'), env)).status).toBe(401);
    expect((await worker.fetch(new Request('https://site109.click/api/coop/ws?code=BAD'), env)).status).toBe(400);
    expect((await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', username: 'Nu7_Tester', password: 'password123' }),
    }), env)).status).toBe(403);
    expect((await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', username: 'Nu7_Tester', password: 'wrongpassword' }),
    }), env)).status).toBe(401);
    expect((await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', username: 'Nu7_Tester', password: 'password123' }),
    }), env)).status).toBe(409);

    (env.AUTH_LIMIT as unknown as { limit: ReturnType<typeof vi.fn> }).limit.mockResolvedValueOnce({ success: false });
    expect((await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', username: 'Nu7_Tester', password: 'password123' }),
    }), env)).status).toBe(429);

    // Coop room HTTP create, leaderboard write guard, run continue expired guard, suspended user block
    const createRoom = await worker.fetch(new Request('https://site109.click/api/coop/rooms', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ difficulty: 'keter', endless: true, isPublic: true }),
    }), env);
    expect(createRoom.status).toBe(200);
    expect((await createRoom.json() as { ok: boolean }).ok).toBe(true);

    expect((await worker.fetch(new Request('https://site109.click/api/leaderboard', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    }), env)).status).toBe(403);

    expect((await worker.fetch(new Request('https://site109.click/api/run/continue', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ runId: cheatData.runId, waveToken: cheatData.waveToken, clientVersion: pkg.version }),
    }), env)).status).toBe(409);

    expect((await worker.fetch(new Request('https://site109.click/api/leaderboard?mode=endless&difficulty=keter', {
      headers: session.headers(),
    }), env)).status).toBe(200);
    expect((await worker.fetch(new Request('https://site109.click/api/leaderboard?mode=bad&difficulty=bad'), env)).status).toBe(400);
    expect((await worker.fetch(new Request('https://site109.click/api/run/wave', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: 'not-json',
    }), env)).status).toBe(400);
    expect((await worker.fetch(new Request('https://site109.click/api/run/finish', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    }), env)).status).toBe(409);

    expect((await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', username: '!!', password: 'password123' }),
    }), env)).status).toBe(400);
    expect((await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', username: 'ValidUser_9', password: '123' }),
    }), env)).status).toBe(400);
    expect((await worker.fetch(new Request('https://site109.click/api/run/armory', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    }), env)).status).toBe(409);
    expect((await worker.fetch(new Request('https://site109.click/api/run/next', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    }), env)).status).toBe(409);
    expect((await worker.fetch(new Request('https://site109.click/api/run/resume', {
      method: 'POST',
      headers: session.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    }), env)).status).toBe(409);
  });

  it('supports public proposals listing, creation, voting, and comments', async () => {
    const { env } = createEnv();
    const reg = await worker.fetch(new Request('https://site109.click/api/account', {
      method: 'POST',
      headers: { Origin: 'https://site109.click', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', username: 'PropUser', password: 'password123' }),
    }), env);
    expect(reg.status).toBe(201);
    const cookie = reg.headers.get('Set-Cookie')!.split(';')[0];
    const authHeaders = { Origin: 'https://site109.click', 'Content-Type': 'application/json', Cookie: cookie };

    const createRes = await worker.fetch(new Request('https://site109.click/api/proposals', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ category: 'map', title: 'Add night optics', body: 'Optional thermal scope for Outskirts highway fights.' }),
    }), env);
    expect(createRes.status).toBe(201);
    const created = await createRes.json() as { proposal: { id: string; code: string; upvotes: number; myVote: number } };
    expect(created.proposal.code).toBe('PROP-001');
    expect(created.proposal.upvotes).toBe(1);

    const listRes = await worker.fetch(new Request('https://site109.click/api/proposals', { headers: { Cookie: cookie } }), env);
    expect(listRes.status).toBe(200);
    const list = await listRes.json() as { items: Array<{ id: string }> };
    expect(list.items.length).toBe(1);

    const voteDown = await worker.fetch(new Request(`https://site109.click/api/proposals/${created.proposal.id}/vote`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ vote: -1 }),
    }), env);
    expect(voteDown.status).toBe(200);
    const voted = await voteDown.json() as { upvotes: number; downvotes: number; myVote: number };
    expect(voted.upvotes).toBe(0);
    expect(voted.downvotes).toBe(1);

    const voteClear = await worker.fetch(new Request(`https://site109.click/api/proposals/${created.proposal.id}/vote`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ vote: 0 }),
    }), env);
    expect(voteClear.status).toBe(200);

    const cmtRes = await worker.fetch(new Request(`https://site109.click/api/proposals/${created.proposal.id}/comments`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ body: 'Sounds great for dusk waves.' }),
    }), env);
    expect(cmtRes.status).toBe(201);

    const detailRes = await worker.fetch(new Request(`https://site109.click/api/proposals/${created.proposal.id}`), env);
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json() as { proposal: { commentCount: number }; comments: Array<{ body: string }> };
    expect(detail.proposal.commentCount).toBe(1);
    expect(detail.comments.length).toBe(1);
  });

  it('serves enabled runtime silent flags from D1', async () => {
    const { env, db } = createEnv();
    const empty = await worker.fetch(new Request('https://site109.click/api/flags'), env);
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ flags: {} });

    await db.prepare(
      'INSERT INTO silent_flags (key, enabled, payload_json, updated_at) VALUES (?1, ?2, ?3, ?4)',
    ).bind('alpha_drop', 1, JSON.stringify({ level: 2 }), Date.now()).run();
    await db.prepare(
      'INSERT INTO silent_flags (key, enabled, payload_json, updated_at) VALUES (?1, ?2, ?3, ?4)',
    ).bind('bare', 1, null, Date.now()).run();
    await db.prepare(
      'INSERT INTO silent_flags (key, enabled, payload_json, updated_at) VALUES (?1, ?2, ?3, ?4)',
    ).bind('broken', 1, '{not-json', Date.now()).run();
    await db.prepare(
      'INSERT INTO silent_flags (key, enabled, payload_json, updated_at) VALUES (?1, ?2, ?3, ?4)',
    ).bind('off', 0, JSON.stringify({ hidden: true }), Date.now()).run();
    const res = await worker.fetch(new Request('https://site109.click/api/flags'), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      flags: {
        alpha_drop: { enabled: true, payload: { level: 2 } },
        bare: { enabled: true, payload: null },
        broken: { enabled: true, payload: null },
      },
    });
  });
});
