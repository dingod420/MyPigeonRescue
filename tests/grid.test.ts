import { describe, expect, it } from 'vitest';
import {
  canPlaceFurniture,
  canRemoveFurniture,
  canToggleWindow,
  cellCenter,
  cellsForFootprint,
  footprintFor,
  spanCenter,
  worldToTile,
  canBirdUseFurniture,
} from '../src/state/grid';
import { freshSave } from './helpers';

describe('grid.ts — placement, boundaries and window tiles', () => {
  it('uses a 10x10 tile grid with tile centers from -4.5 to 4.5', () => {
    expect(cellCenter(0)).toBe(-4.5);
    expect(cellCenter(9)).toBe(4.5);
    expect(spanCenter(7, 2)).toBe(3);
    expect(worldToTile(-4.5, -4.5)).toEqual([0, 0]);
    expect(worldToTile(4.5, 4.5)).toEqual([9, 9]);
  });

  it('reserves the Care Bench, front door and starter bowls so furniture cannot be placed there', () => {
    const save = freshSave();
    const bench = canPlaceFurniture(save, 'room_1', 'cozy_ramp', 0, 0, 0);
    expect(bench.ok).toBe(false);
    const door = canPlaceFurniture(save, 'room_1', 'cozy_ramp', 8, 0, 0);
    expect(door.ok).toBe(false);
    const bowl = canPlaceFurniture(save, 'room_1', 'cozy_ramp', 3, 5, 0);
    expect(bowl.ok).toBe(false);
  });

  it('allows placing an owned toy on open floor and rejects out-of-bounds footprints', () => {
    const save = freshSave();
    const ok = canPlaceFurniture(save, 'room_1', 'cozy_ramp', 4, 3, 0);
    expect(ok.ok).toBe(true);
    const oob = canPlaceFurniture(save, 'room_1', 'cozy_ramp', 9, 3, 0);
    expect(oob.ok).toBe(false);
    // Cozy ramp is 2x1; rotated 90 it becomes 1x2.
    expect(footprintFor('cozy_ramp', 90)).toEqual({ w: 1, d: 2 });
    expect(cellsForFootprint(4, 3, 2, 1)).toEqual([[4, 3], [5, 3]]);
  });

  it('keeps hideout furniture removable even when a bird is using it for trust safety', () => {
    const save = freshSave();
    save.rooms.room_1.furniture.push({
      uid: 'f_test_1', itemId: 'cardboard_cubby', x: 6, y: 6, rotation: 0, trustedBirdIds: ['bird_pebble'], noveltySec: 0,
    });
    save.rooms.room_1.furniture.push({
      uid: 'f_test_2', itemId: 'cozy_ramp', x: 5, y: 2, rotation: 0, trustedBirdIds: [], noveltySec: 0,
    });
    expect(canRemoveFurniture(save, 'room_1', 'f_test_1').ok).toBe(true);
    // The starter window is on the back wall; toggling it removes it cleanly.
    const before = save.rooms.room_1.windows.length;
    const off = canToggleWindow(save, 'room_1', 'back', 4, 1);
    expect(off.ok).toBe(true);
    expect(save.rooms.room_1.windows.length).toBe(before);
    // Out-of-range wall tiles are rejected.
    const bad = canToggleWindow(save, 'room_1', 'back', 42, 9);
    expect(bad.ok).toBe(false);
    // Cozy ramp is low-accessible so even a disabled bird can use it without a ramp chain.
    const pebble = save.birds[0];
    pebble.hasPermanentDisability = true;
    const ramp = save.rooms.room_1.furniture.find((f) => f.uid === 'f_test_2')!;
    expect(canBirdUseFurniture(save.rooms.room_1, pebble, ramp)).toBe(true);
  });
});
