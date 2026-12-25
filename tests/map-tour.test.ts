import { describe, expect, it } from 'vitest';
import { map, TILE } from '../src/map';
import { buildTour } from '../src/tour';

describe('Site-109 deterministic facility map', () => {
  it('preserves 164x124 grid dimensions, 3 containment cells, and 15 open lockers', () => {
    expect(map.W).toBe(164);
    expect(map.H).toBe(124);
    expect(map.T).toBe(TILE);
    expect(map.cells).toHaveLength(3);
    expect(map.lockers).toHaveLength(15);

    expect(map.open(map.start.x, map.start.y, 13)).toBe(true);
    for (const locker of map.lockers) {
      expect(map.open(locker.x, locker.y, 10)).toBe(true);
    }
    for (const cell of map.cells) {
      expect(map.open(cell.x, cell.y, 13)).toBe(true);
    }
  });

  it('keeps all 21 perimeter GOC entry points open and pathable across N/W/E/S', () => {
    const startRef = { x: map.start.x, y: map.start.y, r: 12 };
    const expectedCounts = { N: 3, W: 5, E: 8, S: 5 } as const;
    for (const side of ['N', 'W', 'E', 'S'] as const) {
      expect(map.entries[side]).toHaveLength(expectedCounts[side]);
      for (const point of map.entries[side]) {
        expect(map.open(point.x, point.y, 13), `${side} blocked at ${point.x},${point.y}`).toBe(true);
        const cost = map.routeCost(startRef, point.x, point.y);
        expect(Number.isFinite(cost), `${side} unreachable at ${point.x},${point.y}`).toBe(true);
      }
    }
  });

  it('supports doors, collision resolution, line-of-sight, raycast, visibility polygon, movement, and waypoints', () => {
    map.reset();
    expect(map.doorOpen[0]).toBe(false);
    map.setDoor(0, false); // closed = false -> open
    expect(map.doorOpen[0]).toBe(true);
    map.reset();
    expect(map.doorOpen[0]).toBe(false);

    expect(map.solid(0, 0)).toBe(true);
    expect(map.opaque(0, 0)).toBe(true);
    expect(map.solidAt(map.start.x, map.start.y)).toBe(false);

    const body = { x: map.start.x, y: map.start.y, r: 12 };
    map.move(body, 12, 0, false);
    expect(body.x).toBeGreaterThan(map.start.x);
    expect(map.canWalk(body, body.x, body.y)).toBe(true);

    const hitDist = map.raycast(map.start.x, map.start.y, 1, 0, 4000);
    expect(hitDist).toBeGreaterThan(TILE);
    expect(hitDist).toBeLessThan(4000);
    expect(map.los(map.start.x, map.start.y, map.start.x + 2 * TILE, map.start.y)).toBe(true);

    const poly = map.visPoly(map.start.x, map.start.y, 300, -0.5, 0.5, 8, true);
    expect(poly.length).toBeGreaterThanOrEqual(8);

    const wp = map.waypoint({ x: map.start.x, y: map.start.y, r: 12 }, map.entries.N[1].x, map.entries.N[1].y);
    expect(wp).not.toBeNull();
    expect(Number.isFinite(wp!.x)).toBe(true);
    expect(Number.isFinite(wp!.y)).toBe(true);

    const near = map.randomFloorNear(map.start.x, map.start.y, 4 * TILE, 12);
    expect(near).not.toBeNull();
    const col = map.collide(0, 0, 12);
    expect(Number.isFinite(col.x)).toBe(true);
  });

  it('paints the full facility floor without error', () => {
    map.renderFloor();
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    map.drawFloor(ctx, 0, 0, map.pw, map.ph);
    expect(map.floor).not.toBeNull();
  });

  it('switches to outskirts blocking-position layout and back to site109 cleanly', () => {
    try {
      map.setMap('outskirts');
      expect(map.mapId).toBe('outskirts');
      expect(map.cells.length).toBe(3);
      expect(map.entries.N.length).toBeGreaterThan(0);
      expect(map.lockers.length).toBeGreaterThan(0);
      map.renderFloor();
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      map.drawFloor(canvas.getContext('2d')!, 0, 0, map.pw, map.ph);
      expect(map.floor).not.toBeNull();
    } finally {
      map.setMap('site109');
      expect(map.mapId).toBe('site109');
    }
  });
});

describe('camera tour spline builder', () => {
  it('samples positions and headings smoothly across wraparound boundaries', () => {
    const tour = buildTour([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 200 },
      { x: 0, y: 200 },
    ], 30);
    expect(tour.length).toBeGreaterThan(500);

    const p0 = tour.at(0);
    const pWrap = tour.at(tour.length);
    const pNeg = tour.at(-tour.length);
    expect(p0.x).toBeCloseTo(pWrap.x, 3);
    expect(p0.y).toBeCloseTo(pWrap.y, 3);
    expect(pNeg.x).toBeCloseTo(p0.x, 3);
    expect(Number.isFinite(tour.at(tour.length * 0.4).angle)).toBe(true);
  });
});
