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

/* Full 164x124 Outskirts battlefield: multi-lane highways, forest trails, rocky ridges, relay station,
   heli LZ, zig-zag trench network, rear bunkers, fuel depot, rail siding, and deep south perimeter. */
export function buildOutskirtsLayout(ctx: OutskirtsBuildCtx): OutskirtsLayout {
  const T = TILE;
  const { carve, wall, prop } = ctx;

  // 1. Base valley turf filling almost the entire 164x124 world
  carve(2, 2, 160, 120, FL.grass);

  // 2. North-South main asphalt highway (x: 38..58) running all the way north-to-south
  carve(38, 1, 20, 47, FL.asphalt);
  carve(36, 2, 2, 46, FL.dirt);
  carve(58, 2, 2, 46, FL.dirt);
  carve(38, 60, 20, 62, FL.asphalt);
  carve(36, 60, 2, 62, FL.dirt);
  carve(58, 60, 2, 62, FL.dirt);

  // 3. West Logging Forest & Creek Trails (x: 2..36, y: 2..48)
  carve(2, 6, 34, 8, FL.dirt);
  carve(5, 14, 8, 28, FL.dirt);
  carve(13, 20, 23, 6, FL.dirt);
  carve(16, 26, 8, 16, FL.dirt);
  carve(4, 34, 28, 7, FL.dirt);
  // Lumber/supply yard pad
  carve(14, 8, 12, 8, FL.concrete);

  // 4. East Relay Station & Pine Ridge (x: 60..118, y: 2..48)
  carve(60, 6, 60, 8, FL.dirt);
  carve(68, 14, 9, 28, FL.dirt);
  carve(77, 16, 24, 18, FL.concrete); // Relay Station compound
  carve(101, 20, 17, 7, FL.dirt);
  carve(82, 34, 36, 8, FL.dirt);

  // 5. Far-East Helipad LZ & Armored Staging (x: 118..162, y: 2..64)
  carve(120, 4, 39, 24, FL.tarmac);
  carve(126, 8, 26, 16, FL.helipad);
  carve(118, 28, 42, 6, FL.dirt);
  carve(122, 34, 38, 26, FL.tarmac); // Armored staging yard
  carve(146, 54, 14, 10, FL.grate);

  // 6. Central Forward Blocking Line & Kill Zone (player spawns at 48,31)
  carve(31, 22, 34, 17, FL.dirt);
  carve(38, 23, 20, 15, FL.asphalt);
  carve(41, 27, 14, 9, FL.concrete);

  // 7. Continuous lateral fallback trench network spanning x: 6..126
  carve(6, 42, 120, 6, FL.trench);
  // Zig-zag trench wall traverses for tactical corners
  wall(18, 42, 1, 2); wall(28, 45, 1, 2);
  wall(68, 45, 1, 2); wall(78, 42, 1, 2);
  wall(94, 42, 1, 2); wall(106, 45, 1, 2);
  wall(118, 42, 1, 2);

  // 8. Three reinforced bunker strongpoints (keep DOOR_ROW=48 contract intact)
  const DOOR_ROW = 48;
  wall(24, 48, 5, 1); wall(31, 48, 5, 1);
  wall(42, 48, 5, 1); wall(49, 48, 5, 1);
  wall(60, 48, 5, 1); wall(67, 48, 5, 1);
  wall(24, 49, 1, 9); wall(35, 49, 1, 9);
  wall(42, 49, 1, 9); wall(53, 49, 1, 9);
  wall(60, 49, 1, 9); wall(71, 49, 1, 9);
  wall(24, 58, 12, 1); wall(42, 58, 12, 1); wall(60, 58, 12, 1);
  carve(25, 49, 10, 9, FL.concrete);
  carve(43, 49, 10, 9, FL.concrete);
  carve(61, 49, 10, 9, FL.trench);

  // 9. South Motor Pool, Fuel Depot & Rail Siding (x: 4..160, y: 59..94)
  carve(6, 48, 16, 44, FL.dirt);
  carve(74, 48, 46, 12, FL.dirt);
  carve(6, 61, 152, 10, FL.dirt);
  carve(6, 71, 30, 22, FL.concrete); // West Fuel Depot
  carve(60, 71, 44, 22, FL.depot);   // East Motor Pool
  carve(104, 71, 54, 18, FL.grate);  // Rail Siding
  carve(108, 76, 46, 8, FL.concrete);

  // 10. Far-South Deep Perimeter: Ammo Depot, Triage Camp & AA Ridge (y: 94..120)
  carve(6, 94, 30, 24, FL.vault);     // SW Ammo Depot
  carve(60, 94, 44, 24, FL.med);      // SE Field Triage Camp
  carve(104, 94, 54, 24, FL.dirt);    // Far-SE AA Ridge
  carve(116, 100, 32, 12, FL.tarmac);

  // 11. Terrain complexity: natural rocky ridge islands & valley chokepoints
  const ridges: [number, number, number, number][] = [
    // West logging ridges
    [14, 16, 5, 3], [26, 18, 6, 4], [22, 29, 4, 3], [8, 26, 3, 4],
    // East pine ridge dividers
    [62, 15, 4, 5], [70, 28, 4, 3], [96, 15, 4, 5], [106, 29, 5, 3],
    // Far-East LZ cover ridges
    [114, 12, 4, 5], [116, 34, 4, 5], [134, 32, 5, 2],
    // Central south flank ridges
    [16, 53, 4, 4], [76, 53, 4, 4], [94, 53, 5, 4], [112, 53, 4, 4],
    // Deep south canyon outcrops
    [28, 74, 5, 4], [64, 74, 5, 4], [96, 86, 5, 3],
    [18, 92, 6, 2], [74, 92, 6, 2], [122, 92, 6, 2],
    [138, 100, 4, 4], [110, 108, 4, 4],
  ];
  for (const [rx, ry, rw, rh] of ridges) wall(rx, ry, rw, rh);

  // 12. Dense forest canopies framing trails, ridges & map perimeter
  const trees: [number, number, number, number][] = [
    // North forest border
    [4, 2, 2, 2], [10, 2, 2, 2], [28, 2, 2, 2], [32, 2, 2, 2],
    [62, 2, 2, 2], [68, 2, 2, 2], [80, 2, 2, 2], [92, 2, 2, 2], [104, 2, 2, 2], [112, 2, 2, 2],
    // West logging woods
    [3, 18, 2, 2], [3, 28, 2, 2], [14, 28, 2, 2], [29, 23, 2, 2], [18, 36, 2, 2],
    [3, 49, 2, 2], [3, 62, 2, 2], [3, 76, 2, 2], [3, 98, 2, 2], [3, 114, 2, 2],
    // East pine forest
    [64, 24, 2, 2], [66, 36, 2, 2], [78, 36, 2, 2], [90, 36, 2, 2], [102, 16, 2, 2], [108, 36, 2, 2],
    // Far-East perimeter
    [157, 3, 2, 2], [157, 24, 2, 2], [157, 46, 2, 2], [157, 68, 2, 2], [157, 90, 2, 2], [157, 114, 2, 2],
    // South valley forest
    [10, 117, 2, 2], [28, 117, 2, 2], [66, 117, 2, 2], [84, 117, 2, 2], [100, 117, 2, 2], [128, 117, 2, 2], [148, 117, 2, 2],
  ];
  for (const [tx, ty, tw, th] of trees) prop(tx, ty, tw, th, PR.tree);

  // 13. Weathered boulder clusters
  const rocks: [number, number, number, number][] = [
    [29, 15, 2, 1], [65, 15, 2, 1], [20, 21, 2, 1], [74, 21, 2, 1],
    [11, 40, 2, 1], [89, 29, 2, 1], [118, 22, 2, 1],
    [15, 49, 2, 1], [79, 49, 2, 1], [103, 55, 2, 1],
    [24, 86, 2, 1], [68, 86, 2, 1], [114, 96, 2, 1], [144, 113, 2, 1],
  ];
  for (const [rx, ry, rw, rh] of rocks) prop(rx, ry, rw, rh, PR.rock);

  // 14. North highway roadblock & stalled convoy
  prop(41, 9, 3, 5, PR.truck);
  prop(53, 12, 3, 2, PR.barrier);
  prop(44, 15, 2, 1, PR.wire);
  prop(50, 15, 2, 1, PR.wire);
  prop(36, 18, 2, 1, PR.sandbag);
  prop(58, 18, 2, 1, PR.sandbag);

  // 15. Forward blocking line: layered sandbag nests, barriers, wire & supply dumps
  prop(40, 25, 3, 1, PR.sandbag); prop(53, 25, 3, 1, PR.sandbag);
  prop(46, 24, 4, 1, PR.barrier);
  prop(34, 27, 2, 1, PR.wire); prop(60, 27, 2, 1, PR.wire);
  prop(39, 32, 3, 1, PR.sandbag); prop(54, 32, 3, 1, PR.sandbag);
  prop(46, 36, 4, 1, PR.sandbag);
  prop(33, 34, 2, 2, PR.pallet); prop(61, 34, 2, 2, PR.pallet);
  prop(31, 25, 1, 1, PR.crate); prop(64, 25, 1, 1, PR.crate);

  // 16. West Lumber Yard & Flank blocking positions
  prop(16, 10, 4, 2, PR.container); prop(21, 11, 2, 2, PR.pallet);
  prop(10, 20, 3, 1, PR.sandbag); prop(8, 24, 2, 1, PR.wire);
  prop(15, 34, 3, 1, PR.barrier); prop(25, 36, 3, 1, PR.sandbag);
  prop(7, 43, 1, 2, PR.locker);

  // 17. East Relay Station compound props
  prop(80, 18, 4, 1, PR.serverWall); prop(88, 18, 4, 1, PR.serverWall);
  prop(84, 23, 2, 2, PR.radar); prop(92, 24, 3, 3, PR.transformer);
  prop(79, 29, 2, 2, PR.generator); prop(87, 30, 4, 1, PR.console);
  prop(78, 21, 3, 1, PR.sandbag); prop(96, 28, 3, 1, PR.sandbag);
  prop(99, 23, 1, 2, PR.locker);

  // 18. Far-East Helipad LZ & Armored Staging props
  prop(122, 10, 3, 3, PR.aaTurret); prop(152, 21, 3, 3, PR.aaTurret);
  prop(152, 6, 2, 2, PR.radar); prop(122, 22, 3, 1, PR.sandbag);
  prop(146, 24, 3, 1, PR.sandbag);
  prop(126, 38, 5, 3, PR.apc); prop(138, 38, 5, 3, PR.apc); prop(150, 38, 5, 3, PR.apc);
  prop(126, 48, 4, 2, PR.container); prop(136, 48, 4, 2, PR.container);
  prop(146, 47, 2, 2, PR.pallet); prop(124, 54, 1, 2, PR.locker);
  prop(132, 44, 2, 1, PR.wire); prop(144, 44, 2, 1, PR.wire);

  // 19. Fallback trench bays & lockers
  prop(14, 43, 3, 1, PR.sandbag); prop(37, 43, 3, 1, PR.sandbag);
  prop(56, 43, 3, 1, PR.sandbag); prop(84, 43, 3, 1, PR.sandbag);
  prop(100, 43, 3, 1, PR.sandbag); prop(112, 43, 3, 1, PR.sandbag);
  prop(123, 43, 1, 2, PR.locker);

  // 20. Bunker interiors
  prop(47, 51, 2, 1, PR.console);
  prop(26, 51, 1, 1, PR.crate);
  prop(69, 51, 1, 1, PR.crate);

  // 21. West Fuel Depot
  prop(9, 73, 4, 4, PR.pump); prop(17, 73, 4, 4, PR.pump);
  prop(9, 82, 3, 3, PR.transformer); prop(16, 83, 2, 2, PR.generator);
  prop(24, 78, 3, 1, PR.sandbag); prop(7, 86, 1, 2, PR.locker);

  // 22. East Motor Pool
  prop(68, 76, 3, 5, PR.truck); prop(76, 76, 3, 5, PR.truck);
  prop(84, 76, 5, 3, PR.apc); prop(84, 83, 4, 2, PR.container);
  prop(72, 86, 2, 2, PR.pallet); prop(62, 80, 3, 1, PR.barrier);
  prop(98, 76, 1, 2, PR.locker);

  // 23. Rail Siding
  prop(112, 78, 5, 2, PR.railCar); prop(124, 78, 5, 2, PR.railCar); prop(136, 78, 5, 2, PR.railCar);
  prop(146, 77, 4, 2, PR.container); prop(118, 73, 3, 1, PR.sandbag); prop(134, 86, 3, 1, PR.sandbag);

  // 24. Far-South Ammo Depot, Field Triage Camp & AA Ridge
  prop(10, 98, 4, 2, PR.container); prop(18, 98, 4, 2, PR.container);
  prop(12, 106, 2, 2, PR.pallet); prop(22, 106, 2, 2, PR.pallet);
  prop(28, 102, 3, 1, PR.sandbag); prop(8, 110, 1, 2, PR.locker);

  prop(66, 98, 1, 2, PR.bed); prop(70, 98, 1, 2, PR.bed); prop(74, 98, 1, 2, PR.bed);
  prop(82, 98, 2, 3, PR.deconPod); prop(88, 98, 2, 3, PR.deconPod);
  prop(68, 107, 3, 1, PR.bench2); prop(82, 107, 4, 1, PR.console);
  prop(96, 102, 1, 2, PR.locker);

  prop(120, 103, 3, 3, PR.aaTurret); prop(144, 103, 3, 3, PR.aaTurret);
  prop(130, 104, 2, 2, PR.radar); prop(124, 112, 3, 1, PR.sandbag); prop(138, 112, 3, 1, PR.sandbag);

  // Keep 3 cell records to satisfy SiteMap/Operation structural invariants (unused in pure survival)
  const cells: MapCell[] = [30, 48, 66].map((cx, i): MapCell => ({
    index: i,
    door: [cx - 1, cx],
    doorRow: DOOR_ROW,
    x: cx * T,
    padY: (DOOR_ROW - 0.5) * T,
    y: (DOOR_ROW + 5.5) * T,
    rect: [cx - 5, DOOR_ROW + 1, 10, 9],
    label: 'ABC'[i],
    scp: data.CELLS[i].scp,
    anomaly: data.CELLS[i].anomaly,
  }));

  const entries: Record<EntrySide, Point[]> = {
    N: [
      { x: 42 * T, y: 2.5 * T }, { x: 48 * T, y: 2.5 * T }, { x: 54 * T, y: 2.5 * T },
      { x: 136 * T, y: 5.5 * T },
    ],
    W: [
      { x: 4.5 * T, y: 8.5 * T }, { x: 5 * T, y: 12 * T },
      { x: 8 * T, y: 36 * T }, { x: 8 * T, y: 78 * T },
    ],
    E: [
      { x: 156 * T, y: 16 * T }, { x: 156 * T, y: 36 * T },
      { x: 154 * T, y: 80 * T }, { x: 152 * T, y: 108 * T },
    ],
    S: [
      { x: 16 * T, y: 114 * T }, { x: 44 * T, y: 118 * T }, { x: 52 * T, y: 118 * T },
      { x: 82 * T, y: 114 * T }, { x: 130 * T, y: 114 * T },
    ],
  };

  const start: Point = { x: 48 * T, y: 31 * T };
  const lockers: Point[] = [
    { x: 8.65 * T, y: 44 * T }, { x: 121.35 * T, y: 44 * T },
    { x: 97.35 * T, y: 24 * T }, { x: 125.65 * T, y: 55 * T },
    { x: 8.65 * T, y: 87 * T }, { x: 96.35 * T, y: 77 * T },
    { x: 9.65 * T, y: 111 * T }, { x: 94.35 * T, y: 103 * T },
  ];
  const patrol: Point[] = [
    { x: 48 * T, y: 14 * T }, { x: 48 * T, y: 31 * T }, { x: 48 * T, y: 45 * T },
    { x: 20 * T, y: 12 * T }, { x: 18 * T, y: 36 * T },
    { x: 86 * T, y: 25 * T }, { x: 138 * T, y: 16 * T }, { x: 140 * T, y: 42 * T },
    { x: 18 * T, y: 78 * T }, { x: 48 * T, y: 78 * T }, { x: 80 * T, y: 82 * T }, { x: 130 * T, y: 80 * T },
    { x: 20 * T, y: 106 * T }, { x: 48 * T, y: 106 * T }, { x: 78 * T, y: 106 * T }, { x: 132 * T, y: 106 * T },
  ];

  const lampSpecs: [number, number, number, string, number, number?][] = [
    [43, 6, 260, '#c9dcff', 0.72], [53, 6, 260, '#c9dcff', 0.72],
    [48, 16, 270, '#ffd29b', 0.75, 1],
    [36, 24, 240, '#dce8ff', 0.8], [48, 28, 320, '#ffe2bf', 0.92], [60, 24, 240, '#dce8ff', 0.8],
    [40, 34, 230, '#ffd59a', 0.78], [56, 34, 230, '#ffd59a', 0.78],
    [20, 12, 230, '#ffbf78', 0.7], [14, 34, 220, '#ffaa60', 0.65, 1],
    [86, 24, 260, '#8fe2ff', 0.8], [94, 32, 230, '#a6d2ff', 0.7],
    [132, 16, 280, '#d6e2ff', 0.82], [146, 16, 280, '#d6e2ff', 0.82],
    [136, 42, 260, '#ffb469', 0.78], [150, 42, 260, '#ffb469', 0.78, 1],
    ...[12, 26, 40, 56, 72, 88, 104, 120].map((x): [number, number, number, string, number] => [x, 45, 220, '#ff9d5c', 0.66]),
    [18, 78, 250, '#ffb56b', 0.76], [48, 78, 270, '#dce8ff', 0.8],
    [78, 82, 260, '#ffd498', 0.78], [130, 80, 270, '#dce8ff', 0.76],
    [18, 104, 240, '#d8c298', 0.74], [48, 106, 260, '#dce8ff', 0.8],
    [78, 104, 250, '#9ae6de', 0.78], [132, 106, 260, '#ffb469', 0.78],
  ];

  const beacons: Point[] = [
    { x: 48 * T, y: 16 * T }, { x: 48 * T, y: 31 * T }, { x: 48 * T, y: 45 * T },
    { x: 20 * T, y: 12 * T }, { x: 86 * T, y: 24 * T },
    { x: 138 * T, y: 16 * T }, { x: 140 * T, y: 42 * T },
    { x: 18 * T, y: 78 * T }, { x: 80 * T, y: 82 * T }, { x: 130 * T, y: 80 * T },
    { x: 20 * T, y: 106 * T }, { x: 78 * T, y: 106 * T }, { x: 132 * T, y: 106 * T },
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
