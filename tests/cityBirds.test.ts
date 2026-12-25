import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/engine/aiDirector';
import { PIGEON_ANIM_STATES } from '../src/engine/pigeonRig';
import { BENCHES, CITY_BOUNDS, FOUNTAIN } from '../src/data/cityLayout';
import {
  CITY_PERCH_SPOTS,
  MAX_CITY_PERCHED,
  cityBirdCanScatter,
  freePerchSpot,
  nearestPerchSpot,
  perchStepOff,
  startleHopTarget,
} from '../src/systems/cityBirds';
import { CityPile } from '../src/state/types';
import { makeStore, seededRng } from './helpers';

/** Run a block with deterministic Math.random (the AI director rolls Math.random directly). */
function withSeededRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random;
  Math.random = seededRng(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function startTrip(seed = 4, food: 'basic_seed' | 'safflower' = 'basic_seed') {
  const { store } = makeStore(seed);
  store.state.pantry[food] = 20;
  store.state.firstTripDone = true;
  const res = store.startCityTrip(food, 'park_plaza');
  expect(res.ok).toBe(true);
  return store;
}

function cityBirds(store: ReturnType<typeof startTrip>) {
  return store.state.birds.filter((b) => b.roomId === 'city' && !b.inCarrier);
}

describe('v1.24 city birds', () => {
  it('places perch spots on both benches and the fountain rim inside the plaza', () => {
    expect(CITY_PERCH_SPOTS.filter((s) => s.kind === 'bench').length).toBe(BENCHES.length * 2);
    expect(CITY_PERCH_SPOTS.filter((s) => s.kind === 'fountain').length).toBe(4);
    for (const s of CITY_PERCH_SPOTS) {
      expect(s.x).toBeGreaterThanOrEqual(CITY_BOUNDS.minX);
      expect(s.x).toBeLessThanOrEqual(CITY_BOUNDS.maxX);
      expect(s.z).toBeGreaterThanOrEqual(CITY_BOUNDS.minZ);
      expect(s.z).toBeLessThanOrEqual(CITY_BOUNDS.maxZ);
      expect(Number.isFinite(s.yaw)).toBe(true);
      expect(nearestPerchSpot(s.x, s.z, s.y)).toBe(s);
      if (s.kind === 'bench') {
        expect(s.y).toBeCloseTo(0.505, 3);
      } else {
        expect(s.y).toBeCloseTo(0.63, 3);
        expect(Math.hypot(s.x - FOUNTAIN.x, s.z - FOUNTAIN.z)).toBeLessThan(FOUNTAIN.radius);
      }
    }
    // A bird on the ground or on a high ledge is not matched to a bench or rim spot.
    expect(nearestPerchSpot(0, 2, 0)).toBeNull();
    expect(nearestPerchSpot(0, 2, 0.82)).toBeNull();
  });

  it('picks a free perch spot and skips taken ones', () => {
    const rng = seededRng(11);
    const taken = new Set([CITY_PERCH_SPOTS[0].id, CITY_PERCH_SPOTS[1].id]);
    for (let i = 0; i < 20; i++) {
      const idx = freePerchSpot(CITY_PERCH_SPOTS, taken, -4.5, 1.5, i, rng);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(taken.has(CITY_PERCH_SPOTS[idx].id)).toBe(false);
    }
    const all = new Set(CITY_PERCH_SPOTS.map((s) => s.id));
    expect(freePerchSpot(CITY_PERCH_SPOTS, all, 0, 0, 0, rng)).toBe(-1);
  });

  it('hops away from the player, inside the plaza and off the fountain, benches and planters', () => {
    const rng = seededRng(21);
    const px = 0;
    const pz = 3.2;
    for (let slot = 0; slot < 9; slot++) {
      const [x, z] = startleHopTarget(1.2, 2.2, px, pz, slot, rng);
      expect(x).toBeGreaterThanOrEqual(CITY_BOUNDS.minX + 0.29);
      expect(x).toBeLessThanOrEqual(CITY_BOUNDS.maxX - 0.29);
      expect(z).toBeGreaterThanOrEqual(CITY_BOUNDS.minZ + 0.39);
      expect(z).toBeLessThanOrEqual(CITY_BOUNDS.maxZ - 0.29);
      expect(Math.hypot(x - px, z - pz)).toBeGreaterThan(Math.hypot(1.2 - px, 2.2 - pz));
      expect(Math.hypot(x - FOUNTAIN.x, z - FOUNTAIN.z)).toBeGreaterThan(FOUNTAIN.radius + 0.54);
    }
    for (const spot of CITY_PERCH_SPOTS) {
      const [x, z] = perchStepOff(spot, 1);
      expect(Math.hypot(x - FOUNTAIN.x, z - FOUNTAIN.z)).toBeGreaterThan(FOUNTAIN.radius + 0.54);
      for (const b of BENCHES) {
        expect(Math.abs(z - b.z) >= 0.44 || Math.abs(x - b.x) >= 1.04).toBe(true);
      }
    }
  });

  it('knows which city birds can hop away and includes the new rig animations', () => {
    expect(cityBirdCanScatter({ origin: 'wild' })).toBe(true);
    expect(cityBirdCanScatter({ origin: 'wild', noScatter: true })).toBe(false);
    expect(cityBirdCanScatter({ origin: 'event_release' })).toBe(false);
    expect(cityBirdCanScatter({ origin: 'wild', ailment: 'event_release_domestic' })).toBe(false);
    expect(PIGEON_ANIM_STATES).toContain('glance');
    expect(PIGEON_ANIM_STATES).toContain('hop_quick');
  });

  it('city birds come to scattered bait, peck it and glance at the player', () => {
    withSeededRandom(77, () => {
      const store = startTrip(5);
      const director = new AIDirector(store);
      director.setMode('city');
      director.update(0.05); // create agents
      const pileSpot = { x: 2.0, z: 2.6 };
      expect(store.throwFood(pileSpot.x, pileSpot.z, 1.0).ok).toBe(true);
      // Keep this test on the scattered seed pile, not a random bread drop.
      store.state.city!.breadPile = null;
      store.state.city!.breadTipShown = true;
      const birds = cityBirds(store);
      const closest = new Map<string, number>();
      const peckers = new Set<string>();
      const glancers = new Set<string>();
      for (let i = 0; i < 600; i++) {
        director.update(0.05); // 30 s
        for (const b of birds) {
          const d = Math.hypot(b.pos[0] - pileSpot.x, b.pos[2] - pileSpot.z);
          closest.set(b.id, Math.min(closest.get(b.id) ?? Infinity, d));
          const anim = director.getAnim(b.id);
          if (anim === 'peck') peckers.add(b.id);
          if (anim === 'glance') glancers.add(b.id);
        }
      }
      const fed = birds.filter((b) => (closest.get(b.id) ?? Infinity) <= 1.55);
      expect(fed.length).toBeGreaterThanOrEqual(2);
      expect([...peckers].length).toBeGreaterThanOrEqual(2);
      expect(glancers.size).toBeGreaterThanOrEqual(1);
    });
  });

  it('startled birds hop away and glance back, while event-release birds stay put', () => {
    withSeededRandom(303, () => {
      const store = startTrip(9);
      const wild = cityBirds(store).find((b) => b.origin !== 'event_release' && !b.isAlumni)!;
      wild.pos = [2.3, 0, 1.5];
      const tame = store.qaAddBird({
        roomId: 'city',
        origin: 'event_release',
        ailment: 'event_release_domestic',
        noScatter: true,
        name: 'Tame',
        pos: [2.7, 0, 1.25],
      });
      const director = new AIDirector(store);
      director.setMode('city');
      director.update(0.05); // create agents from the placed positions
      const px = 2.9;
      const pz = 2.2;
      const startDist = Math.hypot(wild.pos[0] - px, wild.pos[2] - pz);
      const wildStart: [number, number] = [wild.pos[0], wild.pos[2]];
      const tameStart: [number, number] = [tame.pos[0], tame.pos[2]];
      const scared = director.startleCityBirds(px, pz, 1.6);
      expect(scared).toBeGreaterThanOrEqual(1);
      let sawHop = false;
      let sawGlance = false;
      let tameHopped = false;
      for (let i = 0; i < 12; i++) {
        director.update(0.05);
        if (director.getAnim(wild.id) === 'hop_quick') sawHop = true;
        if (director.getAnim(wild.id) === 'glance') sawGlance = true;
        if (director.getAnim(tame.id) === 'hop_quick') tameHopped = true;
      }
      expect(sawHop).toBe(true);
      expect(sawGlance).toBe(true);
      expect(tameHopped).toBe(false);
      // The wild bird moved farther from the player point, away from where it stood.
      expect(Math.hypot(wild.pos[0] - px, wild.pos[2] - pz)).toBeGreaterThan(startDist + 0.3);
      expect(Math.hypot(wild.pos[0] - wildStart[0], wild.pos[2] - wildStart[1])).toBeGreaterThan(0.45);
      // The tame bird did not scatter; it only took a slow step toward the player spot.
      expect(Math.hypot(tame.pos[0] - tameStart[0], tame.pos[2] - tameStart[1])).toBeLessThan(0.4);
    });
  });

  it('birds hop up to sit on bench seats and the fountain edge, up to the cap', () => {
    withSeededRandom(404, () => {
      const store = startTrip(6);
      const director = new AIDirector(store);
      director.setMode('city');
      const birds = cityBirds(store).filter((b) => b.origin !== 'event_release');
      const sat = new Map<string, Set<string>>();
      let maxAtOnce = 0;
      for (let i = 0; i < 3000; i++) {
        director.update(0.05); // 150 s
        let atOnce = 0;
        for (const b of birds) {
          if (b.pos[1] < 0.3) continue;
          const spot = nearestPerchSpot(b.pos[0], b.pos[2], b.pos[1]);
          if (!spot) continue;
          atOnce++;
          const kinds = sat.get(b.id) ?? new Set<string>();
          kinds.add(spot.kind);
          sat.set(b.id, kinds);
        }
        maxAtOnce = Math.max(maxAtOnce, atOnce);
      }
      const kinds = new Set<string>();
      for (const set of sat.values()) for (const k of set) kinds.add(k);
      expect(kinds.has('bench')).toBe(true);
      expect(kinds.has('fountain')).toBe(true);
      expect(sat.size).toBeGreaterThanOrEqual(2);
      expect(maxAtOnce).toBeGreaterThanOrEqual(1);
      expect(maxAtOnce).toBeLessThanOrEqual(MAX_CITY_PERCHED);
    });
  });
});

// Keep the type import used for readers who copy pile shapes in future tests.
export type _PileShape = CityPile;
