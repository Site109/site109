import * as core from './core';
import type { Point } from './core';
import type { EntrySide } from './data';
import { map as siteMap } from './map';
import type { Ally, ContainmentCell, Device, Enemy, Player } from './simulation';

export interface SpatialState {
  readonly player: Player;
  readonly allies: readonly Ally[];
  readonly enemies: readonly Enemy[];
  readonly devices: readonly Device[];
  readonly cells: readonly ContainmentCell[];
}

export function entryDefense(state: SpatialState, side: EntrySide): number {
  const pts = siteMap.entries[side];
  const cover = (x: number, y: number, reach: number, weight: number, needSight: boolean) => {
    let nearest = pts[0];
    let best = core.dist2(x, y, nearest.x, nearest.y);
    for (let i = 1; i < pts.length; i++) {
      const d2 = core.dist2(x, y, pts[i].x, pts[i].y);
      if (d2 < best) { best = d2; nearest = pts[i]; }
    }
    const dist = Math.sqrt(best);
    if (dist >= reach) return 0;
    const seen = siteMap.trace(x, y, nearest.x, nearest.y) === 1;
    if (needSight && !seen) return 0;
    return (1 - dist / reach) * weight * (seen ? 1.85 : 1);
  };
  let defense = 0;
  const p = state.player;
  if (p.hp > 0) defense += cover(p.x, p.y, 780, 1.45, false);
  for (const a of state.allies) if (!a.dead) defense += cover(a.x, a.y, 640, 1, false);
  for (const d of state.devices) {
    if (d.type === 'sentry' && d.life > 0) defense += cover(d.x, d.y, 410, 1.7, true);
  }
  return defense;
}

export function inCellBounds(cells: readonly ContainmentCell[], x: number, y: number, padTiles = 0): ContainmentCell | undefined {
  const tx = x / siteMap.tile, ty = y / siteMap.tile;
  return cells.find(c => {
    const [rx, ry, rw, rh] = c.rect;
    // Cover the cell interior plus the blast door row (ry - 1) and corridor margin.
    return tx >= rx - padTiles && ty >= ry - 1 - padTiles && tx < rx + rw + padTiles && ty < ry + rh + padTiles;
  });
}

export function dropClear(cells: readonly ContainmentCell[], pt: Point, padTiles = 0.5): boolean {
  return siteMap.open(pt.x, pt.y, 18) && !inCellBounds(cells, pt.x, pt.y, padTiles);
}

export function dropCrowded(state: SpatialState, x: number, y: number): boolean {
  const gap = 20 ** 2;
  if (state.player.hp > 0 && core.dist2(x, y, state.player.x, state.player.y) < gap) return true;
  for (const e of state.enemies) if (!e.dead && core.dist2(x, y, e.x, e.y) < gap) return true;
  for (const a of state.allies) if (!a.dead && core.dist2(x, y, a.x, a.y) < gap) return true;
  return false;
}

export function findWeakestDefenseZones(state: SpatialState): Point[] {
  const p = state.player;
  const defenders: Point[] = [
    ...(p.hp > 0 ? [p] : []),
    ...state.allies.filter(a => !a.dead),
  ];
  const candidates: Point[] = [
    ...siteMap.patrol,
    ...state.cells.filter(c => c.hp > 0).map(c => ({ x: c.x, y: c.padY - 3 * siteMap.tile })),
  ].filter(pt => dropClear(state.cells, pt, 1) && core.dist(pt.x, pt.y, p.x, p.y) >= 240);

  const pool = candidates.length ? candidates : siteMap.patrol.filter(pt => dropClear(state.cells, pt, 0.5));
  const scored = pool.map(pt => {
    let defense = 0;
    for (const u of defenders) {
      const d = core.dist(u.x, u.y, pt.x, pt.y);
      if (d < 540) {
        defense += 540 - d;
        if (siteMap.trace(u.x, u.y, pt.x, pt.y) === 1) defense += 180;
      }
    }
    // Slightly prefer zones near intact containment cells that have thin coverage.
    const nearCell = state.cells.some(c => c.hp > 0 && core.dist(c.x, c.padY, pt.x, pt.y) < 320);
    if (nearCell) defense -= 90;
    return { pt, defense: defense + core.rand(0, 40) };
  }).sort((a, b) => a.defense - b.defense);

  const chosen: Point[] = [];
  for (const item of scored) {
    if (chosen.every(c => core.dist(c.x, c.y, item.pt.x, item.pt.y) >= 260)) {
      chosen.push(item.pt);
      if (chosen.length >= 2) break;
    }
  }
  return chosen.length ? chosen : [pool[0] || siteMap.patrol[0]];
}

/* A pod has to land in the open, clear of every containment cell/doorway, and walkably connected to the beacon. */
export function airdropSpot(state: SpatialState, zone: Point): Point {
  const body = { x: zone.x, y: zone.y, r: 15 };
  for (let i = 0; i < 18; i++) {
    const needLos = i < 12;
    const pt = siteMap.randomFloorNear(zone.x, zone.y, 28, 130, needLos);
    if (!pt || !dropClear(state.cells, pt, 0.5) || dropCrowded(state, pt.x, pt.y)) continue;
    body.x = pt.x;
    body.y = pt.y;
    if (siteMap.canWalk(body, zone.x, zone.y)) return pt;
  }
  return dropClear(state.cells, zone, 0.5) ? zone : siteMap.patrol.find(pt => dropClear(state.cells, pt, 0.5)) || siteMap.entries.N[1];
}
