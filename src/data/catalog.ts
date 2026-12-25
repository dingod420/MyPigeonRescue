import type { ActivityId, ItemTier, LoosePropKind, MorphId, Season } from '../state/types';

export interface ScatterSpec {
  kind: LoosePropKind;
  count: [number, number];
}

export interface CatalogItemDef {
  id: string;
  name: string;
  blurb: string;
  emoji: string;
  kind: 'furniture' | 'scatter';
  render: string;
  rarity: 'enrichment' | 'legendary' | 'poster';
  w: number; // grid width before rotation
  d: number; // grid depth before rotation
  activity?: ActivityId;
  elevated?: boolean;
  lowAccessible?: boolean; // disabled birds can satisfy activity without ramp
  ramp?: boolean; // provides access to elevated furniture
  hideout?: boolean;
  bath?: boolean;
  sparkling?: boolean;
  scatter?: ScatterSpec;
  posterColor?: string;
  crates?: MorphId; // mystery crate contents
  bowlKind?: 'seed' | 'water'; // placing this item creates a real floor bowl instead of furniture
  // v1.4 path & height model: explicit heights in world units. A step is never more than 0.9.
  rise?: number; // top height this piece serves (0.45 low, 1.35 mid, 2.2 high)
  levels?: number[]; // stepping heights for ramps, staircases, bridges and towers
  supportsDisabled?: boolean; // usable by disabled birds without a ramp at low rise
  category?: 'paths' | 'hideouts' | 'shelves' | 'tunnels' | 'contraptions' | 'baths' | 'decor';
  tier?: ItemTier; // v1.5 colour rank, set for every item below: green = common, blue = rare, gold = legendary
  season?: Season; // v1.32: Seasonal loft decor; on sale in the Store when the local calendar is in this season
}

export const CATALOG: Record<string, CatalogItemDef> = {
  // ---- Scatterable loose props ----
  twig_bundle: {
    id: 'twig_bundle', name: 'Twig Bundle', blurb: 'Scatters 4–6 twigs. Birds carry them beak-first to build nests.',
    emoji: '🪵', kind: 'scatter', render: 'twig', rarity: 'enrichment', w: 1, d: 1,
    activity: 'nest', scatter: { kind: 'twig', count: [4, 6] },
  },
  dry_grass_tuft: {
    id: 'dry_grass_tuft', name: 'Dry Grass Tuft', blurb: 'Soft nesting grass. Scatters 3 tufts for nest-building and foraging.',
    emoji: '🌾', kind: 'scatter', render: 'grass', rarity: 'enrichment', w: 1, d: 1,
    activity: 'nest', scatter: { kind: 'grass', count: [3, 3] },
  },
  herb_bunch: {
    id: 'herb_bunch', name: 'Herb Bunch', blurb: 'Cabbage and basil leaves to peck and toss around. Scatters 3 bunches.',
    emoji: '🥬', kind: 'scatter', render: 'herb', rarity: 'enrichment', w: 1, d: 1,
    scatter: { kind: 'herb', count: [3, 3] },
  },
  lattice_ball: {
    id: 'lattice_ball', name: 'Lattice Balls', blurb: 'Light wicker balls that roll, wobble and invite chasing. Scatters 3 balls.',
    emoji: '🧺', kind: 'scatter', render: 'lattice_ball', rarity: 'enrichment', w: 1, d: 1,
    activity: 'forage', scatter: { kind: 'lattice_ball', count: [3, 3] },
  },
  jingle_ball: {
    id: 'jingle_ball', name: 'Jingle Balls', blurb: 'Soft cat-style jingle balls. Goofy birds love pushing them. Scatters 3 balls.',
    emoji: '🔔', kind: 'scatter', render: 'jingle_ball', rarity: 'enrichment', w: 1, d: 1,
    activity: 'forage', scatter: { kind: 'jingle_ball', count: [3, 3] },
  },
  coil_spring: {
    id: 'coil_spring', name: 'Coil Springs', blurb: 'Bouncy paper-coil springs. Scatters 2 springs for batting practice.',
    emoji: '🌀', kind: 'scatter', render: 'coil_spring', rarity: 'enrichment', w: 1, d: 1,
    activity: 'forage', scatter: { kind: 'coil_spring', count: [2, 2] },
  },

  // ---- Room basics (direct-buy, no Fresh Toy sparkle) ----
  seed_bowl: {
    id: 'seed_bowl', name: 'Seed Bowl', blurb: 'Holds about 20 seed pecks. Tap the bowl to refill from the pantry.',
    emoji: '🥣', kind: 'furniture', render: 'bowl_item', rarity: 'enrichment', w: 1, d: 1, bowlKind: 'seed',
  },
  water_bowl: {
    id: 'water_bowl', name: 'Water Bowl', blurb: 'Clean drinking water. Refills are always free.',
    emoji: '💧', kind: 'furniture', render: 'bowl_item', rarity: 'enrichment', w: 1, d: 1, bowlKind: 'water',
  },

  // ---- Enrichment furniture ----
  cozy_ramp: {
    id: 'cozy_ramp', name: 'Plywood Ramp', blurb: 'A gentle ramp so every bird can reach swings and perches.',
    emoji: '📐', kind: 'furniture', render: 'ramp', rarity: 'enrichment', w: 2, d: 1, ramp: true, lowAccessible: true, rise: 0.45, levels: [0, 0.45], category: 'paths',
  },
  // ---- v1.4 Inclusive paths: ramps, bridges and stairs (max step 0.9 per tile) ----
  low_padded_ramp: {
    id: 'low_padded_ramp', name: 'Low Padded Ramp', blurb: 'Gentle carpeted climb (0.0 → 0.45) for wing-droop and healing-wrap birds heading to beds or low platforms.',
    emoji: '🧶', kind: 'furniture', render: 'padded_ramp', rarity: 'enrichment', w: 1, d: 2, ramp: true, lowAccessible: true, rise: 0.45, levels: [0, 0.45], category: 'paths',
  },
  grippy_carpet_staircase: {
    id: 'grippy_carpet_staircase', name: 'Grippy Carpet Staircase', blurb: 'Hop-step stairs with non-slip tread (0.45 → 1.35). Birds pause halfway to bob their heads and scout the room.',
    emoji: '🪜', kind: 'furniture', render: 'carpet_stairs', rarity: 'enrichment', w: 1, d: 2, ramp: true, rise: 1.35, levels: [0.45, 1.35], category: 'paths',
  },
  switchback_ramp: {
    id: 'switchback_ramp', name: 'Two-Stage Switchback Ramp', blurb: 'Compact zigzag deck (0.0 → 0.45 → 1.35) that turns a corner into a miniature parade boardwalk.',
    emoji: '🛝', kind: 'furniture', render: 'switchback', rarity: 'enrichment', w: 2, d: 2, ramp: true, rise: 1.35, levels: [0, 0.45, 1.35], category: 'paths',
  },
  rope_rail_sky_bridge: {
    id: 'rope_rail_sky_bridge', name: 'Rope-Rail Sky Bridge', blurb: 'Suspended flat slat bridge (1.35 → 2.2) linking shelves, towers or a window sill. Birds trot across nose-to-tail.',
    emoji: '🌉', kind: 'furniture', render: 'sky_bridge', rarity: 'enrichment', w: 1, d: 2, elevated: true, rise: 1.35, levels: [1.35, 2.2], activity: 'swing', category: 'paths',
  },
  wobble_balance_plank: {
    id: 'wobble_balance_plank', name: 'Wobble Balance Plank', blurb: 'Tilts softly like a gentle seesaw (0.45). Goofy and Curious birds love hopping end to end.',
    emoji: '⚖️', kind: 'furniture', render: 'balance_plank', rarity: 'enrichment', w: 1, d: 2, lowAccessible: true, rise: 0.45, levels: [0, 0.45], activity: 'forage', category: 'paths',
  },
  stepping_stone_hoppers: {
    id: 'stepping_stone_hoppers', name: 'Stepping-Stone Stump Hoppers', blurb: 'Three flat wood discs at staggered heights (0.0 → 0.45) for bouncy hop-walks.',
    emoji: '🪵', kind: 'furniture', render: 'stump_hoppers', rarity: 'enrichment', w: 1, d: 2, lowAccessible: true, rise: 0.45, levels: [0, 0.45], activity: 'forage', category: 'paths',
  },
  // ---- v1.4 Hideout nooks (all directional, with a Decorate Mode front-entry chevron) ----
  seagrass_basket_nest: {
    id: 'seagrass_basket_nest', name: 'Woven Seagrass Basket Nest', blurb: 'Round shallow bowl lined with fleece. Bonded mates sit wing-to-wing doing soft cooing head-nods.',
    emoji: '🧺', kind: 'furniture', render: 'donut_bed', rarity: 'enrichment', w: 1, d: 1, activity: 'hideout', hideout: true, lowAccessible: true, rise: 0.45, category: 'hideouts',
  },
  fruit_crate_condo: {
    id: 'fruit_crate_condo', name: 'Cozy Fruit-Crate Condo', blurb: 'Double-wide wooden crate nook sized for two birds side by side, ideal for bonded pairs and preening.',
    emoji: '🍑', kind: 'furniture', render: 'cubby', rarity: 'enrichment', w: 2, d: 1, activity: 'hideout', hideout: true, lowAccessible: true, rise: 0.45, category: 'hideouts',
  },
  mossy_arch_igloo: {
    id: 'mossy_arch_igloo', name: 'Mossy Arch Igloo', blurb: 'A cozy storybook hideout shaped like a soft green garden mound.',
    emoji: '🌿', kind: 'furniture', render: 'cloth_tent', rarity: 'enrichment', w: 1, d: 1, activity: 'hideout', hideout: true, lowAccessible: true, rise: 0.45, category: 'hideouts',
  },
  wooden_loft_hideout_box: {
    id: 'wooden_loft_hideout_box', name: 'Wooden Loft Hideout Box', blurb: 'Elevated flat-roofed box (1.35) so one bird naps tucked inside while another lounges on top.',
    emoji: '🪤', kind: 'furniture', render: 'loft_box', rarity: 'enrichment', w: 1, d: 1, activity: 'hideout', hideout: true, elevated: true, rise: 1.35, levels: [1.35], category: 'hideouts',
  },
  // ---- v1.4 Shelves & ledges ----
  wide_flat_wall_shelf: {
    id: 'wide_flat_wall_shelf', name: 'Wide Flat Wall Shelf', blurb: 'Simple flat ledge (1.35) for pacing, puffing up in sunbeams and keeping watch over the floor.',
    emoji: '🪴', kind: 'furniture', render: 'sill_sunbar', rarity: 'enrichment', w: 2, d: 1, activity: 'window', elevated: true, rise: 1.35, levels: [1.35], category: 'shelves',
  },
  corner_lookout_platform: {
    id: 'corner_lookout_platform', name: 'Corner Lookout Platform', blurb: 'Wedge shelf (1.35) tucked into room corners. Prime turf for Bold birds.',
    emoji: '🔭', kind: 'furniture', render: 'sill_sunbar', rarity: 'enrichment', w: 1, d: 1, activity: 'window', elevated: true, rise: 1.35, levels: [1.35], category: 'shelves',
  },
  treat_cylinder: {
    id: 'treat_cylinder', name: 'Rolling PVC Treat Cylinder', blurb: 'Rolls across the floor and drops little treats as birds push it.',
    emoji: '🛢️', kind: 'furniture', render: 'cylinder', rarity: 'enrichment', w: 2, d: 1, activity: 'forage',
  },
  snuffle_mat: {
    id: 'snuffle_mat', name: 'Foraging Snuffle Mat', blurb: 'A soft fleece mat with hiding pockets for seeds.',
    emoji: '🧶', kind: 'furniture', render: 'snuffle_mat', rarity: 'enrichment', w: 2, d: 2, activity: 'forage',
  },
  millet_bell: {
    id: 'millet_bell', name: 'Hanging Millet Bell', blurb: 'A swing-and-snack bell on a pretty braided rope.',
    emoji: '🌾', kind: 'furniture', render: 'millet_bell', rarity: 'enrichment', w: 1, d: 1, activity: 'swing', elevated: true,
  },
  seed_plinko: {
    id: 'seed_plinko', name: 'Mini Seed Plinko', blurb: 'Drop seeds through pegs for curious foragers to chase.',
    emoji: '🎯', kind: 'furniture', render: 'plinko', rarity: 'enrichment', w: 2, d: 2, activity: 'forage',
  },
  splash_pan: {
    id: 'splash_pan', name: 'Shallow Splash Pan', blurb: 'A wide, low pan for enthusiastic splash fiends.',
    emoji: '💧', kind: 'furniture', render: 'splash_pan', rarity: 'enrichment', w: 2, d: 2, activity: 'splash', bath: true,
  },
  bath_time_pool: {
    id: 'bath_time_pool', name: 'Bath Time Pool', blurb: 'A wide, shallow pool for the whole flock. Tap it to call every rescue in the room for a group splash!',
    emoji: '💦', kind: 'furniture', render: 'bath_time_pool', rarity: 'enrichment', w: 2, d: 2, activity: 'splash', bath: true,
  },
  double_splash_pans: {
    id: 'double_splash_pans', name: 'Double Splash Pans', blurb: 'Two pans, twice the splash. One can even hold a leafy garnish.',
    emoji: '💦', kind: 'furniture', render: 'double_splash', rarity: 'enrichment', w: 3, d: 2, activity: 'splash', bath: true,
  },
  ceramic_fountain_bath: {
    id: 'ceramic_fountain_bath', name: 'Tiered Ceramic Fountain Bath', blurb: 'A gentle recirculating fountain with a shallow drinking tier.',
    emoji: '⛲', kind: 'furniture', render: 'fountain', rarity: 'enrichment', w: 2, d: 2, activity: 'splash', bath: true,
  },
  pvc_a_frame_gym: {
    id: 'pvc_a_frame_gym', name: 'PVC A-Frame Gym', blurb: 'A climbing frame with soft perches and a swing bar.',
    emoji: '🏗️', kind: 'furniture', render: 'aframe_gym', rarity: 'enrichment', w: 2, d: 2, activity: 'swing', elevated: true,
  },
  bark_branch_perch: {
    id: 'bark_branch_perch', name: 'Bark Branch Perch', blurb: 'A sturdy natural branch on a weighted stand.',
    emoji: '🌳', kind: 'furniture', render: 'branch_perch', rarity: 'enrichment', w: 2, d: 1, activity: 'swing', elevated: true, rise: 1.35, levels: [1.35],
  },
  window_sill_sunbar: {
    id: 'window_sill_sunbar', name: 'Window Sill Sun-Bar', blurb: 'A low, wide sunning bar beside the screened windows.',
    emoji: '🪟', kind: 'furniture', render: 'sill_sunbar', rarity: 'enrichment', w: 2, d: 1, activity: 'window', lowAccessible: true,
  },
  rope_ring_swing: {
    id: 'rope_ring_swing', name: 'Rope Ring Swing', blurb: 'A braided ring swing on a wooden T-stand.',
    emoji: '🪢', kind: 'furniture', render: 'rope_swing', rarity: 'enrichment', w: 1, d: 1, activity: 'swing', elevated: true,
  },
  wide_plank_swing: {
    id: 'wide_plank_swing', name: 'Wide Flat Plank Swing', blurb: 'A broad, flat plank swing that flightless and wing-injured birds can use safely.',
    emoji: '🪵', kind: 'furniture', render: 'plank_swing', rarity: 'enrichment', w: 2, d: 1, activity: 'swing', elevated: true, lowAccessible: true, supportsDisabled: true, rise: 0.45, levels: [0.45],
  },
  cardboard_cubby: {
    id: 'cardboard_cubby', name: 'Cardboard Cubby', blurb: 'A cozy box hideout. Birds drag twigs inside to make nests.',
    emoji: '📦', kind: 'furniture', render: 'cubby', rarity: 'enrichment', w: 2, d: 2, activity: 'hideout', hideout: true, lowAccessible: true,
  },
  seagrass_tunnel: {
    id: 'seagrass_tunnel', name: 'Seagrass Tunnel', blurb: 'A woven tunnel for hiding, peeking and loafing.',
    emoji: '🕳️', kind: 'furniture', render: 'tunnel', rarity: 'enrichment', w: 2, d: 2, activity: 'hideout', hideout: true, lowAccessible: true,
  },
  fleece_donut_bed: {
    id: 'fleece_donut_bed', name: 'Fleece Donut Bed', blurb: 'A squishy ring bed for loafing and floor-level naps.',
    emoji: '🛏️', kind: 'furniture', render: 'donut_bed', rarity: 'enrichment', w: 2, d: 2, activity: 'hideout', hideout: true, lowAccessible: true,
  },
  corner_cloth_tent: {
    id: 'corner_cloth_tent', name: 'Corner Cloth Tent', blurb: 'A quiet fabric tent with two little doors.',
    emoji: '⛺', kind: 'furniture', render: 'cloth_tent', rarity: 'enrichment', w: 2, d: 2, activity: 'hideout', hideout: true, lowAccessible: true,
  },

  // ---- Legendary decor ----
  legendary_rainfall_fountain: {
    id: 'legendary_rainfall_fountain', name: 'Oversized Rainfall Fountain', blurb: 'A showstopping fountain with rainbow mist glints.',
    emoji: '🌈', kind: 'furniture', render: 'rainbow_fountain', rarity: 'legendary', w: 3, d: 3, activity: 'splash', bath: true, lowAccessible: true,
  },
  legendary_stained_glass_window: {
    id: 'legendary_stained_glass_window', name: 'Stained-Glass Screened Bay Window Frame', blurb: 'Jewel-toned glass with a predator-proof screen and warm sunbeams.',
    emoji: '🪟', kind: 'furniture', render: 'stained_bay', rarity: 'legendary', w: 3, d: 1, activity: 'window', lowAccessible: true,
  },
  legendary_hanging_loft_gym: {
    id: 'legendary_hanging_loft_gym', name: 'Deluxe Hanging Loft Gym', blurb: 'A lush multi-level loft with swings, ramps and peekaboo spots.',
    emoji: '🎪', kind: 'furniture', render: 'loft_gym', rarity: 'legendary', w: 2, d: 2, activity: 'swing', elevated: true, rise: 2.2, levels: [0.45, 1.35, 2.2],
  },
  // ---- v1.4 Legendary high-interactivity decor (spin pool + Token shelf) ----
  legendary_seed_bar: {
    id: 'legendary_seed_bar', name: 'Specialty Seed Bar', blurb: 'A golden carousel of millet sprays, safflower and hemp hearts. The flock lines up to peck and tug.', 
    emoji: '🌻', kind: 'furniture', render: 'seed_bar', rarity: 'legendary', w: 2, d: 1, activity: 'forage', rise: 0.45, levels: [0, 0.45], sparkling: true, category: 'contraptions',
  },
  legendary_ornament_mobile: {
    id: 'legendary_ornament_mobile', name: 'Moonlit Ornament Mobile', blurb: 'Hanging brass bells, clay moons and wooden stars that chime and sway when a bird nudges them.',
    emoji: '🎐', kind: 'furniture', render: 'ornament_mobile', rarity: 'legendary', w: 1, d: 1, activity: 'swing', elevated: true, rise: 2.2, levels: [2.2], sparkling: true, category: 'decor',
  },
  legendary_faux_tree: {
    id: 'legendary_faux_tree', name: 'Twinkly Faux Olive Tree', blurb: 'A safe fake tree with wide flat branches, warm fairy lights and hidden nooks for shy birds.',
    emoji: '🌲', kind: 'furniture', render: 'faux_tree', rarity: 'legendary', w: 2, d: 2, activity: 'hideout', hideout: true, elevated: true, rise: 1.35, levels: [1.35], lowAccessible: false, sparkling: true, category: 'hideouts',
  },
  legendary_cardboard_castle: {
    id: 'legendary_cardboard_castle', name: 'Cardboard Castle Keep', blurb: 'A roomy cardboard castle with a tunnel gate, creaky drawbridge and a lookout tower for two birds to guard.',
    emoji: '🏰', kind: 'furniture', render: 'cardboard_castle', rarity: 'legendary', w: 2, d: 2, activity: 'hideout', hideout: true, lowAccessible: true, rise: 0.45, levels: [0, 0.45], sparkling: true, category: 'hideouts',
  },
  legendary_sunbeam_bed: {
    id: 'legendary_sunbeam_bed', name: 'Heated Sunbeam Window Bed', blurb: 'A toasty window-side bed that catches every golden sunbeam.',
    emoji: '☀️', kind: 'furniture', render: 'sunbeam_bed', rarity: 'legendary', w: 2, d: 2, activity: 'window', lowAccessible: true, sparkling: true,
  },

  // ---- v1.32 Seasonal loft decor (one 1×1 cosmetic piece for each real-world season) ----
  spring_blossom_basket: {
    id: 'spring_blossom_basket', name: 'Spring Blossom Basket', blurb: 'A woven basket full of soft pastel blossoms. A gentle breath of spring for any loft.',
    emoji: '🌸', kind: 'furniture', render: 'blossom_basket', rarity: 'enrichment', w: 1, d: 1, category: 'decor', season: 'spring',
  },
  summer_sunflower_pot: {
    id: 'summer_sunflower_pot', name: 'Summer Sunflower Pot', blurb: 'A bright terracotta pot with tall sunflowers. It makes every corner feel sunny.',
    emoji: '🌻', kind: 'furniture', render: 'sunflower_pot', rarity: 'enrichment', w: 1, d: 1, category: 'decor', season: 'summer',
  },
  autumn_pumpkin_patch: {
    id: 'autumn_pumpkin_patch', name: 'Autumn Pumpkin Patch', blurb: 'Three plump pumpkins nestled in fallen leaves, in warm autumn colours.',
    emoji: '🎃', kind: 'furniture', render: 'pumpkin_patch', rarity: 'enrichment', w: 1, d: 1, category: 'decor', season: 'autumn',
  },
  winter_snow_globe: {
    id: 'winter_snow_globe', name: 'Winter Snow Globe', blurb: 'A tiny frosted pine tree under a glass dome, with soft snowflakes that never melt.',
    emoji: '❄️', kind: 'furniture', render: 'snow_globe', rarity: 'enrichment', w: 1, d: 1, category: 'decor', season: 'winter',
  },

  // ---- Mystery Rescue Crates (Legendary pool) ----
  mystery_crate_fantail: {
    id: 'mystery_crate_fantail', name: 'Mystery Rescue Crate · Fantail', blurb: 'A fancy Fantail with a grand fan tail needs a forever home.',
    emoji: '🎁', kind: 'furniture', render: 'crate', rarity: 'legendary', w: 1, d: 1, crates: 'fantail',
  },
  mystery_crate_jacobin: {
    id: 'mystery_crate_jacobin', name: 'Mystery Rescue Crate · Jacobin', blurb: 'A hooded Jacobin with a fluffy neck ruff needs a forever home.',
    emoji: '🎁', kind: 'furniture', render: 'crate', rarity: 'legendary', w: 1, d: 1, crates: 'jacobin',
  },
  mystery_crate_frillback: {
    id: 'mystery_crate_frillback', name: 'Mystery Rescue Crate · Frillback', blurb: 'A curly-winged Frillback needs a cozy sanctuary.',
    emoji: '🎁', kind: 'furniture', render: 'crate', rarity: 'legendary', w: 1, d: 1, crates: 'frillback',
  },
  mystery_crate_lahore: {
    id: 'mystery_crate_lahore', name: 'Mystery Rescue Crate · Lahore', blurb: 'A plump, stately Lahore would love a sunny corner.',
    emoji: '🎁', kind: 'furniture', render: 'crate', rarity: 'legendary', w: 1, d: 1, crates: 'lahore',
  },
  mystery_crate_archangel: {
    id: 'mystery_crate_archangel', name: 'Mystery Rescue Crate · Archangel', blurb: 'A crested Archangel with a bronze sheen needs a safe loft.',
    emoji: '🎁', kind: 'furniture', render: 'crate', rarity: 'legendary', w: 1, d: 1, crates: 'archangel',
  },
  mystery_crate_king: {
    id: 'mystery_crate_king', name: 'Mystery Rescue Crate · King', blurb: 'A tall, proud King pigeon with a full chest needs a stately loft. Wave 2 breed.',
    emoji: '🎁', kind: 'furniture', render: 'crate', rarity: 'legendary', w: 1, d: 1, crates: 'king',
  },
  mystery_crate_oriental_frill: {
    id: 'mystery_crate_oriental_frill', name: 'Mystery Rescue Crate · Oriental Frill', blurb: 'A frilly-winged Oriental Frill needs a soft, cozy home. Wave 2 breed.',
    emoji: '🎁', kind: 'furniture', render: 'crate', rarity: 'legendary', w: 1, d: 1, crates: 'oriental_frill',
  },

  // ---- Level-unlock posters ----
  poster_flock: {
    id: 'poster_flock', name: 'Poster: Flock Portrait', blurb: 'A cheerful poster of the sanctuary flock. Level 2 unlock.',
    emoji: '🖼️', kind: 'furniture', render: 'poster', rarity: 'poster', w: 1, d: 1, posterColor: '#ffb38f',
  },
  poster_sunbeam: {
    id: 'poster_sunbeam', name: 'Poster: Sunbeam Loaf', blurb: 'A cozy loaf in a sunbeam. Level 3 unlock.',
    emoji: '🖼️', kind: 'furniture', render: 'poster', rarity: 'poster', w: 1, d: 1, posterColor: '#ffe08a',
  },
  poster_pebble: {
    id: 'poster_pebble', name: 'Poster: Pebble Says Rest', blurb: 'Pebble reminds everyone to take a cozy break. Level 4 unlock.',
    emoji: '🖼️', kind: 'furniture', render: 'poster', rarity: 'poster', w: 1, d: 1, posterColor: '#a9d6c4',
  },
};

// ---- v1.5 item ranks (RPG-style colour ranks) ----
export const ITEM_TIERS: Record<ItemTier, { name: string; blurb: string; color: string }> = {
  green: { name: 'Common', blurb: 'Green rank · everyday starter items.', color: '#3f9b5f' },
  blue: { name: 'Rare', blurb: 'Blue rank · fancy, sturdier or splashy items.', color: '#3b82d6' },
  gold: { name: 'Legendary', blurb: 'Gold rank · legendary decor and Mystery Rescue Crates.', color: '#d99a1e' },
};

// Blue (Rare) non-legendary items. Everything else that is not legendary is green (Common).
const BLUE_TIER_IDS = new Set<string>([
  // Fancy enrichment and big play gear
  'treat_cylinder', 'snuffle_mat', 'millet_bell', 'seed_plinko', 'splash_pan', 'bath_time_pool', 'double_splash_pans',
  'ceramic_fountain_bath', 'pvc_a_frame_gym', 'bark_branch_perch', 'window_sill_sunbar',
  'rope_ring_swing', 'wide_plank_swing', 'fleece_donut_bed', 'seagrass_tunnel', 'corner_cloth_tent',
  // Fancy paths, hideouts and shelves
  'grippy_carpet_staircase', 'switchback_ramp', 'rope_rail_sky_bridge', 'wobble_balance_plank',
  'fruit_crate_condo', 'wooden_loft_hideout_box', 'corner_lookout_platform',
  // Level-unlock posters
  'poster_flock', 'poster_sunbeam', 'poster_pebble',
  // v1.32 Seasonal loft decor (one piece per season)
  'spring_blossom_basket', 'summer_sunflower_pot', 'autumn_pumpkin_patch', 'winter_snow_globe',
]);

for (const def of Object.values(CATALOG)) {
  def.tier = def.rarity === 'legendary' ? 'gold' : BLUE_TIER_IDS.has(def.id) ? 'blue' : 'green';
}

/** Rank of a catalog item. Unknown ids fall back to green. */
export function itemTier(id: string): ItemTier {
  return CATALOG[id]?.tier ?? 'green';
}

/** Rank for plain shop goods that are not catalog decor (foods, meds, tools, upgrades). */
export function tierForPrice(price: number): ItemTier {
  return price < 50 ? 'green' : 'blue';
}

export function getCatalogItem(id: string): CatalogItemDef | undefined {
  return CATALOG[id];
}

export const SCATTER_PROP_ITEMS = ['twig_bundle', 'dry_grass_tuft', 'herb_bunch', 'lattice_ball', 'jingle_ball', 'coil_spring'] as const;

/** v1.4: Store "Basic" shelf (prices live in BALANCE.SHOP.basicFurniture). */
export const BASIC_FURNITURE_IDS = [
  'twig_bundle', 'cozy_ramp', 'low_padded_ramp', 'stepping_stone_hoppers', 'grippy_carpet_staircase',
  'cardboard_cubby', 'seagrass_basket_nest', 'fleece_donut_bed', 'mossy_arch_igloo', 'bark_branch_perch',
  'wide_flat_wall_shelf', 'corner_lookout_platform', 'millet_bell', 'splash_pan', 'bath_time_pool', 'snuffle_mat',
] as const;

// ---- v1.32 Seasonal loft decor (Store shelf; prices live in BALANCE.SHOP.seasonalFurniture) ----
export const SEASON_LABELS: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
export const SEASONAL_DECOR_IDS = ['spring_blossom_basket', 'summer_sunflower_pot', 'autumn_pumpkin_patch', 'winter_snow_globe'] as const;

/** The real-world season a seasonal decor piece belongs to, or null for every other item. */
export function seasonalDecorSeason(id: string): Season | null {
  return CATALOG[id]?.season ?? null;
}

// ---- Enrichment Draw pool (Wave 1) ----
export const ENRICHMENT_POOL: Array<{ id: string; weight: number }> = [
  { id: 'twig_bundle', weight: 12 },
  { id: 'dry_grass_tuft', weight: 9 },
  { id: 'herb_bunch', weight: 8 },
  { id: 'lattice_ball', weight: 8 },
  { id: 'jingle_ball', weight: 8 },
  { id: 'coil_spring', weight: 7 },
  { id: 'treat_cylinder', weight: 5 },
  { id: 'snuffle_mat', weight: 5 },
  { id: 'millet_bell', weight: 5 },
  { id: 'seed_plinko', weight: 4 },
  { id: 'shallow_splash_pan', weight: 5 },
  { id: 'double_splash_pans', weight: 4 },
  { id: 'ceramic_fountain_bath', weight: 4 },
  { id: 'pvc_a_frame_gym', weight: 4 },
  { id: 'bark_branch_perch', weight: 4 },
  { id: 'window_sill_sunbar', weight: 4 },
  { id: 'rope_ring_swing', weight: 4 },
  { id: 'wide_plank_swing', weight: 4 },
  { id: 'cardboard_cubby', weight: 4 },
  { id: 'seagrass_tunnel', weight: 3 },
  { id: 'fleece_donut_bed', weight: 3 },
  { id: 'corner_cloth_tent', weight: 3 },
  { id: 'cozy_ramp', weight: 5 },
  { id: 'low_padded_ramp', weight: 6 },
  { id: 'grippy_carpet_staircase', weight: 6 },
  { id: 'switchback_ramp', weight: 5 },
  { id: 'rope_rail_sky_bridge', weight: 4 },
  { id: 'wobble_balance_plank', weight: 5 },
  { id: 'stepping_stone_hoppers', weight: 5 },
  { id: 'seagrass_basket_nest', weight: 5 },
  { id: 'fruit_crate_condo', weight: 4 },
  { id: 'mossy_arch_igloo', weight: 4 },
  { id: 'wooden_loft_hideout_box', weight: 4 },
  { id: 'wide_flat_wall_shelf', weight: 5 },
  { id: 'corner_lookout_platform', weight: 5 },
].map((e) => ({ id: e.id === 'shallow_splash_pan' ? 'splash_pan' : e.id, weight: e.weight }));

// Patch duplicate weight key collision from alias above (twig_bundle intentionally has 12).
ENRICHMENT_POOL.forEach((e) => {
  if (!CATALOG[e.id]) throw new Error(`Unknown enrichment catalog item: ${e.id}`);
});

// ---- Legendary Gacha pool ----
export const LEGENDARY_DECOR_IDS = [
  'legendary_rainfall_fountain',
  'legendary_stained_glass_window',
  'legendary_hanging_loft_gym',
  'legendary_sunbeam_bed',
  'legendary_seed_bar',
  'legendary_ornament_mobile',
  'legendary_faux_tree',
  'legendary_cardboard_castle',
] as const;

export const MYSTERY_CRATE_IDS = [
  'mystery_crate_fantail',
  'mystery_crate_jacobin',
  'mystery_crate_frillback',
  'mystery_crate_lahore',
  'mystery_crate_archangel',
  'mystery_crate_king',
  'mystery_crate_oriental_frill',
] as const;

export const LEGENDARY_POOL: Array<{ id: string; weight: number }> = [
  { id: 'legendary_rainfall_fountain', weight: 10 },
  { id: 'legendary_stained_glass_window', weight: 10 },
  { id: 'legendary_hanging_loft_gym', weight: 10 },
  { id: 'legendary_sunbeam_bed', weight: 10 },
  { id: 'legendary_seed_bar', weight: 9 },
  { id: 'legendary_ornament_mobile', weight: 9 },
  { id: 'legendary_faux_tree', weight: 8 },
  { id: 'legendary_cardboard_castle', weight: 8 },
  { id: 'mystery_crate_fantail', weight: 9 },
  { id: 'mystery_crate_jacobin', weight: 9 },
  { id: 'mystery_crate_frillback', weight: 9 },
  { id: 'mystery_crate_lahore', weight: 7 },
  { id: 'mystery_crate_archangel', weight: 7 },
  { id: 'mystery_crate_king', weight: 6 },
  { id: 'mystery_crate_oriental_frill', weight: 6 },
];

export const LEGENDARY_ALL_IDS: string[] = [...LEGENDARY_DECOR_IDS, ...MYSTERY_CRATE_IDS];

// ---- v1.5 Epic Spin pools: blue (Rare) and green (Common) items taken from the Enrichment pool ----
export const EPIC_RARE_POOL: Array<{ id: string; weight: number }> = ENRICHMENT_POOL.filter((e) => itemTier(e.id) === 'blue');
export const EPIC_COMMON_POOL: Array<{ id: string; weight: number }> = ENRICHMENT_POOL.filter((e) => itemTier(e.id) === 'green');

export function isMysteryCrate(id: string): boolean {
  return (MYSTERY_CRATE_IDS as readonly string[]).includes(id);
}

export function isLegendaryDecor(id: string): boolean {
  return (LEGENDARY_DECOR_IDS as readonly string[]).includes(id);
}

export function crateMorph(id: string): MorphId | null {
  return CATALOG[id]?.crates ?? null;
}

// ---- Shop metadata ----
export interface ShopToolDef {
  id: string;
  name: string;
  blurb: string;
  emoji: string;
  price: number;
  effect: string;
}

export const BENCH_TOOLS: ShopToolDef[] = [
  { id: 'precision_scissors', name: 'Curved-Tip Precision Scissors', blurb: 'Wider snip gap on thread and wrap targets. Fewer pinch slips.', emoji: '✂️', price: 160, effect: 'Bigger aimAndSnip gaps' },
  { id: 'illuminated_loupe', name: 'Illuminated Loupe', blurb: 'Brighter coil highlights so every green gap pops.', emoji: '🔍', price: 210, effect: 'Highlights all green snip gaps' },
  { id: 'plush_bolster', name: 'Plush Recovery Bolster', blurb: 'A soft donut cushion that slows the Calm drain during mini-games.', emoji: '🛟', price: 190, effect: 'Calm drains 40% slower' },
];
export const TOOL_IDS = BENCH_TOOLS.map((t) => t.id);

export interface ShopUpgradeDef {
  id: string;
  name: string;
  blurb: string;
  emoji: string;
  price: number;
  effect: string;
}

export const BUSYWORK_UPGRADES: ShopUpgradeDef[] = [
  { id: 'gravity_feeder', name: 'Gravity Seed Feeder', blurb: 'Slowly tops up the seed bowl when it runs low.', emoji: '🥣', price: 180, effect: 'Auto-refills seed bowl' },
  { id: 'oversized_splash_tray', name: 'Oversized Splash Tray', blurb: 'Upgrades the starter splash tray so it holds more water and stays splashy longer.', emoji: '🛁', price: 220, effect: 'Bigger splash tray, slower drain' },
  { id: 'easy_clean_liners', name: 'Easy-Clean Perch & Bath Liners', blurb: 'Tapping a mess on a liner clears the whole nearby zone in one swipe.', emoji: '🧻', price: 140, effect: 'Zone-clean messes in one tap' },
  { id: 'auto_top_off_waterer', name: 'Auto-Top-Off Waterer', blurb: 'A clever float valve keeps clean water topped off automatically.', emoji: '🚰', price: 320, effect: 'Auto-tops water bowls' },
];
export const UPGRADE_IDS = BUSYWORK_UPGRADES.map((u) => u.id);

// ---- Room paint swatches ----
export interface RoomPalette {
  id: string;
  name: string;
  unlockLevel: number;
  floorBase: string;
  floorAlt: string;
  floorLine: string;
  wallBase: string;
  wallLow: string;
  wallTrim: string;
  accent: string;
}

export const PALETTES: Record<string, RoomPalette> = {
  honey: { id: 'honey', name: 'Honey Cream', unlockLevel: 1, floorBase: '#eac18e', floorAlt: '#e1b17c', floorLine: '#c8935f', wallBase: '#f9ead6', wallLow: '#f1d6b8', wallTrim: '#fff7ec', accent: '#ff8066' },
  sage: { id: 'sage', name: 'Sage Garden', unlockLevel: 2, floorBase: '#d9c8a3', floorAlt: '#cfbd97', floorLine: '#b29d75', wallBase: '#e6f0de', wallLow: '#cfe2c4', wallTrim: '#f7fbf2', accent: '#4fae93' },
  butter: { id: 'butter', name: 'Butter Biscuit', unlockLevel: 2, floorBase: '#f0cc8c', floorAlt: '#e8bf7f', floorLine: '#cfa05e', wallBase: '#fff3cf', wallLow: '#f8e1a7', wallTrim: '#fffaf0', accent: '#f0a93d' },
  sky: { id: 'sky', name: 'Sky Balcony', unlockLevel: 3, floorBase: '#d9c3aa', floorAlt: '#cfb89e', floorLine: '#b0997f', wallBase: '#dceff7', wallLow: '#bfdfee', wallTrim: '#f5fcff', accent: '#3e9dc8' },
  rose: { id: 'rose', name: 'Rose Petal', unlockLevel: 3, floorBase: '#e8c5ae', floorAlt: '#dfb9a1', floorLine: '#c59880', wallBase: '#fbe3e0', wallLow: '#f3c9c5', wallTrim: '#fff6f4', accent: '#e86f88' },
  lavender: { id: 'lavender', name: 'Lavender Loft', unlockLevel: 4, floorBase: '#dbcbb8', floorAlt: '#d0bea9', floorLine: '#b29f89', wallBase: '#ece3fa', wallLow: '#d9caef', wallTrim: '#faf7ff', accent: '#8a70c9' },
  mint: { id: 'mint', name: 'Mint Sorbet', unlockLevel: 4, floorBase: '#cbd8c0', floorAlt: '#bfceb2', floorLine: '#a0b091', wallBase: '#e3f5eb', wallLow: '#c7e8d7', wallTrim: '#f7fffa', accent: '#3fae8c' },
  // ---- Wave 2 (v1.1): extra wall & floor paint swatches (work in Room 1 and Room 2) ----
  seafoam: { id: 'seafoam', name: 'Seafoam Shore', unlockLevel: 2, floorBase: '#cfe0d6', floorAlt: '#c2d6ca', floorLine: '#9dbbb0', wallBase: '#e7f6f0', wallLow: '#c8e8dd', wallTrim: '#f8fffc', accent: '#3ba39a' },
  apricot: { id: 'apricot', name: 'Apricot Jam', unlockLevel: 2, floorBase: '#f0c9a4', floorAlt: '#e7bd96', floorLine: '#cf9f76', wallBase: '#ffeedd', wallLow: '#f9d9bd', wallTrim: '#fffaf3', accent: '#ef8f5f' },
  terracotta: { id: 'terracotta', name: 'Terracotta Loft', unlockLevel: 3, floorBase: '#dfb59a', floorAlt: '#d4a78b', floorLine: '#b98a6f', wallBase: '#f7ddd0', wallLow: '#eec5b3', wallTrim: '#fff4ee', accent: '#c85f44' },
  twilight: { id: 'twilight', name: 'Twilight Perch', unlockLevel: 4, floorBase: '#c9c3d6', floorAlt: '#bdb6cc', floorLine: '#9f97b1', wallBase: '#e6e2f4', wallLow: '#cfc9e6', wallTrim: '#f8f6ff', accent: '#6c63b5' },
};

export function palettesForLevel(level: number): RoomPalette[] {
  return Object.values(PALETTES).filter((p) => p.unlockLevel <= level);
}

export function poolOdds(pool: Array<{ id: string; weight: number }>): Array<{ id: string; name: string; pct: string; weight: number }> {
  const total = pool.reduce((s, e) => s + e.weight, 0);
  return pool.map((e) => ({ id: e.id, name: CATALOG[e.id]?.name ?? e.id, pct: ((e.weight / total) * 100).toFixed(1) + '%', weight: e.weight }));
}
