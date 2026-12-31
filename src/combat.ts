import { art } from './art';
import { audio } from './audio';
import * as core from './core';
import * as data from './data';
import type { Weapon } from './data';
import { fx as effects } from './fx';
import { haptics } from './haptics';
import type { Operation } from './game';
import type { InputSnapshot } from './input';
import { map as siteMap } from './map';
import type { Ally, Anomaly, Arm, Enemy, Player, ProjectileOptions, RemotePlayer, Shot, Team } from './simulation';
import { closestIn, fireRailBeam, FRAG_DRAG, isAllyTarget, isHostileEntity, isRemoteTarget, strikeFriendly } from './tactics-shared';

export class CombatSystem {
  constructor(private readonly run: Operation) {}

  mark(shot: Shot | undefined, kind: 'normal' | 'crit' | 'shield' | 'kill' = 'normal'): void {
    if (shot && !shot.hit) { shot.hit = true; this.run.hits++; }
    if (!shot) return;
    const rank = { shield: 0, normal: 1, crit: 2, kill: 3 };
    const active = this.run.hitMarker > this.run.time;
    if (!active || rank[kind] >= rank[this.run.hitMarkerKind]) this.run.hitMarkerKind = kind;
    this.run.hitMarker = this.run.time + (kind === 'kill' ? 0.2 : 0.16);
  }

  popup(x: number, y: number, value: number | string, color: string, big: boolean, target?: object): void {
    if (target && typeof value === 'number') {
      const existing = this.run.effects.find(
        (f): f is Extract<typeof f, { type: 'number' }> => f.type === 'number' && f.target === target && f.life > f.duration - 0.05,
      );
      if (existing) {
        existing.value = (existing.value || 0) + value;
        existing.text = Math.round(existing.value);
        if (big || existing.value >= 100) existing.big = true;
        if (big) existing.color = color;
        existing.duration = existing.big ? 0.9 : 0.6;
        existing.life = existing.duration;
        return;
      }
    }
    this.run.fx(x, y, {
      type: 'number', vy: -48, vx: core.rand(-16, 16), text: value, color, big,
      duration: big ? 0.9 : 0.6, target, value: typeof value === 'number' ? value : undefined,
    });
  }

  strike(
    e: Enemy | Anomaly, damage: number, x: number, y: number, piercing = false, knock = 0,
    opts?: { hx?: number; hy?: number; shot?: Shot; heavy?: boolean; byAlly?: boolean; byEnemy?: boolean },
  ): boolean {
    const angle = Math.atan2(e.y - y, e.x - x);
    const hx = opts?.hx ?? (e.x + Math.cos(angle + Math.PI) * e.r * 0.85);
    const hy = opts?.hy ?? (e.y + Math.sin(angle + Math.PI) * e.r * 0.85);
    if ('kind' in e) {
      if (e.dormant > 0) return false;
      const armorMul = e.kind === 'scp173' && !piercing ? 0.42 : 1;
      const dealt = damage * armorMul;
      if (!this.run.isCoopPeer) e.health -= dealt;
      const impactCol = e.kind === 'scp173' ? '#d4c9b2' : e.kind === 'scp049' ? '#708468' : '#88677b';
      effects.impact(hx, hy, impactCol, 0.9);
      if (e.kind === 'scp173') effects.dust(hx, hy, 2, '#9a917f');
      else effects.blood(hx, hy, angle, 5, e.kind === 'scp049' ? '#2c3d22' : '#1a110c', 180);
      if (core.settings.dmgNums && !opts?.byEnemy && !this.run.isCoopPeer) {
        this.popup(e.x + core.rand(-6, 6), e.y - e.r - 8, Math.round(dealt), '#d8b6ff', dealt >= 100, e);
      }
      if (opts?.shot) {
        this.mark(opts.shot, 'normal');
        if (!opts.shot.ownerId) audio.play('hitmarker', { ui: true, p: 0 });
      }
      if (!this.run.isCoopPeer && e.health <= 0) {
        const hunterBonus = opts?.byEnemy ? 20 : 16;
        e.dormant = e.kind === 'scp173' ? hunterBonus + 2 : e.kind === 'scp049' ? hunterBonus : 15;
        e.health = e.maxHealth;
        e.recontain = 0;
        if (e.kind === 'scp106') effects.corrosion(e.x, e.y, 40);
        else effects.debris(e.x, e.y, 12, impactCol, 240);
        this.run.fx(e.x, e.y, { type: 'ring', radius: 112, color: '#c38bff', duration: 0.85, bright: true });
        this.run.notify(opts?.byEnemy ? 'alert_anomaly_goc_suppressed' : 'alert_anomaly_suppressed', { s: e.cell.scp });
        audio.play(e.kind === 'scp173' ? 'clang' : 'growl', e);
      }
      return true;
    }
    if (e.dead) return false;
    const relative = Math.abs(core.angDiff(e.angle, Math.atan2(y - e.y, x - e.x)));
    const guard = data.ENEMY[e.type]?.frontGuard;
    const guarded = guard && !piercing && relative < guard.halfAngle;
    if (e.warded || guarded) {
      effects.impact(hx, hy, '#8ae6ff', 1.1);
      effects.sparks(hx, hy, '#8ae6ff', 7, 260, angle + Math.PI, 0.9);
      this.run.fx(hx, hy, { type: 'ring', radius: 18, color: '#8ae6ff', duration: 0.16 });
      audio.play('shield', e);
      if (opts?.shot) {
        this.mark(opts.shot, 'shield');
        audio.play('hitmarker', { ui: true, p: 2 });
      }
      if (e.warded) return false;
    }
    let weak = false;
    if (e.type === 'exo' && relative > 2.28) { damage *= 2; weak = true; }
    // A shield and an adept's ward cannot multiply their damage reductions.
    if (guarded) { damage *= guard.damageTaken; knock *= guard.damageTaken; }
    else if (e.ward > 0 && !piercing) damage *= 0.55;
    if (this.run.isCoopPeer) {
      effects.impact(hx, hy, '#ffe6c7', 0.85);
      if (opts?.shot) {
        this.mark(opts.shot, 'normal');
        audio.play('hitmarker', { ui: true, p: 0 });
      }
      return true;
    }
    e.hp -= damage;
    e.hit = 0.11;
    const flinch = Math.min(4.5, 1.5 + knock * 0.012);
    e.flinchX = core.clamp((e.flinchX || 0) + Math.cos(angle) * flinch, -5, 5);
    e.flinchY = core.clamp((e.flinchY || 0) + Math.sin(angle) * flinch, -5, 5);
    if (e.ai) e.ai.pressureUntil = this.run.time + 0.85;
    if (knock && !e.boss && e.type !== 'apc') siteMap.move(e, Math.cos(angle) * knock * 0.045, Math.sin(angle) * knock * 0.045, e.type === 'drone');
    if (core.settings.dmgNums) this.popup(e.x + core.rand(-6, 6), e.y - e.r - 8, Math.round(damage), weak ? '#ffb070' : '#f2efe4', weak || damage >= 100, e);
    if (!guarded) {
      const metal = e.type === 'drone' || e.type === 'apc' || e.type === 'exo' || e.type === 'pylon';
      effects.impact(hx, hy, weak ? '#ffb547' : metal ? '#ffd27a' : '#ffe6c7', weak ? 1.45 : 1.05);
      if (weak) {
        this.run.fx(hx, hy, { type: 'ring', radius: 24, color: '#ffb547', duration: 0.16, bright: true });
        if (!opts?.shot?.ownerId && this.run.hitstopCd <= 0) {
          this.run.hitstop = Math.max(this.run.hitstop, 0.014);
          this.run.hitstopCd = 0.16;
          haptics.pulse(0.28, 0.16, 40);
        }
      }
      if (metal || weak) effects.sparks(hx, hy, weak ? '#ffb547' : e.type === 'pylon' ? '#8ae6ff' : '#ffd27a', weak ? 11 : 7, 290, angle + Math.PI, 0.9);
      if (!metal) effects.blood(hx, hy, angle, weak ? 9 : 6, e.type === 'zombie' ? '#3d4a1c' : e.type === 'adept' || e.type === 'archon' ? '#3a6fd8' : '#8e1f1c', 225);
      audio.play('hit', e);
      if (opts?.shot && e.hp > 0) {
        this.mark(opts.shot, weak ? 'crit' : 'normal');
        if (!opts.shot.ownerId) audio.play('hitmarker', { ui: true, p: weak ? 1 : 0 });
      }
    }
    if (e.hp <= 0) {
      this.kill(e, angle, opts?.heavy, opts?.byAlly, opts?.shot?.ownerId);
      if (opts?.shot) this.mark(opts.shot, 'kill');
    }
    return true;
  }

  kill(e: Enemy, angle = e.angle + Math.PI, heavy = false, byAlly = false, ownerId?: string): void {
    if (e.dead) return;
    e.dead = true;
    const def = data.ENEMY[e.type];
    if (def && e.type !== 'pylon') {
      if (!byAlly) {
        this.run.combo++;
        this.run.comboT = 4.0;
        this.run.best = Math.max(this.run.best, this.run.combo);
        const reward = Math.round(def.reward * this.run.diff.reward * (e.elite ? 1.4 : 1));
        const pts = Math.round(def.score * this.run.diff.score * (e.elite ? 1.4 : 1) * this.run.mult);
        this.run.addKillGain(pts, reward, ownerId);
        this.run.fx(e.x, e.y - e.r - 20, { type: 'text', vy: -26, vx: 0, text: '+' + pts, color: this.run.mult > 1 ? '#ffb547' : '#c9d1d8', duration: 0.9 });
        if (!ownerId) {
          this.run.killMarker = this.run.time + 0.22;
          this.run.hitMarker = this.run.time + 0.22;
          this.run.hitMarkerKind = 'kill';
          audio.play('hitmarker', { ui: true, p: 3 });
          if (this.run.combo > 0 && this.run.combo % 5 === 0) {
            this.run.fx(this.run.player.x, this.run.player.y, { type: 'ring', radius: 64, color: '#ffb547', duration: 0.3, bright: true });
            haptics.pulse(0.32, 0.28, 65);
          }
        }
      }
      if (!e.boss && core.chance(byAlly ? 0.14 : 0.26)) this.run.drops.push({ x: e.x, y: e.y, kind: core.pick(['ammo', 'ammo', 'plate', 'med']), life: 20 });
    }
    if (e.type === 'drone' || e.type === 'pylon') {
      effects.explosion(e.x, e.y, e.type === 'pylon' ? 40 : 30);
      effects.sparks(e.x, e.y, '#ffd27a', 10, 310, angle, 1.4);
      audio.play('smallboom', e);
    } else if (e.type === 'apc') {
      effects.explosion(e.x, e.y, 74);
      effects.sparks(e.x, e.y, '#ffb36b', 22, 360, angle, 1.5);
      effects.stamp(e.x, e.y, e.r * 2.2, c => {
        c.fillStyle = 'rgba(20, 22, 24, 0.72)';
        c.beginPath(); c.arc(e.x, e.y, e.r * 1.15, 0, core.TAU); c.fill();
      });
      this.run.fx(e.x, e.y, { type: 'ring', radius: e.r * 3.1, color: '#ff8a4a', duration: 0.45, bright: true });
      this.run.shake = Math.max(this.run.shake, 0.55);
      audio.play('explosion', e);
      this.run.drops.push({ x: e.x - 10, y: e.y, kind: 'plate', life: 22 });
      this.run.drops.push({ x: e.x + 10, y: e.y, kind: 'ammo', life: 22 });
    } else if (e.type !== 'exo' && e.type !== 'archon') {
      const blood = e.type === 'zombie' ? 'rgba(40,52,22,0.55)' : e.type === 'adept' ? 'rgba(40,80,170,0.45)' : 'rgba(92,16,16,0.55)';
      effects.pool(e.x, e.y, e.r * 1.4, blood);
      const fall = angle + core.rand(-0.6, 0.6);
      effects.stamp(e.x, e.y, e.r * 2.5, c => art.corpse(c, e, fall));
      effects.blood(e.x, e.y, angle, 14, e.type === 'zombie' ? '#3d4a1c' : '#8e1f1c', 275);
      effects.sparks(e.x, e.y, '#ffb070', 6, 270, angle, 0.9);
      effects.impact(e.x, e.y, '#ffb070', 1.35);
      this.run.fx(e.x, e.y, { type: 'ring', radius: e.r * 2.4, color: '#ff8a6a', duration: 0.24, bright: true });
    }
    if (e.elite) {
      this.run.hitstop = Math.max(this.run.hitstop, 0.048);
      this.run.shake = Math.max(this.run.shake, 0.42);
      haptics.pulse(0.48, 0.3, 85);
    } else if (!e.boss) {
      if (!byAlly && !ownerId) this.run.shake = Math.max(this.run.shake, heavy ? 0.32 : 0.16);
      if (this.run.hitstopCd <= 0) {
        this.run.hitstop = Math.max(this.run.hitstop, heavy ? 0.032 : 0.018);
        this.run.hitstopCd = 0.14;
        if (!byAlly && !ownerId) haptics.pulse(heavy ? 0.38 : 0.22, 0.16, heavy ? 55 : 38);
      }
    }
    if (e.boss) {
      this.run.hitstop = 0.22;
      this.run.shake = 1;
      haptics.pulse(1, 0.8, 500);
      for (let i = 0; i < 6; i++) effects.explosion(e.x + core.rand(-40, 40), e.y + core.rand(-40, 40), core.rand(40, 80));
      this.run.fx(e.x, e.y, { type: 'ring', radius: 260, color: '#ff9a4a', duration: 1, bright: true });
      this.run.radio('c_site', 'com_boss_down');
      audio.play('explosion', e);
      effects.scorch(e.x, e.y, 90);
    } else audio.play('kill', { ...e, vol: 0.55 });
    if (e.type === 'pylon') {
      const archon = this.run.enemies.find(other => other.type === 'archon' && !other.dead);
      if (archon && !this.run.enemies.some(other => other.type === 'pylon' && !other.dead)) archon.warded = false;
    }
  }

  targets(): (Enemy | Anomaly)[] {
    return [...this.run.enemies.filter(e => !e.dead), ...this.run.anomalies.filter(a => !(a.dormant > 0))];
  }

  /* Stick and touch aim turns smoothly onto a visible vulnerable target near the aim line */
  assist(angle: number): number {
    const p = this.run.player;
    let turn = 0, bestScore = Infinity, pull = 0;
    for (const e of this.targets()) {
      if (!('kind' in e) && e.warded) continue;
      const d = core.dist(p.x, p.y, e.x, e.y);
      if (d < 1 || d > 700) continue;
      const diff = core.angDiff(angle, Math.atan2(e.y - p.y, e.x - p.x));
      const cone = Math.min(0.31, 0.09 + Math.atan((e.r + 10) / d));
      if (Math.abs(diff) > cone || siteMap.trace(p.x, p.y, e.x, e.y) < 1) continue;
      const closeBias = d < 140 ? 0.72 : 1;
      const score = Math.abs(diff) * (0.6 + 0.4 * (d / 700)) * closeBias;
      if (score >= bestScore) continue;
      bestScore = score;
      turn = diff;
      const coreCone = Math.atan((e.r + 6) / d);
      pull = Math.abs(diff) <= coreCone ? 1 : d < 160 ? 0.92 : 0.86;
    }
    return angle + turn * pull;
  }

  fire(w: Weapon, slot: Arm): void {
    const p = this.run.player;
    const reach = siteMap.trace(p.x, p.y, p.x + Math.cos(p.angle) * w.len, p.y + Math.sin(p.angle) * w.len);
    const x = p.x + Math.cos(p.angle) * w.len * reach * 0.98;
    const y = p.y + Math.sin(p.angle) * w.len * reach * 0.98;
    const damage = w.dmg * (1 + this.run.up.dmg * 0.12);
    const shot: Shot = { hit: false };
    slot.mag--;
    slot.cd = 1 / (w.rate * (p.cola ? 1.32 : 1));
    this.run.shots++;
    this.run.enemyNoise = { x: p.x, y: p.y, at: this.run.time };
    p.flash = 0.075;
    p.kick = 1;
    p.crossKick = Math.min(2.2, (p.crossKick || 0) + (w.id === 'b12' || w.id === 'viper' ? 1.5 : w.type === 'rail' || w.type === 'rocket' ? 1.8 : w.id === 'p9' ? 0.75 : 0.55));
    this.run.shake = Math.max(this.run.shake, w.shake * 1.45);
    this.run.kickX -= Math.cos(p.angle) * w.recoil * 1.15;
    this.run.kickY -= Math.sin(p.angle) * w.recoil * 1.15;
    if (!w.type) effects.casing(p.x + Math.cos(p.angle) * 8, p.y + Math.sin(p.angle) * 8, p.angle, w.id === 'b12' || w.id === 'viper');
    haptics.pulse(w.shake * 1.2, 0.15 + w.shake, 40 + w.shake * 200);
    const bloomUsed = w.pellets > 1 ? 0 : p.bloom;
    if (!w.type) p.bloom = Math.min(0.12, p.bloom + w.recoil * 0.006);
    this.emitWeaponShot(x, y, p.angle, w, damage, bloomUsed, shot, true);
    if (this.run.coop?.connected) {
      this.run.coop.sendEvent('shot', {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        a: Math.round(p.angle * 1000) / 1000,
        w: p.weapon,
        d: this.run.up.dmg,
        b: Math.round(bloomUsed * 1000) / 1000,
      });
    }
  }

  fireAsRemote(ownerId: string, x: number, y: number, angle: number, weaponIdx: number, dmgLv: number, bloom: number, isPeerViewOnly = false): void {
    const w = data.WEAPONS[weaponIdx] || data.WEAPONS[1];
    const damage = w.dmg * (1 + Math.max(0, dmgLv) * 0.12);
    const shot: Shot = { hit: false, ownerId };
    this.emitWeaponShot(x, y, angle, w, damage, bloom, shot, !isPeerViewOnly);
  }

  private emitWeaponShot(x: number, y: number, angle: number, w: Weapon, damage: number, bloom: number, shot: Shot, simulateHits: boolean): void {
    effects.muzzle(x, y, angle, w.type === 'tesla' ? '#9fe8ff' : w.type === 'rail' ? '#ffb36b' : w.type === 'rocket' ? '#ff9052' : '#ffd9a0', w.id === 'b12' || w.id === 'viper' || w.type === 'rail' || w.type === 'rocket' ? 1.45 : w.id === 'p9' ? 0.85 : 1);
    audio.play(w.sound, { x, y, vol: shot.ownerId ? 0.45 : 1 });
    if (w.type === 'tesla') {
      const targets = simulateHits ? this.targets() : [];
      const visited = new Set<Enemy | Anomaly>();
      let from: { x: number; y: number } = { x, y };
      let target = closestIn(from, targets, e =>
        core.dist(x, y, e.x, e.y) <= w.range &&
        Math.abs(core.angDiff(angle, Math.atan2(e.y - y, e.x - x))) <= 0.46 &&
        siteMap.trace(x, y, e.x, e.y) === 1,
      );
      for (let n = 0; n < w.chain && target; n++) {
        this.run.fx(from.x, from.y, { type: 'arc', tx: target.x, ty: target.y, color: w.color, duration: 0.16 });
        effects.impact(target.x, target.y, w.color, 1.05);
        this.strike(target, damage * 0.8 ** n, from.x, from.y, true, w.knock, { hx: target.x, hy: target.y, shot });
        visited.add(target);
        from = target;
        target = closestIn(from, targets, e =>
          !visited.has(e) && core.dist(from.x, from.y, e.x, e.y) < w.chainRange &&
          siteMap.trace(from.x, from.y, e.x, e.y) === 1,
        );
      }
      if (!visited.size) this.run.fx(x, y, { type: 'arc', tx: x + Math.cos(angle) * 34, ty: y + Math.sin(angle) * 34, color: w.color, duration: 0.13 });
    } else if (w.type === 'rail') {
      fireRailBeam(this.run, x, y, angle, 1100, damage, w.knock, w.color, 34, {
        beamDuration: 0.26, sparkColor: '#ffb36b', sparkCount: 10, sparkSpeed: 320, lightRadius: 110, shot,
      });
    } else if (w.type === 'rocket') {
      const a = angle + core.rand(-(w.spread + bloom), w.spread + bloom);
      this.bullet(x, y, a, w.speed, damage, 'player', {
        shot, knock: w.knock, color: w.color, len: w.len, kind: w.id, blast: w.blast, life: 1.8,
      });
      effects.dust(x - Math.cos(a) * 18, y - Math.sin(a) * 18, 5);
    } else {
      const spread = w.spread + bloom;
      for (let n = 0; n < w.pellets; n++) {
        const a = angle + core.rand(-spread, spread);
        this.bullet(x, y, a, w.speed, damage, 'player', { shot, knock: w.knock, color: w.color, falloff: w.falloff, len: w.len, kind: w.id });
      }
    }
  }

  bullet(x: number, y: number, angle: number, speed: number, damage: number, team: Team, opts: ProjectileOptions = {}): void {
    this.run.projectiles.push({ x, y, angle, speed, damage, team, life: 1.55, traveled: 0,
      color: team === 'hostile' ? '#ff7958' : '#fff0b5', len: 17, ...opts });
  }

  updateProjectiles(dt: number): void {
    const p = this.run.player;
    const live = [];
    let friendlyTargets: (Enemy | Anomaly | Player | Ally | RemotePlayer)[] | null = null;
    let hostileTargets: (Enemy | Anomaly)[] | null = null;
    for (const b of this.run.projectiles) {
      b.life -= dt;
      if (b.homing) b.angle = core.turnTo(b.angle, Math.atan2(p.y - b.y, p.x - b.x), b.homing * dt);
      const tx = b.x + Math.cos(b.angle) * b.speed * dt, ty = b.y + Math.sin(b.angle) * b.speed * dt;
      const wall = b.lob ? 1 : siteMap.trace(b.x, b.y, tx, ty);
      let limit = wall;
      let target: Enemy | Anomaly | Player | Ally | RemotePlayer | null = null;
      if (!b.lob) {
        let targets: (Enemy | Anomaly | Player | Ally | RemotePlayer)[];
        if (b.team === 'hostile') {
          if (!friendlyTargets) {
            friendlyTargets = [
              ...(p.hp > 0 ? [p] : []),
              ...this.run.remotePlayers.filter(r => !r.down && r.hp > 0),
              ...this.run.allies.filter(a => !a.dead && a.grace <= 0),
              ...this.run.anomalies.filter(a => !(a.dormant > 0)),
            ];
          }
          targets = friendlyTargets;
        } else {
          if (!hostileTargets) hostileTargets = this.targets();
          targets = hostileTargets;
        }
        const pad = (b.homing ? 3 : 0) + 38;
        const minX = (b.x < tx ? b.x : tx) - pad, maxX = (b.x > tx ? b.x : tx) + pad;
        const minY = (b.y < ty ? b.y : ty) - pad, maxY = (b.y > ty ? b.y : ty) + pad;
        for (const e of targets) {
          if (e.x < minX || e.x > maxX || e.y < minY || e.y > maxY) continue;
          const t = core.segCircle(b.x, b.y, tx, ty, e.x, e.y, e.r + (b.homing ? 3 : 0));
          if (t >= 0 && t < limit) { limit = t; target = e; }
        }
      }
      b.traveled += b.speed * dt * limit;
      const x = core.lerp(b.x, tx, limit), y = core.lerp(b.y, ty, limit);
      if (limit < 1 || b.life <= 0) {
        if (b.blast && !this.run.isCoopPeer) this.explode(x, y, b.blast, b.damage, b.team);
        else if (target === p || (target && (isAllyTarget(target) || isRemoteTarget(target)))) {
          if (!this.run.isCoopPeer) strikeFriendly(this.run, target, b.damage, b.x, b.y, b.kind === 'rail');
        } else if (target && isHostileEntity(target)) {
          const damage = b.damage * (b.falloff ? Math.max(0.25, 1 - b.traveled / b.falloff * 0.75) : 1);
          this.strike(target, damage, b.x, b.y, b.kind === 'rail', b.knock, {
            hx: x, hy: y, shot: b.shot, heavy: b.kind === 'b12' || b.kind === 'viper' || b.kind === 'vulcan', byAlly: b.team === 'ally', byEnemy: b.team === 'hostile',
          });
        } else if (wall < 1) {
          const back = b.angle + Math.PI;
          effects.impact(x, y, '#ffd27a', 0.65);
          effects.sparks(x, y, b.homing ? b.color : '#ffd27a', b.homing ? 8 : 5, 220, back, 1.1);
          effects.dust(x - Math.cos(b.angle) * 3, y - Math.sin(b.angle) * 3, 2);
          effects.hole(x - Math.cos(b.angle) * 4, y - Math.sin(b.angle) * 4);
          if (b.homing) effects.light(x, y, 90, b.color, 0.2, 0.8);
          audio.play('ricochet', { x, y, vol: 0.4 });
        }
      } else {
        b.x = x;
        b.y = y;
        live.push(b);
      }
    }
    this.run.projectiles = live;
  }

  explode(x: number, y: number, radius: number, damage: number, team: Team): void {
    const p = this.run.player;
    if (team !== 'hostile') {
      let hitAny = false;
      let killedAny = false;
      for (const e of this.targets()) {
        const d = core.dist(x, y, e.x, e.y);
        if (d >= radius + e.r || siteMap.trace(x, y, e.x, e.y) < 1) continue;
        if (this.strike(e, damage * (1 - 0.55 * Math.min(1, d / radius)), x, y, true, 235, { heavy: true })) {
          hitAny = true;
          if ('dead' in e && e.dead) killedAny = true;
        }
      }
      if (hitAny && team === 'player') {
        this.run.hitMarkerKind = killedAny ? 'kill' : 'normal';
        this.run.hitMarker = this.run.time + (killedAny ? 0.2 : 0.16);
        audio.play('hitmarker', { ui: true, p: killedAny ? 3 : 0 });
      }
    }
    const d = core.dist(x, y, p.x, p.y);
    if (d < radius && siteMap.trace(x, y, p.x, p.y) === 1) {
      this.run.damage(damage * (1 - 0.55 * d / radius) * (team === 'hostile' ? 1 : 0.24), x, y);
    }
    if (team === 'hostile') {
      for (const r of this.run.remotePlayers) {
        if (r.down || r.hp <= 0) continue;
        const rd = core.dist(x, y, r.x, r.y);
        if (rd < radius + r.r && siteMap.trace(x, y, r.x, r.y) === 1) {
          this.run.damageRemote(r, damage * (1 - 0.55 * Math.min(1, rd / radius)), x, y);
        }
      }
      for (const ally of this.run.allies) {
        if (ally.dead) continue;
        const ad = core.dist(x, y, ally.x, ally.y);
        if (ad < radius + ally.r && siteMap.trace(x, y, ally.x, ally.y) === 1) {
          this.run.alliesSystem.strikeAlly(ally, damage * (1 - 0.55 * Math.min(1, ad / radius)), x, y, true);
        }
      }
      for (const a of this.run.anomalies) {
        if (a.dormant > 0) continue;
        const ad = core.dist(x, y, a.x, a.y);
        if (ad < radius + a.r && siteMap.trace(x, y, a.x, a.y) === 1) {
          this.strike(a, damage * (1 - 0.55 * Math.min(1, ad / radius)), x, y, true, 160, { byEnemy: true });
        }
      }
    }
    this.run.shake = Math.max(this.run.shake, Math.min(1, 0.9 / (1 + d / 380)));
    const felt = 1 / (1 + d / 260);
    if (felt > 0.25) haptics.pulse(felt, felt * 0.6, 260);
    this.run.fx(x, y, { type: 'ring', radius: radius * 1.1, color: '#ffb070', bright: true, duration: 0.45 });
    effects.explosion(x, y, radius * 0.55);
    audio.play(radius > 80 ? 'explosion' : 'smallboom', { x, y });
    if (!this.run.isCoopPeer && this.run.coop?.connected && this.run.remotePlayers.length) {
      this.run.coop.sendEvent('boom', { x: Math.round(x), y: Math.round(y), r: Math.round(radius) });
    }
  }

  useItems(input: InputSnapshot): void {
    const p = this.run.player, bag = this.run.inventory;
    if (input.heal && bag.scp500 && p.hp < this.run.healthLimit) {
      p.hp = this.run.healthLimit;
      p.warned = false;
      bag.scp500--;
      this.run.fx(p.x, p.y, { type: 'ring', radius: 75, color: '#7ee0a0', duration: 0.48, bright: true });
      effects.light(p.x, p.y, 200, '#7ee0a0', 0.6, 1);
      for (let i = 0; i < 14; i++) effects.add({ t: 'ember', x: p.x + core.rand(-14, 14), y: p.y + core.rand(-14, 14), vx: core.rand(-30, 30), vy: core.rand(-50, -10), life: core.rand(0.5, 1), size: 1.6, drag: 1, color: '#7ee0a0' });
      audio.play('pill');
      this.run.coop?.sendEvent('heal', { x: Math.round(p.x), y: Math.round(p.y) });
    }
    if (input.cola && bag.scp207 && !p.cola && p.hp > 8) {
      p.cola = 10;
      p.hp -= 8;
      bag.scp207--;
      this.run.fx(p.x, p.y, { type: 'ring', radius: 60, color: '#ff4a57', duration: 0.4, bright: true });
      audio.play('can');
      this.run.coop?.sendEvent('cola', { x: Math.round(p.x), y: Math.round(p.y) });
    }
    for (const [pressed, type, duration, throwSpeed] of [[input.grenade, 'frag', 0.88, 520], [input.ball, 'scp018', 7.5, 430]] as const) {
      if (!pressed || !bag[type]) continue;
      bag[type]--;
      const throwAngle = type === 'frag' && input.grenadeAngle !== undefined ? input.grenadeAngle : p.aim;
      if (type === 'frag' && input.grenadeAngle !== undefined) p.angle = p.aim = throwAngle;
      let speed: number = throwSpeed;
      if (type === 'frag') {
        if (input.grenadeRange !== undefined) {
          speed *= core.clamp(input.grenadeRange, 0.3, 1);
        } else if (!input.padAim) {
          // A mouse throw bursts at the cursor, up to the full throwing range. Matches the drag in updateDevices.
          const range = throwSpeed * (1 - FRAG_DRAG ** duration) / -Math.log(FRAG_DRAG);
          speed *= core.clamp(core.dist(p.x, p.y, input.aimX, input.aimY) / range, 0.15, 1);
        } else {
          speed *= 0.78;
        }
      }
      const clear = siteMap.trace(p.x, p.y, p.x + Math.cos(throwAngle) * 16, p.y + Math.sin(throwAngle) * 16);
      const sx = p.x + Math.cos(throwAngle) * Math.max(0, 11 * clear - 2);
      const sy = p.y + Math.sin(throwAngle) * Math.max(0, 11 * clear - 2);
      const vx = Math.cos(throwAngle) * speed;
      const vy = Math.sin(throwAngle) * speed;
      this.run.devices.push({
        type, x: sx, y: sy, vx, vy,
        life: duration, duration, bounce: 0, contacts: new Map(), age: 0, r: 5,
      });
      if (this.run.coop?.connected && this.run.remotePlayers.length) {
        this.run.coop.sendEvent(type === 'frag' ? 'frag' : 'ball', {
          x: Math.round(sx), y: Math.round(sy), vx: Math.round(vx), vy: Math.round(vy),
        });
      }
      audio.play('throw');
    }
    if (input.sentry && bag.sentry) {
      bag.sentry--;
      this.run.devices.push({ type: 'sentry', x: p.x, y: p.y, angle: p.aim, life: 24, duration: 24, cd: 0 });
      if (this.run.coop?.connected && this.run.remotePlayers.length) {
        this.run.coop.sendEvent('sentry', { x: Math.round(p.x), y: Math.round(p.y), a: Math.round(p.aim * 1000) / 1000 });
      }
      audio.play('deploy');
    }
  }

  updateDevices(dt: number): void {
    const isPeer = this.run.isCoopPeer;
    for (const d of this.run.devices) {
      d.life -= dt;
      if (d.life <= 0) {
        if (!isPeer && d.type === 'frag') this.explode(d.x, d.y, 151, 240, 'player');
        continue;
      }
      if (d.type === 'sentry') {
        d.cd -= dt;
        const e = closestIn(d, this.targets(), t => core.dist(d.x, d.y, t.x, t.y) < 410 && siteMap.trace(d.x, d.y, t.x, t.y) === 1);
        if (!e) continue;
        const aim = Math.atan2(e.y - d.y, e.x - d.x);
        d.angle = core.turnTo(d.angle, aim, dt * 8);
        if (!isPeer && d.cd <= 0 && Math.abs(core.angDiff(d.angle, aim)) < 0.16) {
          const mx = d.x + Math.cos(d.angle) * 18, my = d.y + Math.sin(d.angle) * 18;
          this.bullet(mx, my, d.angle + core.rand(-0.04, 0.04), 1350, 23, 'sentry', { color: '#ffd27a' });
          effects.muzzle(mx, my, d.angle, '#ffd27a', 0.7);
          d.cd = 0.16;
          audio.play('rifle', { x: d.x, y: d.y, vol: 0.32 });
        }
        continue;
      }
      d.age += dt;
      const x = d.x, y = d.y;
      // Separate axis steps give reliable wall reflection normals instead of diagonal sliding jitter.
      let bounce = false;
      const damp = d.type === 'frag' ? -0.42 : -1;
      const friction = d.type === 'frag' ? 0.72 : 1;
      if (d.vx && siteMap.move(d, d.vx * dt, 0)) { d.vx *= damp; d.vy *= friction; bounce = true; }
      if (d.vy && siteMap.move(d, 0, d.vy * dt)) { d.vy *= damp; d.vx *= friction; bounce = true; }
      if (d.type === 'frag') {
        d.vx *= FRAG_DRAG ** dt;
        d.vy *= FRAG_DRAG ** dt;
        if (bounce) audio.play('bounce', d);
        continue;
      }
      if (d.bounce > 1 && Math.random() < 0.5) effects.add({ t: 'ember', x: d.x, y: d.y, vx: 0, vy: 0, life: 0.25, size: 2.2, color: '#ff3a3a' });
      if (bounce) {
        effects.sparks(d.x, d.y, '#ff8a7a', 4, 200);
        d.bounce++;
        const mult = Math.min(1.21, 1050 / Math.hypot(d.vx, d.vy));
        d.vx *= mult;
        d.vy *= mult;
        audio.play('ball', { ...d, p: Math.min(1, d.bounce / 5) });
      }
      if (isPeer) continue;
      for (const e of this.targets()) {
        if ((d.contacts.get(e) || 0) <= this.run.time && core.segCircle(x, y, d.x, d.y, e.x, e.y, e.r + d.r) >= 0) {
          this.strike(e, 106 + Math.min(140, d.bounce * 30), x, y, true, 300);
          d.contacts.set(e, this.run.time + 0.38);
        }
      }
      const p = this.run.player;
      if (d.age > 0.62 && core.segCircle(x, y, d.x, d.y, p.x, p.y, p.r + d.r) >= 0) this.run.damage(33, d.x, d.y);
    }
    this.run.devices = this.run.devices.filter(d => d.life > 0);
  }

  updateDrops(dt: number): void {
    const p = this.run.player;
    this.run.drops = this.run.drops.filter(d => {
      d.life -= dt;
      if (d.life <= 0) return false;
      const dist = core.dist(d.x, d.y, p.x, p.y);
      if (dist < 120 && dist > 1) {
        const pull = (1 - dist / 120) * 520 * dt;
        d.x += (p.x - d.x) / dist * pull;
        d.y += (p.y - d.y) / dist * pull;
      }
      if (dist > 26) return true;
      if (d.kind === 'ammo') {
        if (!p.arms.some((a, i) => a.owned && a.reserve < this.run.reserveLimit(i))) return true;
        this.run.resupply(0.12);
      } else if (d.kind === 'plate') {
        if (p.armor >= this.run.armorLimit) return true;
        p.armor = Math.min(this.run.armorLimit, p.armor + 14);
      } else {
        if (p.hp >= this.run.healthLimit) return true;
        p.hp = Math.min(this.run.healthLimit, p.hp + 12);
      }
      audio.play('pickup');
      if (this.run.isCoopPeer) {
        this.run.coop?.sendEvent('pickup', { x: Math.round(d.x), y: Math.round(d.y), kd: d.kind });
      }
      return false;
    });
  }
}
