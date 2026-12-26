export type AccountRequest = { action: 'logout' } | { action: 'register' | 'login'; username: string; password: string };
export type AccountError = 'invalid_request' | 'invalid_username' | 'invalid_password' | 'username_taken' |
  'invalid_credentials' | 'rate_limited' | 'unauthorized' | 'unavailable' |
  'cheat_detected' | 'account_suspended' | 'run_expired';
export type AccountResponse = { username: string | null; suspended?: boolean; flags?: number } | { error: AccountError };
export type ApiResult<T> = T | { error: AccountError };

export type AnnouncementLevel = 'info' | 'event' | 'maintenance' | 'urgent';

export interface AnnouncementItem {
  id: string;
  level: AnnouncementLevel;
  pinned: boolean;
  title: { en: string; zh: string };
  body: { en: string; zh: string };
  publishedAt: number;
  endsAt: number | null;
}

export interface AnnouncementsResponse {
  items: AnnouncementItem[];
  serverTime: number;
}

export type ProposalCategory = 'gameplay' | 'map' | 'weapon' | 'ui' | 'other';
export type ProposalStatus = 'open' | 'accepted' | 'shipped' | 'declined';

export interface ProposalItem {
  id: string;
  code: string;
  category: ProposalCategory;
  status: ProposalStatus;
  title: string;
  body: string;
  authorName: string;
  upvotes: number;
  downvotes: number;
  commentCount: number;
  myVote: -1 | 0 | 1;
  createdAt: number;
}

export interface ProposalComment {
  id: string;
  authorName: string;
  body: string;
  createdAt: number;
}

export interface ProposalsResponse {
  items: ProposalItem[];
  serverTime: number;
}

export interface ProposalDetailResponse {
  proposal: ProposalItem;
  comments: ProposalComment[];
}

export interface ProposalVoteResponse {
  upvotes: number;
  downvotes: number;
  myVote: -1 | 0 | 1;
}

export type GameMode = 'operation' | 'endless' | 'collective' | 'collective_endless';
export type DifficultyKey = 'safe' | 'euclid' | 'keter';
export type RunOutcome = 'win' | 'kia' | 'lost';

export const LEADERBOARD_MODES: readonly GameMode[] = ['operation', 'endless'];
export const DIFFICULTY_KEYS: readonly DifficultyKey[] = ['safe', 'euclid', 'keter'];
export const RECORD_KEYS: readonly string[] = [
  'operation_safe', 'operation_euclid', 'operation_keter',
  'endless_safe', 'endless_euclid', 'endless_keter',
  'collective_safe', 'collective_euclid', 'collective_keter',
  'collective_endless_safe', 'collective_endless_euclid', 'collective_endless_keter',
];

export function isCollectiveMode(mode: GameMode): boolean {
  return mode === 'collective' || mode === 'collective_endless';
}

export function isEndlessMode(mode: GameMode): boolean {
  return mode === 'endless' || mode === 'collective_endless';
}

export function isRankedMode(mode: GameMode): boolean {
  return mode === 'operation' || mode === 'endless';
}

export function toGameMode(endless: boolean, collective: boolean): GameMode {
  if (collective) return endless ? 'collective_endless' : 'collective';
  return endless ? 'endless' : 'operation';
}

export type CloudRecords = Record<string, number>;

export interface CloudSettings {
  master: number;
  music: number;
  sfx: number;
  shake: number;
  dmgNums: boolean;
  lang: 'en' | 'zh';
  difficulty: number;
  hints: boolean;
  rumble: boolean;
  cleanHud: boolean;
  lowPerf?: boolean;
  touchFireMode?: 'stick' | 'button' | 'both';
}

export interface SavedArm {
  owned: boolean;
  mag: number;
  reserve: number;
}

export interface SavedAnomaly {
  cell: number;
  x: number;
  y: number;
  angle: number;
  health: number;
  dormant: number;
  cd: number;
}

export interface SavedSentry {
  x: number;
  y: number;
  angle: number;
  life: number;
  duration: number;
}

export interface RunCheckpoint {
  version: 1;
  runId?: string;
  sig?: string;
  endless: boolean;
  collective?: boolean;
  autoFireUsed?: boolean;
  difficulty: DifficultyKey;
  wave: number;
  score: number;
  credits: number;
  time: number;
  kills: number;
  shots: number;
  hits: number;
  best: number;
  bonus: number;
  restored: number;
  waveKills: number;
  waveShots: number;
  waveHits: number;
  up: Record<'dmg' | 'reload' | 'hp' | 'armor' | 'dash' | 'ammo', number>;
  inventory: Record<'frag' | 'scp500' | 'scp018' | 'scp207' | 'sentry', number>;
  player: {
    x: number;
    y: number;
    angle: number;
    hp: number;
    armor: number;
    weapon: number;
    cola: number;
    warned: boolean;
    arms: SavedArm[];
  };
  cells: number[];
  anomalies: SavedAnomaly[];
  devices: SavedSentry[];
  updatedAt: number;
}

export interface CloudSaveData {
  records: CloudRecords;
  settings: Partial<CloudSettings>;
  checkpoint: RunCheckpoint | null;
  updatedAt: number;
}

export type CloudSaveResponse = { save: CloudSaveData | null } | { error: AccountError };
export type CloudSavePutResponse = { ok: true; updatedAt: number } | { error: AccountError };

export interface LeaderboardEntry {
  rank: number;
  username: string;
  score: number;
  wave: number;
  kills: number;
  accuracy: number;
  intact: number;
  time: number;
  outcome: RunOutcome;
  achievedAt: number;
  version?: string;
  isSelf?: boolean;
  flagged?: boolean;
  flagCount?: number;
}

export type LeaderboardResponse = {
  mode: GameMode;
  difficulty: DifficultyKey;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  total: number;
} | { error: AccountError };

export type LeaderboardSubmitResponse = {
  entry: LeaderboardEntry;
  improved: boolean;
} | { error: AccountError };

export interface RunStartResponse {
  runId: string;
  waveToken: string;
  reinforceArmed: boolean;
  airdropArmed?: boolean;
}

export interface RunWaveRequest {
  runId: string;
  waveToken: string;
  clientVersion?: string;
  wave: number;
  score: number;
  credits: number;
  kills: number;
  shots: number;
  hits: number;
  time: number;
  waveTime: number;
  waveKills: number;
  waveShots: number;
  waveHits: number;
  cells: number[];
  reinforced: boolean;
  airdropped?: boolean;
  autoFireUsed?: boolean;
  checkpoint: RunCheckpoint;
  tamperFlags: string[];
}

export interface RunWaveResponse {
  ok: true;
  waveToken: string;
  checkpoint: RunCheckpoint | null;
  updatedAt: number;
  versionOutdated?: boolean;
}

export interface RunNextRequest {
  runId: string;
  waveToken: string;
  clientVersion?: string;
  checkpoint: RunCheckpoint;
}

export interface RunNextResponse {
  ok: true;
  waveToken: string;
  reinforceArmed: boolean;
  airdropArmed?: boolean;
  checkpoint: RunCheckpoint;
}

export interface RunArmoryRequest {
  runId: string;
  waveToken: string;
  clientVersion?: string;
  checkpoint: RunCheckpoint;
}

export interface RunArmoryResponse {
  ok: true;
  checkpoint: RunCheckpoint;
  updatedAt: number;
}

export interface RunResumeRequest {
  runId: string;
  clientVersion?: string;
}

export interface RunResumeResponse {
  ok: true;
  waveToken: string;
  checkpoint: RunCheckpoint;
}

export interface RunFinishRequest {
  runId: string;
  waveToken: string;
  clientVersion?: string;
  mode: GameMode;
  difficulty: DifficultyKey;
  wave: number;
  score: number;
  credits: number;
  kills: number;
  shots: number;
  hits: number;
  accuracy: number;
  intact: number;
  time: number;
  waveTime: number;
  cells: number[];
  reinforced: boolean;
  airdropped?: boolean;
  autoFireUsed?: boolean;
  outcome: RunOutcome;
  tamperFlags: string[];
}

export interface RunFinishResponse {
  ok: true;
  recordUpdated: boolean;
  records: CloudRecords;
  leaderboard: Extract<LeaderboardSubmitResponse, { entry: LeaderboardEntry }> | null;
  versionOutdated?: boolean;
  autoFireUnranked?: boolean;
  flaggedWarning?: boolean;
}

export interface RunContinueRequest {
  runId: string;
  waveToken: string;
  clientVersion?: string;
}

export interface RunContinueResponse {
  ok: true;
  waveToken: string;
  reinforceArmed: boolean;
  airdropArmed?: boolean;
}

export function normalizedUsername(value: string): string | null {
  const name = value.normalize('NFKC').trim();
  return /^[\p{L}\p{N}_-]{3,24}$/u.test(name) ? name : null;
}

export function validPassword(value: string): boolean {
  return value.length <= 128 && Array.from(value).length >= 8;
}

export function isGameMode(value: unknown): value is GameMode {
  return value === 'operation' || value === 'endless' || value === 'collective' || value === 'collective_endless';
}

export function isDifficultyKey(value: unknown): value is DifficultyKey {
  return value === 'safe' || value === 'euclid' || value === 'keter';
}

export function isRunOutcome(value: unknown): value is RunOutcome {
  return value === 'win' || value === 'kia' || value === 'lost';
}

export function asInt(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.floor(value);
  return rounded >= min && rounded <= max ? rounded : null;
}

export function asFloat(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value >= min && value <= max ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function sanitizeRecords(raw: unknown): CloudRecords | null {
  const input = asRecord(raw);
  if (!input) return null;
  const clean: CloudRecords = {};
  for (const key of RECORD_KEYS) {
    const score = asInt(input[key], 0, 100_000_000);
    if (score !== null && score > 0) clean[key] = score;
  }
  return clean;
}

export function sanitizeSettings(raw: unknown): Partial<CloudSettings> | null {
  const input = asRecord(raw);
  if (!input) return null;
  const clean: Partial<CloudSettings> = {};
  for (const key of ['master', 'music', 'sfx', 'shake'] as const) {
    const value = asFloat(input[key], 0, 1);
    if (value !== null) clean[key] = value;
  }
  const difficulty = asInt(input.difficulty, 0, 2);
  if (difficulty !== null) clean.difficulty = difficulty;
  for (const key of ['dmgNums', 'hints', 'rumble', 'cleanHud', 'lowPerf'] as const) {
    if (typeof input[key] === 'boolean') clean[key] = input[key];
  }
  if (input.lang === 'en' || input.lang === 'zh') clean.lang = input.lang;
  if (input.touchFireMode === 'stick' || input.touchFireMode === 'button' || input.touchFireMode === 'both') {
    clean.touchFireMode = input.touchFireMode;
  }
  return clean;
}

const UPGRADE_MAX: Record<'dmg' | 'reload' | 'hp' | 'armor' | 'dash' | 'ammo', number> = {
  dmg: 4, reload: 3, hp: 3, armor: 3, dash: 2, ammo: 3,
};
const ITEM_MAX: Record<'frag' | 'scp500' | 'scp018' | 'scp207' | 'sentry', number> = {
  frag: 6, scp500: 3, scp018: 2, scp207: 3, sentry: 2,
};

export function sanitizeCheckpoint(raw: unknown): RunCheckpoint | null {
  const input = asRecord(raw);
  if (!input || input.version !== 1 || typeof input.endless !== 'boolean' || !isDifficultyKey(input.difficulty)) return null;
  const wave = asInt(input.wave, 1, input.endless ? 9999 : 9);
  const score = asInt(input.score, 0, 100_000_000);
  const credits = asInt(input.credits, 0, 10_000_000);
  const time = asFloat(input.time, 0, 864_000);
  const kills = asInt(input.kills, 0, 1_000_000);
  const shots = asInt(input.shots, 0, 10_000_000);
  const hits = asInt(input.hits, 0, 10_000_000);
  const best = asInt(input.best, 0, 1_000_000);
  const bonus = asInt(input.bonus, 0, 10_000_000);
  const restored = asFloat(input.restored, 0, 500);
  const waveKills = asInt(input.waveKills, 0, 1_000_000);
  const waveShots = asInt(input.waveShots, 0, 10_000_000);
  const waveHits = asInt(input.waveHits, 0, 10_000_000);
  const updatedAt = asInt(input.updatedAt, 0, 9_999_999_999_999);
  if (
    wave === null || score === null || credits === null || time === null || kills === null ||
    shots === null || hits === null || best === null || bonus === null || restored === null ||
    waveKills === null || waveShots === null || waveHits === null || updatedAt === null
  ) return null;

  const rawUp = asRecord(input.up);
  const rawInv = asRecord(input.inventory);
  const rawPlayer = asRecord(input.player);
  if (!rawUp || !rawInv || !rawPlayer || !Array.isArray(input.cells) || input.cells.length !== 3) return null;

  const up = {} as RunCheckpoint['up'];
  for (const key of ['dmg', 'reload', 'hp', 'armor', 'dash', 'ammo'] as const) {
    const val = asInt(rawUp[key], 0, UPGRADE_MAX[key]);
    if (val === null) return null;
    up[key] = val;
  }

  const inventory = {} as RunCheckpoint['inventory'];
  for (const key of ['frag', 'scp500', 'scp018', 'scp207', 'sentry'] as const) {
    const val = asInt(rawInv[key], 0, ITEM_MAX[key]);
    if (val === null) return null;
    inventory[key] = val;
  }

  const cells: number[] = [];
  for (const c of input.cells) {
    const hp = asInt(c, 0, 100);
    if (hp === null) return null;
    cells.push(hp);
  }
  if (cells.every(hp => hp === 0)) return null;

  const px = asFloat(rawPlayer.x, 0, 10_000);
  const py = asFloat(rawPlayer.y, 0, 10_000);
  const angle = asFloat(rawPlayer.angle, -100, 100);
  const hp = asFloat(rawPlayer.hp, 1, 500);
  const armor = asFloat(rawPlayer.armor, 0, 500);
  const weapon = asInt(rawPlayer.weapon, 0, 8);
  const cola = asFloat(rawPlayer.cola, 0, 600);
  if (
    px === null || py === null || angle === null || hp === null || armor === null ||
    weapon === null || cola === null || typeof rawPlayer.warned !== 'boolean' ||
    !Array.isArray(rawPlayer.arms) || rawPlayer.arms.length < 6 || rawPlayer.arms.length > 9
  ) return null;

  const arms: SavedArm[] = [];
  for (const rawArm of rawPlayer.arms) {
    const arm = asRecord(rawArm);
    if (!arm || typeof arm.owned !== 'boolean') return null;
    const mag = asFloat(arm.mag, 0, 500);
    // Infinity serializes to null or -1; finite reserve is capped safely.
    const reserve = arm.reserve === null ? -1 : asInt(arm.reserve, -1, 10_000);
    if (mag === null || reserve === null) return null;
    arms.push({ owned: arm.owned, mag, reserve });
  }
  if (!arms[weapon]?.owned) return null;

  const anomalies: SavedAnomaly[] = [];
  if (Array.isArray(input.anomalies) && input.anomalies.length <= 3) {
    for (const rawA of input.anomalies) {
      const a = asRecord(rawA);
      if (!a) return null;
      const cell = asInt(a.cell, 0, 2);
      const ax = asFloat(a.x, 0, 10_000);
      const ay = asFloat(a.y, 0, 10_000);
      const aAngle = asFloat(a.angle, -100, 100);
      const health = asFloat(a.health, 1, 2000);
      const dormant = asFloat(a.dormant, 0, 600);
      const cd = asFloat(a.cd, 0, 600);
      if (cell === null || ax === null || ay === null || aAngle === null || health === null || dormant === null || cd === null) return null;
      anomalies.push({ cell, x: ax, y: ay, angle: aAngle, health, dormant, cd });
    }
  }

  const devices: SavedSentry[] = [];
  if (Array.isArray(input.devices) && input.devices.length <= 8) {
    for (const rawD of input.devices) {
      const d = asRecord(rawD);
      if (!d) return null;
      const dx = asFloat(d.x, 0, 10_000);
      const dy = asFloat(d.y, 0, 10_000);
      const dAngle = asFloat(d.angle, -100, 100);
      const life = asFloat(d.life, 0, 300);
      const duration = asFloat(d.duration, 1, 300);
      if (dx === null || dy === null || dAngle === null || life === null || duration === null) return null;
      devices.push({ x: dx, y: dy, angle: dAngle, life, duration });
    }
  }

  return {
    version: 1,
    runId: typeof input.runId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(input.runId) ? input.runId : undefined,
    sig: typeof input.sig === 'string' && /^[a-f0-9]{64}$/.test(input.sig) ? input.sig : undefined,
    endless: input.endless,
    collective: Boolean(input.collective),
    ...(input.autoFireUsed ? { autoFireUsed: true } : {}),
    difficulty: input.difficulty,
    wave,
    score,
    credits,
    time,
    kills,
    shots,
    hits,
    best,
    bonus,
    restored,
    waveKills,
    waveShots,
    waveHits,
    up,
    inventory,
    player: { x: px, y: py, angle, hp, armor, weapon, cola, warned: rawPlayer.warned, arms },
    cells,
    anomalies,
    devices,
    updatedAt,
  };
}
