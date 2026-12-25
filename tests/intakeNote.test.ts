import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { normalizeState } from '../src/state/save';
import type { Pigeon } from '../src/state/types';
import { freshSave, makeStore, MemoryStorage } from './helpers';
import { Store } from '../src/state/store';

describe('v1.34 bird card intake condition', () => {
  it('records the intake ailment of a new city bird and keeps it through capture, intake and recovery', () => {
    const { store } = makeStore(21);
    store.state.firstTripDone = true;
    store.state.pantry.basic_seed = 10;
    expect(store.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
    const sick = store.state.birds.find((b) => b.roomId === 'city' && b.origin === 'wild' && b.ailment !== 'none');
    expect(sick).toBeTruthy();
    expect(sick!.intakeAilment).toBe(sick!.ailment);

    const cap = store.finishCityCapture(sick!.id, true);
    expect(cap.ok).toBe(true);
    expect(cap.result).toBe('captured');
    expect(sick!.intakeAilment).toBe(sick!.ailment);

    const back = store.returnToRoomFromCity();
    expect(back.ok).toBe(true);
    expect(sick!.pendingTriage).toBe(true);
    expect(sick!.intakeAilment).toBe(sick!.ailment);
  });

  it('keeps the original painted-event intake note after the bird is fully healed', () => {
    const { store, clock } = makeStore(31);
    const bird = store.qaAddBird({
      ailment: 'event_painted',
      origin: 'event_release',
      name: 'Rosie',
      paintColor: 'pink',
      health: 76,
      isBandPresent: false,
      hasRescueLegBand: false,
      noScatter: true,
    });
    expect(bird.intakeAilment).toBe('event_painted');
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    clock.advance(BALANCE.HEAL.paintWashMs + 1000);
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(true);
    expect(bird.ailment).toBe('none');
    expect(bird.intakeAilment).toBe('event_painted');
  });

  it('marks healthy arrivals as null: crate birds, eggs and healthy rescues have no intake condition', () => {
    const { store } = makeStore(9);
    const crate = store.qaAddBird({ ailment: 'none', origin: 'mystery_crate', name: 'Crate' });
    expect(crate.intakeAilment).toBeNull();
    const egg = store.qaAddBird({ ailment: 'none', origin: 'hatched_domestic', name: 'Egg', lifeStage: 'egg' });
    expect(egg.intakeAilment).toBeNull();
    const sick = store.qaAddBird({ ailment: 'stringfoot', origin: 'wild', name: 'String' });
    expect(sick.intakeAilment).toBe('stringfoot');
    // An explicit intake note can be set by hand and is kept.
    const noted = store.qaAddBird({ ailment: 'none', origin: 'wild', name: 'Noted', intakeAilment: 'coccidiosis' });
    expect(noted.intakeAilment).toBe('coccidiosis');
  });

  it('normalizes intakeAilment: keeps recorded values and recovers what older saves still hold', () => {
    const { store } = makeStore(8);
    const base = store.qaAddBird({ ailment: 'none', origin: 'wild', name: 'Base' });
    const raw = JSON.parse(JSON.stringify(store.state));
    const mk = (id: string, patch: Record<string, unknown>, strip = false): Record<string, unknown> => {
      const b: Record<string, unknown> = { ...JSON.parse(JSON.stringify(base)), id, name: id, ...patch };
      if (strip) delete b.intakeAilment;
      return b;
    };
    raw.birds = [
      mk('b_sick', { ailment: 'stringfoot', treatmentStage: 1 }, true),
      mk('b_healed_wild', { ailment: 'none' }, true),
      mk('b_alias', { ailment: 'respiratory_fluffed' }, true),
      mk('b_outbreak', { ailment: 'canker', fromOutbreak: true }, true),
      mk('b_event_paint', { origin: 'event_release', ailment: 'none', paintColor: 'blue' }, true),
      mk('b_event_classic', { origin: 'event_release', ailment: 'none', paintColor: null }, true),
      mk('b_banded', { origin: 'banded_domestic', ailment: 'none' }, true),
      mk('b_crate', { origin: 'mystery_crate', ailment: 'none', intakeAilment: null }),
      mk('b_crate_sick', { origin: 'mystery_crate', ailment: 'canker', treatmentStage: 1, intakeAilment: null }),
      mk('b_hatched', { origin: 'hatched_domestic', ailment: 'none', intakeAilment: null }),
      mk('b_bad_raw', { ailment: 'none', intakeAilment: 'banana' }),
      mk('b_keep', { ailment: 'none', intakeAilment: 'stringfoot' }),
      mk('b_keep_alias', { ailment: 'none', intakeAilment: 'respiratory_fluffed' }),
    ];
    const out = normalizeState(raw);
    const get = (id: string): Pigeon['intakeAilment'] => out.birds.find((b) => b.id === id)?.intakeAilment;
    expect(get('b_sick')).toBe('stringfoot');
    expect(get('b_healed_wild')).toBeNull();
    expect(get('b_alias')).toBe('respiratory_infection');
    expect(get('b_outbreak')).toBeNull();
    expect(get('b_event_paint')).toBe('event_painted');
    expect(get('b_event_classic')).toBe('event_release_domestic');
    expect(get('b_banded')).toBe('banded_lost');
    expect(get('b_crate')).toBeNull();
    expect(get('b_crate_sick')).toBeNull();
    expect(get('b_hatched')).toBeNull();
    expect(get('b_bad_raw')).toBeNull();
    expect(get('b_keep')).toBe('stringfoot');
    expect(get('b_keep_alias')).toBe('respiratory_infection');
  });

  it('infers an intake note from the current case when a legacy bird enters care again from a fresh save', () => {
    const T = 1_700_000_000_000;
    const save = freshSave(T);
    const raw: any = JSON.parse(JSON.stringify(save));
    const pebble = raw.birds[0];
    expect(pebble.intakeAilment).toBeUndefined();
    const store = new Store({ state: normalizeState(raw, T), storage: new MemoryStorage(), rng: () => 0.5, now: () => T });
    expect(store.state.birds[0].intakeAilment).toBeNull();
  });
});
