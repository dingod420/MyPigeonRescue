/**
 * First Play Guide (v1.4, strict guided flow in v1.39): a 10-step walkthrough of the first rescue loop:
 * Starter Kit -> fill bowl -> first window -> scout -> first rescue -> weigh-in ->
 * treat & place -> check-up -> release -> collect the draw. Ends at onboardingStep 10.
 *
 * v1.39: the guide is now a guided flow. While a step runs, the tutorial coach
 * (src/ui/tutorialCoach.ts) spotlights the one control for that step and blocks every other tap.
 * Each step keeps one short body line; the coach adds a short dynamic action line.
 */
import { BALANCE } from './balance';

export interface FirstPlayGuideStep {
  id: string;
  icon: string;
  title: string;
  body: string;
}

export const FIRST_PLAY_GUIDE: FirstPlayGuideStep[] = [
  {
    id: 'starter_kit',
    icon: '🎁',
    title: 'Starter Kit',
    body: 'Let’s set up your rescue room. Tap Decorate, open the Toy Bin, and place the free Seed Bowl, Water Bowl and Cardboard Cubby.',
  },
  {
    id: 'fill_bowl',
    icon: '🌾',
    title: 'Fill the Seed Bowl',
    body: 'Tap Done, then tap the empty Seed Bowl label on the floor. It fills from your pantry. Water refills are always free.',
  },
  {
    id: 'first_window',
    icon: '🪟',
    title: 'Cut a Window',
    body: 'Tap Decorate, then tap an empty wall tile. Your free Window Cut Voucher makes the first screened window free.',
  },
  {
    id: 'go_scouting',
    icon: '🚪',
    title: 'Go Scouting',
    body: 'Tap Done, then Go Scouting. Pick Park Plaza and Basic Seed Mix, then tap Visit Park Plaza.',
  },
  {
    id: 'first_rescue',
    icon: '🔎',
    title: 'First Rescue',
    body: 'Tap the Stringfoot bird with the pulsing halo. Check all 5 dots, tap Start gentle towel capture, then tap in the green ring.',
  },
  {
    id: 'weigh_in',
    icon: '🧺',
    title: 'Weigh In at the Care Bench',
    body: 'Tap Head Home with your bird. Tap the Care Bench. Tap TARE, then place your bird in the scale bowl.',
  },
  {
    id: 'treat_place',
    icon: '🩹',
    title: 'Treat and Place',
    body: 'Match the tray sample with 🔍 Tray Magnifier, then tap the matching card. Pick the diagnosis, finish the mini-game. Buy and apply Mite Mist. Pick its rest spot, then tap Start recovery.',
  },
  {
    id: 'check_up',
    icon: '⏳',
    title: 'Check-Up',
    body: 'Tap ⏩ Speed Up to finish the wait now (1 Speed Up takes 1 min off), or explore while your bird rests. Then tap the Check-up label and finish the final toe check.',
  },
  {
    id: 'release_draw',
    icon: '🕊️',
    title: 'Release for a Draw',
    body: 'Tap your healthy bird, open its Card, tap Release, then Continue and Yes, release. Say goodbye!',
  },
  {
    id: 'collect_draw',
    icon: '🎀',
    title: 'Collect Your Draw',
    body: 'Collect your first reward draw. That is the whole rescue loop — your sanctuary is yours!',
  },
];

/** onboardingStep value that means "First Play Guide finished". */
export const FIRST_PLAY_GUIDE_DONE = FIRST_PLAY_GUIDE.length;

/** Clamp any stored onboardingStep into the valid 0..10 range. */
export function clampGuideStep(step: unknown): number {
  const n = Math.floor(Number(step));
  if (!Number.isFinite(n)) return FIRST_PLAY_GUIDE_DONE;
  return Math.max(0, Math.min(FIRST_PLAY_GUIDE_DONE, n));
}

/**
 * One recovery-time formula for the Store, the Care Bench preview and the guide wait bar:
 * the optional glucose sip shave applies first, then the First Play Guide cap (45 s) for the
 * guided first patient, so preview, real timer and progress bar always agree.
 */
export function recoveryDurationMs(baseMs: number, opts: { sipShave?: boolean; guideRecovery?: boolean } = {}): number {
  const shaved = Math.round(baseMs * (opts.sipShave ? 1 - BALANCE.BENCH.glucoseShavePct : 1));
  return opts.guideRecovery ? Math.min(shaved, BALANCE.HEAL.guideFirstHealMs) : shaved;
}
