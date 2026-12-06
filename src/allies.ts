import { audio } from './audio';
import * as core from './core';
import type { Point } from './core';
import * as data from './data';
import type { AllyUnitType } from './data';
import { fx as effects } from './fx';
import type { Operation } from './game';
import { map as siteMap } from './map';
import type { Ally, Anomaly, ContainmentCell, Enemy, Player, Threat } from './simulation';
import { absorbArmor, fireRailBeam, grenadeDangerAt, hasClearSight, steerBody } from './tactics-shared';

const positionAngles = Array.from({ length: 10 }, (_, i) => ({
  x: Math.cos(i * core.TAU / 10),
  y: Math.sin(i * core.TAU / 10),
}));

const patrol = siteMap.patrol;
const clear = hasClearSight;

export class AllySystem {
  private nextPatrolSeed = 0;
  private contactsAt = -1;
  private cachedContacts: Point[] = [];
  private focusAt = -1;
  private cachedFocus: Enemy | Anomaly | null = null;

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
      invuln: 0,
      quiet: 0,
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
      a.hp = Math.min(a.max, a.hp + a.max * 0.85);
      a.armor = Math.min(a.maxArmor, a.armor + a.maxArmor * 0.85);
      a.grace = 0.7;
      this.run.fx(a.x, a.y, { type: 'ring', radius: 32, color: '#7ee0a0', duration: 0.45, bright: true });
    }
    const existingTypes = alive.map(a => a.type);
    const additions = data.buildAllyReinforcements(wave, existingTypes);
    if (!additions.length) return 0;
    const anchor = siteMap.open(siteMap.start.x, siteMap.start.y, 20) ? siteMap.start : this.run.player;
    additions.forEach((type, idx) => {
      const spot = this.findDeploySpot(anchor.x, anchor.y, idx, additions.length);
      this.spawn(type, spot, wave >= 3);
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
    if (a.dead || a.grace > 0 || (a.invuln ?? 0) > 0) return;
    damage *= this.run.diff.dmg * (a.elite ? 0.85 : 1);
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
    const { nextArmor, remaining, broke } = absorbArmor(a.armor, damage);
    a.armor = nextArmor;
    a.hp = Math.max(0, a.hp - remaining);
    a.hit = 0.12;
    a.invuln = 0.13;
    a.quiet = 0;
    const flinch = 2.4;
    a.flinchX = core.clamp((a.flinchX || 0) + Math.cos(hitAngle) * flinch, -4, 4);
    a.flinchY = core.clamp((a.flinchY || 0) + Math.sin(hitAngle) * flinch, -4, 4);
    if (broke) {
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
    for (const anomaly of this.run.anomalies) {
      anomaly.allyRecontaining = false;
    }
    const alive = this.run.allies.filter(a => !a.dead);
    if (!alive.length) return;

    const activeCells = this.run.cells.filter(c => c.charge);
    const dormantAnomalies = this.run.anomalies.filter(an => (an.dormant ?? 0) > 0);
    const dangerAllies = new Map<Ally, Threat | null>();
    const defuseAssignments = new Map<Ally, ContainmentCell>();
    const recontainAssignments = new Map<Ally, Anomaly>();
    const escortAssignments = new Map<Ally, Ally>();

    for (const a of alive) dangerAllies.set(a, this.dangerAt(a));

    const taken = new Set<Ally>();
    const pickEscort = (anchor: Ally, tx: number, ty: number) => {
      let bestEscort: Ally | null = null;
      let escortScore = Infinity;
      for (const a of alive) {
        if (taken.has(a) || dangerAllies.get(a) || a.type === 'marksman') continue;
        const score = core.dist(a.x, a.y, tx, ty) - (a.type === 'vanguard' ? 140 : 0);
        if (score < escortScore) { escortScore = score; bestEscort = a; }
      }
      if (bestEscort) {
        taken.add(bestEscort);
        escortAssignments.set(bestEscort, anchor);
      }
    };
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
        pickEscort(bestDefuser, cell.x, cell.padY);
      }
    }
    for (const anomaly of dormantAnomalies) {
      let bestKeeper: Ally | null = null;
      let bestDist = Infinity;
      for (const a of alive) {
        if (taken.has(a) || dangerAllies.get(a)) continue;
        const d = core.dist(a.x, a.y, anomaly.x, anomaly.y) - (a.type === 'medic' ? 35 : a.type === 'rifleman' ? 20 : 0);
        if (d < bestDist) { bestDist = d; bestKeeper = a; }
      }
      if (bestKeeper) {
        taken.add(bestKeeper);
        recontainAssignments.set(bestKeeper, anomaly);
        pickEscort(bestKeeper, anomaly.x, anomaly.y);
      }
    }

    const targets = this.collectTargets();
    const visibleContacts = this.collectVisibleContacts(alive, targets);
    const focus = this.pickSquadFocus(alive, targets);

    for (const a of alive) {
      this.updateOne(
        a,
        dt,
        alive,
        targets,
        visibleContacts,
        dangerAllies.get(a) ?? null,
        defuseAssignments.get(a) ?? null,
        recontainAssignments.get(a) ?? null,
        escortAssignments.get(a) ?? null,
        focus,
      );
    }
    this.run.allies = this.run.allies.filter(a => !a.dead);
  }

  private collectTargets(): (Enemy | Anomaly)[] {
    const breached = this.run.anomalies.length > 0;
    return [
      ...this.run.enemies.filter(e => !e.dead && e.grace <= 0 && (!breached || e.type === 'zombie')),
      ...this.run.anomalies.filter(a => !(a.dormant > 0)),
    ];
  }

  private collectVisibleContacts(alive: readonly Ally[], targets: readonly (Enemy | Anomaly)[]): Point[] {
    if (this.run.time - this.contactsAt < 0.14) return this.cachedContacts;
    const spots: Point[] = [];
    for (const t of targets) {
      if (alive.some(a => core.dist2(a.x, a.y, t.x, t.y) < 920 ** 2 && clear(a, t))) {
        spots.push({ x: t.x, y: t.y });
      }
    }
    this.contactsAt = this.run.time;
    this.cachedContacts = spots;
    return spots;
  }

  private dangerAt(a: Ally): Threat | null {
    return grenadeDangerAt(this.run.grenadeThreats, a);
  }

  private stepAllyTimers(a: Ally, dt: number): void {
    a.hit = Math.max(0, a.hit - dt);
    a.kick = Math.max(0, (a.kick || 0) - dt * 9);
    a.flash = Math.max(0, (a.flash || 0) - dt);
    a.grace = Math.max(0, a.grace - dt);
    a.invuln = Math.max(0, (a.invuln || 0) - dt);
    a.quiet = (a.quiet || 0) + dt;
    if (a.quiet >= 4.2 && a.armor < a.maxArmor) {
      a.armor = Math.min(a.maxArmor, a.armor + dt * 6.5);
    }
    a.cd = Math.max(0, a.cd - dt);
    a.healCd = Math.max(0, a.healCd - dt);
    if (a.flinchX || a.flinchY) {
      const decay = Math.exp(-26 * dt);
      a.flinchX = (a.flinchX || 0) * decay;
      a.flinchY = (a.flinchY || 0) * decay;
    }
  }

  private stepMarksmanLock(a: Ally, dt: number): boolean {
    if (a.lock <= 0) return false;
    const t = a.lockTarget;
    const blockedGoc = this.run.anomalies.length > 0 && t && 'type' in t && t.type !== 'zombie';
    const valid = t && !blockedGoc && !('dead' in t && t.dead) && !('dormant' in t && t.dormant > 0) && clear(a, t);
    if (!valid) {
      a.lock = 0;
      a.lockTarget = null;
      return false;
    }
    if (a.lock > 0.08) a.lockAngle = this.leadAngle(a, t, 1860, core.dist(a.x, a.y, t.x, t.y));
    a.angle = core.turnTo(a.angle, a.lockAngle, dt * 11);
    a.lock -= dt;
    if (a.lock <= 0) {
      this.fireMarksmanBeam(a, a.lockAngle);
      a.lockTarget = null;
      a.cd = a.elite ? 1.55 : 1.85;
    }
    return true;
  }

  private planAllyGoal(
    a: Ally,
    alive: readonly Ally[],
    bestTarget: Enemy | Anomaly | null,
    danger: Threat | null,
    defuseCell: ContainmentCell | null,
    recontainAnomaly: Anomaly | null,
    escortUnit: Ally | null,
    combat: boolean,
  ): void {
    const now = this.run.time;
    const def = data.ALLY[a.type];
    if (combat && defuseCell?.charge) {
      a.ai.mode = 'defuse';
      a.ai.defuseCell = defuseCell;
      a.ai.goal = { x: defuseCell.charge.x, y: defuseCell.charge.y };
      return;
    }
    if (combat && recontainAnomaly && (recontainAnomaly.dormant ?? 0) > 0) {
      a.ai.mode = 'recontain';
      a.ai.recontainAnomaly = recontainAnomaly;
      a.ai.goal = { x: recontainAnomaly.x, y: recontainAnomaly.y };
      return;
    }
    if (!combat) {
      if (now >= a.ai.nextThink) {
        a.ai.nextThink = now + 0.35;
        a.ai.mode = 'rally';
        a.ai.goal = this.patrolPoint(a);
      }
      return;
    }
    if (danger) {
      a.ai.mode = 'evade';
      a.ai.goal = this.planSpot(a, alive, null, 0, danger);
      return;
    }
    if (now < a.ai.nextThink) return;
    a.ai.nextThink = now + core.rand(0.18, 0.28);
    if (escortUnit && bestTarget) {
      a.ai.mode = 'escort';
      a.ai.escortUnit = escortUnit;
      const blockAngle = Math.atan2(bestTarget.y - escortUnit.y, bestTarget.x - escortUnit.x);
      const anchor = { x: escortUnit.x + Math.cos(blockAngle) * 48, y: escortUnit.y + Math.sin(blockAngle) * 48 };
      a.ai.goal = siteMap.open(anchor.x, anchor.y, a.r + 1) ? anchor : { x: escortUnit.x, y: escortUnit.y };
    } else if (escortUnit) {
      a.ai.mode = 'escort';
      a.ai.escortUnit = escortUnit;
      a.ai.goal = { x: escortUnit.x, y: escortUnit.y };
    } else if (a.type === 'vanguard' && bestTarget && this.run.squadOrder !== 'assault') {
      const player = this.run.player;
      if (core.dist(bestTarget.x, bestTarget.y, player.x, player.y) < 210) {
        const blockAngle = Math.atan2(bestTarget.y - player.y, bestTarget.x - player.x);
        const block = { x: player.x + Math.cos(blockAngle) * 54, y: player.y + Math.sin(blockAngle) * 54 };
        a.ai.mode = 'engage';
        a.ai.goal = siteMap.open(block.x, block.y, a.r + 1) ? block : { x: player.x, y: player.y };
      } else {
        a.ai.mode = 'engage';
        a.ai.goal = this.planSpot(a, alive, bestTarget, def.range * 0.65, null);
      }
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
      a.ai.mode = 'engage';
      a.ai.goal = a.ai.contact;
    } else {
      a.ai.mode = 'rally';
      a.ai.goal = this.patrolPoint(a);
    }
  }

  private tryDefuseCharge(a: Ally, dt: number, defuseCell: ContainmentCell | null): boolean {
    if (!defuseCell?.charge) return false;
    const charge = defuseCell.charge;
    const d = core.dist(a.x, a.y, charge.x, charge.y);
    if (d > 60 || (d > 48 && !clear(a, charge))) return false;
    charge.allyDefusing = true;
    a.angle = core.turnTo(a.angle, Math.atan2(charge.y - a.y, charge.x - a.x), dt * 9);
    charge.progress += dt * 0.45;
    if (charge.progress >= 1.55) {
      defuseCell.charge = null;
      this.run.fx(charge.x, charge.y, { type: 'ring', radius: 64, color: '#7ee0a0', duration: 0.45, bright: true });
      this.run.notify('alert_ally_defuse', { c: defuseCell.label });
      audio.play('defuse', charge);
    }
    return true;
  }

  private tryRecontainAnomaly(a: Ally, dt: number, anomaly: Anomaly | null): boolean {
    if (!anomaly || !(anomaly.dormant > 0)) return false;
    const d = core.dist(a.x, a.y, anomaly.x, anomaly.y);
    if (d > 64 || (d > 50 && !clear(a, anomaly))) return false;
    anomaly.allyRecontaining = true;
    a.angle = core.turnTo(a.angle, Math.atan2(anomaly.y - a.y, anomaly.x - a.x), dt * 9);
    anomaly.recontain = (anomaly.recontain || 0) + dt * 0.65;
    if (anomaly.recontain >= 1.8) {
      this.run.recontainAnomaly(anomaly, false);
    }
    return true;
  }

  private updateOne(
    a: Ally,
    dt: number,
    alive: readonly Ally[],
    targets: readonly (Enemy | Anomaly)[],
    visibleContacts: readonly Point[],
    danger: Threat | null,
    defuseCell: ContainmentCell | null,
    recontainAnomaly: Anomaly | null,
    escortUnit: Ally | null,
    focus: Enemy | Anomaly | null,
  ): void {
    this.stepAllyTimers(a, dt);

    const def = data.ALLY[a.type];
    const now = this.run.time;
    const combat = this.run.phase === 'combat' && !this.run.result;

    if (combat && a.type === 'medic' && a.healCd <= 0) {
      const patient = this.pickPatient(a, alive);
      if (patient && core.dist(a.x, a.y, patient.x, patient.y) <= 320 && clear(a, patient)) {
        this.castHeal(a, patient);
      }
    }

    if (combat && this.stepMarksmanLock(a, dt)) return;

    const bestTarget = combat ? this.pickCombatTarget(a, targets, focus) : null;
    if (bestTarget) {
      a.ai.contact = { x: bestTarget.x, y: bestTarget.y, at: now };
      a.ai.lastContactAt = now;
    } else if (combat) {
      const advancePoint = this.pickAdvanceTarget(a, targets, visibleContacts);
      if (advancePoint) a.ai.contact = { x: advancePoint.x, y: advancePoint.y, at: now };
      else if (a.ai.contact && (this.run.anomalies.length > 0 || now - a.ai.contact.at > 4)) a.ai.contact = null;
    } else {
      a.ai.contact = null;
    }

    this.planAllyGoal(a, alive, bestTarget, danger, defuseCell, recontainAnomaly, escortUnit, combat);

    if (combat && (this.tryDefuseCharge(a, dt, defuseCell) || this.tryRecontainAnomaly(a, dt, recontainAnomaly))) return;

    // Movement steering.
    const goal = a.ai.goal;
    const stopDist = a.ai.mode === 'defuse' || a.ai.mode === 'recontain' ? 14 : 18;
    const waypoint = goal && core.dist2(a.x, a.y, goal.x, goal.y) > stopDist ** 2 ? siteMap.waypoint(a, goal.x, goal.y) : null;
    const moveAngle = waypoint ? Math.atan2(waypoint.y - a.y, waypoint.x - a.x) : a.angle;
    const aimAngle = bestTarget ? Math.atan2(bestTarget.y - a.y, bestTarget.x - a.x) : moveAngle;
    const turnRate = def.frontGuard?.turnRate ?? 8.5;
    a.angle = core.turnTo(a.angle, a.ai.mode === 'evade' || !bestTarget ? moveAngle : aimAngle, dt * turnRate);
    if (waypoint) {
      const pace = a.ai.mode === 'defuse' || a.ai.mode === 'recontain' || a.ai.mode === 'evade' ? 1.08 : bestTarget ? 0.88 : 1.02;
      this.steer(a, moveAngle, dt, pace, alive, waypoint);
    }

    // Combat firing (even while advancing to a charge or patrolling).
    if (!combat || !bestTarget || a.cd > 0 || a.ai.mode === 'evade') return;
    const dist = core.dist(a.x, a.y, bestTarget.x, bestTarget.y);
    if (dist > def.range * 1.15 || Math.abs(core.angDiff(a.angle, aimAngle)) > 0.42) return;
    this.fire(a, bestTarget, dist);
  }

  private steer(a: Ally, angle: number, dt: number, speedMul: number, alive: readonly Ally[], waypoint: Point): void {
    const sepWeight = a.ai.mode === 'defuse' || a.ai.mode === 'recontain' ? 0.2 : 0.85;
    const pace = a.speed * speedMul * (a.elite ? 1.08 : 1);
    steerBody(a, angle, dt, pace, alive, sepWeight, 8, 0.45, 0.065, false, waypoint);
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
        if (los && (a.hp < a.max * 0.45 || a.type === 'marksman')) {
          const back = Math.atan2(y - target.y, x - target.x);
          const bx = x + Math.cos(back) * 30, by = y + Math.sin(back) * 30;
          const tucked = siteMap.open(bx, by, a.r) && !clear({ x: bx, y: by }, target);
          val += tucked ? 110 : a.hp < a.max * 0.45 ? -55 : 0;
        }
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

  private pickSquadFocus(alive: readonly Ally[], targets: readonly (Enemy | Anomaly)[]): Enemy | Anomaly | null {
    const f = this.cachedFocus;
    const valid = f && !('dead' in f && f.dead) && !('dormant' in f && f.dormant > 0);
    if (valid && this.run.time - this.focusAt < 0.14) return f;
    const player = this.run.player;
    let best: Enemy | Anomaly | null = null;
    let bestScore = 0;
    for (const t of targets) {
      const seen = alive.some(a => core.dist2(a.x, a.y, t.x, t.y) <= (data.ALLY[a.type].range * 1.15) ** 2 && clear(a, t));
      if (!seen) continue;
      let score = 40;
      if ('type' in t) {
        if (t.type === 'sapper') score += t.planting > 0 ? 520 : 300;
        else if (t.type === 'pylon') score += 280;
        else if (t.boss) score += 150;
        else if (t.type === 'marksman') score += 110;
        score += (1 - t.hp / t.max) * 170;
      } else {
        score += 340;
      }
      const near = core.dist(t.x, t.y, player.x, player.y);
      if (near < 200) score += 200 - near;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    this.focusAt = this.run.time;
    this.cachedFocus = best;
    return best;
  }

  private pickCombatTarget(a: Ally, targets: readonly (Enemy | Anomaly)[], focus: Enemy | Anomaly | null): Enemy | Anomaly | null {
    const range = data.ALLY[a.type].range;
    const player = this.run.player;
    let best: Enemy | Anomaly | null = null;
    let bestScore = -Infinity;
    for (const t of targets) {
      const d = core.dist(a.x, a.y, t.x, t.y);
      if (d > range * 1.15 || !clear(a, t)) continue;
      let priority = -d;
      if (t === focus) priority += 380;
      if ('type' in t) {
        if (t.type === 'sapper') priority += 240;
        else if (t.type === 'pylon') priority += 200;
        else if (t.type === 'marksman' && a.type === 'marksman') priority += 220;
        else if (t.type === 'breacher' && d < 160) priority += 280;
        else if (t.boss) priority += 100;
        if (a.type === 'vanguard' && this.run.squadOrder !== 'assault' && core.dist(t.x, t.y, player.x, player.y) < 190) priority += 160;
      } else {
        priority += 320;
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
      let d = core.dist(a.x, a.y, t.x, t.y) - (!('type' in t) ? 300 : t.type === 'sapper' ? 180 : 0);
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
    const amount = medic.elite ? 30 : 24;
    const applyPatch = (unit: Ally | Player, hpAdd: number, armorAdd: number) => {
      if (unit === this.run.player) {
        const p = unit;
        const gain = Math.min(this.run.healthLimit - p.hp, hpAdd + 4);
        p.hp += gain;
        p.armor = Math.min(this.run.armorLimit, p.armor + armorAdd);
        if (gain >= 1) {
          this.run.fx(p.x, p.y - 16, { type: 'text', vx: 0, vy: -24, text: '+' + Math.round(gain), color: '#6effb3', duration: 0.75 });
        }
      } else {
        const ally = unit as Ally;
        const gain = Math.min(ally.max - ally.hp, hpAdd);
        ally.hp += gain;
        ally.armor = Math.min(ally.maxArmor, ally.armor + armorAdd);
        if (gain >= 1) {
          this.run.fx(ally.x, ally.y - 14, { type: 'text', vx: 0, vy: -22, text: '+' + Math.round(gain), color: '#6effb3', duration: 0.7 });
        }
      }
    };
    applyPatch(target, amount + (isPlayer ? 0 : 2), 15);
    let splash = 0;
    const candidates: (Ally | Player)[] = [this.run.player, ...this.run.allies.filter(a => !a.dead)];
    for (const unit of candidates) {
      if (splash >= 2) break;
      if (unit === target) continue;
      if (unit === this.run.player && (unit.hp <= 0 || unit.hp >= this.run.healthLimit * 0.96)) continue;
      if (unit !== this.run.player && (unit as Ally).hp >= (unit as Ally).max * 0.96) continue;
      if (core.dist(target.x, target.y, unit.x, unit.y) > 160) continue;
      applyPatch(unit, 10, 8);
      this.run.fx(unit.x, unit.y, { type: 'ring', radius: 22, color: '#5effb0', duration: 0.28 });
      splash++;
    }
    medic.healCd = 2.05;
    this.run.fx(medic.x, medic.y, { type: 'arc', tx: target.x, ty: target.y, color: '#5effb0', duration: 0.26 });
    this.run.fx(target.x, target.y, { type: 'ring', radius: 32, color: '#5effb0', duration: 0.36, bright: true });
    effects.light(target.x, target.y, 95, '#5effb0', 0.28, 0.75);
    audio.play('pill', { x: target.x, y: target.y, vol: 0.4 });
  }

  private fire(a: Ally, target: Enemy | Anomaly, distance: number): void {
    const aim = this.leadAngle(a, target, a.type === 'vanguard' ? 1120 : 1540, distance);
    const dmgScale = (a.elite ? 1.15 : 1) * (0.95 + this.run.diff.hp * 0.08);
    if (a.type === 'marksman') {
      a.lock = 0.3;
      a.lockTarget = target;
      a.lockAngle = aim;
      audio.play('beep', { x: a.x, y: a.y, vol: 0.35 });
      return;
    }
    if (a.type === 'vanguard') {
      const mx = a.x + Math.cos(aim) * (a.r + 4);
      const my = a.y + Math.sin(aim) * (a.r + 4);
      for (const offset of [-0.18, -0.09, 0, 0.09, 0.18]) {
        this.run.combat.bullet(mx, my, aim + offset, 1140, 10 * dmgScale, 'ally', {
          life: 0.42, len: 13, color: '#7ee8ff', knock: 150, kind: 'b12',
        });
      }
      effects.muzzle(mx, my, aim, '#7ee8ff', 0.88);
      audio.play('shotgun', { x: a.x, y: a.y, vol: 0.34 });
      a.flash = 0.075;
      a.kick = 1;
      a.cd = 0.95;
      return;
    }
    if (a.type === 'medic') {
      this.shotBullet(a, aim, 1380, 18 * dmgScale, 0.055, '#7ef5c4', 16, 0.85);
      audio.play('pistol', { x: a.x, y: a.y, vol: 0.28 });
      a.cd = 0.4;
      return;
    }
    a.burst = (a.burst || 0) + 1;
    this.shotBullet(a, aim, 1560, 17 * dmgScale, 0.06, '#ffd780', 20, 0.92);
    audio.play('rifle', { x: a.x, y: a.y, vol: 0.25 });
    if (a.burst < 3) a.cd = 0.095;
    else { a.burst = 0; a.cd = core.rand(0.48, 0.68); }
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
    const dmg = (a.elite ? 102 : 85) * (0.95 + this.run.diff.hp * 0.08);
    effects.muzzle(mx, my, angle, '#ffd27a', 1.25);
    fireRailBeam(this.run, mx, my, angle, 960, dmg, 180, '#ffd27a', 24, {
      hitPad: 2, beamDuration: 0.22, sparkCount: 9, sparkSpeed: 280, lightRadius: 95, byAlly: true,
    });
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
