export const TILE = 32;

export type MapId = 'site109' | 'outskirts';

/* Floor finishes */
export const FL = {
  concrete: 0, grate: 1, lobby: 2, lab: 3, cell: 4, rot: 5, server: 6, med: 7, depot: 8, office: 9, yard: 10,
  utility: 11, decon: 12, helipad: 13, cryo: 14, reactor: 15, quarantine: 16, vault: 17, tarmac: 18,
  grass: 19, dirt: 20, asphalt: 21, trench: 22,
} as const;

/* Props block movement like walls but never sight */
export const PR = {
  crate: 1, barrier: 2, desk: 3, rack: 4, locker: 5, bench: 6, cubicle: 7, bed: 8, shelf: 9,
  truck: 10, container: 11, planter: 12, generator: 13, bench2: 14, counter: 15, pallet: 16,
  pump: 17, deconPod: 18, turbine: 19, cryoPod: 20, console: 21, railCar: 22, radar: 23,
  bioTank: 24, transformer: 25, aaTurret: 26, apc: 27, serverWall: 28,
  sandbag: 29, tree: 30, wire: 31, rock: 32,
} as const;

/* Stable per-tile noise, so any chunk can be painted alone and still match its neighbours */
export function hash(x: number, y: number, k = 0) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
