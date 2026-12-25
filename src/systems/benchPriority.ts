import { isWaterCourseAilment } from '../data/meds';
import type { Pigeon } from '../state/types';
import { needsFinalCheck } from './genetics';

/** v1.4: a bird is "ready" for the Care Bench when a final check is due or any water-course timer has finished. */
export function isBenchReady(bird: Pigeon, nowMs: number): boolean {
  if (needsFinalCheck(bird, nowMs)) return true;
  return isWaterCourseAilment(bird.ailment) && bird.treatmentStage > 0 && bird.healCompleteAtMs != null && bird.healCompleteAtMs <= nowMs;
}

/**
 * Pick the bird the Care Bench should open for when the player taps the bench with no bird selected.
 * Order: pending triage -> any finished check-in (all water-course illnesses, not only canker) ->
 * any water-course bird mid-course -> any bird mid-treatment -> any bird still needing care.
 */
export function pickBenchCandidate(birds: Pigeon[], inScope: (bird: Pigeon) => boolean, nowMs: number): Pigeon | undefined {
  const cands = birds.filter((b) => b.roomId !== 'city' && inScope(b));
  return cands.find((b) => b.pendingTriage)
    ?? cands.find((b) => isBenchReady(b, nowMs))
    ?? cands.find((b) => isWaterCourseAilment(b.ailment) && b.treatmentStage > 0)
    ?? cands.find((b) => b.treatmentStage > 0)
    ?? cands.find((b) => b.ailment !== 'none' && !b.careRewarded && !b.pendingTriage);
}
