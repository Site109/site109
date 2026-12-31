import { audio } from './audio';
import * as core from './core';
import type { Point } from './core';
import type { Operation } from './game';
import { map as siteMap } from './map';
import type { CollisionBody } from './map';
import type { Ally, Anomaly, Contact, ContainmentCell, Enemy, EnemyMind, EnemyMode, Player, RemotePlayer, Threat } from './simulation';
import { FRAG_DRAG, grenadeDangerAt, hasClearSight } from './tactics-shared';

type HostileTarget = Player | Ally | Anomaly | RemotePlayer;

function isTargetAlive(p: HostileTarget): boolean {
  if ('kind' in p) return !(p.dormant > 0);
  if ('down' in p) return !p.down && p.hp > 0;
  return p.hp > 0;
}

/* Coalition decisions use sightings, sound and recent reports. Movement and weapons update every frame. */
type EnemyWithMind = Enemy & { ai: EnemyMind };
function hasMind(e: Enemy): e is EnemyWithMind { return e.ai !== undefined; }
const M = siteMap;
const tactics = {
  safe: { think: 0.34, react: 0.34, memory: 3, lead: 0.28 },
  euclid: { think: 0.24, react: 0.21, memory: 4.4, lead: 0.62 },
  keter: { think: 0.17, react: 0.13, memory: 5.8, lead: 0.85 },
};
const patrol = M.patrol;
const positionAngles = Array.from({ length: 12 }, (_, i) => ({
  x: Math.cos(i * core.TAU / 12), y: Math.sin(i * core.TAU / 12),
}));

const clear = hasClearSight;

function canNotice(e: EnemyWithMind, p: Point, distance: number): boolean {
  if (distance < 128 || e.ai.visible) return true;
  return Math.abs(core.angDiff(e.angle, Math.atan2(p.y - e.y, p.x - e.x))) < 1.95;
}

function searchEntry(e: EnemyWithMind, contact: Contact): Point {
  const vx = contact.vx ?? 0, vy = contact.vy ?? 0;
  const speed = Math.hypot(vx, vy);
  if (speed < 40) return contact;
  const distance = Math.min(e.ai.flank ? 190 : 130, speed * (e.ai.flank ? 0.58 : 0.36));
  const heading = Math.atan2(vy, vx);
  const from = { x: contact.x, y: contact.y, r: e.r };
  for (const offset of [e.ai.flankSide * 0.55, 0, -e.ai.flankSide * 0.9]) {
    const x = from.x + Math.cos(heading + offset) * distance;
    const y = from.y + Math.sin(heading + offset) * distance;
    if (M.canWalk(from, x, y)) return { x, y };
  }
  return contact;
}

function scout(e: EnemyWithMind): Point {
  const ai = e.ai;
  const contact = ai.contact;
  const arrived = (goal: Point, range: number) => core.dist2(e.x, e.y, goal.x, goal.y) < range ** 2 ||
    (e.type !== 'drone' && !M.waypoint(e, goal.x, goal.y));
  if (contact) {
    const previous = ai.searchContact;
    if (!previous || ai.mode !== 'search' || core.dist2(previous.x, previous.y, contact.x, contact.y) > 48 ** 2) {
      ai.searchContact = contact;
      ai.searchStep = -1;
      ai.searchGoal = searchEntry(e, contact);
    }
    if (!ai.searchGoal || arrived(ai.searchGoal, 24)) {
      const center = ai.searchContact ?? contact;
      const bearing = center.vx || center.vy ? Math.atan2(center.vy ?? 0, center.vx ?? 0) : e.angle;
      ai.searchGoal = null;
      while (++ai.searchStep < 4) {
        const angle = bearing + ai.flankSide * ai.searchStep * Math.PI / 2;
        const x = center.x + Math.cos(angle) * 105, y = center.y + Math.sin(angle) * 105;
        if (M.open(x, y, e.r + 1) && clear(center, { x, y }, e.r)) {
          ai.searchGoal = { x, y };
          break;
        }
      }
    }
    if (ai.searchGoal) return ai.searchGoal;
  } else {
    ai.searchContact = undefined;
    ai.searchGoal = null;
  }
  if (arrived(patrol[ai.patrol], 28)) {
    ai.patrol = (ai.patrol + e.swing + patrol.length) % patrol.length;
  }
  return patrol[ai.patrol];
}

function nearbyAlly(run: Operation, e: Enemy, score: (ally: EnemyWithMind, distance: number) => number): EnemyWithMind | null {
  let best: EnemyWithMind | null = null, bestScore = 0;
  for (const o of run.enemies) {
    if (o === e || o.dead || o.grace > 0 || !hasMind(o)) continue;
    const d = core.dist(e.x, e.y, o.x, o.y);
    if (d > 350) continue;
    const value = score(o, d);
    if (value > bestScore) { best = o; bestScore = value; }
  }
  return best;
}

function dangerAt(run: Operation, e: Enemy): Threat | null {
  return grenadeDangerAt(run.grenadeThreats, e);
}

function anchorFor(run: Operation, e: EnemyWithMind, contact?: Contact | null): CollisionBody | null {
  const ai = e.ai;
  const ally = e.type === 'shield'
    ? nearbyAlly(run, e, (o, d) => {
      if (o.type === 'sapper' && o.target) return 420 - d;
      if ((o.type === 'trooper' || o.type === 'adept' || o.type === 'marksman') && o.ai.visible) return 290 - d;
      return 0;
    })
    : e.type === 'adept' ? nearbyAlly(run, e, (o, d) => {
      if (o.type === 'drone' || o.type === 'adept' || o.ward > 0.9) return 0;
      return 215 - d + (o.type === 'sapper' || o.boss ? 95 : 0) + 100 * (1 - o.hp / o.max);
    }) : null;
  if (ally) {
    if (e.type === 'adept') return { x: ally.x, y: ally.y, r: 120 };
    const facing = contact || (ally.target && { x: ally.target.x, y: ally.target.padY });
    if (!facing) return null;
    const angle = Math.atan2(facing.y - ally.y, facing.x - ally.x);
    const x = ally.x + Math.cos(angle) * 57, y = ally.y + Math.sin(angle) * 57;
    if (M.open(x, y, e.r + 1) && clear(ally, { x, y }, e.r)) return { x, y, r: 24 };
    return { x: ally.x, y: ally.y, r: 55 };
  }
  if (e.type === 'trooper' && !ai.flank) {
    const c = run.cells.find(cell => cell.charge && core.dist2(e.x, e.y, cell.x, cell.padY) < 250 ** 2);
    if (c) return { x: c.x, y: c.padY - 42, r: 85 };
  }
  return null;
}

function nearbyDefenders(run: Operation, origin: Point, radius = 780): Point[] {
  const list: { pt: Point; d2: number }[] = [];
  const r2 = radius * radius;
  if (run.player.hp > 0) {
    const d2 = core.dist2(origin.x, origin.y, run.player.x, run.player.y);
    if (d2 < r2) list.push({ pt: run.player, d2 });
  }
  for (const a of run.allies) {
    if (a.dead) continue;
    const d2 = core.dist2(origin.x, origin.y, a.x, a.y);
    if (d2 < r2) list.push({ pt: a, d2 });
  }
  if (list.length > 6) {
    list.sort((a, b) => a.d2 - b.d2);
    list.length = 6;
  }
  return list.map(entry => entry.pt);
}

function planPosition(run: Operation, e: EnemyWithMind, target: Point | null | undefined, range: number, anchor: CollisionBody | null, danger: Threat | null, mode: EnemyMode): Point {
  const ai = e.ai;
  const facing = target ? Math.atan2(e.y - target.y, e.x - target.x) : e.angle;
  const flankAngle = ai.flankAngle;
  const others = run.enemies.filter((o): o is EnemyWithMind => o !== e && !o.dead && hasMind(o) &&
    core.dist2(e.x, e.y, o.x, o.y) < 420 ** 2);
  const shields = e.type !== 'shield' ? others.filter(o => o.type === 'shield') : [];
  const defenders = !e.boss && e.type !== 'shield' ? nearbyDefenders(run, e, 780) : [];
  let best: Point = e, high = -Infinity;
  function score(x: number, y: number, travel: number): void {
    const point = { x, y };
    if (travel && (!M.open(x, y, e.r + 1) || !M.canWalk(e, x, y))) return;
    let value = -travel * 0.23;
    if (target && range) {
      const d = core.dist(x, y, target.x, target.y);
      const exposed = clear(point, target);
      value -= Math.abs(d - range) * (mode === 'cover' ? 0.2 : 0.65);
      value += mode === 'cover' ? (exposed ? -156 : 86) : (exposed ? 68 : -50);
      if (ai.flank && mode === 'fight') {
        const angle = Math.atan2(y - target.y, x - target.x);
        value += 95 * Math.cos(core.angDiff(angle, flankAngle ?? facing));
      }
      if (defenders.length > 1) {
        let lines = 0;
        for (const u of defenders) {
          if (core.dist2(x, y, u.x, u.y) < 740 ** 2 && clear(point, u)) lines++;
        }
        if (mode === 'cover') value -= lines * 185;
        else if (lines > 1) value -= (lines - 1) * 140;
      }
      for (const s of shields) {
        const ds = core.dist(x, y, s.x, s.y);
        if (ds >= 40 && ds <= 120 && d > core.dist(s.x, s.y, target.x, target.y) + 18) {
          value += 65;
          break;
        }
      }
    }
    if (anchor) value -= Math.abs(core.dist(x, y, anchor.x, anchor.y) - anchor.r) * 0.85;
    if (danger) {
      const d = core.dist(x, y, danger.x, danger.y);
      const escape = Math.min(travel, e.speed * danger.device.life) / (travel || 1);
      const arrival = { x: core.lerp(e.x, x, escape), y: core.lerp(e.y, y, escape) };
      const margin = core.dist(arrival.x, arrival.y, danger.x, danger.y) - danger.r - e.r;
      value += clear(arrival, danger) ? core.clamp(margin, -220, 24) * 3.3 : 145;
      value += Math.min(d - danger.r - e.r, 35) * 0.7;
    }
    for (const o of others) {
      const d = core.dist(x, y, o.x, o.y), gap = e.r + o.r + 15;
      if (d < gap) value -= (gap - d) * 2;
      const reserved = o.ai.goal;
      if (reserved && o.ai.mode === 'fight') {
        const separation = core.dist(x, y, reserved.x, reserved.y);
        if (separation < 48) value -= (48 - separation) * 0.65;
      }
    }
    if (ai.goal && ai.mode === mode && core.dist2(x, y, ai.goal.x, ai.goal.y) < 38 ** 2) value += 18;
    if (value > high) { high = value; best = point; }
  }
  score(e.x, e.y, 0);
  if (mode === 'cover' && target) {
    const away = Math.atan2(e.y - target.y, e.x - target.x);
    for (const dist of [46, 92]) {
      score(e.x + Math.cos(away) * dist, e.y + Math.sin(away) * dist, dist);
      score(e.x + Math.cos(away + 1.2) * dist, e.y + Math.sin(away + 1.2) * dist, dist);
      score(e.x + Math.cos(away - 1.2) * dist, e.y + Math.sin(away - 1.2) * dist, dist);
    }
  }
  for (const radius of [44, 102, 185]) {
    for (const dir of positionAngles) score(e.x + dir.x * radius, e.y + dir.y * radius, radius);
  }
  if (anchor && M.open(anchor.x, anchor.y, e.r + 1)) {
    score(anchor.x, anchor.y, core.dist(e.x, e.y, anchor.x, anchor.y));
  }
  return best;
}

export class EnemyTactics {
  constructor(private readonly run: Operation) {}

  makeEnemyMind(e: Enemy): EnemyMind {
    const flank = e.type === 'breacher' || (e.type === 'trooper' && core.chance(0.38));
    return { nextThink: this.run.time + core.rand(0, 0.17), flank, patrol: e.y < M.surface ? 0 : 1,
      searchStep: -1, flankSide: e.swing, readyAt: 0 };
  }

  updateEnemyIntelligence(): void {
    if (this.run.time < (this.run.grenadeScanAt || 0)) return;
    this.run.grenadeScanAt = this.run.time + 0.11;
    this.run.grenadeThreats = [];
    for (const d of this.run.devices) {
      if (d.type !== 'frag' || d.life > 0.79 || d.life <= 0) continue;
      const predicted = { x: d.x, y: d.y, r: d.r };
      let vx = d.vx, vy = d.vy;
      for (let t = d.life; t > 0.00001; t -= 0.033) {
        const step = Math.min(t, 0.033), x = predicted.x, y = predicted.y;
        M.move(predicted, vx * step, vy * step);
        vx *= (predicted.x === x ? -1 : 1) * FRAG_DRAG ** step;
        vy *= (predicted.y === y ? -1 : 1) * FRAG_DRAG ** step;
      }
      this.run.grenadeThreats.push({ x: predicted.x, y: predicted.y, r: 151, device: d });
    }
  }

  thinkEnemy(e: Enemy, distance: number, sight: boolean, range: number, target: HostileTarget = this.run.player): void {
    if (!hasMind(e)) return;
    const ai = e.ai, now = this.run.time, tuning = tactics[this.run.diff.id];
    const shocked = e.hit > 0.05;
    if (now < ai.nextThink && !shocked) return;
    ai.nextThink = now + tuning.think * (shocked ? 0.5 : core.rand(0.8, 1.2));
    const p = this.run.player;
    const visible = sight && canNotice(e, target, distance);
    if (visible) {
      const reacquired = !ai.contact || now - (ai.lastSight ?? -Infinity) > 0.65;
      if (reacquired) {
        ai.readyAt = now + tuning.react * core.rand(0.85, 1.2);
        const other = nearbyAlly(this.run, e, (o, d) => o.ai.visible && !o.ai.flank ? 350 - d : 0);
        if (ai.flank) {
          const partner = nearbyAlly(this.run, e, (o, d) => o.ai.visible && o.ai.flank ? 350 - d : 0);
          ai.flankSide = partner ? -partner.ai.flankSide : e.swing;
          const front = other || e;
          ai.flankAngle = Math.atan2(front.y - target.y, front.x - target.x) + ai.flankSide * 1.08;
        }
      }
      ai.lastSight = now;
      const vx = 'vx' in target ? target.vx || 0 : 0;
      const vy = 'vy' in target ? target.vy || 0 : 0;
      ai.contact = ai.report = { x: target.x, y: target.y, vx, vy, at: now };
      if (target === p && p.flash > 0 && distance < 520 &&
        Math.abs(core.angDiff(p.angle, Math.atan2(e.y - p.y, e.x - p.x))) < 0.21) ai.pressureUntil = now + 0.65;
    } else if ('kind' in target && isTargetAlive(target)) {
      // An active anomaly breach overrides other leads so GOC teams actively hunt it across corridors.
      ai.contact = { x: target.x, y: target.y, vx: 0, vy: 0, at: now };
    } else {
      if (ai.contact && now - ai.contact.at > tuning.memory) ai.contact = null;
      const other = nearbyAlly(this.run, e, (o, d) => {
        const report = o.ai.report;
        if (!report || report.at <= (ai.contact?.at ?? -Infinity) || now - report.at > 1.35) return 0;
        return 100 * (1.35 - (now - report.at)) + (350 - d) / 10;
      });
      if (other?.ai.report && now - other.ai.report.at <= 1.35 &&
        other.ai.report.at > (ai.contact?.at ?? -Infinity)) ai.contact = other.ai.report;
      const shot = this.run.enemyNoise;
      if (p.hp > 0 && shot && now - shot.at < 1 && shot.at > (ai.contact?.at ?? -Infinity) &&
        core.dist2(e.x, e.y, shot.x, shot.y) < (clear(e, shot) ? 980 : 480) ** 2) ai.contact = shot;
    }
    ai.visible = visible;
    const danger = !e.boss && e.type !== 'drone' ? dangerAt(this.run, e) : null;
    if (e.type === 'sapper') this.chooseSapperCell(e);

    if (danger) {
      const escape = planPosition(this.run, e, null, 0, null, danger, 'evade');
      if (core.dist2(e.x, e.y, escape.x, escape.y) > 12 ** 2) {
        ai.goal = escape; ai.mode = 'evade';
        return;
      }
    }
    if (e.type === 'sapper' && e.target) {
      const hot = ai.contact && core.dist2(ai.contact.x, ai.contact.y, e.target.x, e.target.padY) < 180 ** 2
        && clear(ai.contact, { x: e.target.x, y: e.target.padY });
      if (hot && (ai.pressureUntil || 0) > now && e.hp / e.max < 0.55 && e.planting < 0.4) {
        e.target = null;
        ai.chooseAgainAt = now + 1.5;
      } else {
        ai.goal = null; ai.mode = 'plant';
        return;
      }
    }
    if (e.type === 'drone' || e.boss) {
      ai.goal = 'kind' in target && isTargetAlive(target) ? { x: target.x, y: target.y } : scout(e);
      ai.mode = 'search';
      return;
    }
    const anchor = anchorFor(this.run, e, ai.contact);
    if (e.type === 'adept') this.wardNearby(e);
    if (!visible && (!ai.contact || !ai.coverUntil || now >= ai.coverUntil)) {
      if (anchor) {
        ai.goal = M.canWalk(e, anchor.x, anchor.y) ? planPosition(this.run, e, null, 0, anchor, null, 'escort') : anchor;
        ai.mode = 'escort';
      } else {
        ai.goal = scout(e);
        ai.mode = 'search';
      }
      return;
    }

    const pressured = (ai.pressureUntil || 0) > now;
    const defenders = this.run.allies.length ? nearbyDefenders(this.run, e, 640) : [];
    const crossfire = defenders.filter(u => clear(e, u)).length;
    const outnumbered = crossfire >= 2 && !e.boss && e.type !== 'shield' && e.type !== 'apc';
    const wounded = !e.boss && e.type !== 'shield' && e.type !== 'apc' && (e.hp < e.max * (outnumbered ? 0.6 : 0.4));
    if (wounded && visible) ai.coverUntil = Math.max(ai.coverUntil || 0, now + (outnumbered ? 1.55 : 1.3));
    if (e.type === 'trooper' && !ai.flank && !anchor && visible && !pressured && !wounded && !outnumbered &&
      now >= (ai.coverUntil || 0) && distance >= range * 0.55 && distance <= range * 1.15 &&
      nearbyAlly(this.run, e, (o, d) => {
        const goal = o.ai.goal;
        return o.ai.flank && o.ai.visible && o.ai.mode === 'fight' && goal &&
          core.dist2(o.x, o.y, goal.x, goal.y) > 42 ** 2 ? 350 - d : 0;
      })) {
      ai.goal = null;
      ai.mode = 'fight';
      return;
    }
    if (e.type !== 'shield' && !(e.lock > 0) && now >= (ai.coverReadyAt || 0) &&
      ((outnumbered && e.cd > 0.25) || (pressured && e.cd > 0.2 && e.type !== 'breacher') || (e.type === 'marksman' && e.cd > 1.2))) {
      ai.coverUntil = now + (e.type === 'marksman' ? 1.25 : outnumbered ? 1.35 : 0.78);
      ai.coverReadyAt = now + (outnumbered ? 2.1 : 2.9);
    }
    const mode = now < (ai.coverUntil || 0) ? 'cover' : 'fight';
    const baseDist = e.type === 'breacher' ? range * 0.76
      : e.type === 'marksman' ? range * 1.04
        : range * (this.run.allies.length ? 0.96 : 0.86);
    const preferred = baseDist * (wounded || outnumbered ? 1.24 : 1);
    ai.goal = planPosition(this.run, e, ai.contact, preferred, anchor, null, mode);
    ai.mode = mode;
    if (mode === 'fight' && visible && distance > range * 1.2 && core.dist2(e.x, e.y, ai.goal.x, ai.goal.y) < 12 ** 2) {
      ai.goal = ai.contact;
    }
  }

  chooseSapperCell(e: EnemyWithMind): void {
    if (M.mapId === 'outskirts') {
      e.target = null;
      e.planting = 0;
      const aiOut = e.ai;
      if (aiOut && !aiOut.visible) {
        let bestPt: ContainmentCell | null = null, bestDist = Infinity;
        for (const c of this.run.cells) {
          if (c.hp <= 0) continue;
          const d = core.dist2(e.x, e.y, c.x, c.padY);
          if (d < bestDist) { bestDist = d; bestPt = c; }
        }
        if (bestPt) aiOut.goal = { x: bestPt.x, y: bestPt.padY };
      }
      return;
    }
    const ai = e.ai;
    if (e.target && e.target.hp > 0 && !e.target.charge &&
      (e.planting > 0 || this.run.time < (ai.chooseAgainAt || 0))) return;
    let best: ContainmentCell | null = null, low = Infinity;
    for (const c of this.run.cells) {
      if (c.hp <= 0 || c.charge) continue;
      const cost = M.routeCost(e, c.x, c.padY);
      if (cost > M.width * M.height) continue;
      const contact = ai.contact;
      let guards = 0;
      for (const u of nearbyDefenders(this.run, { x: c.x, y: c.padY }, 320)) {
        if (clear(u, { x: c.x, y: c.padY })) guards++;
      }
      if (!guards && contact && core.dist2(contact.x, contact.y, c.x, c.padY) < 265 ** 2 &&
        clear(contact, { x: c.x, y: c.padY })) guards = 1;
      let score = cost + c.hp * 1.4 + guards * 480 - (e.target === c ? 145 : 0);
      for (const o of this.run.enemies) if (o !== e && !o.dead && o.target === c) score += 620;
      if (score < low) { low = score; best = c; }
    }
    if (e.target !== best) e.planting = 0;
    e.target = best;
    ai.chooseAgainAt = this.run.time + core.rand(0.9, 1.25);
  }

  wardNearby(e: EnemyWithMind): void {
    const ai = e.ai;
    if ((ai.wardAt || 0) > this.run.time) return;
    const allies = this.run.enemies.filter(o => o !== e && !o.dead && o.ai &&
      o.type !== 'drone' && o.ward < 0.8 && core.dist2(e.x, e.y, o.x, o.y) < 175 ** 2 && clear(e, o));
    if (allies.length < 2 && !allies.some(o => (o.type === 'sapper' || o.boss) && (o.hp < o.max || ai.visible))) return;
    for (const o of allies) o.ward = 2.6;
    this.run.fx(e.x, e.y, { type: 'ring', radius: 175, color: '#8ae6ff', duration: 0.45, bright: true });
    audio.play('wardon', e);
    ai.wardAt = this.run.time + 4.8;
  }

  enemyAim(e: Enemy, p: Point & { vx?: number; vy?: number }, speed: number, distance: number): number {
    const tuning = tactics[this.run.diff.id];
    const lead = Math.min(0.55, distance / speed) * tuning.lead;
    const x = p.x + core.clamp((p.vx || 0) * lead, -96, 96);
    const y = p.y + core.clamp((p.vy || 0) * lead, -96, 96);
    if (clear(p, { x, y }) && clear(e, { x, y })) return Math.atan2(y - e.y, x - e.x);
    return Math.atan2(p.y - e.y, p.x - e.x);
  }

  enemySight(e: Enemy, p: HostileTarget, distance: number): boolean {
    return isTargetAlive(p) && distance <= 1350 && !M.solidAt(e.x, e.y) && clear(e, p);
  }
}
