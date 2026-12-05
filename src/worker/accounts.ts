import {
  isCollectiveMode,
  isDifficultyKey,
  isEndlessMode,
  isGameMode,
  isRankedMode,
  isRunOutcome,
  normalizedUsername,
  sanitizeCheckpoint,
  sanitizeRecords,
  sanitizeSettings,
  toGameMode,
  validPassword,
} from '../account-contract';
import type {
  AccountError,
  AccountResponse,
  CloudRecords,
  CloudSaveData,
  CloudSavePutResponse,
  CloudSaveResponse,
  DifficultyKey,
  GameMode,
  LeaderboardEntry,
  LeaderboardResponse,
  LeaderboardSubmitResponse,
  RunArmoryResponse,
  RunCheckpoint,
  RunContinueResponse,
  RunFinishResponse,
  RunNextResponse,
  RunOutcome,
  RunResumeResponse,
  RunStartResponse,
  RunWaveResponse,
} from '../account-contract';
import {
  auditArmoryTransition,
  computeWaveBounds,
  hashUpgrades,
  maxShotsForTime,
} from '../anticheat';
import * as data from '../data';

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

interface RunSessionRow {
  id: string;
  user_id: string;
  mode: GameMode;
  difficulty: DifficultyKey;
  status: 'active' | 'finished' | 'abandoned' | 'rejected';
  wave: number;
  score: number;
  credits: number;
  kills: number;
  shots: number;
  hits: number;
  game_time: number;
  reinforce_armed: number;
  airdrop_armed: number;
  started_at: number;
  wave_started_at: number;
  updated_at: number;
  chain_hash: string;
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
const BAN_SCORE_THRESHOLD = 4;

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

async function hmacHex(secret: string, message: string): Promise<string> {
  if (!secret) throw new Error('Missing secret');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return hex(new Uint8Array(sig));
}

function timingEqualHex(a: string | undefined, b: string): boolean {
  if (!a || a.length !== 64 || b.length !== 64) return false;
  return crypto.subtle.timingSafeEqual(unhex(a), unhex(b));
}

async function makeWaveToken(secret: string, runId: string, wave: number, chainHash: string): Promise<string> {
  return hmacHex(secret, `wave:${runId}:${wave}:${chainHash}`);
}

async function signCheckpoint(secret: string, cp: RunCheckpoint): Promise<RunCheckpoint> {
  const clean: RunCheckpoint = { ...cp };
  delete clean.sig;
  const sig = await hmacHex(secret, 'cp:' + JSON.stringify(clean));
  return { ...clean, sig };
}

async function verifyCheckpoint(secret: string, cp: RunCheckpoint): Promise<boolean> {
  if (!cp.sig || !cp.runId) return false;
  const clean: RunCheckpoint = { ...cp };
  delete clean.sig;
  const expected = await hmacHex(secret, 'cp:' + JSON.stringify(clean));
  return timingEqualHex(cp.sig, expected);
}

function rollChance(chance: number): boolean {
  const buf = crypto.getRandomValues(new Uint32Array(1));
  return buf[0] / 4294967296 < chance;
}

function rollReinforceArmed(wave: number, diffId: DifficultyKey): boolean {
  return rollChance(data.reinforceChance(wave, diffId));
}

function rollAirdropArmed(wave: number, mode: GameMode, diffId: DifficultyKey): boolean {
  return isCollectiveMode(mode) && rollChance(data.airdropChance(wave, diffId));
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

async function moderationStatus(db: D1Database, userId: string): Promise<{ suspended: boolean; flags: number }> {
  const [ban, countRow] = await Promise.all([
    db.prepare('SELECT user_id FROM account_bans WHERE user_id = ?1').bind(userId).first<{ user_id: string }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM anticheat_flags WHERE user_id = ?1').bind(userId).first<{ cnt: number }>(),
  ]);
  return { suspended: !!ban, flags: countRow?.cnt ?? 0 };
}

async function recordViolation(
  db: D1Database,
  userId: string,
  runId: string | null,
  reason: string,
  severity: 1 | 2 | 3,
  details: Record<string, unknown>,
): Promise<Response> {
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [
    db.prepare(
      'INSERT INTO anticheat_flags (user_id, run_id, reason, severity, details_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
    ).bind(userId, runId, reason, severity, JSON.stringify(details), now),
  ];
  if (runId) {
    stmts.push(
      db.prepare("UPDATE run_sessions SET status = 'rejected', updated_at = ?1 WHERE id = ?2 AND user_id = ?3").bind(now, runId, userId),
      db.prepare('UPDATE account_saves SET checkpoint_json = NULL, updated_at = ?1 WHERE user_id = ?2').bind(now, userId),
    );
  }
  await db.batch(stmts);

  const scoreRow = await db.prepare(
    'SELECT COALESCE(SUM(severity), 0) AS total FROM anticheat_flags WHERE user_id = ?1 AND created_at > ?2',
  ).bind(userId, now - 30 * 24 * 60 * 60 * 1000).first<{ total: number }>();

  if ((scoreRow?.total ?? 0) >= BAN_SCORE_THRESHOLD) {
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO account_bans (user_id, reason, banned_at) VALUES (?1, ?2, ?3)').bind(userId, reason, now),
      db.prepare('DELETE FROM leaderboard_entries WHERE user_id = ?1').bind(userId),
    ]);
    return failure('account_suspended', 403);
  }
  return failure('cheat_detected', 403);
}

async function currentAccount(request: Request, db: D1Database): Promise<Response> {
  const account = await sessionUser(request, db);
  if (!account) return reply<AccountResponse>({ username: null });
  const mod = await moderationStatus(db, account.id);
  return reply<AccountResponse>({ username: account.username, suspended: mod.suspended, flags: mod.flags });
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
  let userIdForMod = '';
  if (register) {
    const userId = crypto.randomUUID();
    userIdForMod = userId;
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
    userIdForMod = account.id;
  }
  const mod = await moderationStatus(db, userIdForMod);
  return reply<AccountResponse>({ username: name, suspended: mod.suspended, flags: mod.flags }, register ? 201 : 200, { 'Set-Cookie': cookie(token, sessionAge) });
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
  const body = await readBody(request, 8192);
  if (!body) return failure('invalid_request', 400);

  // Legacy v0.2.x cached clients still submit records/checkpoint via PUT /api/save; reject without auto-banning.
  if (('records' in body && body.records !== undefined) || ('checkpoint' in body && body.checkpoint !== undefined && body.checkpoint !== null)) {
    return failure('invalid_request', 400);
  }

  const hasSettings = 'settings' in body && body.settings !== undefined;
  const clearCheckpoint = 'checkpoint' in body && body.checkpoint === null;
  if (!hasSettings && !clearCheckpoint) return failure('invalid_request', 400);

  const incomingSettings = hasSettings ? sanitizeSettings(body.settings) : null;
  if (hasSettings && !incomingSettings) return failure('invalid_request', 400);

  const existing = await db.prepare(
    'SELECT records_json, settings_json, checkpoint_json FROM account_saves WHERE user_id = ?1',
  ).bind(user.id).first<SaveRow>();

  const recordsJson = existing?.records_json ?? '{}';
  const nextSettings = incomingSettings
    ? incomingSettings
    : (existing ? (sanitizeSettings(parseJson(existing.settings_json)) ?? {}) : {});
  const nextCheckpointJson = clearCheckpoint ? null : (existing?.checkpoint_json ?? null);

  const updatedAt = Date.now();
  const stmts: D1PreparedStatement[] = [
    db.prepare(`
      INSERT INTO account_saves (user_id, records_json, settings_json, checkpoint_json, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT (user_id) DO UPDATE SET
        settings_json = excluded.settings_json,
        checkpoint_json = excluded.checkpoint_json,
        updated_at = excluded.updated_at
    `).bind(user.id, recordsJson, JSON.stringify(nextSettings), nextCheckpointJson, updatedAt),
  ];
  if (clearCheckpoint) {
    stmts.push(
      db.prepare("UPDATE run_sessions SET status = 'abandoned', updated_at = ?1 WHERE user_id = ?2 AND status = 'active'").bind(updatedAt, user.id),
    );
  }
  await db.batch(stmts);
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
  if (!isGameMode(modeParam) || !isRankedMode(modeParam) || !isDifficultyKey(diffParam)) return failure('invalid_request', 400);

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

async function runStart(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const db = env.ACCOUNTS_DB;
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const mod = await moderationStatus(db, user.id);
  if (mod.suspended) return failure('account_suspended', 403);

  const body = await readBody(request, 1024);
  if (!body || !isGameMode(body.mode) || !isDifficultyKey(body.difficulty)) return failure('invalid_request', 400);

  const runId = crypto.randomUUID();
  const now = Date.now();
  const reinforceArmed = rollReinforceArmed(1, body.difficulty);
  const airdropArmed = rollAirdropArmed(1, body.mode, body.difficulty);
  const chainHash = await hmacHex(env.PASSWORD_PEPPER, `start:${runId}:${user.id}:${now}`);
  const waveToken = await makeWaveToken(env.PASSWORD_PEPPER, runId, 0, chainHash);

  await db.batch([
    db.prepare("UPDATE run_sessions SET status = 'abandoned', updated_at = ?1 WHERE user_id = ?2 AND status = 'active'").bind(now, user.id),
    db.prepare('UPDATE account_saves SET checkpoint_json = NULL, updated_at = ?1 WHERE user_id = ?2').bind(now, user.id),
    db.prepare(`
      INSERT INTO run_sessions (id, user_id, mode, difficulty, status, wave, score, credits, kills, shots, hits, game_time, reinforce_armed, airdrop_armed, started_at, wave_started_at, updated_at, chain_hash)
      VALUES (?1, ?2, ?3, ?4, 'active', 0, 0, 200, 0, 0, 0, 0, ?5, ?6, ?7, ?7, ?7, ?8)
    `).bind(runId, user.id, body.mode, body.difficulty, reinforceArmed ? 1 : 0, airdropArmed ? 1 : 0, now, chainHash),
  ]);

  return reply<RunStartResponse>({ runId, waveToken, reinforceArmed, airdropArmed });
}

function asNonNegInt(v: unknown, max = 100_000_000): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const n = Math.floor(v);
  return n >= 0 && n <= max ? n : null;
}

function asNonNegFloat(v: unknown, max = 864_000): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) return null;
  return v;
}

function asCells(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const out: number[] = [];
  for (const x of v) {
    const n = asNonNegInt(x, 100);
    if (n === null) return null;
    out.push(n);
  }
  return out;
}

function asTamperFlags(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > 32) return null;
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== 'string' || x.length > 64) return null;
    out.push(x);
  }
  return out;
}

async function loadActiveRun(db: D1Database, userId: string, runId: unknown): Promise<RunSessionRow | null> {
  if (typeof runId !== 'string' || runId.length < 8 || runId.length > 64) return null;
  const row = await db.prepare('SELECT * FROM run_sessions WHERE id = ?1 AND user_id = ?2').bind(runId, userId).first<RunSessionRow>();
  return row ?? null;
}

async function runWave(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const db = env.ACCOUNTS_DB;
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const mod = await moderationStatus(db, user.id);
  if (mod.suspended) return failure('account_suspended', 403);

  const body = await readBody(request, 32_768);
  if (!body) return failure('invalid_request', 400);

  const session = await loadActiveRun(db, user.id, body.runId);
  if (!session || session.status !== 'active') return failure('run_expired', 409);

  if (typeof body.waveToken !== 'string') return failure('invalid_request', 400);
  const expectedToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, session.wave, session.chain_hash);
  if (!timingEqualHex(body.waveToken, expectedToken)) {
    return recordViolation(db, user.id, session.id, 'invalid_wave_token', 3, { wave: body.wave });
  }

  const wave = asNonNegInt(body.wave, 9999);
  const score = asNonNegInt(body.score);
  const credits = asNonNegInt(body.credits, 10_000_000);
  const kills = asNonNegInt(body.kills, 1_000_000);
  const shots = asNonNegInt(body.shots, 10_000_000);
  const hits = asNonNegInt(body.hits, 10_000_000);
  const time = asNonNegFloat(body.time);
  const waveTime = asNonNegFloat(body.waveTime);
  const cells = asCells(body.cells);
  const tamperFlags = asTamperFlags(body.tamperFlags);
  if (
    wave === null || score === null || credits === null || kills === null ||
    shots === null || hits === null || time === null || waveTime === null ||
    cells === null || tamperFlags === null || typeof body.reinforced !== 'boolean'
  ) return failure('invalid_request', 400);

  if (tamperFlags.length > 0) {
    return recordViolation(db, user.id, session.id, 'client_tamper', 3, { wave, tamperFlags });
  }
  if (wave !== session.wave + 1 || (!isEndlessMode(session.mode) && wave >= data.FINAL_WAVE)) {
    return recordViolation(db, user.id, session.id, 'impossible_wave_jump', 3, { expected: session.wave + 1, got: wave });
  }
  if (body.reinforced !== Boolean(session.reinforce_armed)) {
    return recordViolation(db, user.id, session.id, 'reinforce_forge', 3, { wave, got: body.reinforced });
  }
  if (typeof body.airdropped === 'boolean' && body.airdropped !== Boolean(session.airdrop_armed)) {
    return recordViolation(db, user.id, session.id, 'reinforce_forge', 3, { wave, op: 'airdrop' });
  }
  if (cells.every(hp => hp === 0)) {
    return recordViolation(db, user.id, session.id, 'dead_cells_clear', 3, { wave, cells });
  }

  const saveRow = await db.prepare('SELECT records_json, settings_json, checkpoint_json FROM account_saves WHERE user_id = ?1')
    .bind(user.id).first<SaveRow>();
  const prevCp = saveRow?.checkpoint_json ? sanitizeCheckpoint(parseJson(saveRow.checkpoint_json)) : null;
  const prevCellBBreached = prevCp ? prevCp.cells[1] === 0 : false;
  const bounds = computeWaveBounds(
    wave, session.difficulty, Boolean(session.reinforce_armed), prevCellBBreached || cells[1] === 0,
    isCollectiveMode(session.mode), Boolean(session.airdrop_armed),
  );

  const dScore = score - session.score;
  const dCredits = credits - session.credits;
  const dKills = kills - session.kills;
  const dShots = shots - session.shots;
  const dHits = hits - session.hits;
  const dTime = time - session.game_time;
  const now = Date.now();
  const realWaveSec = (now - session.wave_started_at) / 1000;

  if (dScore < 0 || dScore > bounds.maxWaveScore) {
    return recordViolation(db, user.id, session.id, 'score_overflow', dScore > bounds.maxWaveScore * 1.5 ? 3 : 2, { wave, dScore, max: bounds.maxWaveScore });
  }
  if (dCredits < 0 || dCredits > bounds.maxWaveCredits) {
    return recordViolation(db, user.id, session.id, 'credits_overflow', dCredits > bounds.maxWaveCredits * 1.5 ? 3 : 2, { wave, dCredits, max: bounds.maxWaveCredits });
  }
  if (dKills < 0 || dKills > bounds.maxWaveKills) {
    return recordViolation(db, user.id, session.id, 'kills_overflow', 3, { wave, dKills, max: bounds.maxWaveKills });
  }
  if (dShots < 0 || dShots > maxShotsForTime(waveTime) || dHits < 0 || dHits > dShots) {
    return recordViolation(db, user.id, session.id, 'combat_stats_tamper', 3, { wave, dShots, dHits, waveTime });
  }
  if (waveTime < bounds.minWaveTime || dTime < bounds.minWaveTime * 0.85) {
    return recordViolation(db, user.id, session.id, 'impossible_fast_clear', 3, { wave, waveTime, dTime, min: bounds.minWaveTime });
  }
  if (waveTime > realWaveSec + 4.5) {
    return recordViolation(db, user.id, session.id, 'speedhack_wallclock', 3, { wave, waveTime, realWaveSec });
  }

  const rawCp = body.checkpoint ? sanitizeCheckpoint(body.checkpoint) : null;
  if (!rawCp) return failure('invalid_request', 400);
  if (
    rawCp.endless !== isEndlessMode(session.mode) ||
    Boolean(rawCp.collective) !== isCollectiveMode(session.mode) ||
    rawCp.difficulty !== session.difficulty ||
    rawCp.wave !== wave ||
    rawCp.score !== score ||
    rawCp.credits !== credits ||
    rawCp.kills !== kills ||
    rawCp.shots !== shots ||
    rawCp.hits !== hits ||
    Math.abs(rawCp.time - time) > 0.25
  ) {
    return recordViolation(db, user.id, session.id, 'checkpoint_mismatch', 3, { wave });
  }
  if (prevCp) {
    if (hashUpgrades(rawCp.up) !== hashUpgrades(prevCp.up)) {
      return recordViolation(db, user.id, session.id, 'combat_upgrade_tamper', 3, { wave });
    }
    for (let i = 0; i < data.WEAPONS.length; i++) {
      if ((rawCp.player.arms[i]?.owned ?? false) !== (prevCp.player.arms[i]?.owned ?? (i < 2))) {
        return recordViolation(db, user.id, session.id, 'combat_weapon_tamper', 3, { wave, weapon: i });
      }
    }
    for (const k of ['frag', 'scp500', 'scp018', 'scp207', 'sentry'] as const) {
      if (rawCp.inventory[k] > prevCp.inventory[k]) {
        return recordViolation(db, user.id, session.id, 'combat_item_tamper', 3, { wave, item: k });
      }
    }
  } else if (wave === 1) {
    if (Object.values(rawCp.up).some(v => v !== 0) || rawCp.player.arms.slice(2).some(a => a.owned)) {
      return recordViolation(db, user.id, session.id, 'wave1_loadout_tamper', 3, { wave });
    }
  }

  const cpWithRun: RunCheckpoint = { ...rawCp, runId: session.id, updatedAt: now };
  const signedCp = await signCheckpoint(env.PASSWORD_PEPPER, cpWithRun);
  const nextChain = await hmacHex(env.PASSWORD_PEPPER, `w:${session.chain_hash}:${wave}:${score}:${credits}:${kills}`);
  const nextToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, wave, nextChain);

  await db.batch([
    db.prepare(`
      UPDATE run_sessions SET wave = ?1, score = ?2, credits = ?3, kills = ?4, shots = ?5, hits = ?6, game_time = ?7, updated_at = ?8, chain_hash = ?9
      WHERE id = ?10 AND user_id = ?11
    `).bind(wave, score, credits, kills, shots, hits, time, now, nextChain, session.id, user.id),
    db.prepare(`
      INSERT INTO account_saves (user_id, records_json, settings_json, checkpoint_json, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT (user_id) DO UPDATE SET
        checkpoint_json = excluded.checkpoint_json,
        updated_at = excluded.updated_at
    `).bind(user.id, saveRow?.records_json ?? '{}', saveRow?.settings_json ?? '{}', JSON.stringify(signedCp), now),
  ]);

  return reply<RunWaveResponse>({ ok: true, waveToken: nextToken, checkpoint: signedCp, updatedAt: now });
}

async function auditAndSignArmoryCheckpoint(
  env: Env,
  userId: string,
  session: RunSessionRow,
  rawCheckpoint: unknown,
): Promise<{ checkpoint: RunCheckpoint; saveRow: SaveRow | null } | Response> {
  const db = env.ACCOUNTS_DB;
  const cp = sanitizeCheckpoint(rawCheckpoint);
  if (!cp) return failure('invalid_request', 400);
  const saveRow = await db.prepare('SELECT records_json, settings_json, checkpoint_json FROM account_saves WHERE user_id = ?1')
    .bind(userId).first<SaveRow>();
  const prevCp = saveRow?.checkpoint_json ? sanitizeCheckpoint(parseJson(saveRow.checkpoint_json)) : null;
  if (prevCp && prevCp.runId === session.id && !(await verifyCheckpoint(env.PASSWORD_PEPPER, prevCp))) {
    return recordViolation(db, userId, session.id, 'checkpoint_sig_invalid', 3, { wave: session.wave });
  }
  const err = auditArmoryTransition(prevCp, cp, session.credits, session.wave, session.score, session.kills);
  if (err) {
    return recordViolation(db, userId, session.id, err, 3, { wave: session.wave, credits: cp.credits, expected: session.credits });
  }
  const signedCp = await signCheckpoint(env.PASSWORD_PEPPER, { ...cp, runId: session.id, updatedAt: Date.now() });
  return { checkpoint: signedCp, saveRow: saveRow ?? null };
}

async function runArmory(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const db = env.ACCOUNTS_DB;
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const mod = await moderationStatus(db, user.id);
  if (mod.suspended) return failure('account_suspended', 403);

  const body = await readBody(request, 32_768);
  if (!body || typeof body.waveToken !== 'string') return failure('invalid_request', 400);
  const session = await loadActiveRun(db, user.id, body.runId);
  if (!session || session.status !== 'active' || session.wave < 1) return failure('run_expired', 409);

  const expectedToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, session.wave, session.chain_hash);
  if (!timingEqualHex(body.waveToken, expectedToken)) {
    return recordViolation(db, user.id, session.id, 'invalid_wave_token', 3, { op: 'armory' });
  }

  const checked = await auditAndSignArmoryCheckpoint(env, user.id, session, body.checkpoint);
  if (checked instanceof Response) return checked;
  const now = Date.now();
  await db.batch([
    db.prepare('UPDATE run_sessions SET credits = ?1, updated_at = ?2 WHERE id = ?3 AND user_id = ?4')
      .bind(checked.checkpoint.credits, now, session.id, user.id),
    db.prepare(`
      INSERT INTO account_saves (user_id, records_json, settings_json, checkpoint_json, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT (user_id) DO UPDATE SET
        checkpoint_json = excluded.checkpoint_json,
        updated_at = excluded.updated_at
    `).bind(user.id, checked.saveRow?.records_json ?? '{}', checked.saveRow?.settings_json ?? '{}', JSON.stringify(checked.checkpoint), now),
  ]);
  return reply<RunArmoryResponse>({ ok: true, checkpoint: checked.checkpoint, updatedAt: now });
}

async function runNext(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const db = env.ACCOUNTS_DB;
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const mod = await moderationStatus(db, user.id);
  if (mod.suspended) return failure('account_suspended', 403);

  const body = await readBody(request, 32_768);
  if (!body || typeof body.waveToken !== 'string') return failure('invalid_request', 400);
  const session = await loadActiveRun(db, user.id, body.runId);
  if (!session || session.status !== 'active' || session.wave < 1) return failure('run_expired', 409);

  const expectedToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, session.wave, session.chain_hash);
  if (!timingEqualHex(body.waveToken, expectedToken)) {
    return recordViolation(db, user.id, session.id, 'invalid_wave_token', 3, { op: 'next' });
  }

  const checked = await auditAndSignArmoryCheckpoint(env, user.id, session, body.checkpoint);
  if (checked instanceof Response) return checked;

  const now = Date.now();
  const reinforceArmed = rollReinforceArmed(session.wave + 1, session.difficulty);
  const airdropArmed = rollAirdropArmed(session.wave + 1, session.mode, session.difficulty);
  const nextChain = await hmacHex(env.PASSWORD_PEPPER, `n:${session.chain_hash}:${session.wave}:${now}`);
  const nextToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, session.wave, nextChain);

  await db.batch([
    db.prepare(`
      UPDATE run_sessions SET credits = ?1, reinforce_armed = ?2, airdrop_armed = ?3, wave_started_at = ?4, updated_at = ?4, chain_hash = ?5
      WHERE id = ?6 AND user_id = ?7
    `).bind(checked.checkpoint.credits, reinforceArmed ? 1 : 0, airdropArmed ? 1 : 0, now, nextChain, session.id, user.id),
    db.prepare(`
      INSERT INTO account_saves (user_id, records_json, settings_json, checkpoint_json, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT (user_id) DO UPDATE SET
        checkpoint_json = excluded.checkpoint_json,
        updated_at = excluded.updated_at
    `).bind(user.id, checked.saveRow?.records_json ?? '{}', checked.saveRow?.settings_json ?? '{}', JSON.stringify(checked.checkpoint), now),
  ]);

  return reply<RunNextResponse>({ ok: true, waveToken: nextToken, reinforceArmed, airdropArmed, checkpoint: checked.checkpoint });
}

async function runResume(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const db = env.ACCOUNTS_DB;
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const mod = await moderationStatus(db, user.id);
  if (mod.suspended) return failure('account_suspended', 403);

  const body = await readBody(request, 1024);
  if (!body) return failure('invalid_request', 400);
  const saveRow = await db.prepare('SELECT checkpoint_json FROM account_saves WHERE user_id = ?1')
    .bind(user.id).first<{ checkpoint_json: string | null }>();
  const cp = saveRow?.checkpoint_json ? sanitizeCheckpoint(parseJson(saveRow.checkpoint_json)) : null;
  if (!cp || cp.runId !== body.runId) return failure('run_expired', 409);

  if (!(await verifyCheckpoint(env.PASSWORD_PEPPER, cp))) {
    return recordViolation(db, user.id, cp.runId ?? null, 'forged_checkpoint', 3, {});
  }
  const session = await loadActiveRun(db, user.id, cp.runId);
  if (!session || session.status !== 'active' || session.wave !== cp.wave) {
    return failure('run_expired', 409);
  }
  const waveToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, session.wave, session.chain_hash);
  return reply<RunResumeResponse>({ ok: true, waveToken, checkpoint: cp });
}

async function runFinish(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const db = env.ACCOUNTS_DB;
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const mod = await moderationStatus(db, user.id);
  if (mod.suspended) return failure('account_suspended', 403);

  const body = await readBody(request, 8192);
  if (!body || typeof body.waveToken !== 'string') return failure('invalid_request', 400);
  const session = await loadActiveRun(db, user.id, body.runId);
  if (!session || session.status !== 'active') return failure('run_expired', 409);

  const expectedToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, session.wave, session.chain_hash);
  if (!timingEqualHex(body.waveToken, expectedToken)) {
    return recordViolation(db, user.id, session.id, 'invalid_wave_token', 3, { op: 'finish' });
  }

  const wave = asNonNegInt(body.wave, 9999);
  const score = asNonNegInt(body.score);
  const credits = asNonNegInt(body.credits, 10_000_000);
  const kills = asNonNegInt(body.kills, 1_000_000);
  const shots = asNonNegInt(body.shots, 10_000_000);
  const hits = asNonNegInt(body.hits, 10_000_000);
  const accuracy = asNonNegInt(body.accuracy, 100);
  const intact = asNonNegInt(body.intact, 3);
  const time = asNonNegFloat(body.time);
  const waveTime = asNonNegFloat(body.waveTime);
  const cells = asCells(body.cells);
  const tamperFlags = asTamperFlags(body.tamperFlags);
  if (
    !isGameMode(body.mode) || !isDifficultyKey(body.difficulty) || !isRunOutcome(body.outcome) ||
    wave === null || score === null || credits === null || kills === null ||
    shots === null || hits === null || accuracy === null || intact === null ||
    time === null || waveTime === null || cells === null || tamperFlags === null ||
    typeof body.reinforced !== 'boolean'
  ) return failure('invalid_request', 400);

  if (tamperFlags.length > 0) {
    return recordViolation(db, user.id, session.id, 'client_tamper', 3, { wave, tamperFlags });
  }
  if (body.mode !== session.mode || body.difficulty !== session.difficulty || wave !== session.wave + 1) {
    return recordViolation(db, user.id, session.id, 'finish_state_mismatch', 3, { wave, expectedWave: session.wave + 1 });
  }
  if (body.reinforced !== Boolean(session.reinforce_armed)) {
    return recordViolation(db, user.id, session.id, 'reinforce_forge', 3, { wave, op: 'finish' });
  }
  if (typeof body.airdropped === 'boolean' && body.airdropped !== Boolean(session.airdrop_armed)) {
    return recordViolation(db, user.id, session.id, 'reinforce_forge', 3, { wave, op: 'finish_airdrop' });
  }
  if (body.outcome === 'win' && (isEndlessMode(session.mode) || wave !== data.FINAL_WAVE || intact < 1)) {
    return recordViolation(db, user.id, session.id, 'impossible_win', 3, { mode: session.mode, wave, intact });
  }
  if (body.outcome === 'lost' && intact !== 0) {
    return recordViolation(db, user.id, session.id, 'invalid_lost_intact', 2, { intact });
  }

  const saveRow = await db.prepare('SELECT records_json, settings_json, checkpoint_json FROM account_saves WHERE user_id = ?1')
    .bind(user.id).first<SaveRow>();
  const prevCp = saveRow?.checkpoint_json ? sanitizeCheckpoint(parseJson(saveRow.checkpoint_json)) : null;
  const prevCellBBreached = prevCp ? prevCp.cells[1] === 0 : false;
  const bounds = computeWaveBounds(
    wave, session.difficulty, Boolean(session.reinforce_armed), prevCellBBreached || cells[1] === 0,
    isCollectiveMode(session.mode), Boolean(session.airdrop_armed),
  );

  const dScore = score - session.score;
  const dCredits = credits - session.credits;
  const dKills = kills - session.kills;
  const dShots = shots - session.shots;
  const dHits = hits - session.hits;
  const dTime = time - session.game_time;
  const now = Date.now();
  const realWaveSec = (now - session.wave_started_at) / 1000;

  if (dScore < 0 || dScore > bounds.maxWaveScore) {
    return recordViolation(db, user.id, session.id, 'score_overflow', dScore > bounds.maxWaveScore * 1.5 ? 3 : 2, { wave, dScore, max: bounds.maxWaveScore });
  }
  if (dCredits < 0 || dCredits > bounds.maxWaveCredits) {
    return recordViolation(db, user.id, session.id, 'credits_overflow', dCredits > bounds.maxWaveCredits * 1.5 ? 3 : 2, { wave, dCredits, max: bounds.maxWaveCredits });
  }
  if (dKills < 0 || dKills > bounds.maxWaveKills) {
    return recordViolation(db, user.id, session.id, 'kills_overflow', 3, { wave, dKills, max: bounds.maxWaveKills });
  }
  if (dShots < 0 || dShots > maxShotsForTime(waveTime) || dHits < 0 || dHits > dShots) {
    return recordViolation(db, user.id, session.id, 'combat_stats_tamper', 3, { wave, dShots, dHits, waveTime });
  }
  const expectedAcc = shots > 0 ? Math.round((hits / shots) * 100) : 0;
  if (Math.abs(accuracy - expectedAcc) > 1) {
    return recordViolation(db, user.id, session.id, 'accuracy_tamper', 2, { accuracy, expectedAcc });
  }
  if (body.outcome === 'win' && (waveTime < bounds.minWaveTime || dTime < bounds.minWaveTime * 0.85)) {
    return recordViolation(db, user.id, session.id, 'impossible_fast_win', 3, { wave, waveTime, dTime, min: bounds.minWaveTime });
  }
  if (waveTime > realWaveSec + 4.5) {
    return recordViolation(db, user.id, session.id, 'speedhack_wallclock', 3, { wave, waveTime, realWaveSec });
  }

  const records: CloudRecords = saveRow ? (sanitizeRecords(parseJson(saveRow.records_json)) ?? {}) : {};
  const recordKey = `${session.mode}_${session.difficulty}`;
  const recordUpdated = score > (records[recordKey] ?? 0);
  if (recordUpdated) records[recordKey] = score;

  const durationSec = Math.floor(time);
  const nextChain = await hmacHex(env.PASSWORD_PEPPER, `f:${session.chain_hash}:${wave}:${score}:${body.outcome}`);
  const stmts: D1PreparedStatement[] = [
    db.prepare(`
      UPDATE run_sessions SET status = 'finished', wave = ?1, score = ?2, credits = ?3, kills = ?4, shots = ?5, hits = ?6, game_time = ?7, updated_at = ?8, chain_hash = ?9
      WHERE id = ?10 AND user_id = ?11
    `).bind(wave, score, credits, kills, shots, hits, time, now, nextChain, session.id, user.id),
    db.prepare(`
      INSERT INTO account_saves (user_id, records_json, settings_json, checkpoint_json, updated_at)
      VALUES (?1, ?2, ?3, NULL, ?4)
      ON CONFLICT (user_id) DO UPDATE SET
        records_json = excluded.records_json,
        checkpoint_json = NULL,
        updated_at = excluded.updated_at
    `).bind(user.id, JSON.stringify(records), saveRow?.settings_json ?? '{}', now),
  ];

  let leaderboard: Extract<LeaderboardSubmitResponse, { entry: LeaderboardEntry }> | null = null;
  if (score > 0 && isRankedMode(session.mode)) {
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
      user.id, session.mode, session.difficulty, score, wave, kills, accuracy, intact, durationSec, body.outcome, now,
    ).run();
    await db.batch(stmts);
    const row = await db.prepare(`
      SELECT l.user_id, u.username, l.score, l.wave, l.kills, l.accuracy, l.intact, l.duration_sec, l.outcome, l.achieved_at
      FROM leaderboard_entries l
      JOIN account_users u ON u.id = l.user_id
      WHERE l.mode = ?1 AND l.difficulty = ?2 AND l.user_id = ?3
    `).bind(session.mode, session.difficulty, user.id).first<LeaderboardRow>();
    if (row) {
      const rank = await computeRank(db, session.mode, session.difficulty, row);
      leaderboard = { entry: toLeaderboardEntry(row, rank, user.id), improved: (upsert.meta.changes ?? 0) > 0 };
    }
  } else {
    await db.batch(stmts);
  }

  return reply<RunFinishResponse>({ ok: true, recordUpdated, records, leaderboard });
}

async function runContinue(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return failure('invalid_request', 403);
  const db = env.ACCOUNTS_DB;
  const user = await sessionUser(request, db);
  if (!user) return failure('unauthorized', 401);
  const mod = await moderationStatus(db, user.id);
  if (mod.suspended) return failure('account_suspended', 403);

  const body = await readBody(request, 1024);
  if (!body || typeof body.waveToken !== 'string') return failure('invalid_request', 400);
  const session = await loadActiveRun(db, user.id, body.runId);
  if (!session || session.status !== 'finished' || isEndlessMode(session.mode) || session.wave !== data.FINAL_WAVE) {
    return failure('run_expired', 409);
  }

  const expectedToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, session.wave, session.chain_hash);
  if (!timingEqualHex(body.waveToken, expectedToken)) {
    return recordViolation(db, user.id, session.id, 'invalid_wave_token', 3, { op: 'continue' });
  }

  const now = Date.now();
  const nextMode = toGameMode(true, isCollectiveMode(session.mode));
  const reinforceArmed = rollReinforceArmed(session.wave + 1, session.difficulty);
  const airdropArmed = rollAirdropArmed(session.wave + 1, nextMode, session.difficulty);
  const nextChain = await hmacHex(env.PASSWORD_PEPPER, `c:${session.chain_hash}:${now}`);
  const nextToken = await makeWaveToken(env.PASSWORD_PEPPER, session.id, session.wave, nextChain);

  await db.prepare(`
    UPDATE run_sessions SET mode = ?1, status = 'active', reinforce_armed = ?2, airdrop_armed = ?3, wave_started_at = ?4, updated_at = ?4, chain_hash = ?5
    WHERE id = ?6 AND user_id = ?7
  `).bind(nextMode, reinforceArmed ? 1 : 0, airdropArmed ? 1 : 0, now, nextChain, session.id, user.id).run();

  return reply<RunContinueResponse>({ ok: true, waveToken: nextToken, reinforceArmed, airdropArmed });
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
        if (request.method === 'POST') {
          if (!sameOrigin(request)) return failure('invalid_request', 403);
          const user = await sessionUser(request, env.ACCOUNTS_DB);
          if (!user) return failure('unauthorized', 401);
          return failure('invalid_request', 403);
        }
        return failure('invalid_request', 405, { Allow: 'GET, POST' });
      }
      if (path === '/api/run/start' && request.method === 'POST') return await runStart(request, env);
      if (path === '/api/run/wave' && request.method === 'POST') return await runWave(request, env);
      if (path === '/api/run/armory' && request.method === 'POST') return await runArmory(request, env);
      if (path === '/api/run/next' && request.method === 'POST') return await runNext(request, env);
      if (path === '/api/run/resume' && request.method === 'POST') return await runResume(request, env);
      if (path === '/api/run/finish' && request.method === 'POST') return await runFinish(request, env);
      if (path === '/api/run/continue' && request.method === 'POST') return await runContinue(request, env);
      return failure('invalid_request', 404);
    } catch {
      return failure('unavailable', 503);
    }
  },
} satisfies ExportedHandler<Env>;
