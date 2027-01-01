import { describe, expect, it, vi } from 'vitest';
import * as core from '../src/core';
import { fx } from '../src/fx';
import { haptics } from '../src/haptics';
import type { Operation } from '../src/game';
import { map } from '../src/map';
import type { Ally, Anomaly, Enemy, RemotePlayer, Threat } from '../src/simulation';
import {
  absorbArmor,
  closestIn,
  fireRailBeam,
  FRAG_DRAG,
  grenadeDangerAt,
  hasClearSight,
  isAllyTarget,
  isHostileEntity,
  isRemoteTarget,
  steerBody,
  strikeFriendly,
} from '../src/tactics-shared';

describe('tactics-shared combat & movement helpers', () => {
  it('evaluates sight lines, grenade danger radius, and steering around obstacles', () => {
    const a = { x: map.start.x, y: map.start.y, r: 12 };
    const b = { x: map.start.x + 80, y: map.start.y };
    expect(hasClearSight(a, b, 0)).toBe(true);

    const activeThreats: Threat[] = [{
      x: a.x + 60,
      y: a.y,
      r: 80,
      device: { x: a.x + 60, y: a.y, life: 0.4 } as Threat['device'],
    }];
    expect(grenadeDangerAt(activeThreats, a)).toBe(activeThreats[0]);
    expect(FRAG_DRAG).toBeCloseTo(0.26, 6);

    const farThreats: Threat[] = [{
      x: a.x + 900,
      y: a.y,
      r: 80,
      device: { x: a.x + 900, y: a.y, life: 0.4 } as Threat['device'],
    }];
    expect(grenadeDangerAt(farThreats, a)).toBeNull();

    const body = { x: map.start.x, y: map.start.y, r: 12, step: 0 };
    steerBody(body, 0, 0.05, 120, [{ x: map.start.x + 2, y: map.start.y + 8, r: 12 }], 0.8, 6, 0.2, 0.1);
    expect(body.x).toBeGreaterThan(map.start.x);
    expect(body.step).toBeGreaterThan(0);
  });

  it('discriminates target types, applies armor split, friendly strike, and rail beams', () => {
    const ally = { maxArmor: 40, x: 110, y: 100 } as unknown as Ally;
    const remote = { down: false, x: 120, y: 100 } as unknown as RemotePlayer;
    const enemy = { type: 'trooper', x: 200, y: 100 } as unknown as Enemy;
    const anomaly = { kind: 'scp173', x: 250, y: 100 } as unknown as Anomaly;

    expect(isAllyTarget(ally)).toBe(true);
    expect(isRemoteTarget(remote)).toBe(true);
    expect(isHostileEntity(enemy)).toBe(true);
    expect(isHostileEntity(anomaly)).toBe(true);

    const found = closestIn({ x: 100, y: 100 }, [enemy, anomaly]);
    expect(found).toBe(enemy);

    const armorRes = absorbArmor(20, 40);
    expect(armorRes.absorbed).toBe(20);
    expect(armorRes.nextArmor).toBe(0);
    expect(armorRes.remaining).toBe(20);
    expect(armorRes.broke).toBe(true);

    const strike = vi.fn();
    const fakeRun = {
      player: { x: 100, y: 100 },
      damage: vi.fn(),
      damageRemote: vi.fn(),
      alliesSystem: { strikeAlly: vi.fn() },
      fx: vi.fn(),
      combat: {
        targets: () => [{ x: map.start.x + 80, y: map.start.y, r: 15, id: 1 }],
        strike,
      },
    } as unknown as Operation;

    strikeFriendly(fakeRun, fakeRun.player, 15, 0, 0);
    strikeFriendly(fakeRun, remote, 18, 0, 0);
    strikeFriendly(fakeRun, ally, 20, 0, 0, true);
    expect(fakeRun.damage).toHaveBeenCalledWith(15, 0, 0);
    expect(fakeRun.damageRemote).toHaveBeenCalledWith(remote, 18, 0, 0);
    expect(fakeRun.alliesSystem.strikeAlly).toHaveBeenCalledWith(ally, 20, 0, 0, true);

    const beam = fireRailBeam(fakeRun, map.start.x, map.start.y, 0, 400, 120, 20, '#5cc6ff', 14);
    expect(strike).toHaveBeenCalledOnce();
    expect(beam.wall).toBeGreaterThan(0);
  });
});

describe('fx pool & haptics controller', () => {
  it('spawns, updates, draws, and resets particles, decals, beams, texts and lights', () => {
    fx.reset();
    fx.sparks(100, 100, '#e9a23b', 5, 120, 0, 0.5);
    fx.impact(100, 100, '#e9a23b', 1);
    fx.muzzle(100, 100, 0, '#e9a23b', 1);
    fx.casing(100, 100, 0, true);
    fx.dust(100, 100, 4);
    fx.debris(100, 100, 4);
    fx.explosion(100, 100, 40);
    fx.blood(100, 100, 0, 3);
    fx.scorch(map.start.x, map.start.y, 20);
    fx.pool(map.start.x, map.start.y, 14);
    fx.hole(map.start.x, map.start.y);
    fx.corrosion(map.start.x, map.start.y, 16);
    fx.light(map.start.x, map.start.y, 80, '#ff6a3d', 0.4, 0.8);
    expect(fx.parts.length).toBeGreaterThan(0);

    const ctx = document.createElement('canvas').getContext('2d')!;
    fx.update(0.1);
    fx.decals.draw(ctx, 0, 0, map.pw, map.ph);
    fx.drawNormal(ctx, 0, 0, map.pw, map.ph);
    fx.drawAdd(ctx, 0, 0, map.pw, map.ph);
    fx.drawLights(ctx, 0, 0, map.pw, map.ph);
    fx.reset();
    expect(fx.parts).toHaveLength(0);
    expect(fx.lights).toHaveLength(0);
  });

  it('triggers gamepad pulse safely and respects rumble toggle and cooldown priority', () => {
    const playEffect = vi.fn(async () => 'complete');
    vi.spyOn(navigator, 'getGamepads').mockReturnValue([
      { index: 0, vibrationActuator: { playEffect } } as unknown as Gamepad,
    ]);
    haptics.use({ index: 0 } as Gamepad);
    core.settings.rumble = false;
    haptics.pulse(1, 1, 100);
    expect(playEffect).not.toHaveBeenCalled();
    core.settings.rumble = true;
    haptics.pulse(0.8, 0.4, 120);
    // Weaker pulse ignored while stronger pulse is still playing
    haptics.pulse(0.2, 0.1, 40);
    expect(playEffect).toHaveBeenCalledTimes(1);

    haptics.use(null);
    haptics.pulse(0.9, 0.9, 50);
    expect(playEffect).toHaveBeenCalledTimes(1);

    const vibrate = vi.spyOn(navigator, 'vibrate').mockReturnValue(true);
    vi.spyOn(performance, 'now').mockReturnValue(10_000);
    haptics.setTouch(true);
    haptics.pulse(0.05, 0.05, 80);
    expect(vibrate).not.toHaveBeenCalled();
    haptics.pulse(0.6, 0.6, 80);
    expect(vibrate).toHaveBeenCalledTimes(1);
    vi.spyOn(performance, 'now').mockReturnValue(10_200);
    haptics.pulse(0.9, 0.9, 400);
    expect(vibrate).toHaveBeenCalledTimes(2);
    expect(vibrate.mock.calls[1][0]).toEqual(expect.any(Array));
  });
});
