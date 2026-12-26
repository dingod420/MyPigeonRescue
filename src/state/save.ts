import { compressToBase64, decompressFromBase64 } from 'lz-string';
import { MED_IDS, emptyMedCharges, isMedId, localDayKey } from '../data/meds';
import { isDroppingTypeId } from '../data/droppings';
import { AILMENTS } from '../data/ailments';
import { BALANCE, healDurationMs } from '../data/balance';
import { ALL_FOOD_IDS } from '../data/foods';
import { isWeatherPreset } from '../engine/weatherSystem';
import { createAviaryState, createInitialState, createRoom2State, DEFAULT_SETTINGS, EMPTY_PANTRY } from './factories';
import { deterministicSex, ensureBirdSexes } from '../systems/sex';
import type { AilmentId, SaveState } from './types';

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const CURRENT_SAVE_VERSION = BALANCE.SAVE_VERSION;
export const MAX_MIGRATION_VERSION = BALANCE.MAX_MIGRATION_VERSION;

export interface ImportResult {
  ok: boolean;
  state?: SaveState;
  error?: string;
}

export function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function isObject(v: unknown): v is Record<string, any> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** v1.51: numeric save default that keeps a real 0 (only missing, blank or non-numeric values fall back). */
function numOr(v: unknown, fallback: number): number {
  if (v == null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** Basic shape check. Older saves may lack newer fields; those are filled during migration. */
export function isPlausibleSave(raw: unknown): raw is Record<string, any> {
  if (!isObject(raw)) return false;
  if (!Array.isArray(raw.birds)) return false;
  if (!isObject(raw.rooms) || !isObject(raw.rooms.room_1)) return false;
  if (typeof raw.level !== 'number' || typeof raw.rescuePoints !== 'number') return false;
  if (typeof raw.saveVersion !== 'number' || raw.saveVersion < 1) return false;
  return true;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Fill newly-added fields without ever deleting player birds, names, rooms or tokens. */
export function normalizeState(raw: Record<string, any>, nowMs: number = Date.now()): SaveState {
  const out = deepClone(raw) as Record<string, any>;

  // Basic numeric/string fields
  out.level = Math.max(1, Number(out.level) || 1);
  out.xp = Math.max(0, Number(out.xp) || 0);
  out.rescuePoints = Math.max(0, Number(out.rescuePoints) || 0);
  out.goldenTokens = Math.max(0, Number(out.goldenTokens) || 0);
  out.epicSpins = Math.max(0, Math.floor(Number(out.epicSpins) || 0));
  out.legendarySpins = Math.max(0, Math.floor(Number(out.legendarySpins) || 0));
  // v1.43: Speed Ups. Older saves without the field start with the new-keeper gift.
  out.speedUps = typeof out.speedUps === 'number' && Number.isFinite(out.speedUps) ? Math.max(0, Math.floor(out.speedUps)) : BALANCE.SPEED_UP.starter;
  out.taskRewardDay = typeof out.taskRewardDay === 'string' ? out.taskRewardDay : null;
  out.taskXpToday = Math.max(0, Math.floor(Number(out.taskXpToday) || 0));
  out.taskRpToday = Math.max(0, Math.floor(Number(out.taskRpToday) || 0));
  out.releaseCount = Math.max(0, Number(out.releaseCount) || 0);
  out.releasePityCounter = Math.max(0, Number(out.releasePityCounter) || 0);
  out.legendaryPityCounter = Math.max(0, Number(out.legendaryPityCounter) || 0);
  out.firstTripDone = Boolean(out.firstTripDone);
  out.carrierTier = ([1, 2, 3].includes(Number(out.carrierTier)) ? Number(out.carrierTier) : 1) as 1 | 2 | 3;
  out.room2Unlocked = Boolean(out.room2Unlocked);
  out.aviaryUnlocked = Boolean(out.aviaryUnlocked);
  const rawExp: Record<string, unknown> = isObject(out.roomExpansion) ? out.roomExpansion : {};
  const expMax = BALANCE.ROOM_EXPANSION.maxTier;
  const normTier = (rid: string) => Math.max(0, Math.min(expMax, Math.floor(Number(rawExp[rid]) || 0)));
  out.roomExpansion = { room_1: normTier('room_1'), room_2: normTier('room_2'), aviary_1: normTier('aviary_1') };
  out.activeRoomId = out.activeRoomId === 'aviary_1' && out.aviaryUnlocked ? 'aviary_1' : out.activeRoomId === 'room_2' && out.room2Unlocked ? 'room_2' : 'room_1';
  out.city = isObject(out.city) ? out.city : null;
  out.pendingCrates = (Array.isArray(out.pendingCrates) ? out.pendingCrates : [])
    .filter((c: any) => c && typeof c.id === 'string' && typeof c.itemId === 'string')
    .map((c: any) => ({
      ...c,
      roomId: c.roomId === 'room_2' || c.roomId === 'aviary_1' ? c.roomId : 'room_1',
      landedAtMs: Number(c.landedAtMs) || nowMs,
    }));
  out.loadoutFood = ALL_FOOD_IDS.includes(out.loadoutFood) ? out.loadoutFood : 'basic_seed';
  out.rescueStreak = Number(out.rescueStreak) || 0;
  out.totalRescues = Number(out.totalRescues) || 0;
  out.totalReleases = Number(out.totalReleases) || out.releaseCount || 0;
  out.outbreaksCleared = Number(out.outbreaksCleared) || 0;
  out.hatchedCount = Number(out.hatchedCount) || 0;
  out.sessionCounter = Math.max(1, Number(out.sessionCounter) || 1);
  out.hasSeenIntro = Boolean(out.hasSeenIntro);
  out.drawHistory = Array.isArray(out.drawHistory) ? out.drawHistory : [];
  out.pendingDrawQueue = Array.isArray(out.pendingDrawQueue) ? out.pendingDrawQueue : [];
  out.lastDailyCareDay = out.lastDailyCareDay ?? null;
  out.dailyCareStreak = Number(out.dailyCareStreak) || 0;
  out.tutorialStep = Number(out.tutorialStep) || 0;
  out.trainCrateDividerSeen = Boolean(out.trainCrateDividerSeen);
  out.activeSessionSec = Number(out.activeSessionSec) || 0;
  const rawSavedAt = Number(out.savedAtMs);
  // Device clocks can jump ahead: never trust a save timestamp in the future.
  out.savedAtMs = Number.isFinite(rawSavedAt) && rawSavedAt > 0 ? Math.min(rawSavedAt, nowMs) : nowMs;

  // Pantry: keep existing counts, fill any missing foods with 0.
  const pantry: Record<string, number> = { ...EMPTY_PANTRY };
  if (isObject(out.pantry)) {
    for (const f of ALL_FOOD_IDS) {
      if (typeof out.pantry[f] === 'number') pantry[f] = Math.max(0, out.pantry[f]);
    }
  } else {
    pantry.basic_seed = 20;
  }
  out.pantry = pantry;
  const medCharges = emptyMedCharges();
  if (isObject(out.medCharges)) {
    for (const id of MED_IDS) medCharges[id] = Math.max(0, Math.floor(Number(out.medCharges[id]) || 0));
  }
  out.medCharges = medCharges;
  // v1.6: daily Clinic Sample Dose counter. Old days reset to a clean slate.
  const clinicSampleUses: Partial<Record<string, number>> = {};
  if (isObject(out.clinicSampleUses)) {
    for (const id of MED_IDS) {
      const n = Math.max(0, Math.floor(Number(out.clinicSampleUses[id]) || 0));
      if (n > 0) clinicSampleUses[id] = n;
    }
  }
  out.clinicSampleDay = typeof out.clinicSampleDay === 'string' ? out.clinicSampleDay : null;
  out.clinicSampleUses = clinicSampleUses;
  if (out.clinicSampleDay !== localDayKey(nowMs)) {
    out.clinicSampleDay = null;
    out.clinicSampleUses = {};
  }

  // Arrays
  out.ownedTools = Array.from(new Set([...(Array.isArray(out.ownedTools) ? out.ownedTools : []), ...BALANCE.STARTER.ownedTools])) as string[];
  out.ownedWrapStyles = Array.from(new Set([...(Array.isArray(out.ownedWrapStyles) ? out.ownedWrapStyles : []), ...BALANCE.STARTER.ownedWrapStyles])) as string[];
  out.ownedLegendaries = Array.from(new Set(Array.isArray(out.ownedLegendaries) ? out.ownedLegendaries : [])) as string[];
  const validZones = ['park_plaza', 'rooftop_terrace', 'train_station', 'winter_plaza'];
  out.unlockedCityZones = Array.from(new Set(['park_plaza', ...(Array.isArray(out.unlockedCityZones) ? out.unlockedCityZones.filter((z: unknown) => typeof z === 'string' && validZones.includes(z)) : [])])) as string[];
  // v1.28: fill nested city session fields so an interrupted city trip from an older save never crashes.
  if (isObject(out.city)) {
    const c = out.city;
    if (!validZones.includes(String(c.zoneId))) c.zoneId = 'park_plaza';
    c.selectedFood = ALL_FOOD_IDS.includes(c.selectedFood) ? c.selectedFood : 'basic_seed';
    c.carrier = Array.isArray(c.carrier) ? c.carrier.filter((id: unknown) => typeof id === 'string') : [];
    c.thrownCount = Math.max(0, Math.floor(Number(c.thrownCount) || 0));
    c.piles = Array.isArray(c.piles) ? c.piles.filter((p: any) => p && typeof p === 'object' && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.z))) : [];
    c.scannedHealthyIds = Array.isArray(c.scannedHealthyIds) ? c.scannedHealthyIds.filter((id: unknown) => typeof id === 'string') : [];
    c.alumniWaveAwarded = Boolean(c.alumniWaveAwarded);
    c.alumniBirdId = typeof c.alumniBirdId === 'string' ? c.alumniBirdId : null;
    c.breadPile = c.breadPile && typeof c.breadPile === 'object' ? c.breadPile : null;
    c.breadTipShown = Boolean(c.breadTipShown);
    c.breadSweptXpAwarded = Boolean(c.breadSweptXpAwarded);
    c.observationBonusAwarded = Boolean(c.observationBonusAwarded);
    c.retryLedgeByBird = isObject(c.retryLedgeByBird) ? c.retryLedgeByBird : {};
    c.tripStamp = Number.isFinite(Number(c.tripStamp)) && Number(c.tripStamp) > 0 ? Number(c.tripStamp) : nowMs;
  }
  out.toyBin = Array.isArray(out.toyBin) ? out.toyBin.filter((t: any) => t && typeof t.itemId === 'string' && typeof t.qty === 'number' && t.qty > 0).map((t: any) => ({
    itemId: t.itemId,
    qty: Math.max(1, Math.floor(t.qty)),
    noveltyBoost: Boolean(t.noveltyBoost),
    // v1.51: keep the Trust history of Toy Bin items (store/re-place cannot pay Trust twice).
    trustedBirdIds: Array.isArray(t.trustedBirdIds) ? t.trustedBirdIds.filter((id: unknown) => typeof id === 'string') : [],
  })) : [];

  // Rooms: room_1 must exist. room_2 / aviary_1 are created if an old save did not have them.
  const rooms = isObject(out.rooms) ? out.rooms : {};
  if (!isObject(rooms.room_1)) {
    out.rooms = { room_1: createInitialState(nowMs).rooms.room_1, room_2: createRoom2State(), aviary_1: createAviaryState() };
  } else {
    if (!isObject(rooms.room_2)) rooms.room_2 = createRoom2State();
    if (!isObject(rooms.aviary_1)) rooms.aviary_1 = createAviaryState();
    for (const rid of ['room_1', 'room_2', 'aviary_1'] as const) {
      const r = rooms[rid];
      if (!isObject(r)) continue;
      r.id = rid;
      r.name = typeof r.name === 'string' ? r.name : rid === 'room_1' ? 'Rescue Room 1' : rid === 'room_2' ? 'Rescue Room 2' : 'Outdoor Aviary';
      r.floorTheme = typeof r.floorTheme === 'string' ? r.floorTheme : 'honey';
      r.wallTheme = typeof r.wallTheme === 'string' ? r.wallTheme : r.floorTheme;
      r.furniture = Array.isArray(r.furniture) ? r.furniture : [];
      r.bowls = Array.isArray(r.bowls) ? r.bowls : [];
      r.messes = Array.isArray(r.messes) ? r.messes : [];
      r.props = Array.isArray(r.props) ? r.props : [];
      r.nests = (Array.isArray(r.nests) ? r.nests : [])
        .filter((n: any) => n && typeof n.id === 'string' && typeof n.eggState === 'string' && typeof n.parentAId === 'string' && typeof n.parentBId === 'string')
        .map((n: any) => ({
          ...n,
          roomId: rid,
          twigs: Math.max(0, Number(n.twigs) || 0),
          eggTimerSec: Math.max(0, Number(n.eggTimerSec) || 0),
          feggCooldownSec: Math.max(0, Number(n.feggCooldownSec) || 0),
          feggShortcutAtMs: typeof n.feggShortcutAtMs === 'number' && Number.isFinite(n.feggShortcutAtMs) ? n.feggShortcutAtMs : null,
          feggCooldownUntilMs: typeof n.feggCooldownUntilMs === 'number' && Number.isFinite(n.feggCooldownUntilMs) ? n.feggCooldownUntilMs : null,
          lastProgressSec: Math.max(0, Number(n.lastProgressSec) || 0),
          fEggSessionId: Number(n.fEggSessionId) || 0,
          activeSessionDone: Boolean(n.activeSessionDone),
          gritBoosted: Boolean(n.gritBoosted),
        }));
      r.windows = Array.isArray(r.windows) ? r.windows : [];
      // v1.11: wall trophies (old saves start with an empty wall).
      const seenTrophyUids = new Set<string>();
      r.wallTrophies = Array.isArray(r.wallTrophies)
        ? r.wallTrophies
            .filter((t: any) => t && typeof t.uid === 'string' && typeof t.achievementId === 'string' && (t.wall === 'back' || t.wall === 'left'))
            .map((t: any) => ({
              uid: t.uid,
              achievementId: t.achievementId,
              wall: t.wall,
              col: Math.max(0, Math.min(9, Math.floor(Number(t.col) || 0))),
              row: Math.max(0, Math.min(2, Math.floor(Number(t.row) || 0))),
            }))
            .filter((t: any) => {
              if (seenTrophyUids.has(t.uid)) return false;
              seenTrophyUids.add(t.uid);
              return true;
            })
        : [];
      r.contagionRiskAccumSec = Number(r.contagionRiskAccumSec) || 0;
      r.contagionDrinkAccumSec = Number(r.contagionDrinkAccumSec) || 0;
      r.lastCareBonusDay = r.lastCareBonusDay ?? null;
      r.outbreakActive = Boolean(r.outbreakActive);
      r.outbreakHadContagious = Boolean(r.outbreakHadContagious);
      r.bathTimeUntil = Number(r.bathTimeUntil) || 0;
      r.bathTimeReadyAt = Number(r.bathTimeReadyAt) || 0;
      // Ensure every furniture entry has its newer arrays.
      for (const f of r.furniture) {
        f.trustedBirdIds = Array.isArray(f.trustedBirdIds) ? f.trustedBirdIds : [];
        f.noveltySec = Number(f.noveltySec) || 0;
        f.rotation = [0, 90, 180, 270].includes(f.rotation) ? f.rotation : 0;
      }
      for (const b of r.bowls) {
        b.fill = Math.max(0, Math.min(1, Number(b.fill) || 0));
        b.flagged = Boolean(b.flagged);
        b.sanitizeStep = ([0, 1, 2, 3].includes(b.sanitizeStep) ? b.sanitizeStep : 0) as 0 | 1 | 2 | 3;
      }
    }
    out.rooms = rooms;
  }

  // Birds: preserve every bird and fill missing optional fields.
  const fixBird = (b: any): any => ({
    ...b,
    // v1.38: an unknown ailment id from a newer build falls back to healthy instead of crashing the room.
    ailment: Object.prototype.hasOwnProperty.call(AILMENTS, b.ailment) ? b.ailment : 'none',
    treatmentStage: Number(b.treatmentStage) || 0,
    treatStagesDone: Math.max(0, Math.min(3, Math.floor(Number(b.treatStagesDone ?? b.treatmentStage ?? 0)) || 0)),
    activeMedId: isMedId(b.activeMedId) ? b.activeMedId : (isMedId(b.medId) ? b.medId : null),
    lastTreatedAtMs: typeof b.lastTreatedAtMs === 'number' ? b.lastTreatedAtMs : null,
    readyToUnwrap: Boolean(b.readyToUnwrap),
    favFoodDiscovered: b.favFoodDiscovered === true,
    settlingUntilMs: typeof b.settlingUntilMs === 'number' ? b.settlingUntilMs : undefined,
    vitaminBoostApplied: Boolean(b.vitaminBoostApplied),
    intakeSeverity: b.intakeSeverity === 'severe' ? 'severe' : 'mild',
    ointmentApplied: Boolean(b.ointmentApplied),
    // Clamp remaining recovery against device clock jumps: never more than one full course away.
    healCompleteAtMs: typeof b.healCompleteAtMs === 'number'
      ? Math.min(b.healCompleteAtMs, nowMs + Math.max(0, healDurationMs(b.ailment ?? 'none')))
      : null,
    wrapStyleId: b.wrapStyleId ?? null,
    medId: isMedId(b.medId) ? b.medId : (isMedId(b.activeMedId) ? b.activeMedId : null),
    isContagious: Boolean(b.isContagious),
    hasPermanentDisability: Boolean(b.hasPermanentDisability),
    lifeStage: b.lifeStage ?? 'adult',
    stageProgressSec: Number(b.stageProgressSec) || 0,
    health: Math.max(0, Math.min(100, numOr(b.health, 100))),
    happiness: Math.max(0, Math.min(100, numOr(b.happiness, 70))),
    trust: Math.max(0, Math.min(100, numOr(b.trust, 0))),
    bondTargetId: b.bondTargetId ?? null,
    bondScore: Number(b.bondScore) || 0,
    isBondedMate: Boolean(b.isBondedMate),
    // v1.16: hidden sex for older saves (stable pick from the id), unknown until a DNA test or an egg.
    sex: b.sex === 'male' || b.sex === 'female' ? b.sex : deterministicSex(String(b.id)),
    sexKnown: b.sexKnown === true,
    dnaTestAtMs: typeof b.dnaTestAtMs === 'number' && Number.isFinite(b.dnaTestAtMs) ? b.dnaTestAtMs : null,
    pos: Array.isArray(b.pos) && b.pos.length === 3 ? b.pos : [0, 0, 0],
    hasRescueLegBand: Boolean(b.hasRescueLegBand),
    idBandColor: b.idBandColor ?? null,
    homeRoomId: b.homeRoomId ?? (typeof b.roomId === 'string' && b.roomId.startsWith('quarantine_') ? out.activeRoomId : b.roomId),
    personalityRolled: b.personalityRolled ?? true,
    petComfort: Math.max(0, Math.min(100, Number(b.petComfort) || 0)),
    petComfortAtMs: typeof b.petComfortAtMs === 'number' ? b.petComfortAtMs : undefined,
    petBreakHold: Boolean(b.petBreakHold),
    lastPetAtMs: typeof b.lastPetAtMs === 'number' ? b.lastPetAtMs : undefined,
    petTimesMs: Array.isArray(b.petTimesMs) ? b.petTimesMs.filter((t: unknown) => typeof t === 'number' && Number.isFinite(t)).slice(-8) : undefined,
    lastTreatAtMs: typeof b.lastTreatAtMs === 'number' ? b.lastTreatAtMs : undefined,
    // v1.12: dropping clue, tray-match bonus and optional leg-band flag (old saves migrate safely).
    lastDroppingSample: (() => {
      const s = b.lastDroppingSample;
      if (!s || typeof s !== 'object' || !isDroppingTypeId(s.typeId)) return null;
      return {
        id: typeof s.id === 'string' ? s.id : `drop_${b.id}`,
        birdId: typeof s.birdId === 'string' ? s.birdId : b.id,
        typeId: s.typeId,
        recordedAtActiveSec: Math.max(0, Number(s.recordedAtActiveSec) || 0),
        inspected: Boolean(s.inspected),
        linkedAilmentHint: typeof s.linkedAilmentHint === 'string' ? s.linkedAilmentHint : null,
      };
    })(),
    droppingMatchedOnBench: Boolean(b.droppingMatchedOnBench),
    isBandPresent: typeof b.isBandPresent === 'boolean' ? b.isBandPresent : b.origin === 'banded_domestic',
    noScatter: Boolean(b.noScatter),
    paintColor: b.paintColor === 'pink' || b.paintColor === 'blue' ? b.paintColor : null, // v1.30 event paint (safe default for old saves)
    // v1.34: the condition the bird first came in with. Older saves recover it when safe, else null.
    intakeAilment: (() => {
      const fix = (v: unknown): AilmentId | null => {
        if (typeof v !== 'string' || v === 'none') return null;
        const id = v === 'respiratory_fluffed' ? 'respiratory_infection' : v;
        return Object.prototype.hasOwnProperty.call(AILMENTS, id) ? (id as AilmentId) : null;
      };
      const raw = b.intakeAilment;
      if (raw === null) return null;
      const recorded = fix(raw);
      if (recorded) return recorded;
      if (!b.fromOutbreak) {
        const current = fix(b.ailment);
        if (current) return current;
      }
      if (b.origin === 'event_release') return b.paintColor === 'pink' || b.paintColor === 'blue' ? 'event_painted' : 'event_release_domestic';
      if (b.origin === 'banded_domestic') return 'banded_lost';
      return null;
    })(),
    settlingUntilActiveSec: typeof b.settlingUntilActiveSec === 'number' && Number.isFinite(b.settlingUntilActiveSec) ? b.settlingUntilActiveSec : undefined,
    trayScrubbed: Boolean(b.trayScrubbed),
    outbreakSanitationXpAwarded: Boolean(b.outbreakSanitationXpAwarded),
    fromOutbreak: Boolean(b.fromOutbreak),
  });
  out.birds = (Array.isArray(out.birds) ? out.birds : [])
    .filter((b: any) => b && typeof b.id === 'string' && typeof b.name === 'string')
    .map(fixBird);

  // v1.16: keep existing nest parents one male and one female so no nest stops laying.
  ensureBirdSexes(out.birds, out.rooms);

  out.releasedAlumni = Array.isArray(out.releasedAlumni) ? out.releasedAlumni.slice(-BALANCE.MAX_ALUMNI) : [];
  out.adoptedCount = Math.max(0, Math.floor(Number(out.adoptedCount) || 0));
  out.adoptedAlumni = Array.isArray(out.adoptedAlumni)
    ? out.adoptedAlumni
      .filter((a: any) => a && typeof a.name === 'string' && typeof a.morph === 'string')
      .slice(-BALANCE.MAX_ALUMNI)
      .map((a: any) => ({ name: a.name, morph: a.morph, adopterName: typeof a.adopterName === 'string' ? a.adopterName : 'A kind adopter', adoptedAtMs: Number(a.adoptedAtMs) || nowMs }))
    : [];
  // v1.9: Flock Album pins, Coo of the Day and combo chain (safe defaults for older saves).
  const validMilestones = new Set(['petted', 'scritch', 'treat', 'coo', 'healed', 'adopted', 'released']);
  const seenPins = new Set<string>();
  out.flockAlbum = (Array.isArray(out.flockAlbum) ? out.flockAlbum : [])
    .filter((pin: any) => pin && typeof pin.id === 'string' && typeof pin.name === 'string' && typeof pin.morph === 'string')
    .map((pin: any) => ({
      id: pin.id,
      name: pin.name,
      morph: pin.morph,
      attitude: typeof pin.attitude === 'string' ? pin.attitude : 'chill',
      firstCaredAtMs: Number(pin.firstCaredAtMs) || nowMs,
      milestones: Array.from(new Set((Array.isArray(pin.milestones) ? pin.milestones : []).filter((m: unknown) => typeof m === 'string' && validMilestones.has(m)))),
    }))
    .filter((pin: any) => {
      if (seenPins.has(pin.id)) return false;
      seenPins.add(pin.id);
      return true;
    });
  out.albumRewardsClaimed = Math.max(0, Math.floor(Number(out.albumRewardsClaimed) || 0));
  out.cooDay = typeof out.cooDay === 'string' ? out.cooDay : null;
  out.cooBirdId = typeof out.cooBirdId === 'string' ? out.cooBirdId : null;
  out.comboCount = Math.max(0, Math.floor(Number(out.comboCount) || 0));
  out.comboLastAtMs = Number(out.comboLastAtMs) || 0;
  // v1.10: hidden golden feather fields.
  out.goldenFeatherDay = typeof out.goldenFeatherDay === 'string' ? out.goldenFeatherDay : null;
  out.goldenFeatherTakenDay = typeof out.goldenFeatherTakenDay === 'string' ? out.goldenFeatherTakenDay : null;
  out.goldenFeatherRoomId = out.goldenFeatherRoomId === 'room_1' || out.goldenFeatherRoomId === 'room_2' || out.goldenFeatherRoomId === 'aviary_1' ? out.goldenFeatherRoomId : null;
  out.goldenFeatherTile = Array.isArray(out.goldenFeatherTile) && out.goldenFeatherTile.length === 2
    && out.goldenFeatherTile.every((n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 9)
    ? [Number(out.goldenFeatherTile[0]), Number(out.goldenFeatherTile[1])]
    : null;
  out.achievements = isObject(out.achievements) ? out.achievements : {};
  // v1.4 fields: safe defaults for older saves.
  out.lastStipendDay = typeof out.lastStipendDay === 'string' ? out.lastStipendDay : null;
  out.alumniWavedToday = isObject(out.alumniWavedToday)
    ? Object.fromEntries(Object.entries(out.alumniWavedToday).filter(([, v]) => typeof v === 'string'))
    : {};
  out.lastCheckInDate = typeof out.lastCheckInDate === 'string' ? out.lastCheckInDate : null;
  out.dailyStreakCount = Math.max(0, Math.floor(Number(out.dailyStreakCount) || 0));
  out.levelGiftsDue = Math.max(0, Math.floor(Number(out.levelGiftsDue) || 0));
  out.dailyGoalsDay = typeof out.dailyGoalsDay === 'string' ? out.dailyGoalsDay : '';
  out.dailyGoalsPet = Math.max(0, Math.floor(Number(out.dailyGoalsPet) || 0));
  out.dailyGoalsClean = Math.max(0, Math.floor(Number(out.dailyGoalsClean) || 0));
  out.dailyGoalsScout = Math.max(0, Math.floor(Number(out.dailyGoalsScout) || 0));
  out.dailyGoalsClaimed = out.dailyGoalsClaimed === true;
  out.featherBagReadyAtMs = Math.max(0, Number(out.featherBagReadyAtMs) || 0);
  out.lastEnrichmentTicketDay = typeof out.lastEnrichmentTicketDay === 'string' ? out.lastEnrichmentTicketDay : null;
  out.unlockedFieldGuideIds = Array.isArray(out.unlockedFieldGuideIds) ? out.unlockedFieldGuideIds.filter((x: unknown) => typeof x === 'string') : [];
  // v1.12: discovered dropping cards. 'healthy_firm' always starts unlocked; old saves default to ['healthy_firm'].
  const rawDroppingIds: unknown[] = Array.isArray(out.unlockedDroppingGuideIds) ? out.unlockedDroppingGuideIds : [];
  out.unlockedDroppingGuideIds = Array.from(new Set(['healthy_firm', ...rawDroppingIds.filter(isDroppingTypeId)]));
  // v1.28: birds waiting to come back from the vet get the same field normalization as room birds.
  out.pendingVetReturns = (Array.isArray(out.pendingVetReturns) ? out.pendingVetReturns : [])
    .filter((b: any) => b && typeof b.id === 'string' && typeof b.name === 'string')
    .map(fixBird);

  const incomingSettings = isObject(out.settings) ? out.settings : {};
  out.settings = {
    ...DEFAULT_SETTINGS,
    ...incomingSettings,
    musicVol: Math.max(0, Math.min(1, Number(incomingSettings.musicVol ?? DEFAULT_SETTINGS.musicVol))),
    sfxVol: Math.max(0, Math.min(1, Number(incomingSettings.sfxVol ?? DEFAULT_SETTINGS.sfxVol))),
    ambienceVol: Math.max(0, Math.min(1, Number(incomingSettings.ambienceVol ?? DEFAULT_SETTINGS.ambienceVol) || 0)),
    muted: Boolean(incomingSettings.muted),
    reducedMotion: Boolean(incomingSettings.reducedMotion),
    lockDaylight: Boolean(incomingSettings.lockDaylight),
    showFloorDroppings: incomingSettings.showFloorDroppings !== false,
    weatherEnabled: Boolean(incomingSettings.weatherEnabled),
    weatherPreset: isWeatherPreset(incomingSettings.weatherPreset) ? incomingSettings.weatherPreset : DEFAULT_SETTINGS.weatherPreset,
    useCustomMusic: Boolean(incomingSettings.useCustomMusic),
    godMode: Boolean(incomingSettings.godMode),
  };
  out.freeWindowCutVouchers = Math.max(0, Math.floor(Number(out.freeWindowCutVouchers ?? 0)));
  out.onboardingStep = Math.max(0, Math.min(10, Math.floor(Number(out.onboardingStep ?? 10))));
  // v1.46: first-launch tutorial choice. Older saves (no field) already know the guide, so no welcome prompt.
  out.tutorialChoice = out.tutorialChoice === 'unset' || out.tutorialChoice === 'play' || out.tutorialChoice === 'skip' ? out.tutorialChoice : 'play';

  // Avoid ID collisions when loading older saves that lack nextId.
  const maxId = out.birds.reduce((m: number, b: any) => {
    const match = /_(\d+)$/.exec(String(b.id));
    return Math.max(m, match ? Number(match[1]) : 0);
  }, 0);
  out.nextId = Math.max(Number(out.nextId) || 100, maxId + 1, 100);
  out.saveVersion = Number(out.saveVersion) || CURRENT_SAVE_VERSION;
  return out as SaveState;
}

// ---- Forward-only migration chain -------------------------------------------------
// Wave 2 (v1.1) writes saveVersion 2. Wave 3+ call migrateSave(raw) with newer targets.
// The chain lives here now so fixtures protect player data in advance.

function migrateV1ToV2(raw: Record<string, any>): Record<string, any> {
  const next = deepClone(raw);
  // Wave 2 fills new foods and fields without touching birds, names, rooms or tokens.
  next.pantry = isObject(next.pantry) ? next.pantry : {};
  for (const f of ALL_FOOD_IDS) {
    if (typeof next.pantry[f] !== 'number') next.pantry[f] = 0;
  }
  next.ownedTools = Array.isArray(next.ownedTools) ? next.ownedTools : [];
  next.ownedWrapStyles = Array.isArray(next.ownedWrapStyles) ? next.ownedWrapStyles : [];
  next.unlockedCityZones = Array.isArray(next.unlockedCityZones) ? next.unlockedCityZones : [];
  if (!next.unlockedCityZones.includes('park_plaza')) next.unlockedCityZones.unshift('park_plaza');
  next.pendingVetReturns = Array.isArray(next.pendingVetReturns) ? next.pendingVetReturns : [];
  next.unlockedFieldGuideIds = Array.isArray(next.unlockedFieldGuideIds) ? next.unlockedFieldGuideIds : [];
  // v1.12 forward defaults: dropping clues, tray-match bonus, band flag and discovered dropping cards.
  next.unlockedDroppingGuideIds = Array.isArray(next.unlockedDroppingGuideIds) ? next.unlockedDroppingGuideIds : ['healthy_firm'];
  if (Array.isArray(next.birds)) {
    next.birds = next.birds.map((b: any) => (b && typeof b === 'object' ? {
      ...b,
      lastDroppingSample: b.lastDroppingSample ?? null,
      droppingMatchedOnBench: Boolean(b.droppingMatchedOnBench),
      isBandPresent: typeof b.isBandPresent === 'boolean' ? b.isBandPresent : b.origin === 'banded_domestic',
    } : b));
  }
  next.medCharges = isObject(next.medCharges) ? next.medCharges : {};
  next.settings = { ...DEFAULT_SETTINGS, ...(isObject(next.settings) ? next.settings : {}), weatherEnabled: false, useCustomMusic: false };
  next.saveVersion = 2;
  next.wave2SchemaReady = true;
  return next;
}

function migrateV2ToV3(raw: Record<string, any>): Record<string, any> {
  const next = deepClone(raw);
  next.rooms = isObject(next.rooms) ? next.rooms : {};
  if (!isObject(next.rooms.aviary_1)) next.rooms.aviary_1 = createAviaryState();
  if (typeof next.aviaryUnlocked !== 'boolean') next.aviaryUnlocked = false;
  if (!isObject(next.roomExpansion)) next.roomExpansion = { room_1: 0, room_2: 0, aviary_1: 0 };
  if (typeof next.adoptedCount !== 'number') next.adoptedCount = 0;
  if (!Array.isArray(next.adoptedAlumni)) next.adoptedAlumni = [];
  next.settings = { ...DEFAULT_SETTINGS, ...(isObject(next.settings) ? next.settings : {}), weatherEnabled: false, useCustomMusic: false };
  next.saveVersion = 3;
  next.wave3SchemaReady = true;
  return next;
}

export const MIGRATIONS: Record<number, (raw: Record<string, any>) => Record<string, any>> = {
  1: migrateV1ToV2,
  2: migrateV2ToV3,
};

/**
 * Migrate a raw save forward to targetVersion (default: current Wave 1 version 1).
 * Future schema waves call this same function with the newer target. Never deletes birds, names, rooms or tokens.
 */
export function migrateSave(raw: unknown, targetVersion: number = CURRENT_SAVE_VERSION, nowMs: number = Date.now()): SaveState {
  if (!isPlausibleSave(raw)) {
    throw new Error('That save is missing required fields.');
  }
  if (targetVersion > MAX_MIGRATION_VERSION) {
    throw new Error('This build cannot migrate to that save version yet.');
  }
  let working = deepClone(raw);
  const startVersion = Number(working.saveVersion);
  if (startVersion > targetVersion) {
    throw new Error(`Save version ${startVersion} is newer than this game supports (${targetVersion}).`);
  }
  for (let v = startVersion; v < targetVersion; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`Missing migration step v${v} -> v${v + 1}.`);
    working = step(working);
  }
  working.saveVersion = targetVersion;
  const state = normalizeState(working, nowMs);
  state.saveVersion = targetVersion;
  return state;
}

// ---- Local storage -----------------------------------------------------------------

export function backupRawSave(raw: string, storage: SaveStorage | undefined = globalThis.localStorage): void {
  if (!storage) return;
  try {
    storage.setItem(BALANCE.SAVE_BACKUP_KEY, raw);
  } catch {
    // Storage may be full or unavailable (private mode). Backup is best-effort.
  }
}

export function saveToLocal(state: SaveState, storage: SaveStorage | undefined = globalThis.localStorage): boolean {
  if (!storage) return false;
  try {
    // Two-tab clobber guard: never overwrite a clearly newer save written by another tab.
    const prevRaw = storage.getItem(BALANCE.SAVE_KEY);
    if (prevRaw) {
      try {
        const prev = JSON.parse(prevRaw);
        if (typeof prev?.savedAtMs === 'number' && prev.savedAtMs > state.savedAtMs + 5000) return false;
      } catch {
        // unreadable previous save: safe to overwrite
      }
    }
    storage.setItem(BALANCE.SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    // QuotaExceededError or blocked storage: caller warns the player and points to Export.
    return false;
  }
}

export interface LoadResult {
  state: SaveState;
  fresh: boolean;
  migratedFromVersion?: number;
  error?: string;
  /** v1.28: the primary save was unreadable, so the rolling backup was loaded instead. */
  restoredFromBackup?: boolean;
  /** v1.28: the damaged primary save was kept under SAVE_CORRUPT_KEY for recovery. */
  corruptPreserved?: boolean;
  /** v1.28: the save on disk comes from a newer game version; this tab must not overwrite it. */
  newerSaveObserved?: boolean;
}

/** v1.28: true when the primary save on disk is clearly newer than the timestamp this tab last wrote. */
export function hasNewerLocalSave(storage: SaveStorage | undefined, mySavedAtMs: number, marginMs = 5000): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(BALANCE.SAVE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { savedAtMs?: unknown };
    return typeof parsed?.savedAtMs === 'number' && Number.isFinite(parsed.savedAtMs) && parsed.savedAtMs > mySavedAtMs + marginMs;
  } catch {
    // An unreadable primary save is not evidence of a newer writer.
    return false;
  }
}

function preserveCorruptRaw(raw: string, storage: SaveStorage): void {
  try {
    storage.setItem(BALANCE.SAVE_CORRUPT_KEY, raw);
  } catch {
    // Best effort: the damaged raw copy is a rescue aid, not required to keep playing.
  }
}

export function loadSave(nowMs: number = Date.now(), storage: SaveStorage | undefined = globalThis.localStorage): LoadResult {
  if (!storage) return { state: createInitialState(nowMs), fresh: true };
  let raw: string | null = null;
  try {
    raw = storage.getItem(BALANCE.SAVE_KEY);
  } catch {
    return { state: createInitialState(nowMs), fresh: true, error: 'Local storage is unavailable.' };
  }
  if (!raw) return { state: createInitialState(nowMs), fresh: true };

  const target = Math.min(CURRENT_SAVE_VERSION, MAX_MIGRATION_VERSION);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
    if (!isPlausibleSave(parsed)) throw new Error('Save shape is not valid.');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not read save.';
    return recoverCorruptSave(raw, storage, nowMs, message);
  }
  const fromVersion = Number(parsed.saveVersion);
  if (fromVersion > target) {
    // Never overwrite or "recover" a save from a newer game version: ask the player to update.
    return {
      state: createInitialState(nowMs),
      fresh: true,
      newerSaveObserved: true,
      error: `This browser holds a save from a newer version of the game (save v${fromVersion}). This copy can read up to v${target}. Refresh or update the game before playing here. Your save was left untouched.`,
    };
  }
  try {
    // Validate, migrate and normalize first. Only a save that loads cleanly replaces the rolling backup.
    const state = migrateSave(parsed, target, nowMs);
    backupRawSave(raw, storage);
    return { state, fresh: false, migratedFromVersion: fromVersion < target ? fromVersion : undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not read save.';
    return recoverCorruptSave(raw, storage, nowMs, message);
  }
}

/** Keep the damaged primary save, then restore the rolling backup if one can be read. */
function recoverCorruptSave(raw: string, storage: SaveStorage, nowMs: number, message: string): LoadResult {
  preserveCorruptRaw(raw, storage);
  const backup = loadBackupSave(nowMs, storage);
  if (!backup.fresh && !backup.error) {
    return {
      state: backup.state,
      fresh: false,
      restoredFromBackup: true,
      corruptPreserved: true,
      error: `Your last save could not be read (${message}). We restored your backup save instead. The damaged save is kept for recovery.`,
    };
  }
  return {
    state: createInitialState(nowMs),
    fresh: true,
    corruptPreserved: true,
    error: `Save recovery failed: ${message} No backup save could be restored.`,
  };
}

export function loadBackupSave(nowMs: number = Date.now(), storage: SaveStorage | undefined = globalThis.localStorage): LoadResult {
  if (!storage) return { state: createInitialState(nowMs), fresh: true };
  let raw: string | null = null;
  try {
    raw = storage.getItem(BALANCE.SAVE_BACKUP_KEY);
  } catch {
    return { state: createInitialState(nowMs), fresh: true, error: 'No backup save is available yet.' };
  }
  if (!raw) return { state: createInitialState(nowMs), fresh: true, error: 'No backup save is available yet.' };
  try {
    const parsed = JSON.parse(raw);
    if (!isPlausibleSave(parsed)) throw new Error('Backup shape is not valid.');
    const fromVersion = Number(parsed.saveVersion);
    const target = Math.min(CURRENT_SAVE_VERSION, MAX_MIGRATION_VERSION);
    if (fromVersion > target) throw new Error('The backup save comes from a newer version of the game.');
    return { state: migrateSave(parsed, target, nowMs), fresh: false };
  } catch {
    return { state: createInitialState(nowMs), fresh: true, error: 'The backup save could not be read.' };
  }
}

// ---- Export / Import code ----------------------------------------------------------

export function exportSaveCode(state: SaveState): string {
  const json = JSON.stringify(state);
  const checksum = fnv1aHex(json);
  const compressed = compressToBase64(json);
  return `${BALANCE.CODE_PREFIX}.${checksum}.${compressed}`;
}

export function importSaveCode(code: string, nowMs: number = Date.now()): ImportResult {
  if (typeof code !== 'string') return { ok: false, error: 'Paste a save code first.' };
  const trimmed = code.trim();
  if (!trimmed) return { ok: false, error: 'Paste a save code first.' };
  if (trimmed.length > 256 * 1024) return { ok: false, error: 'That save code is too large. The limit is 256 KB.' };
  const parts = trimmed.split('.');
  if (parts.length !== 3) return { ok: false, error: 'That save code is not complete. Copy the whole code and try again.' };
  const [prefix, checksum, compressed] = parts;
  if (prefix !== BALANCE.CODE_PREFIX) return { ok: false, error: 'That does not look like a My Pigeon Rescue save code.' };
  if (!/^[0-9a-f]{8}$/i.test(checksum)) return { ok: false, error: 'That save code has a damaged checksum.' };
  if (!compressed || compressed.length < 8) return { ok: false, error: 'That save code looks cut off.' };
  let json = '';
  try {
    json = decompressFromBase64(compressed);
  } catch {
    return { ok: false, error: 'That save code could not be unpacked. It may be damaged or incomplete.' };
  }
  if (!json) return { ok: false, error: 'That save code could not be unpacked. It may be damaged or incomplete.' };
  if (fnv1aHex(json) !== checksum.toLowerCase()) {
    return { ok: false, error: 'That save code failed its checksum check. Nothing was imported.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: 'That save code contains unreadable data.' };
  }
  if (!isPlausibleSave(parsed)) return { ok: false, error: 'That save code is missing required game data.' };
  try {
    const fromVersion = Number(parsed.saveVersion);
    if (fromVersion > CURRENT_SAVE_VERSION) {
      return { ok: false, error: 'That save code comes from a newer version of the game. Update first, then import.' };
    }
    const state = migrateSave(parsed, CURRENT_SAVE_VERSION, nowMs);
    return { ok: true, state };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'That save code could not be loaded.' };
  }
}
