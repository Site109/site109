import { audio } from './audio';
import * as core from './core';
import type { Point } from './core';
import * as data from './data';
import type { EnemyType } from './data';
import { fx as effects } from './fx';
import type { Operation } from './game';
import { map as siteMap } from './map';
import type { Ally, Anomaly, Enemy, Player, ProjectileOptions, RemotePlayer } from './simulation';
import { isRemoteTarget, steerBody, strikeFriendly } from './tactics-shared';

const enemyRanges: Partial<Record<EnemyType, number>> = { trooper: 480, breacher: 290, sapper: 410, marksman: 880, gunner: 540, grenadier: 620, shield: 380, adept: 600, apc: 620, exo: 660, archon: 580 };

export class ThreatSystem {
  constructor(private readonly run: Operation) {}

  spawn(type: EnemyType, point: Point, options: Partial<Pick<Enemy, 'elite' | 'hunter' | 'from' | 'grace' | 'angle'>> = {}): Enemy {
    const def = data.ENEMY[type];
    const max = (def?.hp || 55) * this.run.diff.hp * (this.run.def.hpMul || 1) * (options.elite ? 1.5 : 1);
    const e: Enemy = { ...point, type, hp: max, max, r: def?.r || 12, speed: def?.speed || 132,
      boss: !!def?.boss, wards: 0, angle: Math.PI / 2, cd: core.rand(0.4, 1.2), grace: 0.53,
      ward: 0, hit: 0, step: 0, lock: 0, lockAngle: 0, planting: 0, armed: 0, stomp: 0, swing: core.pick([-1, 1]), ...options };
    if (type !== 'drone' && type !== 'pylon') {
      const fixed = siteMap.collide(e.x, e.y, e.r);
      e.x = fixed.x; e.y = fixed.y;
    }
    if (type !== 'zombie' && type !== 'pylon') e.ai = this.run.tactics.makeEnemyMind(e);
    this.run.enemies.push(e);
    this.run.fx(e.x, e.y, {
      type: 'ring',
      radius: e.r * (options.hunter ? 3.0 : 2.3),
      color: options.hunter ? '#7ce0ff' : e.boss ? '#ff9a4a' : '#5cc6ff',
      duration: options.hunter ? 0.75 : 0.6,
      bright: !!options.hunter,
    });
    if (e.boss) {
      audio.play('rise', e);
      this.run.shake = Math.max(this.run.shake, 0.6);
    } else if (type !== 'pylon' && type !== 'zombie' && core.chance(0.25)) audio.play('ding', { x: e.x, y: e.y, vol: 0.5 });
    return e;
  }

  steer(e: Enemy, angle: number, dt: number, speed = 1, flying = false, waypoint?: Point): void {
    const pace = e.speed * speed * (e.elite ? 1.12 : 1);
    steerBody(e, angle, dt, pace, this.run.enemies, 0.75, 5, 0.5, 0.055, flying, waypoint);
  }

  volley(e: Enemy, angle: number, count: number, spread: number, speed: number, damage: number, sound: string, options?: ProjectileOptions): void {
    const r = e.r * 0.84;
    for (let i = 0; i < count; i++) {
      const a = angle + (count > 1 ? (i / (count - 1) - 0.5) * spread : core.rand(-spread, spread));
      this.run.combat.bullet(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, a, speed, damage * (e.elite ? 1.2 : 1), 'hostile', options);
    }
    e.flash = 0.085;
    e.kick = 1;
    if (!options || !options.homing) effects.muzzle(e.x + Math.cos(angle) * (e.r + 8), e.y + Math.sin(angle) * (e.r + 8), angle, '#ff9a6a', e.boss ? 1.2 : 0.75);
    audio.play(sound, e);
  }

  private isTargetValid(t: Player | Ally | Anomaly | RemotePlayer): boolean {
    if ('kind' in t) return !(t.dormant > 0);
    if ('down' in t) return !t.down && t.hp > 0;
    if ('maxArmor' in t) return !t.dead;
    return t.hp > 0;
  }

  private pickTarget(e: Enemy): Player | Ally | Anomaly | RemotePlayer {
    const activeAnomalies = this.run.anomalies.filter(a => !(a.dormant > 0));
    if (activeAnomalies.length) {
      const cached = e.targetCache;
      if (cached && 'kind' in cached.ref && !(cached.ref.dormant > 0) && this.run.time - cached.at < 0.14) {
        return cached.ref;
      }
      let bestAnomaly = activeAnomalies[0];
      let bestScore = Infinity;
      for (const a of activeAnomalies) {
        let score = core.dist(e.x, e.y, a.x, a.y);
        if (score < 1420 && siteMap.trace(e.x, e.y, a.x, a.y) === 1) score -= 260;
        if (score < bestScore) { bestScore = score; bestAnomaly = a; }
      }
      e.targetCache = { ref: bestAnomaly, at: this.run.time };
      return bestAnomaly;
    }
    const cached = e.targetCache;
    if (cached && !('kind' in cached.ref) && this.isTargetValid(cached.ref) && this.run.time - cached.at < 0.16) {
      return cached.ref;
    }
    const p = this.run.player;
    const allies = this.run.allies;
    const remotes = this.run.remotePlayers;
    if (!allies.length && !remotes.length) {
      e.targetCache = { ref: p, at: this.run.time };
      return p;
    }
    let best: Player | Ally | RemotePlayer = p;
    let bestScore = p.hp > 0 ? this.targetScore(e, p) : Infinity;
    for (const r of remotes) {
      if (r.down || r.hp <= 0) continue;
      const score = this.targetScore(e, r);
      if (score < bestScore) { bestScore = score; best = r; }
    }
    for (const a of allies) {
      if (a.dead) continue;
      const score = this.targetScore(e, a);
      if (score < bestScore) { bestScore = score; best = a; }
    }
    e.targetCache = { ref: best, at: this.run.time };
    return best;
  }

  private targetScore(e: Enemy, t: Player | Ally | RemotePlayer): number {
    let score = core.dist(e.x, e.y, t.x, t.y);
    if (score < 1420 && siteMap.trace(e.x, e.y, t.x, t.y) === 1) score -= 210;
    if ('down' in t) {
      if (t.hp > 0) score -= (1 - t.hp / Math.max(1, t.maxHp)) * 100;
      return score;
    }
    if (!('type' in t)) {
      const noise = this.run.enemyNoise;
      if (noise && this.run.time - noise.at < 0.7) score -= 90;
      if (t.hp > 0) score -= (1 - t.hp / this.run.healthLimit) * 120;
      return score;
    }
    if (t.type === 'vanguard') score -= 40;
    for (const c of this.run.cells) {
      const charge = c.charge;
      if (charge && charge.allyDefusing === true && core.dist2(t.x, t.y, charge.x, charge.y) < 70 ** 2) {
        score -= 340;
        break;
      }
    }
    score -= (1 - t.hp / t.max) * 160;
    return score;
  }

  updateEnemy(e: Enemy, dt: number): void {
    e.hit = Math.max(0, e.hit - dt);
    e.kick = Math.max(0, (e.kick || 0) - dt * 8);
    e.ward = Math.max(0, e.ward - dt);
    e.flash = Math.max(0, (e.flash || 0) - dt);
    if (e.flinchX || e.flinchY) {
      const flinchDecay = Math.exp(-26 * dt);
      e.flinchX = (e.flinchX || 0) * flinchDecay;
      e.flinchY = (e.flinchY || 0) * flinchDecay;
    }
    if ((e.grace -= dt) > 0 || e.type === 'pylon' || this.run.phase !== 'combat') return;
    const p = this.pickTarget(e);
    e.cd -= dt;
    const distance = core.dist(e.x, e.y, p.x, p.y);
    const range = enemyRanges[e.type] ?? 0;
    const sight = !!e.ai && this.run.tactics.enemySight(e, p, distance);
    if (e.ai) this.run.tactics.thinkEnemy(e, distance, sight, range, p);
    const ai = e.ai;
    const visible = sight && !!ai?.visible;
    const angle = visible ? Math.atan2(p.y - e.y, p.x - e.x) : e.angle;
    if (e.type === 'drone' && ai) {
      const goal = visible ? p : ai.goal;
      if (goal) e.angle = core.turnTo(e.angle, Math.atan2(goal.y - e.y, goal.x - e.x), dt * 9);
      if ((visible && distance < 70) || e.armed > 0) {
        if (!e.armed) audio.play('beep', e);
        e.armed = (e.armed || 0) + dt;
        this.steer(e, e.angle, dt, 0.45);
        if (e.armed > 0.42) {
          e.dead = true;
          this.run.combat.explode(e.x, e.y, 64, 26, 'hostile');
        }
      } else if (goal) this.steer(e, e.angle + Math.sin(this.run.time * 3 + e.swing) * 0.5, dt, 1, true);
      return;
    }
    if (e.type === 'zombie') {
      const candidates: (Enemy | Player | Ally | RemotePlayer)[] = [
        ...this.run.enemies.filter(o => o !== e && !o.dead && o.type !== 'zombie' && o.type !== 'pylon'),
        ...this.run.allies.filter(a => !a.dead),
        ...this.run.remotePlayers.filter(r => !r.down && r.hp > 0),
      ];
      const target = candidates
        .reduce<Enemy | Player | Ally | RemotePlayer>((nearest, o) => core.dist2(e.x, e.y, o.x, o.y) < core.dist2(e.x, e.y, nearest.x, nearest.y) ? o : nearest, this.run.player);
      e.step += dt * 4;
      if (core.dist(e.x, e.y, target.x, target.y) > e.r + target.r + 6 ||
        siteMap.trace(e.x, e.y, target.x, target.y) < 1) {
        const waypoint = siteMap.waypoint(e, target.x, target.y);
        if (waypoint) {
          e.angle = Math.atan2(waypoint.y - e.y, waypoint.x - e.x);
          this.steer(e, e.angle, dt, 1, false, waypoint);
        }
      } else if (e.cd <= 0) {
        e.angle = Math.atan2(target.y - e.y, target.x - e.x);
        e.cd = 0.8;
        if (target === this.run.player) this.run.damage(20, e.x, e.y);
        else if (isRemoteTarget(target)) this.run.damageRemote(target, 20, e.x, e.y);
        else if ('maxArmor' in target) this.run.alliesSystem.strikeAlly(target, 22, e.x, e.y);
        else if ('type' in target) this.run.combat.strike(target, 33, e.x, e.y, true);
      }
      return;
    }
    if (!ai) return;
    if (ai.mode === 'evade') {
      if (e.lock > 0) { e.lock = 0; e.cd = 0.65; }
      e.planting = 0;
      this.moveEnemyTo(e, ai.goal, dt, angle, visible);
      return;
    }
    if (e.type === 'sapper' && this.sapper(e, dt, visible)) return;
    if (e.type === 'archon' && !e.warded && e.wards < 2 && this.run.time >= (e.wardRetryAt || 0) &&
      e.hp / e.max < (e.wards ? 0.33 : 0.68)) this.castWard(e);
    const ready = visible && this.run.time >= ai.readyAt;
    if (e.type === 'exo' && this.exoSpecial(e, dt, distance, Math.atan2(p.y - e.y, p.x - e.x), ready, p)) return;

    if (e.lock > 0) {
      const tracking = e.lock > 0.23;
      if (tracking && !visible) {
        e.lock = 0;
        e.cd = 0.65;
        return;
      }
      if (tracking) e.lockAngle = this.run.tactics.enemyAim(e, p, 1860, distance);
      e.angle = core.turnTo(e.angle, e.lockAngle, dt * 7);
      e.lock -= dt;
      if (e.lock <= 0) {
        this.volley(e, e.lockAngle, 1, 0, 1860, 46, 'sniper', { len: 45, color: '#ff5973' });
        e.cd = 2.25;
        ai.nextThink = this.run.time;
      }
      return;
    }
    const goal = e.boss && visible ? (distance > range ? p : null) : ai.goal;
    this.moveEnemyTo(e, goal, dt, angle, visible);
    if (!visible && e.type === 'trooper' && e.cd <= 0 && ai.contact) {
      const age = this.run.time - ai.contact.at;
      if (age < 0.95) {
        const px = ai.contact.x + (ai.contact.vx || 0) * Math.min(age, 0.4);
        const py = ai.contact.y + (ai.contact.vy || 0) * Math.min(age, 0.4);
        const guess = core.dist(e.x, e.y, px, py);
        const aim = Math.atan2(py - e.y, px - e.x);
        if (guess < range && siteMap.trace(e.x, e.y, px, py) === 1 && Math.abs(core.angDiff(e.angle, aim)) < 0.95) {
          this.volley(e, aim, 1, 0.09, 670, 8, 'enemy');
          e.cd = 0.72 * this.run.diff.fireRecovery;
          return;
        }
      }
    }
    if (!ready || distance > range * 1.45 || e.cd > 0 || Math.abs(core.angDiff(e.angle, angle)) > 0.38 ||
      !this.run.tactics.enemySight(e, p, distance)) return;
    const direct = Math.atan2(p.y - e.y, p.x - e.x);

    switch (e.type) {
      case 'breacher':
        this.volley(e, this.run.tactics.enemyAim(e, p, 600, distance), 6, 0.56, 600, 8, 'eshotgun', { life: 0.85 });
        e.cd = 1.38 * this.run.diff.fireRecovery;
        break;
      case 'marksman':
        e.lock = 0.86;
        e.lockAngle = this.run.tactics.enemyAim(e, p, 1860, distance);
        audio.play('beep', e);
        break;
      case 'gunner':
        e.burst = (e.burst || 0) + 1;
        this.volley(e, this.run.tactics.enemyAim(e, p, 780, distance), 1, 0.16, 780, 9, 'minigun', { color: '#ffae66', len: 22 });
        if (e.burst < 7) e.cd = 0.135;
        else { e.burst = 0; e.cd = core.rand(1.45, 1.95) * this.run.diff.fireRecovery; }
        break;
      case 'grenadier':
        this.volley(e, this.run.tactics.enemyAim(e, p, 390, distance), 1, 0.08, 390, 32, 'missile', {
          life: 1.9, blast: 68, color: '#ff9658', len: 18,
        });
        e.cd = core.rand(2.3, 2.9) * this.run.diff.fireRecovery;
        break;
      case 'adept':
        if (distance < 155 && this.blink(e, p, 160)) { e.cd = 0.7; break; }
        this.volley(e, direct, 1, 0.12, 223, 25, 'orb', { life: 4.3, homing: 1.35, color: '#8ae6ff' });
        e.cd = 1.7;
        break;
      case 'archon':
        if (distance < 155 && this.blink(e, p, 170)) { e.cd = 0.7; break; }
        e.casts = (e.casts || 0) + 1;
        if (e.casts % 4 === 0) {
          // radial nova with a rotating gap pattern
          const n = e.hp / e.max < 0.5 ? 22 : 16, off = core.rand(core.TAU);
          for (let i = 0; i < n; i++) {
            const a = off + (i / n) * core.TAU;
            this.run.combat.bullet(e.x + Math.cos(a) * 20, e.y + Math.sin(a) * 20, a, 210, 18 * (e.elite ? 1.2 : 1), 'hostile', { life: 4, homing: 0.0001, color: '#8ae6ff' });
          }
          effects.light(e.x, e.y, 260, '#8ae6ff', 0.4, 1.2);
          this.run.fx(e.x, e.y, { type: 'ring', radius: 90, color: '#8ae6ff', duration: 0.5, bright: true });
          audio.play('wardon', e);
          e.cd = 1.4;
        } else {
          this.volley(e, direct, e.warded ? 3 : 5, e.warded ? 0.7 : 1.1, 275, 24, 'orb',
            { life: 3.6, homing: 0.82, color: '#8ae6ff' });
          e.cd = e.warded ? 1.44 : 1.03;
        }
        break;
      case 'apc':
        e.burst = (e.burst || 0) + 1;
        if (e.burst >= 5) {
          e.casts = (e.casts || 0) + 1;
          if (e.casts % 2 === 0) {
            this.volley(e, this.run.tactics.enemyAim(e, p, 440, distance), 1, 0.06, 440, 34, 'missile', {
              life: 1.9, blast: 72, color: '#ff9052', len: 20,
            });
            e.cd = 1.95 * this.run.diff.fireRecovery;
          } else {
            e.cd = 1.65 * this.run.diff.fireRecovery;
          }
          e.burst = 0;
        } else {
          this.volley(e, this.run.tactics.enemyAim(e, p, 820, distance), 1, 0.09, 820, 14, 'minigun', { color: '#ffb36b', len: 24 });
          e.cd = 0.18;
        }
        break;
      case 'exo':
        e.burst = (e.burst || 0) + 1;
        if (e.burst >= 9) {
          this.volley(e, direct, 3, 0.52, 435, 38, 'missile', { life: 2.5, homing: 0.8, blast: 64, color: '#ffc17d' });
          e.burst = 0;
          e.cd = 1.12;
        } else {
          this.volley(e, this.run.tactics.enemyAim(e, p, 890, distance), 1, 0.17, 890, 10, 'minigun');
          e.spin = (e.spin || 0) + 1.3;
          e.cd = 0.115;
        }
        break;
      default:
        e.burst = (e.burst || 0) + 1;
        this.volley(e, this.run.tactics.enemyAim(e, p, 670, distance), 1, 0.1, 670, e.type === 'shield' ? 13 : 11, 'enemy');
        if (e.burst < 3 && e.type === 'trooper') e.cd = 0.14;
        else { e.burst = 0; e.cd = core.rand(0.84, 1.28) * this.run.diff.fireRecovery; }
    }
  }

  moveEnemyTo(e: Enemy, goal: Point | null | undefined, dt: number, aim: number, visible: boolean): void {
    const waypoint = goal && core.dist2(e.x, e.y, goal.x, goal.y) > 12 ** 2 ? siteMap.waypoint(e, goal.x, goal.y) : null;
    const heading = waypoint ? Math.atan2(waypoint.y - e.y, waypoint.x - e.x) : e.angle;
    const turnRate = data.ENEMY[e.type]?.frontGuard?.turnRate ?? (e.type === 'exo' ? 1.75 : 7);
    e.angle = core.turnTo(e.angle, visible ? aim : heading, dt * turnRate);
    if (!waypoint) return;
    const pace = e.ai?.mode === 'cover' || e.ai?.mode === 'evade' || !visible ? 1 : e.type === 'shield' ? 0.93 : 0.78;
    this.steer(e, heading, dt, pace, false, waypoint);
  }

  sapper(e: Enemy, dt: number, visible: boolean): boolean {
    if (e.target && (e.target.hp <= 0 || e.target.charge)) {
      e.target = null;
      e.planting = 0;
      if (e.ai) e.ai.nextThink = this.run.time;
    }
    if (!e.target) return false;
    const c = e.target;
    const waypoint = siteMap.waypoint(e, c.x, c.padY);
    const angle = waypoint ? Math.atan2(waypoint.y - e.y, waypoint.x - e.x) : e.angle;
    if (core.dist(e.x, e.y, c.x, c.padY) > 26 || siteMap.trace(e.x, e.y, c.x, c.padY) < 1) {
      e.planting = 0;
      if (!visible) e.angle = core.turnTo(e.angle, angle, dt * 8);
      if (waypoint) this.steer(e, angle, dt, 1, false, waypoint);
      return false;
    }
    e.angle = core.turnTo(e.angle, angle, dt * 8);
    if (!e.planting) audio.play('alert', { x: e.x, y: e.y });
    e.planting = (e.planting || 0) + dt;
    if (e.planting >= 1.65) {
      c.charge = { x: c.x, y: c.padY, fuse: this.run.diff.fuse, max: this.run.diff.fuse, progress: 0, nextBeep: this.run.time + 0.5 };
      this.run.notify('alert_charge', { c: c.label }, 'danger');
      this.run.radio('c_site', 'com_charge', { c: c.label });
      audio.play('plant', e);
      e.type = 'trooper';
      e.speed = data.ENEMY.trooper.speed;
      e.target = null;
      e.planting = 0;
      e.cd = 0.45;
      if (e.ai) e.ai.nextThink = this.run.time;
    }
    return true;
  }

  blink(e: Enemy, p: Point, distance: number): boolean {
    const a = Math.atan2(e.y - p.y, e.x - p.x);
    for (const offset of [0, 0.8, -0.8, 1.55, -1.55]) {
      const x = e.x + Math.cos(a + offset) * distance, y = e.y + Math.sin(a + offset) * distance;
      if (!siteMap.open(x, y, e.r + 4)) continue;
      this.run.fx(e.x, e.y, { type: 'ring', radius: 58, color: '#8ae6ff', duration: 0.48, bright: true });
      effects.light(e.x, e.y, 140, '#8ae6ff', 0.3, 1);
      e.x = x;
      e.y = y;
      this.run.fx(x, y, { type: 'ring', radius: 58, color: '#8ae6ff', duration: 0.48, bright: true });
      audio.play('blink', e);
      return true;
    }
    return false;
  }

  castWard(e: Enemy): void {
    const positions: Point[] = [];
    for (const radius of [132, 200, 92]) {
      for (let i = 0; i < 8 && positions.length < 2; i++) {
        const angle = e.angle + i * Math.PI / 4;
        const x = e.x + Math.cos(angle) * radius, y = e.y + Math.sin(angle) * radius;
        if (!siteMap.open(x, y, 25) || siteMap.trace(e.x, e.y, x, y) !== 1 ||
          positions.some(p => core.dist(p.x, p.y, x, y) < 135)) continue;
        positions.push({ x, y });
      }
    }
    if (!positions.length) { e.wardRetryAt = this.run.time + 1; return; }
    e.wards++;
    for (const position of positions) this.spawn('pylon', position);
    e.warded = true;
    e.cd = 0.7;
    audio.play('wardon', e);
  }

  updateAnomaly(a: Anomaly, dt: number): void {
    const p = this.run.player;
    a.cd -= dt;
    a.powerCd = Math.max(0, (a.powerCd ?? 0) - dt);
    if (a.dormant > 0) {
      a.dormant -= dt;
      if (a.dormant <= 0) {
        a.health = a.maxHealth;
        a.recontain = 0;
        a.powerCd = 1.6;
        if (a.kind === 'scp106') {
          // resurface near the operative from a corrosion pool
          const spot = siteMap.randomFloorNear(p.x, p.y, 160, 260) || { x: a.x, y: a.y };
          a.x = spot.x; a.y = spot.y;
          effects.corrosion(a.x, a.y, 46);
          audio.play('growl', a);
        } else {
          this.run.fx(a.x, a.y, { type: 'ring', radius: 72, color: '#c38bff', duration: 0.6, bright: true });
          audio.play(a.kind === 'scp173' ? 'scrape' : 'growl', a);
        }
      }
      return;
    }
    if (this.run.phase !== 'combat') return;
    const alive = p.hp > 0;
    const preyList: (Enemy | Player | Ally)[] = [
      ...this.run.enemies.filter(e => !e.dead && e.type !== 'pylon' && e.type !== 'zombie' && e.type !== 'drone'),
      ...this.run.allies.filter(u => !u.dead),
    ];
    const prey = preyList
      .reduce<Enemy | Player | Ally | null>((nearest, e) => !nearest || core.dist2(a.x, a.y, e.x, e.y) < core.dist2(a.x, a.y, nearest.x, nearest.y) ? e : nearest, alive ? p : null);
    if (!prey) return;

    const raiseZombie = (zx: number, zy: number) => {
      const activeZombies = this.run.enemies.filter(e => !e.dead && e.type === 'zombie' && e.from === a.cell.index).length;
      if (activeZombies < 12) {
        this.spawn('zombie', { x: zx, y: zy }, { from: a.cell.index, grace: 0.65, elite: this.run.collective || core.chance(0.45) });
      }
    };

    if (a.kind === 'scp049' && a.powerCd <= 0 && core.dist2(a.x, a.y, prey.x, prey.y) <= 220 ** 2) {
      a.powerCd = 5.2;
      this.run.fx(a.x, a.y, { type: 'ring', radius: 220, color: '#6effb3', duration: 0.65, bright: true });
      effects.light(a.x, a.y, 210, '#6effb3', 0.45, 0.9);
      audio.play('zombie', a);
      for (const e of this.run.enemies) {
        if (e.dead || e.type === 'zombie' || e.type === 'pylon' || core.dist2(a.x, a.y, e.x, e.y) > 220 ** 2) continue;
        this.run.combat.strike(e, e.boss ? 110 : 65, a.x, a.y, true);
        if (e.dead && !e.boss) raiseZombie(e.x, e.y);
      }
      for (const u of this.run.allies) {
        if (u.dead || core.dist2(a.x, a.y, u.x, u.y) > 195 ** 2) continue;
        this.run.alliesSystem.strikeAlly(u, 24, a.x, a.y, true);
        if (u.dead) raiseZombie(u.x, u.y);
      }
      if (alive && core.dist2(a.x, a.y, p.x, p.y) <= 195 ** 2) {
        this.run.damage(24, a.x, a.y);
      }
    }

    let watched = alive && core.dist(a.x, a.y, p.x, p.y) < 620 &&
      Math.abs(core.angDiff(p.angle, Math.atan2(a.y - p.y, a.x - p.x))) < 0.55 && siteMap.trace(p.x, p.y, a.x, a.y) === 1;
    if (!watched && a.kind === 'scp173') {
      watched = this.run.remotePlayers.some(r =>
        !r.down && r.hp > 0 &&
        core.dist(a.x, a.y, r.x, r.y) < 620 &&
        Math.abs(core.angDiff(r.angle, Math.atan2(a.y - r.y, a.x - r.x))) < 0.55 &&
        siteMap.trace(r.x, r.y, a.x, a.y) === 1,
      ) || this.run.allies.some(u =>
        !u.dead &&
        core.dist(a.x, a.y, u.x, u.y) < 360 &&
        Math.abs(core.angDiff(u.angle, Math.atan2(a.y - u.y, a.x - u.x))) < 0.38 &&
        siteMap.trace(u.x, u.y, a.x, a.y) === 1,
      );
    }
    a.watched = watched;
    if (a.kind === 'scp173' && watched) { a.hop = 0; return; }
    const distToPrey = core.dist(a.x, a.y, prey.x, prey.y);
    const extraReach = a.kind === 'scp173' ? 8 : a.kind === 'scp049' ? 12 : 10;
    const reach = distToPrey <= a.r + prey.r + extraReach && siteMap.trace(a.x, a.y, prey.x, prey.y) === 1;
    if (!reach) {
      if (a.kind === 'scp173' && (a.hop -= dt) > 0) return;
      if (a.kind === 'scp106' && distToPrey > 260 && a.powerCd <= 0) {
        a.powerCd = 5.5;
        effects.corrosion(a.x, a.y, 44);
        this.run.fx(a.x, a.y, { type: 'ring', radius: 68, color: '#6b4d38', duration: 0.45 });
        const exit = siteMap.randomFloorNear(prey.x, prey.y, 55, 115) || { x: prey.x, y: prey.y };
        a.x = exit.x; a.y = exit.y;
        effects.corrosion(a.x, a.y, 52);
        this.run.fx(a.x, a.y, { type: 'ring', radius: 95, color: '#c38bff', duration: 0.55, bright: true });
        audio.play('growl', a);
        for (const e of this.run.enemies) {
          if (!e.dead && e.type !== 'pylon' && e.type !== 'zombie' && core.dist2(a.x, a.y, e.x, e.y) <= 95 ** 2) {
            this.run.combat.strike(e, 68, a.x, a.y, true);
          }
        }
        for (const u of this.run.allies) {
          if (!u.dead && core.dist2(a.x, a.y, u.x, u.y) <= 95 ** 2) {
            this.run.alliesSystem.strikeAlly(u, 28, a.x, a.y, true);
          }
        }
        if (alive && core.dist2(a.x, a.y, p.x, p.y) <= 95 ** 2) this.run.damage(22, a.x, a.y);
        return;
      }
      const phase = a.kind === 'scp106';
      const waypoint = phase ? prey : siteMap.waypoint(a, prey.x, prey.y);
      if (!waypoint) return;
      a.angle = Math.atan2(waypoint.y - a.y, waypoint.x - a.x);
      const remaining = core.dist(a.x, a.y, waypoint.x, waypoint.y);
      if (a.kind === 'scp173') {
        a.hop = 0.075;
        const step = Math.min(remaining, 74);
        siteMap.move(a, Math.cos(a.angle) * step, Math.sin(a.angle) * step);
        effects.dust(a.x, a.y, 1, '#8f8676');
        audio.play('scrape', { x: a.x, y: a.y, vol: 0.7 });
        return;
      }
      const speed = a.kind === 'scp049' ? (distToPrey < 240 ? 172 : 142) : 122;
      const step = Math.min(remaining, speed * dt);
      siteMap.move(a, Math.cos(a.angle) * step, Math.sin(a.angle) * step, phase);
      a.step += dt * 5;
      if (a.kind === 'scp106' && Math.random() < dt * 3) effects.corrosion(a.x + core.rand(-8, 8), a.y + core.rand(-8, 8), core.rand(10, 20));
      return;
    }
    if (a.cd > 0) return;
    a.angle = Math.atan2(prey.y - a.y, prey.x - a.x);
    if (a.kind === 'scp106') {
      a.cd = 0.56;
      if (prey === p) this.run.damage(46, a.x, a.y);
      else if (isRemoteTarget(prey)) this.run.damageRemote(prey, 46, a.x, a.y);
      else if ('maxArmor' in prey) this.run.alliesSystem.strikeAlly(prey, 65, a.x, a.y, true);
      else if ('type' in prey) this.run.combat.strike(prey, this.run.collective ? 210 : 165, a.x, a.y, true);
      effects.corrosion(prey.x, prey.y, 32);
      audio.play('growl', a);
    } else {
      a.cd = a.kind === 'scp173' ? 0.58 : 0.48;
      if (prey === p) {
        this.run.damage(a.kind === 'scp173' ? 76 : 52, a.x, a.y);
        const k = Math.atan2(p.y - a.y, p.x - a.x);
        siteMap.move(p, Math.cos(k) * 30, Math.sin(k) * 30);
      } else if (isRemoteTarget(prey)) {
        this.run.damageRemote(prey, a.kind === 'scp173' ? 76 : 52, a.x, a.y);
      } else if ('maxArmor' in prey) {
        this.run.alliesSystem.strikeAlly(prey, a.kind === 'scp173' ? 155 : 125, a.x, a.y, true);
        if (a.kind === 'scp049' && prey.dead) raiseZombie(prey.x, prey.y);
      } else if ('type' in prey) {
        const hitAngle = Math.atan2(prey.y - a.y, prey.x - a.x);
        if (prey.boss) {
          this.run.combat.strike(prey, a.kind === 'scp173' ? 280 : 240, a.x, a.y, true);
        } else {
          this.run.combat.kill(prey, hitAngle);
          if (a.kind === 'scp049') raiseZombie(prey.x, prey.y);
        }
      }
      if (a.kind === 'scp173') this.run.fx(a.x, a.y, { type: 'ring', radius: 90, color: '#d4c9b2', duration: 0.28 });
      audio.play(a.kind === 'scp173' ? 'snap' : 'zombie', a);
    }
  }

  /* Atlas specials: ground-pound when crowded, saturation salvo on marked ground */
  exoSpecial(e: Enemy, dt: number, distance: number, angle: number, sight: boolean, target: Player | Ally | Anomaly | RemotePlayer = this.run.player): boolean {
    const p = target;
    if (e.stomp > 0) {
      e.stomp -= dt;
      if (e.stomp <= 0) {
        this.run.fx(e.x, e.y, { type: 'ring', radius: 170, color: '#ffb070', duration: 0.5, bright: true });
        effects.dust(e.x, e.y, 16, '#6d7278');
        audio.play('servo', e);
        this.run.shake = Math.max(this.run.shake, 0.7);
        if (distance < 165 && siteMap.trace(e.x, e.y, p.x, p.y) === 1) {
          if ('kind' in p) this.run.combat.strike(p, 95, e.x, e.y, true, 160, { byEnemy: true });
          else {
            strikeFriendly(this.run, p, p === this.run.player ? 32 : 40, e.x, e.y, true);
            if (!isRemoteTarget(p)) siteMap.move(p, Math.cos(angle) * 60, Math.sin(angle) * 60);
          }
        }
        e.special = 2.2;
      }
      return true;
    }
    e.special = (e.special ?? 4) - dt;
    if (e.special > 0 || !sight) return false;
    if (distance < 150) {
      e.stomp = 0.65;
      this.run.marks.push({ x: e.x, y: e.y, r: 165, life: 0.65, max: 0.65 });
      audio.play('spin', e);
      return true;
    }
    const n = e.hp / e.max < 0.5 ? 7 : 5;
    const vx = 'vx' in p ? p.vx || 0 : 0;
    const vy = 'vy' in p ? p.vy || 0 : 0;
    const predicted = {
      x: p.x + core.clamp(vx * 0.46, -112, 112),
      y: p.y + core.clamp(vy * 0.46, -112, 112),
    };
    const tr = isRemoteTarget(p) ? 14 : p.r;
    const center = siteMap.open(predicted.x, predicted.y, tr) &&
      siteMap.trace(p.x, p.y, predicted.x, predicted.y, tr) === 1 ? predicted : p;
    for (let i = 0; i < n; i++) {
      const spot = i === 0 ? center : siteMap.randomFloorNear(center.x, center.y, 58, 152, true) || p;
      const delay = 1.0 + i * 0.12;
      const sx = e.x + Math.cos(e.angle - Math.PI / 2) * 30, sy = e.y + Math.sin(e.angle - Math.PI / 2) * 30;
      const d = core.dist(sx, sy, spot.x, spot.y);
      const a = Math.atan2(spot.y - sy, spot.x - sx);
      this.run.marks.push({ x: spot.x, y: spot.y, r: 62, life: delay, max: delay });
      this.run.combat.bullet(sx, sy, a, d / delay, 30, 'hostile', { life: delay, blast: 62, color: '#ffb070', len: 20, homing: 0.0001, lob: true });
    }
    audio.play('missile', e);
    e.podReady = false;
    e.special = e.hp / e.max < 0.5 ? 5 : 7;
    if (!e.drones && e.hp / e.max < 0.5) {
      e.drones = true;
      for (let i = 0; i < 4; i++) this.spawn('drone', { x: e.x + core.rand(-30, 30), y: e.y + core.rand(-30, 30) });
    }
    return false;
  }
}
