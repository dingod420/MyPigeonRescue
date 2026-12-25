import { AILMENTS } from '../data/ailments';
import { MEDS, isWaterCourseAilment, medForAilment, waterCourseStages } from '../data/meds';
import { BALANCE, healDurationMs } from '../data/balance';
import { clamp } from '../state/factories';
import type { AilmentId, BirdRoomId, Bowl, Mess, Pigeon, RoomState, RoomZoneId, SaveState } from '../state/types';

export type ContagionEvent =
  | { type: 'outbreakStarted'; roomId: RoomZoneId }
  | { type: 'bowlFlagged'; roomId: RoomZoneId; bowlId: string; bowlKind: Bowl['kind'] }
  | { type: 'birdInfected'; roomId: RoomZoneId; birdId: string; birdName: string; sourceBowlId?: string; ailment?: AilmentId }
  | { type: 'outbreakCleared'; roomId: RoomZoneId };

export const SANITIZE_STEP_LABELS = ['Dump old contents', 'Spray diluted white vinegar', 'Rinse with clean water', 'Refill fresh'] as const;

export function isQuarantined(bird: Pigeon): boolean {
  return String(bird.roomId).startsWith('quarantine_');
}

export function isContagiousActive(bird: Pigeon): boolean {
  return bird.isContagious && bird.ailment !== 'none';
}

export function homeRoomOfBird(save: SaveState, bird: Pigeon): RoomZoneId | undefined {
  if (bird.roomId === 'city') return undefined;
  if (isQuarantined(bird)) return bird.qRoomId ?? bird.homeRoomId ?? save.activeRoomId;
  if (bird.roomId === 'room_1' || bird.roomId === 'room_2' || bird.roomId === 'aviary_1') return bird.roomId;
  return undefined;
}

/**
 * v1.4: which illness a shared bowl passes on. Only gut/airway bugs use the bowl.
 * Feather mites and PMV spread by close contact, so they never flag a bowl.
 */
export function bowlSpreadAilment(ailment: AilmentId): AilmentId | null {
  switch (ailment) {
    case 'canker': return 'canker';
    case 'respiratory_infection':
    case 'respiratory_fluffed': return 'respiratory_infection';
    case 'coccidiosis': return 'coccidiosis';
    case 'sour_crop': return 'sour_crop';
    case 'internal_worms': return 'internal_worms';
    default: return null;
  }
}

export function floorContagiousBirds(save: SaveState, roomId: RoomZoneId): Pigeon[] {
  return save.birds.filter((b) => b.roomId === roomId && !b.pendingTriage && isContagiousActive(b));
}

export function quarantinedContagiousBirds(save: SaveState, roomId: RoomZoneId): Pigeon[] {
  return save.birds.filter((b) => isQuarantined(b) && (b.qRoomId ?? b.homeRoomId) === roomId && isContagiousActive(b));
}

export function allContagiousBirdsForRoom(save: SaveState, roomId: RoomZoneId): Pigeon[] {
  return save.birds.filter((b) => !b.pendingTriage && homeRoomOfBird(save, b) === roomId && isContagiousActive(b));
}

export function quarantinedBirdsForRoom(save: SaveState, roomId: RoomZoneId): Pigeon[] {
  return save.birds.filter((b) => isQuarantined(b) && (b.qRoomId ?? b.homeRoomId) === roomId);
}

export interface OutbreakCause {
  /** Canonical ailment ids behind the current alert (one or more). */
  ailments: AilmentId[];
  /** Short label for chips and headings: the one illness name, or "Contagious" when mixed or unknown. */
  shortName: string;
  /** Full label: the one illness name, or "Contagious illness" when mixed or unknown. */
  name: string;
  /** Checklist heading: "Canker Outbreak" or "Contagious Outbreak". */
  heading: string;
}

/** Name the illness behind a room's outbreak warning and checklist, so it does not always say "Canker". */
export function outbreakCauseFor(save: SaveState, roomId: RoomZoneId): OutbreakCause {
  const room = save.rooms[roomId];
  const canon = (a: AilmentId): AilmentId => (a === 'respiratory_fluffed' ? 'respiratory_infection' : a);
  const ids: AilmentId[] = [];
  const add = (a: AilmentId | undefined | null) => {
    if (!a || a === 'none') return;
    const c = canon(a);
    if (!ids.includes(c)) ids.push(c);
  };
  // Birds already in this room (floor or quarantine tote), birds waiting at Care Bench intake, and flagged bowls.
  for (const b of save.birds) {
    if (!isContagiousActive(b)) continue;
    if (homeRoomOfBird(save, b) !== roomId) continue;
    add(b.ailment);
  }
  if (room) {
    for (const bowl of room.bowls) if (bowl.flagged) add(bowl.sourceAilment);
  }
  if (ids.length === 1) {
    const def = AILMENTS[ids[0]];
    return { ailments: ids, shortName: def.shortName, name: def.name, heading: `${def.shortName} Outbreak` };
  }
  return { ailments: ids, shortName: 'Contagious', name: 'Contagious illness', heading: 'Contagious Outbreak' };
}

/** Base 2 clear totes + extra temporary clear totes whenever more infected birds need isolating. */
export function quarantineSlotCount(save: SaveState, roomId: RoomZoneId): number {
  const infected = allContagiousBirdsForRoom(save, roomId).length;
  const pending = save.birds.filter((b) => b.pendingTriage && homeRoomOfBird(save, b) === roomId && isContagiousActive(b)).length;
  return Math.max(BALANCE.QUARANTINE_BASE_SLOTS, infected + pending);
}

export function flaggedRiskBowls(room: RoomState): Bowl[] {
  return room.bowls.filter((b) => b.flagged && b.fill > 0.2);
}

export function markNearbyMessesContaminated(room: RoomState, bowl: Bowl, radius = 2.5): void {
  for (const m of room.messes) {
    if (Math.hypot(m.x - bowl.x, m.y - bowl.y) <= radius) m.contaminated = true;
  }
}

export function flagBowlForContagion(save: SaveState, roomId: RoomZoneId, bowlId: string): Bowl | null {
  const room = save.rooms[roomId];
  const bowl = room?.bowls.find((b) => b.id === bowlId);
  if (!room || !bowl) return null;
  bowl.flagged = true;
  bowl.sanitizeStep = 0;
  markNearbyMessesContaminated(room, bowl);
  room.outbreakActive = true;
  room.outbreakHadContagious = true;
  return bowl;
}

/**
 * Contagion simulation. STRICTLY active-play only: if active === false, nothing changes.
 *
 * 1. A contagious floor bird drinking from a bowl flags that bowl with shared-bowl risk (amber ring).
 * 2. Every 90s of active play, each healthy floor bird in that room rolls a 20% infection chance
 *    for each room with at least one flagged bowl that still holds contents.
 * 3. An outbreak clears once no layer-3 infected birds remain, no floor birds are contagious,
 *    and every flagged bowl has finished the dump -> vinegar -> rinse -> refill sequence.
 */
export function tickContagion(
  save: SaveState,
  activeRoomId: RoomZoneId,
  dtSec: number,
  active: boolean,
  rng: () => number = Math.random,
): ContagionEvent[] {
  const events: ContagionEvent[] = [];
  if (!active || dtSec <= 0) return events;
  const room = save.rooms[activeRoomId];
  if (!room) return events;

  let floorCont = floorContagiousBirds(save, activeRoomId).filter((b) => b.lifeStage !== 'squab' && b.lifeStage !== 'egg');
  const anyFlaggedInitially = room.bowls.some((b) => b.flagged);
  const outbreakNowInitially = floorCont.length > 0 || anyFlaggedInitially;

  if (outbreakNowInitially && !room.outbreakActive) {
    room.outbreakActive = true;
    if (floorCont.length > 0) room.outbreakHadContagious = true;
    events.push({ type: 'outbreakStarted', roomId: activeRoomId });
  }
  if (floorCont.length > 0) room.outbreakHadContagious = true;

  // Step A: contagious floor bird drinks from an unflagged bowl -> shared-bowl risk.
  // v1.4: only bowl-spreading illnesses flag a bowl (feather mites and PMV do not).
  const bowlSpreaders = floorCont.filter((b) => bowlSpreadAilment(b.ailment) !== null);
  const unflaggedWithContents = room.bowls.filter((b) => !b.flagged && b.fill > 0.08);
  if (bowlSpreaders.length > 0 && unflaggedWithContents.length > 0) {
    room.contagionDrinkAccumSec += dtSec;
    const drinkDelay = (BALANCE.CONTAGION.drinkFlagMinSec + BALANCE.CONTAGION.drinkFlagMaxSec) / 2; // 9s
    if (room.contagionDrinkAccumSec >= drinkDelay) {
      room.contagionDrinkAccumSec = 0;
      // Nearest unflagged bowl to the first contagious bird that spreads through a bowl.
      const b0 = bowlSpreaders[0];
      let nearest = unflaggedWithContents[0];
      let best = Infinity;
      for (const bowl of unflaggedWithContents) {
        const d = Math.hypot((b0.pos[0] ?? 0) - (bowl.x - 4.5), (b0.pos[2] ?? 0) - (bowl.y - 4.5));
        if (d < best) {
          best = d;
          nearest = bowl;
        }
      }
      nearest.flagged = true;
      nearest.sanitizeStep = 0;
      nearest.sourceAilment = bowlSpreadAilment(b0.ailment) ?? 'canker';
      markNearbyMessesContaminated(room, nearest);
      room.outbreakActive = true;
      room.outbreakHadContagious = true;
      events.push({ type: 'bowlFlagged', roomId: activeRoomId, bowlId: nearest.id, bowlKind: nearest.kind });
    }
  } else {
    room.contagionDrinkAccumSec = 0;
  }

  // Step B: 90s active-play roll for healthy floor birds when a flagged bowl still holds contents.
  const riskyBowls = flaggedRiskBowls(room);
  if (riskyBowls.length > 0) {
    room.contagionRiskAccumSec += dtSec;
    const interval = BALANCE.CONTAGION.rollIntervalSec;
    // Guard loop iterations for tests/fast-forward: cap at 24 rolls per call.
    let guard = 0;
    while (room.contagionRiskAccumSec >= interval && guard < 24) {
      guard++;
      room.contagionRiskAccumSec -= interval;
      const healthyFloor = save.birds.filter(
        (b) =>
          b.roomId === activeRoomId &&
          !b.pendingTriage &&
          !isContagiousActive(b) &&
          b.ailment === 'none' &&
          b.lifeStage !== 'squab' &&
          b.lifeStage !== 'egg',
      );
      // v1.4: a shared bowl passes on the sick bird's own illness. Legacy flagged bowls without a
      // source fall back to a bowl-spreading bird in the room, then to canker.
      const spreadAilment: AilmentId =
        riskyBowls.map((b) => b.sourceAilment).find((a): a is AilmentId => !!a && bowlSpreadAilment(a) !== null)
        ?? floorCont.map((b) => bowlSpreadAilment(b.ailment)).find((a): a is AilmentId => a !== null)
        ?? 'canker';
      for (const bird of healthyFloor) {
        if (rng() < BALANCE.CONTAGION.infectionChance) {
          bird.ailment = spreadAilment;
          bird.isContagious = true;
          bird.treatmentStage = 0;
          bird.healCompleteAtMs = null;
          bird.careRewarded = false;
          bird.pendingTriage = false;
          // Fast in-room re-triage: 1-tap Isolate -> water course, skipping the full Weigh/Diagnosis bench.
          bird.inRoomInfection = true;
          bird.qBowl = { isTreated: false, stagesDone: 0 };
          bird.health = Math.min(bird.health, 68);
          bird.happiness = clamp(bird.happiness - 8, 0, 100);
          room.outbreakHadContagious = true;
          events.push({
            type: 'birdInfected',
            roomId: activeRoomId,
            birdId: bird.id,
            birdName: bird.name,
            sourceBowlId: riskyBowls[0]?.id,
            ailment: spreadAilment,
          });
        }
      }
      floorCont = floorContagiousBirds(save, activeRoomId).filter((b) => b.lifeStage !== 'squab' && b.lifeStage !== 'egg');
    }
  } else if (room.contagionRiskAccumSec > 0 && flaggedRiskBowls(room).length === 0 && !room.bowls.some((b) => b.flagged)) {
    room.contagionRiskAccumSec = 0;
  }

  // Step C: outbreak cleared? Needs every step finished AND no infected birds left in the room (incl. quarantine).
  const flaggedStill = room.bowls.some((b) => b.flagged);
  const floorContAfter = floorContagiousBirds(save, activeRoomId);
  const contagiousLeft = allContagiousBirdsForRoom(save, activeRoomId);
  const outbreakNowAfter = floorContAfter.length > 0 || flaggedStill;
  if (room.outbreakActive && !outbreakNowAfter && contagiousLeft.length === 0) {
    room.outbreakActive = false;
    room.outbreakHadContagious = false;
    room.contagionRiskAccumSec = 0;
    room.contagionDrinkAccumSec = 0;
    events.push({ type: 'outbreakCleared', roomId: activeRoomId });
  } else if (room.outbreakActive && !outbreakNowAfter && contagiousLeft.length > 0) {
    // Everyone contagious is safely isolated; keep the checklist open until treatment finishes.
    room.contagionRiskAccumSec = 0;
  }

  return events;
}

export interface ContagionChecklist {
  active: boolean;
  roomId: RoomZoneId;
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  floorContagious: Pigeon[];
  quarantinedContagious: Pigeon[];
  allContagious: Pigeon[];
  flaggedBowls: Bowl[];
  contaminatedMesses: Mess[];
  readyCheckins: Pigeon[];
  waitingCheckins: Pigeon[];
  untreated: Pigeon[];
}

export function getContagionChecklist(save: SaveState, roomId: RoomZoneId, nowMs: number = Date.now()): ContagionChecklist {
  const room = save.rooms[roomId];
  const floorContagious = floorContagiousBirds(save, roomId).filter((b) => !b.pendingTriage);
  const quarantinedContagious = quarantinedContagiousBirds(save, roomId);
  const allContagious = allContagiousBirdsForRoom(save, roomId);
  const flaggedBowls = room ? room.bowls.filter((b) => b.flagged) : [];
  const contaminatedMesses = room ? room.messes.filter((m) => m.contaminated) : [];
  const active = Boolean(room?.outbreakActive) || floorContagious.length > 0 || flaggedBowls.length > 0 || quarantinedContagious.length > 0;
  const step1Done = floorContagious.length === 0;
  const step2Done = flaggedBowls.length === 0 && contaminatedMesses.length === 0;
  const step3Done = allContagious.length === 0 && flaggedBowls.length === 0;
  const waterCourse = (b: Pigeon): boolean => isWaterCourseAilment(b.ailment);
  const readyCheckins = allContagious.filter((b) => waterCourse(b) && b.treatmentStage > 0 && b.healCompleteAtMs != null && b.healCompleteAtMs <= nowMs);
  const waitingCheckins = allContagious.filter((b) => waterCourse(b) && b.treatmentStage > 0 && (b.healCompleteAtMs == null || b.healCompleteAtMs > nowMs));
  const untreated = allContagious.filter((b) => b.treatmentStage <= 0);
  return {
    active,
    roomId,
    step1Done,
    step2Done,
    step3Done,
    floorContagious,
    quarantinedContagious,
    allContagious,
    flaggedBowls,
    contaminatedMesses,
    readyCheckins,
    waitingCheckins,
    untreated,
  };
}

/**
 * Advance a treated canker bird's water course. Each stage is a timed treated-water refresh.
 * The player can only check in after the wall-clock healCompleteAtMs passes (offline or active).
 */
export function performCankerCheckIn(
  save: SaveState,
  birdId: string,
  nowMs: number,
): { ok: boolean; cleared?: boolean; stage?: number; message: string } {
  const bird = save.birds.find((b) => b.id === birdId);
  if (!bird) return { ok: false, message: 'That bird is not in the sanctuary.' };
  const waterCourse = isWaterCourseAilment(bird.ailment);
  if (!waterCourse) return { ok: false, message: 'No medicated-water course is active for this bird.' };
  if (bird.treatmentStage <= 0) return { ok: false, message: 'Finish the Care Bench mini-game first.' };
  if (bird.healCompleteAtMs != null && bird.healCompleteAtMs > nowMs) {
    return { ok: false, message: 'The treated water needs a little more time before the next check-in.' };
  }
  const stages = waterCourseStages(bird.ailment);
  const shortCourse = AILMENTS[bird.ailment].shortName;
  const doneStages = Math.max(bird.treatmentStage, bird.treatStagesDone ?? 0);
  // v1.12 strict completion rule (internal_worms = 2 stages): clears only when
  // now >= healCompleteAtMs (checked above) AND treatStagesDone >= stages. Both hold -> clear now.
  if (doneStages >= stages) {
    return clearWaterCourse(bird, stages, nowMs, shortCourse);
  }
  if (bird.treatmentStage >= stages) {
    return { ok: false, message: 'This water course is already complete.' };
  }
  bird.treatmentStage += 1;
  bird.treatStagesDone = Math.max(bird.treatStagesDone ?? 0, bird.treatmentStage);
  bird.lastTreatedAtMs = nowMs;
  // Quarantine slots carry their own embedded medicated-water bowl (free refills, zero floor space).
  bird.qBowl = { isTreated: true, stagesDone: Math.min(stages, bird.treatmentStage), medId: bird.activeMedId ?? medForAilment(bird.ailment), treatStagesDone: bird.treatStagesDone, lastTreatedAtMs: nowMs };
  if (bird.treatmentStage >= stages && (bird.treatStagesDone ?? 0) >= stages) {
    return clearWaterCourse(bird, stages, nowMs, shortCourse);
  }
  const base = healDurationMs(bird.ailment);
  const duration = Math.round(base * (bird.sipShave ? 1 - BALANCE.BENCH.glucoseShavePct : 1));
  // healCompleteAtMs is a ready-for-next-dose gate: late doses never add any penalty.
  bird.healCompleteAtMs = nowMs + duration;
  const activeMed = bird.activeMedId ?? bird.medId ?? medForAilment(bird.ailment);
  const medName = activeMed ? MEDS[activeMed].name : 'Treated water';
  return {
    ok: true,
    cleared: false,
    stage: bird.treatmentStage,
    message: `${medName} mixed into fresh treated water for ${bird.name} (dose ${bird.treatmentStage} of ${stages}). Next dose timer started.`,
  };
}

/**
 * v1.12: Internal Worms strict completion check: now >= healCompleteAtMs AND treatStagesDone >= 2.
 * Time alone never finishes the case while a treated-water refresh is still missing.
 */
export function wormCourseReady(bird: Pigeon, nowMs: number): boolean {
  if (bird.ailment !== 'internal_worms') return false;
  const stages = waterCourseStages(bird.ailment);
  return (bird.treatStagesDone ?? 0) >= stages && bird.healCompleteAtMs != null && nowMs >= bird.healCompleteAtMs;
}

/** Clear a finished water course 100% clean (late refreshes never add a penalty). */
function clearWaterCourse(
  bird: Pigeon,
  stages: number,
  nowMs: number,
  shortCourse: string,
): { ok: boolean; cleared?: boolean; stage?: number; message: string } {
  bird.isContagious = false;
  bird.ailment = 'none';
  bird.treatmentStage = 0;
  bird.healCompleteAtMs = null;
  bird.wrapStyleId = null;
  bird.health = 100;
  bird.settlingUntilMs = nowMs + BALANCE.SETTLING_MS;
  bird.happiness = clamp(bird.happiness + 10, 0, 100);
  bird.careRewarded = true;
  bird.inRoomInfection = false;
  bird.medId = null;
  bird.activeMedId = null;
  bird.treatStagesDone = stages;
  bird.qBowl = { isTreated: false, stagesDone: stages, medId: null, treatStagesDone: stages, lastTreatedAtMs: nowMs };
  // The ailment resolved: the old abnormal tray clue no longer applies.
  bird.lastDroppingSample = null;
  bird.trayScrubbed = false;
  return { ok: true, cleared: true, stage: stages, message: `${bird.name} finished the medicated water course. ${shortCourse} cleared — health 100%!` };
}

/**
 * Next step of bowl sanitation.
 * flagged bowl: dump -> spray diluted vinegar -> rinse -> refill (clears flag)
 * clean bowl: empty or fill only.
 */
export function nextBowlSanitizeStep(bowl: Bowl): string {
  if (!bowl.flagged) {
    bowl.fill = bowl.fill < 0.5 ? 1 : 0;
    return bowl.fill > 0 ? 'Bowl refilled fresh.' : 'Bowl dumped.';
  }
  switch (bowl.sanitizeStep) {
    case 0:
      bowl.sanitizeStep = 1;
      bowl.fill = 0;
      return 'Dumped old contents. Next: spray diluted white vinegar.';
    case 1:
      bowl.sanitizeStep = 2;
      bowl.fill = 0;
      return 'Sprayed diluted white vinegar. Safe for birds when used away from them. Next: rinse.';
    case 2:
      bowl.sanitizeStep = 3;
      bowl.fill = 0;
      return 'Rinsed with clean water. Next: refill fresh.';
    case 3:
      bowl.sanitizeStep = 0;
      bowl.fill = 1;
      bowl.flagged = false;
      delete bowl.sourceAilment;
      return 'Refilled fresh! Shared-bowl risk cleared.';
    default:
      return 'Bowl is clean.';
  }
}

/** Select the next free quarantine slot number for a room. */
export function nextQuarantineRoomId(save: SaveState, roomId: RoomZoneId): BirdRoomId {
  const used = new Set(save.birds.filter((b) => isQuarantined(b) && (b.qRoomId ?? b.homeRoomId) === roomId).map((b) => String(b.roomId)));
  const slots = Math.max(quarantineSlotCount(save, roomId), used.size + 1);
  for (let i = 1; i <= slots + 2; i++) {
    const id = `quarantine_${i}` as BirdRoomId;
    if (!used.has(id)) return id;
  }
  return `quarantine_${slots + 1}` as BirdRoomId;
}
