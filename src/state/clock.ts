import { BALANCE } from '../data/balance';
import { isWaterCourseAilment } from '../data/meds';
import type { Pigeon, SaveState, Season } from './types';

/** Clamp raw frame delta so tab switches never spike timers or fling props. */
export function clampDt(rawDtSeconds: number): number {
  if (!Number.isFinite(rawDtSeconds) || rawDtSeconds <= 0) return 0;
  return Math.min(rawDtSeconds, BALANCE.DT_CLAMP);
}

/** v1.28: local calendar day (YYYY-MM-DD) used for once-per-day scritches, goals and care streaks. */
export function dayKey(nowMs: number): string {
  const d = new Date(nowMs);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * v1.32: real-world calendar season for Seasonal loft decor, from the device's local date.
 * Spring: March–May, Summer: June–August, Autumn: September–November, Winter: December–February.
 */
export function seasonFor(nowMs: number): Season {
  const month = new Date(nowMs).getMonth();
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'winter';
}

export interface WallClockReport {
  feggShortcutsReady: string[];
  healReadyBirdIds: string[];
  sessionNestsReady: string[];
}

/**
 * Wall-clock-only pass. This runs on load and whenever the app becomes visible.
 * It advances:
 *   - healing readiness (the stored healCompleteAtMs timestamp passes),
 *   - fegg wall-clock shortcut (3.5 hours),
 *   - "new session" eligibility for fegg pairs.
 * It NEVER advances active-play timers (stageProgressSec, egg/fegg active timers, squab timers),
 * messes, Happiness, Health decay, or contagion. Those need tickActivePlay while visible.
 */
export function applyWallClock(save: SaveState, nowMs: number): WallClockReport {
  const report: WallClockReport = { feggShortcutsReady: [], healReadyBirdIds: [], sessionNestsReady: [] };

  for (const bird of save.birds) {
    if (isHealingReadyAt(bird, nowMs)) report.healReadyBirdIds.push(bird.id);
  }

  for (const room of Object.values(save.rooms)) {
    for (const nest of room.nests) {
      if (nest.feggShortcutAtMs != null && nowMs >= nest.feggShortcutAtMs && nest.feggCooldownSec > 0) {
        nest.feggCooldownSec = 0;
        nest.feggShortcutAtMs = null;
        report.feggShortcutsReady.push(nest.id);
      }
      if (save.sessionCounter > nest.fEggSessionId && !nest.activeSessionDone) {
        nest.activeSessionDone = true;
        report.sessionNestsReady.push(nest.id);
      }
    }
  }
  return report;
}

export function isHealingReadyAt(bird: Pigeon, nowMs: number): boolean {
  return bird.treatmentStage > 0 && bird.healCompleteAtMs != null && bird.healCompleteAtMs <= nowMs && !isWaterCourseAilment(bird.ailment) && (bird.ailment === 'stringfoot' || bird.ailment === 'wing_injury' || bird.ailment === 'leg_injury' || bird.ailment === 'open_wound' || bird.ailment === 'banded_lost' || bird.ailment === 'pmv_wobble' || bird.ailment === 'sour_crop' || bird.ailment === 'feather_mites' || bird.ailment === 'event_release_domestic' || bird.ailment === 'blow_dart' || bird.ailment === 'event_painted' || bird.ailment === 'partial_blind' || bird.ailment === 'blind' || bird.ailment === 'crop_blockage' || bird.ailment === 'hawk_attack' || bird.ailment === 'bullied_scalp');
}

export function healingReady(bird: Pigeon, nowMs: number): boolean {
  return isHealingReadyAt(bird, nowMs);
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  const totalSec = Math.ceil(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
