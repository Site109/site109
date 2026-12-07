export type CoopDifficulty = 'safe' | 'euclid' | 'keter';
export type CoopPhase = 'lobby' | 'combat' | 'armory' | 'ended';
export type CoopRole = 'host' | 'peer';

export const COOP_MAX_PLAYERS = 4;
export const COOP_LOBBY_NAME = '__lobby__';
export const COOP_CODE_RE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4,8}$/;
export const COOP_COLORS = ['#e9a23b', '#5cc6ff', '#7ee0a0', '#c38bff'] as const;

export interface CoopMember {
  id: string;
  name: string;
  colorIdx: number;
  ready: boolean;
  host: boolean;
  hp: number;
  maxHp: number;
  down: boolean;
  kills: number;
}

export interface CoopRoomState {
  code: string;
  phase: CoopPhase;
  difficulty: CoopDifficulty;
  endless: boolean;
  isPublic: boolean;
  wave: number;
  hostId: string;
  members: CoopMember[];
}

export interface CoopRoomSummary {
  code: string;
  host: string;
  players: number;
  max: number;
  difficulty: CoopDifficulty;
  endless: boolean;
  wave: number;
  phase: CoopPhase;
  updatedAt: number;
}

export interface CoopRemotePose {
  id: string;
  x: number;
  y: number;
  an: number;
  wp: number;
  fl: number;
  hp: number;
  mhp: number;
  ar: number;
  mar: number;
  dn: number;
  kl: number;
}

export interface CoopWorldEnemy {
  id: number;
  tp: string;
  x: number;
  y: number;
  an: number;
  hp: number;
  mx: number;
  lk: number;
  la: number;
  wd: number;
  el: number;
  hn: number;
  pl: number;
}

export interface CoopWorldAnomaly {
  ci: number;
  kd: string;
  x: number;
  y: number;
  an: number;
  hp: number;
  mx: number;
  dm: number;
  rc: number;
}

export interface CoopWorldCell {
  hp: number;
  ch?: { x: number; y: number; fu: number; pr: number } | null;
}

export interface CoopWorldDevice {
  tp: 'frag' | 'scp018' | 'sentry';
  x: number;
  y: number;
  an?: number;
  lf: number;
  dr: number;
}

export interface CoopWorldDrop {
  x: number;
  y: number;
  kd: 'ammo' | 'plate' | 'med';
  lf: number;
}

export interface CoopWorldSnapshot {
  w: number;
  tm: number;
  wt: number;
  al: number;
  hs: number;
  sc: number;
  ph: 'combat' | 'armory' | 'finished';
  rs: 'win' | 'kia' | 'lost' | null;
  bn?: { title: string; subtitle: string; vars: Record<string, string | number>; rem: number; end?: boolean } | null;
  cl: CoopWorldCell[];
  en: CoopWorldEnemy[];
  an: CoopWorldAnomaly[];
  dv: CoopWorldDevice[];
  dr: CoopWorldDrop[];
  pl: CoopRemotePose[];
}

export type CoopEventKind =
  | 'shot'
  | 'frag'
  | 'ball'
  | 'sentry'
  | 'heal'
  | 'cola'
  | 'dmg'
  | 'credit'
  | 'fx'
  | 'sound'
  | 'note'
  | 'loadout'
  | 'revived'
  | 'repair'
  | 'pickup'
  | 'boom';

export type CoopClientMessage =
  | { t: 'ready'; ready: boolean }
  | { t: 'cfg'; difficulty?: CoopDifficulty; endless?: boolean; isPublic?: boolean }
  | { t: 'start' }
  | { t: 'next'; endless?: boolean }
  | {
    t: 'pose';
    x: number;
    y: number;
    an: number;
    wp: number;
    fl: number;
    hp: number;
    mhp: number;
    ar: number;
    mar: number;
    dn: number;
    kl: number;
    it: boolean;
  }
  | { t: 'ev'; k: CoopEventKind; to?: string; d: Record<string, unknown> }
  | { t: 'world'; snap: CoopWorldSnapshot }
  | { t: 'ping'; ts: number };

export type CoopServerMessage =
  | { t: 'welcome'; selfId: string; state: CoopRoomState }
  | { t: 'room'; state: CoopRoomState }
  | { t: 'notice'; key: string; vars?: Record<string, string | number> }
  | { t: 'pose'; from: string; x: number; y: number; an: number; wp: number; fl: number; hp: number; mhp: number; ar: number; mar: number; dn: number; kl: number; it: boolean }
  | { t: 'ev'; from: string; k: CoopEventKind; d: Record<string, unknown> }
  | { t: 'world'; from: string; snap: CoopWorldSnapshot }
  | { t: 'pong'; ts: number }
  | { t: 'error'; code: string };

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function sanitizeCallsign(raw: string): string {
  const cleaned = raw.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 20);
  return cleaned || 'Agent';
}
