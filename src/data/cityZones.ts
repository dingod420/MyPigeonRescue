import type { CityZoneId, FoodId } from '../state/types';

/**
 * Wave 2 city zones (v1.1). All zones reuse the Park Plaza layout and ledges from cityLayout.ts;
 * each zone swaps the prop set, colors/lighting tint and bird-spawn bias.
 */
export interface CityZoneDef {
  id: CityZoneId;
  name: string;
  shortName: string;
  emoji: string;
  kicker: string;
  blurb: string;
  baitHint: string;
  unlockRp: number; // 0 = free starter zone
  theme: {
    sky: number;
    fog: number;
    grass: number;
    grassDeep: number;
    paveA: number;
    paveB: number;
    paveLine: number;
    leaf: number;
    leafDeep: number;
    accent: number;
  };
  spawn: {
    stringfootMult: number;
    fluffedMult: number;
    domesticMult: number;
    punctureMult: number;
    breadChanceMult: number;
    windFeathers: boolean;
    favours: FoodId[];
  };
  props: 'park' | 'rooftop' | 'station' | 'winter';
  searchHint: string;
}

export const CITY_ZONE_IDS: CityZoneId[] = ['park_plaza', 'rooftop_terrace', 'train_station', 'winter_plaza'];

export const CITY_ZONES: Record<CityZoneId, CityZoneDef> = {
  park_plaza: {
    id: 'park_plaza',
    name: 'Park Plaza',
    shortName: 'Park Plaza',
    emoji: '🌳',
    kicker: 'Sunny starter plaza',
    blurb: 'Sunlit park plaza with a shallow stone fountain, benches and planters. A friendly place to learn the rescue loop.',
    baitHint: 'All Wave 1 foods work well here.',
    unlockRp: 0,
    theme: {
      sky: 0xbfe8f6, fog: 0xcdeef7,
      grass: 0x9ed88f, grassDeep: 0x7ec27c,
      paveA: 0xf2e2c8, paveB: 0xe8d2b3, paveLine: 0xcbb393,
      leaf: 0x6fbf73, leafDeep: 0x4fa463, accent: 0xff8066,
    },
    spawn: { stringfootMult: 1, fluffedMult: 1, domesticMult: 1, punctureMult: 1, breadChanceMult: 1, windFeathers: false, favours: [] },
    props: 'park',
    searchHint: 'Standard ferals: Blue Bar, Checker, T-Pattern and common Stringfoot.',
  },
  rooftop_terrace: {
    id: 'rooftop_terrace',
    name: 'Rooftop Terrace',
    shortName: 'Rooftop',
    emoji: '🏙️',
    kicker: 'Skylights, vents & brick ledges',
    blurb: 'A windy rooftop with skylights, vent stacks and brick ledges. More lost domestics, and the breeze carries loose feathers.',
    baitHint: 'Maple Peas bring lost domestics down to the ledges.',
    unlockRp: 350,
    theme: {
      sky: 0xb9dcf0, fog: 0xc9e0ee,
      grass: 0xd8c7b2, grassDeep: 0xc4b19b,
      paveA: 0xe9dccb, paveB: 0xdccbb7, paveLine: 0xbca68e,
      leaf: 0x8fbf8a, leafDeep: 0x6fa377, accent: 0xe58f6b,
    },
    spawn: { stringfootMult: 1, fluffedMult: 1.2, domesticMult: 2.4, punctureMult: 1.5, breadChanceMult: 1, windFeathers: true, favours: ['maple_peas'] },
    props: 'rooftop',
    searchHint: 'More Banded Lost Domestics and fancy breeds. Wind-swept feathers drift by.',
  },
  train_station: {
    id: 'train_station',
    name: 'Train Station Steps',
    shortName: 'Station Steps',
    emoji: '🚉',
    kicker: 'Commuter steps & awnings',
    blurb: 'Busy commuter steps under striped awnings and stone pillars. Tangled toes are common here, and tourists drop bread often.',
    baitHint: 'Basic Seed calls commuter ferals. Watch for bread crowds!',
    unlockRp: 550,
    theme: {
      sky: 0xc7dff2, fog: 0xd3e5f2,
      grass: 0xb9c2c9, grassDeep: 0xa5afb8,
      paveA: 0xe4ddd2, paveB: 0xd5ccc0, paveLine: 0xb3a898,
      leaf: 0x86b08c, leafDeep: 0x648f72, accent: 0xd98a76,
    },
    spawn: { stringfootMult: 2.3, fluffedMult: 1, domesticMult: 1, punctureMult: 1, breadChanceMult: 2.2, windFeathers: false, favours: ['basic_seed'] },
    props: 'station',
    searchHint: 'Higher Stringfoot frequency and more tourist bread hazard drops.',
  },
  winter_plaza: {
    id: 'winter_plaza',
    name: 'Winter Plaza',
    shortName: 'Winter Plaza',
    emoji: '❄️',
    kicker: 'Frosty pavers & warm lamps',
    blurb: 'A cold plaza with frosty pavers, glowing lamp posts and bare shrubs. Weak, fluffed-up birds gather near the warm lights.',
    baitHint: 'Sunflower Hearts coax in weak, hungry, fluffed-up birds.',
    unlockRp: 800,
    theme: {
      sky: 0xd6e3f2, fog: 0xe6eef7,
      grass: 0xe8eef4, grassDeep: 0xd5dfe8,
      paveA: 0xdde5ee, paveB: 0xcbd6e2, paveLine: 0xa9b8c8,
      leaf: 0xb7c4cf, leafDeep: 0x9aabba, accent: 0x7fb2d9,
    },
    spawn: { stringfootMult: 1, fluffedMult: 2.6, domesticMult: 1, punctureMult: 1, breadChanceMult: 1, windFeathers: true, favours: ['sunflower_hearts'] },
    props: 'winter',
    searchHint: 'Higher cold / Fluffed Respiratory cases. Sunflower Hearts are the top bait here.',
  },
};

export function cityZoneDef(id: string | null | undefined): CityZoneDef {
  return CITY_ZONES[(id ?? 'park_plaza') as CityZoneId] ?? CITY_ZONES.park_plaza;
}

export function isCityZoneId(id: unknown): id is CityZoneId {
  return typeof id === 'string' && (CITY_ZONE_IDS as string[]).includes(id);
}
