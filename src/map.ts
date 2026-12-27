import * as core from './core';
import type { Point } from './core';
import * as data from './data';
import type { CellDefinition, EntrySide } from './data';
import { ChunkLayer } from './layer';
import { FL, hash, PR, TILE } from './map-const';
import type { MapId } from './map-const';
import { buildOutskirtsLayout } from './map-outskirts';
import { createMapPainter } from './map-render';

export { FL, hash, PR, TILE };
export type { MapId };
export interface CollisionBody extends Point { r: number }
export interface MapCell extends Point, CellDefinition {
  index: number; door: [number, number]; doorRow: number; padY: number; rect: [number, number, number, number]; label: string;
}
export interface MapProp extends Point { w: number; h: number; type: number }
interface Lamp extends CollisionBody { color: string; i: number; flicker: boolean; poly: null; path?: Path2D; grad?: CanvasGradient | null }
type WallEdge = [axis: 'h' | 'v', line: number, start: number, end: number, side: number];
type TileQuery = (x: number, y: number) => boolean;
export interface SiteMap {
  W: number; H: number; T: number; pw: number; ph: number;
  width: number; height: number; tile: number;
  tiles: Uint8Array; ftype: Uint8Array; props: MapProp[];
  cells: MapCell[]; doorOpen: boolean[]; entries: Record<EntrySide, Point[]>;
  start: Point; lockers: Point[]; lamps: Lamp[]; beacons: Point[];
  /* Coalition patrol ring, and the y below which units count as inside the facility */
  patrol: Point[]; surface: number;
  leds: (Point & { c: number; ph: number })[];
  mapId: MapId;
  setMap(id: MapId): void;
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

/* Site-109 layout, collision, ray casting, flow fields and static prerender */
export const map: SiteMap = (() => {
  const T = TILE;
  const W = 164, H = 124;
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
    if (type === PR.serverWall) for (let k = x * T + 10; k < (x + w) * T - 8; k += 12) leds.push({ x: k, y: (y + h) * T - 8, c: hash(k, y, 3) < 0.65 ? 0 : 1, ph: hash(x, k, 4) * 10 });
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

  // Service loop behind the cells. Outer shafts and inner airlocks connect to the containment corridor.
  carve(11, 48, 5, 3, FL.grate);
  carve(5, 51, 19, 14, FL.utility);
  carve(12, 51, 3, 12, FL.grate);
  carve(15, 60, 9, 3, FL.grate);
  carve(24, 59, 13, 5, FL.grate);
  carve(37, 48, 3, 11, FL.grate);
  carve(56, 48, 3, 11, FL.grate);
  carve(37, 59, 22, 14, FL.decon);
  carve(59, 65, 14, 5, FL.grate);
  carve(73, 51, 18, 20, FL.depot);
  carve(82, 51, 3, 6, FL.grate);
  carve(81, 48, 5, 3, FL.grate);

  // Expanded East Wing: Helipad H-01, Cryo Annex & Reactor Core
  carve(93, 7, 5, 5, FL.grate);
  carve(98, 2, 26, 16, FL.helipad);
  carve(109, 18, 4, 5, FL.grate);
  carve(93, 34, 5, 4, FL.grate);
  carve(98, 23, 26, 20, FL.cryo);
  carve(90, 44, 23, 4, FL.grate);
  carve(109, 43, 4, 1, FL.grate);
  carve(109, 48, 4, 3, FL.grate);
  carve(91, 57, 7, 4, FL.grate);
  carve(98, 51, 26, 23, FL.reactor);

  // Expanded Deep South Wing: Backup Command, Sub-Level Transit & Lower Freight Bay
  carve(11, 65, 4, 7, FL.grate);
  carve(5, 72, 17, 13, FL.office);
  carve(5, 85, 17, 9, FL.server);
  carve(22, 82, 3, 4, FL.grate);
  carve(41, 73, 3, 5, FL.grate);
  carve(52, 73, 3, 5, FL.grate);
  carve(25, 78, 47, 16, FL.concrete);
  carve(72, 82, 3, 4, FL.grate);
  carve(82, 71, 4, 7, FL.grate);
  carve(109, 74, 4, 4, FL.grate);
  carve(75, 78, 49, 16, FL.depot);

  // Far-East Sector Expansion: AA Bastion H-02, Bio-Containment 2, HV Substation, Armored Hangar
  carve(124, 7, 4, 5, FL.grate);
  carve(128, 2, 32, 18, FL.tarmac);
  carve(142, 20, 4, 4, FL.grate);
  carve(124, 30, 4, 5, FL.grate);
  carve(128, 24, 32, 22, FL.quarantine);
  carve(142, 46, 4, 4, FL.grate);
  carve(124, 59, 4, 5, FL.grate);
  carve(128, 50, 32, 24, FL.reactor);
  carve(142, 74, 4, 4, FL.grate);
  carve(124, 83, 4, 5, FL.grate);
  carve(128, 78, 32, 16, FL.tarmac);

  // Deep South Expansion: Vault Sector 9, Rail Maintenance Yard, Emergency Shelter
  carve(11, 94, 4, 4, FL.grate);
  carve(29, 94, 4, 4, FL.grate);
  carve(5, 98, 31, 20, FL.vault);
  carve(36, 106, 4, 4, FL.grate);
  carve(46, 94, 4, 4, FL.grate);
  carve(63, 94, 4, 4, FL.grate);
  carve(81, 94, 4, 4, FL.grate);
  carve(40, 98, 52, 20, FL.concrete);
  carve(92, 106, 4, 4, FL.grate);
  carve(109, 94, 4, 4, FL.grate);
  carve(142, 94, 4, 4, FL.grate);
  carve(96, 98, 30, 20, FL.decon);
  carve(126, 98, 34, 20, FL.med);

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
  prop(7, 57, 4, 4, PR.pump); prop(17, 55, 4, 4, PR.pump);
  prop(17, 63, 3, 2, PR.generator);
  prop(47, 61, 2, 1, PR.barrier);
  prop(42, 64, 2, 3, PR.deconPod); prop(52, 64, 2, 3, PR.deconPod);
  prop(39, 69, 3, 1, PR.bench2); prop(53, 72, 4, 1, PR.desk);
  prop(73, 53, 4, 2, PR.container); prop(75, 58, 4, 2, PR.container);
  prop(75, 62, 2, 2, PR.pallet); prop(87, 59, 4, 3, PR.container);
  prop(86, 65, 2, 2, PR.pallet); prop(90, 54, 1, 2, PR.locker);
  // East Helipad H-01
  prop(100, 5, 4, 2, PR.container); prop(100, 13, 2, 2, PR.pallet);
  prop(120, 4, 2, 2, PR.radar); prop(120, 12, 2, 1, PR.barrier); prop(105, 15, 2, 1, PR.barrier);
  // Cryo Annex
  prop(101, 25, 2, 3, PR.cryoPod); prop(105, 25, 2, 3, PR.cryoPod);
  prop(116, 25, 2, 3, PR.cryoPod); prop(120, 25, 2, 3, PR.cryoPod);
  prop(109, 31, 4, 1, PR.console);
  prop(101, 35, 3, 1, PR.bench2); prop(117, 35, 3, 1, PR.bench2);
  prop(123, 31, 1, 2, PR.locker);
  // Reactor Core
  prop(103, 56, 4, 4, PR.turbine); prop(115, 56, 4, 4, PR.turbine);
  prop(101, 53, 2, 1, PR.barrier); prop(119, 53, 2, 1, PR.barrier);
  prop(109, 64, 4, 1, PR.console);
  prop(100, 68, 2, 2, PR.generator); prop(120, 68, 2, 2, PR.generator);
  prop(123, 62, 1, 2, PR.locker);
  // Backup Command
  prop(5, 75, 1, 2, PR.locker);
  prop(11, 76, 4, 1, PR.console);
  prop(7, 81, 2, 1, PR.cubicle); prop(17, 81, 2, 1, PR.cubicle);
  prop(6, 86, 1, 4, PR.rack); prop(19, 86, 1, 4, PR.rack);
  prop(12, 92, 3, 1, PR.shelf);
  // Sub-Level Transit
  prop(25, 80, 1, 2, PR.locker);
  prop(32, 81, 2, 1, PR.barrier); prop(38, 81, 2, 1, PR.bench);
  prop(47, 80, 3, 1, PR.desk);
  prop(56, 81, 2, 1, PR.bench); prop(62, 81, 2, 1, PR.barrier);
  prop(31, 88, 5, 2, PR.railCar); prop(58, 88, 5, 2, PR.railCar);
  // Lower Freight Bay
  prop(80, 81, 3, 5, PR.truck);
  prop(90, 81, 4, 2, PR.container); prop(98, 81, 4, 2, PR.container);
  prop(116, 81, 2, 2, PR.pallet);
  prop(92, 89, 2, 2, PR.pallet); prop(106, 84, 2, 1, PR.barrier); prop(114, 88, 4, 2, PR.container);
  // Far-East AA Bastion H-02
  prop(132, 4, 3, 3, PR.aaTurret); prop(153, 13, 3, 3, PR.aaTurret);
  prop(156, 3, 2, 2, PR.radar); prop(129, 13, 3, 5, PR.truck);
  prop(137, 17, 2, 1, PR.barrier); prop(148, 17, 2, 1, PR.barrier);
  // Bio-Containment 2
  prop(131, 26, 2, 2, PR.bioTank); prop(136, 26, 2, 2, PR.bioTank);
  prop(150, 26, 2, 2, PR.bioTank); prop(155, 26, 2, 2, PR.bioTank);
  prop(142, 33, 4, 1, PR.console);
  prop(131, 39, 3, 1, PR.bench2); prop(153, 39, 3, 1, PR.bench2);
  prop(139, 41, 2, 1, PR.barrier); prop(147, 41, 2, 1, PR.barrier);
  prop(159, 34, 1, 2, PR.locker);
  // HV Substation
  prop(131, 53, 3, 3, PR.transformer); prop(142, 53, 3, 3, PR.transformer); prop(153, 53, 3, 3, PR.transformer);
  prop(132, 65, 4, 4, PR.turbine); prop(143, 66, 4, 1, PR.console); prop(155, 67, 2, 2, PR.generator);
  prop(159, 60, 1, 2, PR.locker);
  // Armored Hangar E-3
  prop(131, 81, 5, 3, PR.apc); prop(150, 81, 5, 3, PR.apc);
  prop(142, 82, 2, 1, PR.barrier);
  prop(131, 89, 4, 2, PR.container); prop(143, 89, 2, 2, PR.pallet); prop(152, 89, 4, 2, PR.container);
  // Vault Sector 9
  prop(5, 105, 1, 2, PR.locker);
  prop(8, 102, 4, 1, PR.serverWall); prop(18, 102, 4, 1, PR.serverWall); prop(28, 102, 4, 1, PR.serverWall);
  prop(7, 108, 1, 4, PR.rack); prop(33, 108, 1, 4, PR.rack);
  prop(19, 109, 4, 1, PR.console);
  prop(12, 114, 3, 1, PR.shelf); prop(24, 114, 3, 1, PR.shelf);
  // Rail Maintenance Yard
  prop(40, 101, 1, 2, PR.locker);
  prop(44, 102, 3, 1, PR.bench2); prop(67, 102, 3, 1, PR.bench2);
  prop(57, 101, 4, 4, PR.pump); prop(78, 101, 5, 3, PR.apc);
  prop(45, 112, 5, 2, PR.railCar); prop(70, 112, 5, 2, PR.railCar);
  // Emergency Shelter & Triage
  prop(100, 102, 2, 3, PR.deconPod); prop(105, 102, 2, 3, PR.deconPod);
  prop(116, 102, 2, 3, PR.cryoPod); prop(121, 102, 2, 3, PR.cryoPod);
  prop(101, 112, 3, 1, PR.bench2); prop(117, 112, 3, 1, PR.bench2);
  prop(132, 102, 1, 2, PR.bed); prop(135, 102, 1, 2, PR.bed);
  prop(148, 102, 1, 2, PR.bed); prop(151, 102, 1, 2, PR.bed);
  prop(139, 109, 4, 1, PR.console);
  prop(132, 114, 3, 1, PR.shelf); prop(149, 114, 3, 1, PR.shelf);
  prop(159, 106, 1, 2, PR.locker);

  /* x and padY mark the charge point outside the blast door, y is the cell interior */
  const DOOR_ROW = 48;
  const cells: MapCell[] = [30, 48, 66].map((cx, i): MapCell => ({
    index: i, door: [cx - 1, cx], doorRow: DOOR_ROW, x: cx * T, padY: (DOOR_ROW - 0.5) * T, y: (DOOR_ROW + 5.5) * T,
    rect: [cx - 5, DOOR_ROW + 1, 10, 9], label: 'ABC'[i], scp: data.CELLS[i].scp, anomaly: data.CELLS[i].anomaly,
  }));
  const doorOpen: boolean[] = [false, false, false];
  let navEpoch = 0;
  const setDoor: SiteMap['setDoor'] = function (i, closed) {
    if (M.mapId === 'outskirts') { M.doorOpen[i] = true; return; }
    const c = M.cells[i];
    for (const x of c.door) tiles[idx(x, c.doorRow)] = closed ? 3 : 0;
    M.doorOpen[i] = !closed;
    M.dirty = true;
    navEpoch++;
  };
  const reset: SiteMap['reset'] = function () { for (let i = 0; i < 3; i++) M.setDoor(i, true); };

  const entries: SiteMap['entries'] = {
    N: [{ x: 45.5 * T, y: 2 * T }, { x: 48 * T, y: 2.4 * T }, { x: 50.5 * T, y: 2 * T }],
    W: [
      { x: 6 * T, y: 4.2 * T }, { x: 8 * T, y: 4.6 * T }, { x: 10 * T, y: 4.2 * T },
      { x: 10 * T, y: 18 * T }, { x: 5.5 * T, y: 31 * T },
    ],
    E: [
      { x: 86 * T, y: 4.2 * T }, { x: 88 * T, y: 4.6 * T }, { x: 112 * T, y: 4.2 * T }, { x: 116 * T, y: 4.5 * T },
      { x: 141 * T, y: 4.5 * T }, { x: 147 * T, y: 4.5 * T },
      { x: 157 * T, y: 30 * T }, { x: 157 * T, y: 86 * T },
    ],
    S: [
      { x: 14 * T, y: 106 * T },
      { x: 28 * T, y: 89 * T },
      { x: 86 * T, y: 113 * T },
      { x: 103 * T, y: 91 * T },
      { x: 142 * T, y: 114 * T },
    ],
  };
  const start: Point = { x: 48 * T, y: 31.5 * T };
  const LOGO = { x: 48 * T, y: 29.5 * T, r: 96 };
  const lockers: Point[] = [
    { x: 4.65 * T, y: 32 * T }, { x: 29.35 * T, y: 38 * T }, { x: 66.65 * T, y: 39 * T }, { x: 91.35 * T, y: 34 * T },
    { x: 6.55 * T, y: 54 * T }, { x: 89.45 * T, y: 55 * T },
    { x: 122.35 * T, y: 32 * T }, { x: 122.35 * T, y: 63 * T }, { x: 6.65 * T, y: 76 * T }, { x: 26.65 * T, y: 81 * T },
    { x: 158.35 * T, y: 35 * T }, { x: 158.35 * T, y: 61 * T }, { x: 6.65 * T, y: 106 * T }, { x: 41.65 * T, y: 102 * T }, { x: 158.35 * T, y: 107 * T },
  ];
  const patrol: Point[] = [
    { x: 48 * T, y: 29.5 * T }, { x: 48 * T, y: 40 * T }, { x: 14 * T, y: 46 * T }, { x: 9 * T, y: 36 * T },
    { x: 24 * T, y: 26.5 * T }, { x: 48 * T, y: 12.5 * T }, { x: 71 * T, y: 26.5 * T }, { x: 86 * T, y: 36 * T }, { x: 82 * T, y: 46 * T },
    { x: 83.5 * T, y: 54.5 * T }, { x: 79.5 * T, y: 67.5 * T }, { x: 48 * T, y: 66 * T },
    { x: 30.5 * T, y: 61.5 * T }, { x: 13.5 * T, y: 54.5 * T }, { x: 13.5 * T, y: 46.5 * T },
    { x: 111 * T, y: 9.5 * T }, { x: 111 * T, y: 38 * T }, { x: 111 * T, y: 68 * T },
    { x: 96 * T, y: 86 * T }, { x: 48 * T, y: 84 * T }, { x: 13 * T, y: 80 * T },
    { x: 144 * T, y: 11 * T }, { x: 144 * T, y: 36 * T }, { x: 144 * T, y: 61 * T }, { x: 144 * T, y: 86 * T },
    { x: 21 * T, y: 107 * T }, { x: 66 * T, y: 107 * T }, { x: 130 * T, y: 106 * T },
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
    [38.5, 53.5, 165, '#9ad4d9', 0.6], [57.5, 53.5, 165, '#9ad4d9', 0.6],
    [48, 65.5, 254, '#a1dadf', 0.85], [55.5, 69, 192, '#d3edff', 0.73], [65.5, 67.5, 162, '#bacde1', 0.7],
    [77, 66, 206, '#ffc080', 0.77], [86, 64, 219, '#ffb575', 0.8], [82, 54.5, 220, '#e5e3cf', 0.8],
    [83.5, 49.5, 136, '#ffaf69', 0.65],
    // East Wing & Deep South lights
    [104, 8, 260, '#d6e2ff', 0.8], [118, 9, 260, '#d6e2ff', 0.8], [111, 20, 175, '#bfe6ff', 0.6],
    [104, 30, 230, '#8fe2ff', 0.8], [118, 30, 230, '#8fe2ff', 0.8], [111, 39, 230, '#a6ecff', 0.75],
    [104, 54, 240, '#ffb469', 0.85], [118, 54, 240, '#ffb469', 0.85], [111, 68, 250, '#ff984d', 0.8, 1],
    [13, 68, 165, '#e8be88', 0.6], [13, 79, 230, '#a6d2ff', 0.78], [13, 88, 210, '#7eb4ff', 0.62],
    [35, 83, 240, '#dce8ff', 0.78], [48, 84, 260, '#dce8ff', 0.85], [62, 83, 240, '#dce8ff', 0.78],
    [84, 86, 240, '#ffd498', 0.75], [102, 86, 250, '#ffd498', 0.78], [116, 84, 230, '#ffbf78', 0.72],
    // Far-East & Deepest South lights
    [136, 9, 260, '#d6e2ff', 0.8], [150, 9, 260, '#d6e2ff', 0.8], [144, 22, 175, '#9ce8b8', 0.6],
    [135, 31, 240, '#8ff2bd', 0.8], [152, 31, 240, '#8ff2bd', 0.8], [144, 37, 220, '#b5ffd4', 0.72],
    [135, 59, 250, '#ffb469', 0.85], [152, 59, 250, '#ffb469', 0.85], [144, 62, 230, '#ff984d', 0.78, 1],
    [138, 86, 250, '#ffd28e', 0.78], [152, 86, 250, '#ffd28e', 0.78],
    [14, 106, 230, '#d8c298', 0.75], [27, 106, 230, '#d8c298', 0.75],
    [51, 107, 250, '#dce8ff', 0.8], [67, 107, 260, '#dce8ff', 0.8], [84, 107, 240, '#dce8ff', 0.78],
    [108, 107, 240, '#9ae6de', 0.8], [122, 107, 240, '#9ae6de', 0.8], [144, 107, 250, '#d4fff6', 0.82],
  ];
  const lamps: Lamp[] = lampSpecs.map((l) => ({ x: l[0] * T, y: l[1] * T, r: l[2], color: l[3], i: l[4], flicker: !!l[5], poly: null }));
  const beacons: Point[] = [
    { x: 8.5 * T, y: 44.5 * T }, { x: 87.5 * T, y: 44.5 * T }, { x: 48 * T, y: 37.5 * T },
    { x: 34.5 * T, y: 23.5 * T }, { x: 61.5 * T, y: 23.5 * T }, { x: 10 * T, y: 15.5 * T }, { x: 86 * T, y: 15.5 * T },
    { x: 22.5 * T, y: 61.5 * T }, { x: 57.5 * T, y: 67.5 * T }, { x: 83.5 * T, y: 52.5 * T },
    { x: 111 * T, y: 9.5 * T }, { x: 111 * T, y: 39 * T }, { x: 111 * T, y: 68 * T },
    { x: 48 * T, y: 84 * T }, { x: 13 * T, y: 79 * T }, { x: 96 * T, y: 86 * T },
    { x: 144 * T, y: 11 * T }, { x: 144 * T, y: 36 * T }, { x: 144 * T, y: 61 * T }, { x: 144 * T, y: 86 * T },
    { x: 21 * T, y: 107 * T }, { x: 66 * T, y: 107 * T }, { x: 130 * T, y: 106 * T },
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
  const heapDist = new Float32Array(navW * navH);
  const heapIdx = new Int32Array(navW * navH);
  const wpCache = new WeakMap<CollisionBody, { gx: number; gy: number; wx: number; wy: number; sx: number; sy: number; epoch: number }>();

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
    if (existing) {
      routes.delete(key);
      routes.set(key, existing);
      return existing;
    }
    const dist = new Float32Array(links.length).fill(Infinity);
    const next = new Int32Array(links.length).fill(-1);
    let heapLen = 0;
    const push = (d: number, i: number) => {
      let k = heapLen++;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heapDist[p] <= d) break;
        heapDist[k] = heapDist[p];
        heapIdx[k] = heapIdx[p];
        k = p;
      }
      heapDist[k] = d;
      heapIdx[k] = i;
    };
    dist[goal] = 0;
    push(0, goal);
    while (heapLen > 0) {
      const d = heapDist[0];
      const i = heapIdx[0];
      heapLen--;
      if (heapLen > 0) {
        const endD = heapDist[heapLen];
        const endI = heapIdx[heapLen];
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k;
          let minD = endD;
          if (l < heapLen && heapDist[l] < minD) { m = l; minD = heapDist[l]; }
          if (r < heapLen && heapDist[r] < minD) m = r;
          if (m === k) break;
          heapDist[k] = heapDist[m];
          heapIdx[k] = heapIdx[m];
          k = m;
        }
        heapDist[k] = endD;
        heapIdx[k] = endI;
      }
      if (d > dist[i]) continue;
      for (let n = 0; n < neighbors.length; n++) {
        if (!(links[i] & (1 << n))) continue;
        const [ox, oy] = neighbors[n], j = i + ox + oy * navW;
        // Compare the same precision stored in the field when discarding stale heap entries.
        const nd = Math.fround(d + (ox && oy ? Math.SQRT2 : 1) * spacing);
        if (nd < dist[j]) { dist[j] = nd; next[j] = i; push(nd, j); }
      }
    }
    if (routes.size >= 96) {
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

  /* Static floor and wall painter (lazily initialized on first render/artwork load) */
  let painter: ReturnType<typeof createMapPainter> | null = null;
  const site109Snapshot = {
    tiles: tiles.slice(),
    ftype: ftype.slice(),
    props: props.slice(),
    leds: leds.slice(),
    cells,
    entries,
    start,
    lockers,
    patrol,
    lamps,
    beacons,
    surface: 19 * T,
  };
  let savedLogoStamp: HTMLCanvasElement | null = null;

  const setMap: SiteMap['setMap'] = function (id) {
    if (M.mapId === id) return;
    M.mapId = id;
    if (id === 'outskirts') {
      tiles.fill(1);
      ftype.fill(0);
      props.length = 0;
      leds.length = 0;
      const layout = buildOutskirtsLayout({ carve, wall, prop });
      M.cells = layout.cells;
      M.entries = layout.entries;
      M.start = layout.start;
      M.lockers = layout.lockers;
      M.patrol = layout.patrol;
      M.lamps = layout.lampSpecs.map(l => ({ x: l[0] * T, y: l[1] * T, r: l[2], color: l[3], i: l[4], flicker: !!l[5], poly: null }));
      M.beacons = layout.beacons;
      M.surface = layout.surface;
    } else {
      tiles.set(site109Snapshot.tiles);
      ftype.set(site109Snapshot.ftype);
      props.length = 0;
      props.push(...site109Snapshot.props);
      leds.length = 0;
      leds.push(...site109Snapshot.leds);
      M.cells = site109Snapshot.cells;
      M.entries = site109Snapshot.entries;
      M.start = site109Snapshot.start;
      M.lockers = site109Snapshot.lockers;
      M.patrol = site109Snapshot.patrol;
      M.lamps = site109Snapshot.lamps;
      M.beacons = site109Snapshot.beacons;
      M.surface = site109Snapshot.surface;
    }
    graphs.clear();
    routes.clear();
    painter = null;
    navEpoch++;
    M.reset();
    if (M.floor) {
      const scale = M.floor.scale;
      M.floor = new ChunkLayer(M.pw, M.ph, 512, scale, getPainter().paintFloor, 1);
      if (savedLogoStamp) getPainter().setLogoStamp(savedLogoStamp);
      buildWallGeometry();
      M.renderMini();
      M.bakeLamps();
    }
  };

  const getPainter = () => (painter ??= createMapPainter({ mapId: M.mapId, W, H, tiles, ftype, props, cells: M.cells, tileAt }, LOGO));

  const loadArtwork: SiteMap['loadArtwork'] = signal => {
    const foundationLogo = new Image();
    foundationLogo.addEventListener('load', () => {
      const logoStamp = document.createElement('canvas');
      logoStamp.width = logoStamp.height = 256;
      const stamp = core.canvasContext(logoStamp);
      stamp.drawImage(foundationLogo, 0, 0, 256, 256);
      stamp.globalCompositeOperation = 'source-in';
      stamp.fillStyle = '#fff';
      stamp.fillRect(0, 0, 256, 256);
      savedLogoStamp = logoStamp;
      getPainter().setLogoStamp(logoStamp);
      // The floor can be painted before the image finishes loading
      M.floor?.invalidate(LOGO.x - LOGO.r, LOGO.y - LOGO.r, LOGO.x + LOGO.r, LOGO.y + LOGO.r);
    }, { once: true, signal });
    foundationLogo.src = new URL('icons/seal.svg', document.baseURI).href;
  };

  const renderFloor: SiteMap['renderFloor'] = function () {
    // Low-perf mode uses a lighter floor cache to cut fill rate and chunk bake spikes.
    const scale = core.settings.lowPerf ? 0.55 : window.matchMedia('(pointer: coarse)').matches ? 1 : 1.25;
    if (M.floor && M.floor.scale === scale) { M.floor.invalidate(); return; }
    M.floor = new ChunkLayer(M.pw, M.ph, 512, scale, getPainter().paintFloor, 1);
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
      [FL.helipad]: '#b8c4d424', [FL.cryo]: '#82d8ff34', [FL.reactor]: '#f0a45a30',
      [FL.quarantine]: '#72e0a42e', [FL.vault]: '#d4b8782c', [FL.tarmac]: '#a8b4c422',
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
    if (M.solid(Math.floor(tx / T), Math.floor(ty / T))) return false;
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

  function nearestNavCell(cx: number, cy: number, radius: number, scoreAt: (i: number) => number): { index: number; cost: number } {
    let best = -1, bestCost = Infinity;
    for (let ny = Math.max(0, cy - radius); ny <= Math.min(navH - 1, cy + radius); ny++) {
      for (let nx = Math.max(0, cx - radius); nx <= Math.min(navW - 1, cx + radius); nx++) {
        const i = ny * navW + nx;
        const cost = scoreAt(i);
        if (cost < bestCost) { best = i; bestCost = cost; }
      }
    }
    return { index: best, cost: bestCost };
  }

  function route(unit: CollisionBody, x: number, y: number) {
    if (M.canWalk(unit, x, y)) return { point: { x, y }, cost: core.dist(unit.x, unit.y, x, y) };
    const { pass, links } = navGraph(unit.r);
    const gx = Math.round(x / spacing), gy = Math.round(y / spacing);
    const goalOpen = M.open(x, y, unit.r);
    const { index: goal, cost: goalDistance } = nearestNavCell(gx, gy, 4, (i) => {
      if (!pass[i]) return Infinity;
      const point = navPoint(i);
      if (goalOpen && !M.canWalk({ x, y, r: unit.r }, point.x, point.y)) return Infinity;
      return core.dist2(x, y, point.x, point.y);
    });
    if (goal < 0) return null;
    const { dist, next } = routeField(goal, unit.r, links);
    const sx = Math.round(unit.x / spacing), sy = Math.round(unit.y / spacing);
    const { index: start, cost } = nearestNavCell(sx, sy, 2, (i) => {
      if (!Number.isFinite(dist[i])) return Infinity;
      const point = navPoint(i);
      return M.canWalk(unit, point.x, point.y) ? dist[i] + core.dist(unit.x, unit.y, point.x, point.y) : Infinity;
    });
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
    if (M.canWalk(unit, x, y)) {
      return core.dist2(unit.x, unit.y, x, y) > 0.01 ? { x, y } : null;
    }
    const cached = wpCache.get(unit);
    if (
      cached &&
      cached.epoch === navEpoch &&
      core.dist2(x, y, cached.gx, cached.gy) < 26 * 26 &&
      core.dist2(unit.x, unit.y, cached.sx, cached.sy) < 22 * 22 &&
      core.dist2(unit.x, unit.y, cached.wx, cached.wy) > 20 * 20
    ) {
      return { x: cached.wx, y: cached.wy };
    }
    const point = route(unit, x, y)?.point;
    if (!point || core.dist2(unit.x, unit.y, point.x, point.y) <= 0.01) {
      wpCache.delete(unit);
      return null;
    }
    wpCache.set(unit, { gx: x, gy: y, wx: point.x, wy: point.y, sx: unit.x, sy: unit.y, epoch: navEpoch });
    return point;
  };

  M = {
    W, H, T, pw: W * T, ph: H * T, width: W * T, height: H * T, tile: T,
    tiles, ftype, props, cells, doorOpen, entries, start, lockers, lamps, beacons, patrol, surface: 19 * T,
    mapId: 'site109', setMap, dirty: false, leds, miniScale: 3, floor: null, miniCanvas: null, wallEdges: [],
    setDoor, reset, tileAt, solid, opaque, solidAt, opaqueAt, collide, raycast, los,
    visPoly, large, randomFloorNear, loadArtwork, renderFloor, drawFloor, warmFloor,
    drawWalls, renderMini, bakeLamps, open, trace, move, canWalk, routeCost, waypoint,
  };
  M.reset();
  return M;
})();
