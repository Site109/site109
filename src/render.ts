import { art } from './art';
import type { AnomalySprite } from './art';
import * as core from './core';
import type { Point } from './core';
import * as data from './data';
import { fx as effects } from './fx';
import type { Operation } from './game';
import type { InputSnapshot, InputState } from './input';
import { viewSize } from './landscape';
import { map as siteMap } from './map';
import type { RuntimeSession } from './session';
import { COOP_COLORS } from './coop-protocol';
import type { ContainmentCell, Player, RemotePlayer } from './simulation';
import { FRAG_DRAG } from './tactics-shared';
import { buildTour } from './tour';

/* Layered renderer: floor, decals, actors, light buffer, additive glow, walls, overlays */
type Scene = Pick<Operation, 'time' | 'alarm' | 'enemies' | 'projectiles' | 'effects' | 'devices' | 'drops' | 'lockers' | 'cells' | 'marks' | 'shake'>
  & Partial<Pick<Operation, 'healthLimit' | 'hitMarker' | 'hitMarkerKind' | 'killMarker' | 'up' | 'allies' | 'rallyBeacon' | 'airdropZones' | 'remotePlayers' | 'campaign' | 'campaignNodes' | 'blackBoxes'>>
  & { player: Player | null; anomalies: AnomalySprite[] };
export function createRenderer(canvas: HTMLCanvasElement, radar: HTMLCanvasElement, session: RuntimeSession, controls: InputState, signal: AbortSignal) {
  const ctx = core.canvasContext(canvas, { alpha: false });
  const mini = core.canvasContext(radar);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const M = siteMap, A = art, F = effects;
  const T = M.tile;
  const isMobileEnv = () => controls.touch || window.matchMedia('(pointer: coarse)').matches;
  let mobileMode = isMobileEnv();
  let lightScale = mobileMode ? 0.36 : 0.5;
  const lc = document.createElement('canvas');
  const lctx = core.canvasContext(lc);
  const view = { w: 0, h: 0, dpr: 1, zoom: 1, x: M.start.x, y: M.start.y, sx: 0, sy: 0, bx0: 0, by0: 0, bx1: 0, by1: 0 };
  const inView = (x: number, y: number, pad = 64) =>
    x >= view.bx0 - pad && x <= view.bx1 + pad && y >= view.by0 - pad && y <= view.by1 + pad;
  const FONT = core.FONT;
  let vignette: CanvasGradient;
  let hurtVignette: CanvasGradient;
  let lastRadarTime = -1;
  const threatBuckets = new Set<number>();
  const DASH_EMPTY: number[] = [];
  const DASH_12_8 = [12, 8];
  const DASH_10_8 = [10, 8];
  const DASH_7_6 = [7, 6];
  const DASH_6_5 = [6, 5];
  const DASH_5_4 = [5, 4];
  const DASH_3_5 = [3, 5];
  // Pre-allocated deterministic snowflake pool (zero per-frame allocations)
  const SNOW = Array.from({ length: 110 }, (_, i) => ({
    x: ((i * 73.13) % 1),
    y: ((i * 41.79) % 1),
    s: 0.7 + (i % 5) * 0.32,
    v: 0.22 + (i % 7) * 0.055,
    a: 0.28 + (i % 4) * 0.16,
  }));

  const auraGrad = lctx.createRadialGradient(0, 0, 0, 0, 0, 245);
  auraGrad.addColorStop(0, 'rgba(255,236,210,0.62)');
  auraGrad.addColorStop(1, 'rgba(255,236,210,0)');

  const coneGrad = lctx.createRadialGradient(0, 0, 0, 0, 0, 700);
  coneGrad.addColorStop(0, 'rgba(255,244,222,0.95)');
  coneGrad.addColorStop(0.45, 'rgba(255,240,214,0.6)');
  coneGrad.addColorStop(1, 'rgba(255,240,214,0)');

  const allyConeGrad = lctx.createRadialGradient(0, 0, 0, 0, 0, 360);
  allyConeGrad.addColorStop(0, 'rgba(180,255,236,0.72)');
  allyConeGrad.addColorStop(0.5, 'rgba(150,238,220,0.34)');
  allyConeGrad.addColorStop(1, 'rgba(150,238,220,0)');

  const beaconGrad = lctx.createRadialGradient(0, 0, 0, 0, 0, 250);
  beaconGrad.addColorStop(0, 'rgba(255,40,30,1)');
  beaconGrad.addColorStop(1, 'rgba(255,40,30,0)');

  M.renderFloor();
  M.bakeLamps();
  F.reset();
  document.fonts?.ready.then(() => { if (!signal.aborted) M.renderFloor(); });

  function resize() {
    mobileMode = isMobileEnv();
    lightScale = mobileMode ? 0.36 : 0.5;
    const vs = viewSize();
    view.w = vs.w;
    view.h = vs.h;
    view.dpr = core.settings.lowPerf ? 1 : Math.min(window.devicePixelRatio || 1, mobileMode ? 1.25 : 2);
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    lc.width = Math.ceil(view.w * lightScale) + 2;
    lc.height = Math.ceil(view.h * lightScale) + 2;
    view.zoom = mobileMode
      ? core.clamp(Math.min(view.w / 720, view.h / 450), 0.78, 1.35)
      : core.clamp(Math.min(view.w / 820, view.h / 520), 0.95, 1.55);
    for (const l of M.lamps) l.grad = null;
    const g = ctx.createRadialGradient(view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.3, view.w / 2, view.h / 2, Math.hypot(view.w, view.h) * 0.6);
    g.addColorStop(0, 'rgba(6,8,10,0)');
    g.addColorStop(1, 'rgba(6,8,10,0.78)');
    vignette = g;
    const hg = ctx.createRadialGradient(view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.25, view.w / 2, view.h / 2, Math.hypot(view.w, view.h) * 0.6);
    hg.addColorStop(0, 'rgba(170,20,20,0)');
    hg.addColorStop(1, 'rgba(170,20,20,1)');
    hurtVignette = hg;
    lastRadarTime = -1;
  }

  function snap(p: Point) { view.x = p.x; view.y = p.y; }
  function world(x: number, y: number) { return { x: view.x + (x - view.w / 2) / view.zoom, y: view.y + (y - view.h / 2) / view.zoom }; }
  function screen(x: number, y: number) { return { x: (x - view.x) * view.zoom + view.w / 2 + view.sx, y: (y - view.y) * view.zoom + view.h / 2 + view.sy }; }

  const dot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) => { c.fillStyle = col; core.circle(c, x, y, r); c.fill(); };
  const line = (c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, col: string, w: number) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  function drawAimLaser(x: number, y: number, angle: number, len: number, color: string, hot: boolean, dimAlpha: number, glowHot: number, glowDim: number) {
    const x2 = x + Math.cos(angle) * len, y2 = y + Math.sin(angle) * len;
    const t = M.trace(x, y, x2, y2);
    const ex = core.lerp(x, x2, t), ey = core.lerp(y, y2, t);
    ctx.globalAlpha = hot ? 0.95 : dimAlpha;
    line(ctx, x, y, ex, ey, color, hot ? 2.15 : 1.15);
    ctx.globalAlpha = 1;
    F.drawGlow(ctx, ex, ey, hot ? glowHot : glowDim, color, 0.88);
  }
  function text(c: CanvasRenderingContext2D, value: string | number, x: number, y: number, color: string, size = 12, align: CanvasTextAlign = 'center', weight = 600) {
    c.fillStyle = color;
    c.font = weight + ' ' + size + 'px ' + FONT;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillText(String(value), x, y);
  }

  function worldTransform(c: CanvasRenderingContext2D, scale: number) {
    const z = view.zoom * scale;
    c.setTransform(z, 0, 0, z, (view.w / 2 + view.sx) * scale - view.x * z, (view.h / 2 + view.sy) * scale - view.y * z);
  }

  /* Static floor and decals, cropped to the visible rectangle */
  function drawGround(x0: number, y0: number, x1: number, y1: number) {
    if (x1 <= 0 || y1 <= 0 || x0 >= M.pw || y0 >= M.ph) return;
    M.drawFloor(ctx, x0, y0, x1, y1);
    F.decals.draw(ctx, x0, y0, x1, y1);
  }

  function drawDoors(cells: ContainmentCell[], time: number) {
    if (M.mapId === 'outskirts') return;
    for (const c of cells) {
      const x = c.door[0] * T, y = c.doorRow * T, w = 2 * T;
      const open = M.doorOpen[c.index];
      if (open) {
        ctx.fillStyle = '#1a1e24';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 12, y); ctx.lineTo(x + 6, y + 10); ctx.lineTo(x + 10, y + T); ctx.lineTo(x, y + T); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x + w - 9, y); ctx.lineTo(x + w - 4, y + 14); ctx.lineTo(x + w - 11, y + T); ctx.lineTo(x + w, y + T); ctx.fill();
        ctx.strokeStyle = '#ff7a3d'; ctx.globalAlpha = 0.5 + Math.sin(time * 4) * 0.2; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x + 12, y); ctx.lineTo(x + 6, y + 10); ctx.lineTo(x + 10, y + T); ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.fillStyle = '#0d0f12'; ctx.fillRect(x - 4, y, w + 8, T);
      ctx.fillStyle = '#323943'; ctx.fillRect(x, y + 3, w, T - 6);
      ctx.fillStyle = '#3d4550'; ctx.fillRect(x + 2, y + 5, w / 2 - 3, T - 10); ctx.fillRect(x + w / 2 + 1, y + 5, w / 2 - 3, T - 10);
      core.drawHazardStripes(ctx, x + 2, y + 10, w - 4, 8, '#17150f', 'rgba(214,164,52,0.85)', 10, 5);
      ctx.fillStyle = '#0d0f12'; ctx.fillRect(x + w / 2 - 1, y + 3, 2, T - 6);
      // integrity strip
      const seg = 8, lit = Math.ceil((c.hp / 100) * seg);
      for (let i = 0; i < seg; i++) {
        const col = c.charge ? (Math.sin(time * 12) > 0 ? '#ff4a3a' : '#5a1a14') : i < lit ? (c.hp > 50 ? '#7ee0a0' : '#f2b33d') : '#1c2126';
        ctx.fillStyle = col;
        ctx.fillRect(x + 6 + i * ((w - 12) / seg), y + 22, (w - 12) / seg - 1.5, 3);
      }
    }
  }

  function groundLayer(s: Scene, time: number) {
    // lockers
    for (const l of s.lockers || []) {
      const ready = !l.cd;
      dot(ctx, l.x + 13, l.y - 9, 2.2, ready ? '#7ee0a0' : '#c0813a');
    }
    // campaign objectives & black boxes
    for (const node of s.campaignNodes || []) {
      if (node.done) continue;
      const pulse = 0.6 + Math.sin(time * 5.2) * 0.3;
      const col = node.id === 'anchor' ? '#8ae6ff' : '#5effc8';
      ctx.fillStyle = node.id === 'anchor' ? `rgba(138,230,255,${0.09 * pulse})` : `rgba(94,255,200,${0.09 * pulse})`;
      ctx.beginPath(); ctx.arc(node.x, node.y, 46, 0, core.TAU); ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(node.x, node.y, 30, 0, core.TAU); ctx.stroke();
      if (node.progress > 0) {
        ctx.strokeStyle = '#ffe082';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 36, -Math.PI / 2, -Math.PI / 2 + core.TAU * Math.min(1, node.progress / node.duration));
        ctx.stroke();
      }
      text(ctx, `${node.label} ${node.code}`, node.x, node.y - 38, col, 11, 'center', 700);
    }
    for (const box of s.blackBoxes || []) {
      if (box.collected) continue;
      const pulse = 0.55 + Math.sin(time * 6.5) * 0.35;
      ctx.save();
      ctx.translate(box.x, box.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = `rgba(255,209,102,${0.25 + pulse * 0.25})`;
      ctx.fillRect(-10, -10, 20, 20);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-8, -8, 16, 16);
      ctx.restore();
    }
    // telegraph marks
    for (const m of s.marks || []) {
      const t = 1 - m.life / m.max;
      ctx.fillStyle = `rgba(255,70,50,${0.08 + t * 0.18})`;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, core.TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,90,60,${0.5 + t * 0.4})`; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, core.TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r * t, 0, core.TAU); ctx.stroke();
    }
    if (s.rallyBeacon) {
      const rb = s.rallyBeacon;
      const frac = rb.life / rb.max;
      const pulse = 0.55 + Math.sin(time * 7) * 0.25;
      ctx.fillStyle = `rgba(94,255,200,${0.08 * pulse})`;
      ctx.beginPath(); ctx.arc(rb.x, rb.y, 44, 0, core.TAU); ctx.fill();
      ctx.strokeStyle = `rgba(94,255,200,${0.65 * pulse})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(rb.x, rb.y, 26, -Math.PI / 2, -Math.PI / 2 + core.TAU * frac); ctx.stroke();
      line(ctx, rb.x - 10, rb.y, rb.x + 10, rb.y, '#5effc8', 1.6);
      line(ctx, rb.x, rb.y - 10, rb.x, rb.y + 10, '#5effc8', 1.6);
    }
    for (const z of s.airdropZones || []) {
      const t = 1 - z.life / z.max;
      const pulse = 0.65 + Math.sin(time * 18) * 0.35;
      ctx.fillStyle = `rgba(255,82,50,${(0.08 + t * 0.14) * pulse})`;
      ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, core.TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,112,72,${0.65 * pulse})`; ctx.lineWidth = 2.2;
      ctx.setLineDash(DASH_12_8);
      ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, time * 1.4, time * 1.4 + core.TAU); ctx.stroke();
      ctx.setLineDash(DASH_EMPTY);
      ctx.strokeStyle = '#7ec8ff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(z.x, z.y, Math.max(8, z.radius * (1 - t)), 0, core.TAU); ctx.stroke();
    }
    // outskirts capture zones
    if (s.campaign) {
      for (const node of s.campaignNodes || []) {
        if (!node.done) marks.push({ x: node.x, y: node.y, color: node.id === 'anchor' ? '#8ae6ff' : '#5effc8', label: node.label });
      }
    } else if (M.mapId === 'outskirts') {
      for (const c of s.cells) {
        if (!inView(c.x, c.padY, 170)) continue;
        const pct = core.clamp(c.hp / 100, 0, 1);
        const lost = c.hp <= 0;
        const contested = c.hp > 0 && c.hp < 100;
        const col = lost ? '#ff5a3c' : contested ? '#f5b841' : '#5fd9a6';
        ctx.save();
        ctx.fillStyle = lost ? 'rgba(255,90,60,0.08)' : contested ? 'rgba(245,184,65,0.09)' : 'rgba(95,217,166,0.07)';
        ctx.beginPath(); ctx.arc(c.x, c.padY, 135, 0, core.TAU); ctx.fill();
        ctx.setLineDash(DASH_10_8);
        ctx.strokeStyle = col;
        ctx.globalAlpha = contested ? 0.55 + Math.sin(time * 8) * 0.25 : 0.45;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(c.x, c.padY, 135, 0, core.TAU); ctx.stroke();
        ctx.setLineDash(DASH_EMPTY);
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(c.x, c.padY, 135, -Math.PI / 2, -Math.PI / 2 + core.TAU * pct); ctx.stroke();
        ctx.font = `700 13px ${core.FONT}`;
        ctx.fillStyle = col;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`PT ${c.label} · ${c.scp}`, c.x, c.padY - 22);
        ctx.font = `600 11px ${core.FONT}`;
        ctx.fillText(lost ? 'LOST' : contested ? `${Math.ceil(c.hp)}%` : 'HELD', c.x, c.padY - 6);
        ctx.restore();
      }
    }
    // charges
    for (const c of s.cells) {
      const b = c.charge;
      if (!b) continue;
      const f = b.fuse / b.max;
      ctx.strokeStyle = 'rgba(255,90,60,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, 20, 0, core.TAU); ctx.stroke();
      ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(b.x, b.y, 20, -Math.PI / 2, -Math.PI / 2 + core.TAU * f); ctx.stroke();
      ctx.fillStyle = '#20252b'; core.rr(ctx, b.x - 9, b.y - 6, 18, 12, 2); ctx.fill();
      ctx.fillStyle = '#c86a2c'; ctx.fillRect(b.x - 7, b.y - 4, 9, 8);
      dot(ctx, b.x + 5, b.y, 1.8, Math.sin(time * (f < 0.3 ? 30 : 12)) > 0 ? '#ff3b2a' : '#4a1410');
    }
    // drops
    for (const d of s.drops || []) {
      if (!inView(d.x, d.y, 28)) continue;
      const color = d.kind === 'plate' ? '#8ec8ff' : d.kind === 'ammo' ? '#f2c66d' : '#7ee0a0';
      const bob = Math.sin(time * 4 + d.x) * 2;
      ctx.save();
      ctx.translate(d.x, d.y + bob);
      ctx.globalAlpha = d.life < 4 ? (Math.sin(time * 16) > 0 ? 1 : 0.35) : 1;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-6, 5 - bob, 12, 3);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#151a1e'; ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = color; ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = '#151a1e';
      if (d.kind === 'med') { ctx.fillRect(-1.2, -3.5, 2.4, 7); ctx.fillRect(-3.5, -1.2, 7, 2.4); }
      else if (d.kind === 'ammo') { ctx.fillRect(-3, -3, 1.8, 6); ctx.fillRect(-0.4, -3, 1.8, 6); ctx.fillRect(2.2, -3, 1.8, 6); }
      else { ctx.fillRect(-3, -2, 6, 4); }
      ctx.restore();
    }
  }

  function actors(s: Scene, time: number) {
    for (const a of s.anomalies) if (inView(a.x, a.y, 60)) A.anomaly(ctx, a, time);
    for (const d of s.devices || []) if (d.type === 'sentry' && inView(d.x, d.y, 40)) A.sentry(ctx, d, time);
    for (const e of s.enemies) if (e.type !== 'drone' && inView(e.x, e.y, e.r + 36)) A.enemy(ctx, e, time);
    for (const a of s.allies || []) if (inView(a.x, a.y, a.r + 32)) A.ally(ctx, a, time);
    for (const r of s.remotePlayers || []) if (inView(r.x, r.y, r.r + 36)) A.remotePlayer(ctx, r, time);
    const p = s.player;
    if (p && p.hp > 0) A.player(ctx, p, time);
    for (const d of s.devices || []) {
      if (!inView(d.x, d.y, 24)) continue;
      if (d.type === 'frag') {
        dot(ctx, d.x + 1.5, d.y + 2.5, 5, 'rgba(0,0,0,0.35)');
        dot(ctx, d.x, d.y, 4.6, '#3d4a33');
        dot(ctx, d.x - 1, d.y - 1, 1.5, '#7d8a6a');
      } else if (d.type === 'scp018') {
        dot(ctx, d.x + 2, d.y + 3, 5, 'rgba(0,0,0,0.3)');
        dot(ctx, d.x, d.y, 5.2, '#d8262a');
        dot(ctx, d.x - 1.5, d.y - 1.5, 1.6, '#ff9a8a');
      }
    }
  }

  function projectiles(s: Scene) {
    ctx.lineCap = 'round';
    for (const b of s.projectiles) {
      if (b.homing || !inView(b.x, b.y, 70)) continue;
      const tail = b.team === 'hostile' ? Math.max(b.len || 16, 26)
        : b.kind === 'b12' ? 11 : b.kind === 'lmg' ? 22 : b.kind === 'k17' ? 19 : (b.len || 16);
      const back = Math.min(tail, b.traveled + 4);
      const bx = b.x - Math.cos(b.angle) * back, by = b.y - Math.sin(b.angle) * back;
      const w = b.team === 'hostile' ? 2.8 : b.team === 'ally' ? 2.0 : b.kind === 'lmg' ? 2.1 : b.kind === 'b12' ? 1.9 : 1.6;
      const col = b.team === 'hostile' ? '#fff0ea' : b.team === 'ally' ? '#e8fff6' : '#fff8e3';
      line(ctx, bx, by, b.x, b.y, col, w);
    }
  }

  function additive(s: Scene, time: number) {
    const low = core.settings.lowPerf;
    ctx.globalCompositeOperation = low ? 'source-over' : 'lighter';
    ctx.lineCap = 'round';
    for (const b of s.projectiles) {
      if (!inView(b.x, b.y, 80)) continue;
      if (b.homing) {
        if (!low) F.drawGlow(ctx, b.x, b.y, b.blast ? 22 : 26, b.color, 0.85);
        dot(ctx, b.x, b.y, b.blast ? 2.6 : 3.6, '#ffffff');
        if (b.blast) line(ctx, b.x, b.y, b.x - Math.cos(b.angle) * 14, b.y - Math.sin(b.angle) * 14, b.color, 3);
      } else {
        const mult = b.team === 'hostile' ? 2.1 : b.kind === 'lmg' ? 1.9 : b.kind === 'k17' ? 1.75 : b.kind === 'b12' ? 1.25 : 1.5;
        const back = Math.min((b.len || 16) * mult, b.traveled + 5);
        ctx.globalAlpha = b.team === 'hostile' ? 0.82 : b.kind === 'lmg' ? 0.68 : 0.55;
        const glowW = b.team === 'hostile' ? 6.8 : b.team === 'ally' ? 4.2 : b.kind === 'lmg' ? 4.4 : b.kind === 'b12' ? 4.0 : 3.4;
        line(ctx, b.x - Math.cos(b.angle) * back, b.y - Math.sin(b.angle) * back, b.x, b.y, b.color, glowW);
        ctx.globalAlpha = 1;
        if (!low) {
          if (b.team === 'hostile') F.drawGlow(ctx, b.x, b.y, 16, '#ff5a3c', 0.72);
          else if (b.team === 'ally') F.drawGlow(ctx, b.x, b.y, 10, b.color, 0.48);
          else if (b.kind === 'lmg' || b.kind === 'b12') F.drawGlow(ctx, b.x, b.y, 8, b.color, 0.35);
        }
      }
    }
    for (const a of s.allies || []) {
      if (!inView(a.x, a.y, 90) && a.lock <= 0) continue;
      if (a.lock > 0) drawAimLaser(a.x, a.y, a.lockAngle, 920, '#ffd27a', a.lock <= 0.1, 0.55, 14, 9);
      if (!low) {
        if (a.type === 'medic') F.drawGlow(ctx, a.x, a.y, 26, '#5effa8', 0.35);
        else if (a.type === 'vanguard') F.drawGlow(ctx, a.x + Math.cos(a.angle) * 14, a.y + Math.sin(a.angle) * 14, 24, '#7ee8ff', 0.3);
      }
    }
    for (const e of s.enemies) {
      if (!inView(e.x, e.y, 90) && e.lock <= 0 && e.type !== 'pylon') continue;
      if (e.lock > 0) drawAimLaser(e.x, e.y, e.lockAngle, 1000, '#ff3d5a', e.lock <= 0.23, 0.55, 14, 8);
      if (!low && (e.type === 'adept' || e.type === 'archon' || e.type === 'pylon')) F.drawGlow(ctx, e.x, e.y, e.type === 'archon' ? 70 : 34, '#5ab8ff', 0.35);
      if (e.type === 'pylon') {
        const archon = s.enemies.find(o => o.type === 'archon');
        if (archon) {
          ctx.globalAlpha = 0.35 + Math.sin(time * 10) * 0.15;
          line(ctx, e.x, e.y, archon.x, archon.y, '#8ae6ff', 2);
          ctx.globalAlpha = 1;
        }
      }
      if (e.warded) {
        ctx.strokeStyle = `rgba(138,230,255,${0.45 + Math.sin(time * 6) * 0.15})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 14, 0, core.TAU); ctx.stroke();
      }
      if (e.hunter) {
        ctx.strokeStyle = `rgba(124,224,255,${0.45 + Math.sin(time * 9) * 0.22})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 9, 0, core.TAU); ctx.stroke();
      }
      if (!low && e.type === 'exo') F.drawGlow(ctx, e.x - Math.cos(e.angle) * 30, e.y - Math.sin(e.angle) * 30, 34, '#ff8a3a', 0.55);
    }
    if (!mobileMode && !low) {
      for (const l of M.leds) {
        if (l.x < view.bx0 || l.x > view.bx1 || l.y < view.by0 || l.y > view.by1) continue;
        if (Math.sin(time * (2 + l.ph) + l.ph * 7) > -0.4) F.drawGlow(ctx, l.x, l.y, 6, l.c ? '#ffb547' : '#7ee0a0', 0.9);
      }
    }
    F.drawAdd(ctx, view.bx0, view.by0, view.bx1, view.by1);
    for (const f of s.effects) {
      const t = 1 - f.life / f.duration;
      const a = 1 - t;
      if (f.type === 'ring') {
        ctx.globalAlpha = a * (f.bright ? 1 : 0.8);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = (f.bright ? 5 : 2.5) * a + 0.5;
        ctx.beginPath(); ctx.arc(f.x, f.y, 4 + f.radius * core.easeOut(t), 0, core.TAU); ctx.stroke();
      } else if (f.type === 'beam') {
        ctx.globalAlpha = a;
        line(ctx, f.x, f.y, f.tx, f.ty, f.color, 14 * a + 2);
        line(ctx, f.x, f.y, f.tx, f.ty, '#ffffff', 2.5 * a + 0.5);
      } else if (f.type === 'arc') {
        ctx.globalAlpha = a;
        const rng = core.seeded(Math.floor(time * 30) + Math.floor(f.x));
        for (let k = 0; k < 2; k++) {
          ctx.strokeStyle = k ? '#ffffff' : f.color;
          ctx.lineWidth = k ? 1.2 : 3.5;
          ctx.beginPath(); ctx.moveTo(f.x, f.y);
          const n = Math.max(4, Math.round(core.dist(f.x, f.y, f.tx, f.ty) / 22));
          for (let i = 1; i < n; i++) ctx.lineTo(core.lerp(f.x, f.tx, i / n) + rng() * 16 - 8, core.lerp(f.y, f.ty, i / n) + rng() * 16 - 8);
          ctx.lineTo(f.tx, f.ty); ctx.stroke();
        }
      } else if (f.type === 'afterimage') {
        ctx.globalAlpha = a * 0.35;
        dot(ctx, f.x, f.y, 11, '#e9a23b');
      }
    }
    ctx.globalAlpha = 1;
    for (const d of s.devices || []) {
      if (!inView(d.x, d.y, 56)) continue;
      if (d.type === 'scp018') F.drawGlow(ctx, d.x, d.y, 18 + Math.min(20, d.bounce * 3), '#ff3a3a', 0.6);
      if (d.type === 'frag' && Math.sin(d.life * 30) > 0) F.drawGlow(ctx, d.x, d.y, 10, '#ff5a3c', 0.9);
    }
    if (s.rallyBeacon) {
      F.drawGlow(ctx, s.rallyBeacon.x, s.rallyBeacon.y, 44 + Math.sin(time * 8) * 6, '#5effc8', 0.5);
    }
    for (const z of s.airdropZones || []) {
      F.drawGlow(ctx, z.x, z.y, z.radius * 0.85, Math.sin(time * 20) > 0 ? '#ff643c' : '#5cc6ff', 0.48);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* Light buffer, multiplied over the scene */
  function lighting(s: Scene, time: number, attract: boolean) {
    if (core.settings.lowPerf) {
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.fillStyle = 'rgba(10,14,22,0.16)';
      ctx.fillRect(0, 0, view.w, view.h);
      return;
    }
    const W = lc.width, H = lc.height;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    const alarm = s.alarm || 0;
    const pulse = alarm * (0.5 + 0.5 * Math.sin(time * 3.2));
    // Mobile screens need higher ambient floor so corridors and off-cone threats stay legible outdoors.
    const base = M.mapId === 'outskirts' ? (mobileMode ? [96, 108, 126] : [76, 88, 108]) : attract ? [54, 48, 50] : mobileMode ? [86, 84, 90] : [60, 56, 62];
    lctx.fillStyle = `rgb(${Math.round(base[0] + pulse * 24)},${Math.round(base[1] - pulse * 8)},${Math.round(base[2] - pulse * 10)})`;
    lctx.fillRect(0, 0, W, H);
    lctx.globalCompositeOperation = 'lighter';
    worldTransform(lctx, lightScale);
    const { bx0, by0, bx1, by1 } = view;
    for (const l of M.lamps) {
      if (l.x + l.r < bx0 || l.x - l.r > bx1 || l.y + l.r < by0 || l.y - l.r > by1) continue;
      if (!l.grad) {
        const g = lctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
        g.addColorStop(0, l.color); g.addColorStop(0.35, l.color + 'b0'); g.addColorStop(1, l.color + '00');
        l.grad = g;
      }
      let k = l.i * (1 - alarm * 0.18);
      if (l.flicker) {
        const n = Math.sin(time * 23 + l.x) * Math.sin(time * 7.1 + l.y);
        k *= n > 0.82 ? 0.15 : 0.85 + 0.15 * Math.sin(time * 40);
      }
      lctx.globalAlpha = k;
      lctx.fillStyle = l.grad;
      if (l.path) lctx.fill(l.path);
    }
    lctx.globalAlpha = 1;
    if (alarm > 0) {
      for (const [i, b] of M.beacons.entries()) {
        if (b.x + 260 < bx0 || b.x - 260 > bx1 || b.y + 260 < by0 || b.y - 260 > by1) continue;
        lctx.globalAlpha = 0.6 * alarm;
        const a = time * 3.4 + i * 1.7;
        lctx.save();
        lctx.translate(b.x, b.y);
        lctx.fillStyle = beaconGrad;
        for (const off of [0, Math.PI]) {
          lctx.beginPath(); lctx.moveTo(0, 0); lctx.arc(0, 0, 250, a + off - 0.32, a + off + 0.32); lctx.closePath(); lctx.fill();
        }
        lctx.restore();
        F.drawGlow(lctx, b.x, b.y, 50, '#ff2a1e', 0.9 * alarm);
      }
      lctx.globalAlpha = 1;
    }
    const p = s.player;
    if (p && p.hp > 0) {
      const aura = M.visPoly(p.x, p.y, 245, 0, core.TAU, mobileMode ? 40 : 72, false);
      fillPolyAt(lctx, aura, p.x, p.y, auraGrad);
      const fx = p.x + Math.cos(p.angle) * 10, fy = p.y + Math.sin(p.angle) * 10;
      const R = 700;
      const cone = M.visPoly(fx, fy, R, p.angle - 0.6, p.angle + 0.6, mobileMode ? 32 : 56, true);
      lctx.globalAlpha = mobileMode ? 0.72 : 0.45;
      fillPolyAt(lctx, cone, fx, fy, coneGrad);
      if (!mobileMode) {
        const inner = M.visPoly(fx, fy, R, p.angle - 0.42, p.angle + 0.42, 38, true);
        lctx.globalAlpha = 0.75;
        fillPolyAt(lctx, inner, fx, fy, coneGrad);
      }
      lctx.globalAlpha = 1;
      if (p.cola > 0) F.drawGlow(lctx, p.x, p.y, 60, '#ff4a57', 0.3);
    }
    F.drawLights(lctx, bx0, by0, bx1, by1);
    let allyCones = 0;
    const maxAllyCones = mobileMode ? 3 : 6;
    for (const a of s.allies || []) {
      const visible = inView(a.x, a.y, 360);
      if (!visible) continue;
      if (inView(a.x, a.y, 220) && allyCones < maxAllyCones) {
        allyCones++;
        const fx = a.x + Math.cos(a.angle) * 10, fy = a.y + Math.sin(a.angle) * 10;
        const R = 360;
        const cone = M.visPoly(fx, fy, R, a.angle - 0.34, a.angle + 0.34, mobileMode ? 12 : 16, true);
        lctx.globalAlpha = 0.42;
        fillPolyAt(lctx, cone, fx, fy, allyConeGrad);
        lctx.globalAlpha = 1;
      }
      F.drawGlow(lctx, a.x, a.y, 56, a.type === 'medic' ? '#5effa8' : a.type === 'vanguard' ? '#7ee8ff' : '#ffd27a', 0.42);
    }
    for (const r of s.remotePlayers || []) {
      if (!inView(r.x, r.y, 360)) continue;
      if (!r.down && inView(r.x, r.y, 240)) {
        const fx = r.x + Math.cos(r.angle) * 10, fy = r.y + Math.sin(r.angle) * 10;
        const cone = M.visPoly(fx, fy, 480, r.angle - 0.38, r.angle + 0.38, mobileMode ? 12 : 18, true);
        lctx.globalAlpha = 0.48;
        fillPolyAt(lctx, cone, fx, fy, allyConeGrad);
        lctx.globalAlpha = 1;
      }
      F.drawGlow(lctx, r.x, r.y, 64, r.down ? '#ff5a3c' : COOP_COLORS[r.colorIdx % COOP_COLORS.length], r.down ? 0.55 : 0.45);
    }
    for (const e of s.enemies) {
      if (!inView(e.x, e.y, 170)) continue;
      if (e.type === 'drone') F.drawGlow(lctx, e.x, e.y, 46, e.armed > 0 ? '#ff3b2a' : '#5cc6ff', 0.5);
      else if (e.type === 'adept' || e.type === 'archon' || e.type === 'pylon') F.drawGlow(lctx, e.x, e.y, e.type === 'archon' ? 170 : 90, '#5ab8ff', 0.7);
      else if (e.type === 'exo') F.drawGlow(lctx, e.x, e.y, 120, '#ffa060', 0.4);
      else if (e.type !== 'zombie') F.drawGlow(lctx, e.x + Math.cos(e.angle) * 16, e.y + Math.sin(e.angle) * 16, 52, '#7ccfff', 0.42);
    }
    for (const b of s.projectiles) {
      if (!inView(b.x, b.y, 85)) continue;
      if (b.homing) F.drawGlow(lctx, b.x, b.y, b.blast ? 70 : 80, b.color, 0.75);
      else if (b.team === 'hostile') F.drawGlow(lctx, b.x, b.y, 48, '#ff6a4a', 0.62);
      else if (b.team === 'ally') F.drawGlow(lctx, b.x, b.y, 34, b.color, 0.45);
    }
    for (const c of s.cells) {
      if (c.charge && inView(c.charge.x, c.charge.y, 110) && Math.sin(time * 12) > 0) F.drawGlow(lctx, c.charge.x, c.charge.y, 110, '#ff3b2a', 0.8);
    }
    for (const l of s.lockers || []) if (inView(l.x, l.y, 75)) F.drawGlow(lctx, l.x, l.y, 70, l.cd ? '#c0813a' : '#7ee0a0', 0.45);
    for (const d of s.drops || []) if (inView(d.x, d.y, 45)) F.drawGlow(lctx, d.x, d.y, 42, d.kind === 'plate' ? '#8ec8ff' : d.kind === 'ammo' ? '#f2c66d' : '#7ee0a0', 0.55);
    for (const d of s.devices || []) {
      if (!inView(d.x, d.y, 65)) continue;
      if (d.type === 'sentry') F.drawGlow(lctx, d.x, d.y, 60, '#e9a23b', 0.5);
      if (d.type === 'scp018') F.drawGlow(lctx, d.x, d.y, 60, '#ff3a3a', 0.6);
    }
    for (const f of s.effects) {
      const a = f.life / f.duration;
      if (f.type === 'beam') { lctx.globalAlpha = a; lctx.strokeStyle = f.color; lctx.lineWidth = 60; lctx.beginPath(); lctx.moveTo(f.x, f.y); lctx.lineTo(f.tx, f.ty); lctx.stroke(); lctx.globalAlpha = 1; }
      else if (f.type === 'arc' && inView(f.tx, f.ty, 95)) F.drawGlow(lctx, f.tx, f.ty, 90, '#9fe8ff', a);
    }
    lctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(lc, 0, 0, W / lightScale, H / lightScale);
    ctx.globalCompositeOperation = 'source-over';
  }

  function fillPolyAt(c: CanvasRenderingContext2D, pts: number[], ox: number, oy: number, style: string | CanvasGradient) {
    c.save();
    c.translate(ox, oy);
    c.fillStyle = style;
    c.beginPath();
    c.moveTo(pts[0] - ox, pts[1] - oy);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i] - ox, pts[i + 1] - oy);
    c.closePath();
    c.fill();
    c.restore();
  }

  function overlays(s: Scene, time: number, input: InputSnapshot | null) {
    const p = s.player;
    for (const d of s.devices || []) {
      if (d.type !== 'frag' || !inView(d.x, d.y, 170)) continue;
      const pulse = 0.5 + 0.5 * Math.sin(d.life * 26);
      ctx.strokeStyle = `rgba(255,96,60,${0.26 + pulse * 0.24})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(DASH_6_5);
      ctx.beginPath(); ctx.arc(d.x, d.y, 151, 0, core.TAU); ctx.stroke();
      ctx.setLineDash(DASH_EMPTY);
    }
    if (p && input?.grenadePreview) {
      const ang = input.grenadePreview.angle ?? p.aim;
      const spd = 520 * core.clamp(input.grenadePreview.range, 0.3, 1);
      const dist = spd * (1 - FRAG_DRAG ** 0.88) / -Math.log(FRAG_DRAG);
      const sx = p.x + Math.cos(ang) * 10, sy = p.y + Math.sin(ang) * 10;
      const clear = siteMap.trace(sx, sy, sx + Math.cos(ang) * dist, sy + Math.sin(ang) * dist);
      const ex = sx + Math.cos(ang) * dist * clear, ey = sy + Math.sin(ang) * dist * clear;
      ctx.strokeStyle = 'rgba(233,162,59,0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash(DASH_7_6);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.fillStyle = 'rgba(233,162,59,0.12)';
      ctx.beginPath(); ctx.arc(ex, ey, 151, 0, core.TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(233,162,59,0.75)';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(ex, ey, 151, 0, core.TAU); ctx.stroke();
      ctx.setLineDash(DASH_EMPTY);
      dot(ctx, ex, ey, 4, '#e9a23b');
    }
    for (const a of s.anomalies) {
      if (!inView(a.x, a.y, 50)) continue;
      if ((a.dormant ?? 0) > 0) {
        ctx.strokeStyle = `rgba(195,139,255,${0.48 + Math.sin(time * 7) * 0.22})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash(DASH_5_4);
        ctx.beginPath(); ctx.arc(a.x, a.y, a.r + 12, 0, core.TAU); ctx.stroke();
        ctx.setLineDash(DASH_EMPTY);
        const p = Math.min(1, (a.recontain ?? 0) / 1.8);
        if (p > 0) {
          ctx.strokeStyle = '#7ee0a0';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(a.x, a.y, a.r + 17, -Math.PI / 2, -Math.PI / 2 + core.TAU * p); ctx.stroke();
        }
        continue;
      }
      const maxHp = a.maxHealth || 560;
      if (a.health !== undefined && a.health < maxHp) {
        const w = 36;
        ctx.fillStyle = 'rgba(8,10,12,0.78)'; ctx.fillRect(a.x - w / 2, a.y - a.r - 14, w, 4);
        ctx.fillStyle = '#c38bff'; ctx.fillRect(a.x - w / 2, a.y - a.r - 14, w * Math.max(0, a.health / maxHp), 4);
      }
      if (a.kind !== 'scp173' || !s.player) continue;
      ctx.strokeStyle = a.watched ? 'rgba(242,239,228,0.55)' : `rgba(255,70,50,${0.4 + Math.sin(time * 14) * 0.25})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(a.watched ? DASH_3_5 : DASH_EMPTY);
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r + 9, 0, core.TAU); ctx.stroke();
      ctx.setLineDash(DASH_EMPTY);
    }
    for (const a of s.allies || []) {
      if (!inView(a.x, a.y, 45)) continue;
      const w = a.r * 2.1;
      if (a.hp < a.max || a.armor < a.maxArmor) {
        ctx.fillStyle = 'rgba(8,10,12,0.75)'; ctx.fillRect(a.x - w / 2, a.y - a.r - 12, w, 3.5);
        ctx.fillStyle = '#5effa8'; ctx.fillRect(a.x - w / 2, a.y - a.r - 12, w * Math.max(0, a.hp / a.max), 3.5);
        if (a.maxArmor > 0 && a.armor > 0) {
          ctx.fillStyle = '#7ee8ff'; ctx.fillRect(a.x - w / 2, a.y - a.r - 15.5, w * Math.max(0, a.armor / a.maxArmor), 2);
        }
      }
      if (a.ai.mode === 'defuse' || a.ai.mode === 'recontain') {
        ctx.strokeStyle = `rgba(126,224,160,${0.55 + Math.sin(time * 12) * 0.25})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(a.x, a.y, a.r + 7, 0, core.TAU); ctx.stroke();
      }
    }
    for (const r of s.remotePlayers || []) {
      if (!inView(r.x, r.y, 60)) continue;
      const col = COOP_COLORS[r.colorIdx % COOP_COLORS.length];
      text(ctx, r.name, r.x, r.y - r.r - 18, r.down ? '#ff8a6a' : col, 11, 'center', 700);
      if (r.down) {
        ctx.strokeStyle = `rgba(255,106,61,${0.5 + 0.4 * Math.sin(time * 8)})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash(DASH_5_4);
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r + 10, 0, core.TAU); ctx.stroke();
        ctx.setLineDash(DASH_EMPTY);
      } else {
        const w = 34;
        ctx.fillStyle = 'rgba(8,10,12,0.78)'; ctx.fillRect(r.x - w / 2, r.y - r.r - 11, w, 4);
        ctx.fillStyle = '#5effa8'; ctx.fillRect(r.x - w / 2, r.y - r.r - 11, w * Math.max(0, r.hp / Math.max(1, r.maxHp)), 4);
        if (r.maxArmor > 0 && r.armor > 0) {
          ctx.fillStyle = '#7ee8ff'; ctx.fillRect(r.x - w / 2, r.y - r.r - 14.5, w * Math.max(0, r.armor / r.maxArmor), 2.2);
        }
      }
    }
    for (const e of s.enemies) {
      if (!inView(e.x, e.y, e.r + 36)) continue;
      if (e.type === 'drone') { A.drone(ctx, e, time); }
      if (!e.boss && e.hp < e.max && e.type !== 'pylon') {
        const w = e.r * 2.2;
        ctx.fillStyle = 'rgba(8,10,12,0.75)'; ctx.fillRect(e.x - w / 2, e.y - e.r - 11, w, 3.5);
        ctx.fillStyle = e.elite ? '#f2b33d' : '#ff6a4a'; ctx.fillRect(e.x - w / 2, e.y - e.r - 11, w * Math.max(0, e.hp / e.max), 3.5);
      }
      if (e.type === 'pylon') {
        ctx.fillStyle = 'rgba(8,10,12,0.75)'; ctx.fillRect(e.x - 16, e.y - 28, 32, 3);
        ctx.fillStyle = '#8ae6ff'; ctx.fillRect(e.x - 16, e.y - 28, 32 * Math.max(0, e.hp / e.max), 3);
      }
      if (e.planting > 0) {
        ctx.fillStyle = 'rgba(8,10,12,0.8)'; ctx.fillRect(e.x - 14, e.y + e.r + 7, 28, 4);
        ctx.fillStyle = '#ff9a4a'; ctx.fillRect(e.x - 14, e.y + e.r + 7, 28 * Math.min(1, e.planting / 1.65), 4);
      }
    }
    for (const c of s.cells) {
      const b = c.charge;
      if (!b) continue;
      text(ctx, b.fuse.toFixed(1), b.x, b.y - 32, b.fuse < 4 ? '#ff6a4a' : '#ffd2a6', 15, 'center', 700);
      if (b.progress > 0) {
        ctx.strokeStyle = '#7ee0a0'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(b.x, b.y, 27, -Math.PI / 2, -Math.PI / 2 + core.TAU * Math.min(1, b.progress / 1.55)); ctx.stroke();
      }
    }
    for (const f of s.effects) {
      if (f.type !== 'number' && f.type !== 'text') continue;
      const t = 1 - f.life / f.duration;
      const pop = t < 0.14 ? 1 + (1 - t / 0.14) * 0.35 : 1;
      ctx.globalAlpha = Math.min(1, (1 - t) * 2.2);
      const base = f.type === 'text' ? 13 : f.big ? 17 : 13;
      const size = Math.round(base * pop);
      if (mobileMode || core.settings.lowPerf) {
        text(ctx, f.text, f.x + 1, f.y + 1, 'rgba(6,8,10,0.85)', size, 'center', 700);
      } else {
        ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(8,10,12,0.85)';
        ctx.font = '700 ' + size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.strokeText(String(f.text), f.x, f.y);
      }
      text(ctx, f.text, f.x, f.y, f.color || '#ffe2a8', size, 'center', 700);
    }
    ctx.globalAlpha = 1;
  }

  function screenLayer(s: Scene, input: InputSnapshot | null, time: number) {
    const { w, h } = view;
    const p = s.player;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (!core.settings.lowPerf) {
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
    }
    if (s.campaign) {
      for (const node of s.campaignNodes || []) {
        if (!node.done) marks.push({ x: node.x, y: node.y, color: node.id === 'anchor' ? '#8ae6ff' : '#5effc8', label: node.label });
      }
    } else if (M.mapId === 'outskirts') {
      const gust = Math.sin(time * 0.45) * 0.12;
      const count = core.settings.lowPerf ? 36 : SNOW.length;
      if (!core.settings.lowPerf) {
        ctx.fillStyle = 'rgba(186,214,238,0.055)';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.fillStyle = '#e6f2ff';
      for (let i = 0; i < count; i++) {
        const f = SNOW[i];
        const sx = ((f.x + time * (f.v * 0.55 + gust)) % 1 + 1) % 1 * w;
        const sy = ((f.y + time * f.v) % 1 + 1) % 1 * h;
        ctx.globalAlpha = f.a;
        ctx.fillRect(sx, sy, f.s * 2.1, f.s * 1.4);
      }
      ctx.globalAlpha = 1;
    }
    if (!p) return;
    const lim = s.healthLimit || 100;
    const low = p.hp > 0 && p.hp < lim * 0.3 ? (0.5 + 0.5 * Math.sin(time * 6)) * (1 - p.hp / (lim * 0.3)) : 0;
    const hurt = Math.max(p.hit / 0.45 * 0.55, low * 0.6);
    if (hurt > 0.01) {
      ctx.save();
      ctx.globalAlpha = hurt;
      ctx.fillStyle = hurtVignette;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    if (p.hit > 0 && p.hurtAngle !== undefined) {
      const c = screen(p.x, p.y);
      ctx.strokeStyle = `rgba(255,70,50,${p.hit / 0.45})`;
      ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(c.x, c.y, 64, p.hurtAngle - 0.45, p.hurtAngle + 0.45); ctx.stroke();
    }
    if (session.state !== 'play') return;
    // Incoming bullet & off-screen sniper direction indicators around player so players never wonder where shots came from
    {
      const pc = screen(p.x, p.y);
      threatBuckets.clear();
      const drawThreatArc = (ang: number, col: string, alpha: number) => {
        const b = ((Math.round(ang / (core.TAU / 12)) % 12) + 12) % 12;
        if (threatBuckets.has(b)) return;
        threatBuckets.add(b);
        const r = 74;
        ctx.save();
        ctx.translate(pc.x, pc.y);
        ctx.rotate(ang);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(0, 0, r, -0.22, 0.22); ctx.stroke();
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(r + 8, 0); ctx.lineTo(r + 1, -4.5); ctx.lineTo(r + 1, 4.5); ctx.closePath(); ctx.fill();
        ctx.restore();
      };
      for (const e of s.enemies) {
        if (e.lock > 0 && !inView(e.x, e.y, -20)) {
          drawThreatArc(Math.atan2(e.y - p.y, e.x - p.x), '#ff3d5a', e.lock <= 0.25 ? 0.92 : 0.65);
        }
      }
      for (const b of s.projectiles) {
        if (b.team !== 'hostile') continue;
        const dx = p.x - b.x, dy = p.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 3600 || d2 > 462400) continue;
        const vx = Math.cos(b.angle), vy = Math.sin(b.angle);
        const dotP = (dx * vx + dy * vy) / Math.sqrt(d2);
        if (dotP > 0.55 && (!inView(b.x, b.y, -20) || d2 > 52900)) {
          drawThreatArc(Math.atan2(b.y - p.y, b.x - p.x), '#ff7854', 0.72);
        }
      }
    }
    // off-screen markers
    const marks = [];
    for (const r of s.remotePlayers || []) {
      if (r.down) marks.push({ x: r.x, y: r.y, color: Math.sin(time * 10) > 0 ? '#ff5a3c' : '#ffb547', label: r.name.slice(0, 4) });
    }
    if (s.campaign) {
      for (const node of s.campaignNodes || []) {
        if (!node.done) marks.push({ x: node.x, y: node.y, color: node.id === 'anchor' ? '#8ae6ff' : '#5effc8', label: node.label });
      }
    } else if (M.mapId === 'outskirts') {
      for (const c of s.cells) {
        const lost = c.hp <= 0;
        const contested = c.hp > 0 && c.hp < 100;
        const col = lost ? '#ff5a3c' : contested ? (Math.sin(time * 9) > 0 ? '#f5b841' : '#ffe099') : '#5fd9a6';
        marks.push({ x: c.x, y: c.padY, color: col, label: contested ? `${c.label} ${Math.ceil(c.hp)}%` : c.label });
      }
    } else {
      for (const c of s.cells) if (c.charge) marks.push({ x: c.charge.x, y: c.charge.y, color: '#ff5a3c', label: c.label + ' ' + c.charge.fuse.toFixed(0) });
    }
    for (const e of s.enemies) {
      if (e.boss) marks.push({ x: e.x, y: e.y, color: '#ff9a4a', label: '!' });
      else if (e.planting > 0) marks.push({ x: e.x, y: e.y, color: '#ffb070', label: e.target ? e.target.label : '!' });
    }
    for (const a of s.anomalies) if (!((a.dormant ?? 0) > 0)) marks.push({ x: a.x, y: a.y, color: '#c38bff', label: a.cell.scp });
    for (const m of marks) {
      const sp = screen(m.x, m.y);
      const pad = 46;
      if (sp.x > pad && sp.x < w - pad && sp.y > 90 && sp.y < h - 120) continue;
      const cx = w / 2, cy = h / 2;
      const ang = Math.atan2(sp.y - cy, sp.x - cx);
      const k = Math.min((w / 2 - pad) / Math.abs(Math.cos(ang) || 1e-6), (h / 2 - 100) / Math.abs(Math.sin(ang) || 1e-6));
      const x = cx + Math.cos(ang) * k, y = cy + Math.sin(ang) * k;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(10,12,14,0.82)';
      ctx.beginPath(); ctx.arc(0, 0, 17, 0, core.TAU); ctx.fill();
      ctx.rotate(ang);
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.moveTo(25, 0); ctx.lineTo(17, -6); ctx.lineTo(17, 6); ctx.closePath(); ctx.fill();
      ctx.restore();
      text(ctx, m.label, x, y, m.color, 11, 'center', 700);
    }
    // crosshair
    const pad = input && input.padAim;
    if (!input || (!pad && !controls.mouse.ready)) return;
    let x, y;
    if (pad) { const c = screen(p.x + Math.cos(p.aim) * 140, p.y + Math.sin(p.aim) * 140); x = c.x; y = c.y; }
    else { x = input.crossX; y = input.crossY; }
    if (p.dryFire) x += Math.sin(time * 95) * p.dryFire * 4;
    const w2 = data.WEAPONS[p.weapon], arm = p.arms[p.weapon];
    const kickGap = (p.crossKick || 0) * 6;
    const gap = 4.5 + (p.bloom || 0) * 62 + (w2.spread || 0) * 38 + kickGap;
    const col = p.dryFire && p.dryFire > 0.35 ? '#ff7a5a' : w2.type === 'tesla' ? '#c8f2ff' : w2.type === 'rail' ? '#ffd9b0' : '#f2efe4';
    ctx.lineCap = 'butt';
    if (w2.id === 'b12') {
      // Shotgun spread arc brackets
      const r = gap + 2;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3.6;
      for (const a0 of [-0.55, Math.PI / 2 - 0.55, Math.PI - 0.55, -Math.PI / 2 - 0.55]) {
        ctx.beginPath(); ctx.arc(x, y, r, a0, a0 + 1.1); ctx.stroke();
      }
      ctx.strokeStyle = col; ctx.lineWidth = 1.7;
      for (const a0 of [-0.55, Math.PI / 2 - 0.55, Math.PI - 0.55, -Math.PI / 2 - 0.55]) {
        ctx.beginPath(); ctx.arc(x, y, r, a0, a0 + 1.1); ctx.stroke();
      }
    } else {
      const tick = w2.type === 'rail' ? 10 : w2.id === 'p9' ? 6 : 7.5;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        line(ctx, x + dx * (gap + 0.5), y + dy * (gap + 0.5), x + dx * (gap + tick + 1), y + dy * (gap + tick + 1), 'rgba(0,0,0,0.62)', 3.4);
        line(ctx, x + dx * gap, y + dy * gap, x + dx * (gap + tick), y + dy * (gap + tick), col, w2.type === 'rail' ? 1.8 : 1.6);
      }
    }
    dot(ctx, x, y, w2.type === 'rail' ? 1.8 : 1.4, col);
    const hitLeft = (s.hitMarker ?? 0) - s.time;
    if (hitLeft > 0) {
      const kill = (s.killMarker ?? 0) > s.time;
      const kind = kill ? 'kill' : (s.hitMarkerKind || 'normal');
      const dur = kill ? 0.22 : 0.16;
      const u = core.clamp(1 - hitLeft / dur, 0, 1);
      const pop = 1 + (1 - core.easeOut(u)) * (kill ? 0.62 : 0.45);
      const inner = (kind === 'kill' ? 6.8 : 5.5) * pop;
      const outer = (kind === 'kill' ? 16.5 : kind === 'crit' ? 14.5 : kind === 'shield' ? 11 : 12.8) * pop;
      const c2 = kind === 'kill' ? '#ff5a3c' : kind === 'crit' ? '#ffb547' : kind === 'shield' ? '#8ae6ff' : '#ffffff';
      ctx.globalAlpha = core.clamp(hitLeft * 9, 0, 1);
      const lw = kind === 'kill' ? 2.5 : kind === 'crit' ? 2.2 : 1.9;
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        line(ctx, x + dx * inner, y + dy * inner, x + dx * outer, y + dy * outer, 'rgba(0,0,0,0.55)', lw + 1.6);
        line(ctx, x + dx * inner, y + dy * inner, x + dx * outer, y + dy * outer, c2, lw);
      }
      if (kind === 'kill') {
        for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          line(ctx, x + dx * (outer + 2.5), y + dy * (outer + 2.5), x + dx * (outer + 5), y + dy * (outer + 5), '#ffffff', 1.6);
        }
      }
      ctx.globalAlpha = 1;
    }
    if (arm.reload) {
      const total = w2.reload * (1 - (s.up ? s.up.reload : 0) * 0.14);
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, 20, 0, core.TAU); ctx.stroke();
      ctx.strokeStyle = '#e9a23b'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + core.TAU * (1 - arm.reload / total)); ctx.stroke();
    } else if (!w2.regen && Number.isFinite(arm.reserve) && arm.mag <= w2.mag * 0.25) {
      text(ctx, arm.mag < 1 ? (arm.reserve ? 'R' : '0') : String(Math.floor(arm.mag)), x + 22, y + 18, '#ff8a5a', 11, 'left', 700);
    }
  }

  function minimap(s: Operation, time: number) {
    if (Math.abs(time - lastRadarTime) < (core.settings.lowPerf ? 0.25 : 0.045)) return;
    lastRadarTime = time;
    const w = radar.width, h = radar.height;
    mini.setTransform(1, 0, 0, 1, 0, 0);
    mini.clearRect(0, 0, w, h);
    const k = Math.min(w / M.pw, h / M.ph);
    const ox = (w - M.pw * k) / 2, oy = (h - M.ph * k) / 2;
    if (M.miniCanvas) mini.drawImage(M.miniCanvas, ox, oy, M.pw * k, M.ph * k);
    mini.setTransform(k, 0, 0, k, ox, oy);
    // Show the visible area independently of the aim direction and camera shake.
    const vw = view.w / view.zoom, vh = view.h / view.zoom;
    mini.fillStyle = '#8bdcff14';
    mini.strokeStyle = '#a9deff85'; mini.lineWidth = 1.3 / k;
    mini.fillRect(view.x - vw / 2, view.y - vh / 2, vw, vh);
    mini.strokeRect(view.x - vw / 2, view.y - vh / 2, vw, vh);
    for (const c of s.cells) {
      if (s.campaign) {
      for (const node of s.campaignNodes || []) {
        if (!node.done) marks.push({ x: node.x, y: node.y, color: node.id === 'anchor' ? '#8ae6ff' : '#5effc8', label: node.label });
      }
    } else if (M.mapId === 'outskirts') {
        const lost = c.hp <= 0;
        const contested = c.hp > 0 && c.hp < 100;
        const col = lost ? '#ff5a3c' : contested ? (Math.sin(time * 9) > 0 ? '#f5b841' : '#7a5a18') : '#5fd9a6';
        mini.fillStyle = col;
        mini.beginPath(); mini.arc(c.x, c.padY, 85, 0, core.TAU); mini.fill();
        if (contested || lost) {
          mini.strokeStyle = col; mini.lineWidth = 26;
          core.circle(mini, c.x, c.padY, 130 + Math.sin(time * 7) * 24); mini.stroke();
        }
      } else {
        const col = c.charge ? (Math.sin(time * 10) > 0 ? '#ff5a3c' : '#5a1a14') : c.hp > 0 ? '#7ee0a0' : '#c38bff';
        mini.fillStyle = col;
        mini.fillRect(c.x - 60, c.padY, 120, 72);
        if (c.charge) {
          mini.strokeStyle = '#ff6246'; mini.lineWidth = 29;
          core.circle(mini, c.x, c.padY, 95 + Math.sin(time * 6) * 24); mini.stroke();
        }
      }
    }
    for (const l of s.lockers || []) { mini.fillStyle = '#7ee0a0'; mini.fillRect(l.x - 24, l.y - 24, 48, 48); }
    for (const node of s.campaignNodes || []) {
      if (node.done) continue;
      mini.strokeStyle = node.id === 'anchor' ? '#8ae6ff' : '#5effc8';
      mini.lineWidth = 28;
      mini.beginPath(); mini.arc(node.x, node.y, 92 + Math.sin(time * 5) * 20, 0, core.TAU); mini.stroke();
    }
    for (const box of s.blackBoxes || []) {
      if (box.collected) continue;
      mini.fillStyle = '#ffd166';
      mini.fillRect(box.x - 30, box.y - 30, 60, 60);
    }
    for (const e of s.enemies) {
      mini.fillStyle = e.hunter ? '#7ce0ff' : e.type === 'pylon' ? '#8ae6ff' : e.type === 'sapper' ? '#ffb070' : '#ff5a4a';
      mini.beginPath(); mini.arc(e.x, e.y, e.boss ? 68 : e.hunter ? 53 : 42, 0, core.TAU); mini.fill();
    }
    for (const a of s.allies || []) {
      mini.fillStyle = a.type === 'medic' ? '#5effa8' : a.type === 'vanguard' ? '#7ee8ff' : '#4ee4c2';
      mini.save(); mini.translate(a.x, a.y); mini.rotate(a.angle);
      mini.beginPath(); mini.moveTo(34, 0); mini.lineTo(-20, -22); mini.lineTo(-12, 0); mini.lineTo(-20, 22); mini.closePath(); mini.fill();
      mini.restore();
    }
    if (s.rallyBeacon) {
      mini.strokeStyle = '#5effc8'; mini.lineWidth = 22;
      mini.beginPath(); mini.arc(s.rallyBeacon.x, s.rallyBeacon.y, 72, 0, core.TAU); mini.stroke();
    }
    for (const z of s.airdropZones || []) {
      mini.strokeStyle = Math.sin(time * 16) > 0 ? '#ff643c' : '#7ec8ff'; mini.lineWidth = 28;
      mini.beginPath(); mini.arc(z.x, z.y, z.radius, 0, core.TAU); mini.stroke();
    }
    for (const a of s.anomalies) {
      mini.fillStyle = (a.dormant ?? 0) > 0 && Math.sin(time * 8) > 0 ? '#7ee0a0' : '#c38bff';
      mini.beginPath(); mini.arc(a.x, a.y, 34, 0, core.TAU); mini.fill();
    }
    for (const r of s.remotePlayers || []) {
      mini.fillStyle = r.down && Math.sin(time * 10) > 0 ? '#ff5a3c' : COOP_COLORS[r.colorIdx % COOP_COLORS.length];
      mini.save(); mini.translate(r.x, r.y); mini.rotate(r.angle);
      mini.beginPath(); mini.moveTo(46, 0); mini.lineTo(-26, -28); mini.lineTo(-14, 0); mini.lineTo(-26, 28); mini.closePath(); mini.fill();
      mini.restore();
    }
    const p = s.player;
    mini.save(); mini.translate(p.x, p.y); mini.rotate(p.angle);
    mini.fillStyle = '#ffd27a44';
    mini.beginPath(); mini.moveTo(0, 0); mini.arc(0, 0, 430, -.55, .55); mini.closePath(); mini.fill();
    mini.fillStyle = '#ffd27a';
    mini.scale(2, 2);
    mini.strokeStyle = '#18160f'; mini.lineWidth = 17;
    mini.beginPath(); mini.moveTo(56, 0); mini.lineTo(-30, -34); mini.lineTo(-16, 0); mini.lineTo(-30, 34); mini.closePath(); mini.stroke(); mini.fill();
    mini.restore();
  }

  /* Main gameplay frame */
  let radarAt = -1;
  function frame(s: Operation, input: InputSnapshot, dt: number) {
    const p = s.player;
    const time = s.time;
    // camera with aim look-ahead
    let lx = 0, ly = 0;
    if (p.hp > 0 && input) {
      if (input.padAim) {
        const reach = mobileMode ? 80 : 65;
        lx = Math.cos(p.aim) * reach; ly = Math.sin(p.aim) * reach;
      }
      else { lx = core.clamp((input.aimX - p.x) * 0.16, -105, 105); ly = core.clamp((input.aimY - p.y) * 0.16, -80, 80); }
    }
    const ease = 1 - Math.pow(0.0025, dt || 0.016);
    view.x = core.lerp(view.x, p.x + lx, ease);
    view.y = core.lerp(view.y, p.y + ly, ease);
    const shake = session.state === 'play' ? (s.shake * s.shake) * 26 * core.settings.shake : 0;
    // Smooth noise keeps the shake the same at any refresh rate instead of jittering every frame.
    const t = performance.now() / 1000;
    view.sx = shake * (Math.sin(t * 97) * 0.6 + Math.sin(t * 61 + 1.3) * 0.4) + (s.kickX || 0);
    view.sy = shake * (Math.sin(t * 89 + 2.1) * 0.6 + Math.sin(t * 53 + 0.4) * 0.4) + (s.kickY || 0);
    render(s, time, input, false);
    if (!core.settings.lowPerf) M.warmFloor(3);
    if (time - radarAt > (core.settings.lowPerf ? 0.25 : 0.1) || radarAt > time) { minimap(s, time); radarAt = time; }
  }

  function render(s: Scene, time: number, input: InputSnapshot | null, attract: boolean) {
    if (isMobileEnv() !== mobileMode) resize();
    const { w, h, dpr, zoom } = view;
    const hw = w / 2 / zoom + 60, hh = h / 2 / zoom + 60;
    view.bx0 = view.x - hw; view.by0 = view.y - hh; view.bx1 = view.x + hw; view.by1 = view.y + hh;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#07090b';
    ctx.fillRect(0, 0, w, h);
    worldTransform(ctx, dpr);
    drawGround(view.bx0, view.by0, view.bx1, view.by1);
    groundLayer(s, time);
    actors(s, time);
    projectiles(s);
    F.drawNormal(ctx, view.bx0, view.by0, view.bx1, view.by1);
    lighting(s, time, attract);
    worldTransform(ctx, dpr);
    additive(s, time);
    M.drawWalls(ctx, view.bx0, view.by0, view.bx1, view.by1);
    drawDoors(s.cells, time);
    overlays(s, time, input);
    screenLayer(s, input, time);
  }

  /* Menu backdrop: the camera drifts along a fixed loop through the site.
     The corners follow corridor centres so the view stays on open floor. Retrace them if the layout changes. */
  const tour = buildTour(([[48, 16], [45, 23], [43, 29], [37, 28], [24, 26], [22, 28], [22, 29], [15, 31], [11, 35], [17, 38], [24, 39],
    [26, 46], [13, 46], [13, 79], [13, 106], [48, 107], [98, 107], [144, 107], [144, 86], [144, 61], [144, 36], [144, 10],
    [111, 10], [111, 38], [111, 68], [96, 86], [48, 84], [48, 63], [48, 46], [58, 28], [51, 26], [48, 17]] as const)
    .map(([x, y]) => ({ x: (x + 0.5) * T, y: (y + 0.5) * T })));
  const PACE = 64;
  let walked = 0;
  const cam = { x: 0, y: 0, set: false };
  const idle: Scene = {
    time: 0, alarm: 0.7, marks: [], enemies: [], projectiles: [], effects: [], devices: [], drops: [], lockers: [],
    cells: M.cells.map(c => ({ ...c, hp: 100, charge: null })),
    anomalies: [
      { kind: 'scp173', x: M.cells[0].x, y: M.cells[0].y - T, r: 17, angle: -Math.PI / 2, cell: M.cells[0] },
      { kind: 'scp049', x: M.cells[1].x + T, y: M.cells[1].y - T / 2, r: 17, angle: Math.PI * 0.8, cell: M.cells[1], step: 0 },
      { kind: 'scp106', x: M.cells[2].x, y: M.cells[2].y + T / 2, r: 17, angle: -Math.PI / 2, cell: M.cells[2], dormant: 0 },
    ],
    player: null, shake: 0,
  };
  function attract(dt: number) {
    if (reduceMotion.matches) dt = 0;
    idle.time += dt;
    const t = idle.time;
    idle.alarm = 0.55 + Math.sin(t * 0.25) * 0.25;
    idle.anomalies[1].angle += Math.sin(t * 0.6) * dt * 0.4;
    walked += PACE * dt;
    const focus = tour.at(walked);
    const k = cam.set ? 1 - Math.exp(-dt * 1.4) : 1;
    cam.x += (focus.x - cam.x) * k; cam.y += (focus.y - cam.y) * k; cam.set = true;
    const z = view.zoom;
    view.zoom = z * (session.state === 'start' ? 1.08 : 1.02);
    const wide = view.w > view.h && view.w >= 900;
    view.x = cam.x - (session.state === 'start' && wide ? view.w * 0.08 : 0) / view.zoom;
    view.y = cam.y + (session.state === 'start' && !wide ? view.h * 0.14 : 0) / view.zoom;
    view.sx = view.sy = 0;
    render(idle, t, null, true);
    view.zoom = z;
    if (!core.settings.lowPerf) M.warmFloor(4);
  }

  resize();
  window.addEventListener('resize', resize, { signal });
  return { frame, attract, world, snap };
}
