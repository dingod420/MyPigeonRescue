import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { computeTimeLighting } from '../src/engine/lightingSystem';
import { saveToLocal } from '../src/state/save';
import { Store } from '../src/state/store';
import { emptySave, freshSave, makeStore, MemoryStorage, seededRng } from './helpers';

describe('directive conformance: empty start, onboarding, window voucher & bowls', () => {
  it('places the Toy Bin starter kit, creates real bowls, and advances onboarding 0 -> 1', () => {
    const { store } = makeStore();
    // Swap in a truly empty save in the same storage.
    const clockNow = 1_700_000_000_000;
    const s = new Store({ state: emptySave(clockNow), storage: new MemoryStorage(), rng: seededRng(7), now: () => clockNow });
    expect(s.state.onboardingStep).toBe(0);

    expect(s.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    expect(s.placeFurnitureFromBin('water_bowl', 3, 2, 0).ok).toBe(true);
    expect(s.activeRoom.bowls.map((b) => b.kind)).toEqual(['seed', 'water']);
    expect(s.activeRoom.furniture).toHaveLength(0); // bowls are bowls, not furniture meshes
    expect(s.state.onboardingStep).toBe(0); // cubby still missing

    expect(s.placeFurnitureFromBin('cardboard_cubby', 5, 3, 0).ok).toBe(true);
    expect(s.state.onboardingStep).toBe(1);
    expect(s.state.toyBin.every((t) => t.qty === 0)).toBe(true);
    void store;
  });

  it('first window is free with the voucher, extra windows cost 60 RP, and onboarding advances', () => {
    const clockNow = 1_700_000_000_000;
    const s = new Store({ state: emptySave(clockNow), storage: new MemoryStorage(), rng: seededRng(8), now: () => clockNow });
    s.state.onboardingStep = 2;
    const rpBefore = s.state.rescuePoints;

    const first = s.toggleWindow('back', 2, 1);
    expect(first.ok).toBe(true);
    expect(s.state.freeWindowCutVouchers).toBe(0);
    expect(s.state.rescuePoints).toBe(rpBefore);
    expect(s.state.onboardingStep).toBe(3);

    const second = s.toggleWindow('back', 5, 1);
    expect(second.ok).toBe(true);
    expect(s.state.rescuePoints).toBe(rpBefore - BALANCE.WINDOW_CUT_COST);

    // Drain RP: the next window must be refused, never free.
    s.state.rescuePoints = BALANCE.WINDOW_CUT_COST - 1;
    const third = s.toggleWindow('back', 7, 1);
    expect(third.ok).toBe(false);
    expect(s.activeRoom.windows).toHaveLength(2);
  });

  it('advances the First Play Guide step by step and stops at step 10 for good', () => {
    const { store } = makeStore();
    store.state.onboardingStep = 3;
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    expect(store.state.onboardingStep).toBe(4);
    store.advanceOnboarding('capture');
    expect(store.state.onboardingStep).toBe(5);
    store.advanceOnboarding('tare');
    expect(store.state.onboardingStep).toBe(6);
    store.advanceOnboarding('benchDone');
    expect(store.state.onboardingStep).toBe(7);
    store.advanceOnboarding('finalCheck');
    expect(store.state.onboardingStep).toBe(8);
    store.advanceOnboarding('release');
    expect(store.state.onboardingStep).toBe(9);
    store.advanceOnboarding('draw');
    expect(store.state.onboardingStep).toBe(10);
    // Step 10 stays done forever.
    store.advanceOnboarding('starter');
    store.advanceOnboarding('capture');
    expect(store.state.onboardingStep).toBe(10);
    // Out-of-order events cannot skip ahead.
    store.state.onboardingStep = 0;
    store.advanceOnboarding('draw');
    store.advanceOnboarding('window');
    expect(store.state.onboardingStep).toBe(0);
  });
});

describe('lightingSystem — real-clock moods and Lock Daylight', () => {
  it('maps local hours to morning, midday, golden hour and royal-blue evening', () => {
    const at = (h: number) => new Date(2026, 5, 1, h, 30, 0);
    expect(computeTimeLighting(at(7)).phase).toBe('morning');
    expect(computeTimeLighting(at(12)).phase).toBe('midday');
    expect(computeTimeLighting(at(17)).phase).toBe('golden');
    const night = computeTimeLighting(at(22));
    expect(night.phase).toBe('evening');
    expect(night.isNight).toBe(true);
    expect(night.sky).toBe(0x1d4ed8); // bright royal blue, never muddy black
    expect(night.lampGlow).toBe(1);
    const dawn = computeTimeLighting(at(2));
    expect(dawn.phase).toBe('evening');
  });

  it('Lock Daylight forces bright midday at any hour', () => {
    const night = new Date(2026, 5, 1, 23, 0, 0);
    const locked = computeTimeLighting(night, true);
    expect(locked.phase).toBe('midday');
    expect(locked.isNight).toBe(false);
    expect(locked.sky).toBe(0x38bdf8);
  });
});

describe('save hardening & droppings toggle', () => {
  it('refuses to overwrite a clearly newer save written by another tab (savedAtMs guard)', () => {
    const storage = new MemoryStorage();
    const newer = freshSave(1_700_000_000_000);
    newer.savedAtMs = 1_700_000_100_000;
    expect(saveToLocal(newer, storage)).toBe(true);
    const before = storage.getItem(BALANCE.SAVE_KEY);

    const stale = freshSave(1_700_000_000_000);
    stale.savedAtMs = 1_700_000_000_000; // >5s older than stored save
    stale.rescuePoints = 1;
    expect(saveToLocal(stale, storage)).toBe(false);
    expect(storage.getItem(BALANCE.SAVE_KEY)).toBe(before);
  });

  it('Show Floor Droppings OFF generates zero pellet messes but still creates splash/cloudy messes', () => {
    const { store } = makeStore(21);
    store.setSettings({ showFloorDroppings: false, weatherEnabled: false });
    // Keep bowls full so nothing else interferes, then run ~30 minutes of active ticks.
    for (let i = 0; i < 3600; i++) {
      for (const b of store.activeRoom.bowls) b.fill = 1;
      store.tick(0.5);
      if (i % 120 === 0) store.tick(5); // advance active-play clock in small steps
    }
    const messes = store.activeRoom.messes;
    expect(messes.length).toBeGreaterThan(0);
    expect(messes.some((m) => m.kind === 'pellet')).toBe(false);
  });
});
