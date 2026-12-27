import * as core from './core';
import type { Point } from './core';
import { ChunkLayer } from './layer';
import { map as siteMap } from './map';
import type { CollisionBody } from './map';

export interface ParticleInput extends Point {
  t: 'spark' | 'flash' | 'smoke' | 'casing' | 'drop' | 'chunk' | 'flare' | 'fire' | 'ember' | 'impact';
  color: string; size: number; life: number;
  vx?: number; vy?: number; rot?: number; vr?: number; drag?: number; grow?: number; bake?: boolean; a?: number;
}
interface Particle extends ParticleInput { vx: number; vy: number; rot: number; a: number; max: number }
interface DynamicLight extends CollisionBody { color: string; life: number; max: number; i: number }
type DrawRegion = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => void;
interface Effects {
  parts: Particle[]; lights: DynamicLight[];
  /* Persistent floor marks, split into chunks that only exist where something was painted */
  decals: ChunkLayer;
  reset(): void;
  add(p: ParticleInput): Particle;
  glow(color: string): HTMLCanvasElement;
  drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha?: number): void;
  light(x: number, y: number, r: number, color: string, life: number, intensity?: number): void;
  sparks(x: number, y: number, color: string, n?: number, speed?: number, angle?: number, spread?: number): void;
  impact(x: number, y: number, color?: string, scale?: number): void;
  muzzle(x: number, y: number, angle: number, color: string, scale?: number): void;
  casing(x: number, y: number, angle: number, big: boolean): void;
  blood(x: number, y: number, angle: number, n?: number, color?: string, speed?: number): void;
  dust(x: number, y: number, n?: number, color?: string): void;
  debris(x: number, y: number, n?: number, color?: string, speed?: number): void;
  explosion(x: number, y: number, r: number): void;
  update(dt: number): void;
  drawNormal: DrawRegion;
  drawAdd: DrawRegion;
  drawLights: DrawRegion;
  scorch(x: number, y: number, r: number): void;
  pool(x: number, y: number, r: number, color?: string): void;
  hole(x: number, y: number): void;
  corrosion(x: number, y: number, r: number): void;
  stamp(x: number, y: number, r: number, draw: (ctx: CanvasRenderingContext2D) => void): void;
}

/* Particles, persistent floor decals and short-lived dynamic lights */
export const fx: Effects = (() => {
  const parts: Particle[] = [], lights: DynamicLight[] = [];
  let F: Effects;
  const MAX = 960;
  const LOW_MAX = 180;
  const decals = new ChunkLayer(siteMap.pw, siteMap.ph, 512, 1);

  /* Cached radial glow sprites per colour, used for additive glows and lights */
  const glowCache = new Map<string, HTMLCanvasElement>();
  function fade(hex: string, a: number) {
    const n = parseInt(hex.slice(1, 7), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const glow: Effects['glow'] = function (color) {
    let c = glowCache.get(color);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = core.canvasContext(c);
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    // quadratic-ish falloff so stacked glows read as light, not discs
    gr.addColorStop(0, color);
    gr.addColorStop(0.18, color);
    g.fillStyle = gr;
    gr.addColorStop(0.55, fade(color, 0.32));
    gr.addColorStop(1, fade(color, 0));
    g.fillRect(0, 0, 128, 128);
    glowCache.set(color, c);
    return c;
  };
  const drawGlow: Effects['drawGlow'] = function (ctx, x, y, r, color, alpha = 1) {
    if (r <= 0 || alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(F.glow(color), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  };

  const reset: Effects['reset'] = function () {
    parts.length = 0;
    lights.length = 0;
    decals.clear();
  };

  const add: Effects['add'] = function (p) {
    const cap = core.settings.lowPerf ? LOW_MAX : MAX;
    if (parts.length >= cap) {
      const drop = core.settings.lowPerf ? 32 : 64;
      parts.copyWithin(0, drop);
      parts.length = Math.max(0, parts.length - drop);
    }
    const particle = { vx: 0, vy: 0, rot: 0, a: 1, ...p, max: p.life };
    parts.push(particle);
    return particle;
  };

  const light: Effects['light'] = function (x, y, r, color, life, intensity = 1) {
    if (core.settings.lowPerf) return;
    if (lights.length > 90) lights.shift();
    lights.push({ x, y, r, color, life, max: life, i: intensity });
  };

  /* presets */
  const sparks: Effects['sparks'] = function (x, y, color, n = 6, speed = 260, angle, spread = Math.PI) {
    const count = core.settings.lowPerf ? Math.max(1, Math.ceil(n * 0.45)) : n;
    for (let i = 0; i < count; i++) {
      const a = angle === undefined ? Math.random() * core.TAU : angle + core.rand(-spread, spread);
      const v = core.rand(speed * 0.3, speed);
      F.add({ t: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.12, 0.38), color, size: core.rand(1, 2), drag: 5 });
    }
  };
  const impact: Effects['impact'] = function (x, y, color = '#ffe6c7', scale = 1) {
    F.add({ t: 'impact', x, y, rot: Math.random() * core.TAU, life: 0.075, size: 8.5 * scale, color });
    F.light(x, y, 52 * scale, color, 0.06, 0.65);
  };
  const muzzle: Effects['muzzle'] = function (x, y, angle, color, scale = 1) {
    F.add({ t: 'flash', x, y, rot: angle, life: 0.055, size: 17 * scale, color });
    if (core.settings.lowPerf) return;
    F.light(x, y, 160 * scale, color, 0.075, 0.95);
    F.sparks(x, y, color, Math.round(2 * scale), 260 * scale, angle, 0.28);
    if (parts.length > 700) return;
    for (let i = 0; i < 2; i++) {
      const a = angle + core.rand(-0.4, 0.4), v = core.rand(30, 70);
      F.add({ t: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.35, 0.6), size: core.rand(3, 5), grow: 18, drag: 3, a: 0.16, color: '#9aa0a6' });
    }
  };
  const casing: Effects['casing'] = function (x, y, angle, big) {
    if (core.settings.lowPerf || parts.length > 720) return;
    const a = angle + Math.PI / 2 + core.rand(-0.35, 0.35), v = core.rand(90, 150);
    F.add({ t: 'casing', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.35, 0.55), rot: Math.random() * 6, vr: core.rand(-20, 20), drag: 6, size: big ? 1.3 : 0.85, bake: Math.random() < 0.6, color: big ? '#8a3a34' : '#a8833f' });
  };
  const blood: Effects['blood'] = function (x, y, angle, n = 8, color = '#8e1f1c', speed = 180) {
    const low = core.settings.lowPerf;
    const count = low ? Math.min(n, 2) : n;
    for (let i = 0; i < count; i++) {
      const a = angle + core.rand(-0.7, 0.7), v = core.rand(speed * 0.25, speed);
      F.add({ t: 'drop', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.15, 0.35), size: core.rand(1.2, 2.8), drag: 6, bake: !low, color });
    }
  };
  const dust: Effects['dust'] = function (x, y, n = 4, color = '#8d939a') {
    if (core.settings.lowPerf) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * core.TAU, v = core.rand(10, 60);
      F.add({ t: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.4, 0.9), size: core.rand(3, 6), grow: 14, drag: 2.5, a: 0.18, color });
    }
  };
  const debris: Effects['debris'] = function (x, y, n = 8, color = '#5a5f66', speed = 260) {
    if (core.settings.lowPerf) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * core.TAU, v = core.rand(speed * 0.3, speed);
      F.add({ t: 'chunk', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.3, 0.7), rot: Math.random() * 6, vr: core.rand(-14, 14), size: core.rand(1.5, 3.5), drag: 4, bake: true, color });
    }
  };
  const explosion: Effects['explosion'] = function (x, y, r) {
    if (core.settings.lowPerf) {
      F.add({ t: 'flare', x, y, life: 0.18, size: r * 1.2, color: '#fff1d0' });
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * core.TAU, v = core.rand(r * 0.6, r * 2.2);
        F.add({ t: 'fire', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.2, 0.38), size: core.rand(r * 0.16, r * 0.3), drag: 5, color: core.pick(['#ffcf7a', '#ff9a4a', '#ff7038']) });
      }
      F.sparks(x, y, '#ffc27a', 6, r * 4.5);
      return;
    }
    F.light(x, y, r * 3.2, '#ffb070', 0.5, 1.4);
    F.add({ t: 'flare', x, y, life: 0.22, size: r * 1.4, color: '#fff1d0' });
    const n = Math.round(10 + r / 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * core.TAU, v = core.rand(r * 0.6, r * 2.6);
      F.add({ t: 'fire', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.25, 0.55), size: core.rand(r * 0.18, r * 0.36), drag: 5, color: core.pick(['#ffcf7a', '#ff9a4a', '#ff7038']) });
    }
    for (let i = 0; i < n; i++) {
      const a = Math.random() * core.TAU, v = core.rand(r * 0.3, r * 1.4);
      F.add({ t: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: core.rand(0.9, 1.8), size: core.rand(r * 0.15, r * 0.3), grow: r * 0.5, drag: 3, a: 0.32, color: '#3b3d41' });
    }
    F.sparks(x, y, '#ffc27a', Math.round(n * 1.2), r * 5);
    F.debris(x, y, Math.round(n * 0.6), '#2b2d31', r * 3);
    F.scorch(x, y, r * 0.9);
  };

  const update: Effects['update'] = function (dt) {
    let w = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.life -= dt;
      const k = Math.exp(-(p.drag || 0) * dt);
      p.vx = (p.vx || 0) * k; p.vy = (p.vy || 0) * k;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt * k;
      if (p.grow) p.size += p.grow * dt;
      if (p.life <= 0) {
        if (p.bake) bakePart(p);
        continue;
      }
      parts[w++] = p;
    }
    parts.length = w;
    let lw = 0;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      l.life -= dt;
      if (l.life > 0) lights[lw++] = l;
    }
    lights.length = lw;
  };

  function bakePart(p: Particle) {
    if (core.settings.lowPerf || siteMap.solidAt(p.x, p.y)) return;
    const r = p.size * 2.5;
    decals.paint(p.x - r, p.y - r, p.x + r, p.y + r, dctx => bakeShape(dctx, p));
  }
  function bakeShape(dctx: CanvasRenderingContext2D, p: Particle) {
    dctx.translate(p.x, p.y);
    if (p.t === 'casing') {
      dctx.rotate(p.rot);
      dctx.fillStyle = p.color; dctx.globalAlpha = 0.42;
      dctx.fillRect(-2 * p.size, -0.8 * p.size, 4 * p.size, 1.6 * p.size);
    } else if (p.t === 'drop') {
      dctx.fillStyle = p.color; dctx.globalAlpha = 0.7;
      dctx.beginPath(); dctx.arc(0, 0, p.size, 0, core.TAU); dctx.fill();
    } else if (p.t === 'chunk') {
      dctx.rotate(p.rot);
      dctx.fillStyle = p.color; dctx.globalAlpha = 0.8;
      dctx.fillRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
    }
  }

  const drawNormal: Effects['drawNormal'] = function (ctx, x0, y0, x1, y1) {
    for (const p of parts) {
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      const t = p.life / p.max;
      if (p.t === 'smoke') {
        ctx.globalAlpha = p.a * t;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, core.TAU); ctx.fill();
      } else if (p.t === 'casing') {
        ctx.globalAlpha = 1;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color; ctx.fillRect(-2.5 * p.size, -1 * p.size, 5 * p.size, 2 * p.size);
        ctx.restore();
      } else if (p.t === 'drop') {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, core.TAU); ctx.fill();
      } else if (p.t === 'chunk') {
        ctx.globalAlpha = 1;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color; ctx.fillRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  };

  const drawAdd: Effects['drawAdd'] = function (ctx, x0, y0, x1, y1) {
    const low = core.settings.lowPerf;
    for (const p of parts) {
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      const t = p.life / p.max;
      if (p.t === 'spark') {
        ctx.globalAlpha = Math.min(1, t * 1.6);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath(); ctx.moveTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.lineTo(p.x, p.y); ctx.stroke();
      } else if (p.t === 'fire') {
        F.drawGlow(ctx, p.x, p.y, p.size * (0.6 + t * 0.8), p.color, t);
      } else if (p.t === 'flare') {
        F.drawGlow(ctx, p.x, p.y, p.size * (1.3 - t * 0.3), p.color, t);
      } else if (p.t === 'ember') {
        if (!low) F.drawGlow(ctx, p.x, p.y, p.size * 3, p.color, t);
      } else if (p.t === 'impact') {
        const s = p.size * (0.45 + (1 - t) * 0.75);
        if (!low) F.drawGlow(ctx, p.x, p.y, s * 1.9, p.color, t * 0.85);
        ctx.globalAlpha = t;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6 * t + 0.5;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(-s, 0); ctx.lineTo(s, 0);
        ctx.moveTo(0, -s * 0.7); ctx.lineTo(0, s * 0.7);
        ctx.stroke();
        ctx.restore();
      } else if (p.t === 'flash') {
        ctx.globalAlpha = 1;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        const s = p.size * (0.7 + Math.random() * 0.5);
        ctx.beginPath();
        ctx.moveTo(s * 1.6, 0); ctx.lineTo(s * 0.25, s * 0.3); ctx.lineTo(0, s * 0.7); ctx.lineTo(-s * 0.2, 0);
        ctx.lineTo(0, -s * 0.7); ctx.lineTo(s * 0.25, -s * 0.3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fffbe8';
        ctx.beginPath(); ctx.arc(s * 0.2, 0, s * 0.28, 0, core.TAU); ctx.fill();
        ctx.restore();
        if (!low) F.drawGlow(ctx, p.x, p.y, p.size * 2.4, p.color, 0.7);
      }
    }
    ctx.globalAlpha = 1;
  };

  const drawLights: Effects['drawLights'] = function (lctx, x0, y0, x1, y1) {
    for (const l of lights) {
      if (l.x + l.r < x0 || l.x - l.r > x1 || l.y + l.r < y0 || l.y - l.r > y1) continue;
      F.drawGlow(lctx, l.x, l.y, l.r, l.color, Math.min(1, l.i * (l.life / l.max)));
    }
  };

  /* decals */
  /* Random shapes are rolled before painting so a decal that spans two chunks matches across the seam */
  const scorch: Effects['scorch'] = function (x, y, r) {
    if (core.settings.lowPerf) return;
    decals.paint(x - r, y - r, x + r, y + r, dctx => {
      const g = dctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(8,8,8,0.75)'); g.addColorStop(0.6, 'rgba(14,12,10,0.45)'); g.addColorStop(1, 'rgba(14,12,10,0)');
      dctx.fillStyle = g;
      dctx.beginPath(); dctx.arc(x, y, r, 0, core.TAU); dctx.fill();
    });
  };
  const pool: Effects['pool'] = function (x, y, r, color = 'rgba(92,16,16,0.55)') {
    if (core.settings.lowPerf) return;
    const blobs = Array.from({ length: 5 }, () => {
      const a = Math.random() * core.TAU, d = Math.random() * r * 0.5;
      return [x + Math.cos(a) * d, y + Math.sin(a) * d, r * core.rand(0.4, 0.75), r * core.rand(0.3, 0.6), Math.random() * 3];
    });
    decals.paint(x - r * 1.3, y - r * 1.3, x + r * 1.3, y + r * 1.3, dctx => {
      dctx.fillStyle = color;
      for (const [bx, by, rx, ry, rot] of blobs) {
        dctx.beginPath(); dctx.ellipse(bx, by, rx, ry, rot, 0, core.TAU); dctx.fill();
      }
    });
  };
  const hole: Effects['hole'] = function (x, y) {
    if (core.settings.lowPerf) return;
    decals.paint(x - 4, y - 4, x + 4, y + 4, dctx => {
      dctx.fillStyle = 'rgba(0,0,0,0.5)';
      dctx.beginPath(); dctx.arc(x, y, 1.6, 0, core.TAU); dctx.fill();
      dctx.fillStyle = 'rgba(0,0,0,0.12)';
      dctx.beginPath(); dctx.arc(x, y, 4, 0, core.TAU); dctx.fill();
    });
  };
  const corrosion: Effects['corrosion'] = function (x, y, r) {
    if (core.settings.lowPerf) return;
    decals.paint(x - r, y - r, x + r, y + r, dctx => {
      const g = dctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(10,6,4,0.5)'); g.addColorStop(1, 'rgba(24,14,8,0)');
      dctx.fillStyle = g;
      dctx.beginPath(); dctx.arc(x, y, r, 0, core.TAU); dctx.fill();
    });
  };
  const stamp: Effects['stamp'] = function (x, y, r, fn) {
    decals.paint(x - r, y - r, x + r, y + r, fn);
  };

  F = { parts, lights, decals,
    glow, drawGlow, reset, add, light, sparks, impact, muzzle, casing, blood, dust, debris,
    explosion, update, drawNormal, drawAdd, drawLights, scorch, pool, hole, corrosion, stamp };
  return F;
})();
