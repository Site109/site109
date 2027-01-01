import { describe, expect, it } from 'vitest';
import {
  airdropSpot,
  dropClear,
  dropCrowded,
  entryDefense,
  findWeakestDefenseZones,
  inCellBounds,
} from '../src/game-spatial';
import { Operation } from '../src/game';
import { map } from '../src/map';
import type { Device } from '../src/simulation';

describe('spatial defense and drop placement', () => {
  it('scores entries, crowding, cell interiors, and airdrop landing spots', () => {
    const op = new Operation(false, 1, undefined, false, false, false);
    const spatial = {
      player: op.player,
      allies: op.allies,
      enemies: op.enemies,
      devices: op.devices,
      cells: op.cells,
    };

    for (const side of ['N', 'W', 'E', 'S'] as const) {
      expect(entryDefense(spatial, side)).toBeGreaterThanOrEqual(0);
    }

    op.devices.push({
      type: 'sentry',
      x: op.player.x + 40,
      y: op.player.y,
      angle: 0,
      life: 8,
      duration: 8,
      cd: 0,
    } satisfies Device);
    expect(entryDefense({ ...spatial, devices: op.devices }, 'N')).toBeGreaterThanOrEqual(0);

    if (op.allies[0]) {
      expect(entryDefense({ ...spatial, allies: [{ ...op.allies[0], dead: true }] }, 'N')).toBeGreaterThanOrEqual(0);
    }

    expect(dropCrowded(spatial, op.player.x, op.player.y)).toBe(true);
    expect(dropCrowded(spatial, op.player.x + 2400, op.player.y + 2400)).toBe(false);

    const inside = op.cells[0];
    expect(inCellBounds(op.cells, inside.x, inside.y)).toBe(inside);
    expect(dropClear(op.cells, { x: inside.x, y: inside.y })).toBe(false);

    op.player.hp = 0;
    const zones = findWeakestDefenseZones({ ...spatial, player: op.player });
    expect(zones.length).toBeGreaterThan(0);
    const spot = airdropSpot(spatial, map.start);
    expect(Number.isFinite(spot.x)).toBe(true);
    expect(Number.isFinite(spot.y)).toBe(true);
    const fallback = airdropSpot(spatial, { x: 2, y: 2 });
    expect(Number.isFinite(fallback.x)).toBe(true);
    expect(Number.isFinite(fallback.y)).toBe(true);
  });
});
