import { describe, expect, it } from 'vitest';
import { STARTER_KIT_ORDER, planGuide, type GuideFacts, type GuidePlan } from '../src/systems/guidePlanner';

function facts(over: Partial<GuideFacts> = {}): GuideFacts {
  return {
    step: 0,
    view: 'room',
    roomTool: 'play',
    binItemId: null,
    modal: 'none',
    starterBin: [],
    scoutHasStart: false,
    scoutBasicSeedSelected: false,
    scoutBasicSeedAvailable: false,
    releaseStep: null,
    drawHasAction: false,
    drawWheel: false,
    benchOpen: false,
    capturePhase: null,
    inspectOpen: false,
    releaseAnimating: false,
    cityBird: null,
    seedBowlLabelId: null,
    benchLabelPresent: false,
    checkinLabelId: null,
    guideBird: null,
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

  it('step 3 scouts: Done in Decorate mode, else Go Scouting; the scout panel picks Basic Seed then Visit', () => {
    expect(target(planGuide(facts({ step: 3 })))).toBe('scoutButton');
    expect(target(planGuide(facts({ step: 3, roomTool: 'decorate' })))).toBe('doneButton');
    const pickBait = planGuide(facts({ step: 3, view: 'city', modal: 'scout', scoutHasStart: true, scoutBasicSeedAvailable: true }));
    expect(pickBait?.target).toEqual({ kind: 'scoutBait', foodId: 'basic_seed' });
    const pickBait2 = planGuide(facts({ step: 3, modal: 'scout', scoutHasStart: true, scoutBasicSeedAvailable: true }));
    expect(pickBait2?.target).toEqual({ kind: 'scoutBait', foodId: 'basic_seed' });
    const visit = planGuide(facts({ step: 3, modal: 'scout', scoutHasStart: true, scoutBasicSeedAvailable: true, scoutBasicSeedSelected: true }));
    expect(target(visit)).toBe('scoutVisit');
    // Selected bait but no seed left to travel: fail open rather than point at a dead button.
    expect(planGuide(facts({ step: 3, modal: 'scout', scoutBasicSeedSelected: true }))).toBeNull();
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
    expect(target(planGuide(facts({ step: 5, benchOpen: true })))).toBe('benchSheet');
  });

  it('steps 6 to 8 keep the Care Bench sheet focused while it is open', () => {
    for (const step of [5, 6, 7, 8]) {
      const p = planGuide(facts({ step, benchOpen: true, benchLabelPresent: true }));
      expect(target(p)).toBe('benchSheet');
      expect(p?.key).toBe(`${step}:benchSheet`);
    }
    expect(target(planGuide(facts({ step: 6, benchLabelPresent: true })))).toBe('benchHotspot');
    expect(planGuide(facts({ step: 6 }))).toBeNull();
    // Outside steps 5..8 an open bench is not guided.
    expect(planGuide(facts({ step: 4, view: 'city', benchOpen: true }))).toBeNull();
    expect(planGuide(facts({ step: 9, benchOpen: true }))).toBeNull();
  });

  it('step 7 waits out the short recovery timer with a countdown, then points at the Check-up label', () => {
    const wait = planGuide(facts({
      step: 7,
      guideBird: { id: 'b1', name: 'Crumb', visible: true },
      recovery: { remainingMs: 30_000, totalMs: 45_000 },
    }));
    expect(wait?.target).toEqual({ kind: 'waitRecovery', birdName: 'Crumb', remainingMs: 30_000, totalMs: 45_000 });
    expect(wait?.action).toContain('Resting');
    // Timer finished: the Check-up label is the target.
    const check = planGuide(facts({
      step: 7,
      guideBird: { id: 'b1', name: 'Crumb', visible: true },
      recovery: { remainingMs: 0, totalMs: 45_000 },
      checkinLabelId: 'check_b1',
    }));
    expect(check?.target).toEqual({ kind: 'checkinLabel', labelId: 'check_b1' });
    // Timer finished but the label is not on screen yet: fail open for a moment.
    expect(planGuide(facts({ step: 7, recovery: { remainingMs: 0, totalMs: 45_000 } }))).toBeNull();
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

  it('step 9 focuses the draw action and fails open for anything unexpected', () => {
    expect(target(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true })))).toBe('drawAction');
    expect(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true }))?.action).toBe('Collect your reward draw.');
    expect(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true, drawWheel: true }))?.action).toBe('Spin the wheel for your reward.');
    expect(planGuide(facts({ step: 9, modal: 'draw', drawHasAction: false }))).toBeNull();
    expect(planGuide(facts({ step: 9 }))).toBeNull();
    expect(planGuide(facts({ step: 9, modal: 'store', starterBin: ['seed_bowl'] }))).toBeNull();
    // Unknown open panel: never block.
    expect(planGuide(facts({ step: 0, modal: 'other' }))).toBeNull();
    // A panel that belongs to a later step never blocks an earlier step.
    expect(planGuide(facts({ step: 0, benchOpen: true }))).toBeNull();
    expect(planGuide(facts({ step: 8, modal: 'draw', drawHasAction: true }))).toBeNull();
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
      planGuide(facts({ step: 3, modal: 'scout', scoutBasicSeedAvailable: true })),
      planGuide(facts({ step: 7, recovery: { remainingMs: 5000, totalMs: 45000 }, guideBird: { id: 'b1', name: 'Crumb', visible: true } })),
      planGuide(facts({ step: 9, modal: 'draw', drawHasAction: true })),
    ];
    for (const p of plans) {
      expect(p).not.toBeNull();
      expect((p as GuidePlan).action.length).toBeGreaterThan(8);
      expect((p as GuidePlan).action.length).toBeLessThan(80);
    }
  });
});
