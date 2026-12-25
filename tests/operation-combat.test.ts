import { describe, expect, it } from 'vitest';
import { sanitizeCheckpoint } from '../src/account-contract';
import * as data from '../src/data';
import { Operation } from '../src/game';
import type { InputSnapshot } from '../src/input';
import { map } from '../src/map';

function makeInput(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  return {
    mx: 0,
    my: 0,
    aimX: map.start.x + 200,
    aimY: map.start.y,
    crossX: map.start.x + 200,
    crossY: map.start.y,
    fire: false,
    firePressed: false,
    grenade: false,
    dash: false,
    reload: false,
    interact: false,
    interactPressed: false,
    heal: false,
    ball: false,
    cola: false,
    sentry: false,
    weapon: -1,
    weaponDelta: 0,
    pause: false,
    ...overrides,
  };
}

describe('Operation core gameplay simulation', () => {
  it('initializes solo, endless, and collective operations with accurate state & allies', () => {
    const solo = new Operation(false, 1);
    expect(solo.wave).toBe(1);
    expect(solo.phase).toBe('combat');
    expect(solo.cells).toHaveLength(3);
    expect(solo.allies).toHaveLength(0);

    const collective = new Operation(false, 1, undefined, false, true, false);
    expect(collective.allies.length).toBeGreaterThan(0);
    for (const ally of collective.allies) {
      expect(map.open(ally.x, ally.y, 12)).toBe(true);
    }

    collective.setSquadOrder('defend');
    expect(collective.squadOrder).toBe('defend');
    collective.cycleSquadOrder();
    expect(collective.squadOrder).toBe('assault');
    collective.placeRallyBeacon(map.start.x + 80, map.start.y);
    expect(collective.rallyBeacon).not.toBeNull();
  });

  it('exercises all 6 weapons, reload, grenades, sentry, SCP items, and enemy damage', () => {
    const op = new Operation(false, 1);
    op.credits = 5000;
    Object.assign(op.inventory, { frag: 2, scp500: 1, scp018: 1, scp207: 1, sentry: 1 });
    op.player.arms.forEach(a => { a.owned = true; a.reserve = 999; });

    // Place a target dummy in line of sight east of player
    op.queue = [];
    const enemy = {
      id: 99,
      type: 'trooper' as const,
      x: op.player.x + 120,
      y: op.player.y,
      r: 14,
      hp: 400,
      max: 400,
      speed: 0,
      dmg: 10,
      range: 100,
      rate: 1,
      score: 100,
      reward: 15,
      angle: Math.PI,
      vx: 0,
      vy: 0,
      cd: 5,
      flash: 0,
      step: 0,
      dead: false,
      mind: { mode: 'engage' as const, seenAt: 0, seeX: op.player.x, seeY: op.player.y, timer: 0 },
    };
    op.enemies = [enemy as unknown as typeof op.enemies[number]];

    for (let w = 0; w < data.WEAPONS.length; w++) {
      op.equip(w);
      op.player.arms[w].cd = 0;
      op.update(0.03, makeInput({
        aimX: enemy.x,
        aimY: enemy.y,
        crossX: enemy.x,
        crossY: enemy.y,
        fire: true,
        firePressed: true,
      }));
    }
    expect(op.shots).toBeGreaterThanOrEqual(6);
    expect(enemy.hp).toBeLessThan(400);

    // Reload, dash, grenade, SCP-500 heal, SCP-207 cola, SCP-018 ball, Sentry
    op.player.hp = 40;
    op.player.arms[1].mag = 5;
    op.equip(1);
    op.update(0.03, makeInput({
      mx: 1,
      my: 0,
      reload: true,
      dash: true,
      grenade: true,
      heal: true,
      cola: true,
      ball: true,
      sentry: true,
    }));
    expect(op.player.hp).toBeGreaterThan(40);
    expect(op.player.cola).toBeGreaterThan(0);
    expect(op.devices.length).toBeGreaterThan(0);

    // Step simulation to detonate grenade & tick projectiles/devices
    for (let i = 0; i < 70; i++) op.update(0.03, makeInput());
    expect(op.time).toBeGreaterThan(2);
  });

  it('handles containment cell demolition, anomaly breach, suppression, hunter squad, and recontainment', () => {
    const op = new Operation(false, 1);
    const cell = op.cells[0];
    cell.hp = 0;
    op.breach(cell);
    expect(cell.hp).toBe(0);
    expect(op.anomalies.length).toBe(1);
    expect(op.enemies.some(e => e.hunter)).toBe(true);

    // Move player close & suppress anomaly cleanly
    const anomaly = op.anomalies[0];
    anomaly.health = 1;
    op.player.x = anomaly.x - 40;
    op.player.y = anomaly.y;
    op.combat.strike(anomaly, 50, op.player.x, op.player.y, false, 0, {});
    expect(anomaly.dormant).toBeGreaterThan(0);

    // Recontain via interact hold
    for (let i = 0; i < 60; i++) {
      op.update(0.05, makeInput({ interact: true, interactPressed: i === 0 }));
    }
    expect(cell.hp).toBeGreaterThan(0);
  });

  it('keeps collective airdrops and wave reinforcements outside closed containment interiors', () => {
    const op = new Operation(false, 2, undefined, true, true, true);
    op.wave = 6;
    op.setReinforceArmed(true);
    op.setAirdropArmed(true);
    op.triggerStrategicAirdrop();
    op.triggerReinforcements();
    op.update(0.05, makeInput());

    const inCellInterior = (x: number, y: number) => map.cells.some(c => {
      const [rx, ry, rw, rh] = c.rect;
      return x >= rx * map.T && x <= (rx + rw) * map.T && y >= ry * map.T && y <= (ry + rh) * map.T;
    });

    for (const z of op.airdropZones) {
      expect(inCellInterior(z.x, z.y)).toBe(false);
    }
    for (let i = 0; i < 80; i++) op.update(0.05, makeInput());
    for (const e of op.enemies) {
      expect(inCellInterior(e.x, e.y)).toBe(false);
    }
  });

  it('supports armory purchases, checkpoint round-trip serialization, wave victory, and breach loss', () => {
    const op = new Operation(false, 1);
    op.credits = op.guard.addCredits(15000);
    const shotgun = data.SHOP.find(s => s.id === 'w_b12')!;
    const armorUp = data.SHOP.find(s => s.id === 'u_armor')!;
    const frag = data.SHOP.find(s => s.id === 's_frag')!;

    expect(op.buy(shotgun)).toBe(false); // cannot buy during combat
    op.phase = 'armory';
    op.player.hp = 60;
    op.player.armor = 10;
    op.player.arms[1].reserve = 20;
    op.cells[0].hp = 50;
    for (const entry of data.SHOP) {
      op.buy(entry);
    }
    expect(op.player.arms[2].owned).toBe(true);
    expect(op.up.armor).toBeGreaterThanOrEqual(1);
    expect(op.buy(armorUp)).toBe(true);
    expect(op.buy(frag)).toBe(true);
    op.phase = 'combat';

    // Exercise pickup drops, charge defusal, and co-op teammate revival
    op.player.hp = 70;
    op.player.armor = 20;
    op.player.arms[2].reserve = 6;
    op.drops.push(
      { x: op.player.x, y: op.player.y, kind: 'ammo', life: 10 },
      { x: op.player.x, y: op.player.y, kind: 'med', life: 10 },
      { x: op.player.x, y: op.player.y, kind: 'plate', life: 10 },
    );
    op.cells[0].charge = { x: op.player.x + 12, y: op.player.y, fuse: 15, max: 15, progress: 1.45, nextBeep: 99 };
    op.remotePlayers = [{
      id: 'ally2', name: 'Bravo', colorIdx: 1, x: op.player.x + 10, y: op.player.y,
      r: 13, angle: 0, weapon: 1, hp: 0, maxHp: 100, armor: 0, maxArmor: 50,
      down: true, step: 0, flash: 0, hit: 0, kills: 0, tx: op.player.x + 10, ty: op.player.y, ta: 0,
    }];
    for (let i = 0; i < 12; i++) op.update(0.15, makeInput({ interact: true, interactPressed: i === 0 }));
    expect(op.cells[0].charge).toBeNull();

    op.wave = 10;
    op.queue = [];
    op.enemies = [];
    op.reinforceQueue = [];
    op.setReinforceArmed(false);
    for (let i = 0; i < 100 && op.phase === 'combat'; i++) op.update(0.05, makeInput());
    expect(op.phase).toBe('finished');
    expect(op.result).toBe('win');

    // Checkpoint serialization round-trip at wave 2 clear
    const mid = new Operation(false, 0);
    mid.wave = 2;
    mid.credits = 600;
    mid.clearWave();
    expect(mid.phase).toBe('armory');
    const cp = mid.toCheckpoint();
    const sanitized = sanitizeCheckpoint(cp);
    expect(sanitized).not.toBeNull();
    const restored = new Operation(sanitized!.endless, 0, sanitized!);
    expect(restored.wave).toBe(2);
    expect(restored.credits).toBe(cp.credits);

    // All three cells breached -> lost
    const doomed = new Operation(false, 1);
    for (const c of doomed.cells) {
      c.hp = 0;
      doomed.breach(c);
    }
    for (let i = 0; i < 60 && doomed.phase !== 'finished'; i++) doomed.update(0.05, makeInput());
    expect(doomed.phase).toBe('finished');
    expect(doomed.result).toBe('lost');

    // Armor shield break & lethal player KIA damage path
    const kiaRun = new Operation(false, 1);
    kiaRun.player.invulnerable = 0;
    kiaRun.player.armor = 10;
    kiaRun.damage(30, kiaRun.player.x + 20, kiaRun.player.y);
    expect(kiaRun.player.armor).toBe(0);
    kiaRun.player.invulnerable = 0;
    kiaRun.damage(500, kiaRun.player.x + 20, kiaRun.player.y);
    expect(kiaRun.result).toBe('kia');

    // Endless progression past FINAL_WAVE + collective wave clear armory restore
    const endlessRun = new Operation(true, 2, undefined, false, true, true);
    endlessRun.wave = 11;
    endlessRun.clearWave();
    expect(endlessRun.phase).toBe('armory');
    expect(endlessRun.result).toBeNull();
    endlessRun.nextWave(true, true);
    expect(endlessRun.phase).toBe('combat');
  });

  it('captures outskirts points when uncontested, recaptures when defended, and loses when all three fall', () => {
    try {
      siteMap.setMap('outskirts');
      const op = new Operation(false, 1);
      const pt = op.cells[0];
      op.player.x = pt.x + 600;
      op.player.y = pt.padY + 600;
      const e = op.threats.spawn('trooper', { x: pt.x, y: pt.padY });
      op.cells[1].hp = 0;
      op.cells[2].hp = 0;
      // Uncontested capture drain -> all three lost -> defeat
      pt.hp = 10;
      for (let i = 0; i < 40 && !op.result; i++) op.update(0.1, makeInput());
      expect(pt.hp).toBe(0);
      expect(op.result).toBe('lost');
      expect(e.dead || op.phase === 'finished').toBe(true);

      // Defender recapture path
      const op2 = new Operation(false, 1);
      op2.enemies.length = 0;
      const p2 = op2.cells[0];
      p2.hp = 50;
      op2.player.x = p2.x;
      op2.player.y = p2.padY;
      op2.update(0.5, makeInput());
      expect(p2.hp).toBeGreaterThan(50);
    } finally {
      siteMap.setMap('site109');
    }
  });
});
