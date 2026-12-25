import type { BaitProfile, CityFoodId, FoodId } from '../state/types';
import { BALANCE } from './balance';

export interface FoodDef {
  id: FoodId;
  name: string;
  shortName: string;
  emoji: string;
  color: string;
  cost: number;
  stack: number;
  wave: 1 | 2;
  blurb: string;
  cityAttraction: string;
  capturePerk: string;
  roomPerk: string;
  baitWeights: Record<BaitProfile, number>;
}

export const FOODS: Record<FoodId, FoodDef> = {
  basic_seed: {
    id: 'basic_seed',
    name: 'Basic Seed Mix',
    shortName: 'Basic Seed',
    emoji: '🌾',
    color: '#d9b26f',
    cost: 15,
    stack: 10,
    wave: 1,
    blurb: 'Millet, milo and cracked corn. The everyday pantry hero.',
    cityAttraction: 'Standard ferals: Blue Bar, Checker, T-Pattern; common Stringfoot and Wing cases.',
    capturePerk: 'Cheap daily bowl filler.',
    roomPerk: 'Affordable daily bowl filler.',
    baitWeights: { standard: 1, shy: 0.7, bold_rare: 0.75, fancy: 0.05, weak: 0.55 },
  },
  safflower: {
    id: 'safflower',
    name: 'Safflower Seed',
    shortName: 'Safflower',
    emoji: '🌻',
    color: '#f2b84b',
    cost: 30,
    stack: 10,
    wave: 1,
    blurb: 'Clean white seeds that shy, cautious older ferals adore.',
    cityAttraction: 'Shy and cautious older ferals. Less crowding and fewer NPC distractions.',
    capturePerk: 'Cleaner foot and wing inspection sightlines.',
    roomPerk: 'Tidy bowl filler that picky eaters enjoy.',
    baitWeights: { standard: 0.65, shy: 1, bold_rare: 0.4, fancy: 0.15, weak: 0.35 },
  },
  peanuts: {
    id: 'peanuts',
    name: 'Chopped Unsalted Peanuts',
    shortName: 'Peanuts',
    emoji: '🥜',
    color: '#c98d56',
    cost: 55,
    stack: 8,
    wave: 1,
    blurb: 'Bold birds and rare color morphs come running for these.',
    cityAttraction: 'Bold birds, rare color morphs (Pied, Grizzle, Red Bar), heavy pigeons.',
    capturePerk: 'Fast Calm/Trust boost. 2× Happiness for Peanut Lovers.',
    roomPerk: '2× Happiness for birds whose favorite food is peanuts.',
    baitWeights: { standard: 0.55, shy: 0.3, bold_rare: 1, fancy: 0.2, weak: 0.3 },
  },
  maple_peas: {
    id: 'maple_peas',
    name: 'Maple Peas & Breeder Blend',
    shortName: 'Maple Peas',
    emoji: '🫛',
    color: '#8e6b52',
    cost: 75,
    stack: 8,
    wave: 1,
    blurb: 'A rich breeder blend for fancy and banded lost domestics.',
    cityAttraction: 'Banded Lost Domestics and fancy breeds perched on high ledges.',
    capturePerk: 'Instant lure recognition; pairs with Leg Band cases.',
    roomPerk: 'Fancy fanciers eat it first. Great for bonding treats.',
    baitWeights: { standard: 0.15, shy: 0.2, bold_rare: 0.25, fancy: 1, weak: 0.1 },
  },
  sunflower_hearts: {
    id: 'sunflower_hearts',
    name: 'Hulled Sunflower Hearts',
    shortName: 'Sunflower Hearts',
    emoji: '🌻',
    color: '#f5c84c',
    cost: 45,
    stack: 10,
    wave: 2,
    blurb: 'Energy-rich hearts for weak, fluffed-up birds and cold-weather arrivals.',
    cityAttraction: 'Weak, hungry, fluffed-up sick birds and cold-weather arrivals seeking energy.',
    capturePerk: 'A hand-treat that shaves 3 min off a recovery timer inside the Rescue Room (once per case).',
    roomPerk: 'Hand-treat a recovering bird to shave 3 min off its recovery timer (once per case).',
    baitWeights: { standard: 0.6, shy: 0.5, bold_rare: 0.65, fancy: 0.2, weak: 1 },
  },
  pigeon_grit: {
    id: 'pigeon_grit',
    name: 'Pigeon Grit & Oyster Shell',
    shortName: 'Pigeon Grit',
    emoji: '🐚',
    color: '#d8d2c6',
    cost: 35,
    stack: 10,
    wave: 2,
    blurb: 'A gizzard supplement and oyster shell for laying hens.',
    cityAttraction: 'A weak city lure alone. Best kept for the Rescue Room.',
    capturePerk: 'A hand-treat that speeds up egg incubation for laying pairs (once per egg).',
    roomPerk: 'Hand-treat a bonded bird near an egg to incubate it 30% faster (once per egg).',
    baitWeights: { standard: 0.1, shy: 0.1, bold_rare: 0.1, fancy: 0.25, weak: 0.15 },
  },
};

export const WAVE1_FOOD_IDS: FoodId[] = ['basic_seed', 'safflower', 'peanuts', 'maple_peas'];
export const WAVE2_FOOD_IDS: FoodId[] = ['sunflower_hearts', 'pigeon_grit'];
export const ALL_FOOD_IDS: FoodId[] = [...WAVE1_FOOD_IDS, ...WAVE2_FOOD_IDS];
export const PLAYABLE_WAVE1_FOODS = WAVE1_FOOD_IDS;
/** Wave 2 (v1.1): every pantry food, including Sunflower Hearts and Pigeon Grit, is live. */
export const PLAYABLE_FOOD_IDS = ALL_FOOD_IDS;

export interface NpcHazardDef {
  id: 'bread_npc';
  name: string;
  emoji: string;
  blurb: string;
  tipTitle: string;
  tipBody: string;
  tipExtra: string;
}

export const BREAD_HAZARD: NpcHazardDef = {
  id: 'bread_npc',
  name: 'Tourist Bread Crumbs',
  emoji: '🍞',
  blurb: 'An NPC drops bread. It fills bellies without real nutrition and hides injuries in the crowd.',
  tipTitle: 'Why not bread?',
  tipBody: 'Bread fills a pigeon up without giving it the protein, vitamins and minerals it needs. It can also pull a crowd together and hide a hurt foot or drooping wing.',
  tipExtra: 'A small amount is not poison, but it is not a meal. Seed mixes, peas and clean water are much better. Never feed moldy bread.',
};

export function foodAttraction(profile: BaitProfile, food: FoodId): number {
  return FOODS[food]?.baitWeights[profile] ?? 0.2;
}

export function baitProfileForFood(food: CityFoodId): BaitProfile {
  switch (food) {
    case 'safflower':
      return 'shy';
    case 'peanuts':
      return 'bold_rare';
    case 'maple_peas':
      return 'fancy';
    case 'sunflower_hearts':
      return 'weak';
    case 'pigeon_grit':
      return 'standard';
    default:
      return 'standard';
  }
}

export function foodPrice(food: FoodId): number {
  return BALANCE.SHOP.foods[food]?.price ?? FOODS[food].cost;
}

export function foodStack(food: FoodId): number {
  return BALANCE.SHOP.foods[food]?.stack ?? FOODS[food].stack;
}

export function foodName(food: FoodId): string {
  return FOODS[food]?.name ?? food;
}

export function isWave1Food(food: FoodId): boolean {
  return FOODS[food]?.wave === 1;
}
