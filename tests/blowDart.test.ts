import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import {
  AILMENTS,
  DIAGNOSIS_CARDS,
  HUMAN_HARM_AILMENT_IDS,
  canFlyWithAilment,
  initialHealthFor,
  rollOutcome,
  rollOutcomeFor,
} from '../src/data/ailments';
import { FIELD_GUIDE, fieldGuideById } from '../src/data/fieldGuide';
import { isHealingReadyAt } from '../src/state/clock';
import { needsFinalCheck, releaseEligibility } from '../src/systems/genetics';
import { makeStore } from './helpers';

describe('v1.27 Blow-Dart Injury (human harm)', () => {
  it('is a non-contagious, releasable diagnosis card with a gentle 20 min care path', () => {
    const a = AILMENTS.blow_dart;
    expect(a.id).toBe('blow_dart');
    expect(a.contagious).toBe(false);
    expect(a.outcome).toBe('releasable');
    expect(a.rp).toBe(75);
    expect(a.template).toBe('dartPull');
    expect(a.benchSteps.length).toBe(4);
    expect(a.benchSteps.join(' ').toLowerCase()).toContain('towel');
    expect(a.benchSteps.join(' ').toLowerCase()).toContain('steady');
    expect(a.benchSteps.join(' ').toLowerCase()).toContain('ointment');
    expect(a.roomCare).toContain('Not contagious');
    expect(a.roomCare.toLowerCase()).toContain('no quarantine');
    expect(a.tells.join(' ').toLowerCase()).toContain('shaft');
    expect(a.tells.join(' ').toLowerCase()).toContain('wing low');
    expect(a.cityTell.toLowerCase()).toContain('dart');
    expect(a.fieldGuide.toLowerCase()).toContain('vet or licensed rehabber');
    expect(a.fieldGuide.toLowerCase()).toContain('never push it in');
    expect(a.droppingCue).toBe('healthy_firm');
    expect(healDurationMs('blow_dart')).toBe(20 * 60 * 1000);
    expect(healDurationMs('blow_dart')).toBe(BALANCE.HEAL.dartMs);
    expect(initialHealthFor('blow_dart')).toBe(74);
    expect(HUMAN_HARM_AILMENT_IDS).toContain('blow_dart');
    expect(DIAGNOSIS_CARDS).toContain('blow_dart');
    // Grounded while the dart is stuck, so no joy flights until healed.
    expect(canFlyWithAilment('blow_dart')).toBe(false);
  });

  it('heals fully 75% of the time and leaves a lasting wing droop 25% of the time', () => {
    expect(BALANCE.OUTCOMES.dartFullHeal).toBe(0.75);
    const full = rollOutcome('blow_dart', () => 0.2);
    expect(full.permanent).toBe(false);
    const droop = rollOutcome('blow_dart', () => 0.9);
    expect(droop.permanent).toBe(true);
    expect(droop.disabilityType).toBe('wing_droop');
  });

  it('can join the city wild flock (not only the fancy or event-release pools)', () => {
    const { store } = makeStore();
    for (const profile of ['standard', 'weak', 'shy', 'bold_rare'] as const) {
      const seen = new Set<string>();
      for (let i = 0; i < 1000; i++) {
        store.rng = () => i / 1000;
        seen.add((store as unknown as { rollCityAilment: (p: string, z?: string) => string }).rollCityAilment(profile, 'park_plaza'));
      }
      expect(seen.has('blow_dart')).toBe(true);
    }
  });

  it('unlocks its Field Guide card on first treatment; real-life note says a vet removes a dart and never push it in', () => {
    const card = fieldGuideById('blow_dart');
    expect(card).toBeDefined();
    expect(FIELD_GUIDE.some((c) => c.id === 'blow_dart')).toBe(true);
    expect(card!.requiresUnlock).toBe(true);
    expect(card!.unlockHint).toBe('Rescue a dart-injury bird');
    const text = card!.paragraphs.join(' ').toLowerCase();
    expect(text).toContain('vet or licensed rehabber');
    expect(text).toContain('never push it in');
    expect(text).toContain('not contagious');
    expect(text).toContain('sanctuary resident');
    expect(card!.safetyNote).toBeTruthy();
  });

  it('starts a non-quarantine floor recovery with no wrap, unlocks the guide, and ends with a lasting wing droop at high roll', () => {
    const { store, clock } = makeStore(777);
    const bird = store.qaAddBird({ ailment: 'blow_dart', health: 74, name: 'Dart' });
    bird.needsMiteTreatment = false;
    bird.intakeSeverity = 'mild';
    // Even a mild dart case can keep a lasting droop.
    expect(rollOutcomeFor(bird, () => 0.9).permanent).toBe(true);
    expect(store.state.unlockedFieldGuideIds).not.toContain('blow_dart');

    const res = store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false });
    expect(res.ok).toBe(true);
    expect(bird.wrapStyleId).toBeNull();
    expect(bird.treatmentStage).toBe(1);
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + BALANCE.HEAL.dartMs);
    expect(bird.roomId).toBe(store.state.activeRoomId);
    expect(store.state.unlockedFieldGuideIds).toContain('blow_dart');

    clock.advance(BALANCE.HEAL.dartMs + 1000);
    expect(isHealingReadyAt(bird, clock.nowMs)).toBe(true);
    expect(needsFinalCheck(bird, clock.nowMs)).toBe(true);
    store.rng = () => 0.99;
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(true);
    expect(bird.ailment).toBe('none');
    expect(bird.wrapStyleId).toBeNull();
    expect(bird.disabilityType).toBe('wing_droop');
    expect(bird.hasPermanentDisability).toBe(true);
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(false);
  });

  it('a healthy wild feral heals fully after the final check and can be released', () => {
    const { store, clock } = makeStore(888);
    const bird = store.qaAddBird({ ailment: 'blow_dart', health: 74, name: 'Lucky' });
    bird.needsMiteTreatment = false;
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    clock.advance(BALANCE.HEAL.dartMs + 1000);
    store.rng = () => 0.01;
    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.permanent).toBe(false);
    expect(bird.ailment).toBe('none');
    expect(bird.health).toBe(100);
    expect(bird.hasPermanentDisability).toBeFalsy();
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
  });
});
