import { art } from '../art';
import * as core from '../core';
import type { MapCell } from '../map';
import type { Ally, Enemy } from '../simulation';

interface SimActor {
  id: number;
  faction: 'nu7' | 'goc' | 'hunter' | 'scp';
  kind: 'rifleman' | 'vanguard' | 'medic' | 'trooper' | 'shield' | 'adept' | 'scp173' | 'scp049' | 'scp106';
  x: number;
  y: number;
  tx: number;
  ty: number;
  angle: number;
  speed: number;
  step: number;
  hit: number;
  flash: number;
  cd: number;
  code: string;
  dormant?: number;
  recontain?: number;
}

interface PingWave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Tracer {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  color: string;
}

const CORRIDORS: readonly [number, number][] = [
  [0.24, 0.24], [0.5, 0.24], [0.76, 0.24],
  [0.18, 0.45], [0.36, 0.44], [0.64, 0.44], [0.82, 0.45],
  [0.27, 0.63], [0.5, 0.56], [0.73, 0.63],
];

const CELLS = [
  { label: 'A', scp: '173', anomaly: 'scp173' as const, rx: 0.27, ry: 0.78 },
  { label: 'B', scp: '049', anomaly: 'scp049' as const, rx: 0.5, ry: 0.78 },
  { label: 'C', scp: '106', anomaly: 'scp106' as const, rx: 0.73, ry: 0.78 },
];

function cellObj(idx: number): MapCell {
  const c = CELLS[idx];
  return { index: idx, scp: c.scp, anomaly: c.anomaly, label: c.label, rect: [0, 0, 4, 4], door: [0, 0], doorRow: 0, x: 0, y: 0, padY: 0 };
}

function makeEnemyStub(type: Enemy['type'], a: SimActor): Enemy {
  return {
    type, x: 0, y: 0, r: 13, angle: a.angle, hp: 100, max: 100, speed: 90, cd: 0, grace: 0,
    boss: false, wards: 0, ward: 0, hit: a.hit, step: a.step, swing: 1, lock: 0, lockAngle: 0,
    planting: 0, armed: 0, stomp: 0, elite: a.faction === 'hunter', hunter: a.faction === 'hunter', flash: a.flash,
  };
}

function makeAllyStub(type: Ally['type'], a: SimActor): Ally {
  return {
    type, x: 0, y: 0, r: type === 'vanguard' ? 15 : 13, angle: a.angle, hp: 160, max: 160,
    armor: 80, maxArmor: 80, speed: 120, cd: 0, grace: 0, hit: a.hit, step: a.step, swing: 1,
    elite: true, lock: 0, lockAngle: 0, healCd: 0, flash: a.flash,
    ai: { nextThink: 0, mode: a.recontain ? 'recontain' : 'engage', patrolIdx: 0 },
  };
}

export class TacticalRadar {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private pointerX = 0.6;
  private pointerY = 0.44;
  private pointerActive = false;
  private breach = false;
  private time = 0;
  private actors: SimActor[] = [];
  private pings: PingWave[] = [];
  private tracers: Tracer[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onPingCoords?: (x: number, y: number, lockTag: string) => void,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.seedUnits();
  }

  private seedUnits(): void {
    this.actors = [
      { id: 1, faction: 'nu7', kind: 'vanguard', x: 0.42, y: 0.56, tx: 0.5, ty: 0.46, angle: -1.4, speed: 0.048, step: 0, hit: 0, flash: 0, cd: 0.4, code: 'NU7-V1' },
      { id: 2, faction: 'nu7', kind: 'rifleman', x: 0.58, y: 0.54, tx: 0.64, ty: 0.44, angle: -1.6, speed: 0.056, step: 1, hit: 0, flash: 0, cd: 0.2, code: 'NU7-R2' },
      { id: 3, faction: 'nu7', kind: 'medic', x: 0.5, y: 0.63, tx: 0.36, ty: 0.56, angle: -1.5, speed: 0.052, step: 2, hit: 0, flash: 0, cd: 0.5, code: 'NU7-MED' },
      { id: 4, faction: 'nu7', kind: 'rifleman', x: 0.3, y: 0.6, tx: 0.27, ty: 0.45, angle: -1.3, speed: 0.055, step: 3, hit: 0, flash: 0, cd: 0.3, code: 'NU7-R4' },
      { id: 5, faction: 'goc', kind: 'trooper', x: 0.23, y: 0.22, tx: 0.36, ty: 0.44, angle: 1.4, speed: 0.06, step: 0, hit: 0, flash: 0, cd: 0.5, code: 'GOC-N1' },
      { id: 6, faction: 'goc', kind: 'shield', x: 0.77, y: 0.24, tx: 0.64, ty: 0.44, angle: 1.8, speed: 0.052, step: 1, hit: 0, flash: 0, cd: 0.6, code: 'GOC-E2' },
      { id: 7, faction: 'goc', kind: 'adept', x: 0.17, y: 0.38, tx: 0.26, ty: 0.63, angle: 0.8, speed: 0.056, step: 2, hit: 0, flash: 0, cd: 0.7, code: 'GOC-W3' },
    ];
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  setPointer(clientX: number, clientY: number): void {
    this.pointerX = core.clamp(clientX / Math.max(1, this.width), 0, 1);
    this.pointerY = core.clamp(clientY / Math.max(1, this.height), 0, 1);
    this.pointerActive = true;
  }

  emitPing(clientX: number, clientY: number): void {
    const nx = core.clamp(clientX / Math.max(1, this.width), 0, 1);
    const ny = core.clamp(clientY / Math.max(1, this.height), 0, 1);
    this.pings.push({
      x: nx * this.width,
      y: ny * this.height,
      r: 10,
      maxR: Math.max(this.width, this.height) * 0.24,
      life: 1.25,
      maxLife: 1.25,
      color: this.breach ? '#c38bff' : '#5effc8',
    });
    const sector = ny > 0.68 ? 'WING-C CELLS' : nx < 0.35 ? 'WEST SHAFT' : nx > 0.65 ? 'EAST BAY' : 'CENTRAL ATRIUM';
    this.onPingCoords?.(Math.round(nx * 1000), Math.round(ny * 1000), sector);
  }

  setBreach(active: boolean): void {
    if (this.breach === active) return;
    this.breach = active;
    if (active) {
      this.pings.push(
        { x: CELLS[0].rx * this.width, y: CELLS[0].ry * this.height, r: 10, maxR: 260, life: 1.6, maxLife: 1.6, color: '#ff5a3c' },
        { x: CELLS[2].rx * this.width, y: CELLS[2].ry * this.height, r: 10, maxR: 280, life: 1.8, maxLife: 1.8, color: '#c38bff' },
      );
      this.actors.push(
        { id: 90, faction: 'scp', kind: 'scp173', x: CELLS[0].rx, y: CELLS[0].ry - 0.05, tx: 0.42, ty: 0.45, angle: -1.4, speed: 0.095, step: 0, hit: 0, flash: 0, cd: 0.6, code: 'SCP-173', dormant: 0, recontain: 0 },
        { id: 91, faction: 'scp', kind: 'scp106', x: CELLS[2].rx, y: CELLS[2].ry - 0.05, tx: 0.62, ty: 0.42, angle: -1.8, speed: 0.07, step: 0, hit: 0, flash: 0, cd: 0.6, code: 'SCP-106', dormant: 0, recontain: 0 },
        { id: 92, faction: 'hunter', kind: 'shield', x: 0.14, y: 0.34, tx: 0.42, ty: 0.45, angle: 0.4, speed: 0.075, step: 0, hit: 0, flash: 0, cd: 0.4, code: 'HK-01' },
        { id: 93, faction: 'hunter', kind: 'adept', x: 0.86, y: 0.34, tx: 0.62, ty: 0.42, angle: 2.7, speed: 0.08, step: 0, hit: 0, flash: 0, cd: 0.4, code: 'HK-02' },
      );
    } else {
      this.actors = this.actors.filter(a => a.faction !== 'scp' && a.faction !== 'hunter');
      for (const c of CELLS) {
        this.pings.push({ x: c.rx * this.width, y: c.ry * this.height, r: 8, maxR: 150, life: 1.0, maxLife: 1.0, color: '#7ee0a0' });
      }
    }
  }

  step(dt: number): void {
    this.time += dt;
    const scps = this.actors.filter(a => a.faction === 'scp');

    for (const a of this.actors) {
      a.hit = Math.max(0, a.hit - dt);
      a.flash = Math.max(0, a.flash - dt);
      a.cd = Math.max(0, a.cd - dt);

      if (a.faction === 'scp') {
        if ((a.dormant ?? 0) > 0) {
          a.dormant = Math.max(0, a.dormant! - dt);
          const helper = this.actors.find(u => u.faction === 'nu7' && core.dist(u.x, u.y, a.x, a.y) < 0.08);
          if (helper) a.recontain = Math.min(1, (a.recontain ?? 0) + dt * 0.52);
          if ((a.recontain ?? 0) >= 1) {
            a.dormant = 0;
            a.recontain = 0;
            const home = a.kind === 'scp173' ? CELLS[0] : CELLS[2];
            a.x = home.rx; a.y = home.ry - 0.04;
            this.pings.push({ x: a.x * this.width, y: a.y * this.height, r: 10, maxR: 170, life: 1.1, maxLife: 1.1, color: '#7ee0a0' });
          } else if (a.dormant! <= 0) {
            a.recontain = 0;
          }
          continue;
        }
        const hitTarget = this.actors.find(u => (u.faction === 'goc' || u.faction === 'hunter') && core.dist(u.x, u.y, a.x, a.y) < 0.06);
        if (hitTarget && a.cd <= 0) {
          a.cd = 0.8;
          hitTarget.hit = 0.16;
          this.tracers.push({ x1: a.x, y1: a.y, x2: hitTarget.x, y2: hitTarget.y, life: 0.25, color: '#c38bff' });
          if (Math.random() < 0.14) {
            a.dormant = 6.2;
            this.pings.push({ x: a.x * this.width, y: a.y * this.height, r: 6, maxR: 120, life: 0.9, maxLife: 0.9, color: '#c38bff' });
          }
        }
      }

      if (this.breach && scps.length > 0 && (a.faction === 'goc' || a.faction === 'hunter')) {
        const target = scps.find(s => !(s.dormant! > 0)) || scps[0];
        a.tx = target.x; a.ty = target.y;
      } else if (this.breach && a.faction === 'nu7') {
        const dormantScp = scps.find(s => (s.dormant ?? 0) > 0);
        const activeScp = scps.find(s => !(s.dormant! > 0)) || scps[0];
        const aimScp = dormantScp || activeScp;
        if (aimScp) { a.tx = aimScp.x; a.ty = aimScp.y; }
      }

      const dx = a.tx - a.x;
      const dy = a.ty - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.025) {
        const next = CORRIDORS[Math.floor(Math.random() * CORRIDORS.length)];
        a.tx = next[0] + (Math.random() - 0.5) * 0.06;
        a.ty = next[1] + (Math.random() - 0.5) * 0.06;
      } else {
        const moveAng = Math.atan2(dy, dx);
        a.angle += core.angDiff(a.angle, moveAng) * Math.min(1, dt * 8);
        const step = Math.min(dist, a.speed * dt);
        a.x += (dx / dist) * step;
        a.y += (dy / dist) * step;
        a.step += dt * 7;
      }

      if (a.cd <= 0 && a.faction !== 'scp') {
        let target: SimActor | undefined;
        let col = '#ffd27a';
        if (this.breach && scps.length > 0) {
          target = scps.find(s => !(s.dormant! > 0) && core.dist(a.x, a.y, s.x, s.y) < 0.34);
          col = a.faction === 'nu7' ? '#5effa8' : '#7ce0ff';
        } else if (!this.breach && a.faction === 'nu7') {
          target = this.actors.find(o => o.faction === 'goc' && core.dist(a.x, a.y, o.x, o.y) < 0.32);
          col = '#ffd27a';
        } else if (!this.breach && a.faction === 'goc') {
          target = this.actors.find(o => o.faction === 'nu7' && core.dist(a.x, a.y, o.x, o.y) < 0.32);
          col = '#ff6a4a';
        }
        if (target) {
          a.cd = core.rand(0.28, 0.55);
          a.flash = 0.08;
          a.angle = Math.atan2(target.y - a.y, target.x - a.x);
          target.hit = 0.1;
          this.tracers.push({ x1: a.x, y1: a.y, x2: target.x, y2: target.y, life: 0.14, color: col });
        }
      }
    }

    for (const p of this.pings) {
      p.life -= dt;
      const u = 1 - p.life / p.maxLife;
      p.r = 10 + (p.maxR - 10) * (1 - (1 - u) * (1 - u));
    }
    this.pings = this.pings.filter(p => p.life > 0);
    for (const tr of this.tracers) tr.life -= dt;
    this.tracers = this.tracers.filter(tr => tr.life > 0);

    this.draw();
  }

  private draw(): void {
    const c = this.ctx;
    const w = this.width, h = this.height;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, w, h);

    // Subtle facility tile grid.
    const grid = 52;
    c.strokeStyle = this.breach ? 'rgba(255,90,60,0.065)' : 'rgba(94,255,168,0.045)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = (w % grid) * 0.5; x < w; x += grid) { c.moveTo(x, 0); c.lineTo(x, h); }
    for (let y = (h % grid) * 0.5; y < h; y += grid) { c.moveTo(0, y); c.lineTo(w, y); }
    c.stroke();

    // Pointer reactive tactical spotlight.
    const px = this.pointerX * w, py = this.pointerY * h;
    const grad = c.createRadialGradient(px, py, 0, px, py, Math.max(w, h) * 0.38);
    grad.addColorStop(0, this.breach ? 'rgba(195,139,255,0.16)' : 'rgba(94,255,168,0.11)');
    grad.addColorStop(0.55, this.breach ? 'rgba(255,90,60,0.06)' : 'rgba(92,198,255,0.04)');
    grad.addColorStop(1, 'rgba(6,8,10,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);

    // Facility containment wing blueprint walls.
    c.strokeStyle = 'rgba(236,238,240,0.09)';
    c.lineWidth = 1.6;
    c.strokeRect(w * 0.14, h * 0.15, w * 0.72, h * 0.72);
    c.beginPath();
    c.moveTo(w * 0.14, h * 0.35); c.lineTo(w * 0.86, h * 0.35);
    c.moveTo(w * 0.14, h * 0.67); c.lineTo(w * 0.86, h * 0.67);
    c.moveTo(w * 0.38, h * 0.35); c.lineTo(w * 0.38, h * 0.67);
    c.moveTo(w * 0.62, h * 0.35); c.lineTo(w * 0.62, h * 0.67);
    c.stroke();

    // Rotating central sweep beam.
    const sweepAng = this.time * 0.42;
    const cx = w * 0.5, cy = h * 0.5;
    const sweepLen = Math.hypot(w, h) * 0.55;
    const sweepGrad = c.createLinearGradient(cx, cy, cx + Math.cos(sweepAng) * sweepLen, cy + Math.sin(sweepAng) * sweepLen);
    sweepGrad.addColorStop(0, this.breach ? 'rgba(255,90,60,0.28)' : 'rgba(94,255,168,0.2)');
    sweepGrad.addColorStop(1, 'rgba(0,0,0,0)');
    c.strokeStyle = sweepGrad;
    c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(sweepAng) * sweepLen, cy + Math.sin(sweepAng) * sweepLen); c.stroke();

    // Cells A, B, C with blast door states.
    c.font = '600 10px "IBM Plex Mono", monospace';
    c.textAlign = 'center';
    for (const cell of CELLS) {
      const x = cell.rx * w, y = cell.ry * h;
      const breached = this.breach && (cell.label === 'A' || cell.label === 'C');
      const boxW = Math.min(110, w * 0.22);
      c.fillStyle = breached ? 'rgba(255,90,60,0.18)' : 'rgba(17,22,28,0.72)';
      c.fillRect(x - boxW * 0.5, y - 22, boxW, 44);
      c.strokeStyle = breached ? 'rgba(255,90,60,0.8)' : 'rgba(126,224,160,0.42)';
      c.lineWidth = 1.4;
      c.strokeRect(x - boxW * 0.5, y - 22, boxW, 44);
      c.fillStyle = breached ? '#ff5a3c' : '#7ee0a0';
      if (!breached) c.fillRect(x - boxW * 0.24, y - 24, boxW * 0.48, 3);
      else {
        c.fillRect(x - boxW * 0.35, y - 24, 12, 3);
        c.fillRect(x + boxW * 0.35 - 12, y - 24, 12, 3);
      }
      c.fillStyle = breached ? '#ffd0c0' : 'rgba(236,238,240,0.75)';
      c.fillText(`${cell.label} · ${cell.scp}`, x, y + 4);
    }

    // Combat tracers.
    for (const tr of this.tracers) {
      c.globalAlpha = core.clamp(tr.life * 6.5, 0, 0.9);
      c.strokeStyle = tr.color;
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(tr.x1 * w, tr.y1 * h); c.lineTo(tr.x2 * w, tr.y2 * h); c.stroke();
    }
    c.globalAlpha = 1;

    // Sonar rings.
    for (const p of this.pings) {
      c.globalAlpha = (p.life / p.maxLife) * 0.78;
      c.strokeStyle = p.color;
      c.lineWidth = 2;
      c.beginPath(); c.arc(p.x, p.y, p.r, 0, core.TAU); c.stroke();
    }
    c.globalAlpha = 1;

    // Render authentic scaled top-down sprites on the open tactical arena.
    const spriteScale = w < 640 ? 0.85 : 1.15;
    for (const a of this.actors) {
      const bx = a.x * w, by = a.y * h;
      const nearCursor = this.pointerActive && Math.hypot(bx - px, by - py) < 210;
      c.save();
      c.translate(bx, by);
      c.scale(spriteScale, spriteScale);
      c.globalAlpha = a.faction === 'scp' || a.faction === 'hunter' || nearCursor ? 0.96 : 0.72;

      if (a.faction === 'scp') {
        if ((a.dormant ?? 0) > 0) {
          c.strokeStyle = '#7ee0a0';
          c.lineWidth = 2.4;
          c.beginPath(); c.arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + core.TAU * (a.recontain ?? 0)); c.stroke();
        } else {
          c.strokeStyle = `rgba(195,139,255,${0.55 + Math.sin(this.time * 8) * 0.25})`;
          c.lineWidth = 1.6;
          c.beginPath(); c.arc(0, 0, 21, 0, core.TAU); c.stroke();
        }
        art.anomaly(c, {
          kind: a.kind === 'scp173' ? 'scp173' : 'scp106',
          cell: cellObj(a.kind === 'scp173' ? 0 : 2),
          x: 0, y: 0, r: 15, angle: a.angle, step: a.step, dormant: a.dormant,
        }, this.time);
      } else if (a.faction === 'nu7') {
        art.ally(c, makeAllyStub(a.kind === 'vanguard' || a.kind === 'medic' ? a.kind : 'rifleman', a), this.time);
      } else {
        if (a.faction === 'hunter') {
          c.strokeStyle = 'rgba(124,224,255,0.7)';
          c.lineWidth = 1.4;
          c.beginPath(); c.arc(0, 0, 19, 0, core.TAU); c.stroke();
        }
        art.enemy(c, makeEnemyStub(a.kind === 'shield' || a.kind === 'adept' ? a.kind : 'trooper', a), this.time);
      }
      c.restore();

      if (nearCursor || a.faction === 'scp' || a.faction === 'hunter') {
        c.fillStyle = a.faction === 'scp' ? '#e4c7ff' : a.faction === 'hunter' ? '#7ce0ff' : a.faction === 'nu7' ? '#7ee0a0' : '#ffb09a';
        c.textAlign = 'left';
        c.fillText(a.code, bx + 18 * spriteScale, by + 4);
      }
    }

    if (this.pointerActive) {
      c.strokeStyle = this.breach ? 'rgba(195,139,255,0.38)' : 'rgba(233,162,59,0.32)';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(px, py, 16, 0, core.TAU);
      c.moveTo(px - 24, py); c.lineTo(px - 10, py);
      c.moveTo(px + 10, py); c.lineTo(px + 24, py);
      c.moveTo(px, py - 24); c.lineTo(px, py - 10);
      c.moveTo(px, py + 10); c.lineTo(px, py + 24);
      c.stroke();
    }
  }
}
