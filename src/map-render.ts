import * as core from './core';
import { FL, hash, PR, TILE } from './map-const';
import type { MapId } from './map-const';
import type { MapCell, MapProp } from './map';

interface MapLabel {
  x: number;
  y: number;
  t: string;
  s: number;
  rot?: number;
  color?: string;
}

interface Decor {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  draw(g: CanvasRenderingContext2D): void;
}

export interface MapPainterSource {
  mapId?: MapId;
  W: number;
  H: number;
  tiles: Uint8Array;
  ftype: Uint8Array;
  props: readonly MapProp[];
  cells: readonly MapCell[];
  tileAt(x: number, y: number): number;
}

const LABELS: MapLabel[] = [
  { t: 'SITE-109  MAIN GATE', x: 48, y: 6.9, s: 15 },
  { t: 'SURFACE ACCESS', x: 48, y: 18.3, s: 14 },
  { t: 'VEHICLE BAY', x: 12, y: 14.4, s: 13 },
  { t: 'FREIGHT DOCK', x: 81, y: 14.4, s: 13 },
  { t: 'MAINTENANCE', x: 10, y: 22, s: 10, rot: -Math.PI / 2 },
  { t: 'MAINTENANCE', x: 86, y: 22, s: 10, rot: Math.PI / 2 },
  { t: 'ATRIUM  SECTOR 2', x: 48, y: 36.4, s: 13 },
  { t: 'ADMINISTRATION', x: 24, y: 31.4, s: 11 },
  { t: 'ARMORY', x: 9.5, y: 42.4, s: 14 },
  { t: 'MEDICAL', x: 25, y: 42.4, s: 12 },
  { t: 'RESEARCH LAB 4', x: 71, y: 31.4, s: 12 },
  { t: 'SERVER HALL', x: 86, y: 42.4, s: 12 },
  { t: 'RECORDS', x: 71, y: 35.6, s: 12 },
  { t: 'CONTAINMENT WING', x: 48, y: 46.4, s: 14 },
  { t: 'SCP-173', x: 30, y: 56.4, s: 18 },
  { t: 'SCP-049', x: 48, y: 56.4, s: 18 },
  { t: 'SCP-106', x: 66, y: 56.4, s: 18 },
  { t: 'CELL A', x: 30, y: 49.8, s: 11 },
  { t: 'CELL B', x: 48, y: 49.8, s: 11 },
  { t: 'CELL C', x: 66, y: 49.8, s: 11 },
  { t: 'SOUTH ACCESS', x: 13.5, y: 47.25, s: 9, color: '#e9a76c70' },
  { t: 'SOUTH ACCESS', x: 83.5, y: 47.25, s: 9, color: '#e9a76c70' },
  { t: 'PUMP STATION', x: 14.5, y: 53, s: 14, color: '#edc39680' },
  { t: 'DECONTAMINATION', x: 48, y: 62, s: 15, color: '#a9e8e880' },
  { t: 'TRANSFER DOCK', x: 83.5, y: 56.5, s: 14, color: '#edc39680' },
  { t: 'HELIPAD  H-01', x: 111, y: 15.8, s: 14, color: '#e6e2d252' },
  { t: 'CRYO ANNEX', x: 111, y: 24, s: 13, color: '#9ee6ff75' },
  { t: 'REACTOR CORE', x: 111, y: 52.5, s: 14, color: '#ffb56b7a' },
  { t: 'BACKUP COMMAND', x: 13.5, y: 74, s: 11, color: '#a8d0ff6e' },
  { t: 'SUB-LEVEL TRANSIT', x: 48, y: 84, s: 14, color: '#d8dee658' },
  { t: 'LOWER FREIGHT BAY', x: 100, y: 79.8, s: 13, color: '#edc39675' },
  { t: 'AA BASTION  H-02', x: 144, y: 17.8, s: 13, color: '#e6e2d255' },
  { t: 'BIO-CONTAINMENT 2', x: 144, y: 25.3, s: 13, color: '#9cf2bf72' },
  { t: 'HV SUBSTATION', x: 144, y: 51.8, s: 13, color: '#ffc0747a' },
  { t: 'ARMORED HANGAR', x: 144, y: 79.6, s: 13, color: '#d8dee660' },
  { t: 'VAULT SECTOR 9', x: 20.5, y: 100.3, s: 13, color: '#d8c29872' },
  { t: 'RAIL MAINTENANCE', x: 66, y: 108.5, s: 14, color: '#d8dee658' },
  { t: 'EMERGENCY SHELTER', x: 128, y: 100.3, s: 14, color: '#a6f0e478' },
  // Oxidized Soviet facility stencils (kept out of the central atrium)
  { t: 'БЛОК-А', x: 30, y: 51.3, s: 10, color: 'rgba(140,48,44,0.22)' },
  { t: 'БЛОК-Б', x: 48, y: 51.3, s: 10, color: 'rgba(140,48,44,0.22)' },
  { t: 'БЛОК-В', x: 66, y: 51.3, s: 10, color: 'rgba(140,48,44,0.22)' },
  { t: 'ДЕЗИНФЕКЦИЯ', x: 48, y: 70.1, s: 10, color: 'rgba(140,48,44,0.18)' },
  { t: 'РЕАКТОР', x: 111, y: 54.6, s: 11, color: 'rgba(140,48,44,0.22)' },
  { t: 'ВНИМАНИЕ', x: 13.5, y: 49.4, s: 9, color: 'rgba(140,48,44,0.20)' },
  { t: 'ВНИМАНИЕ', x: 83.5, y: 49.4, s: 9, color: 'rgba(140,48,44,0.20)' },
  { t: 'ХРАНИЛИЩЕ-9', x: 20.5, y: 102.4, s: 10, color: 'rgba(140,48,44,0.20)' },
];

const FACE = 12;
const FACE_COLOR: Record<number, string> = {
  [FL.concrete]: '#343638', [FL.grate]: '#303338', [FL.lobby]: '#463d34', [FL.lab]: '#434b54', [FL.cell]: '#3f3831', [FL.rot]: '#362a21',
  [FL.server]: '#262b35', [FL.med]: '#404e4b', [FL.depot]: '#3b3e33', [FL.office]: '#453e35', [FL.yard]: '#504e47',
  [FL.utility]: '#3e423b', [FL.decon]: '#3f5054', [FL.helipad]: '#464749', [FL.cryo]: '#3c4c56', [FL.reactor]: '#453c33',
  [FL.quarantine]: '#33443a', [FL.vault]: '#383236', [FL.tarmac]: '#3e4044',
  [FL.grass]: '#5a6978', [FL.dirt]: '#4b5663', [FL.asphalt]: '#38404a', [FL.trench]: '#454c54',
};

const OUTSKIRTS_LABELS: MapLabel[] = [
  { t: 'OUTSKIRTS HIGHWAY', x: 48, y: 5.5, s: 15, color: '#e6e2d255' },
  { t: 'ROADBLOCK ALPHA', x: 48, y: 17.5, s: 14, color: '#ffb56b70' },
  { t: 'GUARDHOUSE', x: 29.5, y: 19.6, s: 11, color: '#e6e2d260' },
  { t: 'KILL ZONE 01', x: 48, y: 21.6, s: 13, color: '#ff986066' },
  { t: 'FORWARD LINE', x: 48, y: 29.5, s: 15, color: '#d8dee660' },
  { t: 'LOGGING TRAIL', x: 9, y: 22, s: 11, rot: -Math.PI / 2, color: '#d8c29860' },
  { t: 'LUMBER YARD', x: 19, y: 10, s: 12, color: '#d8c29868' },
  { t: 'PINE RIDGE', x: 72, y: 20, s: 11, rot: Math.PI / 2, color: '#9cf2bf60' },
  { t: 'RELAY BUNKER  A', x: 88, y: 25.6, s: 13, color: '#8fe2ff78' },
  { t: 'HELI LZ-02  B', x: 139, y: 18, s: 15, color: '#e6e2d262' },
  { t: 'STAGING HANGAR', x: 137, y: 45, s: 14, color: '#ffd28e68' },
  { t: 'FALLBACK TRENCH', x: 48, y: 45.2, s: 14, color: '#edc39675' },
  { t: 'TRENCH LINE EAST', x: 96, y: 45.2, s: 13, color: '#edc39670' },
  { t: 'CROSSROADS', x: 48, y: 54, s: 14, color: '#d8dee658' },
  { t: 'PUMP HOUSE', x: 15, y: 81.5, s: 12, color: '#ffb56b72' },
  { t: 'SOUTH HIGHWAY', x: 48, y: 78, s: 14, color: '#e6e2d252' },
  { t: 'MOTOR POOL', x: 80, y: 73, s: 14, color: '#edc39670' },
  { t: 'RAIL SIDING', x: 130, y: 74, s: 14, color: '#d8dee658' },
  { t: 'AMMO BUNKER', x: 17, y: 104, s: 13, color: '#d8c29872' },
  { t: 'TRIAGE CLINIC', x: 80, y: 105, s: 13, color: '#a6f0e475' },
  { t: 'AA-01 RIDGE  C', x: 132, y: 110, s: 14, color: '#ffb56b78' },
  { t: 'КПП-АЛЬФА', x: 48, y: 15.2, s: 11, color: 'rgba(186,58,52,0.34)' },
  { t: 'СЕКТОР-09', x: 48, y: 56.2, s: 12, color: 'rgba(186,58,52,0.28)' },
  { t: 'АНГАР-3', x: 137, y: 47.4, s: 12, color: 'rgba(186,58,52,0.32)' },
  { t: 'ПОСТ ПВО-01', x: 132, y: 112.2, s: 11, color: 'rgba(186,58,52,0.34)' },
];

function drawSovietStar(g: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, alpha = 0.24) {
  const innerR = outerR * 0.4;
  g.save();
  g.translate(cx, cy);
  g.globalAlpha = alpha;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fillStyle = '#a82d2d';
  g.fill();
  g.strokeStyle = '#d0a856';
  g.lineWidth = Math.max(1, outerR * 0.06);
  g.stroke();
  g.restore();
}

function drawHammerSickle(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, alpha = 0.24) {
  g.save();
  g.translate(cx, cy);
  g.globalAlpha = alpha;

  // Muted weathered crimson circular stencil pad
  g.fillStyle = '#8f2626';
  g.beginPath(); g.arc(0, 0, r * 1.12, 0, core.TAU); g.fill();
  g.strokeStyle = '#d2aa54';
  g.lineWidth = Math.max(1.4, r * 0.055);
  g.beginPath(); g.arc(0, 0, r * 1.12, 0, core.TAU); g.stroke();
  g.lineWidth = Math.max(0.9, r * 0.03);
  g.beginPath(); g.arc(0, 0, r * 0.98, 0, core.TAU); g.stroke();

  // Unified classic faded-gold silhouette in normalized space [-1, 1]
  g.scale(r * 0.78, r * 0.78);
  g.fillStyle = '#e0bc66';

  // Hammer handle + beveled head (angled diagonally from lower-right to upper-left)
  g.save();
  g.rotate(-Math.PI / 4);
  // Handle shaft
  g.beginPath();
  g.moveTo(-0.08, -0.52);
  g.lineTo(0.08, -0.52);
  g.lineTo(0.11, 0.88);
  g.lineTo(-0.11, 0.88);
  g.closePath();
  g.fill();
  // Classic tapered beveled hammerhead
  g.beginPath();
  g.moveTo(-0.46, -0.78);
  g.lineTo(0.24, -0.78);
  g.lineTo(0.42, -0.62);
  g.lineTo(0.24, -0.44);
  g.lineTo(-0.46, -0.44);
  g.closePath();
  g.fill();
  g.restore();

  // Sickle blade: true crescent tapering cleanly to a sharp tip above the hammer
  g.beginPath();
  g.moveTo(-0.56, 0.36);
  g.bezierCurveTo(-0.04, 0.72, 0.62, 0.56, 0.72, -0.02);
  g.bezierCurveTo(0.8, -0.52, 0.44, -0.84, -0.08, -0.88);
  g.bezierCurveTo(0.28, -0.68, 0.48, -0.36, 0.44, -0.02);
  g.bezierCurveTo(0.38, 0.36, -0.04, 0.48, -0.44, 0.24);
  g.closePath();
  g.fill();

  // Sickle handle (angled slightly down-left from the blade heel)
  g.save();
  g.translate(-0.5, 0.34);
  g.rotate(Math.PI * 0.72);
  g.beginPath();
  g.moveTo(-0.09, 0);
  g.lineTo(0.09, 0);
  g.lineTo(0.12, 0.42);
  g.quadraticCurveTo(0, 0.5, -0.12, 0.42);
  g.closePath();
  g.fill();
  g.restore();

  g.restore();
}

function drawOutskirtsSovietDecor(g: CanvasRenderingContext2D, T: number, x0: number, y0: number, x1: number, y1: number) {
  // Weathered crimson five-pointed stars painted on concrete/tarmac pads
  const stars: [number, number, number, number][] = [
    [48, 12.8, 34, 0.22],
    [139, 16, 54, 0.2],
    [132, 106, 40, 0.2],
  ];
  for (const [tx, ty, r, a] of stars) {
    const cx = tx * T, cy = ty * T;
    if (cx + r * 1.3 < x0 || cx - r * 1.3 > x1 || cy + r * 1.3 < y0 || cy - r * 1.3 > y1) continue;
    g.save();
    g.globalAlpha = a * 0.7;
    g.strokeStyle = '#d0a856';
    g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, r * 1.16, 0, core.TAU); g.stroke();
    g.restore();
    drawSovietStar(g, cx, cy, r, a);
  }
  // Weathered ground hammer & sickle emblems on key crossroads/hangar/fuel aprons
  const emblems: [number, number, number, number][] = [
    [48, 54, 48, 0.28],
    [137, 42, 44, 0.28],
    [48, 31, 38, 0.24],
    [88, 24, 36, 0.26],
  ];
  for (const [tx, ty, r, a] of emblems) {
    const cx = tx * T, cy = ty * T;
    if (cx + r * 1.4 < x0 || cx - r * 1.4 > x1 || cy + r * 1.4 < y0 || cy - r * 1.4 > y1) continue;
    drawHammerSickle(g, cx, cy, r, a);
  }
  // Faded crimson tactical warning bars along checkpoint & bunker approaches
  const bands: [number, number, number, number][] = [
    [38, 22.7, 20, 0.24],
    [38, 37.3, 20, 0.24],
    [122, 35.6, 30, 0.24],
    [38, 48.2, 20, 0.2],
  ];
  for (const [bx, by, bw, bh] of bands) {
    const rx = bx * T, ry = by * T, rw = bw * T, rh = bh * T;
    if (rx + rw < x0 || rx > x1 || ry + rh < y0 || ry > y1) continue;
    g.fillStyle = 'rgba(168,45,45,0.28)';
    g.fillRect(rx, ry, rw, rh);
    g.fillStyle = 'rgba(208,168,86,0.18)';
    g.fillRect(rx, ry + rh, rw, 2);
  }
}

function scuffPaint(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, seed: number) {
  const rnd = core.seeded(seed);
  g.save();
  for (let i = 0; i < 14; i++) {
    const a = rnd() * core.TAU;
    const dist = rnd() * r * 1.05;
    const x = cx + Math.cos(a) * dist;
    const y = cy + Math.sin(a) * dist;
    const rx = 4 + rnd() * r * 0.28;
    const ry = 2 + rnd() * r * 0.14;
    g.fillStyle = rnd() < 0.65 ? 'rgba(52,52,50,0.42)' : 'rgba(28,24,20,0.36)';
    core.ellipse(g, x, y, rx, ry, rnd() * Math.PI);
    g.fill();
  }
  g.restore();
}

function drawSiteSovietDecor(g: CanvasRenderingContext2D, T: number, x0: number, y0: number, x1: number, y1: number) {
  // Weathered oxidized crimson stars painted onto outer/industrial concrete pads (central atrium left untouched)
  const stars: [number, number, number, number, number][] = [
    [14.5, 57, 24, 0.15, 311],
    [83.5, 62, 24, 0.15, 317],
    [111, 9.5, 48, 0.14, 331],
    [144, 10.5, 44, 0.14, 347],
    [111, 63, 28, 0.15, 353],
  ];
  for (const [tx, ty, r, a, seed] of stars) {
    const cx = tx * T, cy = ty * T;
    if (cx + r * 1.3 < x0 || cx - r * 1.3 > x1 || cy + r * 1.3 < y0 || cy - r * 1.3 > y1) continue;
    g.save();
    g.globalAlpha = a * 0.58;
    g.strokeStyle = '#9e8450';
    g.lineWidth = 1.4;
    g.beginPath(); g.arc(cx, cy, r * 1.15, 0, core.TAU); g.stroke();
    g.restore();
    drawSovietStar(g, cx, cy, r, a);
    scuffPaint(g, cx, cy, r, seed);
  }
  // Faded ground hammer & sickle seals in utility/outer sectors (worn into the slab beneath grime & cracks)
  const emblems: [number, number, number, number, number][] = [
    [48, 66, 34, 0.16, 401],
    [111, 35.5, 30, 0.15, 409],
    [20.5, 109, 32, 0.16, 419],
    [144, 34, 28, 0.14, 421],
  ];
  for (const [tx, ty, r, a, seed] of emblems) {
    const cx = tx * T, cy = ty * T;
    if (cx + r * 1.4 < x0 || cx - r * 1.4 > x1 || cy + r * 1.4 < y0 || cy - r * 1.4 > y1) continue;
    drawHammerSickle(g, cx, cy, r, a);
    scuffPaint(g, cx, cy, r, seed);
  }
  // Chipped, worn crimson-rust threshold lines along industrial/containment corridors
  const bands: [number, number, number, number, number][] = [
    [18, 44.3, 60, 0.15, 501],
    [18, 47.55, 60, 0.15, 509],
    [41, 61.1, 14, 0.18, 521],
    [99, 51.9, 24, 0.16, 523],
    [26, 86.1, 45, 0.16, 541],
  ];
  for (const [bx, by, bw, bh, seed] of bands) {
    const rx = bx * T, ry = by * T, rw = bw * T, rh = bh * T;
    if (rx + rw < x0 || rx > x1 || ry + rh < y0 || ry > y1) continue;
    const rnd = core.seeded(seed);
    for (let sx = rx; sx < rx + rw; sx += 18) {
      if (rnd() < 0.22) continue;
      const segW = Math.min(14 + rnd() * 6, rx + rw - sx);
      g.fillStyle = 'rgba(118,38,34,' + (0.11 + rnd() * 0.08).toFixed(3) + ')';
      g.fillRect(sx, ry, segW, rh);
      g.fillStyle = 'rgba(162,132,78,' + (0.06 + rnd() * 0.06).toFixed(3) + ')';
      g.fillRect(sx, ry + rh, segW, 1.4);
    }
  }
}

const rgb = (r: number, g: number, b: number) => `rgb(${r | 0},${g | 0},${b | 0})`;

function stripes(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, a: number) {
  core.drawHazardStripes(g, x, y, w, h, `rgba(20,18,12,${a})`, `rgba(214,164,52,${a})`);
}

function block(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, top: string, side: string, lift = 5, r = 3) {
  g.fillStyle = 'rgba(0,0,0,0.42)'; core.rr(g, x + 3, y + 5, w, h, r); g.fill();
  g.fillStyle = side; core.rr(g, x, y, w, h, r); g.fill();
  g.fillStyle = top; core.rr(g, x, y, w, h - lift, r); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.09)'; g.fillRect(x + r, y + 1, Math.max(0, w - r * 2), 1.2);
}

function screen(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, glow: string) {
  g.fillStyle = '#0f1216'; g.fillRect(x, y, w, h);
  g.fillStyle = glow; g.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 1.5, y + 1.5, w - 3, 1);
}

export function createMapPainter(src: MapPainterSource, logo: { x: number; y: number; r: number }) {
  const T = TILE;
  const { W, H, tiles, ftype, props, cells } = src;
  const idx = (x: number, y: number) => y * W + x;
  const floorTile = (x: number, y: number) => {
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    return tx >= 0 && ty >= 0 && tx < W && ty < H && tiles[idx(tx, ty)] !== 1;
  };
  const inRoom = (x: number, y: number, f: number) => floorTile(x, y) && ftype[idx(Math.floor(x / T), Math.floor(y / T))] === f;

  const decor: Decor[] = [];
  const add = (x0: number, y0: number, x1: number, y1: number, draw: (g: CanvasRenderingContext2D) => void) => {
    decor.push({ x0, y0, x1, y1, draw });
  };
  const stain = (x: number, y: number, r: number, squash: number, rot: number, color: string) => {
    add(x - r, y - r, x + r, y + r, g => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; core.ellipse(g, x, y, r, r * squash, rot); g.fill();
    });
  };
  const crack = (x: number, y: number, len: number, rnd: () => number) => {
    const pts: number[] = [x, y];
    let a = rnd() * core.TAU, cx = x, cy = y;
    for (let i = 0; i < 5; i++) {
      a += (rnd() - 0.5) * 1.2;
      cx += Math.cos(a) * len / 5; cy += Math.sin(a) * len / 5;
      pts.push(cx, cy);
    }
    add(x - len, y - len, x + len, y + len, g => {
      g.strokeStyle = 'rgba(0,0,0,0.38)'; g.lineWidth = 1.1; g.lineCap = 'round';
      g.beginPath(); g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.04)';
      g.beginPath(); g.moveTo(pts[0] + 1, pts[1] + 1);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] + 1, pts[i + 1] + 1);
      g.stroke();
    });
  };
  const puddle = (x: number, y: number, r: number) => {
    add(x - r, y - r, x + r, y + r, g => {
      g.fillStyle = 'rgba(8,12,18,0.42)';
      core.ellipse(g, x, y, r, r * 0.55, 0.2); g.fill();
      g.strokeStyle = 'rgba(200,220,255,0.08)'; g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(x, y, r * 0.86, r * 0.45, 0.2, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
    });
  };
  const paintBox = (x: number, y: number, w: number, h: number, color: string) => {
    add(x, y, x + w, y + h, g => { g.fillStyle = color; g.fillRect(x, y, w, h); });
  };
  const drain = (x: number, y: number) => {
    add(x - 14, y - 14, x + 14, y + 14, g => {
      g.fillStyle = 'rgba(0,0,0,0.35)'; core.circle(g, x, y, 12); g.fill();
      g.fillStyle = '#2a2d31'; core.circle(g, x, y, 10); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.6)';
      for (let k = -6; k <= 6; k += 3) g.fillRect(x - 7, y + k - 0.7, 14, 1.4);
    });
  };
  const chevrons = (cx: number, cy: number, n: number, gap: number) => {
    add(cx - 40, cy - 4, cx + 40, cy + n * gap + 30, g => {
      g.fillStyle = 'rgba(214,164,52,0.24)';
      for (let k = 0; k < n; k++) {
        const y = cy + k * gap;
        g.beginPath(); g.moveTo(cx - 34, y); g.lineTo(cx, y + 18); g.lineTo(cx + 34, y); g.lineTo(cx + 34, y + 8); g.lineTo(cx, y + 26); g.lineTo(cx - 34, y + 8); g.closePath(); g.fill();
      }
    });
  };

  const rubble = (x: number, y: number, count: number, spread: number, rnd: () => number) => {
    const chunks: [number, number, number, number, number, string][] = [];
    for (let i = 0; i < count; i++) {
      const dx = (rnd() - 0.5) * spread, dy = (rnd() - 0.5) * spread;
      const w = 2 + rnd() * 5.5, h = 1.5 + rnd() * 4, rot = rnd() * Math.PI;
      const col = rnd() < 0.22 ? 'rgba(128,62,48,0.42)' : rnd() < 0.4 ? 'rgba(200,192,175,0.22)' : 'rgba(54,52,48,0.55)';
      chunks.push([x + dx, y + dy, w, h, rot, col]);
    }
    const pad = spread * 0.6 + 8;
    add(x - pad, y - pad, x + pad, y + pad, g => {
      for (const [cx, cy, w, h, rot, col] of chunks) {
        g.save();
        g.translate(cx, cy);
        g.rotate(rot);
        g.fillStyle = 'rgba(0,0,0,0.34)';
        g.fillRect(-w / 2 + 1, -h / 2 + 1.2, w, h);
        g.fillStyle = col;
        g.fillRect(-w / 2, -h / 2, w, h);
        g.restore();
      }
    });
  };

  (() => {
    const rnd = core.seeded(109);
    for (let i = 0; i < W * H * 0.14; i++) {
      const x = rnd() * W * T, y = rnd() * H * T;
      if (!floorTile(x, y)) continue;
      const roll = rnd();
      const tint = roll < 0.28
        ? 'rgba(72,26,20,0.20)'
        : roll < 0.5
          ? 'rgba(38,28,18,0.22)'
          : 'rgba(0,0,0,0.18)';
      stain(x, y, 12 + rnd() * 48, 0.45 + rnd() * 0.55, rnd() * 3, tint);
    }
    for (let i = 0; i < H * 2.4 + 40; i++) {
      const x = rnd() * W * T, y = rnd() * H * T;
      if (floorTile(x, y)) crack(x, y, 22 + rnd() * 58, rnd);
    }
    for (let i = 0; i < 65; i++) {
      const x = rnd() * W * T, y = rnd() * H * T;
      if (floorTile(x, y)) rubble(x, y, 3 + ((rnd() * 6) | 0), 20 + rnd() * 30, rnd);
    }
    for (let i = 0; i < 24; i++) {
      const x = rnd() * W * T, y = rnd() * H * T;
      if (floorTile(x, y)) puddle(x, y, 14 + rnd() * 24);
    }
    add(44 * T, 7 * T, 52 * T, 8 * T, g => {
      g.fillStyle = 'rgba(230,230,220,0.2)';
      for (let x = 44 * T + 6; x < 52 * T - 4; x += 16) g.fillRect(x, 7 * T + 4, 8, T - 8);
    });
    for (const x of [35, 39, 56, 60]) paintBox(x * T, 1 * T + 6, 2, 2 * T, 'rgba(230,230,220,0.16)');
    add(44 * T, 1 * T, 52 * T, 1 * T + 10, g => stripes(g, 44 * T, 1 * T, 8 * T, 10, 0.5));
    for (let i = 0; i < 7; i++) puddle((35 + rnd() * 26) * T, (1.5 + rnd() * 5) * T, 18 + rnd() * 26);
    add(44 * T, 8 * T, 52 * T, 10.5 * T, g => {
      g.fillStyle = 'rgba(14,16,20,0.55)'; g.fillRect(44 * T + 4, 8 * T + 4, 8 * T - 8, 2.2 * T);
      g.fillStyle = 'rgba(255,255,255,0.03)';
      for (let x = 44 * T + 8; x < 52 * T - 8; x += 6) g.fillRect(x, 8 * T + 8, 2, 2 * T - 6);
    });
    add(36 * T, 9 * T, 60 * T, 19 * T, g => {
      const gr = g.createLinearGradient(36 * T, 9 * T, 60 * T, 19 * T);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.035)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.06)');
      gr.addColorStop(0.55, 'rgba(255,255,255,0.035)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(36 * T, 9 * T, 24 * T, 10 * T);
    });
    for (const [x0, x1] of [[3, 21], [75, 93]]) {
      add(x0 * T, 3 * T, x1 * T, 15 * T, g => {
        g.fillStyle = 'rgba(214,164,52,0.3)';
        g.fillRect(x0 * T + 8, 7 * T, (x1 - x0) * T - 16, 3);
        g.fillStyle = 'rgba(230,230,220,0.14)';
        for (let x = x0 + 1; x < x1 - 1; x += 4) g.fillRect(x * T, 7.6 * T, 2, 6 * T);
      });
      add(x0 * T, 3 * T, x1 * T, 3 * T + 12, g => stripes(g, x0 * T + 4, 3 * T + 2, (x1 - x0) * T - 8, 10, 0.55));
      for (let i = 0; i < 9; i++) stain((x0 + 1 + rnd() * (x1 - x0 - 2)) * T, (4 + rnd() * 10) * T, 8 + rnd() * 18, 0.6, rnd() * 3, 'rgba(6,6,4,0.45)');
      for (let i = 0; i < 4; i++) {
        const sx = (x0 + 3 + rnd() * (x1 - x0 - 6)) * T, sy = (6 + rnd() * 6) * T, a = rnd() * 3, r = 70 + rnd() * 90;
        add(sx - r, sy - r, sx + r, sy + r, g => {
          g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 5;
          for (const o of [-14, 14]) { g.beginPath(); g.arc(sx, sy, r + o, a, a + 1.1); g.stroke(); }
        });
      }
    }
    add(logo.x - 130, logo.y - 130, logo.x + 130, logo.y + 130, g => {
      g.fillStyle = '#a6b5c009'; core.circle(g, logo.x, logo.y, 117); g.fill();
      g.strokeStyle = '#bec5cb32'; g.lineWidth = 3;
      core.circle(g, logo.x, logo.y, 118); g.stroke();
      g.strokeStyle = '#13171e88'; g.lineWidth = 2;
      core.circle(g, logo.x, logo.y, 124); g.stroke();
      g.fillStyle = '#d6aa645c';
      for (let i = 0; i < 8; i++) {
        g.save(); g.translate(logo.x, logo.y); g.rotate(i * Math.PI / 4);
        g.fillRect(111, -2, 15, 4); g.restore();
      }
    });
    add(18 * T, 35 * T, 31 * T, 43 * T, g => { g.fillStyle = 'rgba(80,200,170,0.22)'; g.fillRect(18 * T + 6, 42 * T + 20, 13 * T - 12, 3); });
    add(65 * T, 22 * T, 78 * T, 32 * T, g => { g.fillStyle = 'rgba(90,170,255,0.2)'; g.fillRect(65 * T + 6, 31 * T + 20, 13 * T - 12, 3); });
    add(80 * T, 29 * T, 93 * T, 43 * T, g => {
      g.fillStyle = 'rgba(0,0,0,0.3)';
      for (const x of [84, 88]) g.fillRect(x * T + 10, 30 * T, 12, 12 * T);
      g.fillStyle = 'rgba(255,190,90,0.08)';
      for (const x of [84, 88]) for (let y = 30 * T + 8; y < 42 * T; y += 24) g.fillRect(x * T + 11, y, 10, 2);
    });
    add(6 * T, 44 * T, 90 * T, 48 * T, g => {
      g.fillStyle = 'rgba(214,164,52,0.35)';
      g.fillRect(6 * T + 6, 44 * T + 5, 84 * T - 12, 3);
      g.fillRect(6 * T + 6, 48 * T - 8, 84 * T - 12, 3);
    });
    chevrons(48 * T, 37.6 * T, 4, 40);
    for (const c of cells) {
      add(c.door[0] * T - 16, (c.doorRow - 1) * T + 14, c.door[1] * T + T + 16, c.doorRow * T, g => stripes(g, c.door[0] * T - 16, (c.doorRow - 1) * T + 14, 2 * T + 32, 18, 0.55));
      drain(c.x, c.y + 1.5 * T);
    }
    for (let i = 0; i < 12; i++) {
      const x = (26 + rnd() * 8) * T, y = (50 + rnd() * 7) * T, r = 6 + rnd() * 18;
      stain(x, y, r, 0.6, rnd() * 3, `rgba(${70 + rnd() * 30},${30 + rnd() * 10},20,0.32)`);
    }
    for (let i = 0; i < 30; i++) {
      const x = (61 + rnd() * 10) * T, y = (49 + rnd() * 9) * T, r = 10 + rnd() * 34;
      add(x - r, y - r, x + r, y + r, g => {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(16,10,6,0.75)'); gr.addColorStop(0.7, 'rgba(30,18,10,0.4)'); gr.addColorStop(1, 'rgba(30,18,10,0)');
        g.fillStyle = gr; core.circle(g, x, y, r); g.fill();
      });
    }
    for (const x of [8, 84]) add(x * T, 15 * T, (x + 4) * T, 15 * T + 10, g => stripes(g, x * T, 15 * T, 4 * T, 10, 0.5));
    for (const x of [11, 81]) {
      add(x * T, 48 * T, (x + 5) * T, 48 * T + 10, g => stripes(g, x * T, 48 * T, 5 * T, 10, 0.68));
      chevrons((x + 2.5) * T, 48.65 * T, 2, 31);
    }
    for (const x of [37, 56]) {
      add(x * T, 48 * T, (x + 3) * T, 48 * T + 8, g => stripes(g, x * T, 48 * T, 3 * T, 8, 0.58));
      add(x * T, 59 * T - 8, (x + 3) * T, 59 * T, g => stripes(g, x * T, 59 * T - 8, 3 * T, 8, 0.58));
    }
    for (const [x, y] of [[7, 57], [17, 55]]) {
      add(x * T - 7, y * T - 7, (x + 4) * T + 7, (y + 4) * T + 9, g => {
        g.strokeStyle = '#d2a16875'; g.lineWidth = 2;
        g.strokeRect(x * T - 6, y * T - 6, 4 * T + 12, 4 * T + 12);
      });
      puddle((x + 4.4) * T, (y + 3.6) * T, 35);
    }
    for (const [x, y, w] of [[24, 59, 13], [59, 65, 14]]) {
      paintBox(x * T + 3, y * T + 6, w * T - 6, 2, '#c096545e');
      paintBox(x * T + 3, (y + 5) * T - 8, w * T - 6, 2, '#c096545e');
    }
    add(45.5 * T, 63 * T, 50.5 * T, 69 * T, g => {
      const x = 45.5 * T, y = 63 * T, w = 5 * T, h = 6 * T;
      g.fillStyle = '#172b38a8'; g.fillRect(x, y, w, h);
      g.fillStyle = '#101a25a0';
      for (let dy = 16; dy < h - 12; dy += 8) g.fillRect(x + 10, y + dy, w - 20, 2);
      g.strokeStyle = '#9ad4d990'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      stripes(g, x + 8, y + 3, w - 16, 9, 0.64);
      stripes(g, x + 8, y + h - 12, w - 16, 9, 0.64);
    });
    drain(48 * T, 66 * T);
    add(81.5 * T, 57 * T, 85.5 * T, 70 * T, g => {
      const y = 57 * T, h = 13 * T;
      for (const x of [82.3 * T, 84.7 * T]) {
        g.fillStyle = '#23241f'; g.fillRect(x - 3, y, 6, h);
        g.fillStyle = '#8c8e7d'; g.fillRect(x, y, 1.5, h);
      }
      g.fillStyle = '#1c201b7a';
      for (let dy = 12; dy < h - 12; dy += 22) g.fillRect(82 * T, y + dy, 3 * T, 3);
      stripes(g, 82 * T, y + h - 8, 3 * T, 8, 0.7);
    });
    // East helipad deck markings and H-01 landing circle
    add(98 * T, 3 * T, 124 * T, 17 * T, g => {
      const cx = 111 * T, cy = 9.5 * T;
      stripes(g, 99 * T, 3 * T + 4, 24 * T, 9, 0.48);
      g.strokeStyle = 'rgba(235,205,110,0.28)'; g.lineWidth = 4;
      core.circle(g, cx, cy, 4.1 * T); g.stroke();
      g.strokeStyle = 'rgba(235,235,225,0.22)'; g.lineWidth = 2;
      g.setLineDash([12, 10]);
      core.circle(g, cx, cy, 4.6 * T); g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(235,205,110,0.24)';
      g.fillRect(cx - 42, cy - 52, 16, 104);
      g.fillRect(cx + 26, cy - 52, 16, 104);
      g.fillRect(cx - 26, cy - 9, 52, 18);
    });
    for (let i = 0; i < 4; i++) puddle((101 + rnd() * 20) * T, (4.5 + rnd() * 10) * T, 16 + rnd() * 22);
    // Cryo annex floor coolant lines and entry strips
    add(98 * T, 23 * T, 124 * T, 43 * T, g => {
      g.fillStyle = 'rgba(110,210,255,0.16)';
      g.fillRect(99 * T, 23 * T + 18, 24 * T, 3);
      g.fillRect(99 * T, 42 * T + 10, 24 * T, 3);
      g.fillStyle = 'rgba(130,220,255,0.12)';
      g.fillRect(108 * T, 29 * T, 6 * T, 5 * T);
      g.strokeStyle = 'rgba(130,220,255,0.28)'; g.lineWidth = 2;
      g.strokeRect(108 * T, 29 * T, 6 * T, 5 * T);
    });
    // Reactor core hazard borders around turbines
    for (const [tx, ty] of [[103, 56], [115, 56]]) {
      add(tx * T - 8, ty * T - 8, (tx + 4) * T + 8, (ty + 4) * T + 10, g => {
        g.strokeStyle = 'rgba(245,175,80,0.52)'; g.lineWidth = 2;
        g.strokeRect(tx * T - 6, ty * T - 6, 4 * T + 12, 4 * T + 12);
      });
      puddle((tx + 2) * T, (ty + 4.7) * T, 26);
    }
    add(98 * T, 51 * T, 124 * T, 74 * T, g => {
      stripes(g, 99 * T, 51 * T + 4, 24 * T, 8, 0.45);
      stripes(g, 99 * T, 73 * T + 20, 24 * T, 8, 0.45);
    });
    // Sub-level transit twin rail tracks (matching Transfer Dock craft)
    add(26 * T, 86 * T, 71 * T, 93 * T, g => {
      const x = 26 * T, w = 45 * T;
      g.fillStyle = 'rgba(10,12,16,0.48)'; g.fillRect(x, 87 * T, w, 4 * T);
      g.fillStyle = '#25282c';
      for (let tx = x + 6; tx < x + w - 6; tx += 18) g.fillRect(tx, 87.2 * T, 5, 3.6 * T);
      for (const ry of [87.8 * T, 90.2 * T]) {
        g.fillStyle = '#191d22'; g.fillRect(x, ry - 3, w, 6);
        g.fillStyle = '#8b95a0'; g.fillRect(x, ry - 1, w, 2);
      }
      g.fillStyle = 'rgba(230,185,75,0.45)'; g.fillRect(x, 86.7 * T, w, 3);
    });
    // Lower freight bay lanes and safety border
    add(76 * T, 79 * T, 123 * T, 93 * T, g => {
      stripes(g, 76 * T + 6, 78 * T + 4, 46 * T, 8, 0.48);
      g.fillStyle = 'rgba(214,164,52,0.22)';
      g.fillRect(77 * T, 86 * T, 44 * T, 2.5);
    });
    // Far-east AA Bastion H-02 tarmac and taxi lines
    add(129 * T, 3 * T, 159 * T, 19 * T, g => {
      const cx = 144 * T, cy = 10.5 * T;
      stripes(g, 129 * T, 3 * T + 4, 29 * T, 8, 0.46);
      g.fillStyle = 'rgba(235,205,110,0.2)';
      g.fillRect(128 * T, 9.5 * T - 2, 10 * T, 4);
      g.strokeStyle = 'rgba(235,205,110,0.26)'; g.lineWidth = 3.5;
      core.circle(g, cx, cy, 4 * T); g.stroke();
      g.fillStyle = 'rgba(235,205,110,0.22)';
      g.fillRect(cx - 38, cy - 46, 14, 92);
      g.fillRect(cx + 24, cy - 46, 14, 92);
      g.fillRect(cx - 24, cy - 8, 48, 16);
    });
    for (let i = 0; i < 4; i++) puddle((131 + rnd() * 25) * T, (5 + rnd() * 12) * T, 16 + rnd() * 22);
    // Bio-containment wing floor markings & range lanes
    add(129 * T, 25 * T, 159 * T, 45 * T, g => {
      g.fillStyle = 'rgba(90,220,150,0.16)';
      g.fillRect(130 * T, 30 * T, 28 * T, 3);
      g.fillRect(130 * T, 38 * T, 28 * T, 3);
      g.strokeStyle = 'rgba(90,220,150,0.22)'; g.lineWidth = 2;
      g.strokeRect(130 * T, 30 * T, 28 * T, 8 * T);
    });
    // HV Substation geothermal cooling pool and hazard outline
    add(130 * T, 59 * T, 158 * T, 65 * T, g => {
      g.fillStyle = 'rgba(18,32,42,0.45)'; g.fillRect(138 * T, 58.5 * T, 12 * T, 4.5 * T);
      g.strokeStyle = 'rgba(240,175,70,0.45)'; g.lineWidth = 2;
      g.strokeRect(138 * T, 58.5 * T, 12 * T, 4.5 * T);
    });
    for (const [tx, ty] of [[131, 53], [142, 53], [153, 53]]) {
      add(tx * T - 6, ty * T - 6, (tx + 3) * T + 6, (ty + 3) * T + 6, g => {
        stripes(g, tx * T - 4, (ty + 3) * T + 2, 3 * T + 8, 6, 0.56);
      });
    }
    // Vault Sector 9 gold-bronze seal lines & threshold stripes
    add(6 * T, 99 * T, 35 * T, 117 * T, g => {
      stripes(g, 10.5 * T, 98 * T + 2, 5 * T, 8, 0.6);
      stripes(g, 28.5 * T, 98 * T + 2, 5 * T, 8, 0.6);
      g.strokeStyle = 'rgba(218,186,120,0.24)'; g.lineWidth = 2;
      g.strokeRect(7 * T, 100 * T, 28 * T, 17 * T);
    });
    // Rail Maintenance yard twin inspection tracks
    add(41 * T, 110 * T, 91 * T, 117 * T, g => {
      const x = 41 * T, w = 50 * T;
      g.fillStyle = 'rgba(10,12,16,0.52)'; g.fillRect(x, 111 * T, w, 4 * T);
      g.fillStyle = '#262a2e';
      for (let tx = x + 8; tx < x + w - 8; tx += 18) g.fillRect(tx, 111.2 * T, 5, 3.6 * T);
      for (const ry of [111.8 * T, 114.2 * T]) {
        g.fillStyle = '#191d22'; g.fillRect(x, ry - 3, w, 6);
        g.fillStyle = '#8b95a0'; g.fillRect(x, ry - 1, w, 2);
      }
      g.fillStyle = 'rgba(230,185,75,0.42)'; g.fillRect(x, 110.7 * T, w, 3);
    });
    // Emergency Shelter zone divider & triage lanes
    add(97 * T, 99 * T, 159 * T, 117 * T, g => {
      g.fillStyle = 'rgba(85,215,190,0.2)';
      g.fillRect(125.7 * T, 99 * T, 5, 18 * T);
      g.fillStyle = 'rgba(120,230,200,0.16)';
      g.fillRect(128 * T, 107 * T, 30 * T, 3);
    });
  })();

  let logoStamp: HTMLCanvasElement | null = null;
  const topPatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();
  let topTexture: HTMLCanvasElement | null = null;

  function topPattern(g: CanvasRenderingContext2D) {
    if (topPatterns.has(g)) return topPatterns.get(g) ?? null;
    if (!topTexture) {
      topTexture = document.createElement('canvas');
      topTexture.width = topTexture.height = 64;
      const t = core.canvasContext(topTexture);
      t.strokeStyle = 'rgba(255,255,255,0.03)'; t.lineWidth = 1;
      for (let k = -64; k < 128; k += 8) { t.beginPath(); t.moveTo(k, 64); t.lineTo(k + 64, 0); t.stroke(); }
      const rnd = core.seeded(7);
      for (let i = 0; i < 90; i++) { t.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.03)'; t.fillRect(rnd() * 64, rnd() * 64, 1.5, 1.5); }
    }
    const pattern = g.createPattern(topTexture, 'repeat');
    topPatterns.set(g, pattern);
    return pattern;
  }

  function paintTile(g: CanvasRenderingContext2D, x: number, y: number, f: number) {
    const px = x * T, py = y * T, n = hash(x, y), v = n * 6 - 3;
    if (f === FL.concrete) {
      const tone = 54 + hash(x >> 1, y >> 1, 2) * 9 + v * 0.5;
      g.fillStyle = rgb(tone, tone + 3, tone + 8); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.32)';
      if (!(x & 1)) g.fillRect(px, py, 1, T);
      if (!(y & 1)) g.fillRect(px, py, T, 1);
      g.fillStyle = 'rgba(255,255,255,0.04)';
      if (x & 1) g.fillRect(px + T - 1, py, 1, T);
      if (y & 1) g.fillRect(px, py + T - 1, T, 1);
    } else if (f === FL.grate) {
      g.fillStyle = rgb(44 + v, 48 + v, 54 + v); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.42)';
      for (let k = 4; k < T - 3; k += 5) g.fillRect(px + 3, py + k, T - 6, 2.4);
      g.fillStyle = 'rgba(255,255,255,0.05)';
      for (let k = 6.4; k < T - 3; k += 5) g.fillRect(px + 3, py + k, T - 6, 0.8);
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(px, py, T, 1.5); g.fillRect(px, py, 1.5, T);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      for (const [bx, by] of [[3, 3], [T - 5, 3], [3, T - 5], [T - 5, T - 5]]) g.fillRect(px + bx, py + by, 2, 2);
    } else if (f === FL.lobby) {
      const b = ((x + y) & 1 ? 72 : 62) + v * 0.4;
      g.fillStyle = rgb(b, b + 2, b + 6); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(px, py, T, 1); g.fillRect(px, py, 1, T);
      g.fillStyle = 'rgba(255,255,255,0.045)';
      g.beginPath(); g.moveTo(px + 1, py + T); g.lineTo(px + 11, py + T); g.lineTo(px + T, py + 11); g.lineTo(px + T, py + 1); g.closePath(); g.fill();
    } else if (f === FL.lab) {
      g.fillStyle = rgb(76 + v * 0.5, 82 + v * 0.5, 92 + v * 0.5); g.fillRect(px, py, T, T);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const k = hash(x * 2 + i, y * 2 + j, 7);
        if (k < 0.18) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(px + i * 16, py + j * 16, 16, 16); }
        else if (k > 0.9) { g.fillStyle = 'rgba(0,10,30,0.07)'; g.fillRect(px + i * 16, py + j * 16, 16, 16); }
      }
      g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(px, py, T, 1); g.fillRect(px, py, 1, T);
      g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(px + 16, py, 1, T); g.fillRect(px, py + 16, T, 1);
    } else if (f === FL.cell) {
      const b = 54 + v;
      g.fillStyle = rgb(b + 3, b + 1, b - 1); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.2)';
      if (x % 3 === 0) g.fillRect(px, py, 1, T);
      if (y % 3 === 0) g.fillRect(px, py, T, 1);
    } else if (f === FL.rot) {
      const b = 44 + v;
      g.fillStyle = rgb(b + 6, b + 1, b - 4); g.fillRect(px, py, T, T);
      if (n < 0.5) {
        g.fillStyle = 'rgba(20,12,6,0.3)';
        core.ellipse(g, px + hash(x, y, 5) * T, py + hash(x, y, 6) * T, 6 + n * 18, 4 + n * 10, n * 6); g.fill();
      }
    } else if (f === FL.server) {
      g.fillStyle = rgb(34 + v * 0.5, 39 + v * 0.5, 48 + v * 0.5); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(px, py, T, 1.5); g.fillRect(px, py, 1.5, T);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(px + 1.5, py + 1.5, T - 3, 1);
      if (hash(x, y, 8) < 0.35) {
        g.fillStyle = 'rgba(0,0,0,0.45)';
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) g.fillRect(px + 5 + i * 4, py + 5 + j * 4, 2, 2);
      } else {
        g.fillStyle = 'rgba(255,255,255,0.08)';
        for (const [bx, by] of [[4, 4], [T - 6, 4], [4, T - 6], [T - 6, T - 6]]) g.fillRect(px + bx, py + by, 2, 2);
      }
    } else if (f === FL.med) {
      const b = 92 + v * 0.4;
      g.fillStyle = rgb(b - 4, b + 4, b + 2); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,30,25,0.14)';
      g.fillRect(px, py, T, 1); g.fillRect(px, py, 1, T); g.fillRect(px + 16, py, 1, T); g.fillRect(px, py + 16, T, 1);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(px + 2, py + 2, 12, 2);
    } else if (f === FL.depot) {
      const tone = 58 + hash(x >> 2, y >> 2, 9) * 6 + v * 0.6;
      g.fillStyle = rgb(tone, tone + 5, tone + 2); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      if (x % 4 === 0) g.fillRect(px, py, 1, T);
      if (y % 4 === 0) g.fillRect(px, py, T, 1);
      if (n < 0.3) {
        g.fillStyle = 'rgba(0,0,0,0.06)';
        core.ellipse(g, px + 16, py + 16, 14, 9, n * 9); g.fill();
      }
    } else if (f === FL.office) {
      const alt = (x + y) & 1, b = 50 + v * 0.4 + alt * 2;
      g.fillStyle = rgb(b, b + 4, b + 14); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.12)';
      for (let k = 2; k < T; k += 4) alt ? g.fillRect(px, py + k, T, 1) : g.fillRect(px + k, py, 1, T);
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(px, py, T, 1); g.fillRect(px, py, 1, T);
    } else if (f === FL.utility || f === FL.decon) {
      g.fillStyle = f === FL.utility ? rgb(58 + v, 63 + v, 60 + v) : rgb(67 + v, 83 + v, 89 + v);
      g.fillRect(px, py, T, T);
      g.fillStyle = '#10182065'; g.fillRect(px, py, T, 1.5); g.fillRect(px, py, 1.5, T);
      g.fillStyle = '#e1f5f514'; g.fillRect(px + 2, py + 2, T - 4, 1);
      if (f === FL.utility) {
        g.fillStyle = '#242d30';
        for (const bx of [4, T - 6]) for (const by of [4, T - 6]) g.fillRect(px + bx, py + by, 2, 2);
      }
    } else if (f === FL.helipad) {
      const b = 46 + v * 0.6;
      g.fillStyle = rgb(b, b + 2, b + 5); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      if (x % 4 === 0) g.fillRect(px, py, 1, T);
      if (y % 4 === 0) g.fillRect(px, py, T, 1);
      g.fillStyle = 'rgba(255,255,255,0.03)';
      for (let k = 0; k < 4; k++) g.fillRect(px + hash(x, y, 70 + k) * T, py + hash(x, y, 80 + k) * T, 1.5, 1.5);
    } else if (f === FL.cryo) {
      const b = 74 + v * 0.4;
      g.fillStyle = rgb(b - 10, b + 4, b + 16); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(10,28,44,0.24)'; g.fillRect(px, py, T, 1); g.fillRect(px, py, 1, T);
      g.fillStyle = 'rgba(180,235,255,0.08)'; g.fillRect(px + 2, py + 2, T - 4, 1.2);
      if (((x + y) & 1) === 0) { g.fillStyle = 'rgba(140,220,255,0.04)'; g.fillRect(px + 4, py + 4, T - 8, T - 8); }
    } else if (f === FL.reactor) {
      const tone = 50 + hash(x >> 1, y >> 1, 19) * 7 + v * 0.5;
      g.fillStyle = rgb(tone + 3, tone, tone - 4); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(px, py, T, 1.5); g.fillRect(px, py, 1.5, T);
      g.fillStyle = 'rgba(255,190,100,0.04)'; g.fillRect(px + 2, py + 2, T - 4, 1);
      g.fillStyle = '#25221e';
      for (const [bx, by] of [[4, 4], [T - 6, 4], [4, T - 6], [T - 6, T - 6]]) g.fillRect(px + bx, py + by, 2, 2);
    } else if (f === FL.quarantine) {
      const b = 62 + v * 0.45;
      g.fillStyle = rgb(b - 10, b + 8, b); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(6,24,16,0.22)';
      g.fillRect(px, py, T, 1); g.fillRect(px, py, 1, T); g.fillRect(px + 16, py, 1, T); g.fillRect(px, py + 16, T, 1);
      g.fillStyle = 'rgba(160,245,195,0.06)'; g.fillRect(px + 2, py + 2, 12, 2);
    } else if (f === FL.vault) {
      const alt = ((x >> 1) + (y >> 1)) & 1;
      const b = 44 + v * 0.45 + alt * 3;
      g.fillStyle = rgb(b + 2, b, b + 4); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(px, py, T, 1.4); g.fillRect(px, py, 1.4, T);
      g.fillStyle = 'rgba(218,186,120,0.05)'; g.fillRect(px + 2, py + 2, T - 4, 1);
      g.fillStyle = '#222026';
      for (const [bx, by] of [[4, 4], [T - 6, 4], [4, T - 6], [T - 6, T - 6]]) g.fillRect(px + bx, py + by, 2, 2);
    } else if (f === FL.tarmac) {
      const b = 45 + v * 0.6;
      g.fillStyle = rgb(b, b + 3, b + 6); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(0,0,0,0.24)';
      if (x % 4 === 0) g.fillRect(px, py, 1, T);
      if (y % 4 === 0) g.fillRect(px, py, T, 1);
      if (n < 0.25) { g.fillStyle = 'rgba(0,0,0,0.08)'; core.ellipse(g, px + 16, py + 16, 12, 7, n * 6); g.fill(); }
    } else if (f === FL.grass) {
      // Wind-swept snowdrifts & frosted ground
      const b = 98 + v * 1.1;
      g.fillStyle = rgb(b - 4, b + 6, b + 18); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(220,235,248,0.22)';
      for (let k = 0; k < 3; k++) g.fillRect(px + hash(x, y, 70 + k) * (T - 10), py + hash(x, y, 80 + k) * (T - 3), 8 + hash(x, y, 85 + k) * 6, 2.5);
      g.fillStyle = 'rgba(48,62,78,0.16)';
      for (let k = 0; k < 2; k++) g.fillRect(px + hash(x, y, 90 + k) * (T - 4), py + hash(x, y, 100 + k) * (T - 2), 4, 1.8);
    } else if (f === FL.dirt) {
      // Packed slushy snow tracks & exposed dark gravel
      const b = 74 + v * 0.9;
      g.fillStyle = rgb(b - 2, b + 4, b + 12); g.fillRect(px, py, T, T);
      if (n < 0.5) {
        g.fillStyle = 'rgba(42,50,58,0.18)';
        g.fillRect(px + hash(x, y, 11) * 20, py + hash(x, y, 12) * 24, 6 + hash(x, y, 13) * 6, 2);
      }
      g.fillStyle = 'rgba(210,226,240,0.16)';
      for (let k = 0; k < 3; k++) g.fillRect(px + hash(x, y, 110 + k) * T, py + hash(x, y, 120 + k) * T, 3, 1.6);
    } else if (f === FL.asphalt) {
      // Frosted dark wet highway asphalt with wind-blown snow streaks
      const b = 44 + v * 0.65;
      g.fillStyle = rgb(b - 2, b + 4, b + 12); g.fillRect(px, py, T, T);
      if (n < 0.35) { g.fillStyle = 'rgba(205,222,238,0.11)'; g.fillRect(px + hash(x, y, 15) * 14, py + hash(x, y, 16) * 26, 12, 2); }
      // Dashed yellow highway centerline on x=47/48
      if (x === 47 && y % 3 !== 0) { g.fillStyle = 'rgba(218,176,68,0.42)'; g.fillRect(px + T - 2, py + 2, 4, T - 4); }
      // Faded white shoulder stripes
      if (x === 38) { g.fillStyle = 'rgba(220,226,232,0.22)'; g.fillRect(px + 2, py, 2, T); }
      if (x === 57) { g.fillStyle = 'rgba(220,226,232,0.22)'; g.fillRect(px + T - 4, py, 2, T); }
      if (n < 0.2) { g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(px + 4, py + 6, T - 8, 2); }
    } else if (f === FL.trench) {
      const b = 60 + v * 0.7;
      g.fillStyle = rgb(b - 2, b + 3, b + 9); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(214,228,242,0.12)'; g.fillRect(px + 2, py + 2, T - 4, 2);
      // Reinforced timber duckboard planks
      g.fillStyle = 'rgba(30,24,18,0.34)';
      for (let sy = 4; sy < T; sy += 8) g.fillRect(px + 1, py + sy, T - 2, 1.5);
      g.fillStyle = 'rgba(155,134,104,0.09)';
      for (let sy = 1; sy < T; sy += 8) g.fillRect(px + 2, py + sy, T - 4, 2);
    } else {
      const b = 42 + v;
      g.fillStyle = rgb(b, b + 1, b + 3); g.fillRect(px, py, T, T);
      g.fillStyle = 'rgba(255,255,255,0.035)';
      for (let k = 0; k < 6; k++) g.fillRect(px + hash(x, y, 50 + k) * T, py + hash(x, y, 60 + k) * T, 1.5, 1.5);
    }
    for (let k = 0; k < 4; k++) {
      const a = hash(x, y, 20 + k), b = hash(x, y, 30 + k);
      g.fillStyle = hash(x, y, 40 + k) < 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.045)';
      g.fillRect(px + a * T, py + b * T, 1 + a * 2, 1 + b * 2);
    }
    // Subtle grime, rust patina & worn tile corners for indoor Site-109 tiles
    if (f !== FL.grass && f !== FL.dirt && f !== FL.asphalt && f !== FL.trench) {
      g.fillStyle = 'rgba(24,18,14,0.10)';
      g.fillRect(px, py, T, T);
      const wn = hash(x, y, 63);
      if (wn < 0.18) {
        g.fillStyle = wn < 0.08 ? 'rgba(82,34,28,0.11)' : 'rgba(18,14,12,0.14)';
        core.ellipse(g, px + 6 + hash(x, y, 64) * 20, py + 6 + hash(x, y, 65) * 20, 6 + wn * 24, 3 + wn * 14, wn * 5);
        g.fill();
      }
      if (hash(x, y, 66) < 0.11) {
        g.fillStyle = 'rgba(8,8,8,0.28)';
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + 4 + hash(x, y, 67) * 4, py);
        g.lineTo(px, py + 4 + hash(x, y, 68) * 4);
        g.closePath();
        g.fill();
      }
    }
  }

  const fixtureColor = (floor: number) =>
    floor === FL.cryo || floor === FL.lab || floor === FL.server ? '#86ceff'
    : floor === FL.decon || floor === FL.med || floor === FL.quarantine ? '#7ff8cd' : '#ffc283';

  function paintOcclusion(g: CanvasRenderingContext2D, x: number, y: number) {
    const px = x * T, py = y * T;
    for (const [ox, oy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (src.tileAt(x + ox, y + oy) !== 1) continue;
      const reach = oy === -1 ? 22 : 14;
      const gr = oy === -1 ? g.createLinearGradient(0, py, 0, py + reach)
        : oy === 1 ? g.createLinearGradient(0, py + T, 0, py + T - reach)
        : ox === -1 ? g.createLinearGradient(px, 0, px + reach, 0)
        : g.createLinearGradient(px + T, 0, px + T - reach, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(px, py, T, T);
    }
    const k = hash(x, y - 1, 11);
    if (k >= .1 && k < .16 && src.tileAt(x, y - 1) === 1) {
      const color = fixtureColor(ftype[idx(x, y)]);
      const pool = g.createRadialGradient(px + T / 2, py, 2, px + T / 2, py, T / 2);
      pool.addColorStop(0, color + '77');
      pool.addColorStop(1, color + '00');
      g.save();
      g.translate(px, py);
      g.scale(1, 2);
      g.translate(-px, -py);
      g.fillStyle = pool; g.fillRect(px, py, T, T / 2);
      g.restore();
    }
  }

  function paintWall(g: CanvasRenderingContext2D, x: number, y: number) {
    const px = x * T, py = y * T;
    g.fillStyle = '#12151a'; g.fillRect(px, py, T, T);
    const pattern = topPattern(g);
    if (pattern) { g.fillStyle = pattern; g.fillRect(px, py, T, T); }
    g.fillStyle = 'rgba(0,0,0,0.4)';
    if (!(x & 1)) g.fillRect(px, py, 1, T);
    if (!(y & 1)) g.fillRect(px, py, T, 1);
    if (!(x & 1) && !(y & 1)) { g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(px + 3, py + 3, 1.5, 1.5); }
    const open = (i: number, j: number) => src.tileAt(i, j) !== 1;
    if (open(x - 1, y)) {
      g.fillStyle = '#1a1f25'; g.fillRect(px, py, 4, T);
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(px, py, 1, T);
    }
    if (open(x + 1, y)) {
      g.fillStyle = '#161a20'; g.fillRect(px + T - 4, py, 4, T);
      g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(px + T - 1, py, 1, T);
    }
    if (open(x, y - 1)) {
      g.fillStyle = '#232a32'; g.fillRect(px, py, T, 3);
      g.fillStyle = 'rgba(255,255,255,0.09)'; g.fillRect(px, py, T, 1);
    }
    if (!open(x, y + 1)) return;
    const f = ftype[idx(x, y + 1)], fy = py + T - FACE;
    g.fillStyle = FACE_COLOR[f] ?? FACE_COLOR[FL.concrete]; g.fillRect(px, fy, T, FACE);
    g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(px, fy, T, 1.5);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(px, fy + 1.5, T, 1);
    g.fillStyle = 'rgba(0,0,0,0.32)'; g.fillRect(px, py + T - 3, T, 3); g.fillRect(px, fy, 1, FACE);
    if (f === FL.lab || f === FL.med || f === FL.office || f === FL.lobby) { g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(px + 16, fy, 1, FACE); }
    if (f === FL.yard) { g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(px, fy + 6, T, 1); }
    if (f === FL.depot) stripes(g, px, py + T - 4, T, 3, 0.55);
    const k = hash(x, y, 11);
    if (k < 0.1) {
      g.fillStyle = '#15191e'; g.fillRect(px + 9, fy + 3, 14, 6);
      g.fillStyle = 'rgba(255,255,255,0.09)';
      for (let i = 0; i < 3; i++) g.fillRect(px + 10, fy + 4 + i * 2, 12, 0.8);
    } else if (k < 0.16) {
      g.fillStyle = '#111820'; g.fillRect(px + 6, fy + 2, 20, 6);
      g.fillStyle = fixtureColor(f); g.fillRect(px + 8, fy + 3, 16, 2.5);
      g.fillStyle = '#fff9e6'; g.fillRect(px + 9, fy + 3.5, 14, 1);
    } else if (k < 0.22 && f !== FL.yard && f !== FL.grate) {
      if (hash(x, y, 17) < 0.24) {
        g.fillStyle = '#4e211f'; g.fillRect(px + 8, fy + 3, 16, 5);
        g.strokeStyle = 'rgba(162,132,78,0.32)'; g.lineWidth = 0.7;
        g.strokeRect(px + 8.5, fy + 3.5, 15, 4);
        g.fillStyle = 'rgba(182,150,88,0.48)';
        g.fillRect(px + 14.5, fy + 4.8, 3, 1.4);
      } else {
        g.fillStyle = f === FL.med ? '#2f6a5e' : f === FL.lab ? '#274c70' : '#5e4c28'; g.fillRect(px + 8, fy + 3, 16, 5);
      }
    }
    if (hash(x, y, 71) < 0.42) {
      const sx = px + 4 + hash(x, y, 72) * (T - 8);
      const sw = 1.5 + hash(x, y, 73) * 3;
      g.fillStyle = hash(x, y, 74) < 0.45 ? 'rgba(84,28,22,0.34)' : 'rgba(12,10,8,0.38)';
      g.fillRect(sx, fy, sw, FACE);
    }
    if (hash(x, y, 75) < 0.22) {
      g.fillStyle = 'rgba(10,10,10,0.46)';
      g.fillRect(px + hash(x, y, 76) * (T - 6), fy + FACE - 4, 4 + hash(x, y, 77) * 5, 4);
    }
  }

  function paintProp(g: CanvasRenderingContext2D, p: MapProp) {
    const x = p.x * T, y = p.y * T, w = p.w * T, h = p.h * T, k = hash(p.x, p.y, 13);
    switch (p.type) {
      case PR.crate:
        for (let i = 0; i < p.w; i++) for (let j = 0; j < p.h; j++) {
          const cx = x + i * T, cy = y + j * T;
          block(g, cx + 2, cy + 2, T - 4, T - 4, '#5a6447', '#3c4430');
          g.strokeStyle = 'rgba(0,0,0,0.32)'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(cx + 6, cy + 6); g.lineTo(cx + T - 6, cy + T - 11); g.moveTo(cx + T - 6, cy + 6); g.lineTo(cx + 6, cy + T - 11); g.stroke();
          g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 1; g.strokeRect(cx + 4.5, cy + 4.5, T - 9, T - 14);
          if (hash(p.x + i, p.y + j, 14) < 0.5) { g.fillStyle = 'rgba(230,220,190,0.35)'; g.fillRect(cx + 9, cy + 11, 14, 3); }
        }
        break;
      case PR.barrier:
        block(g, x + 1, y + 7, w - 2, h - 13, '#85857c', '#5c5c56', 6, 4);
        g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x + 4, y + 11, w - 8, 2);
        stripes(g, x + 5, y + h - 11, w - 10, 4, 0.85);
        break;
      case PR.desk:
        block(g, x + 1, y + 3, w - 2, h - 6, '#3c3731', '#26221e');
        for (let i = 0; i < p.w; i += 2) {
          screen(g, x + i * T + 8, y + 6, 20, 10, 'rgba(110,190,255,0.45)');
          g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(x + i * T + 34, y + 10, 16, 6);
        }
        break;
      case PR.rack:
        block(g, x + 2, y + 1, w - 4, h - 2, '#1e2329', '#121519', 4);
        g.fillStyle = 'rgba(0,0,0,0.6)';
        for (let k2 = y + 7; k2 < y + h - 8; k2 += 5) g.fillRect(x + 6, k2, w - 16, 1.4);
        g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x + 4, y + 3, 1, h - 10);
        break;
      case PR.locker:
        block(g, x + 2, y + 1, w - 3, h - 2, '#2f4536', '#1f2e24');
        g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x + w / 2 - 1, y + 5, 2, h - 14);
        g.fillStyle = 'rgba(232,176,74,0.75)'; g.fillRect(x + 6, y + h / 2 - 9, 4, 16);
        g.fillStyle = 'rgba(126,224,160,0.6)'; g.fillRect(x + w - 11, y + 8, 5, 5);
        break;
      case PR.bench:
        block(g, x + 2, y + 8, w - 4, h - 15, '#55473a', '#33291f', 4);
        g.fillStyle = 'rgba(0,0,0,0.25)';
        for (let i = x + 8; i < x + w - 6; i += 7) g.fillRect(i, y + 9, 1.5, h - 20);
        break;
      case PR.cubicle:
        block(g, x + 1, y + 2, w - 2, h - 5, '#4a463e', '#2f2c27');
        g.fillStyle = '#2b2f36'; g.fillRect(x + 1, y + 2, w - 2, 4);
        screen(g, x + 12, y + 9, 16, 9, 'rgba(120,200,255,0.4)');
        screen(g, x + w - 26, y + 9, 12, 9, 'rgba(255,220,160,0.3)');
        g.fillStyle = '#20242a'; core.circle(g, x + w / 2, y + h - 1, 6); g.fill();
        break;
      case PR.bed:
        block(g, x + 3, y + 1, w - 6, h - 2, '#c3ccce', '#848e91');
        g.fillStyle = '#eef2f2'; core.rr(g, x + 6, y + 4, w - 12, 10, 3); g.fill();
        g.fillStyle = k < 0.5 ? '#3f8a7c' : '#4f7fa8'; core.rr(g, x + 5, y + 18, w - 10, h - 28, 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x + 6, y + 19, w - 12, 2);
        break;
      case PR.shelf:
        block(g, x + 1, y + 3, w - 2, h - 6, '#3d4248', '#25282c');
        for (let i = x + 4; i < x + w - 10; i += 11) {
          const c = hash(i, p.y, 15);
          g.fillStyle = c < 0.4 ? '#7a6a4a' : c < 0.7 ? '#52606e' : '#6b4a3a';
          g.fillRect(i, y + 6, 9, h - 17);
          g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(i, y + 6, 9, 1.5);
        }
        break;
      case PR.truck: {
        g.fillStyle = 'rgba(0,0,0,0.45)'; core.rr(g, x + 9, y + 9, w - 10, h - 6, 8); g.fill();
        g.fillStyle = '#16191d';
        for (const wy of [y + 20, y + h - 40]) { g.fillRect(x + 4, wy, 8, 24); g.fillRect(x + w - 12, wy, 8, 24); }
        block(g, x + 9, y + 40, w - 18, h - 46, '#c8ccd0', '#8b9298', 6, 4);
        g.fillStyle = 'rgba(0,0,0,0.12)';
        for (let i = y + 48; i < y + h - 14; i += 8) g.fillRect(x + 12, i, w - 24, 1.5);
        g.fillStyle = '#2f5d8f'; g.fillRect(x + 9, y + h - 34, w - 18, 4);
        block(g, x + 12, y + 6, w - 24, 38, '#2c4a6c', '#1c3048', 5, 6);
        g.fillStyle = '#10161d'; core.rr(g, x + 16, y + 9, w - 32, 12, 3); g.fill();
        g.fillStyle = 'rgba(180,220,255,0.18)'; g.fillRect(x + 18, y + 10, w - 36, 2);
        g.fillStyle = 'rgba(255,230,170,0.7)'; g.fillRect(x + 14, y + 6, 5, 3); g.fillRect(x + w - 19, y + 6, 5, 3);
        break;
      }
      case PR.container: {
        const body = k < 0.5 ? ['#7a3b2a', '#55281c'] : ['#2f5a78', '#1e3c52'];
        block(g, x + 1, y + 2, w - 2, h - 4, body[0], body[1], 7, 2);
        g.fillStyle = 'rgba(0,0,0,0.22)';
        for (let i = x + 5; i < x + w - 4; i += 5) g.fillRect(i, y + 4, 1.5, h - 15);
        g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + 1, y + 2, w - 2, 2);
        break;
      }
      case PR.planter:
        block(g, x + 3, y + 3, T - 6, T - 6, '#4c5157', '#33373c', 4);
        g.fillStyle = '#1d1a16'; core.circle(g, x + 16, y + 14, 9); g.fill();
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * core.TAU + k * 3;
          g.fillStyle = i & 1 ? '#3f6b3a' : '#56904c';
          core.ellipse(g, x + 16 + Math.cos(a) * 6, y + 14 + Math.sin(a) * 6, 7, 3.2, a); g.fill();
        }
        g.fillStyle = '#6aa85c'; core.circle(g, x + 16, y + 14, 3); g.fill();
        break;
      case PR.generator:
        block(g, x + 3, y + 3, w - 6, h - 6, '#4b4d42', '#30322a', 7);
        g.fillStyle = 'rgba(0,0,0,0.4)';
        for (let i = 0; i < 4; i++) g.fillRect(x + 10, y + 12 + i * 6, w - 34, 2.5);
        g.fillStyle = '#23252a'; core.circle(g, x + w - 16, y + 16, 7); g.fill();
        g.fillStyle = '#111316'; core.circle(g, x + w - 16, y + 16, 4); g.fill();
        stripes(g, x + 6, y + h - 16, w - 12, 4, 0.8);
        g.fillStyle = '#7ee0a0'; g.fillRect(x + w - 14, y + h - 26, 4, 3);
        break;
      case PR.pump: {
        block(g, x + 4, y + 4, w - 8, h - 8, '#474a41', '#292d2c', 9, 5);
        const cx = x + w / 2, cy = y + h / 2 - 12;
        block(g, x + 9, cy - 12, w - 18, 25, '#81725b', '#3c352b', 6, 4);
        for (const flange of [x + 17, x + w - 22]) {
          g.fillStyle = '#b1a28a'; g.fillRect(flange, cy - 14, 5, 24);
        }
        g.fillStyle = '#272b2b'; core.circle(g, cx, cy + 3, 37); g.fill();
        const casing = g.createLinearGradient(cx - 33, cy - 31, cx + 30, cy + 31);
        casing.addColorStop(0, '#a79470'); casing.addColorStop(0.55, '#5c6765'); casing.addColorStop(1, '#394346');
        g.fillStyle = casing; core.circle(g, cx, cy, 34); g.fill();
        g.fillStyle = '#171d21'; core.circle(g, cx, cy, 22); g.fill();
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4;
          g.fillStyle = '#c2b9a7'; g.fillRect(cx + Math.cos(angle) * 28 - 1.5, cy + Math.sin(angle) * 28 - 1.5, 3, 3);
          g.save(); g.translate(cx, cy); g.rotate(angle + 0.35);
          g.fillStyle = '#586569'; g.fillRect(5, -1, 14, 4); g.restore();
        }
        g.fillStyle = '#939a8f'; core.circle(g, cx, cy, 7); g.fill();
        stripes(g, x + 12, y + h - 25, w - 24, 7, 0.69);
        screen(g, cx - 12, y + h - 44, 24, 10, '#69c194');
        break;
      }
      case PR.deconPod: {
        block(g, x + 3, y + 3, w - 6, h - 6, '#83949b', '#3e4a54', 8, 5);
        block(g, x + 9, y + 9, w - 18, h - 25, '#233844', '#202b31', 5, 8);
        const glass = g.createLinearGradient(x + 13, y + 13, x + w - 13, y + h - 30);
        glass.addColorStop(0, '#78a9b0'); glass.addColorStop(0.38, '#367989'); glass.addColorStop(1, '#152e3e');
        g.fillStyle = glass; core.rr(g, x + 13, y + 13, w - 26, h - 38, 6); g.fill();
        g.strokeStyle = '#beeef078'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x + 18, y + 20); g.lineTo(x + 18, y + h - 33); g.stroke();
        g.fillStyle = '#c7ecf096'; g.fillRect(x + 12, y + h - 27, w - 24, 2);
        screen(g, x + w / 2 - 9, y + h - 18, 18, 8, '#85ecdc');
        break;
      }
      case PR.bench2:
        block(g, x + 1, y + 3, w - 2, h - 6, '#c2cad2', '#7b858e');
        g.fillStyle = '#9aa4ad'; g.fillRect(x + 6, y + 7, 22, 10);
        g.fillStyle = '#5a646e'; g.fillRect(x + 8, y + 9, 18, 6);
        g.fillStyle = '#2a2f36'; core.circle(g, x + 46, y + 12, 5); g.fill(); g.fillRect(x + 44, y + 12, 4, 8);
        for (let i = 0; i < 3; i++) {
          g.fillStyle = ['rgba(90,200,230,0.8)', 'rgba(140,230,150,0.8)', 'rgba(230,150,90,0.8)'][i];
          core.circle(g, x + 64 + i * 8, y + 12, 3); g.fill();
        }
        break;
      case PR.counter:
        block(g, x + 1, y + 2, w - 2, h - 5, '#5c4834', '#3a2c20', 6);
        g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(x + 4, y + 5, w - 8, 3);
        for (let i = 1; i < p.w; i += 3) screen(g, x + i * T + 2, y + 9, 18, 9, 'rgba(110,190,255,0.42)');
        break;
      case PR.pallet:
        g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(x + 6, y + 8, w - 6, h - 6);
        g.fillStyle = '#6d5638'; g.fillRect(x + 3, y + 3, w - 6, h - 6);
        g.fillStyle = 'rgba(0,0,0,0.3)';
        for (let i = y + 9; i < y + h - 4; i += 9) g.fillRect(x + 3, i, w - 6, 2);
        block(g, x + 9, y + 7, w - 22, h - 22, '#8a7350', '#62502f', 5, 2);
        g.fillStyle = 'rgba(230,220,190,0.3)'; g.fillRect(x + w / 2 - 6, y + 7, 3, h - 27);
        break;
      case PR.turbine: {
        block(g, x + 4, y + 4, w - 8, h - 8, '#4e483d', '#2b2722', 9, 5);
        const cx = x + w / 2, cy = y + h / 2 - 8;
        g.fillStyle = '#1b1f24'; core.circle(g, cx, cy + 2, 42); g.fill();
        const ring = g.createLinearGradient(cx - 38, cy - 38, cx + 38, cy + 38);
        ring.addColorStop(0, '#96805a'); ring.addColorStop(0.5, '#595c57'); ring.addColorStop(1, '#313538');
        g.fillStyle = ring; core.circle(g, cx, cy, 38); g.fill();
        g.fillStyle = '#11161b'; core.circle(g, cx, cy, 26); g.fill();
        for (let i = 0; i < 10; i++) {
          const a = i * (core.TAU / 10);
          g.save(); g.translate(cx, cy); g.rotate(a);
          g.fillStyle = i & 1 ? '#707880' : '#4a525a';
          g.fillRect(6, -2.2, 18, 4.4);
          g.restore();
        }
        const coreGlow = g.createRadialGradient(cx, cy, 0, cx, cy, 14);
        coreGlow.addColorStop(0, '#a6f4ff'); coreGlow.addColorStop(0.55, '#46b4e6'); coreGlow.addColorStop(1, '#1a384c');
        g.fillStyle = coreGlow; core.circle(g, cx, cy, 11); g.fill();
        stripes(g, x + 10, y + h - 20, w - 20, 6, 0.78);
        screen(g, cx - 16, y + 10, 32, 9, '#ffb547');
        break;
      }
      case PR.cryoPod: {
        block(g, x + 3, y + 3, w - 6, h - 6, '#7a94a6', '#384b58', 8, 5);
        block(g, x + 8, y + 9, w - 16, h - 24, '#1b3546', '#14232d', 5, 7);
        const glass = g.createLinearGradient(x + 12, y + 12, x + w - 12, y + h - 28);
        glass.addColorStop(0, '#bfefff'); glass.addColorStop(0.42, '#4ba2cc'); glass.addColorStop(1, '#17384d');
        g.fillStyle = glass; core.rr(g, x + 12, y + 12, w - 24, h - 36, 6); g.fill();
        g.strokeStyle = 'rgba(235,252,255,0.6)'; g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(x + 17, y + 18); g.lineTo(x + 17, y + h - 32); g.stroke();
        g.fillStyle = '#9fe8ff'; g.fillRect(x + 12, y + h - 24, w - 24, 2);
        screen(g, x + w / 2 - 10, y + h - 17, 20, 7, '#7ee8ff');
        break;
      }
      case PR.console:
        block(g, x + 2, y + 2, w - 4, h - 5, '#303740', '#1b2026', 6);
        g.fillStyle = '#404a56'; g.fillRect(x + 6, y + 4, w - 12, 3);
        for (let i = 0; i < p.w; i++) {
          screen(g, x + i * T + 5, y + 7, T - 10, 10, i === 1 ? 'rgba(255,180,85,0.55)' : 'rgba(100,200,255,0.5)');
          g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + i * T + 7, y + 19, T - 14, 3);
        }
        break;
      case PR.railCar:
        g.fillStyle = 'rgba(0,0,0,0.48)'; core.rr(g, x + 5, y + 8, w - 6, h - 6, 4); g.fill();
        block(g, x + 2, y + 3, w - 4, h - 6, '#50565c', '#2c3136', 6, 3);
        g.fillStyle = 'rgba(0,0,0,0.32)';
        for (let i = x + 12; i < x + w - 10; i += 14) g.fillRect(i, y + 5, 2, h - 15);
        block(g, x + 12, y + 8, w * 0.42, h - 22, '#735838', '#4d3922', 5, 2);
        block(g, x + w * 0.56, y + 8, w * 0.34, h - 22, '#3d586e', '#263948', 5, 2);
        stripes(g, x + 4, y + h - 12, w - 8, 4, 0.72);
        break;
      case PR.radar: {
        block(g, x + 4, y + 4, w - 8, h - 8, '#555a60', '#31353a', 6, 5);
        const cx = x + w / 2, cy = y + h / 2 - 4;
        g.fillStyle = '#24282d'; core.circle(g, cx, cy, 18); g.fill();
        const dish = g.createLinearGradient(cx - 16, cy - 16, cx + 16, cy + 16);
        dish.addColorStop(0, '#cfd6de'); dish.addColorStop(0.55, '#86909a'); dish.addColorStop(1, '#4c545c');
        g.fillStyle = dish; core.ellipse(g, cx, cy, 16, 12, -0.5); g.fill();
        g.strokeStyle = '#2a2f36'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx - 8, cy + 5); g.lineTo(cx, cy - 5); g.lineTo(cx + 8, cy + 5); g.stroke();
        g.fillStyle = '#e9a23b'; core.circle(g, cx, cy - 5, 2.5); g.fill();
        break;
      }
      case PR.bioTank: {
        block(g, x + 3, y + 3, w - 6, h - 6, '#3e4d46', '#212b26', 6, 5);
        const cx = x + w / 2, cy = y + h / 2 - 4;
        g.fillStyle = '#15221c'; core.circle(g, cx, cy, 20); g.fill();
        const bio = g.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 18);
        bio.addColorStop(0, '#a6ffd0'); bio.addColorStop(0.5, '#3aa876'); bio.addColorStop(1, '#143c2a');
        g.fillStyle = bio; core.circle(g, cx, cy, 16); g.fill();
        g.strokeStyle = 'rgba(210,255,230,0.5)'; g.lineWidth = 1.6;
        g.beginPath(); g.arc(cx, cy, 11, -2.4, -0.8); g.stroke();
        screen(g, cx - 8, y + h - 13, 16, 5, '#6effb0');
        break;
      }
      case PR.transformer: {
        block(g, x + 4, y + 4, w - 8, h - 8, '#464d52', '#262b2f', 8, 4);
        g.fillStyle = 'rgba(0,0,0,0.38)';
        for (let fx = x + 10; fx < x + w - 10; fx += 9) g.fillRect(fx, y + 10, 4, h - 32);
        for (let i = 0; i < 3; i++) {
          const ix = x + 20 + i * ((w - 40) / 2);
          g.fillStyle = '#23282d'; core.circle(g, ix, y + 18, 7); g.fill();
          g.fillStyle = '#b9c6d2'; core.circle(g, ix, y + 17, 4.2); g.fill();
        }
        stripes(g, x + 8, y + h - 18, w - 16, 6, 0.82);
        g.fillStyle = '#ffb547'; g.fillRect(x + w - 16, y + 10, 5, 4);
        break;
      }
      case PR.aaTurret: {
        block(g, x + 5, y + 5, w - 10, h - 10, '#5a5f64', '#33373c', 7, 6);
        const cx = x + w / 2, cy = y + h / 2 - 4;
        g.fillStyle = '#25292e'; core.circle(g, cx, cy, 24); g.fill();
        block(g, cx - 15, cy - 13, 30, 24, '#6b7568', '#3c423a', 5, 4);
        g.fillStyle = '#1f2428';
        g.fillRect(cx + 8, cy - 8, 22, 4);
        g.fillRect(cx + 8, cy + 2, 22, 4);
        g.fillStyle = '#e9a23b'; core.circle(g, cx - 4, cy - 2, 3); g.fill();
        stripes(g, x + 12, y + h - 17, w - 24, 5, 0.72);
        break;
      }
      case PR.apc: {
        g.fillStyle = 'rgba(0,0,0,0.48)'; core.rr(g, x + 7, y + 9, w - 8, h - 6, 8); g.fill();
        g.fillStyle = '#15181c';
        for (const wx of [x + 18, x + w * 0.46, x + w - 34]) {
          g.fillRect(wx, y + 2, 18, 7); g.fillRect(wx, y + h - 9, 18, 7);
        }
        block(g, x + 8, y + 7, w - 16, h - 14, '#565e66', '#2f353b', 7, 7);
        g.fillStyle = '#2c4c70'; g.fillRect(x + 16, y + 10, w - 42, 4);
        g.fillStyle = '#10161d'; core.rr(g, x + w - 34, y + 15, 12, h - 34, 3); g.fill();
        g.fillStyle = 'rgba(170,220,255,0.22)'; g.fillRect(x + w - 31, y + 17, 3, h - 38);
        const tx = x + w * 0.44, ty = y + h / 2 - 4;
        block(g, tx - 16, ty - 14, 32, 24, '#444b52', '#262b30', 4, 5);
        g.fillStyle = '#1b1f24'; g.fillRect(tx + 12, ty - 3, 24, 4);
        g.fillStyle = 'rgba(255,220,150,0.68)'; g.fillRect(x + w - 12, y + 13, 4, 5); g.fillRect(x + w - 12, y + h - 22, 4, 5);
        break;
      }
      case PR.serverWall:
        block(g, x + 1, y + 2, w - 2, h - 4, '#1e2329', '#121519', 4);
        g.fillStyle = 'rgba(0,0,0,0.6)';
        for (let k2 = x + 7; k2 < x + w - 7; k2 += 6) g.fillRect(k2, y + 6, 2, h - 16);
        g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x + 4, y + 4, w - 8, 1);
        break;
      case PR.sandbag: {
        g.fillStyle = 'rgba(0,0,0,0.44)'; core.rr(g, x + 3, y + 6, w - 2, h - 4, 5); g.fill();
        const cols = Math.max(2, Math.floor((w - 4) / 16));
        const bw = (w - 6) / cols;
        for (let r = 0; r < 2; r++) {
          const offset = r === 1 ? bw * 0.3 : 0;
          for (let c = 0; c < cols; c++) {
            const bx = x + 3 + c * bw + offset;
            if (bx + bw > x + w + 2) continue;
            const by = y + 3 + r * (h * 0.36);
            g.fillStyle = r === 0 ? '#5c5240' : '#4a4133';
            core.rr(g, bx, by, bw - 1.5, h * 0.44, 4); g.fill();
            g.fillStyle = '#b6c6d4';
            core.rr(g, bx + 1.5, by + 1, bw - 4.5, h * 0.2, 3); g.fill();
          }
        }
        break;
      }
      case PR.tree: {
        const cx = x + w / 2, cy = y + h / 2, rad = Math.min(w, h) * 0.48;
        g.fillStyle = 'rgba(0,0,0,0.48)'; core.circle(g, cx + 4, cy + 6, rad * 1.02); g.fill();
        // Snow-laden boreal spruce canopy
        g.fillStyle = '#243238'; core.circle(g, cx, cy, rad); g.fill();
        g.fillStyle = '#31434a'; core.circle(g, cx - 2, cy - 2, rad * 0.8); g.fill();
        g.fillStyle = '#9ab0c2'; core.circle(g, cx - 3, cy - 3, rad * 0.56); g.fill();
        g.fillStyle = '#c9d9e6'; core.circle(g, cx - 5, cy - 5, rad * 0.3); g.fill();
        break;
      }
      case PR.wire: {
        g.fillStyle = 'rgba(0,0,0,0.32)'; g.fillRect(x + 2, y + 6, w - 4, h - 8);
        g.strokeStyle = '#8d96a0'; g.lineWidth = 1.6;
        for (let wx = x + 6; wx < x + w - 4; wx += 10) {
          g.beginPath(); core.ellipse(g, wx, y + h / 2, 7, h * 0.32, 0.3); g.stroke();
        }
        g.fillStyle = '#3b4046';
        g.fillRect(x + 3, y + 4, 3, h - 8);
        g.fillRect(x + w - 6, y + 4, 3, h - 8);
        break;
      }
      case PR.rock: {
        g.fillStyle = 'rgba(0,0,0,0.44)'; core.rr(g, x + 5, y + 6, w - 6, h - 6, 8); g.fill();
        g.fillStyle = '#3a3e42'; core.rr(g, x + 2, y + 2, w - 6, h - 6, 8); g.fill();
        g.fillStyle = '#54595e'; core.rr(g, x + 4, y + 3, w - 12, h - 13, 6); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 8, y + 5, Math.max(4, w - 22), 2);
        break;
      }
    }
  }

  return {
    setLogoStamp(stamp: HTMLCanvasElement) {
      logoStamp = stamp;
    },
    paintFloor(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
      const tx0 = core.clamp(Math.floor(x0 / T), 0, W - 1), tx1 = core.clamp(Math.floor(x1 / T), 0, W - 1);
      const ty0 = core.clamp(Math.floor(y0 / T), 0, H - 1), ty1 = core.clamp(Math.floor(y1 / T), 0, H - 1);
      g.fillStyle = '#0c0e11';
      g.fillRect(tx0 * T, ty0 * T, (tx1 - tx0 + 1) * T, (ty1 - ty0 + 1) * T);
      for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (tiles[idx(x, y)] !== 1) paintTile(g, x, y, ftype[idx(x, y)]);
      const isOutskirts = src.mapId === 'outskirts';
      if (isOutskirts) {
        drawOutskirtsSovietDecor(g, T, x0, y0, x1, y1);
      } else {
        drawSiteSovietDecor(g, T, x0, y0, x1, y1);
        for (const d of decor) if (d.x1 >= x0 && d.x0 <= x1 && d.y1 >= y0 && d.y0 <= y1) d.draw(g);
        if (logoStamp && logo.x + logo.r >= x0 && logo.x - logo.r <= x1 && logo.y + logo.r >= y0 && logo.y - logo.r <= y1) {
          g.globalAlpha = 0.075;
          g.drawImage(logoStamp, logo.x - logo.r, logo.y - logo.r, logo.r * 2, logo.r * 2);
          g.globalAlpha = 1;
        }
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const l of (isOutskirts ? OUTSKIRTS_LABELS : LABELS)) {
        const reach = l.t.length * l.s * 0.75;
        if (l.x * T + reach < x0 || l.x * T - reach > x1 || l.y * T + reach < y0 || l.y * T - reach > y1) continue;
        g.save();
        g.translate(l.x * T, l.y * T);
        if (l.rot) g.rotate(l.rot);
        g.font = `700 ${l.s}px ${core.FONT}`;
        g.fillStyle = l.color ?? 'rgba(230,226,210,0.19)';
        if (g.letterSpacing !== undefined) g.letterSpacing = '3px';
        g.fillText(l.t, 0, 0);
        g.restore();
      }
      for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (tiles[idx(x, y)] !== 1) paintOcclusion(g, x, y);
      for (const p of props) {
        if ((p.x + p.w) * T + 12 < x0 || p.x * T - 4 > x1 || (p.y + p.h) * T + 12 < y0 || p.y * T - 4 > y1) continue;
        paintProp(g, p);
      }
      for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (tiles[idx(x, y)] === 1) paintWall(g, x, y);
    },
  };
}
