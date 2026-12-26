/**
 * v1.39: First Play Guide gate planner.
 *
 * The guide is a strict, step-by-step walkthrough: while onboardingStep is 0..9, the player can
 * only use the one control (or playfield area) the current step needs. The tutorial coach
 * (src/ui/tutorialCoach.ts) dims everything else and blocks every other tap.
 *
 * planGuide() is pure: main.ts gathers the facts (open panels, DOM labels, timers) and turns the
 * returned target into a clickable rectangle. Returning null means "do not block right now"
 * (guide complete, a cutscene plays, or the expected target is not on screen). That fail-open
 * rule keeps a surprise state from locking the player out of the game.
 */
import { clampGuideStep } from '../data/firstPlayGuide';

/** Starter Kit items in the order the guide places them. */
export const STARTER_KIT_ORDER = ['seed_bowl', 'water_bowl', 'cardboard_cubby'] as const;

/** Only the steps that can open a panel during the guide are named. Any other open modal is 'other'. */
export type GuideModal = 'none' | 'store' | 'scout' | 'bird' | 'release' | 'draw' | 'other';

export type GuideCapturePhase = 'intro' | 'game' | 'other' | null;

export type GuideBenchPhase = 'weigh' | 'inspect' | 'treat' | 'support' | 'checkin' | 'other';

export type GuideTarget =
  | { kind: 'decorateButton' }
  | { kind: 'binButton' }
  | { kind: 'binPlace'; itemId: string }
  | { kind: 'decorCanvas' }
  | { kind: 'doneButton' }
  | { kind: 'seedBowlLabel'; labelId: string }
  /** v1.48: a low Water or Seed Bowl label that the step 8 release fix points at. */
  | { kind: 'bowlLabel'; labelId: string; bowl: 'water' | 'seed' }
  | { kind: 'scoutButton' }
  | { kind: 'scoutZone'; zoneId: string }
  | { kind: 'scoutBait'; foodId: string }
  | { kind: 'scoutVisit' }
  | { kind: 'cityBirdLabel'; birdId: string; labelId: string }
  | { kind: 'captureSheet'; phase: 'intro' | 'game' }
  | { kind: 'headHomeButton' }
  | { kind: 'benchHotspot' }
  | { kind: 'benchWeigh'; label: string }
  | { kind: 'benchTrayOpen' }
  | { kind: 'benchTrayPick'; dropTypeId: string }
  | { kind: 'benchDiag'; ailmentId: string; label: string }
  | { kind: 'benchSnip' }
  | { kind: 'benchMedBuy'; medId: string; label: string }
  | { kind: 'benchMed'; medId: string }
  | { kind: 'benchSheet' }
  | { kind: 'restRecovery'; birdId: string | null; birdName: string; remainingMs: number; totalMs: number; speedUps: number }
  | { kind: 'checkinLabel'; labelId: string }
  | { kind: 'guideBirdCanvas'; birdId: string }
  | { kind: 'inspectCardButton' }
  | { kind: 'birdReleaseButton' }
  /** v1.48: the bird card's close button, when Release is blocked by Health. */
  | { kind: 'birdCardClose' }
  | { kind: 'releaseContinue' }
  | { kind: 'releaseConfirm' }
  | { kind: 'drawAction' };

export interface GuideFacts {
  /** Stored onboardingStep (0..10). */
  step: number;
  view: 'room' | 'city';
  roomTool: 'play' | 'decorate';
  binItemId: string | null;
  modal: GuideModal;
  /** Starter Kit items still waiting in the Toy Bin, in guide order. */
  starterBin: string[];
  scoutHasStart: boolean;
  /** In the open Scout panel, the player tapped the Park Plaza zone card. */
  scoutZoneChosen: boolean;
  /** In the open Scout panel, the player tapped the Basic Seed Mix bait card. */
  scoutBaitChosen: boolean;
  /** Basic Seed Mix is in the pantry, so its bait card can be picked. */
  scoutBaitAvailable: boolean;
  releaseStep: 1 | 2 | null;
  drawHasAction: boolean;
  /** The reward draw is still on its wheel: the first tap spins it. */
  drawWheel: boolean;
  /** Which Care Bench screen is open, or null when the bench is closed. */
  benchPhase: GuideBenchPhase | null;
  /** Enabled weigh button text (for example "TARE → 0 g"), or null while the scale settles. */
  benchWeighLabel: string | null;
  /** The inspect screen still shows the closed "Tray Magnifier" button (poop sample not matched or skipped yet). */
  benchTrayOpen: boolean;
  /** The Tray Magnifier compare strip is open and holds the dropping card that matches the tray sample. */
  benchTrayPickId: string | null;
  /** Diagnosis card that matches the bench bird's case, when the inspect screen is open. */
  benchDiagId: string | null;
  benchDiagLabel: string | null;
  /** The treatment mini-game uses green snip gaps (Stringfoot). */
  benchSnip: boolean;
  /** The bench bird is a wild rescue whose feather mites are not treated yet. */
  benchNeedsMite: boolean;
  /** Enabled "Buy · 35 RP" button text under the empty Mite Mist card, or null when there is no buy button. */
  benchMiteBuyLabel: string | null;
  /** The Mite Mist bottle card is on the shelf and can be applied (has charges or a free sample). */
  benchMiteCard: boolean;
  capturePhase: GuideCapturePhase;
  inspectOpen: boolean;
  releaseAnimating: boolean;
  cityBird: { birdId: string; labelId: string } | null;
  seedBowlLabelId: string | null;
  benchLabelPresent: boolean;
  checkinLabelId: string | null;
  guideBird: { id: string; name: string; visible: boolean } | null;
  /** Step 8 (v1.48): the guide bird's release check, so a Health block gets a hint, not a silent coach. */
  guideBirdRelease: { ready: boolean; healthBlocked: boolean; healthPct: number } | null;
  /** Step 8 (v1.48): a low Water or Seed Bowl with a visible label, when Health blocks the release. */
  lowBowl: { kind: 'water' | 'seed'; labelId: string } | null;
  /** Step 7 wait: time left, total time, and Speed Ups owned (one ends the wait at once). */
  recovery: { remainingMs: number; totalMs: number; speedUps: number } | null;
}

export interface GuidePlan {
  step: number;
  target: GuideTarget;
  /** Short, dynamic instruction shown with the step text. */
  action: string;
  /** Stable key: it changes only when the focused target changes. */
  key: string;
}

const ITEM_NAMES: Record<string, string> = {
  seed_bowl: 'Seed Bowl',
  water_bowl: 'Water Bowl',
  cardboard_cubby: 'Cardboard Cubby',
};

function targetKey(t: GuideTarget): string {
  switch (t.kind) {
    case 'binPlace': return `binPlace:${t.itemId}`;
    case 'seedBowlLabel': return `seedBowlLabel:${t.labelId}`;
    case 'bowlLabel': return `bowlLabel:${t.labelId}`;
    case 'scoutZone': return `scoutZone:${t.zoneId}`;
    case 'scoutBait': return `scoutBait:${t.foodId}`;
    case 'benchWeigh': return `benchWeigh:${t.label}`;
    case 'benchTrayPick': return `benchTrayPick:${t.dropTypeId}`;
    case 'benchDiag': return `benchDiag:${t.ailmentId}`;
    case 'benchMedBuy': return `benchMedBuy:${t.medId}`;
    case 'benchMed': return `benchMed:${t.medId}`;
    case 'cityBirdLabel': return `cityBirdLabel:${t.birdId}`;
    case 'captureSheet': return `captureSheet:${t.phase}`;
    case 'checkinLabel': return `checkinLabel:${t.labelId}`;
    case 'guideBirdCanvas': return `guideBirdCanvas:${t.birdId}`;
    default: return t.kind;
  }
}

/**
 * v1.49: the clickable box around the step 8 guide bird. The coach ring and the tap check use this
 * one box, so a tap anywhere inside the pulsing ring counts as a tap on the bird.
 */
export function guideBirdBox(x: number, y: number, viewportW: number): { x: number; y: number; w: number; h: number } {
  const w = Math.min(170, Math.max(120, viewportW * 0.24));
  const h = Math.round(w * 1.12);
  return { x: x - w / 2, y: y - h / 2, w, h };
}

/**
 * v1.49: the bird the step 7 rest card follows. If an older save has more than one recovering
 * bird, pick the one with the shortest wait left (the guided first patient is capped at 45 s).
 */
export function pickRecoveringGuideBird<
  T extends { careRewarded?: boolean; ailment: string; treatmentStage: number; healCompleteAtMs?: number | null },
>(birds: readonly T[]): T | null {
  let best: T | null = null;
  for (const b of birds) {
    if (!b.careRewarded || b.ailment === 'none' || b.treatmentStage <= 0) continue;
    if (!best || (b.healCompleteAtMs ?? Number.POSITIVE_INFINITY) < (best.healCompleteAtMs ?? Number.POSITIVE_INFINITY)) best = b;
  }
  return best;
}

/**
 * Decide which control the current guide step focuses.
 * Returns null when the coach should stay hidden (fail-open).
 */
export function planGuide(f: GuideFacts): GuidePlan | null {
  const step = clampGuideStep(f.step);
  if (step >= 10) return null;
  // The release flight plays without blockers; a tap skips it. The coach returns for the draw.
  if (f.releaseAnimating) return null;

  const plan = (target: GuideTarget, action: string): GuidePlan => ({
    step,
    target,
    action,
    key: `${step}:${targetKey(target)}`,
  });

  // ---- Open panels first: the step's work happens inside them -----------------------------
  if (f.modal === 'store') {
    if (step === 0 && f.starterBin.length > 0) {
      const itemId = f.starterBin[0];
      return plan({ kind: 'binPlace', itemId }, `Tap Place next to the ${ITEM_NAMES[itemId] ?? 'starter item'}.`);
    }
    return null;
  }
  if (f.modal === 'scout') {
    if (step !== 3) return null;
    // The guide walks the player through the real choice: pick the place, then the bait, then go.
    // A default selection is not enough; each card must be tapped once in this open panel.
    if (!f.scoutHasStart) return null;
    if (!f.scoutZoneChosen) return plan({ kind: 'scoutZone', zoneId: 'park_plaza' }, 'Tap 🗺️ Park Plaza to pick the place.');
    if (f.scoutBaitAvailable && !f.scoutBaitChosen) return plan({ kind: 'scoutBait', foodId: 'basic_seed' }, 'Tap 🌾 Basic Seed Mix to pick the bait.');
    return plan({ kind: 'scoutVisit' }, 'Tap Visit Park Plaza.');
  }
  if (f.modal === 'bird') {
    if (step === 8) {
      // v1.48: a Health block (for example Health slipped below 100% after an empty bowl) must not
      // leave the player on a card with no Release button and no coach. Name the fix and close the card;
      // the room coach then points at the low bowl. Other blockers fail open (no modal trap).
      if (f.guideBirdRelease?.healthBlocked) {
        const bowl = f.lowBowl ? (f.lowBowl.kind === 'water' ? 'Water Bowl' : 'Seed Bowl') : null;
        return plan(
          { kind: 'birdCardClose' },
          bowl
            ? `Health is ${f.guideBirdRelease.healthPct}% — close this card, then refill the ${bowl}.`
            : 'Health must be 100% before release. Close this card and check the bowls.',
        );
      }
      return plan({ kind: 'birdReleaseButton' }, 'Tap the 🕊️ Release button on the bird card.');
    }
    return null;
  }
  if (f.modal === 'release') {
    if (step === 8 && f.releaseStep === 1) return plan({ kind: 'releaseContinue' }, 'Tap Continue.');
    if (step === 8 && f.releaseStep === 2) return plan({ kind: 'releaseConfirm' }, 'Tap the release button to say goodbye.');
    return null;
  }
  if (f.modal === 'draw') {
    if (step === 9 && f.drawHasAction) {
      // v1.49: the wheel and the Collect button are two different actions. Separate keys make the
      // coach bubble refresh its text after the wheel has been spun.
      return {
        step,
        target: { kind: 'drawAction' },
        action: f.drawWheel ? 'Spin the wheel for your reward.' : 'Collect your reward draw.',
        key: `9:drawAction:${f.drawWheel ? 'wheel' : 'collect'}`,
      };
    }
    return null;
  }
  if (f.modal === 'other') return null;

  // ---- City capture sheet ---------------------------------------------------------------
  if (f.capturePhase) {
    if (step !== 4) return null;
    if (f.capturePhase === 'intro') return plan({ kind: 'captureSheet', phase: 'intro' }, 'Check all 5 dots, then tap Start gentle towel capture.');
    if (f.capturePhase === 'game') return plan({ kind: 'captureSheet', phase: 'game' }, 'Tap when the moving ring lines up with the green zone.');
    return null; // result / all-clear screens close on their own
  }

  // ---- Care Bench sheet (steps 5 to 8) --------------------------------------------------
  if (f.benchPhase) {
    if (step < 5 || step > 8) return null;
    if (step === 5 || step === 6) {
      // Spotlight the current Care Bench control so the guide shows the case (Stringfoot), the
      // matching diagnosis card and the mini-game move, not just the whole sheet.
      if (f.benchPhase === 'weigh') {
        if (f.benchWeighLabel) return plan({ kind: 'benchWeigh', label: f.benchWeighLabel }, `Tap ${f.benchWeighLabel}.`);
        return plan({ kind: 'benchSheet' }, 'Weighing your bird… one moment.');
      }
      if (f.benchPhase === 'inspect') {
        // Tray Magnifier first (v1.45), step 6 only: open it, then match the dropping card to the
        // tray sample. Once matched (or skipped), the diagnosis card is next.
        if (step === 6) {
          if (f.benchTrayOpen) return plan({ kind: 'benchTrayOpen' }, 'Tap 🔍 Tray Magnifier to identify the poop sample.');
          if (f.benchTrayPickId) return plan({ kind: 'benchTrayPick', dropTypeId: f.benchTrayPickId }, 'Tap the dropping card that matches the tray sample.');
        }
        if (f.benchDiagId && f.benchDiagLabel) {
          return plan({ kind: 'benchDiag', ailmentId: f.benchDiagId, label: f.benchDiagLabel }, `Tap the ${f.benchDiagLabel} card — it matches the tell.`);
        }
        return plan({ kind: 'benchSheet' }, 'Pick the diagnosis card that matches the signs.');
      }
      if (f.benchPhase === 'treat') {
        if (f.benchSnip) return plan({ kind: 'benchSnip' }, 'Tap each bright green gap to snip the thread. Never tap the toes.');
        return plan({ kind: 'benchSheet' }, 'Finish the gentle mini-game.');
      }
      if (f.benchPhase === 'support') {
        // Wild rescues carry feather mites: buy the empty Mite Mist bottle, then tap it to apply it.
        if (step === 6 && f.benchNeedsMite) {
          if (f.benchMiteBuyLabel) {
            return plan(
              { kind: 'benchMedBuy', medId: 'mite_mist', label: f.benchMiteBuyLabel },
              `Tap ${f.benchMiteBuyLabel} under Mite Mist to treat feather mites.`,
            );
          }
          if (f.benchMiteCard) return plan({ kind: 'benchMed', medId: 'mite_mist' }, 'Tap the Mite Mist bottle to apply it.');
        }
        return plan({ kind: 'benchSheet' }, step === 5 ? 'Follow the Care Bench steps for your bird.' : 'Pick where your bird rests, then tap Start recovery.');
      }
      return plan({ kind: 'benchSheet' }, step === 5 ? 'Follow the Care Bench steps for your bird.' : 'Pick where your bird rests, then tap Start recovery.');
    }
    const action = step === 7 ? 'Finish the check-up, then tap Back to the room.' : 'Tap Back to the room.';
    return plan({ kind: 'benchSheet' }, action);
  }

  switch (step) {
    case 0: {
      if (f.view !== 'room') return null;
      if (f.roomTool === 'decorate') {
        if (f.binItemId) return plan({ kind: 'decorCanvas' }, 'Tap a green floor tile to place it.');
        return plan({ kind: 'binButton' }, 'Tap 🧸 Toy Bin.');
      }
      return plan({ kind: 'decorateButton' }, 'Tap 🎨 Decorate.');
    }
    case 1: {
      if (f.view !== 'room') return null;
      if (f.roomTool === 'decorate') return plan({ kind: 'doneButton' }, 'Tap Done.');
      if (f.seedBowlLabelId) return plan({ kind: 'seedBowlLabel', labelId: f.seedBowlLabelId }, 'Tap the Seed Bowl label on the floor.');
      return null;
    }
    case 2: {
      if (f.view !== 'room') return null;
      if (f.roomTool !== 'decorate') return plan({ kind: 'decorateButton' }, 'Tap 🎨 Decorate.');
      if (f.binItemId) return null;
      return plan({ kind: 'decorCanvas' }, 'Tap an empty wall tile to cut your free window.');
    }
    case 3: {
      if (f.view !== 'room') return null;
      if (f.roomTool === 'decorate') return plan({ kind: 'doneButton' }, 'Tap Done.');
      return plan({ kind: 'scoutButton' }, 'Tap 🚪 Go Scouting.');
    }
    case 4: {
      if (f.view !== 'city') return null;
      if (!f.cityBird) return null;
      return plan({ kind: 'cityBirdLabel', birdId: f.cityBird.birdId, labelId: f.cityBird.labelId }, 'Tap the glowing Stringfoot label.');
    }
    case 5: {
      if (f.view === 'city') return plan({ kind: 'headHomeButton' }, 'Tap 🏠 Head Home.');
      if (f.view === 'room' && !f.inspectOpen && f.benchLabelPresent) return plan({ kind: 'benchHotspot' }, 'Tap the Care Bench label.');
      return null;
    }
    case 6: {
      if (f.view !== 'room' || !f.benchLabelPresent) return null;
      return plan({ kind: 'benchHotspot' }, 'Tap the Care Bench to carry on.');
    }
    case 7: {
      if (f.view !== 'room') return null;
      if (f.recovery && f.recovery.remainingMs > 0) {
        // The recovery timer never locks the screen: the coach shows a countdown card while the
        // player can keep caring for the flock. With a Speed Up in hand the card offers a one-tap
        // button that ends the wait (the guided first wait is 45 s, so 1 Speed Up ends it); with
        // none left, the player explores until the Check-up label appears.
        const speedUps = f.recovery.speedUps;
        return plan(
          {
            kind: 'restRecovery',
            birdId: f.guideBird?.id ?? null,
            birdName: f.guideBird?.name ?? 'Your bird',
            remainingMs: f.recovery.remainingMs,
            totalMs: f.recovery.totalMs,
            speedUps,
          },
          speedUps > 0
            ? 'Tap ⏩ Speed Up to finish the wait now.'
            : 'Explore while your bird rests. Check-up opens when the timer ends.',
        );
      }
      if (f.checkinLabelId) return plan({ kind: 'checkinLabel', labelId: f.checkinLabelId }, 'Tap the glowing Check-up label on your bird.');
      return null;
    }
    case 8: {
      if (f.view !== 'room') return null;
      // v1.48: Health below 100% blocks the Release button. Refill the low bowl first; the guided
      // bird is back at 100% Health as soon as both bowls are clean, then the release flow resumes.
      // No bowl label on screen: fail open (never loop the card), so the player can refill by hand.
      if (f.guideBirdRelease?.healthBlocked) {
        if (!f.lowBowl) return null;
        return plan(
          { kind: 'bowlLabel', labelId: f.lowBowl.labelId, bowl: f.lowBowl.kind },
          f.lowBowl.kind === 'water' ? 'Tap the Water Bowl label to refill it.' : 'Tap the Seed Bowl label to refill it.',
        );
      }
      if (f.inspectOpen) return plan({ kind: 'inspectCardButton' }, 'Tap 📋 Card to open your bird’s card.');
      if (f.guideBird && f.guideBird.visible) return plan({ kind: 'guideBirdCanvas', birdId: f.guideBird.id }, `Tap ${f.guideBird.name} to open the close-up.`);
      return null;
    }
    case 9:
      return null;
    default:
      return null;
  }
}
