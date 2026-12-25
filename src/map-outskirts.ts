import type { Point } from './core';
import * as data from './data';
import type { EntrySide } from './data';
import { FL, PR, TILE } from './map-const';
import type { MapCell } from './map';

export interface OutskirtsBuildCtx {
  carve: (x: number, y: number, w: number, h: number, ft: number) => void;
  wall: (x: number, y: number, w: number, h: number) => void;
  prop: (x: number, y: number, w: number, h: number, type: number) => void;
}

export interface OutskirtsLayout {
  cells: MapCell[];
  entries: Record<EntrySide, Point[]>;
  start: Point;
  lockers: Point[];
  patrol: Point[];
  lampSpecs: [number, number, number, string, number, number?][];
  beacons: Point[];
  surface: number;
}

/* Carve an enclosed building with concrete/custom interior walls and clear doorways. */
function buildRoom(
  ctx: OutskirtsBuildCtx,
  x: number, y: number, w: number, h: number,
  floor: number,
  doors: Array<'n' | 's' | 'e' | 'w'>,
  doorW = 4,
) {
  ctx.wall(x, y, w, h);
  ctx.carve(x + 1, y + 1, w - 2, h - 2, floor);
  const mx = x + Math.floor((w - doorW) / 2);
  const my = y + Math.floor((h - doorW) / 2);
  if (doors.includes('n')) ctx.carve(mx, y, doorW, 1, floor);
  if (doors.includes('s')) ctx.carve(mx, y + h - 1, doorW, 1, floor);
  if (doors.includes('w')) ctx.carve(x, my, 1, doorW, floor);
  if (doors.includes('e')) ctx.carve(x + w - 1, my, 1, doorW, floor);
}

/* Full 164x124 Outskirts battlefield: NO containment rooms.
   Features 6 walled tactical buildings housing all indoor equipment, natural forest/ridge terrain,
   zig-zag trenches, and 3 dispersed strategic Capture Points (A: RELAY, B: LZ-02, C: AA-01). */
export function buildOutskirtsLayout(ctx: OutskirtsBuildCtx): OutskirtsLayout {
  const T = TILE;
  const { carve, wall, prop } = ctx;

  // 1. Base valley turf across the entire 164x124 world
  carve(2, 2, 160, 120, FL.grass);

  // 2. North-South main asphalt highway (x: 38..58) running full height
  carve(38, 1, 20, 121, FL.asphalt);
  carve(36, 2, 2, 120, FL.dirt);
  carve(58, 2, 2, 120, FL.dirt);

  // 3. West Logging Trails & Lumber Pad
  carve(2, 6, 34, 8, FL.dirt);
  carve(5, 14, 8, 28, FL.dirt);
  carve(13, 20, 23, 6, FL.dirt);
  carve(16, 26, 8, 16, FL.dirt);
  carve(4, 34, 32, 7, FL.dirt);
  carve(14, 8, 10, 8, FL.concrete);

  // 4. East Approach & Relay Compound Apron
  carve(60, 6, 60, 8, FL.dirt);
  carve(68, 14, 10, 28, FL.dirt);
  carve(74, 14, 30, 22, FL.dirt);
  carve(101, 20, 19, 7, FL.dirt);
  carve(78, 34, 42, 8, FL.dirt);

  // 5. Far-East Helipad LZ-02 & Hangar Apron
  carve(120, 4, 39, 24, FL.tarmac);
  carve(126, 8, 26, 16, FL.helipad);
  carve(118, 28, 42, 8, FL.dirt);
  carve(120, 34, 40, 28, FL.tarmac);

  // 6. Central Forward Blocking Line & Open Crossroads Plaza (replaces old containment wing)
  carve(30, 22, 36, 17, FL.dirt);
  carve(38, 23, 20, 15, FL.asphalt);
  carve(41, 27, 14, 9, FL.concrete);
  carve(26, 48, 44, 13, FL.dirt);
  carve(38, 48, 20, 13, FL.asphalt);

  // 7. Continuous lateral fallback trench network (x: 6..126) with zig-zag traverses
  carve(6, 42, 120, 6, FL.trench);
  wall(18, 42, 1, 2); wall(28, 45, 1, 2);
  wall(68, 45, 1, 2); wall(78, 42, 1, 2);
  wall(94, 42, 1, 2); wall(106, 45, 1, 2);
  wall(118, 42, 1, 2);

  // 8. South Logistics Roads, Motor Pool & Rail Siding
  carve(6, 48, 16, 44, FL.dirt);
  carve(74, 48, 46, 12, FL.dirt);
  carve(6, 61, 152, 10, FL.dirt);
  carve(6, 71, 30, 22, FL.concrete);
  carve(60, 71, 44, 22, FL.depot);
  carve(104, 71, 54, 18, FL.grate);
  carve(108, 76, 46, 8, FL.concrete);

  // 9. Far-South Perimeter & AA-01 Bastion Ridge
  carve(6, 94, 30, 24, FL.dirt);
  carve(60, 94, 44, 24, FL.dirt);
  carve(104, 94, 54, 24, FL.dirt);
  carve(116, 100, 32, 12, FL.tarmac);

  // 10. Natural rocky ridge islands (chokepoints & cover)
  const ridges: [number, number, number, number][] = [
    [14, 16, 5, 3], [22, 29, 4, 3], [8, 26, 3, 4],
    [62, 15, 4, 5], [70, 28, 4, 3], [104, 29, 5, 3],
    [114, 12, 4, 5], [116, 34, 4, 5],
    [16, 53, 4, 4], [76, 53, 4, 4], [94, 53, 5, 4], [112, 53, 4, 4],
    [28, 74, 5, 4], [64, 74, 5, 4], [96, 86, 5, 3],
    [18, 92, 6, 2], [74, 92, 6, 2], [122, 92, 6, 2],
    [138, 100, 4, 4], [110, 108, 4, 4],
  ];
  for (const [rx, ry, rw, rh] of ridges) wall(rx, ry, rw, rh);

  // 11. Enclosed Tactical Buildings ("Rooms") — ALL indoor equipment stays inside real walls!
  // Room 1: Highway Guardhouse (west of roadblock)
  buildRoom(ctx, 24, 14, 11, 8, FL.office, ['e', 's'], 3);
  prop(26, 16, 3, 1, PR.desk);
  prop(30, 16, 3, 1, PR.console);
  prop(25, 19, 1, 2, PR.locker);
  prop(32, 19, 1, 1, PR.crate);

  // Room 2: Relay Station Bunker (houses Point A electronics)
  buildRoom(ctx, 78, 16, 20, 16, FL.concrete, ['w', 'e', 's'], 4);
  prop(80, 18, 4, 1, PR.serverWall);
  prop(92, 18, 4, 1, PR.serverWall);
  prop(86, 20, 4, 1, PR.console);
  prop(80, 28, 2, 2, PR.generator);
  prop(95, 22, 1, 2, PR.locker);
  // Exterior radar & transformer next to bunker
  prop(99, 25, 2, 2, PR.radar);
  prop(75, 26, 3, 3, PR.transformer);

  // Room 3: Armored Staging Hangar (east bay)
  buildRoom(ctx, 122, 36, 30, 16, FL.tarmac, ['n', 'w', 's'], 6);
  prop(126, 40, 5, 3, PR.apc);
  prop(138, 40, 5, 3, PR.apc);
  prop(146, 46, 4, 2, PR.container);
  prop(124, 46, 2, 2, PR.pallet);
  prop(149, 41, 1, 2, PR.locker);

  // Room 4: West Pump House (inside Fuel Depot)
  buildRoom(ctx, 6, 72, 18, 16, FL.utility, ['e', 's'], 4);
  prop(9, 75, 4, 4, PR.pump);
  prop(16, 75, 4, 4, PR.pump);
  prop(9, 82, 2, 2, PR.generator);
  prop(7, 81, 1, 2, PR.locker);
  // Exterior transformer pad
  prop(25, 81, 3, 3, PR.transformer);

  // Room 5: Underground Ammo Bunker (SW Vault)
  buildRoom(ctx, 6, 96, 22, 18, FL.vault, ['n', 'e'], 4);
  prop(10, 99, 4, 2, PR.container);
  prop(18, 99, 4, 2, PR.container);
  prop(10, 106, 2, 2, PR.pallet);
  prop(20, 106, 2, 2, PR.pallet);
  prop(24, 100, 1, 1, PR.crate);
  prop(8, 108, 1, 2, PR.locker);

  // Room 6: Field Triage Clinic (SE Medical Station)
  buildRoom(ctx, 64, 96, 32, 18, FL.med, ['n', 'w', 'e'], 4);
  prop(68, 99, 1, 2, PR.bed);
  prop(72, 99, 1, 2, PR.bed);
  prop(76, 99, 1, 2, PR.bed);
  prop(84, 99, 2, 3, PR.deconPod);
  prop(90, 99, 2, 3, PR.deconPod);
  prop(68, 108, 3, 1, PR.bench2);
  prop(82, 108, 4, 1, PR.console);
  prop(93, 104, 1, 2, PR.locker);

  // 12. Outdoor Props Only (trees, rocks, sandbags, barriers, wire, vehicles, AA turrets, railcars)
  const trees: [number, number, number, number][] = [
    [4, 2, 2, 2], [10, 2, 2, 2], [28, 2, 2, 2], [32, 2, 2, 2],
    [62, 2, 2, 2], [68, 2, 2, 2], [80, 2, 2, 2], [92, 2, 2, 2], [104, 2, 2, 2], [112, 2, 2, 2],
    [3, 18, 2, 2], [3, 28, 2, 2], [14, 28, 2, 2], [29, 24, 2, 2], [18, 36, 2, 2],
    [3, 49, 2, 2], [3, 62, 2, 2], [3, 76, 2, 2], [3, 98, 2, 2], [3, 114, 2, 2],
    [64, 24, 2, 2], [66, 36, 2, 2], [78, 36, 2, 2], [90, 36, 2, 2], [108, 36, 2, 2],
    [157, 3, 2, 2], [157, 24, 2, 2], [157, 46, 2, 2], [157, 68, 2, 2], [157, 90, 2, 2], [157, 114, 2, 2],
    [10, 117, 2, 2], [28, 117, 2, 2], [66, 117, 2, 2], [84, 117, 2, 2], [100, 117, 2, 2], [128, 117, 2, 2], [148, 117, 2, 2],
  ];
  for (const [tx, ty, tw, th] of trees) prop(tx, ty, tw, th, PR.tree);

  const rocks: [number, number, number, number][] = [
    [65, 15, 2, 1], [20, 21, 2, 1], [74, 21, 2, 1],
    [11, 40, 2, 1], [118, 22, 2, 1],
    [15, 49, 2, 1], [79, 49, 2, 1], [103, 55, 2, 1],
    [24, 86, 2, 1], [68, 86, 2, 1], [114, 96, 2, 1], [144, 113, 2, 1],
  ];
  for (const [rx, ry, rw, rh] of rocks) prop(rx, ry, rw, rh, PR.rock);

  // North highway roadblock & stalled convoy
  prop(41, 9, 3, 5, PR.truck);
  prop(53, 12, 3, 2, PR.barrier);
  prop(44, 15, 2, 1, PR.wire);
  prop(50, 15, 2, 1, PR.wire);
  prop(36, 18, 2, 1, PR.sandbag);
  prop(58, 18, 2, 1, PR.sandbag);

  // Forward blocking line
  prop(40, 25, 3, 1, PR.sandbag); prop(53, 25, 3, 1, PR.sandbag);
  prop(46, 24, 4, 1, PR.barrier);
  prop(34, 27, 2, 1, PR.wire); prop(60, 27, 2, 1, PR.wire);
  prop(39, 32, 3, 1, PR.sandbag); prop(54, 32, 3, 1, PR.sandbag);
  prop(46, 36, 4, 1, PR.sandbag);
  prop(33, 34, 2, 2, PR.pallet); prop(61, 34, 2, 2, PR.pallet);

  // Crossroads Plaza cover (replaces the old 3 containment rooms)
  prop(32, 51, 3, 1, PR.sandbag); prop(61, 51, 3, 1, PR.sandbag);
  prop(46, 53, 4, 1, PR.barrier);
  prop(40, 57, 3, 1, PR.sandbag); prop(53, 57, 3, 1, PR.sandbag);

  // West lumber yard & flank cover
  prop(16, 10, 4, 2, PR.container); prop(21, 11, 2, 2, PR.pallet);
  prop(10, 20, 3, 1, PR.sandbag); prop(8, 24, 2, 1, PR.wire);
  prop(15, 34, 3, 1, PR.barrier); prop(25, 36, 3, 1, PR.sandbag);

  // Fallback trench bays
  prop(14, 43, 3, 1, PR.sandbag); prop(37, 43, 3, 1, PR.sandbag);
  prop(56, 43, 3, 1, PR.sandbag); prop(84, 43, 3, 1, PR.sandbag);
  prop(100, 43, 3, 1, PR.sandbag); prop(112, 43, 3, 1, PR.sandbag);

  // LZ-02 Helipad perimeter defenses
  prop(122, 10, 3, 3, PR.aaTurret); prop(152, 21, 3, 3, PR.aaTurret);
  prop(152, 6, 2, 2, PR.radar);
  prop(122, 22, 3, 1, PR.sandbag); prop(146, 24, 3, 1, PR.sandbag);

  // East Motor Pool outdoor vehicles & cargo
  prop(68, 76, 3, 5, PR.truck); prop(76, 76, 3, 5, PR.truck);
  prop(84, 76, 5, 3, PR.apc); prop(84, 83, 4, 2, PR.container);
  prop(72, 86, 2, 2, PR.pallet); prop(62, 80, 3, 1, PR.barrier);

  // Rail Siding
  prop(112, 78, 5, 2, PR.railCar); prop(124, 78, 5, 2, PR.railCar); prop(136, 78, 5, 2, PR.railCar);
  prop(146, 77, 4, 2, PR.container); prop(118, 73, 3, 1, PR.sandbag); prop(134, 86, 3, 1, PR.sandbag);

  // AA-01 Ridge Bastion outdoor defenses
  prop(120, 103, 3, 3, PR.aaTurret); prop(144, 103, 3, 3, PR.aaTurret);
  prop(130, 104, 2, 2, PR.radar);
  prop(124, 112, 3, 1, PR.sandbag); prop(138, 112, 3, 1, PR.sandbag);
  prop(124, 98, 2, 1, PR.wire); prop(138, 98, 2, 1, PR.wire);

  // 3 Dispersed Capture Points across the full battlefield (NO containment cells!)
  const pointDefs: Array<{ label: string; code: string; x: number; y: number }> = [
    { label: 'A', code: 'RELAY', x: 88, y: 24 },
    { label: 'B', code: 'LZ-02', x: 139, y: 16 },
    { label: 'C', code: 'AA-01', x: 132, y: 108 },
  ];
  const cells: MapCell[] = pointDefs.map((pt, i): MapCell => ({
    index: i,
    door: [pt.x, pt.x + 1],
    doorRow: pt.y,
    x: pt.x * T,
    padY: pt.y * T,
    y: pt.y * T,
    rect: [pt.x - 4, pt.y - 4, 8, 8],
    label: pt.label,
    scp: pt.code,
    anomaly: data.CELLS[i].anomaly,
  }));

  const entries: Record<EntrySide, Point[]> = {
    N: [
      { x: 42 * T, y: 2.5 * T }, { x: 48 * T, y: 2.5 * T }, { x: 54 * T, y: 2.5 * T },
      { x: 136 * T, y: 5.5 * T },
    ],
    W: [
      { x: 4.5 * T, y: 8.5 * T }, { x: 5 * T, y: 12 * T },
      { x: 8 * T, y: 36 * T }, { x: 8 * T, y: 66 * T },
    ],
    E: [
      { x: 156 * T, y: 16 * T }, { x: 156 * T, y: 36 * T },
      { x: 154 * T, y: 80 * T }, { x: 152 * T, y: 108 * T },
    ],
    S: [
      { x: 44 * T, y: 118 * T }, { x: 52 * T, y: 118 * T },
      { x: 108 * T, y: 114 * T }, { x: 132 * T, y: 116 * T },
    ],
  };

  const start: Point = { x: 48 * T, y: 31 * T };
  const lockers: Point[] = [
    { x: 26.65 * T, y: 20 * T },
    { x: 94.35 * T, y: 23 * T },
    { x: 147.65 * T, y: 42 * T },
    { x: 8.65 * T, y: 82 * T },
    { x: 9.65 * T, y: 109 * T },
    { x: 92.35 * T, y: 105 * T },
  ];
  const patrol: Point[] = [
    { x: 48 * T, y: 14 * T }, { x: 48 * T, y: 31 * T }, { x: 48 * T, y: 54 * T },
    { x: 20 * T, y: 12 * T }, { x: 18 * T, y: 36 * T },
    { x: 88 * T, y: 24 * T }, { x: 139 * T, y: 16 * T }, { x: 137 * T, y: 44 * T },
    { x: 15 * T, y: 80 * T }, { x: 48 * T, y: 78 * T }, { x: 80 * T, y: 82 * T }, { x: 130 * T, y: 80 * T },
    { x: 17 * T, y: 105 * T }, { x: 80 * T, y: 105 * T }, { x: 132 * T, y: 108 * T },
  ];

  const lampSpecs: [number, number, number, string, number, number?][] = [
    [43, 6, 260, '#c9dcff', 0.72], [53, 6, 260, '#c9dcff', 0.72],
    [29, 18, 220, '#ffe2bf', 0.8], [48, 16, 260, '#e05a4f', 0.56, 1],
    [36, 24, 240, '#dce8ff', 0.8], [48, 28, 320, '#ffe2bf', 0.92], [60, 24, 240, '#dce8ff', 0.8],
    [48, 54, 260, '#ffd59a', 0.75],
    [88, 24, 280, '#8fe2ff', 0.85], [96, 28, 220, '#a6d2ff', 0.7],
    [132, 16, 280, '#d6e2ff', 0.84], [146, 16, 280, '#d6e2ff', 0.84],
    [137, 44, 280, '#ffb469', 0.82],
    ...[12, 26, 40, 56, 72, 88, 104, 120].map((x): [number, number, number, string, number] => [x, 45, 210, '#ff9d5c', 0.65]),
    [15, 80, 250, '#ffb56b', 0.78], [48, 78, 270, '#dce8ff', 0.8],
    [78, 82, 260, '#ffd498', 0.78], [130, 80, 270, '#dce8ff', 0.76],
    [17, 105, 240, '#d8c298', 0.76], [80, 105, 260, '#9ae6de', 0.82],
    [132, 108, 260, '#e05a4f', 0.58],
  ];

  const beacons: Point[] = [
    { x: 48 * T, y: 16 * T }, { x: 48 * T, y: 31 * T }, { x: 48 * T, y: 54 * T },
    { x: 88 * T, y: 24 * T }, { x: 139 * T, y: 16 * T }, { x: 132 * T, y: 108 * T },
    { x: 137 * T, y: 44 * T }, { x: 80 * T, y: 82 * T }, { x: 80 * T, y: 105 * T },
  ];

  return {
    cells,
    entries,
    start,
    lockers,
    patrol,
    lampSpecs,
    beacons,
    surface: 22 * T,
  };
}
