import { BALANCE } from '../data/balance';
import { emptyMedCharges } from '../data/meds';
import { APP_VERSION } from '../data/branding';
import { AILMENTS, initialHealthFor, isContagiousAilment } from '../data/ailments';
import {
  ACTIVITY_IDS,
  ATTITUDE_IDS,
  ID_BAND_COLORS,
  favoriteFoodForMorph,
  pickName,
  pickRandom,
  rollWeightGrams,
} from '../data/breeds';
import { ALL_FOOD_IDS } from '../data/foods';
import { deterministicSex } from '../systems/sex';
import type {
  ActivityId,
  AilmentId,
  AttitudeId,
  BaitProfile,
  BirdRoomId,
  BirdSex,
  Bowl,
  EventPaintColor,
  FoodId,
  MorphId,
  Origin,
  Pigeon,
  PlacedItem,
  RoomState,
  RoomZoneId,
  SaveState,
  Settings,
  ToyBinEntry,
} from './types';

export const EMPTY_PANTRY: Record<FoodId, number> = {
  basic_seed: 0,
  safflower: 0,
  peanuts: 0,
  maple_peas: 0,
  sunflower_hearts: 0,
  pigeon_grit: 0,
};

export const DEFAULT_SETTINGS: Settings = {
  musicVol: 0.6,
  sfxVol: 0.8,
  ambienceVol: 0.7,
  muted: false,
  reducedMotion: false,
  lockDaylight: false,
  showFloorDroppings: true,
      weatherEnabled: false,
    weatherPreset: 'morning',
    useCustomMusic: false,
    godMode: false,
};

export function nextUid(save: SaveState, prefix: string): string {
  save.nextId = (save.nextId ?? 1) + 1;
  return `${prefix}_${save.nextId}`;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function newRoomState(id: RoomZoneId, name: string): RoomState {
  return {
    id,
    name,
    floorTheme: 'honey',
    wallTheme: 'honey',
    furniture: [],
    bowls: [],
    messes: [],
    props: [],
    nests: [],
    windows: [],
    wallTrophies: [],
    contagionRiskAccumSec: 0,
    contagionDrinkAccumSec: 0,
    lastCareBonusDay: null,
    outbreakActive: false,
    outbreakHadContagious: false,
  };
}

function makeBowl(id: string, kind: Bowl['kind'], x: number, y: number, fill: number, isBath = false): Bowl {
  return { id, kind, x, y, fill, flagged: false, sanitizeStep: 0, isBath };
}

export function createStarterRoom1(): RoomState {
  // Empty-start: no birds, no furniture, no bowls and no windows yet.
  // The free Starter Kit waits in the Toy Bin and one free Window Cut Voucher is granted on the save.
  const room = newRoomState('room_1', 'Rescue Room 1');
  room.floorTheme = 'honey';
  room.wallTheme = 'honey';
  return room;
}

export function createRoom2State(): RoomState {
  const room = newRoomState('room_2', 'Rescue Room 2');
  room.floorTheme = 'sage';
  room.wallTheme = 'sage';
  return room;
}

/** Wave 3: the screened outdoor flight aviary. Empty like Room 2: the unlock grants free starter bowls in the Toy Bin. */
export function createAviaryState(): RoomState {
  const room = newRoomState('aviary_1', 'Outdoor Aviary');
  room.floorTheme = 'sage';
  room.wallTheme = 'sage';
  return room;
}

export function createPebble(): Pigeon {
  return {
    id: 'pebble',
    name: 'Pebble',
    roomId: 'room_1',
    homeRoomId: 'room_1',
    origin: 'wild',
    morph: 'blue_bar',
    attitude: 'chill',
    favFood: 'peanuts',
    favActivity: 'window',
    weightGrams: 356,
    idBandColor: '#22b8a5',
    hasRescueLegBand: false,
    ailment: 'none',
    treatmentStage: 0,
    healCompleteAtMs: null,
    wrapStyleId: null,
    isContagious: false,
    hasPermanentDisability: true,
    disabilityType: 'wing_droop',
    lifeStage: 'adult',
    stageProgressSec: 0,
    health: 100,
    happiness: 80,
    trust: 48,
    bondTargetId: null,
    bondScore: 0,
    isBondedMate: false,
    sex: 'male',
    sexKnown: false,
    dnaTestAtMs: null,
    pos: [0.3, 0, -1.65],
    baitProfile: 'standard',
    careRewarded: true,
    lastScritchDay: null,
    lastTreatDay: null,
    personalityRolled: true,
    lastDroppingSample: null,
    droppingMatchedOnBench: false,
    isBandPresent: false,
  };
}

export function createInitialState(nowMs: number): SaveState {
  const pantry = { ...EMPTY_PANTRY };
  pantry.basic_seed = 20;
  pantry.safflower = 6;
  pantry.peanuts = 4;
  pantry.maple_peas = 2;
  pantry.sunflower_hearts = 0;
  pantry.pigeon_grit = 0;

  const toyBin: ToyBinEntry[] = BALANCE.STARTER.toyBin.map((t) => ({ ...t }));

  return {
    saveVersion: BALANCE.SAVE_VERSION,
    appVersion: APP_VERSION,
    savedAtMs: nowMs,
    level: 1,
    xp: 0,
    rescuePoints: BALANCE.STARTER.rescuePoints,
    goldenTokens: BALANCE.STARTER.goldenTokens,
    epicSpins: BALANCE.GACHA.starterEpicSpins,
    legendarySpins: BALANCE.GACHA.starterLegendarySpins,
    taskRewardDay: null,
    taskXpToday: 0,
    taskRpToday: 0,
    releaseCount: 0,
    releasePityCounter: 0,
    legendaryPityCounter: 0,
    firstTripDone: false,
    freeWindowCutVouchers: 1,
    speedUps: BALANCE.SPEED_UP.starter,
    onboardingStep: 0,
    tutorialChoice: 'unset',
    carrierTier: 1,
    room2Unlocked: false,
    aviaryUnlocked: false,
    roomExpansion: { room_1: 0, room_2: 0, aviary_1: 0 },
    pantry,
    ownedTools: [...BALANCE.STARTER.ownedTools],
    ownedWrapStyles: [...BALANCE.STARTER.ownedWrapStyles],
    ownedLegendaries: [],
    unlockedCityZones: ['park_plaza'],
    medCharges: emptyMedCharges(),
    clinicSampleDay: null,
    clinicSampleUses: {},
    toyBin,
    rooms: {
      room_1: createStarterRoom1(),
      room_2: createRoom2State(),
      aviary_1: createAviaryState(),
    },
    birds: [],
    releasedAlumni: [],
    adoptedCount: 0,
    adoptedAlumni: [],
    flockAlbum: [],
    albumRewardsClaimed: 0,
    cooDay: null,
    cooBirdId: null,
    comboCount: 0,
    comboLastAtMs: 0,
    goldenFeatherDay: null,
    goldenFeatherRoomId: null,
    goldenFeatherTile: null,
    goldenFeatherTakenDay: null,
    achievements: {},
    settings: { ...DEFAULT_SETTINGS },
    activeRoomId: 'room_1',
    city: null,
    pendingCrates: [],
    loadoutFood: 'basic_seed',
    rescueStreak: 0,
    alumniWavedToday: {},
    lastCheckInDate: null,
    dailyStreakCount: 0,
    levelGiftsDue: 0,
    dailyGoalsDay: '',
    dailyGoalsPet: 0,
    dailyGoalsClean: 0,
    dailyGoalsScout: 0,
    dailyGoalsClaimed: false,
    featherBagReadyAtMs: 0,
    lastEnrichmentTicketDay: null,
    totalRescues: 0,
    totalReleases: 0,
    outbreaksCleared: 0,
    hatchedCount: 0,
    sessionCounter: 1,
    hasSeenIntro: false,
    drawHistory: [],
    pendingDrawQueue: [],
    lastDailyCareDay: null,
    dailyCareStreak: 0,
    lastStipendDay: null,
    unlockedFieldGuideIds: [],
    unlockedDroppingGuideIds: ['healthy_firm'],
    pendingVetReturns: [],
    tutorialStep: 0,
    trainCrateDividerSeen: false,
    nextId: 100,
    activeSessionSec: 0,
  };
}

export interface CreateBirdOptions {
  roomId: BirdRoomId;
  origin: Origin;
  morph: MorphId;
  name?: string;
  attitude?: AttitudeId;
  favFood?: FoodId;
  favActivity?: ActivityId;
  weightGrams?: number;
  idBandColor?: string | null;
  hasRescueLegBand?: boolean;
  bandCode?: string;
  ailment?: AilmentId;
  isContagious?: boolean;
  hasPermanentDisability?: boolean;
  disabilityType?: Pigeon['disabilityType'];
  lifeStage?: Pigeon['lifeStage'];
  health?: number;
  happiness?: number;
  trust?: number;
  pos?: [number, number, number];
  baitProfile?: BaitProfile;
  pendingTriage?: boolean;
  isAlumni?: boolean;
  homeRoomId?: RoomZoneId;
  qRoomId?: RoomZoneId;
  careRewarded?: boolean;
  personalityRolled?: boolean;
  stageProgressSec?: number;
  intakeSeverity?: 'mild' | 'severe';
  isBandPresent?: boolean;
  noScatter?: boolean;
  paintColor?: EventPaintColor | null;
  intakeAilment?: AilmentId | null;
  sex?: BirdSex;
  sexKnown?: boolean;
}

export function lineageIsWildOrigin(origin: Origin): boolean {
  return origin === 'wild' || origin === 'hatched_wild';
}

export function createBird(save: SaveState, opts: CreateBirdOptions, rng: () => number = Math.random): Pigeon {
  const morphology = opts.morph;
  const ailment = opts.ailment ?? 'none';
  const domesticBand = opts.origin === 'banded_domestic' || opts.origin === 'mystery_crate';
  const hasRescueLegBand = opts.hasRescueLegBand ?? domesticBand;
  const lifeStage = opts.lifeStage ?? 'adult';
  const existingNames = save.birds.map((b) => b.name);
  const name = opts.name ?? pickName(existingNames, rng, morphology === 'fantail' || morphology === 'jacobin' || morphology === 'frillback' || morphology === 'lahore' || morphology === 'archangel');
  const bandCode = hasRescueLegBand ? opts.bandCode ?? makeBandCode(rng) : undefined;
  const idBandColor =
    opts.idBandColor !== undefined
      ? opts.idBandColor
      : domesticBand
        ? null
        : rng() < 0.7
          ? pickRandom(ID_BAND_COLORS, rng).hex
          : null;
  const rx = (rng() - 0.5) * 5.6;
  const rz = -1.4 + (rng() - 0.5) * 3.4;
  const id = nextUid(save, 'bird');
  return {
    id,
    name: name.slice(0, 16),
    roomId: opts.roomId,
    homeRoomId: opts.homeRoomId ?? (opts.roomId === 'city' || String(opts.roomId).startsWith('quarantine_') ? save.activeRoomId : (opts.roomId as RoomZoneId)),
    origin: opts.origin,
    morph: morphology,
    attitude: opts.attitude ?? pickRandom(ATTITUDE_IDS, rng),
    favFood: opts.favFood ?? favoriteFoodForMorph(morphology, rng),
    favFoodDiscovered: false,
    favActivity: opts.favActivity ?? pickRandom(ACTIVITY_IDS, rng),
    weightGrams: opts.weightGrams ?? rollWeightGrams(morphology, rng),
    idBandColor,
    hasRescueLegBand,
    bandCode,
    ailment,
    treatmentStage: 0,
    treatStagesDone: 0,
    activeMedId: null,
    lastTreatedAtMs: null,
    readyToUnwrap: false,
    vitaminBoostApplied: false,
    intakeSeverity: opts.intakeSeverity ?? 'mild',
    ointmentApplied: false,
    healCompleteAtMs: null,
    wrapStyleId: null,
    isContagious: opts.isContagious ?? isContagiousAilment(ailment),
    hasPermanentDisability: opts.hasPermanentDisability ?? false,
    disabilityType: opts.disabilityType,
    lifeStage,
    stageProgressSec: opts.stageProgressSec ?? 0,
    health: opts.health ?? initialHealthFor(ailment),
    happiness: opts.happiness ?? 68,
    trust: opts.trust ?? 18,
    bondTargetId: null,
    bondScore: 0,
    isBondedMate: false,
    pos: opts.pos ?? [rx, 0, rz],
    baitProfile: opts.baitProfile ?? 'standard',
    pendingTriage: opts.pendingTriage ?? false,
    isAlumni: opts.isAlumni ?? false,
    careRewarded: opts.careRewarded ?? false,
    personalityRolled: opts.personalityRolled ?? lifeStage === 'adult',
    lastScritchDay: null,
    lastTreatDay: null,
    qRoomId: opts.qRoomId,
    lastDroppingSample: null,
    droppingMatchedOnBench: false,
    isBandPresent: opts.isBandPresent ?? hasRescueLegBand,
    noScatter: opts.noScatter ?? false,
    paintColor: opts.paintColor ?? null,
    // v1.34: record why the bird first came in. Crate birds and eggs start healthy (null).
    intakeAilment: opts.intakeAilment !== undefined ? opts.intakeAilment : ailment !== 'none' && lifeStage !== 'egg' ? ailment : null,
    // v1.16: hidden sex (a stable pick from the bird id, unknown to the player until a test or an egg).
    sex: opts.sex ?? deterministicSex(id),
    sexKnown: opts.sexKnown ?? false,
    dnaTestAtMs: null,
  };
}

export function makeBandCode(rng: () => number = Math.random): string {
  const n = Math.floor(rng() * 9000 + 1000);
  const letters = ['MPR', 'LOFT', 'CITY', 'COO'][Math.floor(rng() * 4)];
  return `${letters}-${n}`;
}

export function addFood(save: SaveState, food: FoodId, amount: number): void {
  if (!(food in save.pantry)) save.pantry[food] = 0;
  save.pantry[food] = Math.max(0, save.pantry[food] + amount);
}

export function addToToyBin(save: SaveState, itemId: string, qty = 1, noveltyBoost = true, trustedBirdIds?: string[]): void {
  const entry = save.toyBin.find((t) => t.itemId === itemId);
  const trusted = (trustedBirdIds ?? []).filter((id) => typeof id === 'string');
  if (entry) {
    entry.qty += qty;
    entry.noveltyBoost = entry.noveltyBoost || noveltyBoost;
    // v1.51: carry the Trust history with the item so storing and re-placing it never pays Trust twice.
    if (trusted.length > 0) entry.trustedBirdIds = Array.from(new Set([...(entry.trustedBirdIds ?? []), ...trusted]));
  } else if (trusted.length > 0) {
    save.toyBin.push({ itemId, qty, noveltyBoost, trustedBirdIds: trusted });
  } else {
    save.toyBin.push({ itemId, qty, noveltyBoost });
  }
  if (noveltyBoost) save.toyBin = save.toyBin.filter((t) => t.qty > 0);
}

export function removeFromToyBin(save: SaveState, itemId: string, qty = 1): boolean {
  const entry = save.toyBin.find((t) => t.itemId === itemId);
  if (!entry || entry.qty < qty) return false;
  entry.qty -= qty;
  if (entry.qty <= 0) save.toyBin = save.toyBin.filter((t) => t !== entry);
  return true;
}

export function toyBinQty(save: SaveState, itemId: string): number {
  return save.toyBin.find((t) => t.itemId === itemId)?.qty ?? 0;
}

export function roomBirdCount(save: SaveState, roomId: RoomZoneId): number {
  return save.birds.filter((b) => b.roomId === roomId || (String(b.roomId).startsWith('quarantine_') && b.qRoomId === roomId)).length;
}

/** Number of Room Expansion tiers bought for a room (0..maxTier). Safe on old saves without the field. */
export function roomExpansionTier(save: SaveState, roomId: RoomZoneId): number {
  const raw = Number((save.roomExpansion as Record<string, number> | undefined)?.[roomId] ?? 0);
  const max = BALANCE.ROOM_EXPANSION.maxTier;
  return Math.max(0, Math.min(max, Math.floor(Number.isFinite(raw) ? raw : 0)));
}

/** Bird slots in a room: base 12 plus +4 for each Room Expansion tier bought. */
export function roomCapacity(save: SaveState, roomId: RoomZoneId): number {
  if (save.settings?.godMode) return BALANCE.GOD_MODE.roomCap; // testing god mode: no room cap
  return BALANCE.ROOM_CAP + BALANCE.ROOM_EXPANSION.slotsPerTier * roomExpansionTier(save, roomId);
}

/** Hint sentence that tells the player how to get space in a full room. */
export function roomFullHint(save: SaveState, roomId: RoomZoneId): string {
  const options: string[] = ['release a wild bird', 'move a bird to another room'];
  if (roomId === 'room_1' && !save.room2Unlocked) options.push('unlock Room 2 in the Store');
  else if (roomExpansionTier(save, roomId) < BALANCE.ROOM_EXPANSION.maxTier) options.push('buy a Room Expansion in the Store');
  const joined = options.length === 2 ? `${options[0]} or ${options[1]}` : `${options.slice(0, -1).join(', ')}, or ${options[options.length - 1]}`;
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
}

/** Full "room is full" message with capacity count and the ways to make room. */
export function roomFullMessage(save: SaveState, roomId: RoomZoneId): string {
  const name = save.rooms[roomId]?.name ?? 'This room';
  return `${name} is full (${roomBirdCount(save, roomId)}/${roomCapacity(save, roomId)}). ${roomFullHint(save, roomId)}`;
}

export function birdsInRoom(save: SaveState, roomId: RoomZoneId): Pigeon[] {
  return save.birds.filter((b) => b.roomId === roomId);
}

export function placedCount(room: RoomState): number {
  return room.furniture.length;
}

export function makePlacedItem(save: SaveState, itemId: string, x: number, y: number, rotation: PlacedItem['rotation'] = 0, noveltySec = 0): PlacedItem {
  return { uid: nextUid(save, 'pl'), itemId, x, y, rotation, trustedBirdIds: [], noveltySec };
}

export function freshToyEntry(save: SaveState, itemId: string): { novelty: boolean } {
  const entry = save.toyBin.find((t) => t.itemId === itemId);
  return { novelty: entry?.noveltyBoost ?? false };
}

export function makePigeonSnapshotKinds(): string[] {
  return [...ALL_FOOD_IDS];
}

export function aviaryAllowedRooms(save: SaveState): RoomZoneId[] {
  return save.aviaryUnlocked ? ['room_1', 'room_2', 'aviary_1'] : save.room2Unlocked ? ['room_1', 'room_2'] : ['room_1'];
}

export function isAilmentHealableNow(ailment: AilmentId): boolean {
  return !!AILMENTS[ailment];
}
