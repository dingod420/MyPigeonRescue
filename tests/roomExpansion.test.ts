import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { roomCapacity, roomExpansionTier, roomFullHint, roomFullMessage } from '../src/state/factories';
import { normalizeState } from '../src/state/save';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

describe('Room Expansion upgrade (+4 bird slots per tier, two tiers per room)', () => {
  it('ships the config and starts every room at 12 slots with zero tiers', () => {
    expect(BALANCE.ROOM_CAP).toBe(12);
    expect(BALANCE.ROOM_EXPANSION.slotsPerTier).toBe(4);
    expect(BALANCE.ROOM_EXPANSION.maxTier).toBe(2);
    expect(BALANCE.ROOM_EXPANSION.costs).toHaveLength(2);
    const { store } = makeStore(41, T);
    expect(store.state.roomExpansion).toEqual({ room_1: 0, room_2: 0, aviary_1: 0 });
    for (const rid of ['room_1', 'room_2', 'aviary_1'] as const) {
      expect(roomExpansionTier(store.state, rid)).toBe(0);
      expect(roomCapacity(store.state, rid)).toBe(12);
    }
    expect(store.getRoomMood('room_1').cap).toBe(12);
  });

  it('buys two tiers on Room 1: 12 -> 16 -> 20 slots, then blocks a third tier', () => {
    const { store } = makeStore(41, T);
    store.state.rescuePoints = 2000;
    const [c1, c2] = BALANCE.ROOM_EXPANSION.costs;

    const r1 = store.buyRoomExpansion('room_1');
    expect(r1.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(2000 - c1);
    expect(roomExpansionTier(store.state, 'room_1')).toBe(1);
    expect(roomCapacity(store.state, 'room_1')).toBe(16);
    expect(store.getRoomMood('room_1').cap).toBe(16);

    const r2 = store.buyRoomExpansion('room_1');
    expect(r2.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(2000 - c1 - c2);
    expect(roomExpansionTier(store.state, 'room_1')).toBe(2);
    expect(roomCapacity(store.state, 'room_1')).toBe(20);
    expect(store.getRoomMood('room_1').cap).toBe(20);

    const r3 = store.buyRoomExpansion('room_1');
    expect(r3.ok).toBe(false);
    expect(r3.error).toContain('fully expanded');
    expect(store.state.rescuePoints).toBe(2000 - c1 - c2);
    expect(roomCapacity(store.state, 'room_1')).toBe(20);
  });

  it('rejects a purchase without enough RP and leaves the room unchanged', () => {
    const { store } = makeStore(41, T);
    store.state.rescuePoints = BALANCE.ROOM_EXPANSION.costs[0] - 1;
    const res = store.buyRoomExpansion('room_1');
    expect(res.ok).toBe(false);
    expect(res.error).toContain('RP');
    expect(store.state.rescuePoints).toBe(BALANCE.ROOM_EXPANSION.costs[0] - 1);
    expect(roomCapacity(store.state, 'room_1')).toBe(12);
  });

  it('requires Room 2 and the Outdoor Aviary to be unlocked before their expansions', () => {
    const { store } = makeStore(41, T);
    store.state.rescuePoints = 99999;
    expect(store.buyRoomExpansion('room_2').ok).toBe(false);
    expect(store.buyRoomExpansion('aviary_1').ok).toBe(false);

    expect(store.unlockRoom2().ok).toBe(true);
    expect(store.buyRoomExpansion('room_2').ok).toBe(true);
    expect(roomCapacity(store.state, 'room_2')).toBe(16);
    expect(store.buyRoomExpansion('room_2').ok).toBe(true);
    expect(roomCapacity(store.state, 'room_2')).toBe(20);

    expect(store.unlockAviary().ok).toBe(true);
    expect(store.buyRoomExpansion('aviary_1').ok).toBe(true);
    expect(roomCapacity(store.state, 'aviary_1')).toBe(16);
    // Room 1 is independent from the other rooms.
    expect(roomCapacity(store.state, 'room_1')).toBe(12);
  });

  it('opens a Mystery Crate at 13 birds only after a Room Expansion, and the full room gives clear options', () => {
    const { store } = makeStore(41, T);
    // 1 starter bird + 11 more = 12/12 birds in Room 1.
    for (let i = 0; i < 11; i++) store.qaAddBird({ name: `Bird${i}`, roomId: 'room_1' });
    store.state.pendingCrates.push({ id: 'c1', itemId: 'mystery_crate_frillback', roomId: 'room_1', landedAtMs: T });

    const blocked = store.openMysteryCrate('c1');
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain('full (12/12)');
    expect(blocked.error).toContain('Release a wild bird');
    expect(blocked.error).toContain('move a bird to another room');
    expect(blocked.error).toContain('unlock Room 2');

    store.state.rescuePoints = BALANCE.ROOM_EXPANSION.costs[0];
    expect(store.buyRoomExpansion('room_1').ok).toBe(true);
    const opened = store.openMysteryCrate('c1');
    expect(opened.ok).toBe(true);
    expect(store.getRoomMood('room_1').count).toBe(13);
    expect(store.getRoomMood('room_1').crowded).toBe(false);
    expect(store.getRoomMood('room_1').cap).toBe(16);
  });

  it('room-full messages name release, move and Room 2 first, then Room Expansion, then the final two options', () => {
    const { store } = makeStore(41, T);
    const first = roomFullMessage(store.state, 'room_1');
    expect(first).toContain('Rescue Room 1 is full (1/12).');
    expect(first).toContain('Release a wild bird');
    expect(first).toContain('move a bird to another room');
    expect(first).toContain('unlock Room 2 in the Store');

    store.state.room2Unlocked = true;
    const withRoom2 = roomFullHint(store.state, 'room_1');
    expect(withRoom2).toContain('Release a wild bird');
    expect(withRoom2).toContain('move a bird to another room');
    expect(withRoom2).toContain('buy a Room Expansion in the Store');
    expect(withRoom2).not.toContain('unlock Room 2');

    store.state.roomExpansion.room_1 = 2;
    const maxed = roomFullHint(store.state, 'room_1');
    expect(maxed).toBe('Release a wild bird or move a bird to another room.');
    expect(roomFullHint(store.state, 'room_2')).toContain('buy a Room Expansion in the Store');
  });

  it('save normalization defaults missing expansions to zero, clamps bad values and keeps valid tiers', () => {
    const { store } = makeStore(41, T);
    store.state.rescuePoints = 2000;
    store.buyRoomExpansion('room_1');
    const raw: any = JSON.parse(JSON.stringify(store.state));
    expect(normalizeState(raw, T).roomExpansion).toEqual({ room_1: 1, room_2: 0, aviary_1: 0 });

    const missing: any = JSON.parse(JSON.stringify(store.state));
    delete missing.roomExpansion;
    expect(normalizeState(missing, T).roomExpansion).toEqual({ room_1: 0, room_2: 0, aviary_1: 0 });

    const bad: any = JSON.parse(JSON.stringify(store.state));
    bad.roomExpansion = { room_1: 99, room_2: -3, aviary_1: 'loud' };
    expect(normalizeState(bad, T).roomExpansion).toEqual({ room_1: 2, room_2: 0, aviary_1: 0 });

    const frac: any = JSON.parse(JSON.stringify(store.state));
    frac.roomExpansion = { room_1: 1.9, room_2: 2, aviary_1: 0 };
    expect(normalizeState(frac, T).roomExpansion).toEqual({ room_1: 1, room_2: 2, aviary_1: 0 });
  });
});
