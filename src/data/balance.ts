// SINGLE SOURCE OF TRUTH for tunable prices, odds, timers and caps.
// Tune cozy-vs-consequence here; UI and simulation read these constants.

export const BALANCE = {
  SAVE_VERSION: 2,
  MAX_MIGRATION_VERSION: 3,

  // Caps and room rules
  ROOM_CAP: 12,
  // v1.8: Room Expansion upgrade: two paid tiers per room, each adds +4 bird slots (12 -> 16 -> 20).
  ROOM_EXPANSION: { slotsPerTier: 4, maxTier: 2, costs: [400, 800] },
  MESS_CAP: 10,
  PROP_CAP: 25,
  QUARANTINE_BASE_SLOTS: 2,
  MAX_ALUMNI: 10,
  GRID_SIZE: 10,
  ROOM_TILES_XY: 10,
  WALL_COLS: 10,
  WALL_ROWS: 4,
  FRESH_TOY_SEC: 120,

  // Carrier
  CARRIER_CAPACITY: { 1: 1, 2: 2, 3: 3 } as Record<1 | 2 | 3, number>,
  CARRIER_TIER_3_HAS_DIVIDER: true,
  // Tier 2 has no divider: one check when a contagious bird rides home beside a healthy one.
  CARRIER_TIER_2_SPREAD_CHANCE: 0.2,

  // Permanent-resident soft-lock guard: daily RP stipend so Room 2 stays reachable.
  SANCTUARY_STIPEND: { perResident: 50, max: 200 },

  // Wild city intake stats: High-Care requires real care time, not one instant treat.
  INTAKE: {
    healthMin: 45,
    healthMax: 60,
    happinessMin: 35,
    happinessMax: 45,
    trustMin: 0,
    trustMax: 10,
  },
  FOOD_BUNDLE_DISCARD: 0,

  // Wave 2 city zones (seed biases live in src/data/cityZones.ts; multipliers here)
  CITY: {
    trainBreadChanceMult: 2.2,
    rooftopDomesticMult: 2.4,
    winterFluffedMult: 2.6,
    windFeatherIntervalSec: 6.5,
    maxCityZoneUnlockRp: 800,
  },
  // Wave 2 food room perks (hand-treat side effects)
  FOOD_PERKS: {
    sunflowerRestShaveMs: 3 * 60 * 1000, // Sunflower Hearts: shaves 3 min off the recovery timer (once per case)
    gritEggBoostPct: 0.3, // Pigeon Grit: the current egg incubates 30% faster (once per egg)
  },

  // Movement / AI
  AI_MIN_THINK_SEC: 0.25,
  AI_MAX_THINK_SEC: 0.5,
  UNSTUCK_SEC: 5,
  BOND_TICK_SEC: 0.25,
  BOND_GAIN_PER_SEC_NEAR_NEST: 2.2,
  BOND_MAX: 100,

  // City capture
  CAPTURE: {
    ringCycleSec: 2.15,
    sweetCenter: 0.5,
    baseHalfWidth: 0.13, // fraction of full ring travel
    favoriteBonusHalfWidth: 0.05,
    perfectHalfWidth: 0.045,
    favoriteTreatCalm: 22,
    otherTreatCalm: 8,
    matchingBaitCalm: 10,
    otherBaitCalm: 2,
    calmMax: 100,
    scuffleWobble: 0.08,
    throwCooldownSec: 0.35,
    pileLifetimeThrows: 3,
  },

  // Observation
  OBSERVATION_HEALTHY_SCANS: 3,
  OBSERVATION_XP: 15,
  ALUMNI_WAVE_XP: 5,
  ALUMNI_SPAWN_CHANCE: 0.35,
  BREAD_HAZARD_CHANCE: 0.28,
  BREAD_LIFETIME_SEC: 26,

  // Care Bench
  BENCH: {
    tareSec: 0.9,
    weighSec: 2.2,
    glucoseShavePct: 0.15,
    wrongDiagnosisHappiness: -8,
    wrongDiagnosisHealth: -5,
    calmMax: 100,
    calmDrainPerSec: 0.75,
    calmRecoverPerSec: 4.5,
    idleRecoverAfterSec: 2.2,
    bolsterCalmDrainMult: 0.6,
    towelRestSec: 4,
    towelRestCalmGain: 28,
  },

  // v1.43: Speed Ups take time off one timed wait (recovery rest, treated-water timer or DNA test).
  // v1.44: one Speed Up takes 1 minute off; if less than 1 minute is left, it ends the wait.
  SPEED_UP: {
    starter: 5, // free Speed Ups every new keeper starts with
    price: 40, // RP per Speed Up in the Store
    msPerUse: 60_000, // wait time removed by one Speed Up
  },

  // Ailment durations / outcomes
  HEAL: {
    // v1.39: the First Play Guide's first patient rests 45 s, so the guided first loop stays short.
    guideFirstHealMs: 45 * 1000,
    stringfootMs: 10 * 60 * 1000,
    wingMs: 25 * 60 * 1000,
    legMs: 25 * 60 * 1000,
    openWoundMs: 20 * 60 * 1000,
    cankerStageMs: 10 * 60 * 1000,
    cankerStages: 3,
    bandedMs: 5 * 60 * 1000,
    // Illness courses (3 timed medicated-water doses)
    respStageMs: 10 * 60 * 1000,
    fluffedStageMs: 10 * 60 * 1000,
    fluffedStages: 3,
    cocciStageMs: 8 * 60 * 1000, // ~25 min over 3 doses
    cocciStages: 3,
    sourCropMs: 20 * 60 * 1000,
    // Wave 2 ailments
    mitesMs: 15 * 60 * 1000,
    pmvMs: 40 * 60 * 1000,
    vetTransportMs: 8 * 60 * 60 * 1000, // overnight avian vet van transport (wall-clock, ticks offline)
    // v1.12: event-released domestics settle for 10 min; internal worms run 2 x 25 min treated-water stages
    eventReleaseMs: 10 * 60 * 1000,
    wormMs: 25 * 60 * 1000,
    // v1.27: blow-dart injury rests 20 min after the gentle pull and Care Ointment clean.
    dartMs: 20 * 60 * 1000,
    // v1.30: painted event-release bird rests 15 min in a quiet corner after the gentle wash.
    paintWashMs: 15 * 60 * 1000,
    // v1.38: new city rescue cases.
    partialBlindMs: 15 * 60 * 1000,
    blindMs: 15 * 60 * 1000,
    cropBlockMs: 20 * 60 * 1000,
    hawkMs: 20 * 60 * 1000,
    bulliedMs: 15 * 60 * 1000,
  },
  // v1.12: event-released / captive-bred domestics (Park Plaza calm encounter after Trip 1).
  EVENT_RELEASE: {
    spawnRateMin: 0.08,
    spawnRateMax: 0.12,
    bandChance: 0.5, // 50% plain band, 50% no band at all
    weightMin: 340,
    weightMax: 440,
    hungryWeightMin: 300,
    hungryWeightMax: 340,
    paintChance: 0.5, // v1.30: half of event-release encounters arrive painted pink or blue
    settleActiveSec: 120, // quiet-corner settling window in active-play seconds
  },
  // v1.12: internal worms course (2 treated-water stages, 25 min each) + outbreak sanitation bonus.
  WORMS: {
    waterStages: 2,
    durationMs: 25 * 60 * 1000,
    lightWeightMin: 290,
    lightWeightMax: 325,
    outbreakXp: 50,
    rp: 75,
  },
  // v1.12: stylized droppings identification (zero-loss sweep + optional bench tray match).
  DROPPINGS: {
    sweepRp: 3,
    matchXp: 5,
    compareOptionCount: 3,
    distractorCount: 2,
    emptyBowlFillThreshold: 0.05,
  },
  OUTCOMES: {
    // Flawless care on a MILD intake always heals straight (0% surprise). Only SEVERE intakes carry risk.
    stringfootFullHeal: 0.85, // severe: else stub_toe quirk
    wingFullHeal: 0.65, // severe: else wing_droop (35% risk)
    legFullHeal: 0.7, // severe: else mild_limp (30% risk)
    severeDroopRisk: 0.35,
    severeLimpRisk: 0.3,
    severeStubRisk: 0.15,
    dartFullHeal: 0.75, // v1.27: blow-dart injury, else lasting wing droop (25% risk)
    hawkFullHeal: 0.85, // v1.38: hawk-attack, severe intakes only, else lasting wing droop (15% risk)
    wrongMedHappiness: -5,
    wrongMedHealth: 0,
    clinicSampleDose: 1, // v1.6: free Clinic Sample Doses per bottle per real day (only when the bottle is empty AND RP is below its price)
    unwindNoPenalty: true,
  },
  WRAP_STYLES: {
    teal_stars: { name: 'Teal Stars', cls: 'wrap-teal' },
    berry_stripes: { name: 'Berry Stripes', cls: 'wrap-berry' },
    sunshine_yellow: { name: 'Sunshine Yellow', cls: 'wrap-sun' },
  } as Record<string, { name: string; cls: string }>,

  // Mini-game consequence dips (never death)
  MINIGAME_PENALTIES: {
    aimPinchSlip: { health: -5, happiness: -6 },
    traceTensionError: { happiness: -6 },
    spiralTightWrap: { health: -5 },
    pulseOverfill: { happiness: -6, health: -2 },
    pulseRush: { happiness: -6 },
    wrongScan: { happiness: -4, health: -2 },
    dartPush: { happiness: -5 },
    dartJerk: { health: -4, happiness: -4 },
    paintScrub: { happiness: -5 }, // v1.30: scrubbing paint too hard (gentle calm-meter dip)
    eyeStartle: { happiness: -3 }, // v1.38: wrong eye pick in the cloudy-eye check
    soundStartle: { happiness: -3 }, // v1.38: wrong chime in the blind sound trail
    cropRush: { happiness: -3 }, // v1.38: rushed circle in the crop massage
    shockStartle: { happiness: -3 }, // v1.38: too-bright lamp in the hawk shock care
    dabRub: { happiness: -2 }, // v1.38: rubbing a sore spot instead of one soft dab
  },

  // Trust / Happiness / Health
  TRUST: {
    favoriteTreat: 6,
    calmProximity: 2,
    calmProximityIntervalSec: 45,
    calmProximityTrustCap: 60,
    scritch: 4,
    scritchMinTrust: 25,
    favActivityItem: 3,
    tameTrotMin: 80,
    shyHideoutMax: 35,
  },
  // v1.5 Petting / interaction math: attitude, trust tier, care state and a comfort meter shape each pet.
  INTERACTION: {
    petDailyHappiness: 3,
    petExtraHappiness: 0.5,
    petDailyTrust: 1,
    petComfortGain: 30,
    petComfortDecayPerSec: 5,
    petComfortBreakAt: 85, // refuse pets at or above this
    petComfortResumeBelow: 60, // after a refusal the bird must settle below this
    petMaxPer24h: 3, // v1.5: hard cap, each pigeon accepts at most 3 pets in a rolling 24-hour window
    petLimitWindowMs: 24 * 60 * 60 * 1000,
    petLowTrustMax: 35,
    petHighTrustMin: 80,
    lowTrustHappyMult: 0.75,
    lowTrustComfortMult: 1.2,
    highTrustHappyMult: 1.25,
    highTrustComfortMult: 0.85,
    restingComfortMult: 1.15, // birds in active treatment tire of petting a little faster
    scritchBaseHappiness: 6,
    scritchCalmPct: 0.8, // a head-scritch takes the edge off the comfort meter
    treatFreshSec: 45, // a second hand-treat inside this window is a snack, not a meal
    treatRepeatHappyMult: 0.5,
    treatRepeatTrustMult: 0.5,
    // v1.58 Play (tug-of-war mini-game): daily-first bonus, smaller repeat plays, gentle 3-per-24h limit.
    tugDailyHappiness: 4,
    tugExtraHappiness: 1,
    tugDailyTrust: 2,
    tugMaxPer24h: 3,
    tugLimitWindowMs: 24 * 60 * 60 * 1000,
  },
  ATTITUDE_PET: {
    bold: { happiness: 0.9, trust: 1.0, comfort: 1.2, line: 'puffs up proud' },
    chill: { happiness: 1.0, trust: 1.0, comfort: 0.8, line: 'melts into a happy loaf' },
    goofy: { happiness: 1.25, trust: 1.0, comfort: 0.95, line: 'bobs and coos for more' },
    shy: { happiness: 1.0, trust: 1.5, comfort: 1.25, line: 'leans in, then hides a happy blush' },
    sassy: { happiness: 1.1, trust: 0.8, comfort: 1.2, line: 'fluffs up with a loud coo' },
    homebody: { happiness: 1.1, trust: 1.0, comfort: 0.9, line: 'snuggles in like a warm loaf' },
  },
  NEEDS: {
    happinessDecayPerMinSec: 0.22, // gentle: ~13 over an hour
    healthDecayNeglectPerMinSec: 0.08,
    seedDrainPerBirdPerMin: 0.12, // one full seed bowl lasts ~8 min for 1 bird, ~4 min for 2
    waterDrainPerBirdPerMin: 0.16, // one full water bowl lasts ~6 min for 1 bird, ~3 min for 2
    squabDrainMult: 2,
    autoTopOffThreshold: 0.25,
    gravityRefillPerSec: 0.025,
    autoTopOffPerSec: 0.03,
    messEveryMinSec: 55,
    messEveryMaxSec: 95,
    messHappinessPenalty: 1.2,
    lowWaterHealthPenaltyPerMin: 0.5,
    crowdedHappinessOffset: -10,
    freshToyBonusMult: 1.25,
    favFoodHappinessMult: 2,
    windowSunbeamHappiness: 4,
  },

  // Contagion
  CONTAGION: {
    rollIntervalSec: 90,
    infectionChance: 0.2,
    drinkFlagMinSec: 7,
    drinkFlagMaxSec: 11,
    outbreakXp: 50,
    cleanBowlFillMin: 0.85,
    quarantineTempExtraPerInfected: 1,
  },

  // Genetics / nests
  GENETICS: {
    featureInheritChance: 0.3, // v1.4: each parent fancy trait passes to a chick independently at 30%
    eggSec: 15 * 60,
    feggActiveSec: 45 * 60,
    feggShortcutMs: 3.5 * 60 * 60 * 1000, // 3-4 hour wall-clock shortcut
    squabSec: 20 * 60,
    fledglingSec: 25 * 60,
    nestTwigsNeeded: 3,
    nestLingerSecForEgg: 22, // bonded pair lingering near a twig-built nest
    layChancePerCheck: 0.45,
    layCheckIntervalSec: 20,
    morphParentA: 0.5,
    morphParentB: 0.4,
    recessiveChance: 0.1,
    parentLockMessage: 'Parents are raising their young in this room until the fledgling is grown.',
  },

  // Wave 3: Outdoor Aviary joy flights. Healthy adult residents hop into the air between perches and floor spots.
  AVIARY: {
    flightChance: 0.22, // chance per free think when a bird decides to fly instead of walking
    flightMinSec: 1.8,
    flightMaxSec: 2.8,
    flightPeakMin: 1.35,
    flightPeakMax: 1.95,
  },

  // v1.9: joy flights in every unlocked room. Rescue Room 1 and Room 2 use lower indoor hops
  // so birds never clip through walls, windows or hanging decor. Moving a bird to another room stays optional.
  FLIGHT: {
    roomChance: 0.16, // chance per free think in a Rescue Room
    roomPeakMin: 0.85,
    roomPeakMax: 1.3,
  },

  // XP and RP
  XP: {
    healthyScan: 0, // scanning gives Observation Walk bonus on exit
    capture: 20,
    diagnosisFirstTry: 25,
    minigameComplete: 35,
    outbreakClear: 50,
    wildRelease: 80,
    highCareRelease: 25,
    alumniWave: 5,
    dailyCare: 10,
    // v1.5: small XP for routine care tasks (capped per day by TASKS).
    cleanMess: 5,
    refillBowl: 6,
    sanitizeBowl: 4,
    tossToy: 3,
    placeDecor: 5,
    pet: 3,
    scritch: 8,
    tug: 6,
    treat: 5,
    levelFormulaBase: 100,
    levelFormulaPow: 1.35,
  },
  RP: {
    stringfoot: 45,
    banded_lost: 45,
    wing_injury: 75,
    leg_injury: 75,
    canker: 75,
    wildRelease: 60,
    levelUp: 100,
    dailyCareMin: 10,
    dailyCareMax: 25,
    // v1.5: RP for routine care tasks, spendable on Store items.
    cleanMess: 1,
    refillBowl: 2,
    sanitizeBowl: 1,
    placeDecor: 1,
    scritch: 2,
    tug: 2,
  },
  // v1.16: hidden sex. A DNA test costs a little RP and takes a short wait; an egg reveals the mother for free.
  SEX: {
    dnaCostRp: 15,
    dnaWaitSec: 120,
  },
  // v1.5: Daily caps on task rewards stop dump/refill and pet loops from farming RP or XP.
  TASKS: {
    dailyXpCap: 80,
    dailyRpCap: 30,
  },
  // v1.5: New keeper gift + Epic Spin odds. An Epic Spin can roll a gold Legendary item.
  GACHA: {
    starterEpicSpins: 1,
    starterLegendarySpins: 1, // v1.5: every new keeper gets one free Legendary Spin Gacha pull
    epicGoldChance: 0.2, // 20% gold Legendary
    epicBlueChance: 0.4, // 40% blue Rare; the rest (40%) are green Common
  },
  // v1.6: Bath Time! Tap the 4-tile Bath Time Pool to call every free rescue in the room for a group splash.
  BATH_TIME: {
    durationMs: 16000, // how long the whole-flock splash lasts
    cooldownMs: 180000, // pool rest before the next Bath Time (3 minutes)
    happiness: 5, // each bather gets +5 Happiness once
    xp: 8, // one-time XP for starting a session
    flopMinSec: 4.2, // each splash flop lasts 4.2 s, then dry off and flop again until the session ends
  },
  HIGH_CARE: {
    happiness: 75,
    trust: 40,
    // Both gates are required (AND): high Happiness AND at least Trust 40.
    requireBoth: true,
  },
  // v1.8: Sanctuary adoption for forever residents (lost domestics, fancy crates, birds with a permanent disability).
  ADOPTION: {
    rpPerBird: 50,
    xpPerBird: 30,
    specialCareBonusXp: 15,
    pairBonusXp: 10,
  },

  // Draws & gacha
  DRAWS: {
    baseGoldUpgradeChance: 0.1,
    highCareGoldUpgradeBonus: 0.05,
    releasePityEvery: 5,
    legendaryHardPity: 10,
    enrichmentStreakEvery: 3,
    duplicateTokens: { legendary: 15, enrichment: 3 },
    legendaryDuplicateAutomatic: true,
  },
  TOKENS: {
    legendaryDecorCost: 50,
    mysteryCrateCost: 80,
    choicePackCost: 10, // Choice Pack: guaranteed Uncommon/Rare Enrichment pick + 2 fancy twig bundles
    choicePackTwigs: 2,
    twigPackCost: 10,
    twigPackAmount: 3,
    legendarySpinCost: 25, // v1.4: on-demand Legendary spin in the Store Gacha tab
  },

  // Store prices
  SHOP: {
    foods: {
      basic_seed: { price: 15, stack: 10 },
      safflower: { price: 30, stack: 10 },
      peanuts: { price: 55, stack: 8 },
      maple_peas: { price: 75, stack: 8 },
      sunflower_hearts: { price: 45, stack: 10 },
      pigeon_grit: { price: 35, stack: 10 },
    } as Record<string, { price: number; stack: number }>,
    fineMistSprayer: 20,
    wraps: { berry_stripes: 45, sunshine_yellow: 45 } as Record<string, number>,
    tools: {
      precision_scissors: 160,
      illuminated_loupe: 210,
      plush_bolster: 190,
    } as Record<string, number>,
    upgrades: {
      gravity_feeder: 180,
      oversized_splash_tray: 220,
      easy_clean_liners: 140,
      auto_top_off_waterer: 320,
    } as Record<string, number>,
    carrierTier2: 250,
    carrierTier3: 650,
    room2: 800,
    aviary: 1800,
    enrichmentTicket: 400,
    // v1.4: Store "Basic" shelf. Bought items go to the Toy Bin, then get placed in Decorate.
    basicFurniture: {
      twig_bundle: 25,
      cozy_ramp: 60,
      low_padded_ramp: 80,
      stepping_stone_hoppers: 70,
      grippy_carpet_staircase: 140,
      cardboard_cubby: 75,
      seagrass_basket_nest: 65,
      fleece_donut_bed: 90,
      mossy_arch_igloo: 85,
      bark_branch_perch: 95,
      wide_flat_wall_shelf: 120,
      corner_lookout_platform: 110,
      millet_bell: 80,
      splash_pan: 85,
      bath_time_pool: 140,
      snuffle_mat: 90,
    } as Record<string, number>,
    // v1.32: Seasonal loft decor. In-season pieces go to the Toy Bin; the other seasons wait.
    seasonalFurniture: {
      spring_blossom_basket: 120,
      summer_sunflower_pot: 130,
      autumn_pumpkin_patch: 140,
      winter_snow_globe: 160,
    } as Record<string, number>,
  },

  // Starting values
  STARTER: {
    rescuePoints: 120,
    goldenTokens: 0,
    pantry: {
      basic_seed: 20,
      safflower: 6,
      peanuts: 4,
      maple_peas: 2,
      sunflower_hearts: 0,
      pigeon_grit: 0,
    } as Record<string, number>,
    ownedTools: ['basic_vinegar', 'starter_scale', 'towel_basket'],
    ownedWrapStyles: ['teal_stars'],
    // Free Starter Kit waiting in the Toy Bin (empty-start room).
    toyBin: [
      { itemId: 'seed_bowl', qty: 1, noveltyBoost: false },
      { itemId: 'water_bowl', qty: 1, noveltyBoost: false },
      { itemId: 'cardboard_cubby', qty: 1, noveltyBoost: false },
    ],
  },
  WINDOW_CUT_COST: 60, // RP per extra screened window after the first free voucher

  // Level unlocks
  LEVEL_UNLOCKS: [
    { level: 2, swatches: ['sage', 'butter', 'seafoam', 'apricot'], poster: 'poster_flock', guidePage: 'hygiene' },
    { level: 3, swatches: ['sky', 'rose', 'terracotta'], poster: 'poster_sunbeam', guidePage: 'genetics' },
    { level: 4, swatches: ['lavender', 'mint', 'twilight'], poster: 'poster_pebble', guidePage: 'emergency' },
  ] as Array<{ level: number; swatches: string[]; poster: string; guidePage: string }>,

  // v1.3 day-to-day: settling-in window and Day 1-7 daily care check-in rewards.
  SETTLING_MS: 10 * 60 * 1000,
  DAILY_STREAK: {
    cycleDays: 7,
    rewards: [
      { rp: 20, xp: 10, tokens: 0 },
      { rp: 25, xp: 15, tokens: 0 },
      { rp: 30, xp: 20, tokens: 0 },
      { rp: 40, xp: 25, tokens: 0 },
      { rp: 50, xp: 30, tokens: 0 },
      { rp: 60, xp: 40, tokens: 0 },
      { rp: 80, xp: 50, tokens: 1 },
    ],
  },

  // Testing god mode (Settings switch): free purchases, no locks, no caps, no care gates.
  GOD_MODE: {
    rp: 999_000,
    tokens: 9_999,
    spins: 99,
    cutVouchers: 99,
    speedUps: 99,
    foods: 99,
    roomCap: 99,
    carrierCap: 99,
  },

  // v1.9 fun & care loops
  COO: { bonusRp: 15, happyMult: 2 },
  COMBO: {
    windowMs: 6000,
    tiers: [
      { count: 3, label: 'Nice!', icon: '✨', rp: 5 },
      { count: 5, label: 'Sweet!', icon: '💞', rp: 10 },
      { count: 7, label: 'Best Friends!', icon: '🏆', rp: 20 },
    ],
  },
  ALBUM: {
    rewards: [
      { pins: 6, rp: 200, label: '200 RP' },
      { pins: 12, rp: 150, epicSpins: 1, label: '150 RP + 1 Epic Spin' },
      { pins: 20, rp: 500, goldenTokens: 5, label: '500 RP + 5 Golden Tokens' },
    ],
  },
  IDLE: { everyMinSec: 5, everyMaxSec: 11, quirkSec: 2.2, napSec: 3.4 },
  // v1.10 interaction batch: daily hidden golden feather and the quick mess-cleaning streak.
  FEATHER_HUNT: { rp: 25, xp: 8, minTile: 1, maxTile: 7 },
  TIDY_STREAK: { windowMs: 25000, every: 3, rp: 8 },
  // v1.13 level-up gift: pick one of three face-down cards. One gift per level gained.
  LEVEL_GIFT: {
    rewards: [
      { kind: 'rp', amount: 30, weight: 40, icon: '⭐', label: '+30 RP' },
      { kind: 'rp', amount: 70, weight: 25, icon: '⭐', label: '+70 RP' },
      { kind: 'tokens', amount: 2, weight: 20, icon: '🪙', label: '+2 Golden Tokens' },
      { kind: 'epicSpin', amount: 1, weight: 15, icon: '✨', label: '+1 Epic Spin' },
    ],
  },
  // v1.13 short daily goals: finish all three (1-2 minutes of play) for a small gift box.
  DAILY_GOALS: { pet: 3, clean: 2, scout: 1, rewardRp: 40, rewardXp: 15 },
  // v1.13 Mystery Feather Bag: one free pull every 3 hours. Usually RP, sometimes tokens, rarely a room gift.
  FEATHER_BAG: {
    cooldownMs: 3 * 60 * 60 * 1000,
    rpMin: 15, rpMax: 40,
    tokenChance: 0.25, tokensMin: 1, tokensMax: 2,
    decorChance: 0.08,
    decorPool: ['lattice_ball', 'jingle_ball', 'coil_spring', 'millet_bell', 'snuffle_mat', 'seagrass_tunnel', 'wide_flat_wall_shelf', 'corner_lookout_platform', 'rope_ring_swing', 'bark_branch_perch', 'window_sill_sunbar', 'fleece_donut_bed'],
  },

  // Simulation cadence
  AUTOSAVE_SEC: 8,
  DT_CLAMP: 0.1,
  SAVE_KEY: 'mpr_save',
  SAVE_BACKUP_KEY: 'mpr_save_backup',
  // v1.28: damaged primary saves are kept here for recovery instead of overwriting the good backup.
  SAVE_CORRUPT_KEY: 'mpr_save_corrupt',
  CODE_PREFIX: 'MPR1',
} as const;

export type Balance = typeof BALANCE;

export function xpForNextLevel(level: number): number {
  return Math.round(BALANCE.XP.levelFormulaBase * Math.pow(Math.max(1, level), BALANCE.XP.levelFormulaPow));
}

export function healDurationMs(ailment: string, stage = 1): number {
  switch (ailment) {
    case 'stringfoot':
      return BALANCE.HEAL.stringfootMs;
    case 'wing_injury':
      return BALANCE.HEAL.wingMs;
    case 'leg_injury':
      return BALANCE.HEAL.legMs;
    case 'banded_lost':
      return BALANCE.HEAL.bandedMs;
    case 'open_wound':
      return BALANCE.HEAL.openWoundMs;
    case 'canker':
      return BALANCE.HEAL.cankerStageMs;
    case 'respiratory_infection':
    case 'respiratory_fluffed':
      return BALANCE.HEAL.respStageMs;
    case 'coccidiosis':
      return BALANCE.HEAL.cocciStageMs;
    case 'sour_crop':
      return BALANCE.HEAL.sourCropMs;
    case 'feather_mites':
      return BALANCE.HEAL.mitesMs;
    case 'pmv_wobble':
      return BALANCE.HEAL.pmvMs;
    case 'puncture_vet':
      return BALANCE.HEAL.vetTransportMs;
    case 'event_release_domestic':
      return BALANCE.HEAL.eventReleaseMs;
    case 'internal_worms':
      return BALANCE.HEAL.wormMs;
    case 'blow_dart':
      return BALANCE.HEAL.dartMs;
    case 'event_painted':
      return BALANCE.HEAL.paintWashMs;
    case 'partial_blind':
      return BALANCE.HEAL.partialBlindMs;
    case 'blind':
      return BALANCE.HEAL.blindMs;
    case 'crop_blockage':
      return BALANCE.HEAL.cropBlockMs;
    case 'hit_by_car':
      return BALANCE.HEAL.vetTransportMs;
    case 'hawk_attack':
      return BALANCE.HEAL.hawkMs;
    case 'bullied_scalp':
      return BALANCE.HEAL.bulliedMs;
    default:
      return 0;
  }
}

export function swarmDrain(minSec: number, baselinePerMin: number): number {
  return (baselinePerMin / 60) * minSec;
}
