import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import { LEGENDARY_POOL } from '../src/data/catalog';
import { createBird, createInitialState } from '../src/state/factories';
import { Store } from '../src/state/store';
import { tickContagion } from '../src/systems/contagion';
import { resolveCrateDuplicate, rollLegendary } from '../src/systems/draws';
import { areRelated, createNestForPair, needsFinalCheck, tickBonding, tickNests } from '../src/systems/genetics';
import type { Bowl, Nest, Pigeon, SaveState } from '../src/state/types';
import { emptySave, freshSave, makeStore, MemoryStorage, seededRng } from './helpers';

const T = 1_700_000_000_000;
const TODAY = (() => {
  const d = new Date(T);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

function storeWith(state: SaveState, seed = 7, now = T): Store {
  return new Store({ state, storage: new MemoryStorage(), rng: seededRng(seed), now: () => now });
}

function bowl(id: string, kind: Bowl['kind']): Bowl {
  return { id, kind, x: 2 + (id.length % 3), y: 5, fill: 1, flagged: false, sanitizeStep: 0, isBath: false };
}

describe('v1.4 soft-lock guards', () => {
  it('pays a daily Sanctuary Care Stipend (+50/resident, max +200) once per day for permanent residents', () => {
    const s = emptySave(T);
    s.lastDailyCareDay = TODAY; // isolate the stipend from the daily care bonus
    const store = storeWith(s);
    for (let i = 0; i < 5; i++) store.qaAddBird({ origin: 'banded_domestic', name: `Resident${i}`, roomId: 'room_1' });
    const rp0 = store.state.rescuePoints;
    store.tick(0.1);
    expect(store.state.rescuePoints).toBe(rp0 + 200); // 5 x 50 = 250 -> capped at 200
    expect(store.state.lastStipendDay).toBe(TODAY);
    store.tick(0.1);
    expect(store.state.rescuePoints).toBe(rp0 + 200); // no second payout the same day
    store.state.lastStipendDay = '2000-01-01'; // next day
    store.tick(0.1);
    expect(store.state.rescuePoints).toBe(rp0 + 400);
  });

  it('does not pay the stipend when there are no permanent residents', () => {
    const s = emptySave(T);
    s.lastDailyCareDay = TODAY;
    const store = storeWith(s);
    store.tick(0.1);
    expect(store.state.rescuePoints).toBe(BALANCE.STARTER.rescuePoints);
    expect(store.state.lastStipendDay).toBeNull();
  });

  it('blocks closing the last screened window in a room', () => {
    const store = storeWith(emptySave(T));
    expect(store.toggleWindow('back', 2, 1).ok).toBe(true); // free voucher window
    const closeLast = store.toggleWindow('back', 2, 1);
    expect(closeLast.ok).toBe(false);
    expect(closeLast.error).toMatch(/at least one screened window/i);
    expect(store.activeRoom.windows).toHaveLength(1);
    // With a second window cut, closing one is allowed, but never the last one.
    store.state.rescuePoints = 500;
    expect(store.toggleWindow('back', 5, 1).ok).toBe(true);
    expect(store.toggleWindow('back', 2, 1).ok).toBe(true);
    expect(store.activeRoom.windows).toHaveLength(1);
    expect(store.toggleWindow('back', 5, 1).ok).toBe(false);
  });

  it('Room 2 unlock adds free starter bowls to the Toy Bin and blocks transfers while the target room has no bowls', () => {
    const store = storeWith(freshSave(T));
    store.state.rescuePoints = 1300;
    const seedBefore = store.state.toyBin.find((t) => t.itemId === 'seed_bowl')?.qty ?? 0;
    const waterBefore = store.state.toyBin.find((t) => t.itemId === 'water_bowl')?.qty ?? 0;
    expect(store.unlockRoom2().ok).toBe(true);
    expect(store.state.rooms.room_2.bowls).toHaveLength(0);
    expect(store.state.toyBin.find((t) => t.itemId === 'seed_bowl')?.qty).toBe(seedBefore + 1);
    expect(store.state.toyBin.find((t) => t.itemId === 'water_bowl')?.qty).toBe(waterBefore + 1);

    const blocked = store.checkMoveBird('pebble', 'room_2');
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toMatch(/seed bowl and a water bowl/i);

    // Place the free bowls in Room 2, then the move is allowed.
    expect(store.setActiveRoom('room_2').ok).toBe(true);
    expect(store.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    expect(store.placeFurnitureFromBin('water_bowl', 3, 2, 0).ok).toBe(true);
    expect(store.checkMoveBird('pebble', 'room_2').ok).toBe(true);
  });

  it('starter seed bowl lands empty, teaches one tap-to-fill, and uses 1 pantry throw; water stays free', () => {
    const store = storeWith(emptySave(T));
    store.placeFurnitureFromBin('seed_bowl', 2, 2, 0);
    store.placeFurnitureFromBin('water_bowl', 3, 2, 0);
    const seedBowl = store.activeRoom.bowls.find((b) => b.kind === 'seed')!;
    const waterBowl = store.activeRoom.bowls.find((b) => b.kind === 'water')!;
    expect(seedBowl.fill).toBe(0);
    expect(waterBowl.fill).toBe(1);
    const pantryBefore = store.state.pantry.basic_seed;
    store.bowlAction(seedBowl.id);
    expect(seedBowl.fill).toBe(1);
    expect(store.state.pantry.basic_seed).toBe(pantryBefore - 1);
    // Water refill costs nothing. v1.5: it pays the small refill task reward instead.
    store.bowlAction(waterBowl.id); // empty it
    const rpBefore = store.state.rescuePoints;
    const xpBefore = store.state.xp;
    store.bowlAction(waterBowl.id); // refill it free
    expect(waterBowl.fill).toBe(1);
    expect(store.state.rescuePoints).toBe(rpBefore + BALANCE.RP.refillBowl);
    expect(store.state.xp).toBe(xpBefore + BALANCE.XP.refillBowl);
  });

  it('Trip 1 keeps firstTripDone false after leaving with nobody, and flips only after a sick bird is captured and brought home', () => {
    const store = storeWith(emptySave(T), 11);
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    expect(store.state.firstTripDone).toBe(false);
    // Back Home with an empty carrier: onboarding halo must survive.
    expect(store.returnToRoomFromCity().ok).toBe(true);
    expect(store.state.firstTripDone).toBe(false);

    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    const special = store.state.birds.find((b) => b.roomId === 'city' && b.ailment === 'stringfoot');
    expect(special).toBeTruthy();
    const cap = store.finishCityCapture(special!.id, true);
    expect(cap.ok).toBe(true);
    expect(cap.result).toBe('captured');
    expect(store.state.firstTripDone).toBe(false); // not until safely home
    expect(store.returnToRoomFromCity().ok).toBe(true);
    expect(store.state.firstTripDone).toBe(true);
  });
});

describe('v1.4 exploits, economy and carrier rules', () => {
  it('pins wild city intake stats so High-Care takes real care time', () => {
    const store = storeWith(freshSave(T), 3);
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    const wilds = store.state.birds.filter((b) => b.roomId === 'city' && b.origin === 'wild' && !b.isAlumni);
    expect(wilds.length).toBeGreaterThan(0);
    for (const b of wilds) {
      expect(b.happiness).toBeGreaterThanOrEqual(BALANCE.INTAKE.happinessMin);
      expect(b.happiness).toBeLessThanOrEqual(BALANCE.INTAKE.happinessMax);
      expect(b.trust).toBeGreaterThanOrEqual(BALANCE.INTAKE.trustMin);
      expect(b.trust).toBeLessThanOrEqual(BALANCE.INTAKE.trustMax);
      if (b.ailment === 'none') {
        expect(b.health).toBeGreaterThanOrEqual(BALANCE.INTAKE.healthMin);
        expect(b.health).toBeLessThanOrEqual(BALANCE.INTAKE.healthMax);
      }
    }
  });

  it('Tier 2 soft carrier: one 20% spread check when a contagious bird rides with a healthy one', () => {
    const run = (roll: number) => {
      const s = freshSave(T);
      s.carrierTier = 2;
      const now = T + 1000;
      const store = new Store({ state: s, storage: new MemoryStorage(), rng: () => roll, now: () => now });
      expect(store.startCityTrip('basic_seed').ok).toBe(true);
      const city = store.state.city!;
      const a = createBird(store.state, { roomId: 'city', origin: 'wild', morph: 'checker', name: 'Sickly', ailment: 'canker' }, seededRng(1));
      a.isContagious = true;
      const b = createBird(store.state, { roomId: 'city', origin: 'wild', morph: 'blue_bar', name: 'Clean', ailment: 'none' }, seededRng(2));
      a.pendingTriage = true;
      b.pendingTriage = true;
      a.inCarrier = true;
      b.inCarrier = true;
      store.state.birds.push(a, b);
      city.carrier = [a.id, b.id];
      expect(store.returnToRoomFromCity().ok).toBe(true);
      return { a, b };
    };
    const spread = run(0.1); // 0.1 < 0.2 -> spreads
    expect(spread.b.ailment).toBe('canker');
    expect(spread.b.isContagious).toBe(true);
    expect(spread.b.inRoomInfection).toBe(true);
    const safe = run(0.5); // 0.5 >= 0.2 -> no spread
    expect(safe.b.ailment).toBe('none');
    expect(safe.b.isContagious).toBe(false);
  });

  it('Canker clears only after 3 timed water check-ins; late doses have zero penalty and the 30m gate never skips stages', () => {
    const { store, clock } = makeStore(31);
    const bird = store.qaAddBird({ ailment: 'canker', isContagious: true, name: 'Puff' });
    const start = store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false, medId: 'anti_canker_drops' });
    expect(start.ok).toBe(true);
    expect(bird.treatmentStage).toBe(1);
    expect(bird.roomId.startsWith('quarantine_')).toBe(true);
    expect(bird.quarantineSlot).toBe(0); // first physical tote
    expect(bird.qBowl?.stagesDone).toBe(1);
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + healDurationMs('canker'));

    // 30m passes offline while treatStagesDone is still 1: NOT ready to clear.
    clock.advance(healDurationMs('canker') + 1000);
    expect(needsFinalCheck(bird, clock.nowMs)).toBe(false);
    expect(bird.ailment).toBe('canker');
    expect(bird.treatmentStage).toBe(1); // the 30m gate never skips the remaining doses

    const s2 = store.performCankerCheckIn(bird.id);
    expect(s2.ok).toBe(true);
    expect(s2.cleared).toBe(false);
    expect(bird.treatmentStage).toBe(2);
    expect(store.performCankerCheckIn(bird.id).ok).toBe(false); // timer gate for the next dose

    // Very late final dose (days later): zero extra penalty, clears fully.
    clock.advance(3 * 24 * 60 * 60 * 1000);
    const s3 = store.performCankerCheckIn(bird.id);
    expect(s3.ok).toBe(true);
    expect(s3.cleared).toBe(true);
    expect(bird.ailment).toBe('none');
    expect(bird.isContagious).toBe(false);
    expect(bird.health).toBe(100);
    expect(bird.qBowl?.stagesDone).toBe(3);
  });

  it('duplicate Mystery Rescue Crates always bring a new crate; the player picks Keep the bird or Exchange for 15 Tokens', () => {
    const save = freshSave(T);
    save.ownedLegendaries.push('mystery_crate_fantail');
    // rng 0.35 lands on mystery_crate_fantail (weight window 74..82 of the 127-weight pool).
    const fanIdx = LEGENDARY_POOL.findIndex((e) => e.id === 'mystery_crate_fantail');
    expect(fanIdx).toBeGreaterThanOrEqual(0);
    const cratesBefore = save.pendingCrates.length;
    const d1 = rollLegendary(save, 'test', () => 0.615, 1000);
    expect(d1.itemId).toBe('mystery_crate_fantail');
    expect(d1.duplicateKind).toBe('crate');
    expect(d1.duplicateChoiceOpen).toBe(true);
    expect(d1.tokensAwarded).toBe(15);
    expect(save.pendingCrates.length).toBe(cratesBefore + 1); // second Fantail crate is real
    expect(save.goldenTokens).toBe(0); // not auto-converted
    // Exchange: crate disappears, +15 Tokens.
    expect(resolveCrateDuplicate(save, d1.id, false)).toBe(true);
    expect(save.pendingCrates.length).toBe(cratesBefore);
    expect(save.goldenTokens).toBe(15);

    // Keep: crate stays, no tokens.
    const d2 = rollLegendary(save, 'test', () => 0.615, 2000);
    expect(save.pendingCrates.length).toBe(cratesBefore + 1);
    expect(resolveCrateDuplicate(save, d2.id, true)).toBe(true);
    expect(save.pendingCrates.length).toBe(cratesBefore + 1);
    expect(save.goldenTokens).toBe(15);
    expect(resolveCrateDuplicate(save, d2.id, false)).toBe(false); // already resolved
  });

  it('duplicate Legendary decor still auto-converts to 15 Tokens', () => {
    const save = freshSave(T);
    save.ownedLegendaries.push('legendary_rainfall_fountain');
    const d = rollLegendary(save, 'test', () => 0.05, 1000); // first pool entry: rainfall fountain (weight 10/81)
    expect(d.itemId).toBe('legendary_rainfall_fountain');
    expect(d.duplicate).toBe(true);
    expect(d.duplicateKind).toBeUndefined();
    expect(save.goldenTokens).toBe(15);
    expect(save.pendingCrates.length).toBe(0);
  });
});

describe('v1.4 schema, quarantine shelf, outbreak re-triage and familes', () => {
  it('quarantine placements use room-scoped slots, an embedded treated-water bowl, and slot 2+ overflows onto the virtual shelf', () => {
    const { store } = makeStore(41);
    const ids = ['q1', 'q2', 'q3'];
    const birds = ids.map((n) => store.qaAddBird({ ailment: 'canker', isContagious: true, name: n }));
    birds.forEach((b) => {
      const res = store.startRecoveryAfterBench(b.id, { quarantine: true, sipShave: false, medId: 'anti_canker_drops' });
      expect(res.ok).toBe(true);
    });
    expect(birds.map((b) => b.quarantineSlot)).toEqual([0, 1, 2]);
    expect(birds.every((b) => b.qRoomId === 'room_1')).toBe(true);
    expect(birds.every((b) => b.qBowl && b.qBowl.stagesDone === 1)).toBe(true);
    expect(new Set(birds.map((b) => b.roomId)).size).toBe(3); // each tote id is unique
  });

  it('in-room infection sets inRoomInfection and one tap isolates the bird straight into the treated-water course', () => {
    const save = freshSave(T);
    save.rooms.room_1.bowls = [bowl('b_seed', 'seed'), bowl('b_water', 'water')];
    save.rooms.room_1.bowls[1].flagged = true;
    save.rooms.room_1.bowls[1].fill = 0.8;
    save.rooms.room_1.contagionRiskAccumSec = 0;
    const store = storeWith(save, 7);
    const target = store.qaAddBird({ name: 'Roomie', health: 90, ailment: 'none' });
    const events = tickContagion(save, 'room_1', BALANCE.CONTAGION.rollIntervalSec + 0.1, true, () => 0);
    expect(events.some((e) => e.type === 'birdInfected' && e.birdId === target.id)).toBe(true);
    expect(target.inRoomInfection).toBe(true);
    expect(target.ailment).toBe('canker');

    const res = store.isolateInfectedBird(target.id);
    expect(res.ok).toBe(true);
    expect(target.roomId.startsWith('quarantine_')).toBe(true);
    expect(target.quarantineSlot).toBe(0);
    expect(target.inRoomInfection).toBe(false);
    expect(target.treatmentStage).toBe(1);
    expect(target.careRewarded).toBe(true);
    expect(target.healCompleteAtMs).toBe(T + healDurationMs('canker'));
    expect(target.qBowl?.stagesDone).toBe(1);
    expect(store.isolateInfectedBird(target.id).ok).toBe(false); // not needed twice
  });

  it('petBird gives the daily Trust bonus only once per day (no infinite pet spam)', () => {
    let now = T;
    const save = freshSave(T);
    save.lastDailyCareDay = TODAY;
    const store = new Store({ state: save, storage: new MemoryStorage(), rng: seededRng(5), now: () => now });
    const bird = store.state.birds.find((b) => b.id === 'pebble')!;
    bird.trust = 10;
    store.petBird(bird.id);
    expect(bird.trust).toBe(11);
    expect(bird.lastPetDate).toBeTruthy();
    store.petBird(bird.id);
    store.petBird(bird.id);
    expect(bird.trust).toBe(11); // same day: no more Trust
    now += 24 * 60 * 60 * 1000;
    store.petBird(bird.id);
    expect(bird.trust).toBe(12);
  });

  it('caps nests at 1 active nest per hideout and blocks parent/child or sibling bonding', () => {
    const save = freshSave(T);
    // Cubby sits at tile (4,1) -> world center (-0.5, -3.5).
    const mk = (name: string) => {
      const b = createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name, health: 100, ailment: 'none' }, seededRng(name.length + 1));
      b.pos = [-0.5, 0, -3.5];
      save.birds.push(b);
      return b;
    };
    const a = mk('Ann');
    const b = mk('Bea');
    const c = mk('Cal');
    const d = mk('Dee');
    a.isBondedMate = b.isBondedMate = true;
    a.bondTargetId = b.id;
    b.bondTargetId = a.id;
    c.isBondedMate = d.isBondedMate = true;
    c.bondTargetId = d.id;
    d.bondTargetId = c.id;
    const ev = tickNests(save, 'room_1', 1, true, seededRng(3), T);
    void ev;
    expect(save.rooms.room_1.nests).toHaveLength(1); // second pair cannot stack on the same cubby
    expect(save.rooms.room_1.nests[0].furnitureUid).toBe('cubby_1');

    // Related birds never build a bond: fresh save with only a parent and its child near the cubby.
    const save2 = freshSave(T);
    save2.birds = [];
    const parent = createBird(save2, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Parent', health: 100, ailment: 'none' }, seededRng(7));
    const child = createBird(save2, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Child', health: 100, ailment: 'none' }, seededRng(8));
    parent.pos = [-0.5, 0, -3.5];
    child.pos = [-0.4, 0, -3.4];
    child.parentIds = [parent.id, 'other_parent'];
    child.lineageIds = [parent.id, 'other_parent'];
    save2.birds.push(parent, child);
    expect(areRelated(parent, child)).toBe(true);
    const bondEvents = tickBonding(save2, 'room_1', 30, true);
    expect(bondEvents.some((e) => e.type === 'bonded')).toBe(false);
    expect(child.bondTargetId).toBeNull();
    expect(parent.bondScore).toBe(0);
    // Unrelated adults in the same spot do pair up (Bond Meter climbs toward 100).
    child.parentIds = null;
    child.lineageIds = [];
    tickBonding(save2, 'room_1', 30, true);
    expect(parent.bondTargetId).toBe(child.id);
    expect(parent.bondScore).toBeGreaterThan(0);
    const okEvents = tickBonding(save2, 'room_1', 60, true);
    expect(okEvents.some((e) => e.type === 'bonded')).toBe(true);
  });

  it('pauses squab growth (zero death) while bowls are empty, and resumes when bowls hold food and water', () => {
    const save = freshSave(T);
    const a = save.birds[0];
    const b = createBird(save, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Partner', health: 100, ailment: 'none' }, seededRng(2));
    save.birds.push(b);
    a.isBondedMate = b.isBondedMate = true;
    a.bondTargetId = b.id;
    b.bondTargetId = a.id;
    const nest: Nest = createNestForPair(save, 'room_1', a.id, b.id, 5, 5);
    const young = createBird(save, { roomId: 'room_1', origin: 'hatched_wild', morph: 'blue_bar', lifeStage: 'squab', name: 'Peep', health: 100, ailment: 'none' }, seededRng(3));
    save.birds.push(young);
    nest.eggState = 'squab';
    nest.youngBirdId = young.id;
    // Empty both bowls.
    for (const x of save.rooms.room_1.bowls) x.fill = 0;
    tickNests(save, 'room_1', BALANCE.GENETICS.squabSec + 5, true, seededRng(4), T);
    expect(young.lifeStage).toBe('squab');
    expect(young.stageProgressSec).toBe(0);
    // Refill: growth resumes.
    save.rooms.room_1.bowls[0].fill = 1;
    save.rooms.room_1.bowls[1].fill = 1;
    tickNests(save, 'room_1', BALANCE.GENETICS.squabSec + 5, true, seededRng(4), T + 100);
    expect(young.lifeStage).toBe('fledgling');
  });

  it('a finished wrap left overdue for days keeps zero penalty and still finalizes to 100% health', () => {
    const { store, clock } = makeStore(51);
    const bird = store.qaAddBird({ ailment: 'wing_injury', name: 'Wrapster' });
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false, wrapStyleId: 'teal_stars' }).ok).toBe(true);
    clock.advance(7 * 24 * 60 * 60 * 1000);
    store.tick(0.5);
    expect(needsFinalCheck(bird, clock.nowMs)).toBe(true);
    const res = store.finalizeBirdCheckIn(bird.id);
    expect(res.ok).toBe(true);
    expect(bird.health).toBe(100);
    expect(bird.ailment).toBe('none');
    expect(bird.wrapStyleId).toBeNull();
    // No hidden late-unwrap debuff exists anywhere: a second check-in is refused cleanly.
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(false);
  });
});
