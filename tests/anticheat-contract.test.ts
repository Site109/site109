import { describe, expect, it } from 'vitest';
import {
  asFloat,
  asInt,
  DIFFICULTY_KEYS,
  isCollectiveMode,
  isDifficultyKey,
  isEndlessMode,
  isGameMode,
  isRankedMode,
  isRunOutcome,
  normalizedUsername,
  RECORD_KEYS,
  sanitizeCheckpoint,
  sanitizeRecords,
  sanitizeSettings,
  toGameMode,
  validPassword,
} from '../src/account-contract';
import { WEAPONS } from '../src/data';
import {
  auditArmoryTransition,
  computeWaveBounds,
  hashUpgrades,
  maxShotsForTime,
  RunGuard,
} from '../src/anticheat';
import type { GuardTarget } from '../src/anticheat';

function makeCheckpoint(overrides: Record<string, unknown> = {}) {
  return {
    version: 1 as const,
    wave: 2,
    endless: false,
    collective: false,
    difficulty: 'euclid' as const,
    score: 2500,
    credits: 800,
    kills: 24,
    shots: 80,
    hits: 60,
    best: 6,
    bonus: 200,
    restored: 0,
    waveKills: 12,
    waveShots: 40,
    waveHits: 30,
    updatedAt: 1_700_000_000_000,
    time: 95.5,
    cells: [100, 90, 100],
    up: { dmg: 0, reload: 0, hp: 0, armor: 0, dash: 0, ammo: 0 },
    inventory: { frag: 2, scp500: 1, scp018: 0, scp207: 0, sentry: 0 },
    anomalies: [],
    devices: [],
    player: {
      x: 1500,
      y: 600,
      angle: 0,
      hp: 100,
      armor: 50,
      weapon: 1,
      cola: 0,
      warned: false,
      arms: [
        { owned: true, mag: WEAPONS[0].mag, reserve: -1 },
        { owned: true, mag: WEAPONS[1].mag, reserve: 150 },
        { owned: false, mag: WEAPONS[2].mag, reserve: 0 },
        { owned: false, mag: WEAPONS[3].mag, reserve: 0 },
        { owned: false, mag: WEAPONS[4].mag, reserve: 0 },
        { owned: false, mag: WEAPONS[5].mag, reserve: 0 },
      ],
    },
    ...overrides,
  };
}

describe('account contract validators & sanitizers', () => {
  it('validates usernames, passwords, modes, difficulties, outcomes and numbers', () => {
    expect(normalizedUsername('Agent_01')).toBe('Agent_01');
    expect(normalizedUsername('a')).toBeNull();
    expect(normalizedUsername('bad user!')).toBeNull();

    expect(validPassword('short')).toBe(false);
    expect(validPassword('secret123')).toBe(true);

    expect(isGameMode('operation')).toBe(true);
    expect(isGameMode('bogus')).toBe(false);
    expect(isDifficultyKey('keter')).toBe(true);
    expect(isDifficultyKey('nightmare')).toBe(false);
    expect(isRunOutcome('win')).toBe(true);
    expect(isRunOutcome('draw')).toBe(false);

    expect(toGameMode(false, false)).toBe('operation');
    expect(toGameMode(true, false)).toBe('endless');
    expect(toGameMode(false, true)).toBe('collective');
    expect(toGameMode(true, true)).toBe('collective_endless');
    expect(isCollectiveMode('collective_endless')).toBe(true);
    expect(isEndlessMode('endless')).toBe(true);
    expect(isRankedMode('operation')).toBe(true);
    expect(isRankedMode('collective')).toBe(false);
    expect(DIFFICULTY_KEYS).toEqual(['safe', 'euclid', 'keter']);
    expect(RECORD_KEYS.length).toBe(12);

    expect(asInt(4.9, 1, 10)).toBe(4);
    expect(asInt(99, 1, 10)).toBeNull();
    expect(asFloat(3.5, 0, 10)).toBe(3.5);
    expect(asFloat(NaN, 0, 10)).toBeNull();
  });

  it('sanitizes records, settings and checkpoints safely', () => {
    expect(sanitizeRecords('bad')).toBeNull();
    expect(sanitizeRecords({ operation_euclid: 5000.8, unknown_key: 100 })).toEqual({ operation_euclid: 5000 });

    expect(sanitizeSettings(null)).toBeNull();
    expect(sanitizeSettings({ master: 0.7, difficulty: 2, lang: 'en', cleanHud: true })).toEqual({
      master: 0.7,
      difficulty: 2,
      lang: 'en',
      cleanHud: true,
    });
    expect(sanitizeSettings({ master: 99 })).toEqual({});

    expect(sanitizeCheckpoint(null)).toBeNull();
    expect(sanitizeCheckpoint({ v: 2 })).toBeNull();
    const valid = sanitizeCheckpoint(makeCheckpoint({ runId: 'run-12345678', sig: 'a'.repeat(64) }));
    expect(valid).not.toBeNull();
    expect(valid!.runId).toBe('run-12345678');
    expect(valid!.sig).toBe('a'.repeat(64));
    expect(sanitizeCheckpoint(makeCheckpoint({ cells: [100, 100] }))).toBeNull();
  });
});

describe('anticheat bounds, armory audit & runtime guard', () => {
  it('computes plausible wave bounds for solo, collective, endless, and hunter scenarios', () => {
    const soloW1 = computeWaveBounds(1, 'euclid', false, false, false);
    const colW8 = computeWaveBounds(8, 'keter', true, true, true, true, true);
    const endW15 = computeWaveBounds(15, 'euclid', true, true, false);
    expect(soloW1.baseUnitCount).toBe(7);
    expect(colW8.maxWaveKills).toBeGreaterThan(soloW1.maxWaveKills);
    expect(endW15.maxWaveScore).toBeGreaterThan(soloW1.maxWaveScore);
    expect(maxShotsForTime(10)).toBe(215);
  });

  it('audits armory transitions and detects illicit modifications', () => {
    const prev = makeCheckpoint();
    const shotgunCost = WEAPONS[2].cost;
    const boughtShotgun = makeCheckpoint({
      credits: 800 - shotgunCost,
      player: {
        ...prev.player,
        arms: prev.player.arms.map((a, i) => (i === 2 ? { ...a, owned: true } : a)),
      },
    });
    expect(auditArmoryTransition(prev, boughtShotgun, 800, 2, 2500, 24)).toBeNull();

    const freeWeapon = makeCheckpoint({
      credits: 800,
      player: boughtShotgun.player,
    });
    expect(auditArmoryTransition(prev, freeWeapon, 800, 2, 2500, 24)).toBe('armory_spend_mismatch');

    expect(auditArmoryTransition(prev, makeCheckpoint({ wave: 3 }), 800, 2, 2500, 24)).toBe('armory_wave_mismatch');
    expect(auditArmoryTransition(prev, makeCheckpoint({ credits: 900 }), 800, 2, 2500, 24)).toBe('armory_credits_tamper');
    expect(auditArmoryTransition(prev, makeCheckpoint({ difficulty: 'keter' }), 800, 2, 2500, 24)).toBe('armory_mode_tamper');
    expect(auditArmoryTransition(prev, makeCheckpoint({ inventory: { ...prev.inventory, frag: 0 } }), 800, 2, 2500, 24)).toBe('armory_item_tamper');
    expect(auditArmoryTransition(prev, makeCheckpoint({ cells: [50, 100, 100] }), 800, 2, 2500, 24)).toBe('armory_cell_tamper');
    expect(auditArmoryTransition(
      makeCheckpoint({ credits: 2000, cells: [50, 100, 100], player: { ...prev.player, hp: 50, armor: 10 } }),
      makeCheckpoint({ credits: 800, cells: [100, 100, 100], up: { ...prev.up, hp: 1, armor: 1 }, inventory: { ...prev.inventory, frag: 3 }, player: { ...prev.player, hp: 120, armor: 75 } }),
      2000, 2, 2500, 24,
    )).toBeNull();
  });

  it('flags memory tampering via RunGuard and restores encoded counters', () => {
    const up = { dmg: 0, reload: 0, hp: 0, armor: 0, dash: 0, ammo: 0 };
    const guard = new RunGuard(100, 200, 5, up);
    const target: GuardTarget = {
      score: 100,
      credits: 200,
      kills: 5,
      healthLimit: 100,
      armorLimit: 50,
      up: { ...up },
      player: { hp: 100, armor: 50, arms: [{ owned: true, mag: WEAPONS[0].mag, reserve: Infinity }] },
      reserveLimit: () => 999,
    };

    expect(guard.addScore(50)).toBe(150);
    target.score = 150;
    expect(guard.addCredits(25)).toBe(225);
    target.credits = 225;
    expect(guard.addKill()).toBe(6);
    target.kills = 6;
    guard.audit(target);
    expect(guard.tampered).toBe(false);

    // Tamper fields directly
    target.score = 999999;
    target.credits = 888888;
    target.kills = 777;
    target.up.dmg = 4;
    target.player.hp = 999;
    target.player.armor = 999;
    target.player.arms[1] = { owned: true, mag: 999, reserve: 99999 };
    guard.audit(target);
    expect(guard.tampered).toBe(true);
    expect(guard.listFlags).toEqual(expect.arrayContaining([
      'score_tamper', 'credits_tamper', 'kills_tamper', 'upgrade_tamper',
      'hp_overflow', 'armor_overflow', 'mag_overflow', 'reserve_overflow',
    ]));
    expect(target.score).toBe(150);
    expect(target.credits).toBe(225);
    expect(target.kills).toBe(6);

    expect(hashUpgrades(up)).not.toBe(hashUpgrades({ ...up, dmg: 1 }));

    // Additional sanitizeCheckpoint edge cases (anomalies, devices, invalid wave/difficulty)
    const withEntities = sanitizeCheckpoint(makeCheckpoint({
      anomalies: [{ cell: 0, x: 100, y: 200, angle: 0, health: 400, dormant: 0, cd: 1 }],
      devices: [{ x: 120, y: 240, angle: 0, life: 12, duration: 20 }],
    }));
    expect(withEntities).not.toBeNull();
    expect(withEntities!.anomalies).toHaveLength(1);
    expect(sanitizeCheckpoint(makeCheckpoint({ wave: 0 }))).toBeNull();
    expect(sanitizeCheckpoint(makeCheckpoint({ difficulty: 'invalid' as never }))).toBeNull();
  });
});
