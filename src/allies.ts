import { audio } from './audio';
import * as core from './core';
import type { Point } from './core';
import * as data from './data';
import type { AllyUnitType } from './data';
import { fx as effects } from './fx';
import type { Operation } from './game';
import { map as siteMap } from './map';
import type { Ally, Anomaly, ContainmentCell, Enemy, Player, Threat } from './simulation';

const positionAngles = Array.from({ length: 10 }, (_, i) => ({
  x: Math.cos(i * core.TAU / 10),
  y: Math.sin(i * core.TAU / 10),
}));

const patrol = siteMap.patrol;

function clear(a: Point, b: Point, padding = 0): boolean {
  return siteMap.trace(a.x, a.y, b.x, b.y, padding) === 1;
}

export class AllySystem {
  private nextPatrolSeed = 0;

  constructor(private readonly run: Operation) {}

  spawn(type: AllyUnitType, point: Point, elite = false): Ally {
    const def = data.ALLY[type];
    const mul = elite ? 1.2 : 1;
    const spot = siteMap.collide(point.x, point.y, def.r);
    const patrolIdx = this.nextPatrolSeed++ % patrol.length;
    const ally: Ally = {
      x: spot.x,
      y: spot.y,
      r: def.r,
      type,
      angle: -Math.PI / 2,
      hp: Math.round(def.hp * mul),
      max: Math.round(def.hp * mul),
      armor: Math.round(def.armor * mul),
      maxArmor: Math.round(def.armor * mul),
      speed: def.speed,
      cd: core.rand(0.15, 0.45),
      grace: 0.7,
      hit: 0,
      step: core.rand(0, 6),
      swing: core.pick([-1, 1]),
      elite,
      lock: 0,
      lockAngle: -Math.PI / 2,
      healCd: 0.4,
      ai: {
        nextThink: this.run.time + core.rand(0, 0.14),
        mode: 'rally',
        patrolIdx,
      },
    };
    this.run.allies.push(ally);
    this.run.fx(ally.x, ally.y, { type: 'ring', radius: ally.r * 2.8, color: '#5effc8', duration: 0.65, bright: true });
    this.run.fx(ally.x, ally.y, { type: 'ring', radius: ally.r * 1.9, color: '#ffd27a', duration: 0.48, bright: true });
    effects.sparks(ally.x, ally.y, '#7ee8ff', 10, 240);
    effects.light(ally.x, ally.y, 120, '#5effc8', 0.4, 0.9);
    return ally;
  }

  deployInitialSquad(): void {
    const p = this.run.player;
    const squad = data.initialAllySquad();
    squad.forEach((type, idx) => {
      const spot = this.findDeploySpot(p.x, p.y, idx, squad.length);
      this.spawn(type, spot, false);
    });
  }

  reinforceAfterWave(wave: number): number {
    const alive = this.run.allies.filter(a => !a.dead);
    for (const a of alive) {
      if (!a.elite) {
        a.elite = true;
        a.max = Math.round(data.ALLY[a.type].hp * 1.2);
        a.maxArmor = Math.round(data.ALLY[a.type].armor * 1.2);
      }
      a.hp = a.max;
      a.armor = a.maxArmor;
      a.grace = 0.7;
      this.run.fx(a.x, a.y, { type: 'ring', radius: 32, color: '#7ee0a0', duration: 0.45, bright: true });
    }
    const existingTypes = alive.map(a => a.type);
    const additions = data.buildAllyReinforcements(wave, existingTypes);
    if (!additions.length) return 0;
    const anchor = siteMap.open(siteMap.start.x, siteMap.start.y, 20) ? siteMap.start : this.run.player;
    additions.forEach((type, idx) => {
      const spot = this.findDeploySpot(anchor.x, anchor.y, idx, additions.length);
      this.spawn(type, spot, wave >= 4);
    });
    this.run.notify('alert_ally_reinforce', { n: additions.length }, 'info');
    this.run.radio('c_site', 'com_ally_reinforce', { n: additions.length }, 0.4);
    audio.play('wardon', { x: anchor.x, y: anchor.y, ui: true });
    return additions.length;
  }

  pulseArrivalGlow(): void {
    for (const a of this.run.allies) {
      if (a.dead) continue;
      a.grace = Math.max(a.grace, 0.6);
      this.run.fx(a.x, a.y, { type: 'ring', radius: a.r * 2.4, color: '#5effc8', duration: 0.5, bright: true });
    }
  }

  pokeThink(): void {
    for (const a of this.run.allies) {
      if (!a.dead) a.ai.nextThink = 0;
    }
  }

  private findDeploySpot(cx: number, cy: number, index: number, total: number): Point {
    const baseAngle = -Math.PI / 2 + ((index - (total - 1) / 2) * 0.65);
    for (const dist of [52, 86, 118]) {
      const x = cx + Math.cos(baseAngle) * dist;
      const y = cy + Math.sin(baseAngle) * dist;
      if (siteMap.open(x, y, 17) && !this.occupied(x, y, 30)) return { x, y };
    }
    return siteMap.randomFloorNear(cx, cy, 34, 130, true) || { x: cx, y: cy };
  }

  private occupied(x: number, y: number, gap: number): boolean {
    if (core.dist2(x, y, this.run.player.x, this.run.player.y) < gap * gap) return true;
    return this.run.allies.some(a => !a.dead && core.dist2(x, y, a.x, a.y) < gap * gap);
  }

  strikeAlly(a: Ally, damage: number, fromX: number, fromY: number, piercing = false): void {
    if (a.dead || a.grace > 0) return;
    const hitAngle = Math.atan2(a.y - fromY, a.x - fromX);
    const hx = a.x + Math.cos(hitAngle + Math.PI) * a.r * 0.85;
    const hy = a.y + Math.sin(hitAngle + Math.PI) * a.r * 0.85;
    const guard = data.ALLY[a.type].frontGuard;
    const relative = Math.abs(core.angDiff(a.angle, Math.atan2(fromY - a.y, fromX - a.x)));
    if (guard && !piercing && relative < guard.halfAngle) {
      damage *= guard.damageTaken;
      effects.impact(hx, hy, '#7ee8ff', 1.1);
      effects.sparks(hx, hy, '#ffd27a', 7, 250, hitAngle + Math.PI, 0.85);
      this.run.fx(hx, hy, { type: 'ring', radius: 18, color: '#7ee8ff', duration: 0.16 });
      audio.play('shield', a);
    }
    const prevArmor = a.armor;
    const absorbed = Math.min(a.armor, damage * 0.65);
    a.armor -= absorbed;
    const remaining = damage - absorbed;
    a.hp = Math.max(0, a.hp - remaining);
    a.hit = 0.12;
    const flinch = 2.4;
    a.flinchX = core.clamp((a.flinchX || 0) + Math.cos(hitAngle) * flinch, -4, 4);
    a.flinchY = core.clamp((a.flinchY || 0) + Math.sin(hitAngle) * flinch, -4, 4);
    if (prevArmor > 0 && a.armor <= 0) {
      effects.sparks(a.x, a.y, '#7ee8ff', 10, 240);
      this.run.fx(a.x, a.y, { type: 'ring', radius: 34, color: '#7ee8ff', duration: 0.25 });
    }
    if (remaining > 1) effects.blood(hx, hy, hitAngle, 5, '#8e1f1c', 180);
    if (a.hp <= 0) this.killAlly(a, hitAngle);
  }

  killAlly(a: Ally, angle = a.angle + Math.PI): void {
    if (a.dead) return;
    a.dead = true;
    effects.pool(a.x, a.y, a.r * 1.3, 'rgba(92,16,16,0.52)');
    effects.blood(a.x, a.y, angle, 10, '#8e1f1c', 230);
    effects.impact(a.x, a.y, '#ffb070', 1.1);
    this.run.fx(a.x, a.y, { type: 'ring', radius: a.r * 2.2, color: '#ff6a4a', duration: 0.28 });
    audio.play('kill', { x: a.x, y: a.y, vol: 0.45 });
  }

  update(dt: number): void {
    for (const cell of this.run.cells) {
      if (cell.charge) cell.charge.allyDefusing = false;
    }
    const alive = this.run.allies.filter(a => !a.dead);
    if (!alive.length) return;

    const activeCells = this.run.cells.filter(c => c.charge);
    const dangerAllies = new Map<Ally, Threat | null>();
    const defuseAssignments = new Map<Ally, ContainmentCell>();
    const escortAssignments = new Map<Ally, Ally>();

    for (const a of alive) dangerAllies.set(a, this.dangerAt(a));

    const taken = new Set<Ally>();
    for (const cell of activeCells) {
      let bestDefuser: Ally | null = null;
      let bestDist = Infinity;
      for (const a of alive) {
        if (taken.has(a) || dangerAllies.get(a)) continue;
        const d = core.dist(a.x, a.y, cell.x, cell.padY) - (a.type === 'medic' ? 35 : a.type === 'rifleman' ? 20 : 0);
        if (d < bestDist) { bestDist = d; bestDefuser = a; }
      }
      if (bestDefuser) {
        taken.add(bestDefuser);
        defuseAssignments.set(bestDefuser, cell);
        let bestEscort: Ally | null = null;
        let escortScore = Infinity;
        for (const a of alive) {
          if (taken.has(a) || dangerAllies.get(a) || a.type === 'marksman') continue;
          const score = core.dist(a.x, a.y, cell.x, cell.padY) - (a.type === 'vanguard' ? 140 : 0);
          if (score < escortScore) { escortScore = score; bestEscort = a; }
        }
        if (bestEscort) {
          taken.add(bestEscort);
          escortAssignments.set(bestEscort, bestDefuser);
        }
      }
    }

    const targets = this.collectTargets();
    const visibleContacts = this.collectVisibleContacts(alive, targets);

    for (const a of alive) {
      this.updateOne(
        a,
        dt,
        alive,
        targets,
        visibleContacts,
        dangerAllies.get(a) ?? null,
        defuseAssignments.get(a) ?? null,
        escortAssignments.get(a) ?? null,
      );
    }
    this.run.allies = this.run.allies.filter(a => !a.dead);
  }

  private collectTargets(): (Enemy | Anomaly)[] {
    return [
      ...this.run.enemies.filter(e => !e.dead && e.grace <= 0),
      ...this.run.anomalies.filter(a => a.kind === 'scp106' && !(a.dormant > 0)),
    ];
  }

  private collectVisibleContacts(alive: readonly Ally[], targets: readonly (Enemy | Anomaly)[]): Point[] {
    const spots: Point[] = [];
    for (const t of targets) {
      if (alive.some(a => core.dist2(a.x, a.y, t.x, t.y) < 920 ** 2 && clear(a, t))) {
        spots.push({ x: t.x, y: t.y });
      }
    }
    return spots;
  }

  private dangerAt(a: Ally): Threat | null {
    let closest: Threat | null = null;
    let urgency = 0;
    for (const grenade of this.run.grenadeThreats || []) {
      if (grenade.device.life > 0.7 || grenade.device.life <= 0) continue;
      const d = core.dist(a.x, a.y, grenade.x, grenade.y);
      if (d > 220 || !clear(a, grenade)) continue;
      const score = (grenade.r + a.r + 30 - d) / (0.25 + grenade.device.life);
      if (score > urgency) { urgency = score; closest = grenade; }
    }
    return closest;
  }

  private updateOne(
    a: Ally,
    dt: number,
    alive: readonly Ally[],
    targets: readonly (Enemy | Anomaly)[],
    visibleContacts: readonly Point[],
    danger: Threat | null,
    defuseCell: ContainmentCell | null,
    escortUnit: Ally | null,
  ): void {
    a.hit = Math.max(0, a.hit - dt);
    a.kick = Math.max(0, (a.kick || 0) - dt * 9);
    a.flash = Math.max(0, (a.flash || 0) - dt);
    a.grace = Math.max(0, a.grace - dt);
    a.cd = Math.max(0, a.cd - dt);
    a.healCd = Math.max(0, a.healCd - dt);
    if (a.flinchX || a.flinchY) {
      const decay = Math.exp(-26 * dt);
      a.flinchX = (a.flinchX || 0) * decay;
      a.flinchY = (a.flinchY || 0) * decay;
    }

    const def = data.ALLY[a.type];
    const now = this.run.time;
    const combat = this.run.phase === 'combat' && !this.run.result;

    // Medics treat wounded squadmates and the player independently.
    if (combat && a.type === 'medic' && a.healCd <= 0) {
      const patient = this.pickPatient(a, alive);
      if (patient && core.dist(a.x, a.y, patient.x, patient.y) <= 275 && clear(a, patient)) {
        this.castHeal(a, patient);
      }
    }

    // Marksman laser-lock burst resolution.
    if (combat && a.lock > 0) {
      const t = a.lockTarget;
      const valid = t && !('dead' in t && t.dead) && !('dormant' in t && t.dormant > 0) && clear(a, t);
      if (!valid) {
        a.lock = 0;
        a.lockTarget = null;
      } else {
        if (a.lock > 0.08) a.lockAngle = Math.atan2(t.y - a.y, t.x - a.x);
        a.angle = core.turnTo(a.angle, a.lockAngle, dt * 11);
        a.lock -= dt;
        if (a.lock <= 0) {
          this.fireMarksmanBeam(a, a.lockAngle);
          a.lockTarget = null;
          a.cd = a.elite ? 1.35 : 1.65;
        }
        return;
      }
    }

    const bestTarget = combat ? this.pickCombatTarget(a, targets) : null;
    if (bestTarget) {
      a.ai.contact = { x: bestTarget.x, y: bestTarget.y, at: now };
      a.ai.lastContactAt = now;
    } else if (combat) {
      const advancePoint = this.pickAdvanceTarget(a, targets, visibleContacts);
      if (advancePoint) a.ai.contact = { x: advancePoint.x, y: advancePoint.y, at: now };
      else if (a.ai.contact && now - a.ai.contact.at > 4) a.ai.contact = null;
    } else {
      a.ai.contact = null;
    }

    // Immediate reaction to charges and grenade dangers without waiting for nextThink.
    if (combat && defuseCell?.charge) {
      a.ai.mode = 'defuse';
      a.ai.defuseCell = defuseCell;
      a.ai.goal = { x: defuseCell.charge.x, y: defuseCell.charge.y };
    } else if (combat && (now >= a.ai.nextThink || danger)) {
      a.ai.nextThink = now + core.rand(0.18, 0.28);
      if (danger) {
        a.ai.mode = 'evade';
        a.ai.goal = this.planSpot(a, alive, null, 0, danger);
      } else if (escortUnit && bestTarget) {
        a.ai.mode = 'escort';
        a.ai.escortUnit = escortUnit;
        const blockAngle = Math.atan2(bestTarget.y - escortUnit.y, bestTarget.x - escortUnit.x);
        const anchor = { x: escortUnit.x + Math.cos(blockAngle) * 48, y: escortUnit.y + Math.sin(blockAngle) * 48 };
        a.ai.goal = siteMap.open(anchor.x, anchor.y, a.r + 1) ? anchor : { x: escortUnit.x, y: escortUnit.y };
      } else if (a.type === 'medic' && !bestTarget) {
        const patient = this.pickPatient(a, alive);
        if (patient && core.dist(a.x, a.y, patient.x, patient.y) > 210) {
          a.ai.mode = 'heal';
          a.ai.healTarget = patient;
          a.ai.goal = this.planSpot(a, alive, patient, 150, null);
        } else if (a.ai.contact) {
          a.ai.mode = 'engage';
          a.ai.goal = a.ai.contact;
        } else {
          a.ai.mode = 'rally';
          a.ai.goal = this.patrolPoint(a);
        }
      } else if (bestTarget) {
        a.ai.mode = 'engage';
        const basePreferred = a.type === 'vanguard' ? def.range * 0.65
          : a.type === 'marksman' ? def.range * 0.88
            : def.range * 0.78;
        const preferred = this.run.squadOrder === 'assault' ? basePreferred * 0.8 : basePreferred;
        a.ai.goal = this.planSpot(a, alive, bestTarget, preferred, null);
      } else if (a.ai.contact) {
        // Advance aggressively toward the closest enemy or active firefight on the map.
        a.ai.mode = 'engage';
        a.ai.goal = a.ai.contact;
      } else {
        a.ai.mode = 'rally';
        a.ai.goal = this.patrolPoint(a);
      }
    } else if (!combat && now >= a.ai.nextThink) {
      a.ai.nextThink = now + 0.35;
      a.ai.mode = 'rally';
      a.ai.goal = this.patrolPoint(a);
    }

    // Active charge defusal when within reach.
    if (combat && defuseCell?.charge) {
      const charge = defuseCell.charge;
      const d = core.dist(a.x, a.y, charge.x, charge.y);
      if (d <= 60 && (d <= 48 || clear(a, charge))) {
        charge.allyDefusing = true;
        a.angle = core.turnTo(a.angle, Math.atan2(charge.y - a.y, charge.x - a.x), dt * 9);
        charge.progress += dt * 0.9;
        if (charge.progress >= 1.55) {
          defuseCell.charge = null;
          this.run.fx(charge.x, charge.y, { type: 'ring', radius: 64, color: '#7ee0a0', duration: 0.45, bright: true });
          this.run.notify('alert_ally_defuse', { c: defuseCell.label });
          audio.play('defuse', charge);
        }
        return;
      }
    }

    // Movement steering.
    const goal = a.ai.goal;
    const stopDist = a.ai.mode === 'defuse' ? 14 : 18;
    const waypoint = goal && core.dist2(a.x, a.y, goal.x, goal.y) > stopDist ** 2 ? siteMap.waypoint(a, goal.x, goal.y) : null;
    const moveAngle = waypoint ? Math.atan2(waypoint.y - a.y, waypoint.x - a.x) : a.angle;
    const aimAngle = bestTarget ? Math.atan2(bestTarget.y - a.y, bestTarget.x - a.x) : moveAngle;
    const turnRate = def.frontGuard?.turnRate ?? 8.5;
    a.angle = core.turnTo(a.angle, a.ai.mode === 'evade' || !bestTarget ? moveAngle : aimAngle, dt * turnRate);
    if (waypoint) {
      const pace = a.ai.mode === 'defuse' || a.ai.mode === 'evade' ? 1.08 : bestTarget ? 0.88 : 1.02;
      this.steer(a, moveAngle, dt, pace, alive, waypoint);
    }

    // Combat firing (even while advancing to a charge or patrolling).
    if (!combat || !bestTarget || a.cd > 0 || a.ai.mode === 'evade') return;
    const dist = core.dist(a.x, a.y, bestTarget.x, bestTarget.y);
    if (dist > def.range * 1.15 || Math.abs(core.angDiff(a.angle, aimAngle)) > 0.42) return;
    this.fire(a, bestTarget, dist);
  }

  private steer(a: Ally, angle: number, dt: number, speedMul: number, alive: readonly Ally[], waypoint: Point): void {
    const fx = Math.cos(angle);
    const fy = Math.sin(angle);
    let dx = fx;
    let dy = fy;
    const sepWeight = a.ai.mode === 'defuse' ? 0.2 : 0.85;
    for (const o of alive) {
      if (o === a) continue;
      const vx = a.x - o.x;
      const vy = a.y - o.y;
      const d = Math.hypot(vx, vy);
      const gap = a.r + o.r + 8;
      if (d > 0.1 && d < gap) {
        const push = sepWeight * (1 - d / gap);
        dx += vx / d * push;
        dy += vy / d * push;
      }
    }
    const pace = a.speed * speedMul * (a.elite ? 1.08 : 1);
    let step = pace * dt;
    const rem = core.dist(a.x, a.y, waypoint.x, waypoint.y);
    if (rem <= step * 2 || dx * fx + dy * fy < 0.45 || !siteMap.canWalk(a, a.x + dx * step, a.y + dy * step)) {
      dx = fx;
      dy = fy;
    }
    step = Math.min(step, rem);
    siteMap.move(a, dx * step, dy * step);
    a.step += dt * pace * 0.065;
  }

  private planSpot(a: Ally, alive: readonly Ally[], target: Point | null, preferred: number, danger: Threat | null): Point {
    let best: Point = a;
    let high = -Infinity;
    const p = this.run.player;
    const score = (x: number, y: number, travel: number) => {
      if (travel && (!siteMap.open(x, y, a.r + 1) || !siteMap.canWalk(a, x, y))) return;
      let val = -travel * 0.2;
      if (target && preferred) {
        const d = core.dist(x, y, target.x, target.y);
        const los = clear({ x, y }, target);
        val -= Math.abs(d - preferred) * 0.58;
        val += los ? 75 : -45;
      }
      if (danger) {
        const d = core.dist(x, y, danger.x, danger.y);
        val += Math.min(d - danger.r - a.r, 60) * 1.4;
        if (!clear({ x, y }, danger)) val += 120;
      }
      // Slight personal-space check so allies don't overlap bodies without clinging to player.
      const pd = core.dist(x, y, p.x, p.y);
      if (pd < 34) val -= (34 - pd);
      for (const o of alive) {
        if (o === a) continue;
        const od = core.dist(x, y, o.x, o.y);
        if (od < 46) val -= (46 - od) * 1.5;
      }
      if (val > high) { high = val; best = { x, y }; }
    };
    score(a.x, a.y, 0);
    for (const r of [46, 98, 168]) {
      for (const dir of positionAngles) score(a.x + dir.x * r, a.y + dir.y * r, r);
    }
    return best;
  }

  private patrolPoint(a: Ally): Point {
    const beacon = this.run.rallyBeacon;
    if (beacon && core.dist2(a.x, a.y, beacon.x, beacon.y) > 155 ** 2) return beacon;
    if (this.run.squadOrder === 'defend') {
      const p = this.run.player;
      const distToPlayer = core.dist(a.x, a.y, p.x, p.y);
      if (distToPlayer > 280) {
        const idx = Math.max(0, this.run.allies.indexOf(a));
        const guardAng = (idx / Math.max(1, this.run.allies.length)) * core.TAU;
        const spot = { x: p.x + Math.cos(guardAng) * 145, y: p.y + Math.sin(guardAng) * 145 };
        if (siteMap.open(spot.x, spot.y, a.r + 2)) return spot;
        return p;
      }
    }
    const target = patrol[a.ai.patrolIdx % patrol.length];
    if (core.dist2(a.x, a.y, target.x, target.y) < 52 ** 2 || !siteMap.waypoint(a, target.x, target.y)) {
      a.ai.patrolIdx = (a.ai.patrolIdx + a.swing + patrol.length) % patrol.length;
    }
    return patrol[a.ai.patrolIdx % patrol.length];
  }

  private pickCombatTarget(a: Ally, targets: readonly (Enemy | Anomaly)[]): Enemy | Anomaly | null {
    const range = data.ALLY[a.type].range;
    let best: Enemy | Anomaly | null = null;
    let bestScore = -Infinity;
    for (const t of targets) {
      const d = core.dist(a.x, a.y, t.x, t.y);
      if (d > range * 1.15 || !clear(a, t)) continue;
      let priority = -d;
      if ('type' in t) {
        if (t.type === 'sapper') priority += 240;
        else if (t.type === 'pylon') priority += 200;
        else if (t.type === 'marksman' && a.type === 'marksman') priority += 220;
        else if (t.type === 'breacher' && d < 220) priority += 150;
        else if (t.boss) priority += 100;
      }
      if (priority > bestScore) { bestScore = priority; best = t; }
    }
    return best;
  }

  private pickAdvanceTarget(a: Ally, targets: readonly (Enemy | Anomaly)[], visibleContacts: readonly Point[]): Point | null {
    const beacon = this.run.rallyBeacon;
    const order = this.run.squadOrder;
    let best: Point | null = null;
    let bestDist = Infinity;
    for (const t of targets) {
      let d = core.dist(a.x, a.y, t.x, t.y) - ('type' in t && t.type === 'sapper' ? 180 : 0);
      if (beacon) {
        const db = core.dist(beacon.x, beacon.y, t.x, t.y);
        if (db < 360) d -= 260;
      }
      if (order === 'defend') {
        const dp = core.dist(this.run.player.x, this.run.player.y, t.x, t.y);
        if (dp > 560) d += dp * 0.65;
      } else if (order === 'assault') {
        if ('type' in t && t.boss) d -= 140;
      }
      if (d < bestDist) { bestDist = d; best = { x: t.x, y: t.y }; }
    }
    if (beacon && (!best || core.dist(a.x, a.y, beacon.x, beacon.y) > 220) && (!best || bestDist > 340)) {
      return beacon;
    }
    if (best) return best;
    for (const pt of visibleContacts) {
      const d = core.dist(a.x, a.y, pt.x, pt.y);
      if (d < bestDist) { bestDist = d; best = pt; }
    }
    return best;
  }

  private pickPatient(medic: Ally, alive: readonly Ally[]): Ally | Player | null {
    let worst: Ally | Player | null = null;
    let lowestRatio = 0.88;
    const p = this.run.player;
    if (p.hp > 0 && core.dist(medic.x, medic.y, p.x, p.y) <= 460) {
      const ratio = p.hp / this.run.healthLimit;
      if (ratio < lowestRatio) { lowestRatio = ratio; worst = p; }
    }
    for (const a of alive) {
      if (a === medic && a.hp / a.max > 0.65) continue;
      const d = core.dist(medic.x, medic.y, a.x, a.y);
      if (d > 520) continue;
      const ratio = a.hp / a.max;
      if (ratio < lowestRatio) { lowestRatio = ratio; worst = a; }
    }
    return worst;
  }

  private castHeal(medic: Ally, target: Ally | Player): void {
    const isPlayer = target === this.run.player;
    const amount = medic.elite ? 22 : 17;
    if (isPlayer) {
      const p = target as Player;
      const healHp = Math.min(this.run.healthLimit - p.hp, amount);
      p.hp += healHp;
      p.armor = Math.min(this.run.armorLimit, p.armor + 9);
      if (healHp >= 1) {
        this.run.fx(p.x, p.y - 16, { type: 'text', vx: 0, vy: -24, text: '+' + Math.round(healHp), color: '#6effb3', duration: 0.75 });
      }
    } else {
      const ally = target as Ally;
      const healHp = Math.min(ally.max - ally.hp, amount + 4);
      ally.hp += healHp;
      ally.armor = Math.min(ally.maxArmor, ally.armor + 12);
      if (healHp >= 1) {
        this.run.fx(ally.x, ally.y - 14, { type: 'text', vx: 0, vy: -22, text: '+' + Math.round(healHp), color: '#6effb3', duration: 0.7 });
      }
    }
    medic.healCd = 2.25;
    this.run.fx(medic.x, medic.y, { type: 'arc', tx: target.x, ty: target.y, color: '#5effb0', duration: 0.26 });
    this.run.fx(target.x, target.y, { type: 'ring', radius: 28, color: '#5effb0', duration: 0.36, bright: true });
    effects.light(target.x, target.y, 90, '#5effb0', 0.28, 0.75);
    audio.play('pill', { x: target.x, y: target.y, vol: 0.4 });
  }

  private fire(a: Ally, target: Enemy | Anomaly, distance: number): void {
    const aim = this.leadAngle(a, target, a.type === 'vanguard' ? 1050 : 1480, distance);
    const dmgScale = (a.elite ? 1.18 : 1) * (0.95 + this.run.diff.hp * 0.12);
    if (a.type === 'marksman') {
      a.lock = 0.28;
      a.lockTarget = target;
      a.lockAngle = aim;
      audio.play('beep', { x: a.x, y: a.y, vol: 0.35 });
      return;
    }
    if (a.type === 'vanguard') {
      const mx = a.x + Math.cos(aim) * (a.r + 4);
      const my = a.y + Math.sin(aim) * (a.r + 4);
      for (let i = -2; i <= 2; i++) {
        this.run.combat.bullet(mx, my, aim + i * 0.085, 1120, 11 * dmgScale, 'ally', {
          life: 0.42, len: 14, color: '#7ee8ff', knock: 110, kind: 'b12',
        });
      }
      effects.muzzle(mx, my, aim, '#7ee8ff', 0.9);
      audio.play('shotgun', { x: a.x, y: a.y, vol: 0.36 });
      a.flash = 0.075;
      a.kick = 1;
      a.cd = 1.02;
      return;
    }
    if (a.type === 'medic') {
      this.shotBullet(a, aim, 1380, 16 * dmgScale, 0.045, '#7ef5c4', 17, 0.9);
      audio.play('pistol', { x: a.x, y: a.y, vol: 0.3 });
      a.cd = 0.34;
      return;
    }
    a.burst = (a.burst || 0) + 1;
    this.shotBullet(a, aim, 1560, 18 * dmgScale, 0.055, '#ffd780', 21, 1.0);
    audio.play('rifle', { x: a.x, y: a.y, vol: 0.28 });
    if (a.burst < 3) a.cd = 0.105;
    else { a.burst = 0; a.cd = core.rand(0.42, 0.62); }
  }

  private shotBullet(a: Ally, angle: number, speed: number, damage: number, spread: number, color: string, len: number, muzzleScale: number): void {
    const mx = a.x + Math.cos(angle) * (a.r + 6);
    const my = a.y + Math.sin(angle) * (a.r + 6);
    const fireAngle = angle + core.rand(-spread, spread);
    this.run.combat.bullet(mx, my, fireAngle, speed, damage, 'ally', { color, len, knock: 42, kind: 'k17' });
    effects.muzzle(mx, my, angle, color, muzzleScale);
    effects.casing(a.x + Math.cos(angle) * 6, a.y + Math.sin(angle) * 6, angle, false);
    a.flash = 0.07;
    a.kick = 0.9;
  }

  private fireMarksmanBeam(a: Ally, angle: number): void {
    const mx = a.x + Math.cos(angle) * (a.r + 12);
    const my = a.y + Math.sin(angle) * (a.r + 12);
    const tx = mx + Math.cos(angle) * 920;
    const ty = my + Math.sin(angle) * 920;
    const wall = siteMap.trace(mx, my, tx, ty);
    const ex = core.lerp(mx, tx, wall);
    const ey = core.lerp(my, ty, wall);
    const dmg = (a.elite ? 115 : 92) * (0.95 + this.run.diff.hp * 0.12);
    for (const target of this.run.combat.targets()) {
      const t = core.segCircle(mx, my, ex, ey, target.x, target.y, target.r + 2);
      if (t >= 0) {
        this.run.combat.strike(target, dmg, mx, my, true, 180, {
          hx: core.lerp(mx, ex, t), hy: core.lerp(my, ey, t), heavy: true, byAlly: true,
        });
      }
    }
    effects.muzzle(mx, my, angle, '#ffd27a', 1.25);
    if (wall < 1) {
      effects.sparks(ex, ey, '#ffd27a', 9, 280, angle + Math.PI, 0.9);
      effects.light(ex, ey, 95, '#ffd27a', 0.18, 0.85);
    }
    this.run.fx(mx, my, { type: 'ring', radius: 24, color: '#ffd27a', duration: 0.16, bright: true });
    this.run.fx(mx, my, { type: 'beam', tx: ex, ty: ey, color: '#ffd27a', duration: 0.22 });
    audio.play('rail', { x: a.x, y: a.y, vol: 0.42 });
    a.flash = 0.09;
    a.kick = 1.2;
  }

  private leadAngle(a: Ally, target: Enemy | Anomaly, speed: number, distance: number): number {
    const t = Math.min(0.28, distance / speed);
    const vx = 'speed' in target ? Math.cos(target.angle) * target.speed * 0.5 : 0;
    const vy = 'speed' in target ? Math.sin(target.angle) * target.speed * 0.5 : 0;
    const px = target.x + vx * t;
    const py = target.y + vy * t;
    return clear(a, { x: px, y: py }) ? Math.atan2(py - a.y, px - a.x) : Math.atan2(target.y - a.y, target.x - a.x);
  }
}
