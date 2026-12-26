import { describe, expect, it } from 'vitest';
import { STARTER_KIT_ORDER, guideBirdBox, pickRecoveringGuideBird, planGuide, type GuideFacts, type GuidePlan } from '../src/systems/guidePlanner';

function facts(over: Partial<GuideFacts> = {}): GuideFacts {
  return {
    step: 0,
    view: 'room',
    roomTool: 'play',
    binItemId: null,
    modal: 'none',
    starterBin: [],
    scoutHasStart: false,
    scoutZoneChosen: false,
    scoutBaitChosen: false,
    scoutBaitAvailable: false,
    releaseStep: null,
    drawHasAction: false,
    drawWheel: false,
    benchPhase: null,
    benchWeighLabel: null,
    benchTrayOpen: false,
    benchTrayPickId: null,
    benchDiagId: null,
    benchDiagLabel: null,
    benchSnip: false,
    benchNeedsMite: false,
    benchMiteBuyLabel: null,
    benchMiteCard: false,
    capturePhase: null,
    inspectOpen: false,
    releaseAnimating: false,
    cityBird: null,
    seedBowlLabelId: null,
    benchLabelPresent: false,
    checkinLabelId: null,
    guideBird: null,
    guideBirdRelease: null,
    lowBowl: null,
    recovery: null,
    ...over,
  };
}

function target(plan: GuidePlan | null): string | null {
  return plan ? plan.target.kind : null;
}

describe('guidePlanner: strict First Play Guide targets', () => {
  it('returns null once the guide is complete or the release flight plays', () => {
    for (let step = 10; step <= 12; step += 1) {
      expect(planGuide(facts({ step, modal: 'scout', scoutHasStart: true }))).toBeNull();
      expect(planGuide(facts({ step, modal: 'draw', drawHasAction: true }))).toBeNull();
    }
    expect(planGuide(facts({ step: 8, releaseAnimating: true, guideBird: { id: 'b1', name: 'Crumb', visible: true } }))).toBeNull();
  });

  it('step 0 walks the Starter Kit: Decorate, Toy Bin, each item in order, then a floor tap', () => {
    expect(STARTER_KIT_ORDER).toEqual(['seed_bowl', 'water_bowl', 'cardboard_cubby']);
    expect(target(planGuide(facts({ step: 0 })))).toBe('decorateButton');
    expect(target(planGuide(facts({ step: 0, roomTool: 'decorate' })))).toBe('binButton');
    // The open Toy Bin panel shows the first starter item still waiting in the bin, then the next ones.
    const p1 = planGuide(facts({ step: 0, roomTool: 'decorate', modal: 'store', starterBin: ['seed_bowl', 'water_bowl', 'cardboard_cubby'] }));
    expect(p1?.target).toEqual({ kind: 'binPlace', itemId: 'seed_bowl' });
    const p2 = planGuide(facts({ step: 0, roomTool: 'decorate', modal: 'store', starterBin: ['water_bowl', 'cardboard_cubby'] }));
    expect(p2?.target).toEqual({ kind: 'binPlace', itemId: 'water_bowl' });
    // After tapping Place, the bin item is in hand and the coach opens the playfield for a floor tap.
    expect(target(planGuide(facts({ step: 0, roomTool: 'decorate', binItemId: 'seed_bowl' })))).toBe('decorCanvas');
    // A store panel with nothing left to place in step 0 fails open.
    expect(planGuide(facts({ step: 0, roomTool: 'decorate', modal: 'store' }))).toBeNull();
    // The store panel is not a guide target in other steps.
    expect(planGuide(facts({ step: 1, modal: 'store', starterBin: ['seed_bowl'] }))).toBeNull();
  });

  it('step 1 fills the empty Seed Bowl, or leaves Decorate mode first', () => {
    const p = planGuide(facts({ step: 1, seedBowlLabelId: 'bowl_seed_1' }));
    expect(p?.target).toEqual({ kind: 'seedBowlLabel', labelId: 'bowl_seed_1' });
    expect(p?.action).toContain('Seed Bowl');
    expect(target(planGuide(facts({ step: 1, roomTool: 'decorate', seedBowlLabelId: 'bowl_seed_1' })))).toBe('doneButton');
    // No bowl label on screen: fail open.
    expect(planGuide(facts({ step: 1 }))).toBeNull();
  });

  it('step 2 cuts the first window: only wall taps are offered while decorating', () => {
    expect(target(planGuide(facts({ step: 2 })))).toBe('decorateButton');
    expect(target(planGuide(facts({ step: 2, roomTool: 'decorate' })))).toBe('decorCanvas');
    // A bin item in hand is not a window step; stay out of the way.
    expect(planGuide(facts({ step: 2, roomTool: 'decorate', binItemId: 'water_bowl' }))).toBeNull();
  });

  it('step 3 scouts: Done in Decorate mode, else Go Scouting; the scout panel picks the place, the bait, then Visit', () => {
    expect(target(planGuide(facts({ step: 3 })))).toBe('scoutButton');
    expect(target(planGuide(facts({ step: 3, roomTool: 'decorate' })))).toBe('doneButton');
    // Defaults do not count: the player must tap Park Plaza first, even though it is preselected.
    const base = { step: 3, modal: 'scout' as const, scoutHasStart: true, scoutBaitAvailable: true };
    const pickZone = planGuide(facts({ ...base, view: 'city' }));
    expect(pickZone?.target).toEqual({ kind: 'scoutZone', zoneId: 'park_plaza' });
    expect(pickZone?.action).toContain('Park Plaza');
    // After the zone tap the coach moves to the bait card, even when Basic Seed is preselected.
    const pickBait = planGuide(facts({ ...base, scoutZoneChosen: true }));
    expect(pickBait?.target).toEqual({ kind: 'scoutBait', foodId: 'basic_seed' });
    expect(pickBait?.action).toContain('Basic Seed Mix');
    // After both taps the coach moves to Visit Park Plaza.
    const visit = planGuide(facts({ ...base, scoutZoneChosen: true, scoutBaitChosen: true }));
    expect(target(visit)).toBe('scoutVisit');
    // Basic Seed is out of stock: after the zone tap, go straight to Visit.
    const noBait = planGuide(facts({ ...base, scoutZoneChosen: true, scoutBaitAvailable: false, scoutBaitChosen: false }));
    expect(target(noBait)).toBe('scoutVisit');
    // No enabled Start button (empty pantry): fail open rather than point at a dead button.
    expect(planGuide(facts({ step: 3, modal: 'scout', scoutZoneChosen: true, scoutBaitChosen: true }))).toBeNull();
    // The scout panel is not a guide target in other steps.
    expect(planGuide(facts({ step: 2, modal: 'scout', scoutHasStart: true }))).toBeNull();
  });

  it('step 4 rescues the Stringfoot bird in the city, then focuses the capture sheet', () => {
    expect(planGuide(facts({ step: 4 }))).toBeNull();
    expect(planGuide(facts({ step: 4, view: 'city' }))).toBeNull();
    const city = planGuide(facts({ step: 4, view: 'city', cityBird: { birdId: 'b9', labelId: 'first_b9' } }));
    expect(city?.target).toEqual({ kind: 'cityBirdLabel', birdId: 'b9', labelId: 'first_b9' });
    const intro = planGuide(facts({ step: 4, view: 'city', capturePhase: 'intro' }));
    expect(intro?.target).toEqual({ kind: 'captureSheet', phase: 'intro' });
    expect(target(planGuide(facts({ step: 4, view: 'city', capturePhase: 'game' })))).toBe('captureSheet');
    // Result screens close on their own: no blockers while they show.
    expect(planGuide(facts({ step: 4, view: 'city', capturePhase: 'other' }))).toBeNull();
    expect(planGuide(facts({ step: 5, view: 'city', capturePhase: 'intro' }))).toBeNull();
  });

  it('step 5 goes home with the bird, then taps the Care Bench label', () => {
    expect(target(planGuide(facts({ step: 5, view: 'city' })))).toBe('headHomeButton');
    expect(planGuide(facts({ step: 5, view: 'room' }))).toBeNull();
    expect(target(planGuide(facts({ step: 5, benchLabelPresent: true })))).toBe('benchHotspot');
    expect(planGuide(facts({ step: 5, benchLabelPresent: true, inspectOpen: true }))).toBeNull();
    // Bench open on the scale screen: the TARE button itself is the target.
    const tare = planGuide(facts({ step: 5, benchPhase: 'weigh', benchWeighLabel: 'TARE → 0 g' }));
    expect(tare?.target).toEqual({ kind: 'benchWeigh', label: 'TARE → 0 g' });
    expect(tare?.action).toBe('Tap TARE → 0 g.');
  });

  it('step 6 spots the Care Bench treatment card: the Stringfoot diagnosis card, then the green-gap mini-game', () => {
    // The scale settles: keep the sheet open and the card visible, with no dead-button target.
    const settling = planGuide(facts({ step: 6, benchPhase: 'weigh', benchWeighLabel: null }));
    expect(target(settling)).toBe('benchSheet');
    expect(settling?.action).toContain('Weighing');
    // Placing the bird in the bowl is a real button with its own label.
    const place = planGuide(facts({ step: 6, benchPhase: 'weigh', benchWeighLabel: 'Place Crumb in the bowl' }));
    expect(place?.target).toEqual({ kind: 'benchWeigh', label: 'Place Crumb in the bowl' });
    // Tray Magnifier first: open it, then tap the dropping card that matches the tray sample.
    const trayOpen = planGuide(facts({ step: 6, benchPhase: 'inspect', benchTrayOpen: true, benchDiagId: 'stringfoot', benchDiagLabel: '🧵 Stringfoot' }));
    expect(trayOpen?.target).toEqual({ kind: 'benchTrayOpen' });
    expect(trayOpen?.action).toContain('Tray Magnifier');
    const trayPick = planGuide(facts({ step: 6, benchPhase: 'inspect', benchTrayPickId: 'healthy_firm', benchDiagId: 'stringfoot', benchDiagLabel: '🧵 Stringfoot' }));
    expect(trayPick?.target).toEqual({ kind: 'benchTrayPick', dropTypeId: 'healthy_firm' });
    expect(trayPick?.action).toContain('matches the tray sample');
    // Tray guidance belongs to step 6 only: other steps fall through to the diagnosis card or sheet.
    const trayLater = planGuide(facts({ step: 5, benchPhase: 'inspect', benchTrayOpen: true }));
    expect(target(trayLater)).toBe('benchSheet');
    // Matched (or skipped): the matching Stringfoot card is next.
    const diag = planGuide(facts({ step: 6, benchPhase: 'inspect', benchDiagId: 'stringfoot', benchDiagLabel: '🧵 Stringfoot' }));
    expect(diag?.target).toEqual({ kind: 'benchDiag', ailmentId: 'stringfoot', label: '🧵 Stringfoot' });
    expect(diag?.action).toContain('Stringfoot');
    expect(target(planGuide(facts({ step: 6, benchPhase: 'inspect' })))).toBe('benchSheet');
    // Mini-game: focus the toes stage and explain how to solve it (tap the green gaps, not the toes).
    const snip = planGuide(facts({ step: 6, benchPhase: 'treat', benchSnip: true }));
    expect(target(snip)).toBe('benchSnip');
    expect(snip?.action).toContain('green gap');
    expect(snip?.action).toContain('toes');
    expect(target(planGuide(facts({ step: 6, benchPhase: 'treat', benchSnip: false })))).toBe('benchSheet');
    // Placement support: a wild rescue must buy Mite Mist, then tap the bottle to apply it.
    const buy = planGuide(facts({ step: 6, benchPhase: 'support', benchNeedsMite: true, benchMiteBuyLabel: 'Buy · 35 RP', benchMiteCard: false }));
    expect(buy?.target).toEqual({ kind: 'benchMedBuy', medId: 'mite_mist', label: 'Buy · 35 RP' });
    expect(buy?.action).toBe('Tap Buy · 35 RP under Mite Mist to treat feather mites.');
    // Bought (or a free Clinic Sample Dose): the bottle card is now the target.
    const apply = planGuide(facts({ step: 6, benchPhase: 'support', benchNeedsMite: true, benchMiteBuyLabel: null, benchMiteCard: true }));
    expect(apply?.target).toEqual({ kind: 'benchMed', medId: 'mite_mist' });
    expect(apply?.action).toBe('Tap the Mite Mist bottle to apply it.');
    // Mite Mist applied: the whole sheet stays open so the sip, destination and Start work.
    const support = planGuide(facts({ step: 6, benchPhase: 'support', benchMiteCard: true }));
    expect(target(support)).toBe('benchSheet');
    expect(support?.action).toContain('Start recovery');
    // Empty bottle, no enabled Buy button (for example too few RP): fail open to the whole sheet.
    const noBuy = planGuide(facts({ step: 6, benchPhase: 'support', benchNeedsMite: true, benchMiteBuyLabel: null, benchMiteCard: false }));
    expect(target(noBuy)).toBe('benchSheet');
    expect(noBuy?.action).toContain('Start recovery');
    expect(planGuide(facts({ step: 6, benchPhase: 'other' }))?.action).toContain('Start recovery');
    // Mite Mist guidance belongs to step 6 only.
    const later = planGuide(facts({ step: 7, benchPhase: 'support', benchNeedsMite: true, benchMiteBuyLabel: 'Buy · 35 RP' }));
    expect(target(later)).toBe('benchSheet');
    expect(later?.action).toContain('check-up');
  });

  it('steps 7 and 8 keep the Care Bench sheet focused while it is open', () => {
    for (const step of [7, 8]) {
      const p = planGuide(facts({ step, benchPhase: 'checkin' }));
      expect(target(p)).toBe('benchSheet');
      expect(p?.key).toBe(`${step}:benchSheet`);
    }
    expect(planGuide(facts({ step: 7, benchPhase: 'checkin' }))?.action).toContain('check-up');
    expect(planGuide(facts({ step: 8, benchPhase: 'checkin' }))?.action).toContain('Back to the room');
    expect(target(planGuide(facts({ step: 6, benchLabelPresent: true })))).toBe('benchHotspot');
    expect(planGuide(facts({ step: 6 }))).toBeNull();
    // Outside steps 5..8 an open bench is not guided.
    expect(planGuide(facts({ step: 4, view: 'city', benchPhase: 'weigh', benchWeighLabel: 'TARE → 0 g' }))).toBeNull();
    expect(planGuide(facts({ step: 9, benchPhase: 'checkin' }))).toBeNull();
  });

  it('step 7 rests without blocking; a Speed Up ends the wait, else explore until the Check-up label', () => {
    const rest = planGuide(facts({
      step: 7,
      guideBird: { id: 'b1', name: 'Crumb', visible: true },
      recovery: { remainingMs: 30_000, totalMs: 45_000, speedUps: 3 },
    }));
    expect(rest?.target).toEqual({ kind: 'restRecovery', birdId: 'b1', birdName: 'Crumb', remainingMs: 30_000, totalMs: 45_000, speedUps: 3 });
    expect(rest?.action).toBe('Tap ⏩ Speed Up to finish the wait now.');
    // No Speed Ups left: the passive countdown stays and the player explores while the timer runs.
    const noUp = planGuide(facts({
      step: 7,
      guideBird: { id: 'b1', name: 'Crumb', visible: true },
      recovery: { remainingMs: 30_000, totalMs: 45_000, speedUps: 0 },
    }));
    expect(noUp?.target).toMatchObject({ kind: 'restRecovery', birdId: 'b1', speedUps: 0 });
    expect(noUp?.action).toContain('Explore');
    expect(noUp?.action).toContain('Check-up');
    // Timer finished: the Check-up label is the target.
    const check = planGuide(facts({
      step: 7,
      guideBird: { id: 'b1', name: 'Crumb', visible: true },
      recovery: { remainingMs: 0, totalMs: 45_000, speedUps: 3 },
      checkinLabelId: 'check_b1',
    }));
    expect(check?.target).toEqual({ kind: 'checkinLabel', labelId: 'check_b1' });
    // Timer finished but the label is not on screen yet: fail open for a moment.
    expect(planGuide(facts({ step: 7, recovery: { remainingMs: 0, totalMs: 45_000, speedUps: 3 } }))).toBeNull();
  });

  it('step 8 opens the guide bird close-up, its Card, and the two release screens', () => {
    const bird = { id: 'b1', name: 'Crumb', visible: true };
    expect(target(planGuide(facts({ step: 8, guideBird: bird })))).toBe('guideBirdCanvas');
    // The close-up and its inspect bar come first once open.
    expect(target(planGuide(facts({ step: 8, guideBird: bird, inspectOpen: true })))).toBe('inspectCardButton');
    expect(target(planGuide(facts({ step: 8, modal: 'bird', guideBird: bird })))).toBe('birdReleaseButton');
    expect(target(planGuide(facts({ step: 8, modal: 'release', releaseStep: 1, guideBird: bird })))).toBe('releaseContinue');
    expect(target(planGuide(facts({ step: 8, modal: 'release', releaseStep: 2, guideBird: bird })))).toBe('releaseConfirm');
    expect(planGuide(facts({ step: 8, modal: 'release', releaseStep: null, guideBird: bird }))).toBeNull();
    // Bird off screen or missing: fail open (the player can drag the camera or wait for it to walk in).
    expect(planGuide(facts({ step: 8, guideBird: { id: 'b1', name: 'Crumb', visible: false } }))).toBeNull();
    expect(planGuide(facts({ step: 8 }))).toBeNull();
  });

  it('step 8 (v1.48) explains a Health-blocked release and refills a low bowl instead of vanishing', () => {
    const bird = { id: 'b1', name: 'Crumb', visible: true };
    const blocked = { ready: false, healthBlocked: true, healthPct: 96 };
    const lowBowl = { kind: 'water' as const, labelId: 'bowl_w1' };
    // Card open, Release blocked by Health: ring the close button and name the fix.
    const closeCard = planGuide(facts({ step: 8, modal: 'bird', guideBird: bird, guideBirdRelease: blocked, lowBowl }));
    expect(closeCard?.target).toEqual({ kind: 'birdCardClose' });
    expect(closeCard?.action).toContain('96%');
    expect(closeCard?.action).toContain('Water Bowl');
    // Card closed, low bowl on screen: point at the bowl label to refill it.
    const refill = planGuide(facts({ step: 8, guideBird: bird, guideBirdRelease: blocked, lowBowl }));
    expect(refill?.target).toEqual({ kind: 'bowlLabel', labelId: 'bowl_w1', bowl: 'water' });
    expect(refill?.action).toContain('Water Bowl');
    const refillSeed = planGuide(facts({ step: 8, guideBird: bird, guideBirdRelease: blocked, lowBowl: { kind: 'seed', labelId: 'bowl_s1' } }));
    expect(refillSeed?.target).toEqual({ kind: 'bowlLabel', labelId: 'bowl_s1', bowl: 'seed' });
    expect(refillSeed?.action).toContain('Seed Bowl');
    // No bowl label on screen: the card still says what to fix.
    const noBowl = planGuide(facts({ step: 8, modal: 'bird', guideBird: bird, guideBirdRelease: blocked }));
    expect(noBowl?.target).toEqual({ kind: 'birdCardClose' });
    expect(noBowl?.action).toContain('100%');
    expect(planGuide(facts({ step: 8, guideBird: bird, guideBirdRelease: blocked }))).toBeNull();
    // A ready bird ignores a low bowl: the normal release flow stays in charge.
    const ready = { ready: true, healthBlocked: false, healthPct: 100 };
    expect(target(planGuide(facts({ step: 8, guideBird: bird, guideBirdRelease: ready, lowBowl })))).toBe('guideBirdCanvas');
    expect(target(planGuide(facts({ step: 8, modal: 'bird', guideBird: bird, guideBirdRelease: ready, lowBowl })))).toBe('birdReleaseButton');
    expect(target(planGuide(facts({ step: 8, inspectOpen: true, guideBird: bird, guideBirdRelease: ready, lowBowl })))).toBe('inspectCardButton');
    // Some other blocker (for example a bonded mate): the planner still asks for the Release button.
    // Its DOM target is missing, so resolveTutorialFrame returns null and the coach fails open.
    expect(target(planGuide(facts({ step: 8, modal: 'bird', guideBird: bird, guideBirdRelease: { ready: false, healthBlocked: false, healthPct: 100 } })))).toBe('birdReleaseButton');
    // The refill hint belongs to step 8 only.
    expect(planGuide(facts({ step: 7, guideBird: bird, guideBirdRelease: blocked, lowBowl }))).toBeNull();
  });

  it('step 9 focuses the draw action and fails open for anything unexpected', () => {
    expect(target(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true })))).toBe('drawAction');
    expect(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true }))?.action).toBe('Collect your reward draw.');
    expect(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true, drawWheel: true }))?.action).toBe('Spin the wheel for your reward.');
    // v1.49: the wheel and the Collect button have different keys, so the bubble text refreshes after the spin.
    expect(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true, drawWheel: true }))?.key).not.toBe(
      planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true }))?.key,
    );
    expect(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: false }))).toBeNull();
    expect(planGuide(facts({ step: 9 }))).toBeNull();
    expect(planGuide(facts({ step: 9, modal: 'store', starterBin: ['seed_bowl'] }))).toBeNull();
    // Unknown open panel: never block.
    expect(planGuide(facts({ step: 0, modal: 'other' }))).toBeNull();
    // A panel that belongs to a later step never blocks an earlier step.
    expect(planGuide(facts({ step: 0, benchPhase: 'weigh', benchWeighLabel: 'TARE → 0 g' }))).toBeNull();
    expect(planGuide(facts({ step: 8, modal: 'draw', drawHasAction: true }))).toBeNull();
  });

  it('step 8 tap box matches the ring size and stays centered on the bird (v1.49)', () => {
    // Phone portrait (424 px wide): the ring is the 120 px minimum, 134 px tall.
    expect(guideBirdBox(212, 400, 424)).toEqual({ x: 152, y: 333, w: 120, h: 134 });
    // Tablet and desktop: the ring grows to the 170 px cap, 190 px tall.
    expect(guideBirdBox(500, 300, 1024)).toEqual({ x: 415, y: 205, w: 170, h: 190 });
    // The box is centered on the bird, so the middle of the ring is always a valid tap.
    const box = guideBirdBox(212, 400, 424);
    expect(box.x + box.w / 2).toBe(212);
    expect(box.y + box.h / 2).toBe(400);
  });

  it('step 7 rest card follows the recovering bird with the shortest wait (v1.49)', () => {
    const bird = (over: Record<string, unknown>) => ({
      careRewarded: true, ailment: 'stringfoot', treatmentStage: 1, healCompleteAtMs: 1000, ...over,
    });
    // The guided first patient (45 s) wins over an older rescue with a long timer.
    const first = { ...bird({ healCompleteAtMs: 2000 }), id: 'first' };
    const old = { ...bird({ healCompleteAtMs: 900_000 }), id: 'old' };
    expect(pickRecoveringGuideBird([old, first])?.id).toBe('first');
    // Non-rewarded, already-healed and not-yet-recovering birds are ignored.
    expect(pickRecoveringGuideBird([bird({ careRewarded: false }), bird({ ailment: 'none' }), bird({ treatmentStage: 0 })])).toBeNull();
    // A recovering bird without a timer still counts (so the rest card never vanishes on it).
    expect(pickRecoveringGuideBird([{ ...bird({ healCompleteAtMs: null }), id: 'noTimer' }])?.id).toBe('noTimer');
  });

  it('gives a stable key for the same target and a new key when the target changes', () => {
    const a = planGuide(facts({ step: 0 }));
    const b = planGuide(facts({ step: 0, starterBin: ['seed_bowl'] }));
    const c = planGuide(facts({ step: 0, modal: 'store', starterBin: ['seed_bowl'] }));
    const d = planGuide(facts({ step: 0, modal: 'store', starterBin: ['water_bowl'] }));
    expect(a?.key).toBe(b?.key);
    expect(c?.key).not.toBe(b?.key);
    expect(c?.key).not.toBe(d?.key);
    expect(planGuide(facts({ step: 1, seedBowlLabelId: 'bowl_a' }))?.key).not.toBe(
      planGuide(facts({ step: 1, seedBowlLabelId: 'bowl_b' }))?.key,
    );
  });

  it('every planned target carries a short action line', () => {
    const plans = [
      planGuide(facts({ step: 0 })),
      planGuide(facts({ step: 3, modal: 'scout', scoutHasStart: true, scoutBaitAvailable: true })),
      planGuide(facts({ step: 3, modal: 'scout', scoutHasStart: true, scoutBaitAvailable: true, scoutZoneChosen: true })),
      planGuide(facts({ step: 3, modal: 'scout', scoutHasStart: true, scoutZoneChosen: true, scoutBaitChosen: true })),
      planGuide(facts({ step: 5, benchPhase: 'weigh', benchWeighLabel: 'TARE → 0 g' })),
      planGuide(facts({ step: 6, benchPhase: 'inspect', benchTrayOpen: true })),
      planGuide(facts({ step: 6, benchPhase: 'inspect', benchTrayPickId: 'healthy_firm' })),
      planGuide(facts({ step: 6, benchPhase: 'inspect', benchDiagId: 'stringfoot', benchDiagLabel: '🧵 Stringfoot' })),
      planGuide(facts({ step: 6, benchPhase: 'treat', benchSnip: true })),
      planGuide(facts({ step: 6, benchPhase: 'support', benchNeedsMite: true, benchMiteBuyLabel: 'Buy · 35 RP' })),
      planGuide(facts({ step: 6, benchPhase: 'support', benchNeedsMite: true, benchMiteCard: true })),
      planGuide(facts({ step: 6, benchPhase: 'support' })),
      planGuide(facts({ step: 7, recovery: { remainingMs: 5000, totalMs: 45000, speedUps: 3 }, guideBird: { id: 'b1', name: 'Crumb', visible: true } })),
      planGuide(facts({ step: 7, recovery: { remainingMs: 5000, totalMs: 45000, speedUps: 0 }, guideBird: { id: 'b1', name: 'Crumb', visible: true } })),
      planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true })),
    ];
    for (const p of plans) {
      expect(p).not.toBeNull();
      expect((p as GuidePlan).action.length).toBeGreaterThan(8);
      expect((p as GuidePlan).action.length).toBeLessThan(80);
    }
  });
});
