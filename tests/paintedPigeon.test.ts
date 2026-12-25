import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import {
  AILMENTS,
  DIAGNOSIS_CARDS,
  HUMAN_HARM_AILMENT_IDS,
  initialHealthFor,
  rollOutcome,
} from '../src/data/ailments';
import { adopterMeetsNeeds, adoptionApplicantsFor, adoptionNeeds } from '../src/data/adoption';
import { droppingTypeForBird, suspectedAilmentsForDropping } from '../src/data/droppings';
import { FIELD_GUIDE, fieldGuideById } from '../src/data/fieldGuide';
import { dayKey, isHealingReadyAt } from '../src/state/clock';
import { normalizeState } from '../src/state/save';
import type { EventPaintColor, Pigeon } from '../src/state/types';
import { cityBirdCanScatter } from '../src/systems/cityBirds';
import {
  adoptionEligibility,
  birdCardExitChoice,
  needsFinalCheck,
  releaseEligibility,
} from '../src/systems/genetics';
import { freshSave, makeStore, MemoryStorage } from './helpers';
import { Store } from '../src/state/store';

describe('v1.30 Painted Event-Release Pigeon (human harm)', () => {
  it('is a non-contagious, permanent Sanctuary Resident case with a gentle 15 min wash path', () => {
    const a = AILMENTS.event_painted;
    expect(a.id).toBe('event_painted');
    expect(a.contagious).toBe(false);
    expect(a.outcome).toBe('permanent');
    expect(a.rp).toBe(75);
    expect(a.template).toBe('paintWash');
    expect(a.benchSteps.length).toBe(3);
    const steps = a.benchSteps.join(' ').toLowerCase();
    expect(steps).toContain('warm water');
    expect(steps).toContain('soft circles');
    expect(steps).toContain('pat dry');
    expect(a.roomCare).toContain('Not contagious');
    expect(a.roomCare.toLowerCase()).toContain('no quarantine');
    expect(a.roomCare.toLowerCase()).toContain('permanent sanctuary resident');
    const tells = a.tells.join(' ').toLowerCase();
    expect(tells).toContain('pink or blue');
    expect(tells).toContain('tame');
    expect(tells).toContain('scuffed');
    expect(a.cityTell.toLowerCase()).toContain('paint');
    expect(a.cityTell.toLowerCase()).toContain('gentle wash');
    expect(a.benchIntro.toLowerCase()).toContain('soft circles');
    expect(a.benchIntro.toLowerCase()).toContain('never scrub hard');
    expect(a.benchIntro.toLowerCase()).toContain('no quarantine');
    expect(a.fieldGuide.toLowerCase()).toContain('avian vet or wildlife rehabilitator');
    expect(a.fieldGuide.toLowerCase()).toContain('never scrub paint off');
    expect(a.droppingCue).toBe('bright_emerald_starved');
    expect(a.painHint).toBe(false);
    expect(healDurationMs('event_painted')).toBe(15 * 60 * 1000);
    expect(healDurationMs('event_painted')).toBe(BALANCE.HEAL.paintWashMs);
    expect(initialHealthFor('event_painted')).toBe(76);
    expect(HUMAN_HARM_AILMENT_IDS).toContain('blow_dart');
    expect(HUMAN_HARM_AILMENT_IDS).toContain('event_painted');
    expect(DIAGNOSIS_CARDS).toContain('event_painted');
    expect(BALANCE.MINIGAME_PENALTIES.paintScrub.happiness).toBeLessThan(0);
  });

  it('always ends as a permanent Sanctuary Resident with no disability quirk', () => {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const o = rollOutcome('event_painted', () => r);
      expect(o.permanent).toBe(true);
      expect(o.disabilityType).toBeUndefined();
      expect(o.label).toBe('Permanent Sanctuary Resident');
    }
  });

  it('unlocks its Field Guide card on first treatment; real-life note says a vet handles paint and never scrub', () => {
    const card = fieldGuideById('event_painted');
    expect(card).toBeDefined();
    expect(FIELD_GUIDE.some((c) => c.id === 'event_painted')).toBe(true);
    expect(card!.requiresUnlock).toBe(true);
    expect(card!.unlockHint).toBe('Wash paint off an event-release bird');
    const text = card!.paragraphs.join(' ').toLowerCase();
    expect(text).toContain('human harm');
    expect(text).toContain('never supports event releases');
    expect(text).toContain('never scrub paint off');
    expect(text).toContain('avian vet or wildlife rehabilitator');
    expect(text).toContain('not contagious');
    expect(text).toContain('permanent sanctuary residents');
    expect(card!.safetyNote).toBeTruthy();
    // The existing event-release card mentions painted event birds too.
    expect(fieldGuideById('event_release')!.paragraphs.join(' ').toLowerCase()).toContain('pink or blue');
  });

  it('uses the hungry/tame dropping cue and links the paint clue to the diagnosis hint', () => {
    expect(droppingTypeForBird({ ailment: 'event_painted', origin: 'wild' }, { seedEmpty: false, waterEmpty: false })).toBe('bright_emerald_starved');
    expect(droppingTypeForBird({ ailment: 'none', origin: 'event_release' }, { seedEmpty: false, waterEmpty: false })).toBe('bright_emerald_starved');
    const hinted = suspectedAilmentsForDropping('bright_emerald_starved');
    expect(hinted[0]).toBe('event_release_domestic');
    expect(hinted).toContain('event_painted');
  });

  it('spawns painted pink or blue event-release birds that never scatter, and normalizes paintColor in saves', () => {
    type Spawner = { addEventReleaseCityBird: (pos: [number, number, number]) => Pigeon };

    // A high roll makes a painted blue bird. Constant 0 still makes the classic event-release domestic.
    const { store } = makeStore(5);
    store.rng = () => 0.9;
    const blue = (store as unknown as Spawner).addEventReleaseCityBird([1.5, 0, 1.5]);
    expect(blue.ailment).toBe('event_painted');
    expect(blue.paintColor).toBe('blue');
    expect(blue.origin).toBe('event_release');
    expect(blue.noScatter).toBe(true);
    expect(blue.isContagious).toBe(false);
    expect(blue.needsMiteTreatment).toBeFalsy();
    expect(blue.health).toBeGreaterThanOrEqual(74);
    expect(blue.health).toBeLessThanOrEqual(79);
    expect(cityBirdCanScatter(blue)).toBe(false);

    store.rng = () => 0.2;
    const classic = (store as unknown as Spawner).addEventReleaseCityBird([1, 0, 1]);
    expect(classic.ailment).toBe('event_release_domestic');
    expect(classic.paintColor).toBeNull();

    // First roll 0.7 (painted), second roll 0.2 (pink).
    let call = 0;
    store.rng = () => {
      call += 1;
      if (call === 1) return 0.7;
      if (call === 2) return 0.2;
      return 0.6;
    };
    const pink = (store as unknown as Spawner).addEventReleaseCityBird([0.5, 0, 1]);
    expect(pink.ailment).toBe('event_painted');
    expect(pink.paintColor).toBe('pink');

    // Real Park Plaza trips after Trip 1 bring painted event birds into the city flock.
    let found: Pigeon | null = null;
    for (let seed = 1; seed <= 150 && !found; seed++) {
      const m = makeStore(seed);
      m.store.state.firstTripDone = true;
      m.store.state.pantry.basic_seed = 10;
      expect(m.store.startCityTrip('basic_seed', 'park_plaza').ok).toBe(true);
      found = m.store.state.birds.find((b) => b.roomId === 'city' && b.ailment === 'event_painted') ?? null;
    }
    expect(found).not.toBeNull();
    expect(found!.origin).toBe('event_release');
    expect(found!.noScatter).toBe(true);
    expect(['pink', 'blue']).toContain(found!.paintColor as EventPaintColor);

    // Save normalization keeps a valid paint colour and clears anything else.
    const saved = normalizeState(JSON.parse(JSON.stringify(store.state)));
    const keptBlue = saved.birds.find((b) => b.id === blue.id);
    expect(keptBlue?.paintColor).toBe('blue');
    const raw = JSON.parse(JSON.stringify(store.state));
    raw.birds.find((b: Pigeon) => b.id === pink.id).paintColor = 'purple';
    delete raw.birds.find((b: Pigeon) => b.id === classic.id).paintColor;
    const cleaned = normalizeState(raw);
    expect(cleaned.birds.find((b) => b.id === pink.id)?.paintColor).toBeNull();
    expect(cleaned.birds.find((b) => b.id === classic.id)?.paintColor).toBeNull();
  });

  it('brings a painted event bird on the first eligible Park Plaza trip until one is rescued', () => {
    // rng 0.99 misses the normal 8–12% event-release roll, so only the painted introduction can spawn one.
    const tripEventBirds = (
      zone: 'park_plaza' | 'rooftop_terrace' = 'park_plaza',
      setUp?: (store: Store) => void,
    ): Pigeon[] => {
      const T = 1_700_000_000_000;
      const store = new Store({ state: freshSave(T), storage: new MemoryStorage(), rng: () => 0.99, now: () => T });
      store.state.firstTripDone = true;
      store.state.pantry.basic_seed = 10;
      if (zone !== 'park_plaza') {
        store.state.rescuePoints = 1000;
        expect(store.unlockCityZone(zone).ok).toBe(true);
      }
      setUp?.(store);
      expect(store.startCityTrip('basic_seed', zone).ok).toBe(true);
      return store.state.birds.filter((b) => b.roomId === 'city' && b.origin === 'event_release');
    };

    // Fresh save: the first Park Plaza trip after Trip 1 brings one painted event bird.
    const first = tripEventBirds();
    expect(first).toHaveLength(1);
    expect(first[0].ailment).toBe('event_painted');
    expect(first[0].paintColor).toBe('blue');
    expect(first[0].noScatter).toBe(true);

    // Only Park Plaza introduces one.
    expect(tripEventBirds('rooftop_terrace')).toHaveLength(0);

    // After the first painted rescue starts (Field Guide card unlocked), the normal roll applies again.
    expect(tripEventBirds('park_plaza', (s) => { s.state.unlockedFieldGuideIds.push('event_painted'); })).toHaveLength(0);

    // A painted bird already waiting in the sanctuary also ends the introduction.
    expect(tripEventBirds('park_plaza', (s) => {
      s.qaAddBird({ ailment: 'event_painted', origin: 'event_release', name: 'Pixel', paintColor: 'pink', isBandPresent: false, hasRescueLegBand: false, noScatter: true });
    })).toHaveLength(0);
  });

  it('enters the floor-only event-release flow, unlocks both cards, and stays a locked resident after the final check', () => {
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
    expect(bird.needsMiteTreatment).toBeFalsy();
    expect(bird.isContagious).toBe(false);
    expect(store.state.unlockedFieldGuideIds).not.toContain('event_painted');
    expect(releaseEligibility(store.state, bird.id).wildLineage).toBe(false);

    const res = store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: false });
    expect(res.ok).toBe(true);
    expect(res.quarantineSlot).toBeUndefined();
    expect(bird.roomId).toBe(store.state.activeRoomId);
    expect(bird.qRoomId).toBeUndefined();
    expect(bird.pos).toEqual([-3.4, 0, -3.0]);
    expect(bird.treatmentStage).toBe(1);
    expect(bird.wrapStyleId).toBeNull();
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + BALANCE.HEAL.paintWashMs);
    expect(bird.settlingUntilActiveSec).toBe(store.state.activeSessionSec + BALANCE.EVENT_RELEASE.settleActiveSec);
    expect(store.state.unlockedFieldGuideIds).toContain('event_release');
    expect(store.state.unlockedFieldGuideIds).toContain('event_painted');

    clock.advance(BALANCE.HEAL.paintWashMs - 1000);
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(false); // timer still running
    clock.advance(2000);
    expect(isHealingReadyAt(bird, clock.nowMs)).toBe(true);
    expect(needsFinalCheck(bird, clock.nowMs)).toBe(true);
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(true);
    expect(fin.outcome?.disabilityType).toBeUndefined();
    expect(bird.ailment).toBe('none');
    expect(bird.health).toBe(100);
    expect(bird.hasPermanentDisability).toBe(false);
    expect(bird.origin).toBe('event_release');

    const elig = releaseEligibility(store.state, bird.id);
    expect(elig.eligible).toBe(false);
    expect(elig.wildLineage).toBe(false);
    // v1.38: Release stays locked for life, but a healthy painted resident can be adopted by a matched family.
    expect(adoptionEligibility(store.state, bird.id).eligible).toBe(true);
    expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
    // God mode never offers Release for a painted event bird: the card still shows Find an adopter only.
    store.state.settings.godMode = true;
    expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
  });

  it('accepts the optional hydration sip on the quiet-corner recovery and shaves 15% off the timer', () => {
    const { store, clock } = makeStore(44);
    store.state.medCharges.glucose_vitamins = 1;
    const bird = store.qaAddBird({
      ailment: 'event_painted',
      origin: 'event_release',
      name: 'Bubbles',
      paintColor: 'blue',
      health: 76,
      hasRescueLegBand: false,
      isBandPresent: false,
      noScatter: true,
    });
    const res = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: true });
    expect(res.ok).toBe(true);
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + Math.round(BALANCE.HEAL.paintWashMs * 0.85));
    expect(store.medCharges('glucose_vitamins')).toBe(0);
  });
});

describe('v1.30 God mode release card fix', () => {
  it('keeps Release for a healthy wild feral when God mode is ON, so the guide release step works', () => {
    const { store } = makeStore(3);
    const bird = store.qaAddBird({ ailment: 'none', name: 'Crumb', origin: 'wild' });
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
    expect(birdCardExitChoice(store.state, bird)).toBe('release');

    store.state.settings.godMode = true;
    // God mode still marks every bird releasable and adoptable...
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
    expect(adoptionEligibility(store.state, bird.id).eligible).toBe(true);
    // ...but the wild feral card offers Release instead of only Find an adopter.
    expect(birdCardExitChoice(store.state, bird)).toBe('release');

    // The release action itself still works while God mode is ON.
    const rel = store.releaseWildBird(bird.id);
    expect(rel.ok).toBe(true);
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
  });

  it('keeps Find an adopter for residents, event-release and painted birds in God mode (never Release)', () => {
    const { store } = makeStore(4);
    store.state.settings.godMode = true;
    const domestic = store.qaAddBird({ ailment: 'none', name: 'Bandit', origin: 'banded_domestic' });
    expect(birdCardExitChoice(store.state, domestic)).toBe('adopt');
    const eventBird = store.qaAddBird({ ailment: 'none', name: 'Dove', origin: 'event_release' });
    expect(birdCardExitChoice(store.state, eventBird)).toBe('adopt');
    const painted = store.qaAddBird({ ailment: 'event_painted', name: 'Paint', origin: 'event_release', paintColor: 'pink', isBandPresent: false, hasRescueLegBand: false });
    // God mode removes adoption requirements, so even a still-painted bird shows adoption (never Release).
    expect(birdCardExitChoice(store.state, painted)).toBe('adopt');
    // A wild feral with a permanent disability is a Sanctuary Resident, so adoption stays on its card.
    const disabled = store.qaAddBird({ ailment: 'none', name: 'Wobbles', origin: 'wild', hasPermanentDisability: true, disabilityType: 'wing_droop' });
    expect(birdCardExitChoice(store.state, disabled)).toBe('adopt');
    // A bonded wild feral whose mate is a Sanctuary Resident stays with its mate (adoption, not release).
    const resident = store.qaAddBird({ ailment: 'none', name: 'Anchor', origin: 'banded_domestic' });
    const bonded = store.qaAddBird({ ailment: 'none', name: 'Buddy', origin: 'wild' });
    resident.isBondedMate = true;
    resident.bondTargetId = bonded.id;
    bonded.isBondedMate = true;
    bonded.bondTargetId = resident.id;
    expect(birdCardExitChoice(store.state, bonded)).toBe('adopt');
  });

  it('without God mode, a healthy wild feral shows Release and a resident shows Find an adopter', () => {
    const { store } = makeStore(9);
    const wild = store.qaAddBird({ ailment: 'none', name: 'Sky', origin: 'wild' });
    expect(birdCardExitChoice(store.state, wild)).toBe('release');
    const domestic = store.qaAddBird({ ailment: 'none', name: 'Home', origin: 'banded_domestic' });
    expect(birdCardExitChoice(store.state, domestic)).toBe('adopt');
  });
});

describe('v1.38 adoption for painted and event-release residents', () => {
  it('locks a painted bird while in care, then adopts it to a matched family once healthy', () => {
    const { store, clock } = makeStore(61);
    const bird = store.qaAddBird({ ailment: 'event_painted', origin: 'event_release', name: 'Rosie', paintColor: 'pink', health: 76, isBandPresent: false, hasRescueLegBand: false, noScatter: true, attitude: 'bold' });
    bird.needsMiteTreatment = false;
    // In care: Release is locked and adoption is not open yet.
    expect(birdCardExitChoice(store.state, bird)).toBe('release_locked');
    expect(adoptionEligibility(store.state, bird.id).eligible).toBe(false);
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(birdCardExitChoice(store.state, bird)).toBe('release_locked');
    clock.advance(BALANCE.HEAL.paintWashMs + 1000);
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(bird.ailment).toBe('none');
    expect(bird.hasPermanentDisability).toBe(false);
    // Healthy: Release stays locked, and the card offers Find an adopter.
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(false);
    expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
    const today = dayKey(store.now());
    const apps = adoptionApplicantsFor(bird, null, today);
    const needs = adoptionNeeds(bird, null);
    const wrong = apps.find((a) => !adopterMeetsNeeds(a, needs).ok)!;
    const right = apps.find((a) => adopterMeetsNeeds(a, needs).ok)!;
    expect(wrong).toBeTruthy();
    expect(right).toBeTruthy();
    const bad = store.adoptSanctuaryBird(bird.id, wrong.id);
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain('not the right match');
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(true);
    const good = store.adoptSanctuaryBird(bird.id, right.id);
    expect(good.ok).toBe(true);
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
    expect(store.state.adoptedAlumni[store.state.adoptedAlumni.length - 1]).toMatchObject({ name: 'Rosie', adopterName: right.name });
    expect(store.state.adoptedCount).toBe(1);
  });

  it('a healthy event-release bird shows Find an adopter and keeps Release locked', () => {
    const { store } = makeStore(62);
    const dove = store.qaAddBird({ ailment: 'none', name: 'Dove', origin: 'event_release', attitude: 'chill' });
    expect(releaseEligibility(store.state, dove.id).eligible).toBe(false);
    expect(birdCardExitChoice(store.state, dove)).toBe('adopt');
  });
});
