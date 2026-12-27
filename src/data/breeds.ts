import type { ActivityId, AttitudeId, BreedFeatureId, FoodId, MorphId } from '../state/types';

export interface MorphDef {
  id: MorphId;
  name: string;
  blurb: string;
  fancy: boolean;
  base: string;
  wing: string;
  bar: string;
  neck: string;
  accent: string;
  weight: [number, number];
  breedAddon?: 'fantail' | 'jacobin' | 'frillback' | 'lahore' | 'archangel';
  feature?: BreedFeatureId; // v1.4 modular 3D trait for fancy breeds
  originClass?: 'wild' | 'domestic' | 'fancy';
  rarity: 'common' | 'uncommon' | 'rare' | 'fancy';
}

export const MORPHS: Record<MorphId, MorphDef> = {
  blue_bar: {
    id: 'blue_bar', name: 'Blue Bar', blurb: 'Classic soft slate-blue with twin dark wing bars.',
    fancy: false, base: '#8ca0b8', wing: '#a9b9cd', bar: '#48576d', neck: '#5fbfae', accent: '#f6b6a8',
    weight: [330, 400], rarity: 'common',
  },
  checker: {
    id: 'checker', name: 'Checker', blurb: 'Lively checkered wings like a tiny city map.',
    fancy: false, base: '#8b9bb0', wing: '#c5cbd4', bar: '#3c4859', neck: '#65c7b2', accent: '#f3b7a8',
    weight: [320, 395], rarity: 'common',
  },
  t_pattern: {
    id: 't_pattern', name: 'T-Pattern', blurb: 'Bold dark T-shaped bars across the shield.',
    fancy: false, base: '#8ea2b9', wing: '#b9c5d4', bar: '#3d4c61', neck: '#5bbca6', accent: '#f4b2a2',
    weight: [325, 400], rarity: 'common',
  },
  red_bar: {
    id: 'red_bar', name: 'Red Bar', blurb: 'Warm cinnamon-red bars on a soft gray coat.',
    fancy: false, base: '#b3998f', wing: '#d0b3a5', bar: '#9a4d45', neck: '#71c4a7', accent: '#f7b79d',
    weight: [315, 390], rarity: 'uncommon',
  },
  grizzle: {
    id: 'grizzle', name: 'Grizzle', blurb: 'Sprinkled salt-and-pepper feathers with extra character.',
    fancy: false, base: '#97a1ae', wing: '#c3c9d0', bar: '#4f5a6b', neck: '#66c3a8', accent: '#f1b3a4',
    weight: [320, 395], rarity: 'uncommon',
  },
  pied: {
    id: 'pied', name: 'Pied', blurb: 'Playful white patches splashed over a classic coat.',
    fancy: false, base: '#ece6db', wing: '#b3c0d0', bar: '#536277', neck: '#77cbb6', accent: '#f4b7a9',
    weight: [310, 390], rarity: 'uncommon',
  },
  ash_red: {
    id: 'ash_red', name: 'Ash Red', blurb: 'Dusty rose-red with a soft lavender sheen.',
    fancy: false, base: '#bca2a3', wing: '#d4bdc1', bar: '#844d5b', neck: '#a4cbb7', accent: '#f3bba9',
    weight: [310, 385], rarity: 'uncommon',
  },
  solid_white: {
    id: 'solid_white', name: 'Solid White', blurb: 'Cloud-white feathers and a sweet peach cere.',
    fancy: false, base: '#f6f1e8', wing: '#fffaf0', bar: '#e5ded2', neck: '#d9efe7', accent: '#f7bda9',
    weight: [300, 380], rarity: 'uncommon',
  },
  fantail: {
    id: 'fantail', name: 'Fantail', blurb: 'A fancy showbird with a grand fanned tail.',
    fancy: true, base: '#f1e8da', wing: '#fbf6ee', bar: '#c7b9a8', neck: '#e6d7c8', accent: '#f5b3a4',
    weight: [340, 420], breedAddon: 'fantail', rarity: 'fancy',
  },
  jacobin: {
    id: 'jacobin', name: 'Jacobin', blurb: 'A hooded gentle soul with a fluffy neck ruff.',
    fancy: true, base: '#f4efe7', wing: '#fdfaf4', bar: '#b7abb9', neck: '#e8dfef', accent: '#f4b6b8',
    weight: [300, 365], breedAddon: 'jacobin', rarity: 'fancy',
  },
  frillback: {
    id: 'frillback', name: 'Frillback', blurb: 'Curly wing frills like little feather clouds.',
    fancy: true, base: '#efe4d2', wing: '#fbf4e6', bar: '#c1aa8b', neck: '#d9c8b7', accent: '#f5b39f',
    weight: [330, 405], breedAddon: 'frillback', rarity: 'fancy',
  },
  lahore: {
    id: 'lahore', name: 'Lahore', blurb: 'A plump, stately fancy pigeon with a full chest.',
    fancy: true, base: '#e8d9c9', wing: '#f6eee0', bar: '#3e4149', neck: '#9fc9b7', accent: '#f3b09c',
    weight: [360, 420], breedAddon: 'lahore', rarity: 'fancy',
  },
  archangel: {
    id: 'archangel', name: 'Archangel', blurb: 'A gleaming crest and metallic bronze sheen.',
    fancy: true, base: '#7f7c84', wing: '#a89873', bar: '#c8a354', neck: '#6ab89f', accent: '#f2b19c',
    weight: [300, 370], breedAddon: 'archangel', rarity: 'fancy',
  },
  // ---- Wave 2 (v1.1): extra wild morph accents + rare fancy breed roster ----
  lavender_bar: {
    id: 'lavender_bar', name: 'Lavender Bar', blurb: 'Soft dusty-lavender coat with slate wing bars.',
    fancy: false, base: '#b9b3d0', wing: '#d0cbe3', bar: '#6b6390', neck: '#9fd6c0', accent: '#f6b6a8',
    weight: [310, 385], rarity: 'rare',
  },
  bronze_check: {
    id: 'bronze_check', name: 'Bronze Checker', blurb: 'Warm bronze checkers shimmering over a cocoa coat.',
    fancy: false, base: '#a68a6f', wing: '#d6bfa0', bar: '#6d4b30', neck: '#7fd0b0', accent: '#f4b29c',
    weight: [320, 395], rarity: 'rare',
  },
  king: {
    id: 'king', name: 'King', blurb: 'A tall, proud fancy pigeon with a full chest and bold bars.',
    fancy: true, base: '#8b93a3', wing: '#c6ccd6', bar: '#2f3644', neck: '#5fbfae', accent: '#f3b2a4',
    weight: [350, 420], breedAddon: 'lahore', rarity: 'fancy',
  },
  oriental_frill: {
    id: 'oriental_frill', name: 'Oriental Frill', blurb: 'A frilly-winged showbird with a soft little hood and muffs.',
    fancy: true, base: '#f0e9df', wing: '#fbf7ef', bar: '#a8988f', neck: '#d8cfc6', accent: '#f4b4ab',
    weight: [310, 380], breedAddon: 'frillback', feature: 'satinette_lace', originClass: 'fancy', rarity: 'fancy',
  },
  // ---- v1.4 breed roster ----
  spread_black: {
    id: 'spread_black', name: 'Spread Black', blurb: 'Sleek charcoal coat with vivid emerald-violet neck shimmer. Rare wild city morph.',
    fancy: false, base: '#3d4049', wing: '#4c505c', bar: '#25262c', neck: '#4fd19a', accent: '#f2b3a4',
    weight: [320, 400], originClass: 'wild', rarity: 'rare',
  },
  brown_bar: {
    id: 'brown_bar', name: 'Brown Bar', blurb: 'Warm milk-chocolate coat with a soft bronze neck sheen. Rare recessive city morph.',
    fancy: false, base: '#8f6a4e', wing: '#a98262', bar: '#553a28', neck: '#d0a06a', accent: '#f3b7a2',
    weight: [320, 395], originClass: 'wild', rarity: 'rare',
  },
  dilute_silver: {
    id: 'dilute_silver', name: 'Dilute Silver', blurb: 'Pastel pearl-gray coat that glows under Arcade Midday light.',
    fancy: false, base: '#cfd3dd', wing: '#e4e6ee', bar: '#98a0b3', neck: '#b6dccb', accent: '#f6bda9',
    weight: [310, 385], originClass: 'wild', rarity: 'rare',
  },
  almond: {
    id: 'almond', name: 'Almond', blurb: 'Golden-apricot coat dappled with tiny espresso flecks. A classic recessive hatch surprise.',
    fancy: false, base: '#e6b87c', wing: '#f2d2a4', bar: '#6b4a36', neck: '#f0d09a', accent: '#f4b39b',
    weight: [315, 390], originClass: 'wild', rarity: 'rare',
  },
  golden_winged: {
    id: 'golden_winged', name: 'Golden-Winged Opal Piebald', blurb: 'Pastel lavender-gray wings with shimmering cream-gold lacing. A super-rare sighting.',
    fancy: false, base: '#b8b2cc', wing: '#e8d9a8', bar: '#c9a35a', neck: '#bfd9c8', accent: '#f6bfa6',
    weight: [300, 375], originClass: 'wild', rarity: 'rare',
  },
  mosaic: {
    id: 'mosaic', name: 'Mosaic Chimera', blurb: 'Split-face rarity: one half Blue Bar, the other half Red Bar or Solid White.',
    fancy: false, base: '#9aa3b7', wing: '#d6c6c0', bar: '#4a5568', neck: '#6fc9b2', accent: '#f5b5a3',
    weight: [310, 390], originClass: 'wild', rarity: 'rare',
  },
  ice_pigeon: {
    id: 'ice_pigeon', name: 'Ice Pigeon', blurb: 'Frosty pale powder-blue plumage that looks dusted in snow. Native to Winter Plaza.',
    fancy: false, base: '#dfeaf2', wing: '#f1f7fb', bar: '#a9c4d8', neck: '#cfe4ee', accent: '#f4b9ae',
    weight: [315, 390], originClass: 'wild', rarity: 'rare',
  },
  harlequin: {
    id: 'harlequin', name: 'Harlequin Cross', blurb: 'Iridescent dark coat dotted with crisp pearly snowdrop spots across the wings.',
    fancy: false, base: '#3f4959', wing: '#566173', bar: '#f1eee8', neck: '#66d0b4', accent: '#f3b6a8',
    weight: [315, 390], originClass: 'wild', rarity: 'rare',
  },
  homer: {
    id: 'homer', name: 'Homing Pigeon', blurb: 'Lean, athletic and banded. Found exhausted after getting lost during a race — rescued here, never raced. Bonds fast once rested.',
    fancy: false, base: '#8a9ab1', wing: '#b0bccb', bar: '#3c4a5f', neck: '#63c7b0', accent: '#f5b3a4',
    weight: [350, 420], originClass: 'domestic', rarity: 'uncommon',
  },
  release_dove: {
    id: 'release_dove', name: 'Release Dove', blurb: 'A lost pure-white pigeon from an event release, with zero fear of hands. A true urban rescue case.',
    fancy: false, base: '#f7f3ec', wing: '#fffdf7', bar: '#e4dccf', neck: '#e2efe9', accent: '#f4b6ab',
    weight: [360, 430], originClass: 'domestic', rarity: 'uncommon',
  },
  runt: {
    id: 'runt', name: 'Giant Runt', blurb: 'A round, chunky bowling-ball of a pigeon. Sticks to floor beds and low padded ramps.',
    fancy: true, base: '#95a0b1', wing: '#bfc7d2', bar: '#35404f', neck: '#62c3ad', accent: '#f4b2a2',
    weight: [420, 500], breedAddon: 'lahore', feature: 'lahore_chest', originClass: 'domestic', rarity: 'uncommon',
  },
  roller: {
    id: 'roller', name: 'Birmingham Roller', blurb: 'Compact parlor tumbler that drops a goofy celebratory flutter-hop across the floor.',
    fancy: true, base: '#b7a796', wing: '#d8cabb', bar: '#5d4a3c', neck: '#7fcdb1', accent: '#f4b7a3',
    weight: [290, 350], breedAddon: 'fantail', feature: 'modena_tail', originClass: 'domestic', rarity: 'uncommon',
  },
  old_german_owl: {
    id: 'old_german_owl', name: 'Old German Owl', blurb: 'Tiny dainty beak, throat rosette frill and crisp two-tone wing shields. Loves mutual preening.',
    fancy: true, base: '#b9b8c0', wing: '#7e8391', bar: '#41465a', neck: '#d9d3df', accent: '#f3b4ad',
    weight: [290, 350], breedAddon: 'jacobin', feature: 'owl_frill', originClass: 'fancy', rarity: 'fancy',
  },
  pouter: {
    id: 'pouter', name: 'Brunner Pouter', blurb: 'Upright stilt posture and an inflatable round neck balloon. Puffs up while bowing to mates.',
    fancy: true, base: '#e9e1d4', wing: '#faf4e9', bar: '#4d5160', neck: '#f0e8dc', accent: '#f3b2a0',
    weight: [340, 420], breedAddon: 'lahore', feature: 'pouter_crop', originClass: 'fancy', rarity: 'fancy',
  },
  trumpeter: {
    id: 'trumpeter', name: 'Bokhara Trumpeter', blurb: 'Huge rounded head crest and oversized fluffy foot slippers. Waddly walk, deep soft coos.',
    fancy: true, base: '#f1ece3', wing: '#fffcfa', bar: '#a59a90', neck: '#e9e0d4', accent: '#f4b5aa',
    weight: [330, 410], breedAddon: 'jacobin', feature: 'trumpeter_muffs', originClass: 'fancy', rarity: 'fancy',
  },
  modena: {
    id: 'modena', name: 'Modena', blurb: 'Compact upright ball silhouette with a curved upturned tail and vivid tri-color wing bars.',
    fancy: true, base: '#8e7f74', wing: '#ece4d8', bar: '#2f3440', neck: '#73cdb5', accent: '#f4b09f',
    weight: [320, 390], breedAddon: 'fantail', feature: 'modena_tail', originClass: 'fancy', rarity: 'fancy',
  },
  capuchine: {
    id: 'capuchine', name: 'Capuchine Nun', blurb: 'Sharp high-contrast cap hood and shell crest with clean two-tone feather shields.',
    fancy: true, base: '#f2ede5', wing: '#fbf8f2', bar: '#5c5560', neck: '#e4dbe2', accent: '#f3b4ab',
    weight: [310, 375], breedAddon: 'jacobin', feature: 'capuchine_hood', originClass: 'fancy', rarity: 'fancy',
  },
  silky_fantail: {
    id: 'silky_fantail', name: 'Show-Grade Silky Fantail', blurb: 'Soft, cloud-like ruffled feather edges and a huge silky tail fan. A pampered indoor showbird.',
    fancy: true, base: '#f6efe6', wing: '#fffbf5', bar: '#d2c5b6', neck: '#efe4d8', accent: '#f6b7aa',
    weight: [340, 415], breedAddon: 'fantail', feature: 'silky_fantail', originClass: 'fancy', rarity: 'fancy',
  },
};

/** v1.4: super-rare wild morphs. Rolled in addWildCityBird: 1% Golden-Winged, 0.5% Mosaic, 0.5% Harlequin. */
export const SUPER_RARE_MORPHS: MorphId[] = ['golden_winged', 'mosaic', 'harlequin'];
/** v1.4: rare wild morphs (4% window total). */
export const RARE_WILD_MORPHS: MorphId[] = ['spread_black', 'brown_bar', 'dilute_silver', 'almond'];
/** v1.4: lost banded domestics. Always permanent sanctuary residents. */
export const BANDED_DOMESTIC_MORPHS: MorphId[] = ['homer', 'release_dove', 'runt', 'roller'];
/** v1.4: frozen Winter Plaza native morph. */
export const WINTER_MORPHS: MorphId[] = ['ice_pigeon'];

/** v1.4: modular BreedFeatureId per fancy morph. */
export const MORPH_FEATURES: Partial<Record<MorphId, BreedFeatureId>> = {
  fantail: 'fantail_tail', jacobin: 'jacobin_ruff', frillback: 'frillback_curls', lahore: 'lahore_chest', archangel: 'archangel_crest',
  oriental_frill: 'satinette_lace', runt: 'lahore_chest', roller: 'modena_tail', old_german_owl: 'owl_frill', pouter: 'pouter_crop',
  trumpeter: 'trumpeter_muffs', modena: 'modena_tail', capuchine: 'capuchine_hood', silky_fantail: 'silky_fantail', king: 'lahore_chest',
};
export const BREED_FEATURE_IDS: BreedFeatureId[] = [...new Set(Object.values(MORPH_FEATURES))] as BreedFeatureId[];

export const COMMON_MORPHS: MorphId[] = ['blue_bar', 'checker', 't_pattern', 'red_bar', 'grizzle', 'pied', 'ash_red', 'solid_white'];
export const FANCY_MORPHS: MorphId[] = ['fantail', 'jacobin', 'frillback', 'lahore', 'archangel', 'king', 'oriental_frill', 'old_german_owl', 'pouter', 'trumpeter', 'modena', 'capuchine'];
export const WILD_ACCENT_MORPHS: MorphId[] = ['lavender_bar', 'bronze_check'];
export const RECESSIVE_MORPHS: MorphId[] = ['pied', 'grizzle', 'solid_white', 'ash_red'];

export function morphIsFancy(morph: MorphId): boolean {
  return MORPHS[morph]?.fancy === true;
}

export function rollWeightGrams(morph: MorphId, rng: () => number): number {
  const [min, max] = MORPHS[morph].weight;
  return Math.round(min + rng() * (max - min));
}

export function isRecessiveMorph(morph: MorphId): boolean {
  return RECESSIVE_MORPHS.includes(morph);
}

export interface AttitudeDef {
  id: AttitudeId;
  name: string;
  blurb: string;
  color: string;
  emoji: string;
  cooBase: number; // base pitch in Hz
  cooPitchBias: number;
  sitStillChance: number;
}

export const ATTITUDES: Record<AttitudeId, AttitudeDef> = {
  bold: { id: 'bold', name: 'Bold / Bossy', blurb: 'Claims the highest perch and guards the peanut pile.', color: '#ff8a65', emoji: '😤', cooBase: 275, cooPitchBias: -0.12, sitStillChance: 0.35 },
  chill: { id: 'chill', name: 'Chill / Loafer', blurb: 'Melts into pancake loaves in warm sunbeams.', color: '#7cc7b2', emoji: '😌', cooBase: 245, cooPitchBias: -0.04, sitStillChance: 0.75 },
  goofy: { id: 'goofy', name: 'Goofy / Curious', blurb: 'Sprints to new drops and chases rolling toys.', color: '#ffd166', emoji: '🤪', cooBase: 330, cooPitchBias: 0.12, sitStillChance: 0.25 },
  shy: { id: 'shy', name: 'Shy / Gentle', blurb: 'Hugs hideouts until Trust reaches 35. Huge loyalty payoff.', color: '#c7b5f0', emoji: '🥺', cooBase: 300, cooPitchBias: 0.08, sitStillChance: 0.6 },
  sassy: { id: 'sassy', name: 'Sassy / Vocal', blurb: 'Bows, spins, and gives loud attitude-pitched coos.', color: '#ff9dbb', emoji: '💅', cooBase: 365, cooPitchBias: 0.2, sitStillChance: 0.3 },
  homebody: { id: 'homebody', name: 'Homebody / Nester', blurb: 'Obsessed with twig bundles and cubbies. Boosts nest rate.', color: '#e3a76f', emoji: '🪹', cooBase: 260, cooPitchBias: -0.06, sitStillChance: 0.5 },
};

export const ATTITUDE_IDS: AttitudeId[] = ['bold', 'chill', 'goofy', 'shy', 'sassy', 'homebody'];

export interface ActivityDef {
  id: ActivityId;
  name: string;
  blurb: string;
  emoji: string;
  elevated: boolean;
}

export const ACTIVITIES: Record<ActivityId, ActivityDef> = {
  splash: { id: 'splash', name: 'Splash Fiend', blurb: 'Loves baths, fountains and splash trays.', emoji: '💦', elevated: false },
  nest: { id: 'nest', name: 'Nest Builder', blurb: 'Collects twigs for cozy hideout nests.', emoji: '🪺', elevated: false },
  forage: { id: 'forage', name: 'Forager / Pusher', blurb: 'Pushes toys and forages all day.', emoji: '🌾', elevated: false },
  swing: { id: 'swing', name: 'Swinger / Climber', blurb: 'Wants perches, ramps and wide swings.', emoji: '🪜', elevated: true },
  window: { id: 'window', name: 'Window Watcher', blurb: 'Soaks in screened-window sunbeams.', emoji: '🪟', elevated: false },
  hideout: { id: 'hideout', name: 'Hideout Lounger', blurb: 'Loves cubbies, tents, tunnels and donut beds.', emoji: '🏠', elevated: false },
};

export const ACTIVITY_IDS: ActivityId[] = ['splash', 'nest', 'forage', 'swing', 'window', 'hideout'];

export const NAME_BANK: string[] = [
  'Crumb', 'Pickle', 'Loaf', 'Nugget', 'Toast', 'Waffles', 'Dumpling', 'Sprout', 'Pebble',
  'Biscuit', 'Mochi', 'Bean', 'Pepper', 'Olive', 'Gravy', 'Noodle', 'Pudding', 'Clover',
  'Pip', 'Sesame', 'Muffin', 'Tofu', 'Button', 'Maple', 'Churro', 'Pumpkin', 'Marble',
  'Poppy', 'Fig', 'Barley', 'Oatmeal', 'Peanut', 'Bubbles', 'Sprocket', 'Wobble', 'Dusty',
  'Sunny', 'Sage', 'Basil', 'Custard', 'Pebbles', 'Rolo', 'Tater', 'Yuzu', 'Ziggy', 'Moss',
];

export const ID_BAND_COLORS: Array<{ id: string; name: string; hex: string }> = [
  { id: 'coral', name: 'Coral', hex: '#ff6f61' },
  { id: 'teal', name: 'Teal', hex: '#22b8a5' },
  { id: 'sunflower', name: 'Sunflower', hex: '#ffd23f' },
  { id: 'berry', name: 'Berry', hex: '#e8578a' },
  { id: 'sky', name: 'Sky', hex: '#4aa8e0' },
  { id: 'lime', name: 'Lime', hex: '#9bd15a' },
  { id: 'tangerine', name: 'Tangerine', hex: '#ff9c3f' },
  { id: 'violet', name: 'Violet', hex: '#9a7be0' },
];

const FANCY_NAME_BANK = ['Duchess', 'Gatsby', 'Poppy', 'Beau', 'Coco', 'Biscotti', 'Pearl', 'Sterling', 'Juniper', 'Romeo', 'Cleo', 'Figaro', 'Pumpkin'];

export function pickRandom<T>(list: readonly T[], rng: () => number = Math.random): T {
  return list[Math.floor(rng() * list.length) % list.length];
}

export function pickName(existingNames: string[], rng: () => number = Math.random, fancy = false): string {
  const used = new Set(existingNames.map((n) => n.toLowerCase()));
  const bank = fancy ? FANCY_NAME_BANK : NAME_BANK;
  const free = bank.filter((n) => !used.has(n.toLowerCase()));
  const base = free.length ? pickRandom(free, rng) : pickRandom(bank, rng);
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base} ${i}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} ${Math.floor(rng() * 900 + 100)}`;
}

export function favoriteFoodForMorph(morph: MorphId, rng: () => number): FoodId {
  if (morphIsFancy(morph)) return pickRandom<FoodId>(['maple_peas', 'maple_peas', 'peanuts', 'safflower'], rng);
  return pickRandom<FoodId>(['basic_seed', 'basic_seed', 'safflower', 'peanuts', 'maple_peas'], rng);
}

export function activityStrForBird(activity: ActivityId): string {
  return ACTIVITIES[activity]?.name ?? activity;
}
