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

/* Outskirts blocking-position battlefield: highway kill zone, sandbag firing lines, flank dirt tracks, and 3 outpost bunkers. */
export function buildOutskirtsLayout(ctx: OutskirtsBuildCtx): OutskirtsLayout {
  const T = TILE;
  const { carve, wall, prop } = ctx;

  // Outer valley floor (grass base inside perimeter walls)
  carve(3, 2, 92, 69, FL.grass);

  // North-South main asphalt highway (GOC primary armor/infantry approach)
  carve(38, 1, 20, 47, FL.asphalt);
  // Gravel road shoulders
  carve(36, 2, 2, 46, FL.dirt);
  carve(58, 2, 2, 46, FL.dirt);

  // West & East dirt flank roads merging into the forward blocking zone
  carve(2, 6, 34, 8, FL.dirt);
  carve(60, 6, 36, 8, FL.dirt);
  carve(6, 14, 8, 30, FL.dirt);
  carve(82, 14, 8, 30, FL.dirt);

  // Forward blocking line apron (concrete pad + sandbagged firing steps)
  carve(31, 23, 34, 15, FL.dirt);
  carve(38, 24, 20, 13, FL.asphalt);
  carve(42, 28, 12, 7, FL.concrete);

  // Lateral fallback trench corridor connecting all three flanks in front of the outposts
  carve(6, 42, 84, 6, FL.trench);
  carve(14, 36, 17, 6, FL.dirt);
  carve(65, 36, 17, 6, FL.dirt);

  // Defensive concrete walls framing Outpost A/B/C bunkers (reuse exact DOOR_ROW=48 contract)
  const DOOR_ROW = 48;
  wall(24, 48, 5, 1); wall(31, 48, 5, 1);
  wall(42, 48, 5, 1); wall(49, 48, 5, 1);
  wall(60, 48, 5, 1); wall(67, 48, 5, 1);
  wall(24, 49, 1, 9); wall(35, 49, 1, 9);
  wall(42, 49, 1, 9); wall(53, 49, 1, 9);
  wall(60, 49, 1, 9); wall(71, 49, 1, 9);
  wall(24, 58, 12, 1);
  wall(42, 58, 12, 1);
  wall(60, 58, 12, 1);

  // Bunker interiors
  carve(25, 49, 10, 9, FL.concrete);
  carve(43, 49, 10, 9, FL.concrete);
  carve(61, 49, 10, 9, FL.trench);

  // Rear gravel service loop, command pad & motor pool behind the outposts
  carve(6, 48, 12, 20, FL.dirt);
  carve(78, 48, 12, 20, FL.dirt);
  carve(6, 61, 84, 8, FL.dirt);
  carve(38, 61, 20, 8, FL.tarmac);

  // Forest rock/tree ridge islands that shape sightlines & choke points
  wall(20, 14, 5, 4);
  wall(71, 14, 5, 4);
  wall(22, 31, 3, 2);
  wall(71, 31, 3, 2);

  // Natural tree-line & boulder cover along approaches
  const trees: [number, number, number, number][] = [
    [4, 3, 2, 2], [12, 2, 2, 2], [28, 3, 2, 2], [32, 3, 2, 2],
    [62, 3, 2, 2], [68, 3, 2, 2], [84, 2, 2, 2], [90, 3, 2, 2],
    [16, 16, 2, 2], [26, 16, 2, 2], [68, 16, 2, 2], [78, 16, 2, 2],
    [16, 24, 2, 2], [18, 28, 2, 2], [76, 24, 2, 2], [78, 28, 2, 2],
    [3, 22, 2, 2], [3, 35, 2, 2], [91, 22, 2, 2], [91, 35, 2, 2],
    [3, 52, 2, 2], [91, 52, 2, 2], [19, 68, 2, 2], [74, 68, 2, 2],
  ];
  for (const [tx, ty, tw, th] of trees) prop(tx, ty, tw, th, PR.tree);

  const rocks: [number, number, number, number][] = [
    [29, 15, 2, 1], [65, 15, 2, 1],
    [20, 21, 2, 1], [74, 21, 2, 1],
    [15, 49, 2, 1], [79, 49, 2, 1],
  ];
  for (const [rx, ry, rw, rh] of rocks) prop(rx, ry, rw, rh, PR.rock);

  // North highway roadblock & stalled convoy
  prop(41, 10, 3, 5, PR.truck);
  prop(53, 13, 3, 2, PR.barrier);
  prop(44, 15, 2, 1, PR.wire);
  prop(50, 15, 2, 1, PR.wire);
  prop(36, 18, 2, 1, PR.sandbag);
  prop(58, 18, 2, 1, PR.sandbag);

  // Forward blocking line: sandbag firing nests, Jersey barriers, wire coils & hull-down APC
  prop(40, 25, 3, 1, PR.sandbag); prop(53, 25, 3, 1, PR.sandbag);
  prop(46, 24, 4, 1, PR.barrier);
  prop(34, 27, 2, 1, PR.wire); prop(60, 27, 2, 1, PR.wire);
  prop(39, 32, 3, 1, PR.sandbag); prop(54, 32, 3, 1, PR.sandbag);
  prop(46, 36, 4, 1, PR.sandbag);
  prop(33, 34, 2, 2, PR.pallet); prop(61, 34, 2, 2, PR.pallet);
  prop(31, 25, 1, 1, PR.crate); prop(64, 25, 1, 1, PR.crate);

  // Flank blocking positions (West & East roads)
  prop(10, 20, 3, 1, PR.sandbag); prop(83, 20, 3, 1, PR.sandbag);
  prop(8, 28, 2, 1, PR.wire); prop(86, 28, 2, 1, PR.wire);
  prop(15, 34, 3, 1, PR.barrier); prop(78, 34, 3, 1, PR.barrier);
  prop(25, 36, 3, 1, PR.sandbag); prop(68, 36, 3, 1, PR.sandbag);

  // Secondary trench fallback line props (in front of Outpost A/B/C)
  prop(16, 43, 3, 1, PR.sandbag);
  prop(37, 43, 3, 1, PR.sandbag);
  prop(56, 43, 3, 1, PR.sandbag);
  prop(77, 43, 3, 1, PR.sandbag);
  prop(7, 43, 1, 2, PR.locker);
  prop(88, 43, 1, 2, PR.locker);
  prop(20, 46, 2, 1, PR.crate);
  prop(74, 46, 2, 1, PR.crate);

  // Bunker interiors
  prop(47, 51, 2, 1, PR.console);
  prop(26, 51, 1, 1, PR.crate);
  prop(69, 51, 1, 1, PR.crate);

  // Rear motor pool, AA defense & command logistics
  prop(9, 53, 5, 3, PR.apc);
  prop(82, 53, 3, 5, PR.truck);
  prop(11, 63, 4, 2, PR.container);
  prop(80, 63, 4, 2, PR.container);
  prop(26, 62, 3, 3, PR.aaTurret);
  prop(67, 62, 3, 3, PR.aaTurret);
  prop(44, 65, 2, 2, PR.radar);
  prop(50, 65, 2, 2, PR.generator);
  prop(39, 63, 1, 2, PR.locker);
  prop(56, 63, 1, 2, PR.locker);
  prop(45, 62, 2, 1, PR.sandbag);
  prop(49, 62, 2, 1, PR.sandbag);

  // 3 Defensive Outpost nodes reusing the exact blast-door cell contract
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
      { x: 42 * T, y: 2.5 * T },
      { x: 48 * T, y: 2.5 * T },
      { x: 54 * T, y: 2.5 * T },
    ],
    W: [
      { x: 4.5 * T, y: 8.5 * T },
      { x: 5 * T, y: 11 * T },
      { x: 9 * T, y: 17 * T },
    ],
    E: [
      { x: 91 * T, y: 8.5 * T },
      { x: 90 * T, y: 11 * T },
      { x: 86 * T, y: 17 * T },
    ],
    S: [
      { x: 10 * T, y: 66 * T },
      { x: 48 * T, y: 67.5 * T },
      { x: 86 * T, y: 66 * T },
    ],
  };

  const start: Point = { x: 48 * T, y: 31 * T };
  const lockers: Point[] = [
    { x: 8.65 * T, y: 44 * T },
    { x: 87.35 * T, y: 44 * T },
    { x: 40.65 * T, y: 64 * T },
    { x: 55.35 * T, y: 64 * T },
  ];
  const patrol: Point[] = [
    { x: 48 * T, y: 14 * T }, { x: 48 * T, y: 28 * T }, { x: 48 * T, y: 39 * T },
    { x: 24 * T, y: 24 * T }, { x: 72 * T, y: 24 * T },
    { x: 12 * T, y: 34 * T }, { x: 84 * T, y: 34 * T },
    { x: 22 * T, y: 45 * T }, { x: 48 * T, y: 45 * T }, { x: 74 * T, y: 45 * T },
    { x: 20 * T, y: 64 * T }, { x: 48 * T, y: 64 * T }, { x: 76 * T, y: 64 * T },
  ];

  // Desaturated floodlights & warm amber perimeter work lights matching Site-109 atmosphere
  const lampSpecs: [number, number, number, string, number, number?][] = [
    [43, 6, 260, '#c9dcff', 0.72], [53, 6, 260, '#c9dcff', 0.72],
    [48, 16, 270, '#ffd29b', 0.75, 1],
    [36, 24, 240, '#dce8ff', 0.8], [48, 28, 300, '#ffe2bf', 0.9], [60, 24, 240, '#dce8ff', 0.8],
    [40, 34, 230, '#ffd59a', 0.78], [56, 34, 230, '#ffd59a', 0.78],
    [12, 22, 210, '#ffbf78', 0.65], [84, 22, 210, '#ffbf78', 0.65],
    [14, 36, 210, '#ffaa60', 0.62, 1], [82, 36, 210, '#ffaa60', 0.62],
    ...[12, 24, 36, 48, 60, 72, 84].map((x): [number, number, number, string, number] => [x, 45, 210, '#ff9d5c', 0.65]),
    [30, 53.5, 210, '#e8e2d0', 0.7], [48, 53.5, 210, '#c8f0d0', 0.65], [66, 53.5, 210, '#ffd29b', 0.62, 1],
    [15, 62, 240, '#ffb56b', 0.7], [48, 64, 280, '#d6e2ff', 0.82], [81, 62, 240, '#ffb56b', 0.7],
  ];

  const beacons: Point[] = [
    { x: 38 * T, y: 20 * T }, { x: 58 * T, y: 20 * T },
    { x: 48 * T, y: 31 * T },
    { x: 14 * T, y: 44 * T }, { x: 82 * T, y: 44 * T },
    { x: 30 * T, y: 46.5 * T }, { x: 48 * T, y: 46.5 * T }, { x: 66 * T, y: 46.5 * T },
    { x: 48 * T, y: 64 * T },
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
