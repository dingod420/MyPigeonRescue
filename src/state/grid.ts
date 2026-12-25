import { ACTIVITIES } from '../data/breeds';
import { CATALOG, getCatalogItem } from '../data/catalog';
import type { CatalogItemDef } from '../data/catalog';
import type { Bowl, Pigeon, PlacedItem, RoomState, RoomZoneId, SaveState, WallSide } from './types';

export const GRID = 10;
export const CELL = 1;

/** v1.3 window sill rule: row 1 has the sill perch. Row 2 stays a skylight window. */
export const WINDOW_PERCH_ROW = 1;
export function windowSillY(row: number): number {
  return row * 1.2 + 0.15;
}
/** v1.3 ramp step rule: a ramp tops out at 0.45 and climbs at most 0.9 per tile. */
export const RAMP_LOW_RISE = 0.45;
export const RAMP_MAX_STEP = 0.9;
export const PERCH_RISE = 1.35;
export const HIGH_PERCH_RISE = 2.2;
export function furnitureRise(itemId: string): number {
  const def = getCatalogItem(itemId);
  if (!def) return 0;
  if (typeof def.rise === 'number') return def.rise;
  if (!def.elevated) return 0;
  if (def.lowAccessible) return RAMP_LOW_RISE;
  if (def.rarity === 'legendary') return HIGH_PERCH_RISE;
  return PERCH_RISE;
}
/** Stepping heights of a ramp, staircase, bridge or tower piece. */
export function furnitureLevels(itemId: string): number[] {
  const def = getCatalogItem(itemId);
  if (!def) return [0];
  if (Array.isArray(def.levels) && def.levels.length > 0) return def.levels;
  return [0, furnitureRise(itemId)];
}
/**
 * v1.4 inclusive path rule: walk a chain of touching ramp pieces. Each step rises at most 0.9 units
 * and no piece may jump more than 0.9 over its own lowest step. Returns the heights a disabled bird can reach.
 */
export function reachableHeights(room: RoomState): Set<number> {
  const reachable = new Set<number>([0]);
  const pathPieces = room.furniture.filter((f) => {
    const def = getCatalogItem(f.itemId);
    return !!def && (def.ramp === true || Array.isArray(def.levels));
  });
  let changed = true;
  let guard = 0;
  while (changed && guard < 12) {
    changed = false;
    guard++;
    for (const piece of pathPieces) {
      const levels = furnitureLevels(piece.itemId);
      if (levels.length < 2) continue;
      const from = levels[0];
      const to = levels[levels.length - 1];
      if (reachable.has(to)) continue;
      const climbOk = levels.every((h, i) => i === 0 || h - levels[i - 1] <= RAMP_MAX_STEP + 0.001);
      if (!climbOk) continue;
      const fromFloor = from <= RAMP_MAX_STEP + 0.001;
      const fromNeighbor = pathPieces.some((other) => {
        if (other.uid === piece.uid || !tilesAdjacent(other, piece)) return false;
        return furnitureLevels(other.itemId).some((h) => reachable.has(h) && h <= from + 0.001 && from - h <= RAMP_MAX_STEP + 0.001);
      });
      if (fromFloor || fromNeighbor) {
        reachable.add(to);
        changed = true;
      }
    }
  }
  return reachable;
}
function tilesAdjacent(a: PlacedItem, b: PlacedItem): boolean {
  const ac = furnitureCells(a);
  const bc = furnitureCells(b);
  for (const [ax, ay] of ac) for (const [bx, by] of bc) {
    if (Math.abs(ax - bx) + Math.abs(ay - by) <= 1) return true;
  }
  return false;
}

/** World coordinate of the center of tile index t (0..9). */
export function cellCenter(t: number): number {
  return t - 4.5;
}

/** World coordinate of the center of a span that starts at `start` and covers `span` tiles. */
export function spanCenter(start: number, span: number): number {
  return start + span / 2 - 5;
}

export function worldToTile(wx: number, wz: number): [number, number] {
  return [Math.floor(wx + 5), Math.floor(wz + 5)];
}

export function tileInBounds(tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < GRID && ty < GRID;
}

export function rotatedFootprint(item: PlacedItem, def: CatalogItemDef): { w: number; d: number } {
  const swap = item.rotation === 90 || item.rotation === 270;
  return swap ? { w: def.d, d: def.w } : { w: def.w, d: def.d };
}

export function footprintFor(itemId: string, rotation: PlacedItem['rotation']): { w: number; d: number } {
  const def = getCatalogItem(itemId);
  if (!def) return { w: 1, d: 1 };
  const swap = rotation === 90 || rotation === 270;
  return swap ? { w: def.d, d: def.w } : { w: def.w, d: def.d };
}

export function cellsForFootprint(x: number, y: number, w: number, d: number): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < d; dy++) cells.push([x + dx, y + dy]);
  return cells;
}

export function furnitureCells(item: PlacedItem): Array<[number, number]> {
  const fp = footprintFor(item.itemId, item.rotation);
  return cellsForFootprint(item.x, item.y, fp.w, fp.d);
}

export function itemWorldCenter(item: PlacedItem): [number, number] {
  const fp = footprintFor(item.itemId, item.rotation);
  return [spanCenter(item.x, fp.w), spanCenter(item.y, fp.d)];
}

export function bowlSpan(bowl: Bowl): number {
  if (bowl.isBath) return 2;
  return 1;
}

export function bowlWorldCenter(bowl: Bowl): [number, number] {
  const span = bowlSpan(bowl);
  return [spanCenter(bowl.x, span), spanCenter(bowl.y, span)];
}

export function bowlCells(bowl: Bowl): Array<[number, number]> {
  const span = bowlSpan(bowl);
  return cellsForFootprint(bowl.x, bowl.y, span, span);
}

export function careBenchCells(): Array<[number, number]> {
  return [
    [0, 0], [1, 0], [2, 0],
    [0, 1], [1, 1], [2, 1],
  ];
}

export function doorCells(): Array<[number, number]> {
  return [
    [8, 0], [9, 0],
    [8, 1], [9, 1],
  ];
}

export function keyOf(x: number, y: number): string {
  return `${x},${y}`;
}

export function reservedCellsForRoom(room: RoomState): Set<string> {
  const reserved = new Set<string>();
  for (const [x, y] of careBenchCells()) reserved.add(keyOf(x, y));
  for (const [x, y] of doorCells()) reserved.add(keyOf(x, y));
  for (const bowl of room.bowls) for (const [x, y] of bowlCells(bowl)) reserved.add(keyOf(x, y));
  return reserved;
}

export function occupiedFurnitureCells(room: RoomState, ignoreUid?: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of room.furniture) {
    if (item.uid === ignoreUid) continue;
    for (const [x, y] of furnitureCells(item)) map.set(keyOf(x, y), item.uid);
  }
  return map;
}

export interface PlacementCheck {
  ok: boolean;
  reason?: string;
}

export function canPlaceFurniture(
  save: SaveState,
  roomId: RoomZoneId,
  itemId: string,
  x: number,
  y: number,
  rotation: PlacedItem['rotation'],
  ignoreUid?: string,
): PlacementCheck {
  const room = save.rooms[roomId];
  const def = getCatalogItem(itemId);
  if (!room || !def) return { ok: false, reason: 'Unknown furniture item.' };
  if (def.kind !== 'furniture') return { ok: false, reason: 'Scatter props are tossed from the Toy Bin instead.' };
  const fp = footprintFor(itemId, rotation);
  if (x < 0 || y < 0 || x + fp.w > GRID || y + fp.d > GRID) return { ok: false, reason: 'That spot is outside the room.' };

  const reserved = reservedCellsForRoom(room);
  const occupied = occupiedFurnitureCells(room, ignoreUid);
  for (const [cx, cy] of cellsForFootprint(x, y, fp.w, fp.d)) {
    const k = keyOf(cx, cy);
    if (reserved.has(k)) {
      const isBench = careBenchCells().some(([bx, by]) => bx === cx && by === cy);
      const isDoor = doorCells().some(([bx, by]) => bx === cx && by === cy);
      if (isBench) return { ok: false, reason: 'The Care Bench corner must stay clear.' };
      if (isDoor) return { ok: false, reason: 'The front door and toy-bin corner must stay clear.' };
      return { ok: false, reason: 'A food or water bowl is already on that tile.' };
    }
    if (occupied.has(k)) return { ok: false, reason: 'Another furniture piece is already there.' };
  }
  return { ok: true };
}

/** Ramp accessibility guard: cannot remove the only ramp when a disabled bird needs it for elevated furniture. */
export function roomNeedsRamp(room: RoomState, save: SaveState, excludeUid?: string): { needed: boolean; birdName?: string; reason?: string } {
  const disabled = save.birds.filter((b) => b.roomId === room.id && b.hasPermanentDisability && b.lifeStage !== 'egg');
  if (disabled.length === 0) return { needed: false };
  const otherRamps = room.furniture.filter((f) => f.uid !== excludeUid && getCatalogItem(f.itemId)?.ramp).length;
  const elevatedNeedingRamp = room.furniture.filter((f) => {
    if (f.uid === excludeUid) return false;
    const def = getCatalogItem(f.itemId);
    return !!def && def.elevated === true && !def.lowAccessible;
  });
  if (otherRamps === 0 && elevatedNeedingRamp.length > 0) {
    return { needed: true, birdName: disabled[0].name, reason: `${disabled[0].name} needs a ramp to reach that perch. Keep at least one ramp.` };
  }
  return { needed: false };
}

export function canRemoveFurniture(save: SaveState, roomId: RoomZoneId, uid: string): PlacementCheck {
  const room = save.rooms[roomId];
  if (!room) return { ok: false, reason: 'Room not found.' };
  const item = room.furniture.find((f) => f.uid === uid);
  if (!item) return { ok: false, reason: 'That item is not placed.' };
  const def = getCatalogItem(item.itemId);
  if (def?.ramp) {
    const rampCheck = roomNeedsRamp(room, save, uid);
    if (rampCheck.needed) return { ok: false, reason: rampCheck.reason };
  }
  // Collateral check: moving another item may leave a disabled bird without a ramp only if no ramp at all exists. The ramp guard above covers the only-ramp case.
  return { ok: true };
}

export function canMoveFurniture(save: SaveState, roomId: RoomZoneId, uid: string, x: number, y: number, rotation: PlacedItem['rotation']): PlacementCheck {
  const room = save.rooms[roomId];
  const item = room?.furniture.find((f) => f.uid === uid);
  if (!room || !item) return { ok: false, reason: 'That item is not placed.' };
  const placed = canPlaceFurniture(save, roomId, item.itemId, x, y, rotation, uid);
  if (!placed.ok) return placed;
  if (getCatalogItem(item.itemId)?.ramp && roomNeedsRamp(room, save, uid).needed) {
    return { ok: false, reason: roomNeedsRamp(room, save, uid).reason };
  }
  return { ok: true };
}

/** Accessibility rule: a disabled bird can reach an item with a ramp, a low-accessibility item, or a floor-level item. */
export function canBirdUseFurniture(room: RoomState, bird: Pigeon, item: PlacedItem): boolean {
  const def = getCatalogItem(item.itemId);
  if (!def) return false;
  if (!bird.hasPermanentDisability) return true;
  if (!def.elevated) return true;
  const need = furnitureRise(item.itemId);
  if ((def.lowAccessible || def.supportsDisabled) && need <= RAMP_LOW_RISE) return true;
  // v1.4: a touching chain of ramp / stair / bridge pieces must climb to the perch with steps of 0.9 or less.
  const reachable = reachableHeights(room);
  return room.furniture.some((f) => {
    if (f.uid === item.uid) return false;
    const fdef = getCatalogItem(f.itemId);
    if (!fdef || !(fdef.ramp === true || Array.isArray(fdef.levels))) return false;
    if (!tilesAdjacent(f, item)) return false;
    return furnitureLevels(f.itemId).some((h) => reachable.has(h) && h + RAMP_MAX_STEP + 0.001 >= need);
  });
}

export function birdsCanReachFavoriteActivity(room: RoomState, bird: Pigeon): boolean {
  if (!ACTIVITIES[bird.favActivity]?.elevated) return true;
  return room.furniture.some((f) => getCatalogItem(f.itemId)?.activity === bird.favActivity && canBirdUseFurniture(room, bird, f));
}

/** Blocked window tiles: wall-mounted Care Bench fixtures and the front door header. */
export function isWindowTileBlocked(wall: WallSide, col: number, row: number, room?: RoomState): boolean {
  if (col < 0 || col >= 10 || row < 0 || row >= 3) return true;
  if (wall === 'back') {
    if (col <= 1 && row <= 1) return true; // Care Bench wall shelf + towel rail
    if (col >= 8 && row <= 1) return true; // Front door frame / header
  }
  if (wall === 'left') {
    // Left wall columns run from the back corner (col 0) toward the front.
    if (col <= 1 && row <= 1) return true; // Care Bench side cabinet + wall-mounted shelf
    if (col === 8 && row === 0) return true; // Toy bin corner cleat
  }
  // Existing wall perch / elevated bed against this wall column: keep the window cutaway clear.
  if (room) {
    for (const f of room.furniture) {
      const fdef = getCatalogItem(f.itemId);
      if (!fdef?.elevated) continue;
      for (const [fx, fy] of furnitureCells(f)) {
        if (wall === 'back' && fy === 0 && fx === col) return true;
        if (wall === 'left' && fx === 0 && fy === col) return true;
      }
    }
  }
  return false;
}

/** v1.3 Decorate Mode: tile directly in front of a hideout opening for the current rotation. */
export function hideoutEntryTile(itemId: string, x: number, y: number, rotation: PlacedItem['rotation']): [number, number] | null {
  const def = getCatalogItem(itemId);
  if (!def?.hideout) return null;
  const fp = footprintFor(itemId, rotation);
  if (rotation === 0) return [Math.max(0, Math.min(GRID - 1, x + Math.floor(fp.w / 2))), Math.min(GRID - 1, y + fp.d)];
  if (rotation === 90) return [Math.max(0, x - 1), Math.max(0, Math.min(GRID - 1, y + Math.floor(fp.d / 2)))];
  if (rotation === 180) return [Math.max(0, Math.min(GRID - 1, x + Math.floor(fp.w / 2))), Math.max(0, y - 1)];
  return [Math.min(GRID - 1, x + fp.w), Math.max(0, Math.min(GRID - 1, y + Math.floor(fp.d / 2)))];
}

export function canToggleWindow(
  save: SaveState,
  roomId: RoomZoneId,
  wall: WallSide,
  col: number,
  row: number,
): PlacementCheck & { removing?: boolean } {
  const room = save.rooms[roomId];
  if (!room) return { ok: false, reason: 'Room not found.' };
  if (col < 0 || col >= 10 || row < 0 || row >= 3) return { ok: false, reason: 'Pick a wall tile on the grid.' };
  const exists = room.windows.find((w) => w.wall === wall && w.col === col && w.row === row);
  if (exists) return { ok: true, removing: true };
  if (isWindowTileBlocked(wall, col, row, room)) {
    return { ok: false, reason: 'A wall-mounted fixture is in the way. Pick an empty wall tile.' };
  }
  return { ok: true, removing: false };
}

/** BFS nearest free/walkable tile for the 5s Unstuck Fallback. */
export function nearestOpenTile(
  room: RoomState,
  tx: number,
  ty: number,
  opts: { avoidFurniture?: boolean } = {},
): [number, number] | null {
  const blocked = new Set<string>();
  if (opts.avoidFurniture !== false) {
    for (const item of room.furniture) {
      const def = getCatalogItem(item.itemId);
      // Hideouts, tunnels and beds can be walked into/under visually, but normal furniture is blocked.
      if (def?.hideout) continue;
      for (const [x, y] of furnitureCells(item)) blocked.add(keyOf(x, y));
    }
  }
  for (const [x, y] of careBenchCells()) blocked.add(keyOf(x, y));
  for (const [x, y] of doorCells()) blocked.add(keyOf(x, y));
  const clampTx = Math.max(0, Math.min(GRID - 1, tx));
  const clampTy = Math.max(0, Math.min(GRID - 1, ty));
  const seen = new Set<string>();
  const queue: Array<[number, number]> = [[clampTx, clampTy]];
  seen.add(keyOf(clampTx, clampTy));
  let guard = 0;
  while (queue.length && guard < 300) {
    guard++;
    const [cx, cy] = queue.shift()!;
    const k = keyOf(cx, cy);
    if (tileInBounds(cx, cy) && !blocked.has(k)) return [cx, cy];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as Array<[number, number]>) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!tileInBounds(nx, ny)) continue;
      const nk = keyOf(nx, ny);
      if (!seen.has(nk)) {
        seen.add(nk);
        queue.push([nx, ny]);
      }
    }
  }
  return null;
}

export interface MessBlockOptions {
  /** Also keep clear of tiles that already hold a mess (default true). */
  includeMesses?: boolean;
}

/**
 * v1.25: floor tiles that already hide or cover the floor: furniture (including hideouts and beds),
 * bowls, nests, loose props, the Care Bench and the front door corner.
 */
export function messBlockedCells(room: RoomState, opts: MessBlockOptions = {}): Set<string> {
  const blocked = new Set<string>();
  for (const [x, y] of careBenchCells()) blocked.add(keyOf(x, y));
  for (const [x, y] of doorCells()) blocked.add(keyOf(x, y));
  for (const item of room.furniture) for (const [x, y] of furnitureCells(item)) blocked.add(keyOf(x, y));
  for (const bowl of room.bowls) for (const [x, y] of bowlCells(bowl)) blocked.add(keyOf(x, y));
  for (const nest of room.nests) blocked.add(keyOf(nest.x, nest.y));
  for (const prop of room.props) if (!prop.carriedBy) blocked.add(keyOf(prop.x, prop.y));
  if (opts.includeMesses !== false) for (const m of room.messes) blocked.add(keyOf(m.x, m.y));
  return blocked;
}

/** v1.25: true when a mess can land on this floor tile and still be seen and tapped. */
export function isFreeMessTile(room: RoomState, x: number, y: number): boolean {
  if (!tileInBounds(x, y) || y < 1) return false;
  return !messBlockedCells(room).has(keyOf(x, y));
}

function bfsMessTile(tx: number, ty: number, blocked: Set<string>): [number, number] | null {
  const sx = Math.max(0, Math.min(GRID - 1, tx));
  const sy = Math.max(1, Math.min(GRID - 1, ty));
  const seen = new Set<string>();
  const queue: Array<[number, number]> = [[sx, sy]];
  seen.add(keyOf(sx, sy));
  let guard = 0;
  while (queue.length && guard < 500) {
    guard++;
    const [cx, cy] = queue.shift()!;
    if (!blocked.has(keyOf(cx, cy))) return [cx, cy];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as Array<[number, number]>) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= GRID || ny < 1 || ny >= GRID) continue;
      const nk = keyOf(nx, ny);
      if (!seen.has(nk)) {
        seen.add(nk);
        queue.push([nx, ny]);
      }
    }
  }
  return null;
}

/**
 * v1.25: nearest clear floor tile for a mess or poo, walking outward from the wanted tile.
 * Never returns a tile under furniture, a bowl, a nest, a loose prop, the Care Bench or the door.
 * It first avoids tiles that already hold a mess; if none are left, it reuses a clear tile.
 */
export function nearestMessTile(room: RoomState, tx: number, ty: number): [number, number] | null {
  return (
    bfsMessTile(tx, ty, messBlockedCells(room, { includeMesses: true })) ??
    bfsMessTile(tx, ty, messBlockedCells(room, { includeMesses: false }))
  );
}

/** Shortest walkable tile path between two tiles (BFS, small 10x10 grid). Used by room AI. */
export function findTilePath(room: RoomState, from: [number, number], to: [number, number], ignoreFurniture = false): Array<[number, number]> {
  const blocked = new Set<string>();
  if (!ignoreFurniture) {
    for (const item of room.furniture) {
      const def = getCatalogItem(item.itemId);
      if (!def || def.kind !== 'furniture') continue;
      for (const [x, y] of furnitureCells(item)) blocked.add(keyOf(x, y));
    }
  }
  for (const [x, y] of careBenchCells()) blocked.add(keyOf(x, y));
  for (const [x, y] of doorCells()) blocked.add(keyOf(x, y));
  const start: [number, number] = [Math.max(0, Math.min(GRID - 1, from[0])), Math.max(0, Math.min(GRID - 1, from[1]))];
  const goal: [number, number] = [Math.max(0, Math.min(GRID - 1, to[0])), Math.max(0, Math.min(GRID - 1, to[1]))];
  const goalKey = keyOf(goal[0], goal[1]);
  const blockedExceptGoal = new Set(blocked);
  blockedExceptGoal.delete(goalKey);
  const queue: Array<[number, number]> = [start];
  const came = new Map<string, string | null>();
  came.set(keyOf(start[0], start[1]), null);
  let guard = 0;
  while (queue.length && guard < 500) {
    guard++;
    const [cx, cy] = queue.shift()!;
    if (cx === goal[0] && cy === goal[1]) {
      const path: Array<[number, number]> = [];
      let cur: string | null = goalKey;
      while (cur) {
        const [px, py] = cur.split(',').map(Number) as [number, number];
        path.unshift([px, py]);
        cur = came.get(cur) ?? null;
      }
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as Array<[number, number]>) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!tileInBounds(nx, ny)) continue;
      const nk = keyOf(nx, ny);
      if (came.has(nk) || blockedExceptGoal.has(nk)) continue;
      came.set(nk, keyOf(cx, cy));
      queue.push([nx, ny]);
    }
  }
  return [];
}

export function placedFurnitureByActivity(room: RoomState, activity?: string): PlacedItem[] {
  if (!activity) return room.furniture.slice();
  return room.furniture.filter((f) => getCatalogItem(f.itemId)?.activity === activity);
}

export function hideoutSpots(room: RoomState): Array<{ uid?: string; x: number; y: number; z: number; activity?: string }> {
  const spots: Array<{ uid?: string; x: number; y: number; z: number; activity?: string }> = [];
  for (const f of room.furniture) {
    const def = getCatalogItem(f.itemId);
    if (def && (def.hideout || def.activity === 'hideout' || def.activity === 'nest')) {
      const [wx, wz] = itemWorldCenter(f);
      spots.push({ uid: f.uid, x: wx, y: 0, z: wz, activity: def.activity });
    }
  }
  for (const n of room.nests) {
    spots.push({ uid: n.id, x: cellCenter(n.x), y: 0, z: cellCenter(n.y), activity: 'nest' });
  }
  return spots;
}

export function roomFurnitureCenterOfActivity(room: RoomState, itemId: string): [number, number] | null {
  const item = room.furniture.find((f) => f.itemId === itemId);
  if (!item) return null;
  const [wx, wz] = itemWorldCenter(item);
  return [wx, wz];
}

export function allCatalogFurnitureIds(): string[] {
  return Object.values(CATALOG).filter((c) => c.kind === 'furniture').map((c) => c.id);
}
