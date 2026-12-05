import * as core from '../core';

interface Blip {
  id: number;
  faction: 'nu7' | 'goc' | 'hunter' | 'scp';
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  color: string;
  r: number;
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
  [0.24, 0.25], [0.5, 0.25], [0.76, 0.25],
  [0.18, 0.45], [0.36, 0.44], [0.64, 0.44], [0.82, 0.45],
  [0.26, 0.64], [0.5, 0.56], [0.74, 0.64],
];

const CELLS = [
  { label: 'A', scp: '173', rx: 0.27, ry: 0.78, color: '#ff8a5c' },
  { label: 'B', scp: '049', rx: 0.5, ry: 0.78, color: '#5effa8' },
  { label: 'C', scp: '106', rx: 0.73, ry: 0.78, color: '#c38bff' },
];

export class TacticalRadar {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private pointerX = 0.55;
  private pointerY = 0.42;
  private pointerActive = false;
  private breach = false;
  private time = 0;
  private blips: Blip[] = [];
  private pings: PingWave[] = [];
  private tracers: Tracer[] = [];
  private onPingCoords?: (x: number, y: number, lockTag: string) => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    onPingCoords?: (x: number, y: number, lockTag: string) => void,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.onPingCoords = onPingCoords;
    this.seedUnits();
  }

  private seedUnits(): void {
    this.blips = [
      { id: 1, faction: 'nu7', x: 0.36, y: 0.48, tx: 0.5, ty: 0.56, speed: 0.055, color: '#5effa8', r: 4.5, code: 'NU7-1' },
      { id: 2, faction: 'nu7', x: 0.64, y: 0.48, tx: 0.64, ty: 0.64, speed: 0.055, color: '#5effa8', r: 4.5, code: 'NU7-2' },
      { id: 3, faction: 'nu7', x: 0.48, y: 0.58, tx: 0.36, ty: 0.44, speed: 0.05, color: '#7ee8ff', r: 4.2, code: 'NU7-M' },
      { id: 4, faction: 'nu7', x: 0.28, y: 0.62, tx: 0.5, ty: 0.62, speed: 0.058, color: '#5effa8', r: 4.4, code: 'NU7-V' },
      { id: 5, faction: 'goc', x: 0.22, y: 0.22, tx: 0.36, ty: 0.44, speed: 0.064, color: '#5cc6ff', r: 4.2, code: 'GOC-N' },
      { id: 6, faction: 'goc', x: 0.78, y: 0.24, tx: 0.64, ty: 0.44, speed: 0.068, color: '#ff6a4a', r: 4.2, code: 'GOC-E' },
      { id: 7, faction: 'goc', x: 0.16, y: 0.42, tx: 0.26, ty: 0.64, speed: 0.06, color: '#5cc6ff', r: 4.1, code: 'GOC-W' },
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
      r: 8,
      maxR: Math.max(this.width, this.height) * 0.28,
      life: 1.35,
      maxLife: 1.35,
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
      this.blips.push(
        { id: 90, faction: 'scp', x: CELLS[0].rx, y: CELLS[0].ry - 0.05, tx: 0.42, ty: 0.45, speed: 0.11, color: '#c38bff', r: 7.2, code: 'SCP-173', dormant: 0, recontain: 0 },
        { id: 91, faction: 'scp', x: CELLS[2].rx, y: CELLS[2].ry - 0.05, tx: 0.62, ty: 0.42, speed: 0.078, color: '#c38bff', r: 7.2, code: 'SCP-106', dormant: 0, recontain: 0 },
        { id: 92, faction: 'hunter', x: 0.14, y: 0.36, tx: 0.42, ty: 0.45, speed: 0.088, color: '#7ce0ff', r: 5, code: 'HK-01' },
        { id: 93, faction: 'hunter', x: 0.86, y: 0.36, tx: 0.62, ty: 0.42, speed: 0.09, color: '#7ce0ff', r: 5, code: 'HK-02' },
      );
    } else {
      this.blips = this.blips.filter(b => b.faction !== 'scp' && b.faction !== 'hunter');
      for (const c of CELLS) {
        this.pings.push({ x: c.rx * this.width, y: c.ry * this.height, r: 8, maxR: 150, life: 1.0, maxLife: 1.0, color: '#7ee0a0' });
      }
    }
  }

  step(dt: number): void {
    this.time += dt;
    const scps = this.blips.filter(b => b.faction === 'scp');

    for (const b of this.blips) {
      if (b.faction === 'scp') {
        if ((b.dormant ?? 0) > 0) {
          b.dormant = Math.max(0, b.dormant! - dt);
          const helper = this.blips.find(u => u.faction === 'nu7' && core.dist(u.x, u.y, b.x, b.y) < 0.08);
          if (helper) b.recontain = Math.min(1, (b.recontain ?? 0) + dt * 0.55);
          if ((b.recontain ?? 0) >= 1) {
            b.dormant = 0;
            b.recontain = 0;
            const home = b.code === 'SCP-173' ? CELLS[0] : CELLS[2];
            b.x = home.rx; b.y = home.ry - 0.04;
            this.pings.push({ x: b.x * this.width, y: b.y * this.height, r: 10, maxR: 170, life: 1.1, maxLife: 1.1, color: '#7ee0a0' });
          } else if (b.dormant! <= 0) {
            b.recontain = 0;
          }
          continue;
        }
        if (Math.random() < dt * 0.8) {
          const hitTarget = this.blips.find(u => (u.faction === 'goc' || u.faction === 'hunter') && core.dist(u.x, u.y, b.x, b.y) < 0.06);
          if (hitTarget) {
            this.tracers.push({ x1: b.x, y1: b.y, x2: hitTarget.x, y2: hitTarget.y, life: 0.35, color: '#c38bff' });
            if (Math.random() < 0.16) {
              b.dormant = 5.5;
              this.pings.push({ x: b.x * this.width, y: b.y * this.height, r: 6, maxR: 110, life: 0.9, maxLife: 0.9, color: '#c38bff' });
            }
          }
        }
      }

      if (this.breach && scps.length > 0 && (b.faction === 'goc' || b.faction === 'hunter')) {
        const target = scps.find(s => !(s.dormant! > 0)) || scps[0];
        b.tx = target.x; b.ty = target.y;
      } else if (this.breach && b.faction === 'nu7') {
        const dormantScp = scps.find(s => (s.dormant ?? 0) > 0);
        const activeScp = scps.find(s => !(s.dormant! > 0)) || scps[0];
        const aimScp = dormantScp || activeScp;
        if (aimScp) { b.tx = aimScp.x; b.ty = aimScp.y; }
      }

      const dx = b.tx - b.x;
      const dy = b.ty - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.025) {
        const next = CORRIDORS[Math.floor(Math.random() * CORRIDORS.length)];
        b.tx = next[0] + (Math.random() - 0.5) * 0.06;
        b.ty = next[1] + (Math.random() - 0.5) * 0.06;
      } else {
        const step = Math.min(dist, b.speed * dt);
        b.x += (dx / dist) * step;
        b.y += (dy / dist) * step;
      }

      // Simulated fire rules: normal GOC <-> Nu7, breach -> BOTH focus SCPs, Nu7 stops shooting GOC.
      if (Math.random() < dt * 2.2) {
        if (this.breach && scps.length > 0) {
          const active = scps.find(s => !(s.dormant! > 0));
          if (active && (b.faction === 'goc' || b.faction === 'hunter' || b.faction === 'nu7') && core.dist(b.x, b.y, active.x, active.y) < 0.34) {
            this.tracers.push({
              x1: b.x, y1: b.y, x2: active.x, y2: active.y,
              life: 0.16,
              color: b.faction === 'nu7' ? '#5effa8' : '#7ce0ff',
            });
          }
        } else if (!this.breach && b.faction === 'nu7') {
          const enemy = this.blips.find(o => o.faction === 'goc' && core.dist(b.x, b.y, o.x, o.y) < 0.32);
          if (enemy) {
            this.tracers.push({ x1: b.x, y1: b.y, x2: enemy.x, y2: enemy.y, life: 0.15, color: '#ffd27a' });
          }
        }
      }
    }

    for (const p of this.pings) {
      p.life -= dt;
      const u = 1 - p.life / p.maxLife;
      p.r = 8 + (p.maxR - 8) * (1 - (1 - u) * (1 - u));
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

    // Subtle spatial architectural grid + Site-109 structural walls blueprint.
    const grid = 48;
    c.strokeStyle = this.breach ? 'rgba(255,90,60,0.05)' : 'rgba(94,255,168,0.035)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = (w % grid) * 0.5; x < w; x += grid) { c.moveTo(x, 0); c.lineTo(x, h); }
    for (let y = (h % grid) * 0.5; y < h; y += grid) { c.moveTo(0, y); c.lineTo(w, y); }
    c.stroke();

    // Pointer reactive tactical spotlight.
    const px = this.pointerX * w, py = this.pointerY * h;
    const grad = c.createRadialGradient(px, py, 0, px, py, Math.max(w, h) * 0.34);
    grad.addColorStop(0, this.breach ? 'rgba(195,139,255,0.12)' : 'rgba(94,255,168,0.08)');
    grad.addColorStop(0.55, this.breach ? 'rgba(255,90,60,0.04)' : 'rgba(92,198,255,0.025)');
    grad.addColorStop(1, 'rgba(6,8,10,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);

    // Architectural wing outline & corridor seams.
    c.strokeStyle = 'rgba(236,238,240,0.07)';
    c.lineWidth = 1.5;
    c.strokeRect(w * 0.14, h * 0.16, w * 0.72, h * 0.72);
    c.beginPath();
    c.moveTo(w * 0.14, h * 0.36); c.lineTo(w * 0.86, h * 0.36);
    c.moveTo(w * 0.14, h * 0.68); c.lineTo(w * 0.86, h * 0.68);
    c.moveTo(w * 0.38, h * 0.36); c.lineTo(w * 0.38, h * 0.68);
    c.moveTo(w * 0.62, h * 0.36); c.lineTo(w * 0.62, h * 0.68);
    c.stroke();

    // Rotating global sweep line from center atrium.
    const sweepAng = this.time * 0.45;
    const cx = w * 0.5, cy = h * 0.5;
    const sweepLen = Math.hypot(w, h) * 0.55;
    const sweepGrad = c.createLinearGradient(cx, cy, cx + Math.cos(sweepAng) * sweepLen, cy + Math.sin(sweepAng) * sweepLen);
    sweepGrad.addColorStop(0, this.breach ? 'rgba(255,90,60,0.22)' : 'rgba(94,255,168,0.16)');
    sweepGrad.addColorStop(1, 'rgba(0,0,0,0)');
    c.strokeStyle = sweepGrad;
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(sweepAng) * sweepLen, cy + Math.sin(sweepAng) * sweepLen); c.stroke();

    // Containment Cells A, B, C at south wing.
    c.font = '600 10px "IBM Plex Mono", monospace';
    c.textAlign = 'center';
    for (const cell of CELLS) {
      const x = cell.rx * w, y = cell.ry * h;
      const breached = this.breach && (cell.label === 'A' || cell.label === 'C');
      c.fillStyle = breached ? 'rgba(255,90,60,0.16)' : 'rgba(17,22,28,0.68)';
      c.fillRect(x - 52, y - 24, 104, 48);
      c.strokeStyle = breached ? 'rgba(255,90,60,0.75)' : 'rgba(126,224,160,0.36)';
      c.lineWidth = 1.5;
      c.strokeRect(x - 52, y - 24, 104, 48);
      // Blast door seam
      c.fillStyle = breached ? '#ff5a3c' : '#7ee0a0';
      if (!breached) c.fillRect(x - 24, y - 26, 48, 3);
      else {
        c.fillRect(x - 34, y - 26, 12, 3);
        c.fillRect(x + 22, y - 26, 12, 3);
      }
      c.fillStyle = breached ? '#ffb09a' : 'rgba(236,238,240,0.68)';
      c.fillText(`CELL ${cell.label} · SCP-${cell.scp}`, x, y + 4);
    }

    // Tracers between combat simulation units.
    for (const tr of this.tracers) {
      c.globalAlpha = core.clamp(tr.life * 6, 0, 0.85);
      c.strokeStyle = tr.color;
      c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(tr.x1 * w, tr.y1 * h); c.lineTo(tr.x2 * w, tr.y2 * h); c.stroke();
    }
    c.globalAlpha = 1;

    // Pings.
    for (const p of this.pings) {
      c.globalAlpha = (p.life / p.maxLife) * 0.72;
      c.strokeStyle = p.color;
      c.lineWidth = 1.8;
      c.beginPath(); c.arc(p.x, p.y, p.r, 0, core.TAU); c.stroke();
    }
    c.globalAlpha = 1;

    // Live simulation blips.
    for (const b of this.blips) {
      const bx = b.x * w, by = b.y * h;
      const distCursor = Math.hypot(bx - px, by - py);
      const revealed = this.pointerActive && distCursor < 180;
      const inPing = this.pings.some(p => Math.abs(Math.hypot(bx - p.x, by - p.y) - p.r) < 90);
      const alpha = b.faction === 'scp' || b.faction === 'hunter' || revealed || inPing ? 0.92 : 0.42;

      c.globalAlpha = alpha;
      if (b.faction === 'scp') {
        if ((b.dormant ?? 0) > 0) {
          c.strokeStyle = '#7ee0a0';
          c.lineWidth = 2.2;
          c.beginPath();
          c.arc(bx, by, 14, -Math.PI / 2, -Math.PI / 2 + core.TAU * (b.recontain ?? 0));
          c.stroke();
        } else {
          c.strokeStyle = 'rgba(195,139,255,0.5)';
          c.lineWidth = 1.4;
          c.beginPath(); c.arc(bx, by, 12 + Math.sin(this.time * 8) * 3, 0, core.TAU); c.stroke();
        }
      } else if (b.faction === 'hunter') {
        c.strokeStyle = 'rgba(124,224,255,0.65)';
        c.lineWidth = 1.3;
        c.beginPath(); c.arc(bx, by, 9, 0, core.TAU); c.stroke();
      }
      c.fillStyle = b.color;
      c.beginPath(); c.arc(bx, by, b.r, 0, core.TAU); c.fill();
      if (revealed || inPing || b.faction === 'scp' || b.faction === 'hunter') {
        c.fillStyle = b.color;
        c.textAlign = 'left';
        c.fillText(b.code, bx + 9, by + 3);
      }
    }
    c.globalAlpha = 1;

    // Crosshair reticle around pointer.
    if (this.pointerActive) {
      c.strokeStyle = this.breach ? 'rgba(195,139,255,0.35)' : 'rgba(233,162,59,0.28)';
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
