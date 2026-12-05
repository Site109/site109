import {
  isDifficultyKey,
  isGameMode,
  normalizedUsername,
  sanitizeCheckpoint,
  sanitizeLeaderboardSubmission,
  sanitizeRecords,
  sanitizeSettings,
  validPassword,
} from '../account-contract';
import type {
  AccountError,
  CloudSaveData,
  CloudSavePutResponse,
  CloudSaveResponse,
  DifficultyKey,
  GameMode,
  LeaderboardEntry,
  LeaderboardResponse,
  LeaderboardSubmitResponse,
  RunOutcome,
} from '../account-contract';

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

interface SessionUser {
  id: string;
  username: string;
}

interface SaveRow {
  records_json: string;
  settings_json: string;
  checkpoint_json: string | null;
  updated_at: number;
}

interface LeaderboardRow {
  user_id: string;
  username: string;
  score: number;
  wave: number;
  kills: number;
  accuracy: number;
  intact: number;
  duration_sec: number;
  outcome: RunOutcome;
  achieved_at: number;
}

const cookieName = '__Host-site109_session';
const sessionAge = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();
const LEADERBOARD_LIMIT = 50;

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function unhex(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(value.match(/../g) ?? [], byte => parseInt(byte, 16));
}

function reply<T>(body: T, status = 200, headers?: HeadersInit): Response {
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

async function readBody(request: Request, maxBytes = 2048): Promise<Record<string, unknown> | null> {
  if (request.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json' || !request.body) return null;
  const body = new Uint8Array(maxBytes);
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

function sameOrigin(request: Request): boolean {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

async function sessionUser(request: Request, db: D1Database): Promise<SessionUser | null> {
  const token = sessionToken(request);
  if (!token) return null;
  const user = await db.prepare(`
    SELECT u.id, u.username FROM account_sessions s JOIN account_users u ON u.id = s.user_id
    WHERE s.token_hash = ?1 AND s.expires_at > ?2
  `).bind(await tokenHash(token), Date.now()).first<SessionUser>();
  return user ?? null;
}

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function currentAccount(request: Request, db: D1Database): Promise<Response> {
  const account = await sessionUser(request, db);
  return reply({ username: account?.username ?? null });
}

async function authenticate(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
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

async function getSave(request: Request, db: D1Database): Promise<Response> {
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const row = await db.prepare(
    'SELECT records_json, settings_json, checkpoint_json, updated_at FROM account_saves WHERE user_id = ?1',
  ).bind(user.id).first<SaveRow>();
  if (!row) return reply<CloudSaveResponse>({ save: null });
  const save: CloudSaveData = {
    records: sanitizeRecords(parseJson(row.records_json)) ?? {},
    settings: sanitizeSettings(parseJson(row.settings_json)) ?? {},
    checkpoint: row.checkpoint_json ? sanitizeCheckpoint(parseJson(row.checkpoint_json)) : null,
    updatedAt: row.updated_at,
  };
  return reply<CloudSaveResponse>({ save });
}

async function putSave(request: Request, db: D1Database): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const body = await readBody(request, 32_768);
  if (!body) return failure('invalid_request', 400);

  const hasRecords = 'records' in body && body.records !== undefined;
  const hasSettings = 'settings' in body && body.settings !== undefined;
  const hasCheckpoint = 'checkpoint' in body && body.checkpoint !== undefined;
  if (!hasRecords && !hasSettings && !hasCheckpoint) return failure('invalid_request', 400);

  const incomingRecords = hasRecords ? sanitizeRecords(body.records) : null;
  if (hasRecords && !incomingRecords) return failure('invalid_request', 400);
  const incomingSettings = hasSettings ? sanitizeSettings(body.settings) : null;
  if (hasSettings && !incomingSettings) return failure('invalid_request', 400);
  const incomingCheckpoint = hasCheckpoint
    ? (body.checkpoint === null ? null : sanitizeCheckpoint(body.checkpoint))
    : undefined;
  if (hasCheckpoint && body.checkpoint !== null && !incomingCheckpoint) return failure('invalid_request', 400);

  const existing = await db.prepare(
    'SELECT records_json, settings_json, checkpoint_json FROM account_saves WHERE user_id = ?1',
  ).bind(user.id).first<SaveRow>();

  const mergedRecords = existing ? (sanitizeRecords(parseJson(existing.records_json)) ?? {}) : {};
  if (incomingRecords) {
    for (const [key, value] of Object.entries(incomingRecords)) {
      mergedRecords[key] = Math.max(mergedRecords[key] ?? 0, value);
    }
  }

  const nextSettings = incomingSettings
    ? incomingSettings
    : (existing ? (sanitizeSettings(parseJson(existing.settings_json)) ?? {}) : {});

  const nextCheckpointJson = hasCheckpoint
    ? (incomingCheckpoint ? JSON.stringify(incomingCheckpoint) : null)
    : (existing?.checkpoint_json ?? null);

  const updatedAt = Date.now();
  await db.prepare(`
    INSERT INTO account_saves (user_id, records_json, settings_json, checkpoint_json, updated_at)
    VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (user_id) DO UPDATE SET
      records_json = excluded.records_json,
      settings_json = excluded.settings_json,
      checkpoint_json = excluded.checkpoint_json,
      updated_at = excluded.updated_at
  `).bind(user.id, JSON.stringify(mergedRecords), JSON.stringify(nextSettings), nextCheckpointJson, updatedAt).run();

  return reply<CloudSavePutResponse>({ ok: true, updatedAt });
}

function toLeaderboardEntry(row: LeaderboardRow, rank: number, viewerId?: string): LeaderboardEntry {
  return {
    rank,
    username: row.username,
    score: row.score,
    wave: row.wave,
    kills: row.kills,
    accuracy: row.accuracy,
    intact: row.intact,
    time: row.duration_sec,
    outcome: row.outcome,
    achievedAt: row.achieved_at,
    isSelf: viewerId ? row.user_id === viewerId : undefined,
  };
}

async function computeRank(db: D1Database, mode: GameMode, difficulty: DifficultyKey, row: LeaderboardRow): Promise<number> {
  const result = await db.prepare(`
    SELECT COUNT(*) + 1 AS rank
    FROM leaderboard_entries
    WHERE mode = ?1 AND difficulty = ?2 AND (
      score > ?3
      OR (score = ?3 AND wave > ?4)
      OR (score = ?3 AND wave = ?4 AND duration_sec < ?5)
      OR (score = ?3 AND wave = ?4 AND duration_sec = ?5 AND achieved_at < ?6)
    )
  `).bind(mode, difficulty, row.score, row.wave, row.duration_sec, row.achieved_at).first<{ rank: number }>();
  return result?.rank ?? 1;
}

async function getLeaderboard(request: Request, db: D1Database): Promise<Response> {
  const url = new URL(request.url);
  const modeParam = url.searchParams.get('mode') ?? 'operation';
  const diffParam = url.searchParams.get('difficulty') ?? 'euclid';
  if (!isGameMode(modeParam) || !isDifficultyKey(diffParam)) return failure('invalid_request', 400);

  const user = await sessionUser(request, db);
  const [rowsResult, totalResult, selfRow] = await Promise.all([
    db.prepare(`
      SELECT l.user_id, u.username, l.score, l.wave, l.kills, l.accuracy, l.intact, l.duration_sec, l.outcome, l.achieved_at
      FROM leaderboard_entries l
      JOIN account_users u ON u.id = l.user_id
      WHERE l.mode = ?1 AND l.difficulty = ?2
      ORDER BY l.score DESC, l.wave DESC, l.duration_sec ASC, l.achieved_at ASC
      LIMIT ?3
    `).bind(modeParam, diffParam, LEADERBOARD_LIMIT).all<LeaderboardRow>(),
    db.prepare('SELECT COUNT(*) AS total FROM leaderboard_entries WHERE mode = ?1 AND difficulty = ?2')
      .bind(modeParam, diffParam).first<{ total: number }>(),
    user
      ? db.prepare(`
          SELECT l.user_id, u.username, l.score, l.wave, l.kills, l.accuracy, l.intact, l.duration_sec, l.outcome, l.achieved_at
          FROM leaderboard_entries l
          JOIN account_users u ON u.id = l.user_id
          WHERE l.mode = ?1 AND l.difficulty = ?2 AND l.user_id = ?3
        `).bind(modeParam, diffParam, user.id).first<LeaderboardRow>()
      : Promise.resolve(null),
  ]);

  const entries = (rowsResult.results ?? []).map((row, idx) => toLeaderboardEntry(row, idx + 1, user?.id));
  let me: LeaderboardEntry | null = entries.find(entry => entry.isSelf) ?? null;
  if (!me && selfRow && user) {
    me = toLeaderboardEntry(selfRow, await computeRank(db, modeParam, diffParam, selfRow), user.id);
  }

  return reply<LeaderboardResponse>({
    mode: modeParam,
    difficulty: diffParam,
    entries,
    me,
    total: totalResult?.total ?? entries.length,
  });
}

async function postLeaderboard(request: Request, db: D1Database): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const body = await readBody(request, 2048);
  const submission = sanitizeLeaderboardSubmission(body);
  if (!submission) return failure('invalid_request', 400);

  const achievedAt = Date.now();
  const upsert = await db.prepare(`
    INSERT INTO leaderboard_entries (user_id, mode, difficulty, score, wave, kills, accuracy, intact, duration_sec, outcome, achieved_at)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
    ON CONFLICT (user_id, mode, difficulty) DO UPDATE SET
      score = excluded.score,
      wave = excluded.wave,
      kills = excluded.kills,
      accuracy = excluded.accuracy,
      intact = excluded.intact,
      duration_sec = excluded.duration_sec,
      outcome = excluded.outcome,
      achieved_at = excluded.achieved_at
    WHERE excluded.score > leaderboard_entries.score
       OR (excluded.score = leaderboard_entries.score AND excluded.wave > leaderboard_entries.wave)
       OR (excluded.score = leaderboard_entries.score AND excluded.wave = leaderboard_entries.wave AND excluded.duration_sec < leaderboard_entries.duration_sec)
  `).bind(
    user.id, submission.mode, submission.difficulty, submission.score, submission.wave,
    submission.kills, submission.accuracy, submission.intact, submission.time, submission.outcome, achievedAt,
  ).run();

  const row = await db.prepare(`
    SELECT l.user_id, u.username, l.score, l.wave, l.kills, l.accuracy, l.intact, l.duration_sec, l.outcome, l.achieved_at
    FROM leaderboard_entries l
    JOIN account_users u ON u.id = l.user_id
    WHERE l.mode = ?1 AND l.difficulty = ?2 AND l.user_id = ?3
  `).bind(submission.mode, submission.difficulty, user.id).first<LeaderboardRow>();
  if (!row) return failure('unavailable', 503);

  const rank = await computeRank(db, submission.mode, submission.difficulty, row);
  return reply<LeaderboardSubmitResponse>({
    entry: toLeaderboardEntry(row, rank, user.id),
    improved: (upsert.meta.changes ?? 0) > 0,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (path === '/api/account') {
        if (request.method === 'GET') return await currentAccount(request, env.ACCOUNTS_DB);
        if (request.method === 'POST') return await authenticate(request, env);
        return failure('invalid_request', 405, { Allow: 'GET, POST' });
      }
      if (path === '/api/save') {
        if (request.method === 'GET') return await getSave(request, env.ACCOUNTS_DB);
        if (request.method === 'PUT') return await putSave(request, env.ACCOUNTS_DB);
        return failure('invalid_request', 405, { Allow: 'GET, PUT' });
      }
      if (path === '/api/leaderboard') {
        if (request.method === 'GET') return await getLeaderboard(request, env.ACCOUNTS_DB);
        if (request.method === 'POST') return await postLeaderboard(request, env.ACCOUNTS_DB);
        return failure('invalid_request', 405, { Allow: 'GET, POST' });
      }
      return failure('invalid_request', 404);
    } catch {
      return failure('unavailable', 503);
    }
  },
} satisfies ExportedHandler<Env>;
