import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { createBird } from '../src/state/factories';
import type { Nest, Pigeon } from '../src/state/types';
import {
  adoptionEligibility,
  canMoveBirdToRoom,
  createNestForPair,
  isHealthFull,
  isSanctuaryResident,
  ownSanctuaryResident,
  releaseBlockedMessage,
  releaseEligibility,
} from '../src/systems/genetics';
import { freshSave, makeStore, seededRng } from './helpers';

function addEligible(save: ReturnType<typeof freshSave>, overrides: Partial<Pigeon> = {}): Pigeon {
  const bird = createBird(
    save,
    {
      roomId: 'room_1', origin: 'wild', morph: 'blue_bar', name: 'Skye', ailment: 'none', health: 100, happiness: 80, trust: 40,
      lifeStage: 'adult', pos: [2, 0, 2],
    },
    seededRng(5),
  );
  bird.careRewarded = true;
  bird.ailment = 'none';
  bird.treatmentStage = 0;
  bird.healCompleteAtMs = null;
  bird.wrapStyleId = null;
  bird.isContagious = false;
  bird.hasPermanentDisability = false;
  bird.pendingTriage = false;
  Object.assign(bird, overrides);
  save.birds.push(bird);
  return bird;
}

function addRaisingNest(save: ReturnType<typeof freshSave>, parentId: string, state: 'squab' | 'fledgling'): Nest {
  const room = save.rooms.room_1;
  const nest: Nest = {
    id: `nest_${state}`, roomId: 'room_1', x: 5, y: 5, parentAId: parentId, parentBId: 'pebble', twigs: 3, eggState: state,
    eggTimerSec: 0, feggCooldownSec: 0, feggShortcutAtMs: null, youngBirdId: 'some_young', fEggSessionId: 1, lastProgressSec: 0, activeSessionDone: true,
  };
  room.nests.push(nest);
  return nest;
}

describe('releaseEligibility — all five release gates', () => {
  it('allows a 100% healthy wild adult with no disability or active parenting', () => {
    const save = freshSave();
    const bird = addEligible(save);
    const res = releaseEligibility(save, bird.id);
    expect(res.eligible).toBe(true);
    expect(res.reasons).toEqual([]);
    expect(res.wildLineage).toBe(true);
  });

  it('allows a matured wild-lineage fledgling (origin hatched_wild) with no rescue band', () => {
    const save = freshSave();
    const bird = addEligible(save, { origin: 'hatched_wild', hasRescueLegBand: false });
    expect(releaseEligibility(save, bird.id).eligible).toBe(true);
  });

  it('Gate 1 — blocks banded domestics, mystery crate birds and domestic-lineage fledglings', () => {
    for (const origin of ['banded_domestic', 'mystery_crate', 'hatched_domestic'] as const) {
      const save = freshSave();
      const bird = addEligible(save, { origin, hasRescueLegBand: origin !== 'hatched_domestic' });
      const res = releaseEligibility(save, bird.id);
      expect(res.eligible).toBe(false);
      expect(res.reasons).toContain('domestic');
      expect(releaseBlockedMessage(res.reasons)).toMatch(/Sanctuary Residents forever/i);
    }
    // Wild origin but carrying a stamped metallic rescue band is still blocked.
    const save = freshSave();
    const bird = addEligible(save, { hasRescueLegBand: true });
    expect(releaseEligibility(save, bird.id).eligible).toBe(false);
    expect(releaseEligibility(save, bird.id).reasons).toContain('domestic');
  });

  it('Gate 2 — blocks sub-100% health, active wraps and unfinished treatment', () => {
    const save = freshSave();
    const bird = addEligible(save, { health: 99 });
    let res = releaseEligibility(save, bird.id);
    expect(res.eligible).toBe(false);
    expect(res.reasons).toContain('health');

    const save2 = freshSave();
    const bird2 = addEligible(save2, { wrapStyleId: 'teal_stars' });
    res = releaseEligibility(save2, bird2.id);
    expect(res.eligible).toBe(false);
    expect(res.reasons).toContain('wraps');

    const save3 = freshSave();
    const bird3 = addEligible(save3, { ailment: 'wing_injury', treatmentStage: 1, healCompleteAtMs: 9999999999999 });
    res = releaseEligibility(save3, bird3.id);
    expect(res.eligible).toBe(false);
    expect(res.reasons).toEqual(expect.arrayContaining(['health', 'treatment']));
  });

  it('Gate 2 (v1.48) — tiny Health dips that still read 100% never block release, adoption or the aviary', () => {
    // Health drifts by fractions each tick: the card rounds it, so 99.5+ shows and counts as 100%.
    expect(isHealthFull(100)).toBe(true);
    expect(isHealthFull(99.6)).toBe(true);
    expect(isHealthFull(99.5)).toBe(true);
    expect(isHealthFull(99.49)).toBe(false);
    expect(isHealthFull(99)).toBe(false);
    const save = freshSave();
    const bird = addEligible(save, { health: 99.6 });
    expect(releaseEligibility(save, bird.id).eligible).toBe(true);
    bird.health = 99.4;
    expect(releaseEligibility(save, bird.id).reasons).toContain('health');
    // Adoption and the aviary move share the same Health rule.
    const save2 = freshSave();
    const resident = addEligible(save2, { origin: 'banded_domestic', hasRescueLegBand: true, health: 99.6 });
    expect(adoptionEligibility(save2, resident.id).eligible).toBe(true);
    resident.health = 99.4;
    expect(adoptionEligibility(save2, resident.id).reasons).toContain('health');
    const save3 = freshSave();
    save3.aviaryUnlocked = true;
    save3.rooms.aviary_1.bowls = [
      { id: 'av_seed', kind: 'seed', x: 2, y: 2, fill: 1, flagged: false, sanitizeStep: 0, isBath: false },
      { id: 'av_water', kind: 'water', x: 3, y: 2, fill: 1, flagged: false, sanitizeStep: 0, isBath: false },
    ];
    const aviaryBird = addEligible(save3, { origin: 'banded_domestic', hasRescueLegBand: true, health: 99.6 });
    expect(canMoveBirdToRoom(save3, aviaryBird.id, 'aviary_1').ok).toBe(true);
    aviaryBird.health = 99.4;
    expect(canMoveBirdToRoom(save3, aviaryBird.id, 'aviary_1').ok).toBe(false);
  });

  it('Gate 3 — blocks any permanent disability (droop, limp, stub toe, wobble)', () => {
    for (const disabilityType of ['wing_droop', 'mild_limp', 'stub_toe', 'wobble'] as const) {
      const save = freshSave();
      const bird = addEligible(save, { hasPermanentDisability: true, disabilityType });
      const res = releaseEligibility(save, bird.id);
      expect(res.eligible).toBe(false);
      expect(res.reasons).toContain('disability');
    }
    // Pebble starts as a disabled Sanctuary Resident.
    const save = freshSave();
    const pebble = save.birds[0];
    const res = releaseEligibility(save, pebble.id);
    expect(res.eligible).toBe(false);
    expect(res.reasons).toContain('disability');
  });

  it('Gate 4 — blocks contagious birds', () => {
    const save = freshSave();
    const bird = addEligible(save, { isContagious: true, ailment: 'canker', treatmentStage: 2 });
    const res = releaseEligibility(save, bird.id);
    expect(res.eligible).toBe(false);
    expect(res.reasons).toContain('contagious');
    // Artificial flag with otherwise healthy state is still blocked.
    const save2 = freshSave();
    const bird2 = addEligible(save2, { isContagious: true });
    expect(releaseEligibility(save2, bird2.id).reasons).toContain('contagious');
  });

  it('Gate 5 — blocks parents currently raising a squab or fledgling', () => {
    const save = freshSave();
    const bird = addEligible(save);
    addRaisingNest(save, bird.id, 'squab');
    let res = releaseEligibility(save, bird.id);
    expect(res.eligible).toBe(false);
    expect(res.reasons).toContain('parent');
    expect(releaseBlockedMessage(res.reasons)).toBe(BALANCE.GENETICS.parentLockMessage);

    const save2 = freshSave();
    const bird2 = addEligible(save2);
    // v1.51: a fledgling only grows inside its nest, so parents stay locked through the fledgling stage.
    addRaisingNest(save2, bird2.id, 'fledgling');
    res = releaseEligibility(save2, bird2.id);
    expect(res.eligible).toBe(false);
    expect(res.reasons).toContain('parent');
    // Once the nest cycle ends, the parent unlocks.
    save2.rooms.room_1.nests = save2.rooms.room_1.nests.filter((n) => n.eggState !== 'fledgling');
    res = releaseEligibility(save2, bird2.id);
    expect(res.eligible).toBe(true);
    expect(res.reasons).not.toContain('parent');
  });

  it('blocks non-adults, birds still in quarantine/city, and unknown ids', () => {
    const save = freshSave();
    const squab = addEligible(save, { lifeStage: 'squab' });
    expect(releaseEligibility(save, squab.id).eligible).toBe(false);
    const q = addEligible(save, { roomId: 'quarantine_1', qRoomId: 'room_1' });
    expect(releaseEligibility(save, q.id).eligible).toBe(false);
    expect(releaseEligibility(save, q.id).reasons).toContain('not_in_room');
    expect(releaseEligibility(save, 'missing').eligible).toBe(false);
  });

  it('flags High-Care only when Happiness >= 75 AND Trust >= 40', () => {
    const save = freshSave();
    const bird = addEligible(save, { happiness: 75, trust: 39.9 });
    expect(releaseEligibility(save, bird.id).highCare).toBe(false);
    bird.trust = 40;
    expect(releaseEligibility(save, bird.id).highCare).toBe(true);
    bird.happiness = 74.9;
    bird.trust = 90;
    expect(releaseEligibility(save, bird.id).highCare).toBe(false);
    bird.happiness = 80;
    bird.trust = 55;
    expect(releaseEligibility(save, bird.id).highCare).toBe(true);
  });
});

describe('releaseWildBird via Store — rewards, alumni, bond cleanup', () => {
  it('releases an eligible bird, records alumni, pays XP/RP and queues a draw', () => {
    const { store } = makeStore(9);
    const bird = addEligible(store.state, { name: 'Skye', happiness: 80, trust: 55 });
    const rpBefore = store.state.rescuePoints;
    const levelBefore = store.state.level;
    const res = store.releaseWildBird(bird.id);
    expect(res.ok).toBe(true);
    expect(res.highCare).toBe(true);
    expect(res.rp).toBe(BALANCE.RP.wildRelease);
    expect(res.releaseDraws?.draws.length).toBeGreaterThanOrEqual(1);
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
    expect(store.state.releasedAlumni[store.state.releasedAlumni.length - 1]).toMatchObject({ name: 'Skye', morph: 'blue_bar' });
    expect(store.state.releaseCount).toBe(1);
    expect(store.state.totalReleases).toBe(1);
    expect(store.state.pendingDrawQueue.length).toBeGreaterThanOrEqual(1);
    // RP: +60 release; level up from XP 80+25=105 adds +100 at Level 2.
    expect(store.state.level).toBe(levelBefore + 1);
    expect(store.state.rescuePoints).toBe(rpBefore + 60 + 100);
    expect(store.state.birds.some((b) => b.name === 'Pebble')).toBe(true);
  });

  it('refuses to release an ineligible bird and changes nothing', () => {
    const { store } = makeStore(9);
    const bird = addEligible(store.state, { health: 60 });
    const before = store.state.birds.length;
    const res = store.releaseWildBird(bird.id);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/100%/);
    expect(store.state.birds.length).toBe(before);
    expect(store.state.pendingDrawQueue.length).toBe(0);
    expect(store.state.releaseCount).toBe(0);
  });

  it('keeps only the last 10 alumni in releasedAlumni', () => {
    const { store } = makeStore(9);
    store.state.releasedAlumni = Array.from({ length: 10 }, (_, i) => ({ name: `Old${i}`, morph: 'blue_bar' as const, releasedAtMs: i }));
    const bird = addEligible(store.state, { name: 'Newest', happiness: 60, trust: 10 });
    expect(store.releaseWildBird(bird.id).ok).toBe(true);
    expect(store.state.releasedAlumni).toHaveLength(10);
    expect(store.state.releasedAlumni[0].name).toBe('Old1');
    expect(store.state.releasedAlumni[9].name).toBe('Newest');
  });
});

describe('v1.17 bonded pairs stay together', () => {
  it('blocks release of a healthy wild feral bonded to a Sanctuary Resident and lets the pair be adopted together', () => {
    const save = freshSave();
    const pebble = save.birds[0]; // wild feral with a permanent wing droop: a Sanctuary Resident
    const healthy = addEligible(save, { name: 'Skye' });
    pebble.bondTargetId = healthy.id;
    pebble.isBondedMate = true;
    healthy.bondTargetId = pebble.id;
    healthy.isBondedMate = true;

    const rel = releaseEligibility(save, healthy.id);
    expect(rel.eligible).toBe(false);
    expect(rel.reasons).toContain('bonded');
    expect(rel.pairReady).toBe(false);
    expect(rel.mateStays).toBe(true);
    expect(rel.mateId).toBe(pebble.id);
    expect(rel.mateName).toBe('Pebble');
    const msg = releaseBlockedMessage(rel.reasons, { birdName: 'Skye', mateName: rel.mateName });
    expect(msg).toMatch(/Pebble/);
    expect(msg).toMatch(/pair for life/i);
    expect(msg).toMatch(/Sanctuary Resident/);

    // The healthy mate is a Sanctuary Resident by bond, and both cards allow the pair to be adopted together.
    expect(ownSanctuaryResident(healthy)).toBe(false);
    expect(isSanctuaryResident(save, healthy)).toBe(true);
    const adHealthy = adoptionEligibility(save, healthy.id);
    expect(adHealthy.eligible).toBe(true);
    expect(adHealthy.bondedMateId).toBe(pebble.id);
    const adPebble = adoptionEligibility(save, pebble.id);
    expect(adPebble.eligible).toBe(true);
    expect(adPebble.bondedMateId).toBe(healthy.id);
  });

  it('refuses to release a healthy bird whose mate is a Sanctuary Resident', () => {
    const { store } = makeStore(9);
    const pebble = store.state.birds[0];
    const healthy = addEligible(store.state, { name: 'Skye' });
    pebble.bondTargetId = healthy.id;
    pebble.isBondedMate = true;
    healthy.bondTargetId = pebble.id;
    healthy.isBondedMate = true;
    const res = store.releaseWildBird(healthy.id);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Pebble/);
    expect(store.state.birds.some((b) => b.id === healthy.id)).toBe(true);
  });

  it('releases two bonded healthy wild ferals together and never splits them', () => {
    const { store } = makeStore(9);
    const a = addEligible(store.state, { name: 'Skye', happiness: 80, trust: 55 });
    const b = addEligible(store.state, { name: 'Ash', happiness: 60, trust: 10 });
    a.bondTargetId = b.id;
    a.isBondedMate = true;
    b.bondTargetId = a.id;
    b.isBondedMate = true;
    // Two healthy ferals are not adoptable: they belong in the wild, together.
    expect(adoptionEligibility(store.state, a.id).reasons).toContain('wild_releasable');
    // While one mate is still healing, neither bird can be released.
    b.health = 70;
    const relA = releaseEligibility(store.state, a.id);
    expect(relA.eligible).toBe(false);
    expect(relA.reasons).toContain('mate_not_ready');
    expect(relA.pairReady).toBe(false);
    expect(releaseBlockedMessage(relA.reasons, { birdName: 'Skye', mateName: relA.mateName })).toMatch(/waits for its mate/);
    expect(releaseEligibility(store.state, b.id).eligible).toBe(false);
    b.health = 100;
    const ok = releaseEligibility(store.state, a.id);
    expect(ok.eligible).toBe(true);
    expect(ok.pairReady).toBe(true);
    expect(ok.mateId).toBe(b.id);

    store.state.releaseCount = 0;
    store.state.totalReleases = 0;
    store.state.releasedAlumni = [];
    const res = store.releaseWildBird(a.id);
    expect(res.ok).toBe(true);
    expect(res.rp).toBe(BALANCE.RP.wildRelease * 2);
    expect(res.xp).toBeGreaterThanOrEqual(BALANCE.XP.wildRelease * 2);
    expect(res.message).toMatch(/together/i);
    expect(store.state.birds.some((x) => x.id === a.id || x.id === b.id)).toBe(false);
    expect(store.state.birds.some((x) => x.name === 'Pebble')).toBe(true);
    expect(store.state.releaseCount).toBe(2);
    expect(store.state.totalReleases).toBe(2);
    expect(store.state.releasedAlumni.map((x) => x.name)).toEqual(expect.arrayContaining(['Skye', 'Ash']));
  });
});

describe('room moves and parent locks', () => {
  it('asks about a bonded mate when moving rooms and can bring both', () => {
    const { store } = makeStore(5);
    store.state.room2Unlocked = true;
    // Room 2 needs bowls before any bird can move in (v1.4 transfer guard).
    store.state.rooms.room_2.bowls.push(
      { id: 'r2_seed', kind: 'seed', x: 2, y: 2, fill: 1, flagged: false, sanitizeStep: 0, isBath: false },
      { id: 'r2_water', kind: 'water', x: 3, y: 2, fill: 1, flagged: false, sanitizeStep: 0, isBath: false },
    );
    const a = store.state.birds.find((b) => b.id === 'pebble')!;
    const b = createBird(store.state, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Mate', health: 100, ailment: 'none' }, seededRng(3));
    b.isBondedMate = true;
    b.bondTargetId = a.id;
    a.isBondedMate = true;
    a.bondTargetId = b.id;
    store.state.birds.push(b);
    const check = store.checkMoveBird(a.id, 'room_2');
    expect(check.ok).toBe(true);
    expect(check.needsMateConfirm).toBe(true);
    expect(check.mateName).toBe('Mate');
    const moved = store.moveBird(a.id, 'room_2', true);
    expect(moved.ok).toBe(true);
    expect(a.roomId).toBe('room_2');
    expect(b.roomId).toBe('room_2');
  });

  it('locks parents raising a squab in their current room', () => {
    const save = freshSave();
    const bird = addEligible(save);
    addRaisingNest(save, bird.id, 'squab');
    const check = canMoveBirdToRoom(save, bird.id, 'room_2');
    expect(check.ok).toBe(false);
    expect(check.reason).toBe(BALANCE.GENETICS.parentLockMessage);
  });

  it('refuses a move into a full room or a locked Room 2', () => {
    const { store } = makeStore(5);
    const bird = createBird(store.state, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Mover' }, seededRng(3));
    store.state.birds.push(bird);
    expect(store.checkMoveBird(bird.id, 'room_2').ok).toBe(false);
    store.state.room2Unlocked = true;
    // Blank Room 2 with zero bowls blocks bird transfers until starter bowls are placed.
    expect(store.checkMoveBird('pebble', 'room_2').ok).toBe(false);
    store.state.rooms.room_2.bowls.push(
      { id: 'r2_seed', kind: 'seed', x: 2, y: 2, fill: 1, flagged: false, sanitizeStep: 0, isBath: false },
      { id: 'r2_water', kind: 'water', x: 3, y: 2, fill: 1, flagged: false, sanitizeStep: 0, isBath: false },
    );
    expect(store.checkMoveBird('pebble', 'room_2').ok).toBe(true);
    expect(store.checkMoveBird('pebble', 'aviary_1').ok).toBe(false);
  });
});
