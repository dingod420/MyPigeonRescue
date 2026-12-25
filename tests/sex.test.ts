import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { createBird } from '../src/state/factories';
import { normalizeState } from '../src/state/save';
import { deterministicSex, isOppositeSex, sexLabel } from '../src/systems/sex';
import { tickNests } from '../src/systems/genetics';
import type { Nest, Pigeon } from '../src/state/types';
import { freshSave, makeStore } from './helpers';

const T = 1_700_000_000_000;

function nestFor(a: Pigeon, b: Pigeon): Nest {
  return {
    id: 'nest_qa', roomId: 'room_1', x: 4, y: 3, parentAId: a.id, parentBId: b.id, twigs: 2,
    eggState: 'building', eggTimerSec: 0, feggCooldownSec: 0, feggShortcutAtMs: null, youngBirdId: null,
    fEggSessionId: 0, lastProgressSec: 0, activeSessionDone: true,
  };
}

describe('v1.16 hidden sex & DNA tests', () => {
  it('gives a stable hidden sex from an id and labels known sexes', () => {
    for (const id of ['pebble', 'bird_12', 'bird_99']) expect(['male', 'female']).toContain(deterministicSex(id));
    expect(deterministicSex('bird_12')).toBe(deterministicSex('bird_12'));
    // Both sexes occur across a flock.
    const seen = new Set(Array.from({ length: 24 }, (_, i) => deterministicSex(`bird_${i}`)));
    expect(seen.size).toBe(2);
    expect(sexLabel('male')).toContain('Male');
    expect(sexLabel('female')).toContain('Female');
    expect(sexLabel(undefined)).toBe('Sex unknown');
    expect(isOppositeSex({ sex: 'male' }, { sex: 'female' })).toBe(true);
    expect(isOppositeSex({ sex: 'female' }, { sex: 'male' })).toBe(true);
    expect(isOppositeSex({ sex: 'male' }, { sex: 'male' })).toBe(false);
    expect(isOppositeSex({ sex: 'female' }, { sex: 'female' })).toBe(false);
  });

  it('fills hidden sex on old saves and keeps existing nest parents one male and one female', () => {
    const raw: any = freshSave(T);
    const a = raw.birds[0];
    delete a.sex;
    delete a.sexKnown;
    delete a.dnaTestAtMs;
    a.sex = 'male';
    const b = { ...a, id: 'bird_sky', name: 'Sky', sex: 'male' };
    raw.birds.push(b);
    raw.rooms.room_1.nests.push(nestFor(a, b));
    const out = normalizeState(raw, T);
    const oa = out.birds.find((x) => x.id === a.id)!;
    const ob = out.birds.find((x) => x.id === 'bird_sky')!;
    expect(oa.sex).toBe('male');
    // Both were male, so parent B becomes female to keep the existing nest working.
    expect(ob.sex).toBe('female');
    expect(oa.sexKnown).toBe(false);
    expect(oa.dnaTestAtMs).toBeNull();

    // A bird with no saved sex gets a stable pick from its id, unknown to the player.
    const raw2: any = freshSave(T);
    delete raw2.birds[0].sex;
    const out2 = normalizeState(raw2, T);
    expect(out2.birds[0].sex).toBe(deterministicSex(out2.birds[0].id));
    expect(out2.birds[0].sexKnown).toBe(false);
    expect(out2.birds[0].dnaTestAtMs).toBeNull();
  });

  it('runs a DNA test for RP and reveals the hidden sex after the wait', () => {
    const { store, clock } = makeStore(3, T);
    const pebble = store.state.birds[0];
    pebble.sex = 'female';
    pebble.sexKnown = false;
    pebble.dnaTestAtMs = null;
    const rp0 = store.state.rescuePoints;
    const res = store.dnaTestBird(pebble.id);
    expect(res.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(rp0 - BALANCE.SEX.dnaCostRp);
    expect(pebble.dnaTestAtMs).toBe(T + BALANCE.SEX.dnaWaitSec * 1000);
    // Still unknown until the wait is over; a second test cannot start.
    expect(pebble.sexKnown).toBe(false);
    expect(store.dnaTestBird(pebble.id).ok).toBe(false);
    clock.advance(BALANCE.SEX.dnaWaitSec * 1000 + 1000);
    store.tick(1);
    expect(pebble.sexKnown).toBe(true);
    expect(pebble.dnaTestAtMs).toBeNull();
    expect(pebble.sex).toBe('female');
    // A known bird needs no test, and a test needs enough RP.
    expect(store.dnaTestBird(pebble.id).ok).toBe(false);
    pebble.sexKnown = false;
    pebble.dnaTestAtMs = null;
    store.state.rescuePoints = BALANCE.SEX.dnaCostRp - 1;
    expect(store.dnaTestBird(pebble.id).ok).toBe(false);
  });

  it('lets only a male + female pair lay an egg, and the egg reveals the mother as female', () => {
    const run = (sexA: 'male' | 'female', sexB: 'male' | 'female') => {
      const s = freshSave(T);
      const a = s.birds[0];
      const b = createBird(s, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Sky', lifeStage: 'adult', health: 100, trust: 40, pos: [-0.5, 0, -1.5] }, () => 0.42);
      s.birds.push(b);
      for (const x of [a, b]) {
        x.roomId = 'room_1';
        x.homeRoomId = 'room_1';
        x.ailment = 'none';
        x.treatmentStage = 0;
        x.wrapStyleId = null;
        x.isContagious = false;
        x.pendingTriage = false;
        x.lifeStage = 'adult';
        x.health = 100;
        x.pos = [-0.5, 0, -1.5]; // right at the nest tile (4,3)
        x.isBondedMate = true;
        x.sexKnown = false;
        x.dnaTestAtMs = null;
      }
      a.bondTargetId = b.id;
      b.bondTargetId = a.id;
      a.sex = sexA;
      b.sex = sexB;
      const nest = nestFor(a, b);
      s.rooms.room_1.nests.push(nest);
      const events = tickNests(s, 'room_1', 25, true, () => 0, T);
      return { a, b, nest, events };
    };

    for (const pair of [['male', 'male'], ['female', 'female']] as const) {
      const same = run(pair[0], pair[1]);
      expect(same.events.some((e) => e.type === 'eggLaid')).toBe(false);
      expect(same.nest.eggState).toBe('building');
      expect(same.a.sexKnown).toBe(false);
      expect(same.b.sexKnown).toBe(false);
    }

    const pairA = run('female', 'male');
    const eggA = pairA.events.find((e) => e.type === 'eggLaid');
    expect(eggA).toBeTruthy();
    if (eggA && eggA.type === 'eggLaid') {
      expect(eggA.motherId).toBe(pairA.a.id);
      expect(eggA.motherName).toBe(pairA.a.name);
    }
    expect(pairA.a.sexKnown).toBe(true);
    expect(pairA.b.sexKnown).toBe(false);
    expect(pairA.nest.eggState).toBe('incubating');

    const pairB = run('male', 'female');
    const eggB = pairB.events.find((e) => e.type === 'eggLaid');
    expect(eggB).toBeTruthy();
    if (eggB && eggB.type === 'eggLaid') expect(eggB.motherId).toBe(pairB.b.id);
    expect(pairB.b.sexKnown).toBe(true);
    expect(pairB.a.sexKnown).toBe(false);
  });

  it('gives every newly created bird a hidden sex that starts unknown', () => {
    const s = freshSave(T);
    const b = createBird(s, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Sky' }, () => 0.42);
    expect(['male', 'female']).toContain(b.sex);
    expect(b.sex).toBe(deterministicSex(b.id));
    expect(b.sexKnown).toBe(false);
    expect(b.dnaTestAtMs).toBeNull();
    // An explicit sex is kept (used by tests and special birds).
    const c = createBird(s, { roomId: 'room_1', origin: 'wild', morph: 'checker', name: 'Ash', sex: 'female', sexKnown: true }, () => 0.42);
    expect(c.sex).toBe('female');
    expect(c.sexKnown).toBe(true);
  });
});
