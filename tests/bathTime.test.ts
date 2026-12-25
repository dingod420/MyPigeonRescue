import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { BASIC_FURNITURE_IDS, getCatalogItem, itemTier } from '../src/data/catalog';
import { normalizeState } from '../src/state/save';
import type { Nest, Pigeon } from '../src/state/types';
import { BATH_SPOTS, BATH_TIME_POOL_ID, bathSpotOffset, bathTimeBirds, canJoinBathTime } from '../src/systems/bathTime';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

function storeWithPool() {
  const h = makeStore(41, T);
  h.store.state.rescuePoints = 1000;
  expect(h.store.buyFurniture(BATH_TIME_POOL_ID).ok).toBe(true);
  expect(h.store.placeFurnitureFromBin(BATH_TIME_POOL_ID, 2, 2, 0).ok).toBe(true);
  return h;
}

describe('v1.6 Bath Time Pool item', () => {
  it('is a 4-tile (2x2) blue bath item on the Basics shelf', () => {
    const def = getCatalogItem(BATH_TIME_POOL_ID)!;
    expect(def).toBeTruthy();
    expect(def.w * def.d).toBe(4);
    expect(def.bath).toBe(true);
    expect(def.activity).toBe('splash');
    expect(def.kind).toBe('furniture');
    expect(itemTier(BATH_TIME_POOL_ID)).toBe('blue');
    expect(BASIC_FURNITURE_IDS).toContain(BATH_TIME_POOL_ID);
    expect(BALANCE.SHOP.basicFurniture[BATH_TIME_POOL_ID]).toBeGreaterThan(0);
  });
});

describe('v1.6 Bath Time! group splash', () => {
  it('needs a placed pool, then calls every free rescue and rewards them once', () => {
    const { store, clock } = makeStore(41, T);
    expect(store.startBathTime('room_1').ok).toBe(false); // no pool placed yet

    const placed = storeWithPool();
    const s = placed.store;
    const pebble = s.state.birds.find((b) => b.id === 'pebble')!;
    pebble.happiness = 60;
    const xpBefore = s.state.xp;

    const res = s.startBathTime('room_1');
    expect(res.ok).toBe(true);
    expect(res.bathers).toEqual(['Pebble']);
    expect(pebble.happiness).toBe(60 + BALANCE.BATH_TIME.happiness);
    expect(s.state.xp).toBe(xpBefore + BALANCE.BATH_TIME.xp);
    const room = s.state.rooms.room_1;
    expect(room.bathTimeUntil).toBe(placed.clock.nowMs + BALANCE.BATH_TIME.durationMs);
    expect(room.bathTimeReadyAt).toBe(placed.clock.nowMs + BALANCE.BATH_TIME.cooldownMs);

    // Splashing now: a second tap is refused and gives no extra reward.
    const again = s.startBathTime('room_1');
    expect(again.ok).toBe(false);
    expect(again.error).toMatch(/already splashing/i);
    expect(pebble.happiness).toBe(60 + BALANCE.BATH_TIME.happiness);

    // Session over but the pool still rests.
    placed.clock.advance(BALANCE.BATH_TIME.durationMs + 1000);
    const rest = s.startBathTime('room_1');
    expect(rest.ok).toBe(false);
    expect(rest.error).toMatch(/rest/i);

    // After the cooldown the pool is ready again and can reward again.
    placed.clock.advance(BALANCE.BATH_TIME.cooldownMs);
    expect(s.startBathTime('room_1').ok).toBe(true);
    expect(pebble.happiness).toBe(60 + 2 * BALANCE.BATH_TIME.happiness);
  });

  it('refuses when nobody is free to splash, and keeps the timer in saves', () => {
    const { store } = storeWithPool();
    const pebble = store.state.birds.find((b) => b.id === 'pebble')!;
    expect(store.startBathTime('room_1').ok).toBe(true);
    const until = store.state.rooms.room_1.bathTimeUntil!;
    const ready = store.state.rooms.room_1.bathTimeReadyAt!;

    // Save round trip keeps both timestamps; old saves without them get 0.
    const loaded = normalizeState(JSON.parse(JSON.stringify(store.state)));
    expect(loaded.rooms.room_1.bathTimeUntil).toBe(until);
    expect(loaded.rooms.room_1.bathTimeReadyAt).toBe(ready);
    const raw = JSON.parse(JSON.stringify(store.state));
    delete raw.rooms.room_1.bathTimeUntil;
    delete raw.rooms.room_1.bathTimeReadyAt;
    const old = normalizeState(raw);
    expect(old.rooms.room_1.bathTimeUntil).toBe(0);
    expect(old.rooms.room_1.bathTimeReadyAt).toBe(0);

    // Next session, but the only bird is at the vet: nobody joins, and no cooldown is used.
    store.state.rooms.room_1.bathTimeUntil = 0;
    store.state.rooms.room_1.bathTimeReadyAt = 0;
    pebble.atVet = true;
    expect(bathTimeBirds(store.state, store.state.rooms.room_1)).toHaveLength(0);
    const res = store.startBathTime('room_1');
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/No rescues/i);
    expect(store.state.rooms.room_1.bathTimeReadyAt).toBe(0);
  });

  it('keeps eggs, squabs, quarantine birds and parents raising young out of the pool', () => {
    const { store } = storeWithPool();
    const state = store.state;
    const room = state.rooms.room_1;
    const pebble = state.birds.find((b) => b.id === 'pebble')!;
    expect(canJoinBathTime(state, room, pebble)).toBe(true);

    const asBird = (patch: Partial<Pigeon>): Pigeon => ({ ...pebble, ...patch });
    expect(canJoinBathTime(state, room, asBird({ id: 'squab_1', lifeStage: 'squab' }))).toBe(false);
    expect(canJoinBathTime(state, room, asBird({ id: 'egg_1', lifeStage: 'egg' }))).toBe(false);
    expect(canJoinBathTime(state, room, asBird({ id: 'fledge_1', lifeStage: 'fledgling' }))).toBe(false);
    expect(canJoinBathTime(state, room, asBird({ id: 'tote_1', roomId: 'quarantine_1' as Pigeon['roomId'] }))).toBe(false);
    expect(canJoinBathTime(state, room, asBird({ id: 'triage_1', pendingTriage: true }))).toBe(false);
    expect(canJoinBathTime(state, room, asBird({ id: 'elsewhere_1', roomId: 'room_2' }))).toBe(false);

    // A parent with a squab in the nest stays dry.
    room.nests.push({ id: 'nest_1', x: 4, y: 4, twigs: 8, eggState: 'squab', parentAId: 'pebble', parentBId: null, youngBirdId: 'squab_1' } as unknown as Nest);
    expect(canJoinBathTime(state, room, pebble)).toBe(false);
    expect(bathTimeBirds(state, room).map((b) => b.id)).not.toContain('pebble');
  });

  it('gives in-water spots to the first five birds, rim spots to the next seven, then an outer ring', () => {
    expect(BATH_SPOTS).toBe(12);
    for (let k = 0; k < 5; k++) expect(bathSpotOffset(k).gy, `spot ${k}`).toBe(0.07);
    for (let k = 5; k < 12; k++) expect(bathSpotOffset(k).gy, `spot ${k}`).toBe(0);
    const inner = bathSpotOffset(0);
    expect(Math.hypot(inner.dx, inner.dz)).toBeLessThan(0.5); // inside the shallow water
    const outer = bathSpotOffset(12);
    expect(Math.hypot(outer.dx, outer.dz)).toBeGreaterThan(1.2); // crowd ring on the floor
    expect(Math.hypot(outer.dx, outer.dz)).toBeGreaterThan(1.2); // crowd ring on the floor
    const keys = new Set(Array.from({ length: BATH_SPOTS }, (_, k) => { const o = bathSpotOffset(k); return `${o.dx.toFixed(2)},${o.dz.toFixed(2)}`; }));
    expect(keys.size).toBe(BATH_SPOTS); // every bird gets its own spot
  });
});
