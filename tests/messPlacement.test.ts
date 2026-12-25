import { describe, expect, it } from 'vitest';
import { CATALOG } from '../src/data/catalog';
import { bowlCells, careBenchCells, cellCenter, doorCells, furnitureCells, isFreeMessTile, nearestMessTile } from '../src/state/grid';
import type { Nest, RoomState } from '../src/state/types';
import { freshSave, makeStore } from './helpers';

const T = 1_700_000_000_000;

/** Independent check: does anything on the floor cover this tile? */
function covered(room: RoomState, x: number, y: number): boolean {
  if (y < 1) return true;
  for (const [cx, cy] of careBenchCells()) if (cx === x && cy === y) return true;
  for (const [cx, cy] of doorCells()) if (cx === x && cy === y) return true;
  for (const f of room.furniture) for (const [cx, cy] of furnitureCells(f)) if (cx === x && cy === y) return true;
  for (const b of room.bowls) for (const [cx, cy] of bowlCells(b)) if (cx === x && cy === y) return true;
  for (const n of room.nests) if (n.x === x && n.y === y) return true;
  for (const p of room.props) if (!p.carriedBy && p.x === x && p.y === y) return true;
  return false;
}

function place(room: RoomState, uid: string, itemId: string, x: number, y: number): void {
  room.furniture.push({ uid, itemId, x, y, rotation: 0, trustedBirdIds: [], noveltySec: 0 });
}

function clearRoom(room: RoomState): void {
  room.furniture = [];
  room.bowls = [];
  room.props = [];
  room.nests = [];
  room.messes = [];
}

const oneByOne = Object.values(CATALOG).find((c) => c.kind === 'furniture' && c.w === 1 && c.d === 1)!;

describe('v1.25 clear-floor messes and poos', () => {
  it('never picks a tile under furniture, a bowl, a nest, a prop, the Care Bench or the door', () => {
    const save = freshSave();
    const room = save.rooms.room_1;
    clearRoom(room);
    place(room, 'cubby', 'cardboard_cubby', 4, 4); // 2x2 hideout: tiles (4..5, 4..5)
    room.bowls.push({ id: 'seed_t', kind: 'seed', x: 2, y: 6, fill: 1, flagged: false, sanitizeStep: 0 });
    room.bowls.push({ id: 'bath_t', kind: 'water', x: 6, y: 2, fill: 1, flagged: false, sanitizeStep: 0, isBath: true });
    room.nests.push({ id: 'nest_t', roomId: 'room_1', x: 1, y: 5 } as unknown as Nest);
    room.props.push({ id: 'prop_t', itemId: 'twig_bundle', kind: 'twig', x: 8, y: 3, yaw: 0, ageSec: 0, usedSec: 0, carriedBy: null, noveltySec: 0 });
    room.messes.push({ id: 'mess_t', kind: 'pellet', x: 2, y: 2, contaminated: false, createdAtSec: 0 });

    for (const [x, y] of [[4, 4], [5, 5], [2, 6], [7, 3], [1, 5], [8, 3], [0, 1], [9, 1], [2, 2], [5, 0]] as Array<[number, number]>) {
      expect(isFreeMessTile(room, x, y)).toBe(false);
    }
    expect(isFreeMessTile(room, 3, 3)).toBe(true);

    // From every floor tile, the chosen spot is clear and never stacked on an old mess while free tiles remain.
    for (let y = 1; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        const spot = nearestMessTile(room, x, y);
        expect(spot).not.toBeNull();
        const [sx, sy] = spot!;
        expect(covered(room, sx, sy)).toBe(false);
        expect(room.messes.some((m) => m.x === sx && m.y === sy)).toBe(false);
      }
    }

    // If every clear tile already holds a mess, it reuses a clear tile. It never picks a covered one.
    for (let y = 1; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        if (!covered(room, x, y)) room.messes.push({ id: `fill_${x}_${y}`, kind: 'pellet', x, y, contaminated: false, createdAtSec: 0 });
      }
    }
    const reused = nearestMessTile(room, 4, 4);
    expect(reused).not.toBeNull();
    expect(covered(room, reused![0], reused![1])).toBe(false);

    // A room with no clear floor tile gives no spot at all, so nothing can spawn under furniture.
    expect(oneByOne).toBeTruthy();
    let i = 0;
    for (let y = 1; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        if (!covered(room, x, y)) place(room, `fill_${i++}`, oneByOne.id, x, y);
      }
    }
    expect(nearestMessTile(room, 4, 4)).toBeNull();
  });

  it('spawnDroppingMess lands on a clear floor tile even when the bird stands under furniture or a bowl', () => {
    const { store } = makeStore(42, T);
    store.state.birds = [];
    const room = store.activeRoom;
    clearRoom(room);
    place(room, 'cubby', 'cardboard_cubby', 4, 4);
    place(room, 'bed', 'fleece_donut_bed', 6, 4);
    room.bowls.push({ id: 'bath_t', kind: 'water', x: 2, y: 5, fill: 1, flagged: false, sanitizeStep: 0, isBath: true });
    const bird = store.qaAddBird({ name: 'Under', roomId: 'room_1', pos: [cellCenter(4), 0, cellCenter(4)] });

    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const res = store.spawnDroppingMess(bird.id);
      expect(res.ok).toBe(true);
      expect(res.mess).toBeTruthy();
      expect(res.mess!.kind).toBe('pellet');
      expect(covered(room, res.mess!.x, res.mess!.y)).toBe(false);
      expect(seen.has(`${res.mess!.x},${res.mess!.y}`)).toBe(false); // no stacking while clear tiles remain
      seen.add(`${res.mess!.x},${res.mess!.y}`);
    }

    // Bird standing on the middle of the bath bowl: the dropping still lands on clear floor.
    bird.pos = [cellCenter(2), 0, cellCenter(5)];
    const bowlDrop = store.spawnDroppingMess(bird.id);
    expect(bowlDrop.ok).toBe(true);
    expect(covered(room, bowlDrop.mess!.x, bowlDrop.mess!.y)).toBe(false);

    // Show Floor Droppings OFF still keeps tidy sweep markers on clear floor tiles.
    store.state.settings.showFloorDroppings = false;
    const tidyDrop = store.spawnDroppingMess(bird.id);
    expect(tidyDrop.ok).toBe(true);
    expect(['splash', 'cloudy']).toContain(tidyDrop.mess!.kind);
    expect(covered(room, tidyDrop.mess!.x, tidyDrop.mess!.y)).toBe(false);

    // A completely covered room refuses the dropping instead of hiding it under furniture.
    room.messes = [];
    let i = 0;
    for (let y = 1; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        if (!covered(room, x, y)) place(room, `fill_${i++}`, oneByOne.id, x, y);
      }
    }
    const blocked = store.spawnDroppingMess(bird.id);
    expect(blocked.ok).toBe(false);
    expect(room.messes.length).toBe(0);
  });

  it('timed room messes from the active-play tick stay on clear floor tiles too', () => {
    const { store } = makeStore(77, T);
    store.state.birds = [];
    const room = store.activeRoom;
    clearRoom(room);
    place(room, 'cubby', 'cardboard_cubby', 4, 4);
    place(room, 'cubby2', 'cardboard_cubby', 1, 3);
    store.qaAddBird({ name: 'Home', roomId: 'room_1', pos: [cellCenter(4), 0, cellCenter(4)] });

    (store as unknown as { messTimers: Record<string, number> }).messTimers.room_1 = 0.01;
    let spawned = 0;
    for (let i = 0; i < 12 && spawned === 0; i++) {
      const before = room.messes.length;
      store.tick(0.05);
      spawned = room.messes.length - before;
    }
    expect(spawned).toBeGreaterThan(0);
    for (const m of room.messes) expect(covered(room, m.x, m.y)).toBe(false);

    // Trigger a few more timed messes; every one stays on clear floor.
    for (let round = 0; round < 8; round++) {
      (store as unknown as { messTimers: Record<string, number> }).messTimers.room_1 = 0.01;
      store.tick(0.05);
    }
    expect(room.messes.length).toBeGreaterThan(1);
    for (const m of room.messes) expect(covered(room, m.x, m.y)).toBe(false);
  });
});
