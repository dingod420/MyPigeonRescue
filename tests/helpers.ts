import { createInitialState, createPebble } from '../src/state/factories';
import type { SaveStorage } from '../src/state/save';
import { Store } from '../src/state/store';
import type { SaveState } from '../src/state/types';

export class MemoryStorage implements SaveStorage {
  map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/** Deterministic PRNG (mulberry32). */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sequenceRng(values: number[], fallback = 0.5): () => number {
  let i = 0;
  return () => (i < values.length ? values[i++] : fallback);
}

export interface TestClock {
  nowMs: number;
  now: () => number;
  advance: (ms: number) => void;
}

export function makeClock(nowMs = 1_700_000_000_000): TestClock {
  const clock: TestClock = {
    nowMs,
    now: () => clock.nowMs,
    advance: (ms: number) => {
      clock.nowMs += ms;
    },
  };
  return clock;
}

export function makeStore(seed = 12345, nowMs = 1_700_000_000_000): { store: Store; clock: TestClock; storage: MemoryStorage } {
  const clock = makeClock(nowMs);
  const storage = new MemoryStorage();
  const state = freshSave(nowMs);
  const store = new Store({ state, storage, rng: seededRng(seed), now: clock.now });
  return { store, clock, storage };
}

/**
 * Legacy test fixture: the empty-start initial save plus a pre-placed Pebble and a
 * furnished Room 1 (cubby, seed bowl, bath bowl, one window). New empty-start tests
 * must use `emptySave()` or `createInitialState()` directly.
 */
export function freshSave(nowMs = 1_700_000_000_000): SaveState {
  const s = createInitialState(nowMs);
  s.birds = [createPebble()];
  const room = s.rooms.room_1;
  room.furniture = [{ uid: 'cubby_1', itemId: 'cardboard_cubby', x: 4, y: 1, rotation: 0, trustedBirdIds: ['pebble'], noveltySec: 0 }];
  room.bowls = [
    { id: 'bowl_seed_1', kind: 'seed', x: 3, y: 5, fill: 0.86, flagged: false, sanitizeStep: 0, isBath: false },
    { id: 'bowl_bath_1', kind: 'water', x: 7, y: 4, fill: 0.95, flagged: false, sanitizeStep: 0, isBath: true },
  ];
  room.windows = [{ wall: 'back', col: 4, row: 1 }];
  s.freeWindowCutVouchers = 0;
  s.onboardingStep = 10;
  return s;
}

/** True empty-start save (directive snapshot): birds: [], empty Room 1, Starter Kit in Toy Bin. */
export function emptySave(nowMs = 1_700_000_000_000): SaveState {
  return createInitialState(nowMs);
}
