import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import {
  HIGH_PERCH_RISE,
  PERCH_RISE,
  RAMP_LOW_RISE,
  RAMP_MAX_STEP,
  WINDOW_PERCH_ROW,
  canBirdUseFurniture,
  canPlaceFurniture,
  canToggleWindow,
  doorCells,
  furnitureRise,
  hideoutEntryTile,
  isWindowTileBlocked,
  windowSillY,
} from '../src/state/grid';
import { isParentRaisingYoung, isSettlingIn } from '../src/systems/genetics';
import { migrateSave } from '../src/state/save';
import { CITY_CAMERA } from '../src/engine/sceneManager';
import { freshSave, makeStore } from './helpers';

describe('v1.3 3D room rules, economy, streak and SaveState', () => {
  it('locks sill perches to row 1 and keeps row 2 as a skylight window', () => {
    expect(WINDOW_PERCH_ROW).toBe(1);
    expect(windowSillY(1)).toBeCloseTo(1.35, 5);
    expect(windowSillY(2)).toBeCloseTo(2.55, 5);
  });

  it('blocks windows behind the Front Door, bench and an existing wall perch; keeps the last window open', () => {
    const { store } = makeStore();
    // Bench corner and Front Door header are blocked.
    expect(isWindowTileBlocked('back', 1, 1)).toBe(true);
    expect(isWindowTileBlocked('back', 8, 0)).toBe(true);
    const room = store.state.rooms.room_1;
    // Existing wall perch on the back wall blocks window cuts in its column.
    room.furniture.push({ uid: 'f_perch', itemId: 'bark_branch_perch', x: 4, y: 0, rotation: 0, trustedBirdIds: [], noveltySec: 0 } as any);
    expect(isWindowTileBlocked('back', 4, 1, room)).toBe(true);
    expect(isWindowTileBlocked('back', 6, 1, room)).toBe(false);
    expect(store.toggleWindow('back', 4, 1).ok).toBe(false);
    // Front Door tile stays clear of furniture.
    for (const [x, y] of doorCells()) {
      expect(canPlaceFurniture(store.state, 'room_1', 'cardboard_cubby', x, y, 0).ok).toBe(false);
    }
    // Last window cannot be closed.
    room.windows = [{ wall: 'back', col: 6, row: 1 }];
    const close = store.toggleWindow('back', 6, 1);
    expect(close.ok).toBe(false);
    expect(close.error).toMatch(/at least one screened window/i);
    expect(room.windows).toHaveLength(1);
    // A window can be cut on row 2 (skylight) away from fixtures.
    store.state.freeWindowCutVouchers = 1;
    expect(store.toggleWindow('back', 6, 2).ok).toBe(true);
  });

  it('ramp step rule: a ramp tops at 0.45, climbs at most 0.9 per tile and must touch the piece', () => {
    expect(RAMP_LOW_RISE).toBe(0.45);
    expect(RAMP_MAX_STEP).toBe(0.9);
    expect(furnitureRise('wide_plank_swing')).toBe(RAMP_LOW_RISE);
    expect(furnitureRise('bark_branch_perch')).toBe(PERCH_RISE);
    expect(furnitureRise('legendary_hanging_loft_gym')).toBe(HIGH_PERCH_RISE);
    const { store } = makeStore();
    const room = store.state.rooms.room_1;
    const bird = store.qaAddBird({ ailment: 'none', name: 'Limp', roomId: 'room_1' });
    bird.hasPermanentDisability = true;
    bird.disabilityType = 'mild_limp';
    const perch: any = { uid: 'f_perch', itemId: 'bark_branch_perch', x: 5, y: 5, rotation: 0, trustedBirdIds: [], noveltySec: 0 };
    const farRamp: any = { uid: 'f_far', itemId: 'cozy_ramp', x: 0, y: 9, rotation: 0, trustedBirdIds: [], noveltySec: 0 };
    room.furniture.push(perch, farRamp);
    expect(canBirdUseFurniture(room, bird, perch)).toBe(false);
    const nearRamp: any = { uid: 'f_near', itemId: 'cozy_ramp', x: 3, y: 5, rotation: 0, trustedBirdIds: [], noveltySec: 0 };
    room.furniture.push(nearRamp);
    expect(canBirdUseFurniture(room, bird, perch)).toBe(true);
    // High legendary loft (2.2) is above the ramp's 0.45 + 0.9 reach.
    const loft: any = { uid: 'f_loft', itemId: 'legendary_hanging_loft_gym', x: 5, y: 6, rotation: 0, trustedBirdIds: [], noveltySec: 0 };
    room.furniture.push(loft);
    expect(canBirdUseFurniture(room, bird, loft)).toBe(false);
  });

  it('settling-in window starts after a cleared recovery, and parents stay locked through the fledgling stage', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ ailment: 'wing_injury', health: 72, name: 'Homebody' });
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: 'teal_stars' }).ok).toBe(true);
    clock.advance(healDurationMs('wing_injury') + 1000);
    store.tick(0.5);
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(true);
    expect(bird.settlingUntilMs).toBe(clock.nowMs + BALANCE.SETTLING_MS);
    expect(isSettlingIn(bird, clock.nowMs)).toBe(true);
    expect(isSettlingIn(bird, clock.nowMs + BALANCE.SETTLING_MS + 1)).toBe(false);

    const save = freshSave();
    const a = save.birds[0];
    save.rooms.room_1.nests.push({ id: 'nest_t', parentAId: a.id, parentBId: 'x', eggState: 'squab' } as any);
    expect(isParentRaisingYoung(save, a.id)).toBeTruthy();
    save.rooms.room_1.nests[0].eggState = 'fledgling';
    // v1.51: a fledgling only grows inside its nest, so the parent lock covers the fledgling stage too.
    expect(isParentRaisingYoung(save, a.id)).toBeTruthy();
    save.rooms.room_1.nests[0].eggState = 'fegg_cooldown';
    expect(isParentRaisingYoung(save, a.id)).toBeFalsy();
  });

  it('daily care check-in keeps a Day 1-7 streak, resets after a missed day and pays once per day', () => {
    const { store, clock } = makeStore();
    const rp0 = store.state.rescuePoints;
    const first = store.claimDailyCheckIn();
    expect(first.ok).toBe(true);
    expect(first.day).toBe(1);
    expect(store.state.rescuePoints).toBe(rp0 + 20);
    expect(store.state.dailyStreakCount).toBe(1);
    expect(store.claimDailyCheckIn().ok).toBe(false);
    clock.advance(24 * 60 * 60 * 1000);
    const second = store.claimDailyCheckIn();
    expect(second.ok).toBe(true);
    expect(second.day).toBe(2);
    expect(second.reward?.rp).toBe(25);
    expect(store.state.dailyStreakCount).toBe(2);
    // Miss two days: streak restarts at Day 1.
    clock.advance(3 * 24 * 60 * 60 * 1000);
    const reset = store.claimDailyCheckIn();
    expect(reset.ok).toBe(true);
    expect(reset.day).toBe(1);
    expect(BALANCE.DAILY_STREAK.rewards).toHaveLength(7);
  });

  it('Enrichment Ticket costs 400 RP, works once per day and moves the draw counter', () => {
    const { store, clock } = makeStore();
    store.state.rescuePoints = 1000;
    const res = store.buyEnrichmentTicket();
    expect(res.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(600);
    expect(store.state.rescueStreak).toBe(1);
    const again = store.buyEnrichmentTicket();
    expect(again.ok).toBe(false);
    expect(again.error).toMatch(/already bought today/i);
    clock.advance(24 * 60 * 60 * 1000);
    expect(store.buyEnrichmentTicket().ok).toBe(true);
    expect(store.state.rescueStreak).toBe(2);
    store.state.rescuePoints = 100;
    clock.advance(24 * 60 * 60 * 1000);
    expect(store.buyEnrichmentTicket().ok).toBe(false);
  });

  it('sweeping tourist bread crumbs clears the pile and pays +5 XP once per trip', () => {
    const { store } = makeStore();
    store.state.firstTripDone = true;
    store.state.pantry.basic_seed = 10;
    expect(store.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
    const city = store.state.city!;
    expect(store.sweepBreadCrumbs().ok).toBe(false);
    city.breadPile = { x: 0, z: 0, radius: 0.95, expiresSec: 30 };
    const xpBefore = store.state.xp;
    const res = store.sweepBreadCrumbs();
    expect(res.ok).toBe(true);
    expect(res.xpAwarded).toBe(true);
    expect(city.breadPile).toBeNull();
    expect(store.state.xp).toBeGreaterThan(xpBefore);
    city.breadPile = { x: 1, z: 1, radius: 0.95, expiresSec: 30 };
    const again = store.sweepBreadCrumbs();
    expect(again.ok).toBe(true);
    expect(again.xpAwarded).toBe(false);
  });

  it('normalizes new SaveState fields on old saves', () => {
    const raw: any = JSON.parse(JSON.stringify(freshSave()));
    delete raw.lastCheckInDate;
    delete raw.dailyStreakCount;
    delete raw.lastEnrichmentTicketDay;
    raw.birds[0].settlingUntilMs = 123456;
    const loaded = migrateSave(raw, 2, 1_700_000_000_000);
    expect(loaded.lastCheckInDate).toBeNull();
    expect(loaded.dailyStreakCount).toBe(0);
    expect(loaded.lastEnrichmentTicketDay).toBeNull();
    expect(loaded.birds[0].settlingUntilMs).toBe(123456);
  });

  it('moving or removing a ramp gently lowers disabled birds resting above 0.45', () => {
    const { store } = makeStore();
    const room = store.state.rooms.room_1;
    const ramp: any = { uid: 'f_ramp', itemId: 'cozy_ramp', x: 6, y: 6, rotation: 0, trustedBirdIds: [], noveltySec: 0 };
    room.furniture.push(ramp);
    const limpy = store.qaAddBird({ ailment: 'none', name: 'Limpy', roomId: 'room_1' });
    limpy.hasPermanentDisability = true;
    limpy.disabilityType = 'mild_limp';
    limpy.pos = [1, 1.2, 1];
    const abled = store.qaAddBird({ ailment: 'none', name: 'Hopper', roomId: 'room_1' });
    abled.pos = [2, 1.2, 2];
    // Move the ramp: disabled bird lowered, able bird untouched.
    expect(store.moveFurniture('f_ramp', 7, 8, 0).ok).toBe(true);
    expect(limpy.pos[1]).toBe(0);
    expect(abled.pos[1]).toBe(1.2);
    // Rest it high again, then remove the ramp.
    limpy.pos[1] = 0.8;
    expect(store.storeFurniture('f_ramp').ok).toBe(true);
    expect(limpy.pos[1]).toBe(0);
    expect(room.furniture.some((f) => f.uid === 'f_ramp')).toBe(false);
  });

  it('computes the hideout entry tile for every rotation so openings never face a wall', () => {
    expect(hideoutEntryTile('cardboard_cubby', 3, 3, 0)).toEqual([4, 5]);
    expect(hideoutEntryTile('cardboard_cubby', 3, 3, 90)).toEqual([2, 4]);
    expect(hideoutEntryTile('cardboard_cubby', 3, 3, 180)).toEqual([4, 2]);
    expect(hideoutEntryTile('cardboard_cubby', 3, 3, 270)).toEqual([5, 4]);
    expect(hideoutEntryTile('seagrass_tunnel', 5, 5, 0)).toEqual([6, 7]);
    expect(hideoutEntryTile('cozy_ramp', 3, 3, 0)).toBeNull();
  });

  it('city camera allows close inspection zoom (min distance under 3.5) and has clear zoom/rotate settings', () => {
    expect(CITY_CAMERA.minDistance).toBeLessThanOrEqual(3.5);
    expect(CITY_CAMERA.maxPolar).toBeGreaterThanOrEqual(1.4);
  });

  it('v1.3 tests do not use eval', async () => {
    const raw = (await import('../tests/v13.test.ts?raw' as string)) as unknown as { default?: string };
    const src = raw.default ?? '';
    expect(src.includes("eval('require')")).toBe(false);
  });
});
