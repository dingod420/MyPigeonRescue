import type { MedId } from '../data/meds';

/** v1.32: real-world calendar season used by Seasonal loft decor (from the device's local date). */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

/** v1.46: first-launch tutorial choice. 'unset' = the welcome card still has to ask. */
export type TutorialChoice = 'unset' | 'play' | 'skip';

// Shared data contracts for My Pigeon Rescue.
// Wave 1 fields are live. Wave 2/3 enum members and rooms exist so saves migrate forward safely.

export type MorphId =
  | 'blue_bar'
  | 'checker'
  | 't_pattern'
  | 'red_bar'
  | 'grizzle'
  | 'pied'
  | 'ash_red'
  | 'solid_white'
  | 'fantail'
  | 'jacobin'
  | 'frillback'
  | 'lahore'
  | 'archangel'
  | 'lavender_bar'
  | 'bronze_check'
  | 'king'
  | 'oriental_frill'
  // v1.4 breed roster: city morphs, tier 2 morphs, fancy expansions and super-rare sightings
  | 'spread_black'
  | 'brown_bar'
  | 'dilute_silver'
  | 'almond'
  | 'golden_winged'
  | 'mosaic'
  | 'ice_pigeon'
  | 'harlequin'
  | 'homer'
  | 'release_dove'
  | 'runt'
  | 'roller'
  | 'old_german_owl'
  | 'pouter'
  | 'trumpeter'
  | 'modena'
  | 'capuchine'
  | 'silky_fantail';

export type BreedFeatureId =
  | 'fantail_tail'
  | 'jacobin_ruff'
  | 'frillback_curls'
  | 'lahore_chest'
  | 'archangel_crest'
  | 'owl_frill'
  | 'pouter_crop'
  | 'trumpeter_muffs'
  | 'satinette_lace'
  | 'modena_tail'
  | 'capuchine_hood'
  | 'silky_fantail';

export type AttitudeId = 'bold' | 'chill' | 'goofy' | 'shy' | 'sassy' | 'homebody';
// v1.9 Flock Album: milestones shown as stickers on a bird's enamel pin.
export type AlbumMilestone = 'petted' | 'scritch' | 'treat' | 'coo' | 'healed' | 'adopted' | 'released';
export interface AlbumPin {
  id: string; // original bird id
  name: string;
  morph: MorphId;
  attitude: AttitudeId;
  firstCaredAtMs: number;
  milestones: AlbumMilestone[];
}
export type ItemTier = 'green' | 'blue' | 'gold'; // v1.5 RPG-style item ranks: common, rare, legendary
export type FoodId = 'basic_seed' | 'safflower' | 'peanuts' | 'maple_peas' | 'sunflower_hearts' | 'pigeon_grit';
export type CityFoodId = FoodId | 'bread_npc';
export type ActivityId = 'splash' | 'nest' | 'forage' | 'swing' | 'window' | 'hideout';
export type AilmentId =
  | 'none'
  | 'stringfoot'
  | 'wing_injury'
  | 'leg_injury'
  | 'open_wound'
  | 'canker'
  | 'banded_lost'
  | 'respiratory_infection'
  | 'respiratory_fluffed' // legacy alias key for respiratory_infection (kept for old saves/tests)
  | 'coccidiosis'
  | 'sour_crop'
  | 'feather_mites'
  | 'pmv_wobble'
  | 'puncture_vet'
  | 'event_release_domestic'
  | 'internal_worms'
  | 'blow_dart'
  | 'event_painted'
  // v1.38: new city rescue cases
  | 'partial_blind'
  | 'blind'
  | 'crop_blockage'
  | 'hit_by_car'
  | 'hawk_attack'
  | 'bullied_scalp';
/** v1.12: stylized droppings clue cards (colorblind-safe: each pairs color with shape + icon + label). */
export type DroppingTypeId =
  | 'healthy_firm'
  | 'bright_emerald_starved'
  | 'foamy_yellow_mustard'
  | 'loose_rust_reddish'
  | 'stringy_coil_specks'
  | 'excess_watery_clear'
  | 'undigested_whole_seed';
/** v1.12: a saved dropping clue. Retained on the bird even after the floor mess is swept. */
export interface DroppingSample {
  id: string;
  birdId: string;
  typeId: DroppingTypeId;
  recordedAtActiveSec: number;
  inspected: boolean;
  linkedAilmentHint: AilmentId | null;
}
export type IntakeSeverity = 'mild' | 'severe';
export type LifeStage = 'egg' | 'squab' | 'fledgling' | 'adult';
export type RoomZoneId = 'room_1' | 'room_2' | 'aviary_1';
export type BirdRoomId = RoomZoneId | `quarantine_${number}` | 'city';
export type Origin = 'wild' | 'banded_domestic' | 'mystery_crate' | 'hatched_wild' | 'hatched_domestic' | 'event_release';
export type BaitProfile = 'standard' | 'shy' | 'bold_rare' | 'fancy' | 'weak';
export type DisabilityType = 'wing_droop' | 'mild_limp' | 'stub_toe' | 'wobble' | 'partial_blind' | 'blind';
export type WallSide = 'back' | 'left';
export type CityZoneId = 'park_plaza' | 'rooftop_terrace' | 'train_station' | 'winter_plaza';
/** v1.16: hidden true sex of a pigeon. The player learns it from a DNA test or an egg. */
export type BirdSex = 'male' | 'female';
/** v1.30: bright event paint colour on a painted event-release pigeon. */
export type EventPaintColor = 'pink' | 'blue';

export interface Pigeon {
  id: string;
  name: string;
  roomId: BirdRoomId;
  origin: Origin;
  morph: MorphId;
  breedFeatures?: BreedFeatureId[]; // v1.4 modular fancy traits (independent per trait when chicks hatch)
  attitude: AttitudeId;
  favFood: FoodId;
  favFoodDiscovered?: boolean;
  settlingUntilMs?: number;
  favActivity: ActivityId;
  weightGrams: number; // 280 - 420
  idBandColor: string | null; // Free cosmetic plastic clip band
  hasRescueLegBand: boolean; // Stamped metallic / domestic band
  bandCode?: string;
  ailment: AilmentId;
  treatmentStage: number; // 0 = untreated, increments per check-in / water stage
  healCompleteAtMs: number | null; // Real-time epoch ms (offline healing)
  wrapStyleId: string | null; // Visible colored vet wrap / splint until unwrap
  isContagious: boolean;
  hasPermanentDisability: boolean;
  disabilityType?: DisabilityType;
  lifeStage: LifeStage;
  stageProgressSec: number; // Active-play timer only
  health: number; // 0 - 100
  happiness: number; // 0 - 100
  trust: number; // 0 - 100 (NEVER decays)
  bondTargetId: string | null;
  bondScore: number; // 0 - 100
  isBondedMate: boolean;
  pos: [number, number, number];

  // Wave 1 runtime/support fields (all optional for older saves)
  homeRoomId?: RoomZoneId; // home room for quarantined or city-bound birds
  qRoomId?: RoomZoneId; // room whose quarantine the bird is in
  pendingTriage?: boolean; // admitted from city, waiting at Care Bench
  isAlumni?: boolean; // city visitor from releasedAlumni
  baitProfile?: BaitProfile;
  inCarrier?: boolean; // city capture, currently in carrier
  sipShave?: boolean; // glucose + vitamin sip applied (15% time shave)
  medId?: MedId | null; // v1.2: vet-prescribed medicine matched at the Care Bench for illness cases
  wrongDiagnosisGuesses?: number;
  careRewarded?: boolean; // initial treatment XP/RP already awarded
  admittedAtMs?: number;
  lastScritchDay?: string | null;
  lastTreatDay?: string | null;
  twigCarried?: boolean; // runtime-ish flag for AI
  personalityRolled?: boolean;
  diagnosisXpAwarded?: boolean;
  // ---- v1.4 hardening fields (optional for old saves) ----
  quarantineSlot?: number | null; // 0/1 = physical totes, 2+ = virtual overflow shelf by the Care Bench
  qBowl?: { isTreated: boolean; stagesDone: number; medId?: MedId | null; treatStagesDone?: number; lastTreatedAtMs?: number | null } | null; // free embedded medicated-water bowl for quarantine slots
  inRoomInfection?: boolean; // caught canker inside the room: 1-tap isolate + water course (skips full bench)
  lastPetDate?: string | null; // YYYY-MM-DD local: once-per-day gentle pet bonus
  petComfort?: number; // 0..100: how wiggly the bird feels; decays with real time
  petComfortAtMs?: number; // real time when petComfort was last measured
  petBreakHold?: boolean; // after a wiggle-out, wait until comfort settles before the next pet
  lastPetAtMs?: number; // real time of the last pet
  petTimesMs?: number[]; // v1.5: timestamps of recent pets (max 3 per pigeon per rolling 24 hours)
  lastTugDay?: string | null; // v1.58: YYYY-MM-DD local, first tug-of-war of the day gives the daily bonus
  tugTimesMs?: number[]; // v1.58: timestamps of recent tug-of-war games (max 3 per pigeon per rolling 24 hours)
  lastTreatAtMs?: number; // real time of the last hand-treat
  parentIds?: [string, string] | null; // hatched chicks: parent bird ids
  lineageIds?: string[]; // parents + ancestors; blocks parent/child and sibling bonding
  // ---- Wave 2 (v1.1) fields ----
  sunflowerBoosted?: boolean; // Sunflower Hearts room perk already used for this case
  gritBoosted?: boolean; // Grit egg-incubation boost already used for the current egg/nest
  atVet?: boolean; // Away with the avian vet van (stored in SaveState.pendingVetReturns)
  // ---- v1.2 Ailments / Med Cabinet fields ----
  treatStagesDone?: number; // 0..3 water-course doses completed
  activeMedId?: MedId | null; // matched medicine for the running course
  lastTreatedAtMs?: number | null;
  readyToUnwrap?: boolean; // physical injury finished its timer; ready for the crisp unwrap tap
  vitaminBoostApplied?: boolean; // Glucose + Vitamins -15% time boost used for this recovery cycle
  needsMiteTreatment?: boolean; // v1.4: every wild rescue carries feather mites alongside its main ailment
  miteMedGiven?: boolean; // v1.4: Mite Mist has been applied to this bird's mites
  intakeSeverity?: IntakeSeverity; // mild = flawless care always heals straight; severe carries the risk
  ointmentApplied?: boolean; // open_wound: Care Ointment swipe done before wrapping
  // ---- v1.12 Event-Released Domestics, Internal Worms & Droppings Identification ----
  lastDroppingSample: DroppingSample | null; // saved tray clue; survives sweeping so cleaning never erases a diagnostic clue
  droppingMatchedOnBench: boolean; // +5 XP Diagnostic Bonus granted once per intake/outbreak
  isBandPresent: boolean; // event-release birds may spawn unbanded (false) as well as with a plain band (true)
  noScatter?: boolean; // event-release birds approach the player slowly and never scatter
  settlingUntilActiveSec?: number; // active-play seconds until a newly settled domestic leaves its quiet corner
  trayScrubbed?: boolean; // internal_worms: diluted white vinegar tray scrub logged for this case
  outbreakSanitationXpAwarded?: boolean; // internal_worms: +50 XP outbreak sanitation bonus paid once
  fromOutbreak?: boolean; // internal_worms: case started by 1-tap in-room outbreak isolation
  // ---- v1.30 painted event-release pigeon ----
  paintColor?: EventPaintColor | null; // bright pink or blue event paint; faded off during the gentle wash
  // ---- v1.34 bird card intake note ----
  intakeAilment?: AilmentId | null; // the condition the bird first came in with; kept after recovery and shown on the bird card
  // ---- v1.16 hidden sex ----
  sex?: BirdSex; // hidden true sex; filled on load and at hatch
  sexKnown?: boolean; // player learned it from a DNA test or an egg
  dnaTestAtMs?: number | null; // real-time epoch ms when a running DNA test finishes (null = none)
}

export interface WindowTile {
  wall: WallSide;
  col: number;
  row: number;
}

/** v1.11: an earned achievement plaque hung on a room wall tile. */
export interface WallTrophy {
  uid: string;
  achievementId: string;
  wall: WallSide;
  col: number;
  row: number;
}

export interface PlacedItem {
  uid: string;
  itemId: string;
  x: number; // top-left grid cell (0..9)
  y: number; // top-left grid cell (0..9)
  rotation: 0 | 90 | 180 | 270;
  trustedBirdIds: string[];
  noveltySec: number; // > 0 shows fresh-toy sparkle and boosts happiness
}

export type BowlKind = 'seed' | 'water';

export interface Bowl {
  id: string;
  kind: BowlKind;
  x: number;
  y: number;
  fill: number; // 0..1
  flagged: boolean; // shared-bowl contagion risk
  sanitizeStep: 0 | 1 | 2 | 3; // 0 none, 1 dumped, 2 sprayed, 3 rinsed -> refill clears
  sourceAilment?: AilmentId; // v1.4: illness of the bird that flagged this bowl; spread copies it
  isBath?: boolean;
}

export type MessKind = 'pellet' | 'splash' | 'cloudy';

export interface Mess {
  id: string;
  kind: MessKind;
  x: number;
  y: number;
  contaminated: boolean;
  createdAtSec: number;
  /** v1.12: stylized dropping clue shown on floor pellet messes (showFloorDroppings ON). */
  droppingType?: DroppingTypeId;
  /** v1.12: bird whose dropping produced this floor clue. */
  birdId?: string;
}

export interface LooseProp {
  id: string;
  itemId: string; // twig_bundle, dry_grass_tuft, herb_bunch, lattice_ball, jingle_ball, coil_spring
  kind: LoosePropKind;
  x: number;
  y: number;
  yaw: number;
  ageSec: number;
  usedSec: number;
  carriedBy?: string | null;
  noveltySec?: number;
}

export type LoosePropKind = 'twig' | 'grass' | 'herb' | 'lattice_ball' | 'jingle_ball' | 'coil_spring';

export type NestEggState = 'building' | 'incubating' | 'fegg_cooldown' | 'squab' | 'fledgling';

export interface Nest {
  id: string;
  roomId: RoomZoneId;
  x: number;
  y: number;
  parentAId: string;
  parentBId: string;
  twigs: number; // built from carried sticks, visual mound scale
  eggState: NestEggState;
  eggTimerSec: number; // active-play egg countdown
  feggCooldownSec: number; // active-play fegg cooldown
  feggShortcutAtMs: number | null;
  feggCooldownUntilMs?: number | null; // 3-4 hr real-time wall-clock shortcut
  youngBirdId: string | null;
  furnitureUid?: string | null; // hideout hosting this nest (max 1 active nest per hideout)
  fEggSessionId: number; // session that started fegg cooldown (must see a newer session)
  lastProgressSec: number; // building progress while pair lingers near nest
  activeSessionDone: boolean;
  gritBoosted?: boolean; // Wave 2: Pigeon Grit sped up this egg once
}

export interface RoomState {
  id: RoomZoneId;
  name: string;
  floorTheme: string;
  wallTheme: string;
  furniture: PlacedItem[];
  bowls: Bowl[];
  messes: Mess[];
  props: LooseProp[];
  nests: Nest[];
  windows: WindowTile[];
  wallTrophies: WallTrophy[];
  contagionRiskAccumSec: number;
  contagionDrinkAccumSec: number;
  lastCareBonusDay: string | null;
  outbreakActive?: boolean;
  outbreakHadContagious?: boolean;
  bathTimeUntil?: number; // v1.6: wall-clock ms when the current Bath Time splash ends
  bathTimeReadyAt?: number; // v1.6: wall-clock ms when the pool can start the next Bath Time
}

export interface CityPile {
  id: string;
  x: number;
  z: number;
  radius: number; // scatter spread radius (world units)
  food: CityFoodId;
  expiresSec: number | null;
  createdAtSec: number;
}

export interface CityBreadPile {
  x: number;
  z: number;
  radius: number;
  expiresSec: number;
}

export interface CitySession {
  zoneId: CityZoneId;
  selectedFood: FoodId;
  carrier: string[];
  thrownCount: number;
  piles: CityPile[];
  scannedHealthyIds: string[];
  alumniWaveAwarded: boolean;
  alumniBirdId: string | null;
  breadPile: CityBreadPile | null;
  breadTipShown: boolean;
  breadSweptXpAwarded?: boolean;
  observationBonusAwarded: boolean;
  retryLedgeByBird: Record<string, number>;
  tripStamp: number;
}

export interface PendingCrate {
  id: string;
  itemId: string; // mystery_crate_* id
  roomId: RoomZoneId;
  landedAtMs: number;
}

export interface ToyBinEntry {
  itemId: string;
  qty: number;
  noveltyBoost: boolean;
  /** v1.51: birds that already got the favorite-activity Trust from this item (kept across store/re-place). */
  trustedBirdIds?: string[];
}

/** Wave 3: aviary weather looks. Cosmetic only (light, sky and particles). */
export type WeatherPreset = 'morning' | 'golden_hour' | 'dusk' | 'rain' | 'snow';

export interface Settings {
  musicVol: number; // 0..1
  sfxVol: number; // 0..1
  ambienceVol: number; // 0..1 environment noise volume
  muted: boolean;
  reducedMotion: boolean;
  lockDaylight: boolean; // ON = constant sunny midday lighting
  showFloorDroppings: boolean; // OFF = messes route into splash rings and cloudy spills only
  weatherEnabled: boolean; // Wave 3: aviary weather look on/off
  weatherPreset: WeatherPreset; // Wave 3: picked aviary weather look
  useCustomMusic: boolean; // Wave 3
  godMode: boolean; // Testing switch: free purchases, no locks, no caps, no care gates
}

export interface AchievementEntry {
  progress: number;
  claimed: boolean;
  unlockedAtMs?: number;
}

export interface DrawRecord {
  id: string;
  pool: 'enrichment' | 'legendary';
  itemId: string;
  duplicate: boolean;
  tokens: number;
  atMs: number;
}

export interface DrawQueueItem {
  id: string;
  pool: 'enrichment' | 'legendary';
  tier?: ItemTier; // v1.5: colour rank shown on the draw card
  itemId: string;
  duplicate: boolean;
  title: string;
  subtitle: string;
  icon: string;
  tokensAwarded: number;
  duplicateChoiceOpen?: boolean;
  duplicateKind?: 'enrichment' | 'crate'; // crate duplicates: keep the new bird, or exchange the crate for tokens
  source: string;
}

export interface SaveState {
  saveVersion: number; // 2 = Wave 2 (v1.1); forward-only migrations for 3+
  appVersion?: string; // e.g. '1.0.0'
  savedAtMs: number;
  level: number;
  xp: number;
  rescuePoints: number;
  goldenTokens: number;
  epicSpins: number; // v1.5: free Epic Spins (new keepers start with 1)
  legendarySpins: number; // v1.5: free Legendary Spin Gacha pulls (new keepers start with 1)
  taskRewardDay: string | null; // v1.5: day key for routine task reward caps
  taskXpToday: number;
  taskRpToday: number;
  releaseCount: number;
  releasePityCounter: number; // Hits 5 -> Legendary spin
  legendaryPityCounter: number; // Hits 10 -> guaranteed unowned
  firstTripDone: boolean;
  freeWindowCutVouchers: number; // Starts at 1
  speedUps: number; // v1.43: ⏩ Speed Ups owned; one takes 1 min off a recovery or DNA test wait (ends it if under 1 min is left)
  onboardingStep: number; // First Play Guide step 0..9 (see src/data/firstPlayGuide.ts); 10=Done
  tutorialChoice: TutorialChoice; // v1.46: welcome choice on first launch ('unset' = ask; 'play' / 'skip' saved at once)
  carrierTier: 1 | 2 | 3;
  room2Unlocked: boolean;
  aviaryUnlocked: boolean; // Wave 3 flag (default false)
  roomExpansion: Record<RoomZoneId, number>; // room expansions bought per room, 0..2 (each tier adds +4 bird slots)
  pantry: Record<FoodId, number>;
  ownedTools: string[];
  ownedWrapStyles: string[];
  ownedLegendaries: string[];
  unlockedCityZones: string[]; // ['park_plaza'] + unlocked Wave 2 zones
  toyBin: ToyBinEntry[];
  rooms: Record<RoomZoneId, RoomState>;
  birds: Pigeon[];
  releasedAlumni: Array<{ name: string; morph: MorphId; releasedAtMs: number }>;
  adoptedCount: number; // birds adopted out to forever homes
  adoptedAlumni: Array<{ name: string; morph: MorphId; adopterName: string; adoptedAtMs: number }>;
  flockAlbum: AlbumPin[]; // v1.9: every bird ever cared for, as an enamel pin
  albumRewardsClaimed: number; // v1.9: how many album pin-count rewards were granted
  cooDay: string | null; // v1.9: local day key of the current Coo of the Day
  cooBirdId: string | null; // v1.9: Coo of the Day star bird id
  comboCount: number; // v1.9: pet/treat combo chain count
  comboLastAtMs: number; // v1.9: real time of the last combo step
  goldenFeatherDay: string | null; // v1.10: local day key when the hidden golden feather spawned
  goldenFeatherRoomId: RoomZoneId | null; // v1.10: room that hides today's golden feather
  goldenFeatherTile: [number, number] | null; // v1.10: floor tile [x, y] hiding today's feather
  goldenFeatherTakenDay: string | null; // v1.10: local day key when the golden feather was caught
  achievements: Record<string, AchievementEntry>;
  settings: Settings;

  // Wave 1 supporting state
  activeRoomId: RoomZoneId;
  city: CitySession | null;
  pendingCrates: PendingCrate[];
  loadoutFood: FoodId;
  rescueStreak: number; // completed rescues toward next Enrichment Draw (3)
  totalRescues: number;
  totalReleases: number;
  outbreaksCleared: number;
  hatchedCount: number;
  sessionCounter: number;
  hasSeenIntro: boolean;
  drawHistory: DrawRecord[];
  pendingDrawQueue: DrawQueueItem[];
  lastDailyCareDay: string | null;
  dailyCareStreak: number;
  lastStipendDay: string | null;
  alumniWavedToday: Record<string, string>;
  lastCheckInDate: string | null;
  dailyStreakCount: number;
  levelGiftsDue: number; // v1.13: unopened level-up gift cards waiting for the player
  // v1.13 short daily goals (reset each local day) and the Mystery Feather Bag cooldown
  dailyGoalsDay: string;
  dailyGoalsPet: number;
  dailyGoalsClean: number;
  dailyGoalsScout: number;
  dailyGoalsClaimed: boolean;
  featherBagReadyAtMs: number;
  lastEnrichmentTicketDay: string | null; // daily Sanctuary Care Stipend for permanent residents
  medCharges: Record<MedId, number>; // v1.2: remaining charges per Med Cabinet bottle (one bottle = 5 charges)
  clinicSampleDay: string | null; // v1.6: local day key (YYYY-MM-DD) for the daily Clinic Sample Dose reset
  clinicSampleUses: Partial<Record<MedId, number>>; // v1.6: free Clinic Sample Doses used per bottle on clinicSampleDay
  unlockedFieldGuideIds: string[]; // Field Guide cards the player has unlocked
  unlockedDroppingGuideIds: DroppingTypeId[]; // v1.12: discovered dropping clue cards ('healthy_firm' starts unlocked)
  pendingVetReturns: Pigeon[]; // Wave 2: simulated vet transport overnight returns
  tutorialStep: number;
  trainCrateDividerSeen: boolean;
  nextId: number;
  activeSessionSec: number;
}

export interface RoomEventChip {
  id: string;
  kind: 'checkin' | 'outbreak' | 'egg' | 'crate';
  label: string;
  sublabel?: string;
  birdId?: string;
  nestId?: string;
  crateId?: string;
  actionLabel: string;
}
