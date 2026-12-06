import * as core from './core';
import type { Point } from './core';
import { fx as effects } from './fx';
import type { Operation } from './game';
import { map as siteMap } from './map';
import type { Ally, Anomaly, Enemy, Player, RemotePlayer, Shot, Threat } from './simulation';

// Fraction of a frag's speed left after one second of sliding.
export const FRAG_DRAG = 0.26;

export function hasClearSight(a: Point, b: Point, padding = 0): boolean {
  return siteMap.trace(a.x, a.y, b.x, b.y, padding) === 1;
}

export function grenadeDangerAt(
  threats: readonly Threat[] | undefined,
  body: { x: number; y: number; r: number },
): Threat | null {
  let closest: Threat | null = null;
  let urgency = 0;
  for (const grenade of threats || []) {
    if (
      grenade.device.life > 0.68 ||
      grenade.device.life <= 0 ||
      core.dist2(body.x, body.y, grenade.device.x, grenade.device.y) > 410 ** 2 ||
      !hasClearSight(body, grenade.device)
    ) continue;
    const d = core.dist(body.x, body.y, grenade.x, grenade.y);
    const threat = (grenade.r + body.r + 30 - d) / (0.25 + grenade.device.life);
    if (threat > urgency && hasClearSight(body, grenade)) {
      urgency = threat;
      closest = grenade;
    }
  }
  return closest;
}

export function steerBody(
  body: { x: number; y: number; r: number; step: number },
  angle: number,
  dt: number,
  pace: number,
  peers: readonly { x: number; y: number; r: number; dead?: boolean }[],
  sepWeight: number,
  sepPad: number,
  minForwardDot: number,
  stepScale: number,
  flying = false,
  waypoint?: Point,
): void {
  const fx = Math.cos(angle);
  const fy = Math.sin(angle);
  let dx = fx;
  let dy = fy;
  for (const o of peers) {
    if (o === body || o.dead) continue;
    const vx = body.x - o.x;
    const vy = body.y - o.y;
    const d = Math.hypot(vx, vy);
    const gap = body.r + o.r + sepPad;
    if (d > 0.1 && d < gap) {
      const force = sepWeight * (1 - d / gap);
      dx += vx / d * force;
      dy += vy / d * force;
    }
  }
  let step = pace * dt;
  if (waypoint) {
    const rem = core.dist(body.x, body.y, waypoint.x, waypoint.y);
    if (rem <= step * 2 || dx * fx + dy * fy < minForwardDot || !siteMap.canWalk(body, body.x + dx * step, body.y + dy * step)) {
      dx = fx;
      dy = fy;
    }
    step = Math.min(step, rem);
  }
  siteMap.move(body, dx * step, dy * step, flying);
  body.step += dt * pace * stepScale;
}

export function closestIn<T extends Point>(
  origin: Point,
  items: readonly T[],
  pred?: (item: T) => boolean,
): T | undefined {
  let best: T | undefined;
  let bestDist2 = Infinity;
  for (const item of items) {
    if (pred && !pred(item)) continue;
    const d2 = core.dist2(origin.x, origin.y, item.x, item.y);
    if (d2 < bestDist2) {
      bestDist2 = d2;
      best = item;
    }
  }
  return best;
}

export function isRemoteTarget(target: object): target is RemotePlayer {
  return 'down' in target;
}

export function isAllyTarget(target: object): target is Ally {
  return 'maxArmor' in target && !('down' in target);
}

export function isHostileEntity(target: object): target is Enemy | Anomaly {
  return 'type' in target || 'kind' in target;
}

export function strikeFriendly(
  run: Operation,
  target: Player | Ally | RemotePlayer,
  damage: number,
  fromX: number,
  fromY: number,
  piercing = false,
): void {
  if (target === run.player) run.damage(damage, fromX, fromY);
  else if (isRemoteTarget(target)) run.damageRemote(target, damage, fromX, fromY);
  else if (isAllyTarget(target)) run.alliesSystem.strikeAlly(target, damage, fromX, fromY, piercing);
}

export function absorbArmor(armor: number, amount: number): {
  nextArmor: number;
  absorbed: number;
  remaining: number;
  broke: boolean;
} {
  const absorbed = Math.min(armor, amount * 0.65);
  const nextArmor = armor - absorbed;
  return {
    nextArmor,
    absorbed,
    remaining: amount - absorbed,
    broke: armor > 0 && nextArmor <= 0,
  };
}

export function fireRailBeam(
  run: Operation,
  x: number,
  y: number,
  angle: number,
  range: number,
  damage: number,
  knock: number,
  color: string,
  ringRadius: number,
  opts: { hitPad?: number; beamDuration?: number; sparkColor?: string; sparkCount?: number; sparkSpeed?: number; lightRadius?: number; byAlly?: boolean; shot?: Shot } = {},
): { ex: number; ey: number; wall: number } {
  const tx = x + Math.cos(angle) * range;
  const ty = y + Math.sin(angle) * range;
  const wall = siteMap.trace(x, y, tx, ty);
  const ex = core.lerp(x, tx, wall);
  const ey = core.lerp(y, ty, wall);
  const hitPad = opts.hitPad ?? 0;
  run.fx(x, y, { type: 'ring', radius: ringRadius, color: opts.sparkColor ?? color, duration: 0.18, bright: true });
  for (const target of run.combat.targets()) {
    const hitT = core.segCircle(x, y, ex, ey, target.x, target.y, target.r + hitPad);
    if (hitT >= 0) {
      run.combat.strike(target, damage, x, y, true, knock, {
        hx: core.lerp(x, ex, hitT),
        hy: core.lerp(y, ey, hitT),
        heavy: true,
        shot: opts.shot,
        byAlly: opts.byAlly,
      });
    }
  }
  if (wall < 1) {
    effects.sparks(ex, ey, opts.sparkColor ?? color, opts.sparkCount ?? 10, opts.sparkSpeed ?? 320, angle + Math.PI, 0.9);
    effects.light(ex, ey, opts.lightRadius ?? 100, opts.sparkColor ?? color, 0.18, 0.9);
  }
  run.fx(x, y, { type: 'beam', tx: ex, ty: ey, color, duration: opts.beamDuration ?? 0.24 });
  return { ex, ey, wall };
}
