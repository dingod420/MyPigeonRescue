import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import {
  AILMENTS,
  ALL_AILMENT_IDS,
  DIAGNOSIS_CARDS,
  V138_AILMENT_IDS,
  canBirdFly,
  canFlyWithAilment,
  initialHealthFor,
  rollOutcome,
  rollOutcomeFor,
} from '../src/data/ailments';
import { adopterMeetsNeeds, adoptionApplicantsFor, adoptionNeeds, adoptionNeedsLabels } from '../src/data/adoption';
import { DROPPINGS } from '../src/data/droppings';
import { FIELD_GUIDE, fieldGuideById } from '../src/data/fieldGuide';
import { dayKey, isHealingReadyAt } from '../src/state/clock';
import { normalizeState } from '../src/state/save';
import { adoptionEligibility, birdCardExitChoice, needsFinalCheck, releaseEligibility } from '../src/systems/genetics';
import { ADOPT_GOODBYE, ADOPT_WALK, adoptGroundedTimeline, adoptTimeline, adoptWalkPoint } from '../src/systems/roomFun';
import { makeStore } from './helpers';

/** v1.38: cloudy eye, blindness, crop blockage, hit by car, hawk attack, bullied/pecked scalp. */
describe('v1.38 new city rescue cases', () => {
  it('adds six non-contagious wave-2 diagnosis cards, each with its own mini-game template', () => {
    const templates: Record<string, string> = {
      partial_blind: 'eyeFollow',
      blind: 'soundTrail',
      crop_blockage: 'cropMassage',
      hit_by_car: 'roadRescue',
      hawk_attack: 'shockSettle',
      bullied_scalp: 'gentleDabs',
    };
    expect(V138_AILMENT_IDS.length).toBe(6);
    expect(DIAGNOSIS_CARDS.length).toBe(22);
    for (const id of V138_AILMENT_IDS) {
      const a = AILMENTS[id];
      expect(a).toBeDefined();
      expect(a.wave).toBe(2);
      expect(a.contagious).toBe(false);
      expect(a.template).toBe(templates[id]);
      expect(a.rp).toBe(id === 'hit_by_car' ? 40 : 75);
      expect(a.tells.length).toBeGreaterThanOrEqual(3);
      expect(a.benchSteps.length).toBeGreaterThanOrEqual(3);
      expect(a.cityTell.length).toBeGreaterThan(10);
      expect(a.fieldGuide.toLowerCase()).toContain('vet or licensed rehabber');
      expect(a.roomCare.toLowerCase()).toContain('not contagious');
      expect(DIAGNOSIS_CARDS).toContain(id);
      expect(ALL_AILMENT_IDS).toContain(id);
      // Every case is playable with the core templates, so none falls back to the plain "basic" screen.
      expect(['aimAndSnip', 'alignAndTrace', 'precisionPulse', 'rotateAndInspect']).not.toContain(a.template);
    }
    // Each new case has a different mini-game.
    expect(new Set(V138_AILMENT_IDS.map((id) => AILMENTS[id].template)).size).toBe(6);
  });

  it('sets gentle recovery timers, starting health and outcomes', () => {
    expect(healDurationMs('partial_blind')).toBe(15 * 60 * 1000);
    expect(healDurationMs('blind')).toBe(15 * 60 * 1000);
    expect(healDurationMs('crop_blockage')).toBe(20 * 60 * 1000);
    expect(healDurationMs('hawk_attack')).toBe(20 * 60 * 1000);
    expect(healDurationMs('bullied_scalp')).toBe(15 * 60 * 1000);
    expect(healDurationMs('hit_by_car')).toBe(BALANCE.HEAL.vetTransportMs);
    expect(healDurationMs('partial_blind')).toBe(BALANCE.HEAL.partialBlindMs);
    expect(healDurationMs('blind')).toBe(BALANCE.HEAL.blindMs);
    expect(healDurationMs('crop_blockage')).toBe(BALANCE.HEAL.cropBlockMs);
    expect(healDurationMs('hawk_attack')).toBe(BALANCE.HEAL.hawkMs);
    expect(healDurationMs('bullied_scalp')).toBe(BALANCE.HEAL.bulliedMs);
    expect(initialHealthFor('partial_blind')).toBe(82);
    expect(initialHealthFor('blind')).toBe(84);
    expect(initialHealthFor('crop_blockage')).toBe(72);
    expect(initialHealthFor('hit_by_car')).toBe(70);
    expect(initialHealthFor('hawk_attack')).toBe(74);
    expect(initialHealthFor('bullied_scalp')).toBe(80);

    // Vision loss is always permanent and blocks release.
    for (const [id, type] of [['partial_blind', 'partial_blind'], ['blind', 'blind']] as const) {
      const o = rollOutcome(id, () => 0.01);
      expect(o.permanent).toBe(true);
      expect(o.disabilityType).toBe(type);
      expect(o.label).toContain('Sanctuary Resident');
      expect(AILMENTS[id].outcome).toBe('permanent');
    }
    // Crop blockage and bullied scalp always heal clean and can be released.
    for (const id of ['crop_blockage', 'bullied_scalp'] as const) {
      for (const r of [0.01, 0.5, 0.99]) {
        const o = rollOutcome(id, () => r);
        expect(o.permanent).toBe(false);
      }
      expect(AILMENTS[id].outcome).toBe('releasable');
    }
    // Hit by car always goes through vet transport.
    expect(AILMENTS.hit_by_car.outcome).toBe('vet_transport');
    expect(rollOutcome('hit_by_car', () => 0.5).permanent).toBe(false);
    expect(AILMENTS.hit_by_car.painHint).toBe(true);

    // Hawk attack: mild intakes always heal; severe intakes heal 85%, else a lasting wing droop.
    expect(BALANCE.OUTCOMES.hawkFullHeal).toBe(0.85);
    expect(rollOutcome('hawk_attack', () => 0.5).permanent).toBe(false);
    const droop = rollOutcome('hawk_attack', () => 0.9);
    expect(droop.permanent).toBe(true);
    expect(droop.disabilityType).toBe('wing_droop');
  });

  it('grounds every new case during care, and blind or partially blind residents can never fly', () => {
    for (const id of V138_AILMENT_IDS) expect(canFlyWithAilment(id)).toBe(false);
    const base = { lifeStage: 'adult', wrapStyleId: null, hasPermanentDisability: true, ailment: 'none' };
    for (const t of ['partial_blind', 'blind'] as const) {
      expect(canBirdFly({ ...base, disabilityType: t } as never)).toBe(false);
    }
    // A healthy adult with a mild limp can still fly.
    expect(canBirdFly({ ...base, hasPermanentDisability: true, disabilityType: 'mild_limp' } as never)).toBe(true);
    expect(canBirdFly({ ...base, hasPermanentDisability: false, disabilityType: undefined } as never)).toBe(true);
  });

  it('crop blockage shares the undigested whole-seed dropping cue', () => {
    expect(AILMENTS.crop_blockage.droppingCue).toBe('undigested_whole_seed');
    expect(DROPPINGS.undigested_whole_seed.linkedAilments).toContain('crop_blockage');
    expect(DROPPINGS.undigested_whole_seed.linkedAilments).toContain('sour_crop');
  });

  it('every new case can join the Park Plaza wild flock', () => {
    const { store } = makeStore();
    const seen = new Set<string>();
    for (const profile of ['standard', 'weak', 'shy', 'bold_rare'] as const) {
      for (let i = 0; i < 1000; i++) {
        store.rng = () => i / 1000;
        seen.add((store as unknown as { rollCityAilment: (p: string, z?: string) => string }).rollCityAilment(profile, 'park_plaza'));
      }
    }
    for (const id of V138_AILMENT_IDS) expect(seen.has(id)).toBe(true);
  });

  it('has an unlockable Field Guide card for each new case with real-world vet notes', () => {
    const expected: Record<string, string> = {
      partial_blind: 'Check a cloudy eye on a rescued pigeon',
      blind: 'Rescue a blind pigeon',
      crop_blockage: 'Help a bird with a blocked crop',
      hit_by_car: 'Rescue a bird hit by a car',
      hawk_attack: 'Rescue a hawk-attack survivor',
      bullied_scalp: 'Care for a bullied, pecked bird',
    };
    for (const id of V138_AILMENT_IDS) {
      const card = fieldGuideById(id);
      expect(card).toBeDefined();
      expect(FIELD_GUIDE.some((c) => c.id === id)).toBe(true);
      expect(card!.requiresUnlock).toBe(true);
      expect(card!.unlockHint).toBe(expected[id]);
      const text = card!.paragraphs.join(' ').toLowerCase();
      expect(text).toContain('not contagious');
      expect(text).toContain('real world');
      expect(text).toContain('never');
      expect(card!.safetyNote).toBeTruthy();
    }
    expect(fieldGuideById('blind')!.paragraphs.join(' ').toLowerCase()).toContain('never release a blind pigeon');
    expect(fieldGuideById('crop_blockage')!.paragraphs.join(' ').toLowerCase()).toContain('never make a bird vomit');
    expect(fieldGuideById('hit_by_car')!.paragraphs.join(' ').toLowerCase()).toContain('do not feed or water');
    expect(fieldGuideById('hawk_attack')!.paragraphs.join(' ').toLowerCase()).toContain('deep puncture is different: that needs the vet');
    expect(fieldGuideById('bullied_scalp')!.paragraphs.join(' ').toLowerCase()).toContain('never put harsh cleaners');
  });

  it('has gentle mini-game penalties only (happiness dips, no health loss)', () => {
    const kinds = ['eyeStartle', 'soundStartle', 'cropRush', 'shockStartle', 'dabRub'] as const;
    const { store } = makeStore(42);
    const bird = store.qaAddBird({ ailment: 'none', happiness: 60, name: 'Tester' });
    for (const kind of kinds) {
      const p = BALANCE.MINIGAME_PENALTIES[kind];
      expect(p).toBeDefined();
      expect('health' in p).toBe(false);
      expect(p.happiness).toBeLessThan(0);
      const res = store.applyMiniGamePenalty(bird.id, kind);
      expect(res.ok).toBe(true);
      expect(res.healthDelta).toBe(0);
      expect(res.happinessDelta).toBe(p.happiness);
    }
  });

  it('partial_blind: unlocks its guide, always ends as a blind-side Sanctuary Resident', () => {
    const { store, clock } = makeStore(101);
    const bird = store.qaAddBird({ ailment: 'partial_blind', health: 82, name: 'Cloud' });
    bird.needsMiteTreatment = false;
    expect(store.state.unlockedFieldGuideIds).not.toContain('partial_blind');
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(store.state.unlockedFieldGuideIds).toContain('partial_blind');
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + BALANCE.HEAL.partialBlindMs);
    clock.advance(BALANCE.HEAL.partialBlindMs + 1000);
    expect(isHealingReadyAt(bird, clock.nowMs)).toBe(true);
    expect(needsFinalCheck(bird, clock.nowMs)).toBe(true);
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(true);
    expect(bird.ailment).toBe('none');
    expect(bird.disabilityType).toBe('partial_blind');
    expect(bird.hasPermanentDisability).toBe(true);
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(false);
  });

  it('blind: unlocks its guide, always ends as a blind Sanctuary Resident', () => {
    const { store, clock } = makeStore(102);
    const bird = store.qaAddBird({ ailment: 'blind', health: 84, name: 'Echo' });
    bird.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(store.state.unlockedFieldGuideIds).toContain('blind');
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + BALANCE.HEAL.blindMs);
    clock.advance(BALANCE.HEAL.blindMs + 1000);
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(true);
    expect(bird.disabilityType).toBe('blind');
    expect(bird.hasPermanentDisability).toBe(true);
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(false);
  });

  it('crop_blockage: unlocks its guide and always clears for release', () => {
    const { store, clock } = makeStore(103);
    const bird = store.qaAddBird({ ailment: 'crop_blockage', health: 72, name: 'Crumb' });
    bird.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(store.state.unlockedFieldGuideIds).toContain('crop_blockage');
    expect(bird.quarantineSlot ?? null).toBeNull();
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + BALANCE.HEAL.cropBlockMs);
    clock.advance(BALANCE.HEAL.cropBlockMs + 1000);
    store.rng = () => 0.99;
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(false);
    expect(bird.health).toBe(100);
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
  });

  it('bullied_scalp: unlocks its guide and always heals clean for release', () => {
    const { store, clock } = makeStore(104);
    const bird = store.qaAddBird({ ailment: 'bullied_scalp', health: 80, name: 'Tuft' });
    bird.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(store.state.unlockedFieldGuideIds).toContain('bullied_scalp');
    clock.advance(BALANCE.HEAL.bulliedMs + 1000);
    store.rng = () => 0.99;
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(false);
    expect(bird.health).toBe(100);
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
  });

  it('hawk_attack: mild intakes always heal; severe intakes keep a lasting wing droop on a high roll', () => {
    const mild = makeStore(105);
    const calm = mild.store.qaAddBird({ ailment: 'hawk_attack', health: 74, name: 'Breeze' });
    calm.needsMiteTreatment = false;
    calm.intakeSeverity = 'mild';
    expect(rollOutcomeFor(calm, () => 0.99).permanent).toBe(false);
    expect(mild.store.startRecoveryAfterBench(calm.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(mild.store.state.unlockedFieldGuideIds).toContain('hawk_attack');
    mild.clock.advance(BALANCE.HEAL.hawkMs + 1000);
    mild.store.rng = () => 0.99;
    const finMild = mild.store.finalizeBirdCheckIn(calm.id);
    expect(finMild.ok).toBe(true);
    expect(finMild.permanent).toBe(false);
    expect(calm.ailment).toBe('none');
    expect(mild.store.state.birds.some((b) => b.id === calm.id)).toBe(true);

    const severe = makeStore(106);
    const shook = severe.store.qaAddBird({ ailment: 'hawk_attack', health: 74, name: 'Gale' });
    shook.needsMiteTreatment = false;
    shook.intakeSeverity = 'severe';
    expect(severe.store.startRecoveryAfterBench(shook.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    severe.clock.advance(BALANCE.HEAL.hawkMs + 1000);
    severe.store.rng = () => 0.99;
    const finSevere = severe.store.finalizeBirdCheckIn(shook.id);
    expect(finSevere.ok).toBe(true);
    expect(finSevere.permanent).toBe(true);
    expect(shook.ailment).toBe('none');
    expect(shook.disabilityType).toBe('wing_droop');
    expect(shook.hasPermanentDisability).toBe(true);
  });

  it('hit_by_car: urgent vet transport unlocks its guide, pays RP, and returns the bird healthy', () => {
    const { store, clock } = makeStore(107);
    const bird = store.qaAddBird({ ailment: 'hit_by_car', health: 70, name: 'Pebble' });
    bird.needsMiteTreatment = false;
    const rpBefore = store.state.rescuePoints;
    const res = store.sendBirdToVetTransport(bird.id);
    expect(res.ok).toBe(true);
    expect(res.atMs).toBe(clock.nowMs + BALANCE.HEAL.vetTransportMs);
    expect(bird.atVet).toBe(true);
    expect(bird.ailment).toBe('hit_by_car');
    expect(store.state.unlockedFieldGuideIds).toContain('hit_by_car');
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
    expect(store.state.rescuePoints).toBe(rpBefore + AILMENTS.hit_by_car.rp);
    clock.advance(BALANCE.HEAL.vetTransportMs + 1000);
    expect(store.processVetReturns()).toBe(true);
    const back = store.state.birds.find((b) => b.id === bird.id);
    expect(back).toBeDefined();
    expect(back!.ailment).toBe('none');
    expect(back!.health).toBe(100);
    expect(back!.atVet).toBeFalsy();
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
  });

  it('normalizes an unknown ailment id from a newer build back to healthy', () => {
    const { store } = makeStore(108);
    store.qaAddBird({ ailment: 'crop_blockage', health: 72, name: 'Safe' });
    const raw = JSON.parse(JSON.stringify(store.state));
    raw.birds[raw.birds.length - 1].ailment = 'alien_flu';
    raw.birds[raw.birds.length - 1].hasPermanentDisability = false;
    const fixed = normalizeState(raw, store.now());
    const saved = fixed.birds[fixed.birds.length - 1];
    expect(saved.ailment).toBe('none');
  });
});

/** v1.38: blind and partially blind residents are never released. A matched adopter may take them, or the player can simply keep them. */
describe('v1.38 blind and partially blind residents: release locked, adoption by match, staying is always fine', () => {
  for (const [ailment, type, name, healMs, seed, startHealth] of [
    ['blind', 'blind', 'Echo', BALANCE.HEAL.blindMs, 201, 84],
    ['partial_blind', 'partial_blind', 'Cloud', BALANCE.HEAL.partialBlindMs, 202, 82],
  ] as const) {
    it(`${ailment}: cannot be released, offers Find an adopter once healthy, and a matched adopter can take the bird home`, () => {
      const { store, clock } = makeStore(seed);
      const bird = store.qaAddBird({ ailment, health: startHealth, name, attitude: 'chill' });
      bird.needsMiteTreatment = false;
      // In care: no Release button and no adopter button yet.
      expect(birdCardExitChoice(store.state, bird)).toBe('blocked');
      expect(adoptionEligibility(store.state, bird.id).eligible).toBe(false);
      expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
      clock.advance(healMs + 1000);
      expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(true);
      expect(bird.ailment).toBe('none');
      expect(bird.health).toBe(100);
      expect(bird.hasPermanentDisability).toBe(true);
      expect(bird.disabilityType).toBe(type);
      // Release stays locked for life.
      const rel = releaseEligibility(store.state, bird.id);
      expect(rel.eligible).toBe(false);
      expect(rel.reasons).toContain('disability');
      // Once healthy, the card switches from the blocked box to Find an adopter.
      expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
      expect(adoptionEligibility(store.state, bird.id).eligible).toBe(true);
      // The needs ask for a special-needs-ready pigeon expert.
      const needs = adoptionNeeds(bird, null);
      expect(needs).toMatchObject({ specialCare: true, minExperience: 'expert', pair: false });
      const labels = adoptionNeedsLabels(needs).join(' ');
      expect(labels).toContain('Special-needs ready adopter');
      expect(labels).toContain('Pigeon expert');
      // Today's three applicants: exactly one fits.
      const apps = adoptionApplicantsFor(bird, null, dayKey(store.now()));
      expect(apps.length).toBe(3);
      const fitting = apps.filter((a) => adopterMeetsNeeds(a, needs).ok);
      expect(fitting.length).toBe(1);
      const right = fitting[0]!;
      const wrong = apps.find((a) => a !== right)!;
      const bad = store.adoptSanctuaryBird(bird.id, wrong.id);
      expect(bad.ok).toBe(false);
      expect(bad.error).toContain('not the right match');
      expect(store.state.birds.some((b) => b.id === bird.id)).toBe(true);
      const good = store.adoptSanctuaryBird(bird.id, right.id);
      expect(good.ok).toBe(true);
      expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
      expect(store.state.adoptedAlumni[store.state.adoptedAlumni.length - 1]).toMatchObject({ name, adopterName: right.name });
      expect(store.state.adoptedCount).toBe(1);
    });
  }

  it('nothing adopts a blind resident unless the player chooses: the bird simply stays in the sanctuary', () => {
    const { store, clock } = makeStore(203);
    const bird = store.qaAddBird({ ailment: 'blind', health: 84, name: 'Echo', attitude: 'chill' });
    bird.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    clock.advance(BALANCE.HEAL.blindMs + 1000);
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(true);
    expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
    // Days pass with no adoption: the bird stays, and nothing moves it out on its own.
    clock.advance(3 * 24 * 60 * 60 * 1000);
    expect(store.state.birds.some((b) => b.id === bird.id)).toBe(true);
    expect(store.state.adoptedCount).toBe(0);
    expect(store.state.adoptedAlumni.length).toBe(0);
    // The card still offers adoption, so the player chooses freely.
    expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
  });

  it('a blind resident is a Sanctuary Resident for life, and God mode never turns the adopter button into Release', () => {
    const { store } = makeStore(204);
    const bird = store.qaAddBird({ ailment: 'none', name: 'Echo', attitude: 'chill' });
    bird.hasPermanentDisability = true;
    bird.disabilityType = 'blind';
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(false);
    expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
    // God mode lets testers release any bird, but a blind resident still shows the adopter button.
    store.state.settings.godMode = true;
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
    expect(birdCardExitChoice(store.state, bird)).toBe('adopt');
  });

  it('grounded goodbye: a blind resident walks to the adopter picture and never flies a lap', () => {
    const walkTl = adoptGroundedTimeline(false);
    const flyTl = adoptTimeline(false);
    expect(walkTl.landAt).toBeLessThan(flyTl.landAt);
    expect(walkTl.end).toBeLessThan(flyTl.end);
    expect(adoptGroundedTimeline(true)).toEqual(adoptTimeline(true));
    const start = { x: -2.4, z: -1.6 };
    const p0 = adoptWalkPoint(start, 0);
    expect(p0.x).toBeCloseTo(start.x);
    expect(p0.z).toBeCloseTo(start.z);
    expect(p0.y).toBeCloseTo(0);
    const p1 = adoptWalkPoint(start, 1);
    expect(p1.x).toBeCloseTo(ADOPT_WALK.spotX);
    expect(p1.z).toBeCloseTo(ADOPT_WALK.spotZ);
    expect(p1.y).toBeCloseTo(0);
    expect(p1.yaw).toBe(0);
    // On the floor the whole way, with two little hops that stay low.
    let maxY = 0;
    for (let i = 0; i <= 40; i++) {
      const p = adoptWalkPoint(start, i / 40);
      expect(p.y).toBeGreaterThanOrEqual(0);
      maxY = Math.max(maxY, p.y);
    }
    expect(maxY).toBeGreaterThan(0.05);
    expect(maxY).toBeLessThan(0.1);
    // The resting spot sits on the floor beside the picture, not on top of the frame.
    expect(ADOPT_WALK.spotZ).toBeLessThan(ADOPT_GOODBYE.pictureZ);
    expect(Math.abs(ADOPT_WALK.spotX - ADOPT_GOODBYE.pictureX)).toBeLessThan(1);
    expect(ADOPT_WALK.spotX).toBeGreaterThan(-4);
  });
});
