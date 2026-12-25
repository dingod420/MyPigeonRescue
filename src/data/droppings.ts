import { BALANCE } from './balance';
import type { AilmentId, DroppingTypeId, Pigeon, RoomState } from '../state/types';

/**
 * v1.12: Stylized Droppings ("Poo") Identification.
 * - All diagrams are abstract, cel-shaded shapes (rounded blobs, rings, coils, seed ovals, ripples).
 * - Zero photorealism, zero wriggling parasites, zero graphic blood.
 * - Colorblind-safe: every card pairs its color with a distinct shapeTag + shape glyph + icon + short label.
 */

export const DROPPING_IDS: DroppingTypeId[] = [
  'healthy_firm',
  'bright_emerald_starved',
  'foamy_yellow_mustard',
  'loose_rust_reddish',
  'stringy_coil_specks',
  'excess_watery_clear',
  'undigested_whole_seed',
];

export interface DroppingDef {
  id: DroppingTypeId;
  /** Card label (short, shown next to the diagram). */
  label: string;
  /** Distinct overlay icon key (paired with a glyph in the UI). */
  iconId: string;
  /** Distinct silhouette badge tag (paired with a glyph in the UI). */
  shapeTag: string;
  /** Main abstract diagram color. */
  color: string;
  /** Secondary accent color (cap, bubbles, coils, seeds). */
  accent: string;
  /** One-line meaning shown under the label. */
  meaning: string;
  /** Field Guide blurb for the quick chart. */
  guideBlurb: string;
  /** Ailments this clue may hint at (first one is the teaching hint). */
  linkedAilments: AilmentId[];
  /** True for the healthy baseline card. */
  normal: boolean;
}

export const DROPPINGS: Record<DroppingTypeId, DroppingDef> = {
  healthy_firm: {
    id: 'healthy_firm',
    label: 'Healthy & Firm',
    iconId: 'check',
    shapeTag: 'swirl-cream',
    color: '#8a9a7b',
    accent: '#fff3d6',
    meaning: 'Healthy baseline — digestion normal. Sweeping awards +3 RP.',
    guideBlurb: 'Tidy olive-slate swirl with a cream cap. A healthy baseline dropping: digestion is normal.',
    linkedAilments: [],
    normal: true,
  },
  bright_emerald_starved: {
    id: 'bright_emerald_starved',
    label: 'Emerald Ring',
    iconId: 'empty-bowl',
    shapeTag: 'ring-halo',
    color: '#2fbf71',
    accent: '#d9f3f7',
    meaning: 'Hunger / exhaustion / low intake — check bowls and offer food.',
    guideBlurb: 'Small bright emerald ring inside a watery halo. Hunger, exhaustion or low intake: empty bowls, tired city arrivals, or a tame bird who never learned to forage.',
    linkedAilments: ['event_release_domestic', 'event_painted'],
    normal: false,
  },
  foamy_yellow_mustard: {
    id: 'foamy_yellow_mustard',
    label: 'Mustard Foam',
    iconId: 'bubble',
    shapeTag: 'bubble-puddle',
    color: '#e0a521',
    accent: '#fff3d6',
    meaning: 'Check beak & crop — hints at canker or sour crop.',
    guideBlurb: 'Bubbly mustard-amber puddle with bubble rings. Check the beak for pale plaque and the crop for puffiness: hints at canker or sour crop.',
    linkedAilments: ['canker', 'sour_crop'],
    normal: false,
  },
  loose_rust_reddish: {
    id: 'loose_rust_reddish',
    label: 'Rust Splat',
    iconId: 'alert-drop',
    shapeTag: 'loose-splat',
    color: '#b5562f',
    accent: '#ffd166',
    meaning: 'Check vent & tray hygiene — hints at coccidiosis. Scrub the tray.',
    guideBlurb: 'Loose terracotta-rust splat with a droplet alert badge (stylized rust-brown, never graphic). Check the vent and tray hygiene: hints at coccidiosis. Scrub the tray with diluted white vinegar.',
    linkedAilments: ['coccidiosis'],
    normal: false,
  },
  stringy_coil_specks: {
    id: 'stringy_coil_specks',
    label: 'Coil Specks',
    iconId: 'coil',
    shapeTag: 'disc-coils',
    color: '#d8c29a',
    accent: '#8a6b3f',
    meaning: 'Check weight & meds — hints at internal worms (Anti-Worm Drops).',
    guideBlurb: 'Pale-tan disc dotted with tiny curved coil dashes (abstract marks only). Check weight and meds: hints at internal worms — pick Anti-Worm Drops and scrub the tray.',
    linkedAilments: ['internal_worms'],
    normal: false,
  },
  excess_watery_clear: {
    id: 'excess_watery_clear',
    label: 'Clear Puddle',
    iconId: 'water-wave',
    shapeTag: 'ripple-puddle',
    color: '#56b8e6',
    accent: '#e8f8ff',
    meaning: 'Excess water / stress / vet red flag — watch for wobble.',
    guideBlurb: 'Wide sky-blue translucent puddle with ripple lines. Excess water, mild stress or hydration imbalance: keep a close eye out for a Wave 2 PMV wobble.',
    linkedAilments: ['pmv_wobble'],
    normal: false,
  },
  undigested_whole_seed: {
    id: 'undigested_whole_seed',
    label: 'Whole Seed',
    iconId: 'seed',
    shapeTag: 'seeded-disc',
    color: '#c9a35e',
    accent: '#fff1c9',
    meaning: 'Digestion / grit / crop check — hints at sour crop or crop blockage.',
    guideBlurb: 'Disc dotted with oval seed shapes. Digestion, grit or crop check: hints at sour crop or crop blockage. Offer a soft bowl and easy-to-digest seed.',
    linkedAilments: ['sour_crop', 'crop_blockage'],
    normal: false,
  },
};

/** Distinct shape badge glyphs (never rely on color alone). */
export const DROPPING_SHAPE_GLYPHS: Record<string, string> = {
  'swirl-cream': '◉',
  'ring-halo': '◎',
  'bubble-puddle': '✺',
  'loose-splat': '✸',
  'disc-coils': '≋',
  'ripple-puddle': '≈',
  'seeded-disc': '⬭',
};

/** Distinct overlay icon glyphs (paired with the iconId key). */
export const DROPPING_ICON_GLYPHS: Record<string, string> = {
  check: '✓',
  'empty-bowl': '🥣',
  bubble: '🫧',
  'alert-drop': '❗',
  coil: '🌀',
  'water-wave': '💦',
  seed: '🌾',
};

/** Neutral tidy-sweep marker used when Show Floor Droppings is OFF. */
export const TIDY_SWEEP_MARKER = {
  iconId: 'sparkle-towel',
  shapeTag: 'tidy-cloth',
  label: 'Tidy sweep spot',
  glyph: '✦',
  color: '#f2ead8',
} as const;

export function isDroppingTypeId(x: unknown): x is DroppingTypeId {
  return typeof x === 'string' && (DROPPING_IDS as string[]).includes(x);
}

export function droppingFor(typeId: DroppingTypeId): DroppingDef {
  return DROPPINGS[typeId] ?? DROPPINGS.healthy_firm;
}

export function isAbnormalDropping(typeId: DroppingTypeId | null | undefined): boolean {
  return !!typeId && !DROPPINGS[typeId].normal;
}

export interface DroppingContext {
  /** No clean seed bowl holds food. */
  seedEmpty: boolean;
  /** No clean water bowl holds water. */
  waterEmpty: boolean;
}

/** Read bowl state for the room a bird is in. */
export function roomDroppingContext(room: RoomState | undefined): DroppingContext {
  const threshold = BALANCE.DROPPINGS.emptyBowlFillThreshold;
  const seed = room?.bowls.filter((b) => b.kind === 'seed' && !b.flagged) ?? [];
  const water = room?.bowls.filter((b) => b.kind === 'water' && !b.flagged) ?? [];
  return {
    seedEmpty: seed.length === 0 || seed.every((b) => b.fill <= threshold),
    waterEmpty: water.length === 0 || water.every((b) => b.fill <= threshold),
  };
}

/**
 * Resolve the stylized dropping clue a bird would produce right now.
 * Order: event-release hunger cue -> active ailment cue -> empty bowls (hunger/stress) -> healthy baseline.
 */
export function droppingTypeForBird(
  bird: Pick<Pigeon, 'ailment' | 'origin'>,
  ctx: DroppingContext,
  ailmentCues?: Partial<Record<AilmentId, DroppingTypeId>>,
): DroppingTypeId {
  if (bird.ailment === 'event_release_domestic' || bird.ailment === 'event_painted' || bird.origin === 'event_release') return 'bright_emerald_starved';
  const cue = ailmentCues?.[bird.ailment];
  if (bird.ailment !== 'none' && cue) return cue;
  if (ctx.seedEmpty || ctx.waterEmpty) return 'bright_emerald_starved';
  return 'healthy_firm';
}

/** First linked ailment hint for a dropping clue (null for healthy baseline). */
export function linkedAilmentForDropping(typeId: DroppingTypeId): AilmentId | null {
  if (DROPPINGS[typeId].normal) return null;
  return DROPPINGS[typeId].linkedAilments[0] ?? null;
}

/** Ailments hinted at by a clue card (for highlighting in the Diagnosis Picker). */
export function suspectedAilmentsForDropping(typeId: DroppingTypeId): AilmentId[] {
  return [...DROPPINGS[typeId].linkedAilments];
}

/** Build the 3-card Compare Strip: the true type plus 2 seeded distractors, shuffled with the seeded rng. */
export function trayCompareOptions(trueType: DroppingTypeId, rng: () => number): DroppingTypeId[] {
  const pool = DROPPING_IDS.filter((id) => id !== trueType);
  const picked: DroppingTypeId[] = [trueType];
  const distractorCount = Math.max(0, Math.min(BALANCE.DROPPINGS.distractorCount, pool.length));
  for (let i = 0; i < distractorCount; i++) {
    const idx = Math.floor(rng() * pool.length) % pool.length;
    picked.push(pool.splice(idx, 1)[0]);
  }
  // Fisher-Yates shuffle with the seeded rng.
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1);
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  return picked;
}

/** Gentle wrong-pick hint pointing to the shape/icon, with zero penalty. */
export function dropMatchHint(trueType: DroppingTypeId): string {
  const def = DROPPINGS[trueType];
  switch (trueType) {
    case 'healthy_firm':
      return 'Look for the tidy olive swirl with a cream cap — try Healthy & Firm!';
    case 'bright_emerald_starved':
      return 'Look for the small emerald ring inside a watery halo — try Emerald Ring!';
    case 'foamy_yellow_mustard':
      return 'Look for the bubbles on the mustard puddle — try Mustard Foam!';
    case 'loose_rust_reddish':
      return 'Look for the loose rust-brown splat with the alert drop — try Rust Splat!';
    case 'stringy_coil_specks':
      return 'Look for the curved coil dashes — try Stringy Coil Specks!';
    case 'excess_watery_clear':
      return 'Look for the wide clear puddle with ripple lines — try Clear Puddle!';
    case 'undigested_whole_seed':
      return 'Look for the oval seed shapes on the disc — try Whole Seed!';
    default:
      return `Look for the shape and icon badge — try ${def.label}!`;
  }
}
