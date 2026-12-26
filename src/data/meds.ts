import type { AilmentId, Pigeon } from '../state/types';
import { BALANCE } from './balance';

/**
 * Med Cabinet catalogue (v1.2 Ailments, Injuries & Med Cabinet system).
 * - Every bottle is a generic, stylized game item. No real brands, no real drug names, no mg/kg doses.
 * - Each bottle is colorblind-safe: a distinct silhouette keyword + emoji + color + short label.
 * - Each purchased bottle adds MED_BOTTLE_CHARGES charges. A charge is spent only on a CORRECT pick.
 * - Wrong picks cost zero charges and zero Health, cost 5 Happiness, and give a teaching clue.
 */
export type MedId =
  | 'care_ointment'
  | 'basic_vet_wrap'
  | 'glucose_vitamins'
  | 'anti_canker_drops'
  | 'broad_spectrum_mix'
  | 'anti_cocci_drops'
  | 'antifungal_crop_drops'
  | 'mite_mist'
  | 'anti_worm_drops';

export interface MedDef {
  id: MedId;
  name: string;
  emoji: string;
  /** Colorblind-safe silhouette family (drives the CSS bottle shape). */
  silhouette: 'tube' | 'roll' | 'dropper' | 'mix' | 'dropper_square' | 'dropper_round' | 'spray' | 'dropper_tall';
  color: string;
  /** 1-line symptom tag shown on the shelf card. */
  symptomTag: string;
  blurb: string;
  price: number;
  charges: number;
  wave: 1 | 2;
}

export const MED_BOTTLE_CHARGES = 5;

export const MED_IDS: MedId[] = [
  'basic_vet_wrap',
  'care_ointment',
  'glucose_vitamins',
  'anti_canker_drops',
  'broad_spectrum_mix',
  'anti_cocci_drops',
  'antifungal_crop_drops',
  'mite_mist',
  'anti_worm_drops',
];

export const MEDS: Record<MedId, MedDef> = {
  basic_vet_wrap: {
    id: 'basic_vet_wrap',
    name: 'Basic Vet Wrap',
    emoji: '🩹',
    silhouette: 'roll',
    color: '#7cc7b2',
    symptomTag: 'Broken wing, broken foot or leg, or a wrapped scrape.',
    blurb: 'Self-gripping bandage roll. Holds a splint or pad gently in place. Patterned wraps look pretty and work the same.',
    price: 15,
    charges: MED_BOTTLE_CHARGES,
    wave: 1,
  },
  care_ointment: {
    id: 'care_ointment',
    name: 'Care Ointment',
    emoji: '🧴',
    silhouette: 'tube',
    color: '#ffd166',
    symptomTag: 'Shallow pink or amber scrape on the skin (open wound).',
    blurb: 'Keeps a shallow scrape clean and calm before the soft pad and wrap go on.',
    price: 20,
    charges: MED_BOTTLE_CHARGES,
    wave: 1,
  },
  glucose_vitamins: {
    id: 'glucose_vitamins',
    name: 'Glucose + Vitamins',
    emoji: '🍯',
    silhouette: 'dropper',
    color: '#ffb347',
    symptomTag: 'Safe for every bird. Boosts recovery and supports wobbly birds.',
    blurb: 'A gentle energy and vitamin boost. Shaves 15% off one recovery timer. Supports PMV care, but it does not cure PMV.',
    price: 20,
    charges: MED_BOTTLE_CHARGES,
    wave: 1,
  },
  anti_canker_drops: {
    id: 'anti_canker_drops',
    name: 'Anti-Canker Drops',
    emoji: '💊',
    silhouette: 'dropper',
    color: '#c9b8f0',
    symptomTag: 'Yellow plaque inside the beak, puffed cheeks, dropped seed (canker).',
    blurb: 'Stylized vet drops for canker. Mix one dose into fresh treated water at each timed check-in.',
    price: 35,
    charges: MED_BOTTLE_CHARGES,
    wave: 1,
  },
  broad_spectrum_mix: {
    id: 'broad_spectrum_mix',
    name: 'Broad-Spectrum Mix',
    emoji: '🧴',
    silhouette: 'mix',
    color: '#9ecbe8',
    symptomTag: 'Fluffed ball, watery eyes, sneeze or wheeze (respiratory infection).',
    blurb: 'Stylized antibiotic mix for bacterial breathing trouble. Will not help yeast or viruses.',
    price: 35,
    charges: MED_BOTTLE_CHARGES,
    wave: 1,
  },
  anti_cocci_drops: {
    id: 'anti_cocci_drops',
    name: 'Anti-Cocci Drops',
    emoji: '💧',
    silhouette: 'dropper_square',
    color: '#f4a26b',
    symptomTag: 'Lethargic fluff, ruffled vent, messy tray (coccidiosis).',
    blurb: 'Stylized drops for coccidiosis. Mix into fresh treated water at each timed check-in and scrub the tray with diluted vinegar.',
    price: 35,
    charges: MED_BOTTLE_CHARGES,
    wave: 1,
  },
  antifungal_crop_drops: {
    id: 'antifungal_crop_drops',
    name: 'Antifungal Crop Drops',
    emoji: '🧪',
    silhouette: 'dropper_round',
    color: '#b7e28a',
    symptomTag: 'Puffy slow crop, head shake, sour smell (sour crop / yeast).',
    blurb: 'Stylized antifungal drops for yeast in the crop. Not contagious. Antibiotics can make yeast worse.',
    price: 40,
    charges: MED_BOTTLE_CHARGES,
    wave: 1,
  },
  mite_mist: {
    id: 'mite_mist',
    name: 'Mite Mist',
    emoji: '🌫️',
    silhouette: 'spray',
    color: '#a7d8a0',
    symptomTag: 'Frequent scratching, ruffled feathers, tiny hopping specks (feather mites).',
    blurb: 'A fine feather mist for mites and flat flies. Part the feathers and mist each speck.',
    price: 35,
    charges: MED_BOTTLE_CHARGES,
    wave: 2,
  },
  anti_worm_drops: {
    id: 'anti_worm_drops',
    name: 'Anti-Worm Drops',
    emoji: '🌀',
    silhouette: 'dropper_tall',
    color: '#d8c29a',
    symptomTag: 'Light weight, nonstop hungry pecking, pale-tan coil specks in the tray (internal worms).',
    blurb: 'Stylized worm drops in a tall rounded-cap bottle. Give the first gentle oral dose, then mix into fresh treated water for 2 refreshes and scrub the tray with diluted vinegar.',
    price: 35,
    charges: MED_BOTTLE_CHARGES,
    wave: 1,
  },
};

/** The bottle that matches each case. Injuries wrap with Basic Vet Wrap (Open Wound first needs Care Ointment). */
export const AILMENT_MED: Partial<Record<AilmentId, MedId>> = {
  wing_injury: 'basic_vet_wrap',
  leg_injury: 'basic_vet_wrap',
  open_wound: 'care_ointment',
  canker: 'anti_canker_drops',
  respiratory_infection: 'broad_spectrum_mix',
  respiratory_fluffed: 'broad_spectrum_mix',
  coccidiosis: 'anti_cocci_drops',
  sour_crop: 'antifungal_crop_drops',
  feather_mites: 'mite_mist',
  pmv_wobble: 'glucose_vitamins',
  internal_worms: 'anti_worm_drops',
};

/** Cases that run a 3-stage medicated-water course (quarantine tote embedded bowl). */
export const WATER_COURSE_AILMENTS: AilmentId[] = ['canker', 'respiratory_infection', 'respiratory_fluffed', 'coccidiosis', 'internal_worms'];
export const WATER_STAGES = 3;

/** v1.12: treated-water stages per illness (internal_worms = 2, everything else = 3). */
export function waterCourseStages(ailment: AilmentId): number {
  if (ailment === 'internal_worms') return BALANCE.WORMS.waterStages;
  return WATER_STAGES;
}

export function isMedId(x: unknown): x is MedId {
  return typeof x === 'string' && (MED_IDS as string[]).includes(x);
}

export function medForAilment(ailment: AilmentId): MedId | null {
  return AILMENT_MED[ailment] ?? null;
}

/** Illness cases that gate recovery behind a Med Cabinet match. Injuries wrap with Basic Vet Wrap (always owned). */
export const MED_CABINET_AILMENTS: AilmentId[] = [
  'canker',
  'respiratory_infection',
  'respiratory_fluffed',
  'coccidiosis',
  'sour_crop',
  'feather_mites',
  'pmv_wobble',
  'internal_worms',
];
export function requiredMedFor(ailment: AilmentId): MedId | null {
  return MED_CABINET_AILMENTS.includes(ailment) ? medForAilment(ailment) : null;
}

export function isWaterCourseAilment(ailment: AilmentId): boolean {
  return WATER_COURSE_AILMENTS.includes(ailment);
}

export function emptyMedCharges(): Record<MedId, number> {
  const out = {} as Record<MedId, number>;
  for (const id of MED_IDS) out[id] = 0;
  return out;
}

/** Cozy wrong-med teaching cards. Never deduct a charge or Health. */
export function wrongMedClue(ailment: AilmentId, picked: MedId): string {
  if (AILMENT_MED[ailment] === picked) return '';
  if (picked === 'mite_mist') {
    return 'Mite Mist only treats feather mites. If they are already treated, pick the bottle for the main signs.';
  }
  if (picked === 'broad_spectrum_mix' && ailment === 'sour_crop') {
    return 'Antibiotics don\'t fight yeast and can make it worse—try Antifungal Crop Drops!';
  }
  if (picked === 'broad_spectrum_mix' && ailment === 'pmv_wobble') {
    return 'Viruses don\'t respond to antibiotics—switch to Glucose + Vitamins, warmth & rest!';
  }
  if (picked === 'broad_spectrum_mix' && ailment === 'internal_worms') {
    return 'Antibiotics don\'t clear worms—pick Anti-Worm Drops and scrub the tray!';
  }
  if (picked === 'anti_canker_drops' && ailment === 'internal_worms') {
    return 'No yellow beak plaque—those coil specks point to worms!';
  }
  if (picked === 'anti_canker_drops' && ailment !== 'canker') {
    return 'No yellow plaque inside the beak—Anti-Canker Drops won\'t fight this!';
  }
  if (picked === 'anti_worm_drops' && ailment !== 'internal_worms') {
    return 'No coil specks or light-weight worm signs here—Anti-Worm Drops are only for worms.';
  }
  if (picked === 'antifungal_crop_drops' && ailment !== 'sour_crop') {
    return 'No sour, puffy crop here—Antifungal Crop Drops are only for yeast in the crop.';
  }
  if (picked === 'anti_cocci_drops' && ailment !== 'coccidiosis') {
    return 'No messy-tray coccidiosis signs here—Anti-Cocci Drops won\'t help this case.';
  }
  if (picked === 'glucose_vitamins') return '';
  return `${MEDS[picked].name} does not match these signs. Look at the bottle\'s symptom tag and try again.`;
}

export const MED_DISCLAIMER =
  'Cartoon medicine only. Real birds need an avian vet or licensed rehabber to pick and dose medicine. Never give human medicine to a bird, and never share medicine between birds.';

/**
 * v1.5: feather-mite note for the diagnostic (Rotate & inspect) step.
 * Every wild rescue carries mites, so the player sees them before choosing the main diagnosis.
 */
export function wildMiteNote(bird: Pick<Pigeon, 'needsMiteTreatment' | 'miteMedGiven'>): string {
  if (bird.needsMiteTreatment !== true || bird.miteMedGiven === true) return '';
  return `🕷️ Feather mites: every wild pigeon carries feather mites. Find the main diagnosis below, then add ${MEDS.mite_mist.emoji} ${MEDS.mite_mist.name} on the Med Cabinet step.`;
}

/**
 * v1.5: after a correct Med Cabinet pick, which bottle stays as the main-ailment pick?
 * Mite Mist as a wild-bird co-treatment never replaces the main-ailment bottle.
 */
export function mainMedPickAfter(prev: MedId | null, picked: MedId, neededMed: MedId | null): MedId | null {
  if (!neededMed) return picked;
  if (picked === neededMed) return picked;
  return prev;
}

/**
 * v1.6: local calendar day key (YYYY-MM-DD). The free Clinic Sample Dose resets on this key,
 * so "one free dose per bottle per day" follows the player's own clock, not a 24h timer.
 */
export function localDayKey(ms: number): string {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
