import { art } from '../art';
import * as core from '../core';
import * as data from '../data';
import type { Ally, Enemy } from '../simulation';
import type { MapCell } from '../map';
import type { DossierEntry } from './i18n';

const DUMMY_CELL: MapCell = {
  index: 0,
  scp: '173',
  anomaly: 'scp173',
  label: 'A',
  rect: [0, 0, 4, 4],
  door: [0, 0],
  doorRow: 0,
  x: 0,
  y: 0,
  padY: 0,
};

function mockEnemy(type: Enemy['type'], opts: Partial<Enemy> = {}): Enemy {
  const def = data.ENEMY[type];
  return {
    type,
    x: 0,
    y: 0,
    r: def.r,
    angle: 0,
    hp: def.hp,
    max: def.hp,
    speed: def.speed,
    cd: 0,
    grace: 0,
    boss: !!def.boss,
    wards: 0,
    ward: 0,
    hit: 0,
    step: 0,
    swing: 1,
    lock: 0,
    lockAngle: 0,
    planting: 0,
    armed: 0,
    stomp: 0,
    ...opts,
  };
}

export class EntityScanner {
  private readonly ctx: CanvasRenderingContext2D;
  private activeId: DossierEntry['id'] = 'scp173';
  private time = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  setSpecimen(id: DossierEntry['id']): void {
    this.activeId = id;
  }

  step(dt: number): void {
    this.time += dt;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = this.canvas.clientWidth || 260;
    const ch = this.canvas.clientHeight || 220;
    if (this.canvas.width !== Math.floor(cw * dpr) || this.canvas.height !== Math.floor(ch * dpr)) {
      this.canvas.width = Math.floor(cw * dpr);
      this.canvas.height = Math.floor(ch * dpr);
    }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, cw, ch);

    const cx = cw * 0.5, cy = ch * 0.5;
    const t = this.time;

    // Optical scope rings + crosshairs.
    c.strokeStyle = 'rgba(236,238,240,0.08)';
    c.lineWidth = 1;
    for (const r of [42, 76, 104]) {
      c.beginPath(); c.arc(cx, cy, r, 0, core.TAU); c.stroke();
    }
    c.beginPath();
    c.moveTo(cx - 118, cy); c.lineTo(cx + 118, cy);
    c.moveTo(cx, cy - 110); c.lineTo(cx, cy + 110);
    c.stroke();

    // Sweeping laser scan bar.
    const scanY = cy - 95 + ((t * 54) % 190);
    const barGrad = c.createLinearGradient(0, scanY - 12, 0, scanY + 12);
    barGrad.addColorStop(0, 'rgba(94,255,168,0)');
    barGrad.addColorStop(0.5, this.activeId.startsWith('scp') ? 'rgba(195,139,255,0.22)' : this.activeId === 'vanguard' ? 'rgba(94,255,168,0.2)' : 'rgba(92,198,255,0.22)');
    barGrad.addColorStop(1, 'rgba(94,255,168,0)');
    c.fillStyle = barGrad;
    c.fillRect(cx - 120, scanY - 12, 240, 24);

    // Draw procedural game sprite at magnified scale.
    c.save();
    c.translate(cx, cy);
    const scale = this.activeId === 'exo' ? 1.85 : this.activeId === 'archon' ? 2.15 : 3.2;
    c.scale(scale, scale);
    const spin = t * 0.55;
    if (this.activeId === 'scp173' || this.activeId === 'scp049' || this.activeId === 'scp106') {
      art.anomaly(c, {
        kind: this.activeId,
        cell: DUMMY_CELL,
        x: 0,
        y: 0,
        r: 15,
        angle: spin,
        step: t * 4,
      }, t);
    } else if (this.activeId === 'vanguard') {
      const def = data.ALLY.vanguard;
      const ally: Ally = {
        type: 'vanguard', x: 0, y: 0, r: def.r, angle: spin, hp: def.hp, max: def.hp,
        armor: def.armor, maxArmor: def.armor, speed: def.speed, cd: 0, grace: 0,
        hit: 0, step: t * 5, swing: 1, elite: true, lock: 0, lockAngle: 0, healCd: 0,
        ai: { nextThink: 0, mode: 'engage', patrolIdx: 0 },
      };
      art.ally(c, ally, t);
    } else if (this.activeId === 'hunter') {
      c.strokeStyle = `rgba(124,224,255,${0.55 + Math.sin(t * 7) * 0.25})`;
      c.lineWidth = 1.1;
      c.beginPath(); c.arc(0, 0, 21, 0, core.TAU); c.stroke();
      art.enemy(c, mockEnemy('shield', { angle: spin, step: t * 5, elite: true, hunter: true }), t);
    } else if (this.activeId === 'exo') {
      art.enemy(c, mockEnemy('exo', { angle: spin * 0.7, step: t * 3, spin: t * 9, podReady: true }), t);
    } else {
      art.enemy(c, mockEnemy('archon', { angle: spin * 0.8, step: t * 3, warded: true }), t);
    }
    c.restore();
  }
}

interface RangeBolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  len: number;
}

export class WeaponBenchCanvas {
  private readonly ctx: CanvasRenderingContext2D;
  private weaponId: data.WeaponId = 'k17';
  private bolts: RangeBolt[] = [];
  private beamFlash = 0;
  private recoil = 0;
  private time = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  setWeapon(id: data.WeaponId): void {
    this.weaponId = id;
    this.firePreview();
  }

  firePreview(): void {
    const w = data.WEAPONS.find(entry => entry.id === this.weaponId) || data.WEAPONS[0];
    this.recoil = 1;
    if (w.type === 'rail' || w.type === 'tesla') {
      this.beamFlash = 0.26;
      return;
    }
    const count = w.id === 'b12' ? w.pellets : w.id === 'lmg' ? 3 : w.id === 'k17' ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const ang = (Math.random() - 0.5) * Math.max(0.03, w.spread);
      const speed = 780 + Math.random() * 140;
      this.bolts.push({
        x: 42 - i * 10,
        y: (Math.random() - 0.5) * 4,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        life: 0.45,
        color: w.color,
        len: w.len,
      });
    }
  }

  step(dt: number): void {
    this.time += dt;
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.beamFlash = Math.max(0, this.beamFlash - dt);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = this.canvas.clientWidth || 420;
    const ch = this.canvas.clientHeight || 110;
    if (this.canvas.width !== Math.floor(cw * dpr) || this.canvas.height !== Math.floor(ch * dpr)) {
      this.canvas.width = Math.floor(cw * dpr);
      this.canvas.height = Math.floor(ch * dpr);
    }

    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, cw, ch);

    const midY = ch * 0.5;
    // Rangefinder ruler ticks.
    c.strokeStyle = 'rgba(236,238,240,0.09)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(16, midY); c.lineTo(cw - 18, midY);
    for (let x = 40; x < cw - 20; x += 38) {
      c.moveTo(x, midY - 5); c.lineTo(x, midY + 5);
    }
    c.stroke();

    // Target silhouette at far right.
    const tx = cw - 34;
    c.fillStyle = this.beamFlash > 0 || this.bolts.some(b => b.x > cw - 54) ? 'rgba(255,120,74,0.35)' : 'rgba(92,198,255,0.16)';
    c.beginPath(); c.arc(tx, midY, 13, 0, core.TAU); c.fill();
    c.strokeStyle = '#5cc6ff';
    c.lineWidth = 1.5;
    c.beginPath(); c.arc(tx, midY, 13, 0, core.TAU); c.stroke();

    // Weapon muzzle emitter.
    const mx = 36 - this.recoil * 6;
    c.fillStyle = '#eceef0';
    c.fillRect(mx - 14, midY - 3, 20, 6);

    const w = data.WEAPONS.find(entry => entry.id === this.weaponId) || data.WEAPONS[0];
    if (this.beamFlash > 0) {
      const alpha = this.beamFlash / 0.26;
      c.globalAlpha = alpha;
      if (w.type === 'tesla') {
        c.strokeStyle = '#9fe8ff';
        c.lineWidth = 2.4;
        c.beginPath();
        c.moveTo(mx + 6, midY);
        for (let i = 1; i <= 7; i++) {
          const px = mx + 6 + ((tx - mx - 12) * i) / 7;
          const py = midY + (i === 7 ? 0 : (Math.random() - 0.5) * 26);
          c.lineTo(px, py);
        }
        c.stroke();
      } else {
        c.strokeStyle = '#ffb36b';
        c.lineWidth = 4.2;
        c.beginPath(); c.moveTo(mx + 6, midY); c.lineTo(tx, midY); c.stroke();
        c.strokeStyle = '#ffffff';
        c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(mx + 6, midY); c.lineTo(tx, midY); c.stroke();
      }
      c.globalAlpha = 1;
    }

    for (const b of this.bolts) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.x > tx) { b.life = 0; continue; }
      c.strokeStyle = b.color;
      c.lineWidth = w.id === 'lmg' ? 2.8 : 2.1;
      c.beginPath();
      c.moveTo(b.x, midY + b.y);
      c.lineTo(b.x - Math.min(b.len, 22), midY + b.y - b.vy * 0.015);
      c.stroke();
    }
    this.bolts = this.bolts.filter(b => b.life > 0);
  }
}
