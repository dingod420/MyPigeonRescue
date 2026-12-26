import type { Pigeon } from '../state/types';

/** Sanctuary adoption: forever residents move to a carefully matched new home. */

export type AdopterExperience = 'first' | 'some' | 'expert';
export type AdopterHome = 'flat' | 'house' | 'loft';

export interface AdopterApplicant {
  id: string;
  name: string;
  emoji: string;
  experience: AdopterExperience;
  home: AdopterHome;
  specialCare: boolean;
  space: 1 | 2;
}

export interface AdoptionNeeds {
  specialCare: boolean;
  minExperience: AdopterExperience;
  /** 'house' = a bonded pair where one bird needs room to roam and the other needs a quiet home. */
  home: 'any' | 'roomy' | 'quiet' | 'house';
  pair: boolean;
}

export const ADOPTER_EXPERIENCE: Record<AdopterExperience, { label: string; emoji: string }> = {
  first: { label: 'First-time keeper', emoji: '🌱' },
  some: { label: 'Some bird experience', emoji: '🐦' },
  expert: { label: 'Pigeon expert', emoji: '🎓' },
};

export const ADOPTER_HOME: Record<AdopterHome, { label: string; emoji: string; blurb: string }> = {
  flat: { label: 'Cozy flat', emoji: '🏢', blurb: 'Calm and quiet, but small.' },
  house: { label: 'Family house', emoji: '🏡', blurb: 'Garden plus indoor time. Fits most birds.' },
  loft: { label: 'Garden loft', emoji: '🏚️', blurb: 'Roomy and lively with other pigeons.' },
};

const EXPERIENCE_RANK: Record<AdopterExperience, number> = { first: 0, some: 1, expert: 2 };

/**
 * What kind of home a bird needs, based on its attitude and any permanent disability.
 * v1.51: a bonded pair is adopted together, so the pair's needs combine BOTH birds.
 */
export function adoptionNeeds(bird: Pigeon, bondedMate: Pigeon | null): AdoptionNeeds {
  const birds = bondedMate ? [bird, bondedMate] : [bird];
  let minExperience: AdopterExperience = 'first';
  let wantRoomy = false;
  let wantQuiet = false;
  for (const b of birds) {
    if (b.hasPermanentDisability) minExperience = 'expert';
    else if (minExperience !== 'expert' && (b.attitude === 'bold' || b.attitude === 'sassy' || b.attitude === 'shy')) minExperience = 'some';
    if (b.attitude === 'bold' || b.attitude === 'goofy' || b.attitude === 'sassy') wantRoomy = true;
    else if (b.attitude === 'shy') wantQuiet = true;
  }
  const home: AdoptionNeeds['home'] = wantRoomy && wantQuiet ? 'house' : wantRoomy ? 'roomy' : wantQuiet ? 'quiet' : 'any';
  return { specialCare: birds.some((b) => !!b.hasPermanentDisability), minExperience, home, pair: !!bondedMate };
}

/** Check one applicant against the bird's needs. Reasons are short player-facing phrases. */
export function adopterMeetsNeeds(a: AdopterApplicant, n: AdoptionNeeds): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (n.specialCare && !a.specialCare) reasons.push('is not trained for special-needs birds');
  if (EXPERIENCE_RANK[a.experience] < EXPERIENCE_RANK[n.minExperience]) {
    reasons.push(n.minExperience === 'expert' ? 'is not a pigeon expert' : 'is a first-time keeper, and this bird needs some bird experience');
  }
  if (n.home === 'roomy' && a.home === 'flat') reasons.push('lives in a cozy flat, and this lively bird needs a home with room to roam (family house or garden loft)');
  if (n.home === 'quiet' && a.home === 'loft') reasons.push('lives in a busy garden loft, and this shy bird needs a quiet home (cozy flat or family house)');
  if (n.home === 'house' && a.home !== 'house') reasons.push('does not live in a family house, and this bonded pair needs both room to roam and a quiet home (family house only)');
  if (n.pair && a.space < 2) reasons.push('has space for only one bird, not a bonded pair');
  return { ok: reasons.length === 0, reasons };
}

/** Labels shown on the bird's "What this bird needs" list. Empty when any home fits. */
export function adoptionNeedsLabels(n: AdoptionNeeds): string[] {
  const out: string[] = [];
  if (n.specialCare) out.push('🩺 Special-needs ready adopter');
  if (n.minExperience === 'expert') out.push('🎓 Pigeon expert');
  else if (n.minExperience === 'some') out.push('🐦 Some bird experience');
  if (n.home === 'roomy') out.push('🏡 Home with room to roam (family house or garden loft)');
  else if (n.home === 'quiet') out.push('🤫 Quiet home (cozy flat or family house)');
  else if (n.home === 'house') out.push('🏡 Family house only (room to roam in a calm home)');
  if (n.pair) out.push('👥 Space for a bonded pair (2 birds)');
  return out;
}

/** One-line trait summary for an applicant card. */
export function applicantTraitsLine(a: AdopterApplicant): string {
  const ex = ADOPTER_EXPERIENCE[a.experience];
  const hm = ADOPTER_HOME[a.home];
  return `${ex.emoji} ${ex.label} · ${hm.emoji} ${hm.label} · ${a.specialCare ? '🩺 Special-needs ready' : '🚫 No special-needs training'} · ${a.space >= 2 ? '👥 Space for a bonded pair (2 birds)' : '👤 Space for 1 bird'}`;
}

const NAMES = ['Nora', 'Sam', 'Priya', 'Theo', 'Lena', 'Marco', 'Ivy', 'Owen', 'Tess', 'Ravi', 'June', 'Hector', 'Bea', 'Milo', 'Aiko', 'Devon', 'Rosa', 'Kai', 'Wren', 'Ellis'];
const EMOJIS = ['🙂', '😊', '👩', '🧑', '👨', '🧓', '🧑‍🌾', '👩‍🌾', '👩‍🦱', '🧔'];

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Three stable adopter applicants for one bird on one day.
 * The same bird and day always return the same applicants (no rerolling by reopening the modal).
 * When the bird has needs, exactly one applicant fits all of them; easy-going birds may fit more than one.
 */
export function adoptionApplicantsFor(bird: Pigeon, bondedMate: Pigeon | null, dayKeyStr: string): AdopterApplicant[] {
  const needs = adoptionNeeds(bird, bondedMate);
  const rng = mulberry32(hashStr(`${bird.id}|${dayKeyStr}|adoption`));
  const pick = <T>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const usedNames = new Set<string>();
  const nameFor = (): string => {
    for (let i = 0; i < 60; i++) {
      const n = pick(NAMES);
      if (!usedNames.has(n)) {
        usedNames.add(n);
        return n;
      }
    }
    let k = 1;
    while (usedNames.has(`Friend ${k}`)) k++;
    usedNames.add(`Friend ${k}`);
    return `Friend ${k}`;
  };
  const exps: AdopterExperience[] = ['first', 'some', 'expert'];
  const homes: AdopterHome[] = ['flat', 'house', 'loft'];
  const allowedExp: AdopterExperience[] = needs.minExperience === 'expert' ? ['expert'] : needs.minExperience === 'some' ? ['some', 'expert'] : exps;
  const allowedHomes: AdopterHome[] = needs.home === 'house' ? ['house'] : needs.home === 'roomy' ? ['house', 'loft'] : needs.home === 'quiet' ? ['flat', 'house'] : homes;
  let serial = 1;
  const mk = (exp: AdopterExperience, home: AdopterHome, specialCare: boolean, space: 1 | 2): AdopterApplicant => ({
    id: `app_${serial++}`,
    name: nameFor(),
    emoji: pick(EMOJIS),
    experience: exp,
    home,
    specialCare,
    space,
  });
  // The one applicant who fits every need.
  const good = mk(
    pick(allowedExp),
    pick(allowedHomes),
    needs.specialCare ? true : rng() < 0.35,
    needs.pair ? 2 : rng() < 0.5 ? 1 : 2,
  );
  // Ways an applicant can miss this bird's needs.
  const failModes: Array<'specialCare' | 'experience' | 'home' | 'space'> = [];
  if (needs.specialCare) failModes.push('specialCare');
  if (needs.minExperience !== 'first') failModes.push('experience');
  if (needs.home !== 'any') failModes.push('home');
  if (needs.pair) failModes.push('space');
  const others: AdopterApplicant[] = [];
  const offset = Math.floor(rng() * Math.max(1, failModes.length));
  for (let i = 0; i < 2; i++) {
    if (failModes.length === 0) {
      // Easy-going bird: other kind people apply too, so more than one applicant may fit.
      others.push(mk(pick(exps), pick(homes), rng() < 0.35, rng() < 0.5 ? 1 : 2));
      continue;
    }
    const mode = failModes[(offset + i) % failModes.length];
    let exp = pick(allowedExp);
    let home = pick(allowedHomes);
    let specialCare = needs.specialCare ? true : rng() < 0.35;
    let space: 1 | 2 = needs.pair ? 2 : rng() < 0.5 ? 1 : 2;
    if (mode === 'specialCare') specialCare = false;
    else if (mode === 'experience') exp = needs.minExperience === 'expert' ? (rng() < 0.5 ? 'first' : 'some') : 'first';
    else if (mode === 'home') home = needs.home === 'roomy' ? 'flat' : needs.home === 'quiet' ? 'loft' : needs.home === 'house' ? (rng() < 0.5 ? 'flat' : 'loft') : 'loft';
    else space = 1;
    others.push(mk(exp, home, specialCare, space));
  }
  // Shuffle so the right match is not always first.
  const list = [good, ...others];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
