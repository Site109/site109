/* Static game data: weapons, hostiles, waves, shop */

export type DifficultyId = 'safe' | 'euclid' | 'keter';
export interface Difficulty {
  id: DifficultyId;
  hp: number; dmg: number; count: number; reward: number; charge: number; score: number; fuse: number;
  fireRecovery: number;
}

export type WeaponId = 'p9' | 'k17' | 'b12' | 'lmg' | 'tesla' | 'lance' | 'viper' | 'rpg' | 'vulcan';
interface WeaponBase {
  id: WeaponId; dmg: number; rate: number; mag: number; reserve: number; reload: number;
  spread: number; pellets: number; speed: number; knock: number; recoil: number;
  shake: number; sound: string; cost: number; color: string; len: number;
  moveMul?: number; falloff?: number;
}

export type Weapon = WeaponBase & (
  | { type?: undefined; regen?: undefined; blast?: undefined }
  | { type: 'tesla'; regen: number; range: number; chain: number; chainRange: number; blast?: undefined }
  | { type: 'rail'; regen?: undefined; blast?: undefined }
  | { type: 'rocket'; regen?: undefined; blast: number }
);

export interface EnemyDefinition {
  hp: number; speed: number; r: number; reward: number; score: number;
  boss?: boolean;
  frontGuard?: { halfAngle: number; damageTaken: number; turnRate: number };
}

export interface AllyDefinition {
  hp: number; armor: number; speed: number; r: number; range: number;
  frontGuard?: { halfAngle: number; damageTaken: number; turnRate: number };
}

const ALLY_TABLE = {
  rifleman: { hp: 190, armor: 85, speed: 148, r: 13, range: 450 },
  vanguard: { hp: 300, armor: 180, speed: 118, r: 15, range: 340,
    frontGuard: { halfAngle: Math.PI / 3.1, damageTaken: 0.28, turnRate: 6.4 } },
  medic: { hp: 175, armor: 75, speed: 152, r: 13, range: 400 },
  marksman: { hp: 155, armor: 60, speed: 126, r: 13, range: 760 },
} satisfies Record<string, AllyDefinition>;
export type AllyUnitType = keyof typeof ALLY_TABLE;
export type AllyType = AllyUnitType;
export const ALLY: Record<AllyUnitType, AllyDefinition> = ALLY_TABLE;
export const COLLECTIVE_ENEMY_MUL = 2.65;
export const COLLECTIVE_MAX_ALLIES = 16;

export type EntrySide = 'N' | 'W' | 'E' | 'S';
export interface Wave {
  units: Partial<Record<EnemyType, number>>;
  spawns: EntrySide[];
  boss?: 'exo' | 'archon';
  elite?: number;
  hpMul?: number;
}

export type ShopCategory = 'weapons' | 'supply' | 'anomalous' | 'upgrades' | 'site';
export type ItemId = 'frag' | 'sentry' | 'scp500' | 'scp018' | 'scp207';
export type UpgradeId = 'dmg' | 'reload' | 'hp' | 'armor' | 'dash' | 'ammo';
export type ShopEntry = { id: string; cat: ShopCategory } & (
  | { kind: 'weapon'; wpn: number; cost: number }
  | { kind: 'ammo' | 'heal' | 'armor'; cost: number }
  | { kind: 'item'; item: ItemId; max: number; cost: number }
  | { kind: 'upgrade'; up: UpgradeId; costs: number[] }
  | { kind: 'repair'; cell: number; cost: number }
);
export type AnomalyId = 'scp173' | 'scp049' | 'scp106';
export interface CellDefinition { scp: string; anomaly: AnomalyId }

const ANOMALY_BASE_HP: Record<AnomalyId, number> = {
  scp173: 2600,
  scp049: 2200,
  scp106: 2400,
};

export function anomalyMaxHealth(kind: AnomalyId, collective: boolean): number {
  return Math.round(ANOMALY_BASE_HP[kind] * (collective ? 1.85 : 1));
}

export const DIFFS: Difficulty[] = [
  { id: 'safe', hp: 0.8, dmg: 0.6, count: 0.85, reward: 1.2, charge: 40, score: 0.75, fuse: 18, fireRecovery: 1.08 },
  { id: 'euclid', hp: 1, dmg: 1, count: 1, reward: 1, charge: 50, score: 1, fuse: 15, fireRecovery: 1 },
  { id: 'keter', hp: 1.3, dmg: 1.45, count: 1.2, reward: 0.9, charge: 60, score: 1.6, fuse: 13, fireRecovery: 0.92 },
];

export const WEAPONS: Weapon[] = [
  { id: 'p9', dmg: 26, rate: 4.6, mag: 12, reserve: Infinity, reload: 1.0, spread: 0.028, pellets: 1, speed: 1500,
    knock: 70, recoil: 3, shake: 0.08, sound: 'pistol', cost: 0, color: '#ffd9a0', len: 14 },
  { id: 'k17', dmg: 18, rate: 10.5, mag: 30, reserve: 210, reload: 1.5, spread: 0.05, pellets: 1, speed: 1750,
    knock: 55, recoil: 2.2, shake: 0.07, sound: 'rifle', cost: 0, color: '#ffe0a8', len: 22 },
  { id: 'b12', dmg: 13, rate: 1.55, mag: 6, reserve: 42, reload: 2.0, spread: 0.26, pellets: 8, speed: 1350,
    knock: 260, recoil: 7, shake: 0.22, sound: 'shotgun', cost: 450, color: '#ffc58a', len: 20, falloff: 380 },
  { id: 'lmg', dmg: 21, rate: 13, mag: 90, reserve: 360, reload: 3.0, spread: 0.07, pellets: 1, speed: 1850,
    knock: 70, recoil: 2.6, shake: 0.09, sound: 'lmg', cost: 950, color: '#ffe6b0', len: 26, moveMul: 0.86 },
  { id: 'tesla', dmg: 36, rate: 6.5, mag: 40, reserve: Infinity, reload: 0, spread: 0, pellets: 1, speed: 0,
    knock: 40, recoil: 1.5, shake: 0.06, sound: 'tesla', cost: 1400, color: '#9fe8ff', len: 20,
    type: 'tesla', regen: 8, range: 470, chain: 3, chainRange: 190 },
  { id: 'lance', dmg: 190, rate: 1.15, mag: 5, reserve: 30, reload: 2.3, spread: 0, pellets: 1, speed: 0,
    knock: 320, recoil: 10, shake: 0.32, sound: 'rail', cost: 1250, color: '#ffb36b', len: 30, type: 'rail' },
  { id: 'viper', dmg: 14, rate: 3.4, mag: 14, reserve: 84, reload: 2.4, spread: 0.28, pellets: 7, speed: 1420,
    knock: 210, recoil: 5.5, shake: 0.18, sound: 'shotgun', cost: 1100, color: '#ffb870', len: 23, moveMul: 0.92, falloff: 410 },
  { id: 'rpg', dmg: 240, rate: 0.95, mag: 3, reserve: 18, reload: 2.5, spread: 0.015, pellets: 1, speed: 960,
    knock: 340, recoil: 11, shake: 0.36, sound: 'rail', cost: 1650, color: '#ff9052', len: 28, moveMul: 0.88, type: 'rocket', blast: 118 },
  { id: 'vulcan', dmg: 22, rate: 20, mag: 140, reserve: 560, reload: 3.4, spread: 0.085, pellets: 1, speed: 1950,
    knock: 75, recoil: 2.4, shake: 0.1, sound: 'lmg', cost: 1850, color: '#ffd166', len: 29, moveMul: 0.8 },
];

const ENEMY_TABLE = {
  trooper: { hp: 72, speed: 92, r: 13, reward: 12, score: 100 },
  breacher: { hp: 120, speed: 126, r: 14, reward: 18, score: 150 },
  sapper: { hp: 66, speed: 112, r: 13, reward: 26, score: 220 },
  marksman: { hp: 62, speed: 80, r: 13, reward: 24, score: 200 },
  gunner: { hp: 155, speed: 68, r: 15, reward: 34, score: 280 },
  grenadier: { hp: 110, speed: 82, r: 14, reward: 36, score: 300 },
  shield: { hp: 120, speed: 64, r: 15, reward: 30, score: 260,
    frontGuard: { halfAngle: Math.PI / 4, damageTaken: 0.5, turnRate: 3.2 } },
  adept: { hp: 96, speed: 86, r: 13, reward: 40, score: 320 },
  drone: { hp: 28, speed: 200, r: 10, reward: 8, score: 80 },
  apc: { hp: 780, speed: 62, r: 28, reward: 120, score: 1200,
    frontGuard: { halfAngle: Math.PI / 3.2, damageTaken: 0.55, turnRate: 1.35 } },
  exo: { hp: 3400, speed: 50, r: 34, reward: 450, score: 6000, boss: true },
  archon: { hp: 4400, speed: 70, r: 24, reward: 600, score: 9000, boss: true },
  pylon: { hp: 280, speed: 0, r: 16, reward: 20, score: 300 },
  zombie: { hp: 70, speed: 104, r: 13, reward: 4, score: 60 },
} satisfies Record<string, EnemyDefinition>;
export type EnemyType = keyof typeof ENEMY_TABLE;
export const ENEMY: Record<EnemyType, EnemyDefinition> = ENEMY_TABLE;

/* Scripted operation, waves 1 to 10 */
export const WAVES: Wave[] = [
  { units: { trooper: 7 }, spawns: ['N'] },
  { units: { trooper: 8, breacher: 3, sapper: 2 }, spawns: ['N', 'W'] },
  { units: { trooper: 8, breacher: 3, sapper: 3, marksman: 2 }, spawns: ['N', 'W', 'E'] },
  { units: { trooper: 8, breacher: 4, sapper: 3, marksman: 2, gunner: 1, shield: 2, drone: 4 }, spawns: ['N', 'W', 'E'] },
  { units: { trooper: 6, gunner: 2, drone: 5, sapper: 2 }, boss: 'exo', spawns: ['N', 'W', 'E'] },
  { units: { trooper: 8, breacher: 4, sapper: 4, marksman: 2, gunner: 2, grenadier: 1, shield: 2, adept: 2 }, spawns: ['N', 'W', 'E', 'S'] },
  { units: { trooper: 10, breacher: 5, sapper: 5, marksman: 3, gunner: 2, grenadier: 2, shield: 3, adept: 3, drone: 6 }, spawns: ['N', 'W', 'E', 'S'], elite: 0.15 },
  { units: { trooper: 6, breacher: 6, sapper: 7, gunner: 2, grenadier: 2, drone: 16 }, spawns: ['N', 'W', 'E', 'S'], elite: 0.2 },
  { units: { trooper: 12, breacher: 6, sapper: 6, marksman: 4, gunner: 3, grenadier: 2, shield: 4, adept: 4, drone: 8 }, spawns: ['N', 'W', 'E', 'S'], elite: 0.3 },
  { units: { trooper: 8, gunner: 2, grenadier: 2, shield: 3, sapper: 4, adept: 4, drone: 6 }, boss: 'archon', spawns: ['N', 'W', 'E', 'S'], elite: 0.3 },
];
export const FINAL_WAVE = 10;

export function waveUnitCount(rawCount: number, countMul: number, collective: boolean): number {
  return Math.max(1, Math.round(rawCount * countMul * (collective ? COLLECTIVE_ENEMY_MUL : 1)));
}

export function outskirtsApcCount(wave: number): number {
  return wave < 3 ? 0 : Math.min(3, Math.floor((wave - 1) / 2));
}

export const buildWave = function (n: number, _endless: boolean, collective = false): Wave {
  let def: Wave;
  if (n <= WAVES.length) {
    const wave = WAVES[n - 1];
    const spawns: EntrySide[] = collective
      ? (n === 1 ? ['N', 'W'] : n === 2 ? ['N', 'W', 'E'] : ['N', 'W', 'E', 'S'])
      : [...wave.spawns];
    def = { ...wave, units: { ...wave.units }, spawns };
  } else {
    const k = n - WAVES.length;
    const budget = (40 + k * 6) * (collective ? COLLECTIVE_ENEMY_MUL : 1);
    const weights = { trooper: 5, breacher: 3, sapper: 3, marksman: 2, gunner: 2, grenadier: 1.5, shield: 2, adept: 2, drone: 3 };
    const cost = { trooper: 1, breacher: 1.3, sapper: 1.4, marksman: 1.4, gunner: 1.9, grenadier: 2, shield: 1.8, adept: 2, drone: 0.6 };
    const units: Wave['units'] = {};
    let spent = 0;
    const keys = Object.keys(weights) as (keyof typeof weights)[];
    const total = keys.reduce((s, x) => s + weights[x], 0);
    while (spent < budget) {
      let r = Math.random() * total, t = keys[0];
      for (const x of keys) { r -= weights[x]; if (r <= 0) { t = x; break; } }
      units[t] = (units[t] || 0) + 1;
      spent += cost[t];
    }
    def = { units, spawns: ['N', 'W', 'E', 'S'], elite: Math.min(0.75, 0.3 + k * 0.04) };
    if (n % 5 === 0) def.boss = (n / 5) % 2 === 1 ? 'exo' : 'archon';
    def.hpMul = 1 + k * 0.07;
  }
  return def;
};

export function reinforceChance(wave: number, diffId: DifficultyId): number {
  const raw = 0.07 + Math.min(0.11, wave * 0.008) + (diffId === 'keter' ? 0.03 : diffId === 'safe' ? -0.02 : 0);
  return Math.min(0.2, Math.max(0.06, raw));
}

export function reinforcementCount(wave: number, countMul: number, collective = false): number {
  const base = Math.round((7 + Math.min(18, Math.floor(wave * 1.4))) * countMul * (collective ? 1.9 : 1));
  return Math.max(collective ? 14 : 8, base);
}

export function buildReinforcements(wave: number, countMul: number, collective = false): EnemyType[] {
  const pool: EnemyType[] = wave <= 1 ? ['trooper', 'trooper', 'breacher']
    : wave === 2 ? ['trooper', 'breacher', 'sapper']
    : wave <= 4 ? ['trooper', 'breacher', 'sapper', 'marksman', 'gunner', 'drone']
    : ['trooper', 'breacher', 'sapper', 'marksman', 'gunner', 'grenadier', 'shield', 'adept', 'drone'];
  const total = reinforcementCount(wave, countMul, collective);
  const units: EnemyType[] = [];
  for (let i = 0; i < total; i++) units.push(pool[Math.floor(Math.random() * pool.length)]);
  return units;
}

export function airdropChance(wave: number, diffId: DifficultyId): number {
  const raw = 0.11 + Math.min(0.13, wave * 0.013) + (diffId === 'keter' ? 0.04 : diffId === 'safe' ? -0.035 : 0);
  return Math.min(0.28, Math.max(0.08, raw));
}

export function airdropCount(wave: number, countMul: number): number {
  return Math.max(16, Math.round((15 + Math.min(26, Math.floor(wave * 2.2))) * countMul));
}

export function buildStrategicAirdrop(wave: number, countMul: number): EnemyType[] {
  const pool: EnemyType[] = wave <= 1 ? ['trooper', 'breacher', 'trooper']
    : wave === 2 ? ['trooper', 'breacher', 'sapper', 'breacher']
    : wave <= 4 ? ['trooper', 'breacher', 'sapper', 'marksman', 'gunner', 'shield', 'drone']
    : ['trooper', 'breacher', 'sapper', 'marksman', 'gunner', 'grenadier', 'shield', 'adept', 'drone'];
  const total = airdropCount(wave, countMul);
  const units: EnemyType[] = [];
  for (let i = 0; i < total; i++) units.push(pool[Math.floor(Math.random() * pool.length)]);
  return units;
}

export function initialAllySquad(): AllyUnitType[] {
  return ['rifleman', 'rifleman', 'vanguard', 'medic', 'marksman'];
}

export function buildAllyReinforcements(wave: number, existing: readonly AllyUnitType[]): AllyUnitType[] {
  const targetAdd = wave < 3 ? 3 : wave < 7 ? 4 : 5;
  const slots = Math.max(0, COLLECTIVE_MAX_ALLIES - existing.length);
  const count = Math.min(targetAdd, slots);
  if (count <= 0) return [];
  const counts: Record<AllyUnitType, number> = { rifleman: 0, vanguard: 0, medic: 0, marksman: 0 };
  for (const t of existing) counts[t]++;
  const picks: AllyUnitType[] = [];
  for (let i = 0; i < count; i++) {
    let pick: AllyUnitType;
    if (counts.medic < 2) pick = 'medic';
    else if (counts.vanguard < 3 && (counts.vanguard < counts.marksman || i === 0)) pick = 'vanguard';
    else if (counts.marksman < 2 && i % 2 === 1) pick = 'marksman';
    else pick = i % 3 === 0 && counts.vanguard < 3 ? 'vanguard' : 'rifleman';
    counts[pick]++;
    picks.push(pick);
  }
  return picks;
}

/* Shop catalogue. kind decides how it is applied in game.js */
export const SHOP: ShopEntry[] = [
  { id: 'w_b12', cat: 'weapons', kind: 'weapon', wpn: 2, cost: 450 },
  { id: 'w_lmg', cat: 'weapons', kind: 'weapon', wpn: 3, cost: 950 },
  { id: 'w_viper', cat: 'weapons', kind: 'weapon', wpn: 6, cost: 1100 },
  { id: 'w_lance', cat: 'weapons', kind: 'weapon', wpn: 5, cost: 1250 },
  { id: 'w_tesla', cat: 'weapons', kind: 'weapon', wpn: 4, cost: 1400 },
  { id: 'w_rpg', cat: 'weapons', kind: 'weapon', wpn: 7, cost: 1650 },
  { id: 'w_vulcan', cat: 'weapons', kind: 'weapon', wpn: 8, cost: 1850 },
  { id: 's_ammo', cat: 'supply', kind: 'ammo', cost: 90 },
  { id: 's_med', cat: 'supply', kind: 'heal', cost: 110 },
  { id: 's_armor', cat: 'supply', kind: 'armor', cost: 140 },
  { id: 's_frag', cat: 'supply', kind: 'item', item: 'frag', max: 6, cost: 70 },
  { id: 's_sentry', cat: 'supply', kind: 'item', item: 'sentry', max: 2, cost: 420 },
  { id: 'a_500', cat: 'anomalous', kind: 'item', item: 'scp500', max: 3, cost: 260 },
  { id: 'a_018', cat: 'anomalous', kind: 'item', item: 'scp018', max: 2, cost: 300 },
  { id: 'a_207', cat: 'anomalous', kind: 'item', item: 'scp207', max: 3, cost: 180 },
  { id: 'u_dmg', cat: 'upgrades', kind: 'upgrade', up: 'dmg', costs: [300, 520, 800, 1150] },
  { id: 'u_reload', cat: 'upgrades', kind: 'upgrade', up: 'reload', costs: [240, 420, 680] },
  { id: 'u_hp', cat: 'upgrades', kind: 'upgrade', up: 'hp', costs: [280, 480, 760] },
  { id: 'u_armor', cat: 'upgrades', kind: 'upgrade', up: 'armor', costs: [240, 440, 700] },
  { id: 'u_dash', cat: 'upgrades', kind: 'upgrade', up: 'dash', costs: [200, 420] },
  { id: 'u_ammo', cat: 'upgrades', kind: 'upgrade', up: 'ammo', costs: [180, 380, 600] },
  { id: 'r_0', cat: 'site', kind: 'repair', cell: 0, cost: 200 },
  { id: 'r_1', cat: 'site', kind: 'repair', cell: 1, cost: 200 },
  { id: 'r_2', cat: 'site', kind: 'repair', cell: 2, cost: 200 },
];
export const SHOP_CATS: ShopCategory[] = ['weapons', 'supply', 'anomalous', 'upgrades', 'site'];

export const CELLS: CellDefinition[] = [
  { scp: '173', anomaly: 'scp173' },
  { scp: '049', anomaly: 'scp049' },
  { scp: '106', anomaly: 'scp106' },
];
