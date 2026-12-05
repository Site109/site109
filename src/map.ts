import * as core from './core';
import type { Point } from './core';
import * as data from './data';
import type { CellDefinition, EntrySide } from './data';
import { ChunkLayer } from './layer';

export const TILE = 32;
export interface CollisionBody extends Point { r: number }
export interface MapCell extends Point, CellDefinition {
  index: number; door: [number, number]; doorRow: number; padY: number; rect: [number, number, number, number]; label: string;
}
interface MapProp extends Point { w: number; h: number; type: number }
interface MapLabel extends Point { t: string; s: number; rot?: number; color?: string }
interface Lamp extends CollisionBody { color: string; i: number; flicker: boolean; poly: null; path?: Path2D; grad?: CanvasGradient | null }
interface Decor { x0: number; y0: number; x1: number; y1: number; draw(g: CanvasRenderingContext2D): void }
type WallEdge = [axis: 'h' | 'v', line: number, start: number, end: number, side: number];
type TileQuery = (x: number, y: number) => boolean;
export interface SiteMap {
  W: number; H: number; T: number; pw: number; ph: number;
  width: number; height: number; tile: number;
  tiles: Uint8Array; ftype: Uint8Array; props: MapProp[]; labels: MapLabel[];
  cells: MapCell[]; doorOpen: boolean[]; entries: Record<EntrySide, Point[]>;
  start: Point; lockers: Point[]; lamps: Lamp[]; beacons: Point[];
  vents: readonly (Point & { angle: number })[];
  /* Coalition patrol ring, and the y below which units count as inside the facility */
  patrol: Point[]; surface: number;
  leds: (Point & { c: number; ph: number })[];
  dirty: boolean; miniScale: number;
  floor: ChunkLayer | null; miniCanvas: HTMLCanvasElement | null;
  wallEdges: WallEdge[];
  reset(): void;
  setDoor(i: number, closed: boolean): void;
  tileAt(x: number, y: number): number;
  solid: TileQuery;
  opaque: TileQuery;
  solidAt: TileQuery;
  opaqueAt: TileQuery;
  collide(x: number, y: number, r: number, solidFn?: TileQuery): Point;
  move(e: CollisionBody, dx: number, dy: number, phase?: boolean): boolean;
  raycast(x: number, y: number, dx: number, dy: number, maxD: number, blockFn?: TileQuery): number;
  los(x1: number, y1: number, x2: number, y2: number, blockFn?: TileQuery): boolean;
  visPoly(x: number, y: number, radius: number, a0: number, a1: number, rays: number, includeCenter: boolean): number[];
  large: TileQuery;
  randomFloorNear(x: number, y: number, rmin: number, rmax: number, needLos?: boolean): Point | null;
  loadArtwork(signal: AbortSignal): void;
  renderFloor(): void;
  drawFloor(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void;
  warmFloor(ms: number): void;
  drawWalls(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void;
  renderMini(): void;
  bakeLamps(): void;
  open(x: number, y: number, r?: number): boolean;
  trace(x: number, y: number, tx: number, ty: number, padding?: number): number;
  canWalk(unit: CollisionBody, x: number, y: number): boolean;
  routeCost(unit: CollisionBody, x: number, y: number): number;
  waypoint(unit: CollisionBody, x: number, y: number): Point | null;
}

/* Floor finishes */
const FL = { concrete: 0, grate: 1, lobby: 2, lab: 3, cell: 4, rot: 5, server: 6, med: 7, depot: 8, office: 9, yard: 10,
  utility: 11, decon: 12 } as const;
/* Props block movement like walls but never sight */
const PR = {
  crate: 1, barrier: 2, desk: 3, rack: 4, locker: 5, bench: 6, cubicle: 7, bed: 8, shelf: 9,
  truck: 10, container: 11, planter: 12, generator: 13, bench2: 14, counter: 15, pallet: 16,
  pump: 17, deconPod: 18,
} as const;

/* Stable per-tile noise, so any chunk can be painted alone and still match its neighbours */
function hash(x: number, y: number, k = 0) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/* Site-109 layout, collision, ray casting, flow fields and static prerender */
export const map: SiteMap = (() => {
  const T = TILE;
  const W = 96, H = 76;
  let M: SiteMap;
  const tiles = new Uint8Array(W * H).fill(1); // 0 floor 1 wall 2 prop 3 door
  const ftype = new Uint8Array(W * H);
  const props: MapProp[] = [];
  const leds: SiteMap['leds'] = [];

  const idx = (x: number, y: number) => y * W + x;
  function carve(x: number, y: number, w: number, h: number, ft: number) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { tiles[idx(i, j)] = 0; ftype[idx(i, j)] = ft; }
  }
  function wall(x: number, y: number, w: number, h: number) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) tiles[idx(i, j)] = 1;
  }
  function prop(x: number, y: number, w: number, h: number, type: number) {
    props.push({ x, y, w, h, type });
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) tiles[idx(i, j)] = 2;
    // Rack status lights are animated every frame
    if (type === PR.rack) for (let k = y * T + 10; k < (y + h) * T - 8; k += 11) leds.push({ x: (x + w) * T - 8, y: k, c: hash(x, k, 3) < 0.7 ? 0 : 1, ph: hash(k, y, 4) * 10 });
  }

  // Surface: the main gate plaza, lobby, vehicle bay and freight dock
  carve(34, 1, 28, 7, FL.yard);
  carve(44, 8, 8, 1, FL.lobby);
  carve(36, 9, 24, 10, FL.lobby);
  carve(3, 3, 18, 12, FL.depot);
  carve(75, 3, 18, 12, FL.depot);
  carve(21, 11, 15, 4, FL.grate);
  carve(60, 11, 15, 4, FL.grate);
  carve(45, 19, 6, 4, FL.grate);
  carve(8, 15, 4, 14, FL.grate);
  carve(84, 15, 4, 14, FL.grate);
  // Operations level
  carve(34, 23, 28, 14, FL.concrete);
  wall(38, 26, 2, 2); wall(56, 26, 2, 2); wall(38, 33, 2, 2); wall(56, 33, 2, 2);
  carve(18, 22, 13, 10, FL.office);
  carve(31, 26, 3, 4, FL.grate);
  carve(3, 29, 13, 14, FL.concrete);
  carve(16, 29, 2, 3, FL.grate);
  carve(18, 35, 13, 8, FL.med);
  carve(22, 32, 4, 3, FL.grate);
  carve(16, 37, 2, 3, FL.grate);
  carve(65, 22, 13, 10, FL.lab);
  carve(62, 26, 3, 4, FL.grate);
  carve(80, 29, 13, 14, FL.server);
  carve(78, 29, 2, 3, FL.grate);
  carve(65, 35, 13, 8, FL.depot);
  carve(70, 32, 4, 3, FL.grate);
  carve(78, 37, 2, 3, FL.grate);
  carve(45, 37, 6, 7, FL.grate);
  // Containment wing
  carve(6, 44, 84, 4, FL.grate);
  carve(7, 43, 4, 1, FL.grate); carve(23, 43, 4, 1, FL.grate); carve(69, 43, 4, 1, FL.grate); carve(85, 43, 4, 1, FL.grate);
  carve(25, 49, 10, 9, FL.cell);
  carve(43, 49, 10, 9, FL.cell);
  carve(61, 49, 10, 9, FL.rot);

  // Service loop behind the cells. Both shafts connect to the containment corridor.
  carve(11, 48, 5, 3, FL.grate);
  carve(5, 51, 19, 14, FL.utility);
  carve(12, 52, 3, 13, FL.grate);
  carve(24, 59, 13, 5, FL.grate);
  carve(37, 59, 22, 14, FL.decon);
  carve(59, 65, 14, 5, FL.grate);
  carve(73, 51, 18, 20, FL.depot);
  carve(81, 48, 5, 3, FL.grate);

  // Plaza and lobby
  prop(37, 4, 2, 1, PR.barrier); prop(57, 4, 2, 1, PR.barrier); prop(35, 6, 1, 1, PR.planter); prop(60, 6, 1, 1, PR.planter);
  prop(44, 14, 8, 1, PR.counter);
  prop(38, 10, 1, 1, PR.planter); prop(57, 10, 1, 1, PR.planter);
  prop(37, 17, 2, 1, PR.bench); prop(57, 17, 2, 1, PR.bench);
  prop(41, 11, 2, 1, PR.barrier); prop(53, 11, 2, 1, PR.barrier);
  // Vehicle bay
  prop(4, 8, 3, 5, PR.truck); prop(16, 8, 3, 5, PR.truck);
  prop(12, 4, 1, 1, PR.crate); prop(13, 4, 1, 1, PR.crate); prop(12, 5, 1, 1, PR.crate);
  prop(18, 4, 2, 2, PR.pallet);
  // Freight dock
  prop(77, 8, 4, 2, PR.container); prop(77, 11, 4, 2, PR.container);
  prop(90, 9, 2, 2, PR.pallet); prop(91, 12, 1, 1, PR.crate);
  prop(24, 11, 1, 1, PR.crate); prop(70, 11, 2, 1, PR.crate);
  // Atrium
  prop(43, 25, 1, 1, PR.planter); prop(52, 25, 1, 1, PR.planter);
  prop(46, 34, 4, 1, PR.desk);
  prop(41, 30, 1, 1, PR.crate); prop(54, 29, 1, 1, PR.crate);
  // Administration
  prop(20, 24, 2, 1, PR.cubicle); prop(24, 24, 2, 1, PR.cubicle); prop(20, 28, 2, 1, PR.cubicle); prop(24, 28, 2, 1, PR.cubicle);
  prop(28, 22, 2, 1, PR.shelf);
  // Armory
  prop(3, 31, 1, 2, PR.locker);
  prop(8, 34, 2, 1, PR.crate); prop(8, 35, 1, 1, PR.crate); prop(5, 39, 2, 1, PR.crate); prop(13, 40, 1, 1, PR.crate);
  prop(15, 33, 1, 3, PR.rack);
  // Medical
  prop(19, 40, 1, 2, PR.bed); prop(21, 40, 1, 2, PR.bed);
  prop(27, 35, 2, 1, PR.shelf);
  prop(30, 37, 1, 2, PR.locker);
  // Research and servers
  prop(68, 24, 3, 1, PR.bench2); prop(72, 24, 3, 1, PR.bench2); prop(68, 28, 3, 1, PR.bench2); prop(72, 28, 3, 1, PR.bench2);
  prop(82, 32, 1, 4, PR.rack); prop(86, 32, 1, 4, PR.rack);
  prop(82, 37, 1, 4, PR.rack); prop(86, 37, 1, 4, PR.rack);
  prop(92, 33, 1, 2, PR.locker);
  prop(90, 39, 2, 2, PR.generator);
  // Records storage
  prop(66, 36, 3, 1, PR.shelf); prop(66, 41, 3, 1, PR.shelf); prop(70, 39, 3, 1, PR.shelf);
  prop(65, 38, 1, 2, PR.locker);
  prop(75, 40, 1, 1, PR.crate); prop(76, 41, 1, 1, PR.crate);
  // Containment corridor and cells
  prop(16, 44, 2, 1, PR.barrier); prop(38, 44, 2, 1, PR.barrier); prop(56, 44, 2, 1, PR.barrier); prop(78, 44, 2, 1, PR.barrier);
  prop(47, 51, 2, 1, PR.desk);
  // Pump station, decontamination hall and transfer dock
  prop(5, 53, 1, 2, PR.locker);
  prop(6, 57, 4, 4, PR.pump); prop(17, 55, 4, 4, PR.pump);
  prop(17, 62, 3, 2, PR.generator);
  prop(42, 64, 2, 3, PR.deconPod); prop(52, 64, 2, 3, PR.deconPod);
  prop(39, 68, 3, 1, PR.bench2); prop(52, 71, 4, 1, PR.desk);
  prop(74, 54, 4, 2, PR.container); prop(74, 59, 4, 2, PR.container);
  prop(79, 61, 2, 2, PR.pallet); prop(87, 58, 3, 4, PR.container);
  prop(86, 67, 2, 2, PR.pallet); prop(90, 54, 1, 2, PR.locker);

  /* x and padY mark the charge point outside the blast door, y is the cell interior */
  const DOOR_ROW = 48;
  const cells: MapCell[] = [30, 48, 66].map((cx, i): MapCell => ({
    index: i, door: [cx - 1, cx], doorRow: DOOR_ROW, x: cx * T, padY: (DOOR_ROW - 0.5) * T, y: (DOOR_ROW + 5.5) * T,
    rect: [cx - 5, DOOR_ROW + 1, 10, 9], label: 'ABC'[i], scp: data.CELLS[i].scp, anomaly: data.CELLS[i].anomaly,
  }));
  const doorOpen: boolean[] = [false, false, false];
  const setDoor: SiteMap['setDoor'] = function (i, closed) {
    const c = M.cells[i];
    for (const x of c.door) tiles[idx(x, c.doorRow)] = closed ? 3 : 0;
    M.doorOpen[i] = !closed;
    M.dirty = true;
  };
  const reset: SiteMap['reset'] = function () { for (let i = 0; i < 3; i++) M.setDoor(i, true); };

  const entries: SiteMap['entries'] = {
    N: [{ x: 45.5 * T, y: 2 * T }, { x: 48 * T, y: 2.4 * T }, { x: 50.5 * T, y: 2 * T }],
    W: [{ x: 6 * T, y: 4.2 * T }, { x: 8 * T, y: 4.6 * T }, { x: 10 * T, y: 4.2 * T }],
    E: [{ x: 86 * T, y: 4.2 * T }, { x: 88 * T, y: 4.6 * T }, { x: 90 * T, y: 4.2 * T }],
  };
  const start: Point = { x: 48 * T, y: 31.5 * T };
  const LOGO = { x: 48 * T, y: 29.5 * T, r: 96 };
  const lockers: Point[] = [
    { x: 4.65 * T, y: 32 * T }, { x: 29.35 * T, y: 38 * T }, { x: 66.65 * T, y: 39 * T }, { x: 91.35 * T, y: 34 * T },
    { x: 6.55 * T, y: 54 * T }, { x: 89.45 * T, y: 55 * T },
  ];
  const patrol: Point[] = [
    { x: 48 * T, y: 29.5 * T }, { x: 48 * T, y: 40 * T }, { x: 14 * T, y: 46 * T }, { x: 9 * T, y: 36 * T },
    { x: 24 * T, y: 26.5 * T }, { x: 48 * T, y: 12.5 * T }, { x: 71 * T, y: 26.5 * T }, { x: 86 * T, y: 36 * T }, { x: 82 * T, y: 46 * T },
    { x: 83.5 * T, y: 54.5 * T }, { x: 79.5 * T, y: 67.5 * T }, { x: 48 * T, y: 66 * T },
    { x: 30.5 * T, y: 61.5 * T }, { x: 13.5 * T, y: 54.5 * T }, { x: 13.5 * T, y: 46.5 * T },
  ];

  const lampSpecs: [number, number, number, string, number, number?][] = [
    [38, 4, 250, '#d6e2ff', 0.75], [48, 4.5, 270, '#d6e2ff', 0.8], [58, 4, 250, '#d6e2ff', 0.75],
    [40, 12, 250, '#ffe2bf', 0.85], [48, 11, 230, '#ffe2bf', 0.8], [56, 12, 250, '#ffe2bf', 0.85], [40, 17, 220, '#ffe2bf', 0.7], [56, 17, 220, '#ffe2bf', 0.7],
    [7, 6, 230, '#ffb066', 0.75], [14, 6, 230, '#ffb066', 0.75, 1], [10, 12, 220, '#ffb066', 0.7], [18, 13, 200, '#ffb066', 0.6],
    [79, 6, 230, '#ffc070', 0.75], [88, 6, 230, '#ffc070', 0.75], [86, 12, 220, '#ffc070', 0.7, 1], [78, 13, 190, '#ffc070', 0.6],
    [25, 12.5, 170, '#e6eeff', 0.6], [31, 12.5, 170, '#e6eeff', 0.6], [65, 12.5, 170, '#e6eeff', 0.6], [71, 12.5, 170, '#e6eeff', 0.6],
    [48, 20.5, 190, '#e6eeff', 0.8],
    [10, 18, 170, '#ff9a55', 0.6, 1], [10, 25, 170, '#ff9a55', 0.55], [86, 18, 170, '#ff9a55', 0.6], [86, 25, 170, '#ff9a55', 0.55, 1],
    [42, 26, 260, '#dfe9ff', 0.85], [54, 26, 260, '#dfe9ff', 0.85], [42, 33, 260, '#dfe9ff', 0.85], [54, 33, 260, '#dfe9ff', 0.85], [48, 29.5, 230, '#cfe0ff', 0.6],
    [32.5, 28, 150, '#e6eeff', 0.6], [63.5, 28, 150, '#e6eeff', 0.6],
    [21, 25, 200, '#fff1d8', 0.7], [28, 25, 200, '#fff1d8', 0.7], [21, 29.5, 200, '#fff1d8', 0.7], [28, 29.5, 200, '#fff1d8', 0.65, 1],
    [7, 32, 220, '#ffd9a6', 0.85], [12, 32, 220, '#ffd9a6', 0.8], [7, 39, 220, '#ffd9a6', 0.8], [12, 40, 210, '#ffd9a6', 0.75, 1],
    [21, 38, 220, '#e6fff4', 0.8], [28, 39, 220, '#e6fff4', 0.8], [24, 33, 150, '#e6eeff', 0.55],
    [68, 25, 230, '#bfe4ff', 0.85], [74, 25, 230, '#bfe4ff', 0.85], [68, 29.5, 230, '#bfe4ff', 0.8], [74, 29.5, 230, '#bfe4ff', 0.8],
    [84, 31, 200, '#7fb6ff', 0.6], [89, 31, 200, '#7fb6ff', 0.6], [84, 37.5, 200, '#7fb6ff', 0.55], [89, 37.5, 200, '#7fb6ff', 0.6], [86, 41.5, 180, '#7fb6ff', 0.5],
    [68, 38, 200, '#ffd59a', 0.65], [74, 38, 200, '#ffd59a', 0.6, 1], [72, 33, 150, '#e6eeff', 0.55],
    [48, 39, 160, '#ffb070', 0.6], [48, 42.5, 160, '#ffb070', 0.6],
    ...[9, 18, 27, 36, 44, 52, 60, 69, 78, 87].map((x): [number, number, number, string, number] => [x, 46, 200, '#ff9d5c', 0.6]),
    [30, 53.5, 210, '#e8e2d0', 0.7], [48, 53.5, 210, '#c8f0d0', 0.6], [66, 53.5, 210, '#c09070', 0.5, 1],
    [13.5, 49.5, 136, '#ffaf69', 0.65], [9, 55.5, 210, '#ffd29b', 0.8], [20, 60.5, 233, '#ffb36f', 0.77, 1],
    [29.5, 61.5, 150, '#e9b77f', 0.72], [39.5, 61.5, 175, '#b8e8e8', 0.8],
    [48, 65.5, 254, '#a1dadf', 0.85], [55.5, 69, 192, '#d3edff', 0.73], [65.5, 67.5, 162, '#bacde1', 0.7],
    [77, 66, 206, '#ffc080', 0.77], [86, 64, 219, '#ffb575', 0.8], [82, 54.5, 220, '#e5e3cf', 0.8],
    [83.5, 49.5, 136, '#ffaf69', 0.65],
  ];
  const lamps: Lamp[] = lampSpecs.map((l) => ({ x: l[0] * T, y: l[1] * T, r: l[2], color: l[3], i: l[4], flicker: !!l[5], poly: null }));
  const beacons: Point[] = [
    { x: 8.5 * T, y: 44.5 * T }, { x: 87.5 * T, y: 44.5 * T }, { x: 48 * T, y: 37.5 * T },
    { x: 34.5 * T, y: 23.5 * T }, { x: 61.5 * T, y: 23.5 * T }, { x: 10 * T, y: 15.5 * T }, { x: 86 * T, y: 15.5 * T },
    { x: 22.5 * T, y: 61.5 * T }, { x: 57.5 * T, y: 67.5 * T }, { x: 83.5 * T, y: 52.5 * T },
  ];
  const vents = [
    { x: 86.8 * T, y: 24.5 * T, angle: Math.PI / 2 },
    { x: 10.65 * T, y: 59.75 * T, angle: 0 },
    { x: 45.4 * T, y: 67.6 * T, angle: -Math.PI / 2 },
  ];

  /* queries */
  const tileAt: SiteMap['tileAt'] = (tx, ty) => (tx < 0 || ty < 0 || tx >= W || ty >= H ? 1 : tiles[idx(tx, ty)]);
  const solid: SiteMap['solid'] = (tx, ty) => M.tileAt(tx, ty) !== 0;
  const opaque: SiteMap['opaque'] = (tx, ty) => { const t = M.tileAt(tx, ty); return t === 1 || t === 3; };
  const solidAt: SiteMap['solidAt'] = (x, y) => M.solid(Math.floor(x / T), Math.floor(y / T));
  const opaqueAt: SiteMap['opaqueAt'] = (x, y) => M.opaque(Math.floor(x / T), Math.floor(y / T));

  /* Push a circle out of solid tiles */
  const collide: SiteMap['collide'] = function (x, y, r, solidFn) {
    solidFn = solidFn || M.solid;
    for (let iter = 0; iter < 2; iter++) {
      const x0 = Math.floor((x - r) / T), x1 = Math.floor((x + r) / T);
      const y0 = Math.floor((y - r) / T), y1 = Math.floor((y + r) / T);
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          if (!solidFn(tx, ty)) continue;
          const nx = core.clamp(x, tx * T, tx * T + T), ny = core.clamp(y, ty * T, ty * T + T);
          const dx = x - nx, dy = y - ny;
          const d2 = dx * dx + dy * dy;
          if (d2 < r * r) {
            if (d2 > 1e-6) {
              const d = Math.sqrt(d2), push = r - d;
              x += (dx / d) * push; y += (dy / d) * push;
            } else {
              const cx = tx * T + T / 2, cy = ty * T + T / 2;
              const ox = x - cx, oy = y - cy;
              if (Math.abs(ox) > Math.abs(oy)) x = cx + Math.sign(ox || 1) * (T / 2 + r);
              else y = cy + Math.sign(oy || 1) * (T / 2 + r);
            }
          }
        }
      }
    }
    return { x, y };
  };

  const moveColliding = function (e: CollisionBody, dx: number, dy: number, solidFn?: TileQuery) {
    const len = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(len / (e.r * 0.5)));
    let x = e.x, y = e.y;
    for (let i = 0; i < steps; i++) {
      x += dx / steps; y += dy / steps;
      const p = M.collide(x, y, e.r, solidFn);
      x = p.x; y = p.y;
    }
    const hit = Math.abs(x - (e.x + dx)) > 0.01 || Math.abs(y - (e.y + dy)) > 0.01;
    e.x = core.clamp(x, e.r, M.pw - e.r); e.y = core.clamp(y, e.r, M.ph - e.r);
    return hit;
  };

  /* DDA ray: distance to the first blocking tile along unit vector */
  const raycast: SiteMap['raycast'] = function (x, y, dx, dy, maxD, blockFn) {
    blockFn = blockFn || M.opaque;
    let tx = Math.floor(x / T), ty = Math.floor(y / T);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(T / dx) : Infinity;
    const tdy = dy !== 0 ? Math.abs(T / dy) : Infinity;
    let tmx = dx > 0 ? ((tx + 1) * T - x) / dx : dx < 0 ? (tx * T - x) / dx : Infinity;
    let tmy = dy > 0 ? ((ty + 1) * T - y) / dy : dy < 0 ? (ty * T - y) / dy : Infinity;
    let t = 0;
    for (let n = 0; n < 200; n++) {
      if (tmx < tmy) { t = tmx; tmx += tdx; tx += sx; } else { t = tmy; tmy += tdy; ty += sy; }
      if (t >= maxD) return maxD;
      if (blockFn(tx, ty)) return t;
    }
    return maxD;
  };

  const los: SiteMap['los'] = function (x1, y1, x2, y2, blockFn) {
    const dx = x2 - x1, dy = y2 - y1;
    const d = Math.hypot(dx, dy);
    if (d < 1) return true;
    return M.raycast(x1, y1, dx / d, dy / d, d, blockFn) >= d - 0.5;
  };

  /* Visibility polygon as flat [x0,y0,x1,y1...] */
  const visPoly: SiteMap['visPoly'] = function (x, y, radius, a0, a1, rays, includeCenter) {
    const pts = [];
    if (includeCenter) pts.push(x, y);
    for (let i = 0; i <= rays; i++) {
      const a = a0 + ((a1 - a0) * i) / rays;
      const dx = Math.cos(a), dy = Math.sin(a);
      let d = M.raycast(x, y, dx, dy, radius);
      // Light reaches a little past the wall edge so lamps also light the wall face
      if (d < radius) d += 12;
      pts.push(x + dx * d, y + dy * d);
    }
    return pts;
  };

  const large: SiteMap['large'] = (tx, ty) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (M.solid(tx + i, ty + j)) return false;
    return true;
  };
  // Half-tile spacing gives larger bodies a path down the middle of even-width passages.
  const spacing = T / 2, navW = W * 2, navH = H * 2;
  const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  const navPoint = (i: number): Point => ({ x: (i % navW) * spacing, y: Math.floor(i / navW) * spacing });
  const graphs = new Map<number, { pass: Uint8Array; links: Uint8Array }>();
  const routes = new Map<string, { dist: Float32Array; next: Int32Array }>();

  function navGraph(radius: number) {
    if (M.dirty) { graphs.clear(); routes.clear(); M.dirty = false; }
    const existing = graphs.get(radius);
    if (existing) return existing;
    const pass = new Uint8Array(navW * navH), links = new Uint8Array(pass.length);
    for (let i = 0; i < pass.length; i++) {
      const { x, y } = navPoint(i);
      if (M.open(x, y, radius + 0.5)) pass[i] = 1;
    }
    for (let i = 0; i < pass.length; i++) {
      if (!pass[i]) continue;
      const point = navPoint(i);
      for (let n = 0; n < neighbors.length; n += 2) {
        const [ox, oy] = neighbors[n], j = i + ox + oy * navW;
        // The map border keeps all passable nodes at least one step from the grid edges.
        if (!pass[j]) continue;
        const goal = navPoint(j);
        if (M.canWalk({ ...point, r: radius }, goal.x, goal.y)) {
          links[i] |= 1 << n;
          links[j] |= 1 << (n + 1);
        }
      }
    }
    const graph = { pass, links };
    graphs.set(radius, graph);
    return graph;
  }

  function routeField(goal: number, radius: number, links: Uint8Array) {
    const key = `${goal}/${radius}`;
    const existing = routes.get(key);
    if (existing) return existing;
    const dist = new Float32Array(links.length).fill(Infinity);
    const next = new Int32Array(links.length).fill(-1);
    const heap: [number, number][] = [];
    const push = (d: number, i: number) => {
      heap.push([d, i]);
      let k = heap.length - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
    };
    const pop = () => {
      const top = heap[0], end = heap.pop();
      if (end && heap.length) {
        heap[0] = end; let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1; let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
        }
      }
      return top;
    };
    dist[goal] = 0;
    push(0, goal);
    while (heap.length) {
      const [d, i] = pop();
      if (d > dist[i]) continue;
      for (let n = 0; n < neighbors.length; n++) {
        if (!(links[i] & (1 << n))) continue;
        const [ox, oy] = neighbors[n], j = i + ox + oy * navW;
        // Compare the same precision stored in the field when discarding stale heap entries.
        const nd = Math.fround(d + (ox && oy ? Math.SQRT2 : 1) * spacing);
        if (nd < dist[j]) { dist[j] = nd; next[j] = i; push(nd, j); }
      }
    }
    if (routes.size >= 48) {
      const oldest = routes.keys().next();
      if (!oldest.done) routes.delete(oldest.value);
    }
    const field = { dist, next };
    routes.set(key, field);
    return field;
  }

  const randomFloorNear: SiteMap['randomFloorNear'] = function (x, y, rmin, rmax, needLos) {
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * core.TAU, r = core.rand(rmin, rmax);
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      const tx = Math.floor(px / T), ty = Math.floor(py / T);
      if (M.solid(tx, ty) || !M.large(tx, ty)) continue;
      if (needLos && !M.los(x, y, px, py)) continue;
      return { x: tx * T + T / 2, y: ty * T + T / 2 };
    }
    return null;
  };

  /* Static decoration */
  const labels: MapLabel[] = [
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
  ];

  function stripes(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, a: number) {
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = `rgba(20,18,12,${a})`; g.fillRect(x, y, w, h);
    g.fillStyle = `rgba(214,164,52,${a})`;
    for (let i = -h; i < w + h; i += 16) {
      g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + 8, y + h); g.lineTo(x + i + 8 + h, y); g.lineTo(x + i + h, y); g.closePath(); g.fill();
    }
    g.restore();
  }
  const rgb = (r: number, g: number, b: number) => `rgb(${r | 0},${g | 0},${b | 0})`;
  const floorTile = (x: number, y: number) => {
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    return tx >= 0 && ty >= 0 && tx < W && ty < H && tiles[idx(tx, ty)] !== 1;
  };
  const inRoom = (x: number, y: number, f: number) => floorTile(x, y) && ftype[idx(Math.floor(x / T), Math.floor(y / T))] === f;

  /* Floor decoration, generated once from a fixed seed so every chunk paints the same scene */
  const decor: Decor[] = [];
  function add(x0: number, y0: number, x1: number, y1: number, draw: (g: CanvasRenderingContext2D) => void) {
    decor.push({ x0, y0, x1, y1, draw });
  }
  function stain(x: number, y: number, r: number, squash: number, rot: number, color: string) {
    add(x - r, y - r, x + r, y + r, g => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * squash, rot, 0, core.TAU); g.fill();
    });
  }
  function crack(x: number, y: number, len: number, rnd: () => number) {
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
  }
  function puddle(x: number, y: number, r: number) {
    add(x - r, y - r, x + r, y + r, g => {
      g.fillStyle = 'rgba(8,12,18,0.42)';
      g.beginPath(); g.ellipse(x, y, r, r * 0.55, 0.2, 0, core.TAU); g.fill();
      g.strokeStyle = 'rgba(200,220,255,0.08)'; g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(x, y, r * 0.86, r * 0.45, 0.2, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
    });
  }
  function paintBox(x: number, y: number, w: number, h: number, color: string) {
    add(x, y, x + w, y + h, g => { g.fillStyle = color; g.fillRect(x, y, w, h); });
  }
  function drain(x: number, y: number) {
    add(x - 14, y - 14, x + 14, y + 14, g => {
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(x, y, 12, 0, core.TAU); g.fill();
      g.fillStyle = '#2a2d31'; g.beginPath(); g.arc(x, y, 10, 0, core.TAU); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.6)';
      for (let k = -6; k <= 6; k += 3) g.fillRect(x - 7, y + k - 0.7, 14, 1.4);
    });
  }
  function chevrons(cx: number, cy: number, n: number, gap: number) {
    add(cx - 40, cy - 4, cx + 40, cy + n * gap + 30, g => {
      g.fillStyle = 'rgba(214,164,52,0.24)';
      for (let k = 0; k < n; k++) {
        const y = cy + k * gap;
        g.beginPath(); g.moveTo(cx - 34, y); g.lineTo(cx, y + 18); g.lineTo(cx + 34, y); g.lineTo(cx + 34, y + 8); g.lineTo(cx, y + 26); g.lineTo(cx - 34, y + 8); g.closePath(); g.fill();
      }
    });
  }

  function scatteredRecords(x: number, y: number, angle: number) {
    add(x - 54, y - 54, x + 54, y + 54, g => {
      g.save(); g.translate(x, y); g.rotate(angle);
      g.fillStyle = '#1c1a17a0'; g.fillRect(-15, -14, 26, 34);
      g.fillStyle = '#605749'; g.fillRect(-16, -16, 26, 34);
      for (const [px, py, a] of [[-14, -13, 0], [13, -10, -0.43], [15, 10, 0.36]]) {
        g.save(); g.translate(px, py); g.rotate(a);
        g.fillStyle = '#2223218c'; g.fillRect(1, 2, 16, 22);
        g.fillStyle = '#b5b2a2'; g.fillRect(0, 0, 16, 22);
        g.fillStyle = '#6e443b'; g.fillRect(3, 4, 9, 2);
        g.fillStyle = '#535b5988';
        for (let k = 0; k < 3; k++) g.fillRect(3, 9 + k * 3, 10 - k * 2, 1);
        g.restore();
      }
      g.fillStyle = '#879194'; g.fillRect(-10, -17, 13, 3);
      g.restore();
    });
  }

  function bootPrints(x: number, y: number, angle: number, color: string) {
    add(x - 105, y - 105, x + 105, y + 105, g => {
      g.save(); g.translate(x, y); g.rotate(angle);
      for (let i = 0; i < 7; i++) {
        const dx = i * 14, dy = i % 2 === 0 ? -6 : 6;
        g.globalAlpha = 0.68 - i * 0.075;
        g.fillStyle = color;
        g.fillRect(dx - 5, dy - 2, 3, 4);
        g.fillRect(dx, dy - 2.5, 5.5, 5);
      }
      g.restore();
    });
  }

  (() => {
    const rnd = core.seeded(109);
    // grime everywhere, heavier in service areas
    for (let i = 0; i < W * H * 0.07; i++) {
      const x = rnd() * W * T, y = rnd() * H * T;
      if (!floorTile(x, y)) continue;
      stain(x, y, 10 + rnd() * 42, 0.5 + rnd() * 0.5, rnd() * 3, 'rgba(0,0,0,0.13)');
    }
    for (let i = 0; i < H + 10; i++) {
      const x = rnd() * W * T, y = rnd() * H * T;
      if (inRoom(x, y, FL.concrete) || inRoom(x, y, FL.yard) || inRoom(x, y, FL.depot) || inRoom(x, y, FL.cell) ||
        inRoom(x, y, FL.utility)) crack(x, y, 26 + rnd() * 50, rnd);
    }
    // exterior plaza: crosswalk, bays, puddles
    add(44 * T, 7 * T, 52 * T, 8 * T, g => {
      g.fillStyle = 'rgba(230,230,220,0.2)';
      for (let x = 44 * T + 6; x < 52 * T - 4; x += 16) g.fillRect(x, 7 * T + 4, 8, T - 8);
    });
    for (const x of [35, 39, 56, 60]) paintBox(x * T, 1 * T + 6, 2, 2 * T, 'rgba(230,230,220,0.16)');
    add(44 * T, 1 * T, 52 * T, 1 * T + 10, g => stripes(g, 44 * T, 1 * T, 8 * T, 10, 0.5));
    for (let i = 0; i < 7; i++) puddle((35 + rnd() * 26) * T, (1.5 + rnd() * 5) * T, 18 + rnd() * 26);
    // lobby: entrance mat and polished reflections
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
    // vehicle bay and freight dock: lanes, bays, tyre marks and oil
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
    // atrium inlay ring around the seal
    add(LOGO.x - 130, LOGO.y - 130, LOGO.x + 130, LOGO.y + 130, g => {
      g.fillStyle = '#a6b5c009'; g.beginPath(); g.arc(LOGO.x, LOGO.y, 117, 0, core.TAU); g.fill();
      g.strokeStyle = '#bec5cb32'; g.lineWidth = 3;
      g.beginPath(); g.arc(LOGO.x, LOGO.y, 118, 0, core.TAU); g.stroke();
      g.strokeStyle = '#13171e88'; g.lineWidth = 2;
      g.beginPath(); g.arc(LOGO.x, LOGO.y, 124, 0, core.TAU); g.stroke();
      g.fillStyle = '#d6aa645c';
      for (let i = 0; i < 8; i++) {
        g.save(); g.translate(LOGO.x, LOGO.y); g.rotate(i * Math.PI / 4);
        g.fillRect(111, -2, 15, 4); g.restore();
      }
    });
    // wayfinding stripes
    add(18 * T, 35 * T, 31 * T, 43 * T, g => { g.fillStyle = 'rgba(80,200,170,0.22)'; g.fillRect(18 * T + 6, 42 * T + 20, 13 * T - 12, 3); });
    add(65 * T, 22 * T, 78 * T, 32 * T, g => { g.fillStyle = 'rgba(90,170,255,0.2)'; g.fillRect(65 * T + 6, 31 * T + 20, 13 * T - 12, 3); });
    // server cable trays
    add(80 * T, 29 * T, 93 * T, 43 * T, g => {
      g.fillStyle = 'rgba(0,0,0,0.3)';
      for (const x of [84, 88]) g.fillRect(x * T + 10, 30 * T, 12, 12 * T);
      g.fillStyle = 'rgba(255,190,90,0.08)';
      for (const x of [84, 88]) for (let y = 30 * T + 8; y < 42 * T; y += 24) g.fillRect(x * T + 11, y, 10, 2);
    });
    // containment corridor edge lines, arrows and door hazards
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
    // cell interiors: stains in 173, corrosion in 106
    for (let i = 0; i < 12; i++) {
      const x = (26 + rnd() * 8) * T, y = (50 + rnd() * 7) * T, r = 6 + rnd() * 18;
      stain(x, y, r, 0.6, rnd() * 3, `rgba(${70 + rnd() * 30},${30 + rnd() * 10},20,0.32)`);
    }
    for (let i = 0; i < 30; i++) {
      const x = (61 + rnd() * 10) * T, y = (49 + rnd() * 9) * T, r = 10 + rnd() * 34;
      add(x - r, y - r, x + r, y + r, g => {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(16,10,6,0.75)'); gr.addColorStop(0.7, 'rgba(30,18,10,0.4)'); gr.addColorStop(1, 'rgba(30,18,10,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, core.TAU); g.fill();
      });
    }
    // entry hazard bands for the shafts
    for (const x of [8, 84]) add(x * T, 15 * T, (x + 4) * T, 15 * T + 10, g => stripes(g, x * T, 15 * T, 4 * T, 10, 0.5));
    for (const x of [11, 81]) {
      add(x * T, 48 * T, (x + 5) * T, 48 * T + 10, g => stripes(g, x * T, 48 * T, 5 * T, 10, 0.68));
      chevrons((x + 2.5) * T, 48.65 * T, 2, 31);
    }
    // Painted surrounds and standing water in the pump station
    for (const [x, y] of [[6, 57], [17, 55]]) {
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
    // Recessed wash deck with floor drains and caution strips at each end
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
    // Recessed cargo rails and wheel stops in the transfer dock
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

    // Abandoned shift records and evacuation tracks
    scatteredRecords(49.85 * T, 33.55 * T, -0.32);
    scatteredRecords(51.25 * T, 15.65 * T, 0.44);
    scatteredRecords(78.4 * T, 63.4 * T, -0.7);
    bootPrints(24.1 * T, 40.3 * T, Math.PI / 2 - 0.12, '#242c28');
    bootPrints(13.35 * T, 58.9 * T, Math.PI / 2, '#161c1a');

    // Broken sample in the research lab
    const spill = { x: 69.7 * T, y: 26.1 * T };
    stain(spill.x, spill.y, 34, 0.55, -0.3, '#175563ad');
    add(spill.x - 32, spill.y - 25, spill.x + 31, spill.y + 27, g => {
      g.save(); g.translate(spill.x, spill.y); g.rotate(-0.34);
      g.fillStyle = '#101c24a0'; core.rr(g, -22, -4, 23, 11, 3); g.fill();
      g.fillStyle = '#4d8191'; core.rr(g, -21, -6, 20, 10, 3); g.fill();
      g.fillStyle = '#a4a69c'; g.fillRect(-21, -5, 7, 8);
      g.fillStyle = '#b1e4e993'; g.fillRect(-12, -4.5, 8, 1.4);
      g.fillStyle = '#a0ced293';
      for (const [x, y] of [[3, 1], [12, 6], [18, -3], [21, 10], [5, -9]]) {
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 5, y + 2); g.lineTo(x + 1, y + 4); g.closePath(); g.fill();
      }
      g.restore();
    });

    // Surface-mounted conduits between the pump and the power cabinet
    add(17.65 * T, 58.4 * T, 20.45 * T, 62.65 * T, g => {
      g.save(); g.lineJoin = 'round';
      for (const [offset, color] of [[0, '#473429'], [4, '#84705a']] as const) {
        g.strokeStyle = '#171917c9'; g.lineWidth = 5;
        g.beginPath(); g.moveTo(20.15 * T + offset, 58.55 * T);
        g.lineTo(20.15 * T + offset, 60.7 * T + offset);
        g.lineTo(17.8 * T + offset, 60.7 * T + offset); g.lineTo(17.8 * T + offset, 62.5 * T);
        g.stroke(); g.strokeStyle = color; g.lineWidth = 2; g.stroke();
      }
      g.fillStyle = '#8b8880';
      for (const y of [59.4, 60.15]) g.fillRect(20.15 * T - 4, y * T, 12, 3);
      for (const x of [18.55, 19.4]) g.fillRect(x * T, 60.7 * T - 4, 3, 12);
      g.restore();
    });

    for (const { x, y, angle } of vents) {
      stain(x, y, 29, 0.62, angle, '#10181eb0');
      add(x - 16, y - 16, x + 16, y + 16, g => {
        g.save(); g.translate(x, y); g.rotate(angle);
        g.fillStyle = '#131a1e'; g.fillRect(-10, -12, 20, 24);
        g.fillStyle = '#657075'; g.fillRect(-8, -10, 16, 20);
        g.fillStyle = '#232d33';
        for (let i = -6; i <= 6; i += 4) g.fillRect(i, -8, 2, 16);
        g.restore();
      });
    }
  })();

  // Official SCP Wiki vector shared with the masthead and app icons
  let logoStamp: HTMLCanvasElement | null = null;
  const loadArtwork: SiteMap['loadArtwork'] = signal => {
    const foundationLogo = new Image();
    foundationLogo.addEventListener('load', () => {
      logoStamp = document.createElement('canvas');
      logoStamp.width = logoStamp.height = 256;
      const stamp = core.canvasContext(logoStamp);
      stamp.drawImage(foundationLogo, 0, 0, 256, 256);
      stamp.globalCompositeOperation = 'source-in';
      stamp.fillStyle = '#fff';
      stamp.fillRect(0, 0, 256, 256);
      // The floor can be painted before the image finishes loading
      M.floor?.invalidate(LOGO.x - LOGO.r, LOGO.y - LOGO.r, LOGO.x + LOGO.r, LOGO.y + LOGO.r);
    }, { once: true, signal });
    foundationLogo.src = new URL('icons/seal.svg', document.baseURI).href;
  };

  /* Floor finishes, one tile at a time */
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
        g.beginPath(); g.ellipse(px + hash(x, y, 5) * T, py + hash(x, y, 6) * T, 6 + n * 18, 4 + n * 10, n * 6, 0, core.TAU); g.fill();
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
        g.beginPath(); g.ellipse(px + 16, py + 16, 14, 9, n * 9, 0, core.TAU); g.fill();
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
  }

  /* Soft shadow where floor meets a wall */
  function paintOcclusion(g: CanvasRenderingContext2D, x: number, y: number) {
    const px = x * T, py = y * T;
    for (const [ox, oy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (M.tileAt(x + ox, y + oy) !== 1) continue;
      // The wall face already shades the floor in front of it, so the shadow below a wall is longer
      const reach = oy === -1 ? 22 : 14;
      let gr;
      if (oy === -1) gr = g.createLinearGradient(0, py, 0, py + reach);
      else if (oy === 1) gr = g.createLinearGradient(0, py + T, 0, py + T - reach);
      else if (ox === -1) gr = g.createLinearGradient(px, 0, px + reach, 0);
      else gr = g.createLinearGradient(px + T, 0, px + T - reach, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(px, py, T, T);
    }
  }

  /* Walls read as solid blocks: a dark top, a lit face toward the viewer and thin side bevels */
  const FACE = 12;
  const faceColor: Record<number, string> = {
    [FL.concrete]: '#3b434d', [FL.grate]: '#373f48', [FL.lobby]: '#4f463a', [FL.lab]: '#4d5b6c', [FL.cell]: '#46413a', [FL.rot]: '#3f3329',
    [FL.server]: '#2d3646', [FL.med]: '#4b5f5c', [FL.depot]: '#444b3d', [FL.office]: '#4e4a40', [FL.yard]: '#605f58',
    [FL.utility]: '#4a5049', [FL.decon]: '#4a626b',
  };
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
  function paintWall(g: CanvasRenderingContext2D, x: number, y: number) {
    const px = x * T, py = y * T;
    g.fillStyle = '#12151a'; g.fillRect(px, py, T, T);
    const pattern = topPattern(g);
    if (pattern) { g.fillStyle = pattern; g.fillRect(px, py, T, T); }
    g.fillStyle = 'rgba(0,0,0,0.4)';
    if (!(x & 1)) g.fillRect(px, py, 1, T);
    if (!(y & 1)) g.fillRect(px, py, T, 1);
    if (!(x & 1) && !(y & 1)) { g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(px + 3, py + 3, 1.5, 1.5); }
    const open = (i: number, j: number) => M.tileAt(i, j) !== 1;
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
    g.fillStyle = faceColor[f] ?? faceColor[FL.concrete]; g.fillRect(px, fy, T, FACE);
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
      g.fillStyle = '#d8d2c0'; g.fillRect(px + 11, fy + 3, 10, 3);
    } else if (k < 0.22 && f !== FL.yard && f !== FL.grate) {
      g.fillStyle = f === FL.med ? '#2f7d6e' : f === FL.lab ? '#2a5a8a' : '#6b5a2a'; g.fillRect(px + 8, fy + 3, 16, 5);
    }
  }

  /* Props: drop shadow, a side face toward the viewer, then the top */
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
        g.fillStyle = '#20242a'; g.beginPath(); g.arc(x + w / 2, y + h - 1, 6, 0, core.TAU); g.fill();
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
        g.fillStyle = '#1d1a16'; g.beginPath(); g.arc(x + 16, y + 14, 9, 0, core.TAU); g.fill();
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * core.TAU + k * 3;
          g.fillStyle = i & 1 ? '#3f6b3a' : '#56904c';
          g.beginPath(); g.ellipse(x + 16 + Math.cos(a) * 6, y + 14 + Math.sin(a) * 6, 7, 3.2, a, 0, core.TAU); g.fill();
        }
        g.fillStyle = '#6aa85c'; g.beginPath(); g.arc(x + 16, y + 14, 3, 0, core.TAU); g.fill();
        break;
      case PR.generator:
        block(g, x + 3, y + 3, w - 6, h - 6, '#4b4d42', '#30322a', 7);
        g.fillStyle = 'rgba(0,0,0,0.4)';
        for (let i = 0; i < 4; i++) g.fillRect(x + 10, y + 12 + i * 6, w - 34, 2.5);
        g.fillStyle = '#23252a'; g.beginPath(); g.arc(x + w - 16, y + 16, 7, 0, core.TAU); g.fill();
        g.fillStyle = '#111316'; g.beginPath(); g.arc(x + w - 16, y + 16, 4, 0, core.TAU); g.fill();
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
        g.fillStyle = '#272b2b'; g.beginPath(); g.arc(cx, cy + 3, 37, 0, core.TAU); g.fill();
        const casing = g.createLinearGradient(cx - 33, cy - 31, cx + 30, cy + 31);
        casing.addColorStop(0, '#a79470'); casing.addColorStop(0.55, '#5c6765'); casing.addColorStop(1, '#394346');
        g.fillStyle = casing; g.beginPath(); g.arc(cx, cy, 34, 0, core.TAU); g.fill();
        g.fillStyle = '#171d21'; g.beginPath(); g.arc(cx, cy, 22, 0, core.TAU); g.fill();
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4;
          g.fillStyle = '#c2b9a7'; g.fillRect(cx + Math.cos(angle) * 28 - 1.5, cy + Math.sin(angle) * 28 - 1.5, 3, 3);
          g.save(); g.translate(cx, cy); g.rotate(angle + 0.35);
          g.fillStyle = '#586569'; g.fillRect(5, -1, 14, 4); g.restore();
        }
        g.fillStyle = '#939a8f'; g.beginPath(); g.arc(cx, cy, 7, 0, core.TAU); g.fill();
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
        g.fillStyle = '#2a2f36'; g.beginPath(); g.arc(x + 46, y + 12, 5, 0, core.TAU); g.fill(); g.fillRect(x + 44, y + 12, 4, 8);
        for (let i = 0; i < 3; i++) { g.fillStyle = ['rgba(90,200,230,0.8)', 'rgba(140,230,150,0.8)', 'rgba(230,150,90,0.8)'][i]; g.beginPath(); g.arc(x + 64 + i * 8, y + 12, 3, 0, core.TAU); g.fill(); }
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
    }
  }

  /* Paints every static layer that touches a world rectangle: floors, decoration, props and walls */
  function paintFloor(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
    const tx0 = core.clamp(Math.floor(x0 / T), 0, W - 1), tx1 = core.clamp(Math.floor(x1 / T), 0, W - 1);
    const ty0 = core.clamp(Math.floor(y0 / T), 0, H - 1), ty1 = core.clamp(Math.floor(y1 / T), 0, H - 1);
    g.fillStyle = '#0c0e11';
    g.fillRect(tx0 * T, ty0 * T, (tx1 - tx0 + 1) * T, (ty1 - ty0 + 1) * T);
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (tiles[idx(x, y)] !== 1) paintTile(g, x, y, ftype[idx(x, y)]);
    for (const d of decor) if (d.x1 >= x0 && d.x0 <= x1 && d.y1 >= y0 && d.y0 <= y1) d.draw(g);
    if (logoStamp && LOGO.x + LOGO.r >= x0 && LOGO.x - LOGO.r <= x1 && LOGO.y + LOGO.r >= y0 && LOGO.y - LOGO.r <= y1) {
      g.globalAlpha = 0.075;
      g.drawImage(logoStamp, LOGO.x - LOGO.r, LOGO.y - LOGO.r, LOGO.r * 2, LOGO.r * 2);
      g.globalAlpha = 1;
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const l of M.labels) {
      const reach = l.t.length * l.s * 0.75;
      if (l.x * T + reach < x0 || l.x * T - reach > x1 || l.y * T + reach < y0 || l.y * T - reach > y1) continue;
      g.save();
      g.translate(l.x * T, l.y * T);
      if (l.rot) g.rotate(l.rot);
      g.font = `700 ${l.s}px "Chakra Petch", "IBM Plex Mono", monospace`;
      g.fillStyle = l.color ?? 'rgba(230,226,210,0.19)';
      if (g.letterSpacing !== undefined) g.letterSpacing = '3px';
      g.fillText(l.t, 0, 0);
      g.restore();
    }
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (tiles[idx(x, y)] !== 1) paintOcclusion(g, x, y);
    for (const p of M.props) {
      if ((p.x + p.w) * T + 12 < x0 || p.x * T - 4 > x1 || (p.y + p.h) * T + 12 < y0 || p.y * T - 4 > y1) continue;
      paintProp(g, p);
    }
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (tiles[idx(x, y)] === 1) paintWall(g, x, y);
  }

  const renderFloor: SiteMap['renderFloor'] = function () {
    if (M.floor) { M.floor.invalidate(); return; }
    // Phones get a lighter floor cache. They never zoom in as far as desktop screens.
    const scale = window.matchMedia('(pointer: coarse)').matches ? 1 : 1.5;
    M.floor = new ChunkLayer(M.pw, M.ph, 512, scale, paintFloor, 1);
    buildWallGeometry();
    M.renderMini();
  };
  const drawFloor: SiteMap['drawFloor'] = (ctx, x0, y0, x1, y1) => M.floor?.draw(ctx, x0, y0, x1, y1);
  const warmFloor: SiteMap['warmFloor'] = ms => M.floor?.warm(ms);

  /* Wall outlines drawn above the light buffer so walls stay readable in the dark */
  function buildWallGeometry() {
    const segs: WallEdge[] = [];
    const isW = (x: number, y: number) => M.tileAt(x, y) === 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!isW(x, y)) continue;
      if (!isW(x, y - 1) && y > 0) segs.push(['h', y * T, x * T, x * T + T, 1]);
      if (!isW(x, y + 1) && y < H - 1) segs.push(['h', y * T + T, x * T, x * T + T, -1]);
      if (!isW(x - 1, y) && x > 0) segs.push(['v', x * T, y * T, y * T + T, 1]);
      if (!isW(x + 1, y) && x < W - 1) segs.push(['v', x * T + T, y * T, y * T + T, -1]);
    }
    // merge collinear
    segs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[4] - b[4] || a[1] - b[1] || a[2] - b[2]));
    const merged: WallEdge[] = [];
    for (const s of segs) {
      const m = merged[merged.length - 1];
      if (m && m[0] === s[0] && m[1] === s[1] && m[4] === s[4] && Math.abs(m[3] - s[2]) < 0.5) m[3] = s[3];
      else merged.push([...s]);
    }
    M.wallEdges = merged;
  }

  const drawWalls: SiteMap['drawWalls'] = function (ctx, x0, y0, x1, y1) {
    ctx.strokeStyle = '#3d4550'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const s of M.wallEdges) {
      if (s[0] === 'h') {
        if (s[1] < y0 - 8 || s[1] > y1 + 8 || s[3] < x0 || s[2] > x1) continue;
        ctx.moveTo(s[2], s[1]); ctx.lineTo(s[3], s[1]);
      } else {
        if (s[1] < x0 - 8 || s[1] > x1 + 8 || s[3] < y0 || s[2] > y1) continue;
        ctx.moveTo(s[1], s[2]); ctx.lineTo(s[1], s[3]);
      }
    }
    ctx.stroke();
  };

  const renderMini: SiteMap['renderMini'] = function () {
    const s = 3;
    const c = document.createElement('canvas'); c.width = W * s; c.height = H * s;
    const g = core.canvasContext(c);
    const floorColors: Record<number, string> = {
      [FL.cell]: '#e8b04a2e', [FL.rot]: '#e8b04a2e', [FL.yard]: '#a0aab91a',
      [FL.utility]: '#d6a46635', [FL.decon]: '#8dd5d53c',
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = tiles[idx(x, y)], f = ftype[idx(x, y)];
      if (t === 1) continue;
      g.fillStyle = t === 2 ? 'rgba(160,170,185,0.32)' : floorColors[f] ?? 'rgba(160,170,185,0.16)';
      g.fillRect(x * s, y * s, s, s);
    }
    M.miniCanvas = c; M.miniScale = s;
  };

  /* Precompute occluded lamp polygons once */
  const bakeLamps: SiteMap['bakeLamps'] = function () {
    for (const l of M.lamps) {
      const pts = M.visPoly(l.x, l.y, l.r, 0, core.TAU, 160, false);
      const p = new Path2D();
      p.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
      p.closePath();
      l.path = p;
    }
  };

  /* Gameplay API used by the simulation */

  const open: SiteMap['open'] = function (x, y, r = 0) {
    if (x < r || y < r || x > M.pw - r || y > M.ph - r) return false;
    const x0 = Math.floor((x - r) / T), x1 = Math.floor((x + r) / T);
    const y0 = Math.floor((y - r) / T), y1 = Math.floor((y + r) / T);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (!M.solid(tx, ty)) continue;
      const nx = core.clamp(x, tx * T, tx * T + T), ny = core.clamp(y, ty * T, ty * T + T);
      if ((x - nx) * (x - nx) + (y - ny) * (y - ny) < r * r) return false;
    }
    return true;
  };

  /* Fraction of the segment travelled before a solid tile; padding sweeps a fat line */
  const trace: SiteMap['trace'] = function (x, y, tx, ty, padding = 0) {
    const dx = tx - x, dy = ty - y;
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return 1;
    const ux = dx / d, uy = dy / d;
    let best = M.raycast(x, y, ux, uy, d, M.solid);
    if (padding > 0) {
      const ox = -uy * padding, oy = ux * padding;
      best = Math.min(best, M.raycast(x + ox, y + oy, ux, uy, d, M.solid), M.raycast(x - ox, y - oy, ux, uy, d, M.solid));
    }
    return best >= d ? 1 : best / d;
  };

  const canWalk: SiteMap['canWalk'] = function (unit, tx, ty) {
    const { x, y } = unit;
    // Allow tangent contact, including rounding error from collision resolution.
    const r = unit.r - 1e-6;
    if (!M.open(x, y, r) || !M.open(tx, ty, r) || M.trace(x, y, tx, ty) < 1) return false;
    const x0 = Math.floor((Math.min(x, tx) - r) / T), x1 = Math.floor((Math.max(x, tx) + r) / T);
    const y0 = Math.floor((Math.min(y, ty) - r) / T), y1 = Math.floor((Math.max(y, ty) + r) / T);
    // With clear endpoints and center ray, only the tile corners can intersect the swept circle.
    for (let row = y0; row <= y1; row++) for (let col = x0; col <= x1; col++) {
      if (!M.solid(col, row)) continue;
      const left = col * T, top = row * T;
      if (core.pointSegDist(left, top, x, y, tx, ty) < r ||
        core.pointSegDist(left + T, top, x, y, tx, ty) < r ||
        core.pointSegDist(left, top + T, x, y, tx, ty) < r ||
        core.pointSegDist(left + T, top + T, x, y, tx, ty) < r) return false;
    }
    return true;
  };

  const move: SiteMap['move'] = function (unit, dx, dy, phase) {
    if (phase) {
      unit.x = core.clamp(unit.x + dx, T + unit.r, M.pw - T - unit.r);
      unit.y = core.clamp(unit.y + dy, T + unit.r, M.ph - T - unit.r);
      return false;
    }
    return moveColliding(unit, dx, dy);
  };

  function route(unit: CollisionBody, x: number, y: number) {
    if (M.canWalk(unit, x, y)) return { point: { x, y }, cost: core.dist(unit.x, unit.y, x, y) };
    const { pass, links } = navGraph(unit.r);
    const gx = Math.round(x / spacing), gy = Math.round(y / spacing);
    const goalOpen = M.open(x, y, unit.r);
    let goal = -1, goalDistance = Infinity;
    for (let ny = Math.max(0, gy - 4); ny <= Math.min(navH - 1, gy + 4); ny++) {
      for (let nx = Math.max(0, gx - 4); nx <= Math.min(navW - 1, gx + 4); nx++) {
        const i = ny * navW + nx;
        if (!pass[i]) continue;
        const point = navPoint(i), distance = core.dist2(x, y, point.x, point.y);
        if (distance >= goalDistance || (goalOpen && !M.canWalk({ x, y, r: unit.r }, point.x, point.y))) continue;
        goal = i;
        goalDistance = distance;
      }
    }
    if (goal < 0) return null;
    const { dist, next } = routeField(goal, unit.r, links);
    const sx = Math.round(unit.x / spacing), sy = Math.round(unit.y / spacing);
    let start = -1, cost = Infinity;
    for (let ny = Math.max(0, sy - 2); ny <= Math.min(navH - 1, sy + 2); ny++) {
      for (let nx = Math.max(0, sx - 2); nx <= Math.min(navW - 1, sx + 2); nx++) {
        const i = ny * navW + nx;
        if (!Number.isFinite(dist[i])) continue;
        const point = navPoint(i), travel = dist[i] + core.dist(unit.x, unit.y, point.x, point.y);
        if (travel >= cost || !M.canWalk(unit, point.x, point.y)) continue;
        start = i;
        cost = travel;
      }
    }
    if (start < 0) return null;
    let point = navPoint(start);
    // Skip corners only when the actual body has a clear path to the later waypoint.
    for (let i = next[start]; i >= 0; i = next[i]) {
      const candidate = navPoint(i);
      if (core.dist2(unit.x, unit.y, candidate.x, candidate.y) > (2 * T) ** 2 ||
        !M.canWalk(unit, candidate.x, candidate.y)) break;
      point = candidate;
    }
    return { point, cost: cost + Math.sqrt(goalDistance) };
  }

  const routeCost: SiteMap['routeCost'] = (unit, x, y) => route(unit, x, y)?.cost ?? Infinity;
  const waypoint: SiteMap['waypoint'] = function (unit, x, y) {
    const point = route(unit, x, y)?.point;
    return point && core.dist2(unit.x, unit.y, point.x, point.y) > 0.01 ? point : null;
  };

  M = {
    W, H, T, pw: W * T, ph: H * T, width: W * T, height: H * T, tile: T,
    tiles, ftype, props, labels, cells, doorOpen, entries, start, lockers, lamps, beacons, vents, patrol, surface: 19 * T,
    dirty: false, leds, miniScale: 3, floor: null, miniCanvas: null, wallEdges: [],
    setDoor, reset, tileAt, solid, opaque, solidAt, opaqueAt, collide, raycast, los,
    visPoly, large, randomFloorNear, loadArtwork, renderFloor, drawFloor, warmFloor,
    drawWalls, renderMini, bakeLamps, open, trace, move, canWalk, routeCost, waypoint,
  };
  M.reset();
  return M;
})();
