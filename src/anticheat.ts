import * as data from './data';
import type { EnemyType, ItemId, UpgradeId } from './data';
import type { DifficultyKey, RunCheckpoint } from './account-contract';

export interface WaveBounds {
  baseUnitCount: number;
  maxWaveKills: number;
  maxWaveScore: number;
  maxWaveCredits: number;
  minWaveTime: number;
}

const ENDLESS_COSTS: Record<'trooper' | 'breacher' | 'sapper' | 'marksman' | 'shield' | 'adept' | 'drone', number> = {
  trooper: 1, breacher: 1.3, sapper: 1.4, marksman: 1.4, shield: 1.8, adept: 2, drone: 0.6,
};

const UPGRADE_COSTS: Record<UpgradeId, readonly number[]> = {
  dmg: [300, 520, 800, 1150],
  reload: [240, 420, 680],
  hp: [280, 480, 760],
  armor: [240, 440, 700],
  dash: [200, 420],
  ammo: [180, 380, 600],
};

const ITEM_COSTS: Record<ItemId, number> = {
  frag: 70,
  sentry: 420,
  scp500: 260,
  scp018: 300,
  scp207: 180,
};

export function maxShotsForTime(waveTimeSec: number): number {
  return Math.ceil(Math.max(1, waveTimeSec) * 20) + 15;
}

export function computeWaveBounds(
  wave: number,
  diffId: DifficultyKey,
  reinforced: boolean,
  allowZombies: boolean,
  collective = false,
  airdropped = false,
  allowHunters = false,
): WaveBounds {
  const diff = data.DIFFS.find(d => d.id === diffId) ?? data.DIFFS[1];
  let baseUnitCount = 0;
  let nonBossCount = 0;
  let baseScore = 0;
  let baseReward = 0;
  let sapperCount = 0;

  if (wave <= data.WAVES.length) {
    const def = data.WAVES[wave - 1];
    for (const [type, rawCount] of Object.entries(def.units) as [EnemyType, number][]) {
      const count = data.waveUnitCount(rawCount, diff.count, collective);
      const enemy = data.ENEMY[type];
      baseUnitCount += count;
      nonBossCount += count;
      baseScore += count * enemy.score;
      baseReward += count * enemy.reward;
      if (type === 'sapper') sapperCount += count;
    }
    if (def.boss) {
      const boss = data.ENEMY[def.boss];
      const bossSummons = def.boss === 'exo' ? 24 : def.boss === 'archon' ? 12 : 0;
      baseUnitCount += 1 + bossSummons;
      baseScore += boss.score + bossSummons * data.ENEMY.drone.score;
      baseReward += boss.reward + bossSummons * data.ENEMY.drone.reward;
    }
  } else {
    const k = wave - data.WAVES.length;
    const budget = (40 + k * 6) * (collective ? data.COLLECTIVE_ENEMY_MUL : 1);
    const bossType = wave % 5 === 0 ? ((wave / 5) % 2 === 1 ? 'exo' : 'archon') : null;
    const bossDef = bossType ? data.ENEMY[bossType] : null;
    const bossSummons = bossType === 'exo' ? 24 : bossType === 'archon' ? 12 : 0;
    nonBossCount = Math.ceil(budget / 0.6) + 1;
    baseUnitCount = nonBossCount + (bossDef ? 1 + bossSummons : 0);
    // Max score/cost (160) and reward/cost (20) across all weighted units in buildWave.
    baseScore = Math.ceil((budget + 2) * 160) + (bossDef ? bossDef.score + bossSummons * data.ENEMY.drone.score : 0);
    baseReward = Math.ceil((budget + 2) * 20) + (bossDef ? bossDef.reward + bossSummons * data.ENEMY.drone.reward : 0);
    sapperCount = Math.ceil((budget + 2) / ENDLESS_COSTS.sapper);
  }

  const apcBonusCount = data.outskirtsApcCount(wave);
  if (apcBonusCount > 0) {
    baseUnitCount += apcBonusCount;
    baseScore += apcBonusCount * data.ENEMY.apc.score;
    baseReward += apcBonusCount * data.ENEMY.apc.reward;
  }

  let reinforceCount = 0;
  let reinforceScore = 0;
  let reinforceReward = 0;
  const maxUnitScore = wave <= 1 ? 150 : wave === 2 ? 220 : 320;
  const maxUnitReward = wave <= 1 ? 18 : wave === 2 ? 26 : 40;
  if (reinforced) {
    reinforceCount = data.reinforcementCount(wave, diff.count, collective);
    reinforceScore = reinforceCount * maxUnitScore;
    reinforceReward = reinforceCount * maxUnitReward;
    if (wave >= 2) sapperCount += reinforceCount;
  }

  let airdropUnitCount = 0;
  if (collective && airdropped) {
    airdropUnitCount = data.airdropCount(wave, diff.count);
    reinforceScore += airdropUnitCount * maxUnitScore;
    reinforceReward += airdropUnitCount * maxUnitReward;
    if (wave >= 2) sapperCount += airdropUnitCount;
  }

  let hunterCount = 0;
  let recontainCount = 0;
  if (allowHunters) {
    hunterCount = collective ? 28 : 16;
    recontainCount = 4;
    reinforceScore += hunterCount * 320;
    reinforceReward += hunterCount * 40;
  }

  const maxZombies = allowZombies ? nonBossCount + reinforceCount + airdropUnitCount + hunterCount + (collective ? 20 : 6) : 0;
  const maxWaveKills = baseUnitCount + reinforceCount + airdropUnitCount + hunterCount + maxZombies;
  const maxWaveScore =
    Math.ceil((baseScore + reinforceScore + maxZombies * data.ENEMY.zombie.score) * diff.score * 1.4 * 4.0) +
    sapperCount * Math.round(300 * diff.score) +
    recontainCount * Math.round(450 * diff.score) +
    Math.round((350 + 3 * 130) * diff.score) +
    maxWaveKills + 20;
  const maxWaveCredits =
    Math.ceil((baseReward + reinforceReward + maxZombies * data.ENEMY.zombie.reward) * diff.reward * 1.4) +
    sapperCount * 70 +
    recontainCount * 110 +
    Math.round((145 + wave * 29 + 3 * 32) * diff.reward) +
    maxWaveKills + 20;

  const minClearUnits = wave <= data.WAVES.length
    ? Math.max(1, baseUnitCount - (data.WAVES[wave - 1].boss === 'exo' ? 24 : data.WAVES[wave - 1].boss === 'archon' ? 12 : 0))
    : Math.max(1, Math.floor(((40 + (wave - data.WAVES.length) * 6) * (collective ? data.COLLECTIVE_ENEMY_MUL : 1)) / 2.0));
  const spawnInterval = collective
    ? Math.max(0.16, 0.42 - wave * 0.02)
    : Math.max(0.35, 1.04 - wave * 0.052);
  const minWaveTime = (2.2 + Math.max(0, minClearUnits - 1) * spawnInterval * 0.85) * (collective ? 0.55 : 1);

  return { baseUnitCount, maxWaveKills, maxWaveScore, maxWaveCredits, minWaveTime };
}

export function auditArmoryTransition(
  prev: RunCheckpoint | null,
  next: RunCheckpoint,
  expectedCredits: number,
  expectedWave: number,
  expectedScore: number,
  expectedKills: number,
): string | null {
  if (next.wave !== expectedWave) return 'armory_wave_mismatch';
  if (next.score !== expectedScore) return 'armory_score_tamper';
  if (next.kills !== expectedKills) return 'armory_kills_tamper';
  if (next.credits > expectedCredits || next.credits < 0) return 'armory_credits_tamper';
  if (!prev) return null;
  if (next.endless !== prev.endless || Boolean(next.collective) !== Boolean(prev.collective) || next.difficulty !== prev.difficulty) return 'armory_mode_tamper';

  let minSpend = 0;
  for (let i = 0; i < data.WEAPONS.length; i++) {
    const had = prev.player.arms[i]?.owned ?? (i < 2);
    const has = next.player.arms[i]?.owned ?? false;
    if (had && !has) return 'armory_weapon_tamper';
    if (!had && has) minSpend += data.WEAPONS[i].cost;
  }

  for (const key of ['dmg', 'reload', 'hp', 'armor', 'dash', 'ammo'] as const) {
    const pLv = prev.up[key];
    const nLv = next.up[key];
    if (nLv < pLv) return 'armory_upgrade_tamper';
    for (let lv = pLv; lv < nLv; lv++) {
      const cost = UPGRADE_COSTS[key][lv];
      if (cost === undefined) return 'armory_upgrade_overflow';
      minSpend += cost;
    }
  }

  for (const key of ['frag', 'scp500', 'scp018', 'scp207', 'sentry'] as const) {
    const pQty = prev.inventory[key];
    const nQty = next.inventory[key];
    if (nQty < pQty) return 'armory_item_tamper';
    if (nQty > pQty) minSpend += (nQty - pQty) * ITEM_COSTS[key];
  }

  for (let i = 0; i < 3; i++) {
    const pHp = prev.cells[i] ?? 100;
    const nHp = next.cells[i] ?? 100;
    if (nHp < pHp) return 'armory_cell_tamper';
    if (nHp > pHp) minSpend += Math.ceil((nHp - pHp) / 50) * 200;
  }

  if (next.player.hp > prev.player.hp + 0.5) {
    const hpUpgradeGain = (next.up.hp - prev.up.hp) * 20;
    if (next.player.hp > prev.player.hp + hpUpgradeGain + 0.5) minSpend += 110;
  }
  if (next.player.armor > prev.player.armor + 0.5) {
    const armorUpgradeGain = (next.up.armor - prev.up.armor) * 25;
    if (next.player.armor > prev.player.armor + armorUpgradeGain + 0.5) minSpend += 140;
  }

  const actualSpend = expectedCredits - next.credits;
  if (actualSpend < minSpend) return 'armory_spend_mismatch';
  return null;
}

export function hashUpgrades(up: Record<UpgradeId, number>): number {
  let h = 2166136261;
  for (const key of ['dmg', 'reload', 'hp', 'armor', 'dash', 'ammo'] as const) {
    h = Math.imul(h ^ (up[key] + 17), 16777619);
  }
  return h >>> 0;
}

export interface GuardTarget {
  score: number;
  credits: number;
  kills: number;
  healthLimit: number;
  armorLimit: number;
  up: Record<UpgradeId, number>;
  player: { hp: number; armor: number; arms: { owned: boolean; mag: number; reserve: number }[] };
  reserveLimit(i: number): number;
}

export class RunGuard {
  private readonly mask: number;
  private sScore = 0;
  private sCredits = 0;
  private sKills = 0;
  private upSig = 0;
  private readonly perfStart: number;
  private readonly dateStart: number;
  private readonly flags = new Set<string>();

  constructor(score: number, credits: number, kills: number, up: Record<UpgradeId, number>) {
    this.mask = ((Math.random() * 0x7fffffff) | 1) >>> 0;
    this.sync(score, credits, kills, up);
    const perf = (globalThis as { performance?: { now(): number } }).performance;
    this.perfStart = perf?.now() ?? Date.now();
    this.dateStart = Date.now();
  }

  private encode(v: number): number {
    return (Math.floor(v) ^ this.mask) >>> 0;
  }

  private decode(v: number): number {
    return (v ^ this.mask) | 0;
  }

  sync(score: number, credits: number, kills: number, up: Record<UpgradeId, number>): void {
    this.sScore = this.encode(score);
    this.sCredits = this.encode(credits);
    this.sKills = this.encode(kills);
    this.upSig = hashUpgrades(up);
  }

  addScore(delta: number): number {
    const next = Math.max(0, this.decode(this.sScore) + Math.round(delta));
    this.sScore = this.encode(next);
    return next;
  }

  addCredits(delta: number): number {
    const next = Math.max(0, this.decode(this.sCredits) + Math.round(delta));
    this.sCredits = this.encode(next);
    return next;
  }

  addKill(): number {
    const next = Math.max(0, this.decode(this.sKills) + 1);
    this.sKills = this.encode(next);
    return next;
  }

  setUpgrades(up: Record<UpgradeId, number>): void {
    this.upSig = hashUpgrades(up);
  }

  private flag(reason: string): void {
    this.flags.add(reason);
  }

  audit(target: GuardTarget): void {
    const expectedScore = this.decode(this.sScore);
    if (Math.floor(target.score) !== expectedScore) {
      this.flag('score_tamper');
      target.score = expectedScore;
    }
    const expectedCredits = this.decode(this.sCredits);
    if (Math.floor(target.credits) !== expectedCredits) {
      this.flag('credits_tamper');
      target.credits = expectedCredits;
    }
    if (target.kills !== this.decode(this.sKills)) {
      this.flag('kills_tamper');
      target.kills = this.decode(this.sKills);
    }
    if (hashUpgrades(target.up) !== this.upSig) {
      this.flag('upgrade_tamper');
    }
    if (target.player.hp > target.healthLimit + 0.05) {
      this.flag('hp_overflow');
      target.player.hp = target.healthLimit;
    }
    if (target.player.armor > target.armorLimit + 0.05) {
      this.flag('armor_overflow');
      target.player.armor = target.armorLimit;
    }
    for (let i = 0; i < data.WEAPONS.length; i++) {
      const arm = target.player.arms[i];
      const w = data.WEAPONS[i];
      if (!arm || !w) continue;
      if (arm.mag > w.mag + 0.05) {
        this.flag('mag_overflow');
        arm.mag = w.mag;
      }
      if (Number.isFinite(w.reserve) && arm.reserve > target.reserveLimit(i) + 1) {
        this.flag('reserve_overflow');
        arm.reserve = target.reserveLimit(i);
      }
    }
    const perf = (globalThis as { performance?: { now(): number } }).performance;
    if (perf) {
      const perfElapsed = perf.now() - this.perfStart;
      const dateElapsed = Date.now() - this.dateStart;
      if (perfElapsed - dateElapsed > 3500 && perfElapsed > dateElapsed * 1.25) {
        this.flag('speedhack_clock');
      }
    }
  }

  get tampered(): boolean {
    return this.flags.size > 0;
  }

  get listFlags(): string[] {
    return Array.from(this.flags);
  }
}
