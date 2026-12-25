/**
 * First Play Guide (v1.4): a soft, 10-step walkthrough of the first rescue loop:
 * Starter Kit -> fill bowl -> first window -> scout -> first rescue -> weigh-in ->
 * treat & place -> check-up -> release -> collect the draw. Ends at onboardingStep 10.
 * No walls of text: one short line in the HUD hint bar, plus an optional checklist modal.
 */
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
    body: 'Tap Decorate, then Toy Bin. Place the free Seed Bowl, Water Bowl and Cardboard Cubby in the room.',
  },
  {
    id: 'fill_bowl',
    icon: '🌾',
    title: 'Fill the Seed Bowl',
    body: 'Tap the empty Seed Bowl label on the floor. It fills from your pantry. Water refills are always free.',
  },
  {
    id: 'first_window',
    icon: '🪟',
    title: 'Cut a Window',
    body: 'In Decorate mode, tap an empty wall tile. Your free Window Cut Voucher makes the first screened window free.',
  },
  {
    id: 'go_scouting',
    icon: '🚪',
    title: 'Go Scouting',
    body: 'Tap Done, then Go Scouting. Pick Basic Seed Mix and tap Visit Park Plaza.',
  },
  {
    id: 'first_rescue',
    icon: '🔎',
    title: 'First Rescue',
    body: 'Tap the Stringfoot bird with the pulsing halo. Check all 5 dots. Tap Start gentle towel capture, then tap in the green ring.',
  },
  {
    id: 'weigh_in',
    icon: '🧺',
    title: 'Weigh In at the Care Bench',
    body: 'Tap Head Home with your bird. Tap the Care Bench. Tap TARE, then place your bird on the scale bowl.',
  },
  {
    id: 'treat_place',
    icon: '🩹',
    title: 'Treat and Place',
    body: 'Pick the right treatment card. Finish the mini-game. Place your bird on the room floor or in a cozy tote.',
  },
  {
    id: 'check_up',
    icon: '⏳',
    title: 'Check-Up',
    body: 'Wait for the recovery timer. Tap the check-up label on your bird. Finish the unwrap check to reach 100% health.',
  },
  {
    id: 'release_draw',
    icon: '🕊️',
    title: 'Release for a Draw',
    body: 'Open the healthy wild bird card. Tap Release, then Say Goodbye & Draw. The bird flies free and a reward crate lands.',
  },
  {
    id: 'collect_draw',
    icon: '🎀',
    title: 'Collect Your Draw',
    body: 'Collect your first reward draw from the glowing crate. That is the whole rescue loop!',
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
