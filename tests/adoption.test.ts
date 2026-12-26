import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import {
  ADOPTER_EXPERIENCE,
  ADOPTER_HOME,
  adopterMeetsNeeds,
  adoptionApplicantsFor,
  adoptionNeeds,
  adoptionNeedsLabels,
  applicantTraitsLine,
  type AdopterApplicant,
} from '../src/data/adoption';
import { dayKey } from '../src/state/clock';
import { adoptionBlockedMessage, adoptionEligibility } from '../src/systems/genetics';
import { normalizeState } from '../src/state/save';
import type { Pigeon } from '../src/state/types';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

function fakeBird(over: Partial<Pigeon> = {}): Pigeon {
  return { id: 'b1', name: 'Maple', attitude: 'chill', hasPermanentDisability: false, ...over } as Pigeon;
}

function applicant(over: Partial<AdopterApplicant> = {}): AdopterApplicant {
  return { id: 'x', name: 'Nora', emoji: '🙂', experience: 'expert', home: 'house', specialCare: true, space: 2, ...over };
}

const DOMESTIC = {
  origin: 'banded_domestic' as const,
  lifeStage: 'adult' as const,
  health: 100,
  ailment: 'none' as const,
  treatmentStage: 0,
  healCompleteAtMs: null,
  wrapStyleId: null,
  isContagious: false,
  pendingTriage: false,
  hasRescueLegBand: true,
  hasPermanentDisability: false,
  isBondedMate: false,
  bondTargetId: null,
};

describe('Sanctuary adoption — adopter matching', () => {
  it('maps bird attitude and disability to clear needs', () => {
    expect(adoptionNeeds(fakeBird({ attitude: 'chill' }), null)).toEqual({ specialCare: false, minExperience: 'first', home: 'any', pair: false });
    expect(adoptionNeeds(fakeBird({ attitude: 'goofy' }), null)).toEqual({ specialCare: false, minExperience: 'first', home: 'roomy', pair: false });
    expect(adoptionNeeds(fakeBird({ attitude: 'bold' }), null)).toEqual({ specialCare: false, minExperience: 'some', home: 'roomy', pair: false });
    expect(adoptionNeeds(fakeBird({ attitude: 'sassy' }), null)).toEqual({ specialCare: false, minExperience: 'some', home: 'roomy', pair: false });
    expect(adoptionNeeds(fakeBird({ attitude: 'shy' }), null)).toEqual({ specialCare: false, minExperience: 'some', home: 'quiet', pair: false });
    expect(adoptionNeeds(fakeBird({ attitude: 'homebody' }), null)).toEqual({ specialCare: false, minExperience: 'first', home: 'any', pair: false });
    const disabled = adoptionNeeds(fakeBird({ attitude: 'chill', hasPermanentDisability: true }), null);
    expect(disabled.specialCare).toBe(true);
    expect(disabled.minExperience).toBe('expert');
    expect(adoptionNeeds(fakeBird(), fakeBird({ id: 'b2' })).pair).toBe(true);
  });

  it('adopterMeetsNeeds explains every mismatch and accepts a full match', () => {
    const bold = adoptionNeeds(fakeBird({ attitude: 'bold' }), null);
    expect(adopterMeetsNeeds(applicant({ experience: 'expert', home: 'house' }), bold).ok).toBe(true);
    expect(adopterMeetsNeeds(applicant({ experience: 'expert', home: 'loft' }), bold).ok).toBe(true);
    const flat = adopterMeetsNeeds(applicant({ experience: 'expert', home: 'flat' }), bold);
    expect(flat.ok).toBe(false);
    expect(flat.reasons[0]).toContain('room to roam');
    const rookie = adopterMeetsNeeds(applicant({ experience: 'first', home: 'house' }), bold);
    expect(rookie.ok).toBe(false);
    expect(rookie.reasons[0]).toContain('first-time keeper');

    const shy = adoptionNeeds(fakeBird({ attitude: 'shy' }), null);
    const loft = adopterMeetsNeeds(applicant({ experience: 'some', home: 'loft' }), shy);
    expect(loft.ok).toBe(false);
    expect(loft.reasons[0]).toContain('quiet home');
    expect(adopterMeetsNeeds(applicant({ experience: 'some', home: 'flat' }), shy).ok).toBe(true);
    expect(adopterMeetsNeeds(applicant({ experience: 'first', home: 'flat' }), shy).ok).toBe(false);

    const disabled = adoptionNeeds(fakeBird({ hasPermanentDisability: true }), null);
    const noTraining = adopterMeetsNeeds(applicant({ experience: 'expert', home: 'flat', specialCare: false }), disabled);
    expect(noTraining.ok).toBe(false);
    expect(noTraining.reasons[0]).toContain('special-needs');
    const notExpert = adopterMeetsNeeds(applicant({ experience: 'some', home: 'flat', specialCare: true }), disabled);
    expect(notExpert.ok).toBe(false);
    expect(notExpert.reasons.join(' ')).toContain('pigeon expert');
    expect(adopterMeetsNeeds(applicant({ experience: 'expert', home: 'flat', specialCare: true }), disabled).ok).toBe(true);

    const pair = adoptionNeeds(fakeBird(), fakeBird({ id: 'b2' }));
    const single = adopterMeetsNeeds(applicant({ experience: 'first', home: 'flat', space: 1 }), pair);
    expect(single.ok).toBe(false);
    expect(single.reasons[0]).toContain('bonded pair');
    expect(adopterMeetsNeeds(applicant({ experience: 'first', home: 'flat', space: 2 }), pair).ok).toBe(true);
  });

  it('needs labels and applicant trait lines cover every trait', () => {
    const labels = adoptionNeedsLabels(adoptionNeeds(fakeBird({ attitude: 'shy', hasPermanentDisability: true }), fakeBird({ id: 'b2' })));
    expect(labels.join(' | ')).toContain('Special-needs ready');
    expect(labels.join(' | ')).toContain('Pigeon expert');
    expect(labels.join(' | ')).toContain('Quiet home');
    expect(labels.join(' | ')).toContain('bonded pair');
    expect(adoptionNeedsLabels(adoptionNeeds(fakeBird({ attitude: 'chill' }), null))).toEqual([]);
    const line = applicantTraitsLine(applicant({ experience: 'some', home: 'loft', specialCare: false, space: 1 }));
    expect(line).toContain(ADOPTER_EXPERIENCE.some.label);
    expect(line).toContain(ADOPTER_HOME.loft.label);
    expect(line).toContain('No special-needs training');
    expect(line).toContain('Space for 1 bird');
  });

  it('builds three stable daily applicants with at least one right match, and exactly one for a bird with needs', () => {
    const birds: Pigeon[] = [
      fakeBird({ id: 'b_chill', attitude: 'chill' }),
      fakeBird({ id: 'b_bold', attitude: 'bold' }),
      fakeBird({ id: 'b_sassy', attitude: 'sassy' }),
      fakeBird({ id: 'b_shy', attitude: 'shy' }),
      fakeBird({ id: 'b_dis', attitude: 'chill', hasPermanentDisability: true }),
      fakeBird({ id: 'b_shy_dis', attitude: 'shy', hasPermanentDisability: true }),
    ];
    for (const bird of birds) {
      for (const day of ['2026-12-24', '2026-12-25', '2026-12-26', '2027-01-01']) {
        const pairMate = bird.id === 'b_chill' && day === '2026-12-25' ? fakeBird({ id: 'mate' }) : null;
        const needs = adoptionNeeds(bird, pairMate);
        const apps = adoptionApplicantsFor(bird, pairMate, day);
        expect(apps).toHaveLength(3);
        expect(new Set(apps.map((a) => a.id)).size).toBe(3);
        expect(new Set(apps.map((a) => a.name)).size).toBe(3);
        expect(apps).toEqual(adoptionApplicantsFor(bird, pairMate, day));
        const matches = apps.filter((a) => adopterMeetsNeeds(a, needs).ok);
        const constrained = needs.specialCare || needs.minExperience !== 'first' || needs.home !== 'any' || needs.pair;
        expect(matches.length).toBeGreaterThanOrEqual(1);
        if (constrained) expect(matches.length).toBe(1);
      }
    }
    // A different day can bring a different list of people.
    const a = adoptionApplicantsFor(birds[1], null, '2026-12-24');
    const changed = ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'].some((d) => JSON.stringify(adoptionApplicantsFor(birds[1], null, d)) !== JSON.stringify(a));
    expect(changed).toBe(true);
  });
});

describe('Sanctuary adoption — eligibility and store flow', () => {
  it('allows adult healthy sanctuary residents and explains every block', () => {
    const { store } = makeStore(51, T);
    const maple = store.qaAddBird({ ...DOMESTIC, name: 'Maple', roomId: 'room_1', attitude: 'chill' });
    const ok = adoptionEligibility(store.state, maple.id);
    expect(ok.eligible).toBe(true);
    expect(ok.reasons).toEqual([]);

    const wild = store.qaAddBird({ ...DOMESTIC, name: 'Wildy', roomId: 'room_1', origin: 'wild', hasRescueLegBand: false });
    const wildElig = adoptionEligibility(store.state, wild.id);
    expect(wildElig.eligible).toBe(false);
    expect(wildElig.reasons).toContain('wild_releasable');
    expect(adoptionBlockedMessage(wildElig.reasons)).toContain('Release');

    const disabledWild = store.qaAddBird({ ...DOMESTIC, name: 'Limp', roomId: 'room_1', origin: 'wild', hasRescueLegBand: false, hasPermanentDisability: true });
    expect(adoptionEligibility(store.state, disabledWild.id).eligible).toBe(true);

    const sick = store.qaAddBird({ ...DOMESTIC, name: 'Sick', roomId: 'room_1', health: 80, ailment: 'stringfoot', treatmentStage: 1 });
    expect(adoptionEligibility(store.state, sick.id).reasons).toContain('health');
    const wrapped = store.qaAddBird({ ...DOMESTIC, name: 'Wrapped', roomId: 'room_1', wrapStyleId: 'teal_stars' });
    expect(adoptionEligibility(store.state, wrapped.id).reasons).toContain('wraps');
    const triage = store.qaAddBird({ ...DOMESTIC, name: 'Triage', roomId: 'room_1', pendingTriage: true });
    expect(adoptionEligibility(store.state, triage.id).reasons).toContain('not_in_room');
    const young = store.qaAddBird({ ...DOMESTIC, name: 'Young', roomId: 'room_1', lifeStage: 'fledgling' });
    expect(adoptionEligibility(store.state, young.id).reasons).toContain('not_adult');
    const cityBird = store.qaAddBird({ ...DOMESTIC, name: 'City', roomId: 'city' });
    expect(adoptionEligibility(store.state, cityBird.id).reasons).toContain('not_in_room');
    expect(adoptionEligibility(store.state, 'missing').reasons).toEqual(['not_found']);
  });

  it('rejects a wrong applicant with a clear reason, then adopts to the right one and frees the slot', () => {
    const { store } = makeStore(51, T);
    const rpBefore = store.state.rescuePoints;
    const bold = store.qaAddBird({ ...DOMESTIC, name: 'Bossy', roomId: 'room_1', attitude: 'bold' });
    const today = dayKey(store.now());
    const apps = adoptionApplicantsFor(bold, null, today);
    const needs = adoptionNeeds(bold, null);
    const wrong = apps.find((a) => !adopterMeetsNeeds(a, needs).ok)!;
    const right = apps.find((a) => adopterMeetsNeeds(a, needs).ok)!;
    expect(wrong).toBeTruthy();
    expect(right).toBeTruthy();

    const bad = store.adoptSanctuaryBird(bold.id, wrong.id);
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain('not the right match');
    expect(bad.error).toContain(wrong.name);
    expect(store.state.birds.some((b) => b.id === bold.id)).toBe(true);
    expect(store.state.rescuePoints).toBe(rpBefore);
    expect(store.state.adoptedCount).toBe(0);

    const unknown = store.adoptSanctuaryBird(bold.id, 'app_999');
    expect(unknown.ok).toBe(false);
    expect(unknown.error).toContain('no longer available');

    const countBefore = store.getRoomMood('room_1').count;
    const good = store.adoptSanctuaryBird(bold.id, right.id);
    expect(good.ok).toBe(true);
    expect(good.rp).toBe(BALANCE.ADOPTION.rpPerBird);
    expect(good.xp).toBe(BALANCE.ADOPTION.xpPerBird);
    expect(store.state.rescuePoints).toBe(rpBefore + BALANCE.ADOPTION.rpPerBird);
    expect(store.state.adoptedCount).toBe(1);
    expect(store.state.adoptedAlumni[store.state.adoptedAlumni.length - 1]).toMatchObject({ name: 'Bossy', adopterName: right.name });
    expect(store.state.birds.some((b) => b.id === bold.id)).toBe(false);
    expect(store.getRoomMood('room_1').count).toBe(countBefore - 1);
  });

  it('adopts a bonded pair together, pays pair rewards, and blocks when the mate is not ready', () => {
    const { store } = makeStore(51, T);
    const a = store.qaAddBird({ ...DOMESTIC, name: 'Bramble', roomId: 'room_1', attitude: 'chill' });
    const b = store.qaAddBird({ ...DOMESTIC, name: 'Clover', roomId: 'room_1', attitude: 'chill' });
    a.isBondedMate = true; a.bondTargetId = b.id;
    b.isBondedMate = true; b.bondTargetId = a.id;

    const elig = adoptionEligibility(store.state, a.id);
    expect(elig.eligible).toBe(true);
    expect(elig.bondedMateId).toBe(b.id);
    expect(elig.bondedMateName).toBe('Clover');

    const today = dayKey(store.now());
    const right = adoptionApplicantsFor(a, b, today).find((x) => adopterMeetsNeeds(x, adoptionNeeds(a, b)).ok)!;
    expect(right.space).toBe(2);
    const rpBefore = store.state.rescuePoints;
    const res = store.adoptSanctuaryBird(a.id, right.id);
    expect(res.ok).toBe(true);
    expect(res.rp).toBe(BALANCE.ADOPTION.rpPerBird * 2);
    expect(res.xp).toBe(BALANCE.ADOPTION.xpPerBird * 2 + BALANCE.ADOPTION.pairBonusXp);
    expect(res.adoptedIds).toEqual([a.id, b.id]);
    expect(store.state.birds.some((x) => x.id === a.id || x.id === b.id)).toBe(false);
    expect(store.state.rescuePoints).toBe(rpBefore + BALANCE.ADOPTION.rpPerBird * 2);
    expect(store.state.adoptedCount).toBe(2);
    expect(store.state.adoptedAlumni.slice(-2).map((x) => x.name)).toEqual(['Bramble', 'Clover']);

    // v1.17: a healthy wild feral bonded to a Sanctuary Resident counts as a resident too,
    // so the pair can be adopted together (both cards allow it).
    const dom = store.qaAddBird({ ...DOMESTIC, name: 'Dom', roomId: 'room_1' });
    const wildMate = store.qaAddBird({ ...DOMESTIC, name: 'WildMate', roomId: 'room_1', origin: 'wild', hasRescueLegBand: false });
    dom.isBondedMate = true; dom.bondTargetId = wildMate.id;
    wildMate.isBondedMate = true; wildMate.bondTargetId = dom.id;
    const pairElig = adoptionEligibility(store.state, dom.id);
    expect(pairElig.eligible).toBe(true);
    expect(pairElig.bondedMateId).toBe(wildMate.id);
    expect(adoptionEligibility(store.state, wildMate.id).eligible).toBe(true);
    // While the wild mate is still healing, the pair waits together (never split).
    wildMate.health = 60;
    const blocked = adoptionEligibility(store.state, dom.id);
    expect(blocked.eligible).toBe(false);
    expect(blocked.reasons).toContain('mate_not_ready');
    const res2 = store.adoptSanctuaryBird(dom.id, right.id);
    expect(res2.ok).toBe(false);
    expect(res2.error).toContain('Bonded birds are adopted together');
  });

  it('gives the special-needs XP bonus and normalizes new save fields safely', () => {
    const { store } = makeStore(51, T);
    const special = store.qaAddBird({ ...DOMESTIC, name: 'Slowpoke', roomId: 'room_1', attitude: 'chill', hasPermanentDisability: true, disabilityType: 'wing_droop' });
    const today = dayKey(store.now());
    const right = adoptionApplicantsFor(special, null, today).find((x) => adopterMeetsNeeds(x, adoptionNeeds(special, null)).ok)!;
    const res = store.adoptSanctuaryBird(special.id, right.id);
    expect(res.ok).toBe(true);
    expect(res.xp).toBe(BALANCE.ADOPTION.xpPerBird + BALANCE.ADOPTION.specialCareBonusXp);

    store.qaAddBird({ ...DOMESTIC, name: 'Second', roomId: 'room_1' });
    const raw: any = JSON.parse(JSON.stringify(store.state));
    expect(normalizeState(raw, T).adoptedCount).toBe(1);
    expect(normalizeState(raw, T).adoptedAlumni).toHaveLength(1);

    const missing: any = JSON.parse(JSON.stringify(store.state));
    delete missing.adoptedCount;
    delete missing.adoptedAlumni;
    const fixed = normalizeState(missing, T);
    expect(fixed.adoptedCount).toBe(0);
    expect(fixed.adoptedAlumni).toEqual([]);

    const bad: any = JSON.parse(JSON.stringify(store.state));
    bad.adoptedCount = -5;
    bad.adoptedAlumni = [{ name: 'Ok', morph: 'blue_bar', adopterName: 'Nora', adoptedAtMs: 5 }, { nope: true }, 'junk'];
    const fixed2 = normalizeState(bad, T);
    expect(fixed2.adoptedCount).toBe(0);
    expect(fixed2.adoptedAlumni).toHaveLength(1);
    expect(fixed2.adoptedAlumni[0]).toMatchObject({ name: 'Ok', adopterName: 'Nora' });
  });

  it('emits exactly one adoption toast from the store (the confirm flow must not toast again)', () => {
    const { store } = makeStore(51, T);
    const bird = store.qaAddBird({ ...DOMESTIC, name: 'Rosie', roomId: 'room_1', attitude: 'chill' });
    const today = dayKey(store.now());
    const right = adoptionApplicantsFor(bird, null, today).find((x) => adopterMeetsNeeds(x, adoptionNeeds(bird, null)).ok)!;
    const toasts: string[] = [];
    store.onEvent((ev) => { if (ev.type === 'toast') toasts.push(ev.text); });
    const res = store.adoptSanctuaryBird(bird.id, right.id);
    expect(res.ok).toBe(true);
    const adoptToasts = toasts.filter((t) => t.includes('adopted') && t.includes('A warm forever home.'));
    expect(adoptToasts).toHaveLength(1);
    expect(adoptToasts[0]).toBe(res.message);
  });

  it('confirmAdopt in src/main.ts relays the store toast only once (no second showToast)', async () => {
    const fs = await nodeImport('node:fs');
    const path = await nodeImport('node:path');
    const src: string = fs.readFileSync(path.join(nodeProc.cwd(), 'src', 'main.ts'), 'utf8');
    const start = src.indexOf('function confirmAdopt(');
    expect(start).toBeGreaterThan(-1);
    const end = src.indexOf('// ---- City capture sheet', start);
    expect(end).toBeGreaterThan(start);
    const body = src.slice(start, end);
    // The store already emits the "adopted ... A warm forever home." toast, which main.ts shows.
    expect(body).not.toContain('showToast(res.message');
    expect(body).not.toContain('found a new home!');
    // Both paths (room goodbye and the quick path) still open the thank-you card.
    expect(body).toContain('modals.openAdoptThanks(thanks)');
    expect((body.match(/modals\.openAdoptThanks\(thanks\)/g) || []).length).toBe(2);
  });
});

describe('v1.51: a bonded pair needs one adopter who fits both birds', () => {
  it('combines the needs of both birds', () => {
    const calm = fakeBird({ id: 'calm', attitude: 'chill' });
    const shaky = fakeBird({ id: 'shaky', attitude: 'chill', hasPermanentDisability: true });
    expect(adoptionNeeds(calm, shaky)).toEqual({ specialCare: true, minExperience: 'expert', home: 'any', pair: true });
    // The calm mate is not easy any more: the pair needs a special-needs-ready expert.
    const firstTimer = applicant({ experience: 'first', specialCare: false, space: 2 });
    expect(adopterMeetsNeeds(firstTimer, adoptionNeeds(calm, shaky)).ok).toBe(false);
    expect(adoptionNeedsLabels(adoptionNeeds(calm, shaky))).toContain('🩺 Special-needs ready adopter');
    expect(adoptionNeedsLabels(adoptionNeeds(calm, shaky))).toContain('🎓 Pigeon expert');

    // One lively bird + one shy bird: only a family house has both room to roam and a quiet feel.
    const mixed = adoptionNeeds(fakeBird({ id: 'bold', attitude: 'bold' }), fakeBird({ id: 'shy', attitude: 'shy' }));
    expect(mixed.home).toBe('house');
    expect(mixed.minExperience).toBe('some');
    expect(adopterMeetsNeeds(applicant({ home: 'loft', experience: 'expert' }), mixed).ok).toBe(false);
    expect(adopterMeetsNeeds(applicant({ home: 'flat', experience: 'expert' }), mixed).ok).toBe(false);
    expect(adopterMeetsNeeds(applicant({ home: 'house', experience: 'some' }), mixed).ok).toBe(true);
    expect(adoptionNeedsLabels(mixed)).toContain('🏡 Family house only (room to roam in a calm home)');
  });

  it('refuses a first-time keeper for a calm bird whose bonded mate needs an expert', () => {
    const { store } = makeStore(51, T);
    const a = store.qaAddBird({ ...DOMESTIC, name: 'Bramble', roomId: 'room_1', attitude: 'chill' });
    const b = store.qaAddBird({ ...DOMESTIC, name: 'Clover', roomId: 'room_1', attitude: 'chill', hasPermanentDisability: true, disabilityType: 'wing_droop' });
    a.isBondedMate = true; a.bondTargetId = b.id;
    b.isBondedMate = true; b.bondTargetId = a.id;
    const today = dayKey(store.now());
    const apps = adoptionApplicantsFor(a, b, today);
    const pairNeeds = adoptionNeeds(a, b);
    expect(pairNeeds.minExperience).toBe('expert');
    expect(pairNeeds.specialCare).toBe(true);
    expect(apps.filter((x) => adopterMeetsNeeds(x, pairNeeds).ok)).toHaveLength(1);
    // The calm bird alone would accept a first-time keeper; the pair must not.
    expect(adopterMeetsNeeds(applicant({ experience: 'first', specialCare: true, space: 2 }), adoptionNeeds(a, null)).ok).toBe(true);
    for (const wrong of apps.filter((x) => !adopterMeetsNeeds(x, pairNeeds).ok)) {
      const res = store.adoptSanctuaryBird(a.id, wrong.id);
      expect(res.ok).toBe(false);
      expect(store.state.birds.some((x) => x.id === a.id || x.id === b.id)).toBe(true);
    }
    const fit = apps.find((x) => adopterMeetsNeeds(x, pairNeeds).ok)!;
    const ok = store.adoptSanctuaryBird(a.id, fit.id);
    expect(ok.ok).toBe(true);
    expect(ok.adoptedIds).toEqual([a.id, b.id]);
  });
});
