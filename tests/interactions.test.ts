import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { dayKey } from '../src/state/clock';
import { applyPet, applyScritch, petComfortNow, previewPet, treatMath } from '../src/systems/interactions';
import type { Pigeon } from '../src/state/types';
import { makeStore } from './helpers';

const I = BALANCE.INTERACTION;

function spawn(store: ReturnType<typeof makeStore>['store'], over: Partial<Pigeon> = {}): Pigeon {
  return store.qaAddBird({ ailment: 'none', name: 'Mochi', roomId: 'room_1', attitude: 'chill', trust: 50, happiness: 50, lifeStage: 'adult', pendingTriage: false, ...over } as any);
}

describe('v1.5 Petting and interaction math', () => {
  it('allows 3 pets per pigeon per rolling 24 hours, then refuses with a wait time and gives nothing', () => {
    const { store, clock } = makeStore();
    // v1.9: lock Pebble as today's Coo of the Day so Mochi gets plain pet numbers (no star bonus).
    store.ensureCooOfDay(clock.nowMs);
    const bird = spawn(store);
    const xp0 = store.state.xp;

    const p1 = store.petBird(bird.id);
    expect(p1.ok).toBe(true);
    expect(p1.trustGain).toBe(1);
    expect(p1.happinessGain).toBe(3); // chill x steady Trust
    expect(p1.comfort).toBe(24); // 30 x 0.8 comfort for a chill bird
    expect(bird.trust).toBe(51);
    expect(bird.happiness).toBe(53);
    expect(bird.petTimesMs).toHaveLength(1);

    const p2 = store.petBird(bird.id);
    expect(p2.ok).toBe(true);
    expect(p2.trustGain).toBe(0); // once-per-day Trust holds
    expect(p2.happinessGain).toBe(0.5);
    expect(p2.comfort).toBe(48);

    const p3 = store.petBird(bird.id);
    expect(p3.ok).toBe(true);
    expect(p3.comfort).toBe(72);
    expect(p3.trustGain).toBe(0);
    expect(bird.petTimesMs).toHaveLength(3);
    expect(store.state.xp).toBe(xp0 + 3 * BALANCE.XP.pet);

    // 4th pet inside 24 hours: refused, no stats, no XP, no comfort hold.
    const pv = previewPet(bird, clock.nowMs, dayKey(clock.nowMs));
    expect(pv).toMatchObject({ canPet: false, limitReached: true, petsUsed: 3, petsLeft: 0 });
    const refused = store.petBird(bird.id);
    expect(refused.ok).toBe(false);
    expect(refused.error).toContain('3 pets in 24 hours');
    expect(refused.error).toMatch(/Try again in/);
    expect(store.state.xp).toBe(xp0 + 3 * BALANCE.XP.pet);
    expect(bird.trust).toBe(51);
    expect(bird.happiness).toBe(54);
    expect(bird.petBreakHold).toBe(false);
    expect(bird.petTimesMs).toHaveLength(3);

    // Spamming after the limit does nothing, even when comfort has fully faded.
    clock.advance(60_000);
    expect(store.petBird(bird.id).ok).toBe(false);
    expect(bird.petComfort).toBe(0);

    // Each pigeon has its own limit.
    const other = spawn(store, { name: 'Biscuit' });
    expect(store.petBird(other.id).ok).toBe(true);

    // 2 s before the 24-hour mark: still refused. Just after it: one more pet is allowed.
    clock.advance(24 * 60 * 60 * 1000 - 60_000 - 2000);
    expect(store.petBird(bird.id).ok).toBe(false);
    clock.advance(3000);
    const fourth = store.petBird(bird.id);
    expect(fourth.ok).toBe(true);
    expect(fourth.trustGain).toBe(1); // new day: daily Trust bonus is back
    expect(bird.petTimesMs).toHaveLength(1); // old pets left the window
    expect(previewPet(bird, clock.nowMs, dayKey(clock.nowMs)).petsLeft).toBe(2);
  });

  it('comfort meter still asks for a break: wiggle-out, settle hold, then pets work again', () => {
    const { store, clock } = makeStore();
    const bird = spawn(store, { petComfort: 72, petComfortAtMs: clock.nowMs });

    const p1 = store.petBird(bird.id);
    expect(p1.ok).toBe(true);
    expect(p1.comfort).toBe(96); // 72 + 24
    expect(p1.trustGain).toBe(1);

    const refused = store.petBird(bird.id);
    expect(refused.ok).toBe(false);
    expect(refused.error).toContain('wiggled out');
    expect(bird.petBreakHold).toBe(true);
    expect(bird.trust).toBe(51);
    expect(petComfortNow(bird, clock.nowMs)).toBe(96);

    // After 3 s the meter is under the break mark, but the bird is still on its settle hold.
    clock.advance(3000);
    expect(store.petBird(bird.id).ok).toBe(false);

    // After 8 more seconds comfort is 41, below the resume mark, so pets work again.
    clock.advance(8000);
    const again = store.petBird(bird.id);
    expect(again.ok).toBe(true);
    expect(again.trustGain).toBe(0);
    expect(again.comfort).toBe(65); // 41 + 24
    expect(bird.petTimesMs).toHaveLength(2); // refused pets were not counted

    // Next day the daily bonus returns (pet timestamps are already 24 h old or pruned).
    clock.advance(24 * 60 * 60 * 1000);
    const nextDay = store.petBird(bird.id);
    expect(nextDay.ok).toBe(true);
    expect(nextDay.trustGain).toBe(1);
    expect(bird.lastPetDate).toBe(dayKey(clock.nowMs));
  });

  it('scales petting by attitude, Trust tier and active treatment', () => {
    const { store, clock } = makeStore();
    const nowMs = clock.nowMs;
    const today = dayKey(nowMs);
    const pv = (over: Partial<Pigeon>) => previewPet(spawn(store, over), nowMs, today);

    expect(pv({ attitude: 'chill' })).toMatchObject({ happinessGain: 3, trustGain: 1, comfortAfter: 24 });
    expect(pv({ attitude: 'goofy' })).toMatchObject({ happinessGain: 4, trustGain: 1, comfortAfter: 29 }); // 1.25x happy, 0.95x comfort
    expect(pv({ attitude: 'shy' })).toMatchObject({ happinessGain: 3, trustGain: 2, comfortAfter: 38 }); // 1.5x trust, 1.25x comfort
    expect(pv({ attitude: 'bold' })).toMatchObject({ happinessGain: 3, trustGain: 1, comfortAfter: 36 }); // 0.9x happy, 1.2x comfort
    expect(pv({ attitude: 'sassy' })).toMatchObject({ happinessGain: 3, trustGain: 1, comfortAfter: 36 }); // 0.8x trust still rounds to 1
    expect(pv({ attitude: 'homebody' })).toMatchObject({ happinessGain: 3, trustGain: 1, comfortAfter: 27 });

    // Low Trust: smaller Happiness gain, faster comfort build-up.
    expect(pv({ trust: 20 })).toMatchObject({ happinessGain: 2, comfortAfter: 29 }); // 3 x 0.75; 30 x 0.8 x 1.2
    // High Trust: bigger Happiness gain, slower comfort build-up.
    expect(pv({ trust: 85 })).toMatchObject({ happinessGain: 4, comfortAfter: 20 }); // 3 x 1.25; 30 x 0.8 x 0.85
    // A bird still in treatment tires of petting a little faster.
    expect(pv({ treatmentStage: 1, healCompleteAtMs: nowMs + 60 * 60 * 1000 })).toMatchObject({ happinessGain: 3, comfortAfter: 28 }); // 24 x 1.15

    // A shy bird reaches the break mark one pet sooner than a chill bird.
    const shy = spawn(store, { attitude: 'shy' });
    expect(applyPet(shy, nowMs, today).comfort).toBe(38);
    expect(applyPet(shy, nowMs, today).comfort).toBe(76);
    expect(applyPet(shy, nowMs, today).comfort).toBe(100);
    expect(applyPet(shy, nowMs, today).ok).toBe(false);
    // Extra pets never give Trust.
    expect(shy.trust).toBe(52);
  });

  it('head-scritches unlock at Trust 25, pay once per day, scale Happiness and calm the comfort meter', () => {
    const { store, clock } = makeStore();
    const bird = spawn(store, { attitude: 'goofy', trust: 10, happiness: 40 });
    expect(store.scritchBird(bird.id).ok).toBe(false);
    expect(store.scritchBird(bird.id).error).toContain('Trust 25');

    bird.trust = 30;
    bird.petComfort = 72;
    bird.petComfortAtMs = clock.nowMs;
    const res = store.scritchBird(bird.id);
    expect(res.ok).toBe(true);
    expect(res.trustGain).toBe(BALANCE.TRUST.scritch);
    expect(res.happinessGain).toBe(8); // 6 x 1.25 goofy
    expect(bird.trust).toBe(34);
    expect(bird.happiness).toBe(48);
    expect(bird.petComfort).toBe(48); // 72 - 30 x 0.8
    expect(bird.petBreakHold).toBe(false);

    expect(store.scritchBird(bird.id).ok).toBe(false); // once per day
    clock.advance(24 * 60 * 60 * 1000);
    expect(store.scritchBird(bird.id).ok).toBe(true);

    // A city bird cannot get a head-scritch.
    const cityBird = spawn(store, { roomId: 'city', trust: 60 });
    expect(store.scritchBird(cityBird.id).ok).toBe(false);
  });

  it('hand-treat math: favourite doubles Happiness, attitude scales it, back-to-back treats are a half snack', () => {
    const { store, clock } = makeStore();
    const bird = spawn(store, { attitude: 'goofy', favFood: 'peanuts', favFoodDiscovered: false, trust: 20, happiness: 50 });
    store.state.pantry.peanuts = 3;
    store.state.pantry.basic_seed = 3;

    const first = store.handTreatBird(bird.id, 'peanuts');
    expect(first.ok).toBe(true);
    expect(first.happinessGain).toBe(15); // 6 x 2 favourite x 1.25 goofy
    expect(first.trustGain).toBe(6);
    expect(bird.trust).toBe(26);
    expect(bird.lastTreatAtMs).toBe(clock.nowMs);

    const snack = store.handTreatBird(bird.id, 'basic_seed');
    expect(snack.ok).toBe(true);
    expect(snack.happinessGain).toBe(4); // 7.5 x 0.5, rounded
    expect(snack.trustGain).toBe(1); // 2 x 0.5

    clock.advance(I.treatFreshSec * 1000 + 1000);
    const fresh = store.handTreatBird(bird.id, 'peanuts');
    expect(fresh.happinessGain).toBe(15);
    expect(fresh.trustGain).toBe(6);

    // Direct math check: a low-attitude bird gets less, a hungry-for-treat window gets full value.
    const bold = spawn(store, { attitude: 'bold', favFood: 'basic_seed' });
    expect(treatMath(bold, 'basic_seed', clock.nowMs)).toMatchObject({ favorite: true, repeat: false, happinessGain: 11, trustGain: 6 }); // 12 x 0.9
  });

  it('guards petting in the city, at intake, and clamps comfort at 0..100', () => {
    const { store, clock } = makeStore();
    const cityBird = spawn(store, { roomId: 'city' });
    expect(store.petBird(cityBird.id).ok).toBe(false);
    expect(cityBird.trust).toBe(50);

    const triageBird = spawn(store, { pendingTriage: true });
    expect(store.petBird(triageBird.id).ok).toBe(false);

    const bird = spawn(store, { happiness: 99, trust: 99 });
    const res = store.petBird(bird.id);
    expect(res.ok).toBe(true);
    expect(bird.happiness).toBe(100);
    expect(bird.trust).toBe(100);

    const low = spawn(store, { petComfort: 12, petComfortAtMs: clock.nowMs });
    clock.advance(10_000);
    expect(petComfortNow(low, clock.nowMs)).toBe(0);

    const direct = spawn(store, { petComfort: 0, petComfortAtMs: clock.nowMs });
    expect(applyPet(direct, clock.nowMs, dayKey(clock.nowMs)).ok).toBe(true);
    expect(direct.petComfort).toBe(24);
    // A head-scritch never pushes comfort below zero.
    const wiggly = spawn(store, { petComfort: 5, petComfortAtMs: clock.nowMs, lastScritchDay: null });
    const calm = applyScritch(wiggly, clock.nowMs, dayKey(clock.nowMs));
    expect(calm.ok).toBe(true);
    expect(wiggly.petComfort).toBe(0);
  });
});
