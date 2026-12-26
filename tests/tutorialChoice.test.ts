import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { FIRST_PLAY_GUIDE_DONE } from '../src/data/firstPlayGuide';
import { createInitialState } from '../src/state/factories';
import { exportSaveCode, importSaveCode, loadSave, normalizeState } from '../src/state/save';
import { Store } from '../src/state/store';
import { MemoryStorage, freshSave, seededRng } from './helpers';

const T = 1_700_000_000_000;
const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

describe('v1.46 tutorial choice on first launch, and save data that survives a reload', () => {
  it('a brand-new save waits for the tutorial choice; older saves default to play with no prompt', () => {
    expect(createInitialState(T).tutorialChoice).toBe('unset');
    const old: any = JSON.parse(JSON.stringify(createInitialState(T)));
    delete old.tutorialChoice;
    expect(normalizeState(old, T).tutorialChoice).toBe('play');
    expect(normalizeState({ ...old, tutorialChoice: 'skip' }, T).tutorialChoice).toBe('skip');
    expect(normalizeState({ ...old, tutorialChoice: 'unset' }, T).tutorialChoice).toBe('unset');
    expect(normalizeState({ ...old, tutorialChoice: 'bogus' }, T).tutorialChoice).toBe('play');
    // A save from before this version loads as 'play' with all of its progress intact.
    const storage = new MemoryStorage();
    const legacy: any = JSON.parse(JSON.stringify(freshSave(T)));
    legacy.rescuePoints = 555;
    legacy.speedUps = 4;
    delete legacy.tutorialChoice;
    storage.setItem(BALANCE.SAVE_KEY, JSON.stringify(legacy));
    const loaded = loadSave(T, storage);
    expect(loaded.fresh).toBe(false);
    expect(loaded.state.tutorialChoice).toBe('play');
    expect(loaded.state.onboardingStep).toBe(10);
    expect(loaded.state.rescuePoints).toBe(555);
    expect(loaded.state.speedUps).toBe(4);
    expect(loaded.state.birds[0]?.name).toBe('Pebble');
  });

  it('Play the tutorial saves the choice at once: a reload keeps the guide step and progress, with no prompt', () => {
    const storage = new MemoryStorage();
    const clock = { nowMs: T };
    const store = new Store({ storage, rng: seededRng(7), now: () => clock.nowMs });
    expect(store.state.tutorialChoice).toBe('unset');
    expect(store.state.onboardingStep).toBe(0);
    let saved = 0;
    store.onSaved(() => { saved += 1; });
    clock.nowMs += 1000;
    const res = store.chooseTutorialPlay();
    expect(res.ok).toBe(true);
    expect(store.state.tutorialChoice).toBe('play');
    expect(store.state.onboardingStep).toBe(0);
    expect(saved).toBe(1);
    const disk = JSON.parse(storage.getItem(BALANCE.SAVE_KEY)!) as { tutorialChoice: string; onboardingStep: number; savedAtMs: number };
    expect(disk.tutorialChoice).toBe('play');
    expect(disk.onboardingStep).toBe(0);
    expect(disk.savedAtMs).toBe(T + 1000);

    // Reload on the same device: the choice is kept and the guide stays at step 0 (not a fresh save).
    clock.nowMs += 5000;
    const reloaded = new Store({ storage, rng: seededRng(7), now: () => clock.nowMs });
    expect(reloaded.state.tutorialChoice).toBe('play');
    expect(reloaded.state.onboardingStep).toBe(0);
    expect(reloaded.state.savedAtMs).toBe(T + 1000);

    // Guide play continues and saves: place the first Starter Kit item, change currency, then reload again.
    expect(reloaded.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    reloaded.state.rescuePoints = 77;
    reloaded.state.speedUps = 2;
    expect(reloaded.saveNow()).toBe(true);
    clock.nowMs += 4000;
    const again = new Store({ storage, rng: seededRng(7), now: () => clock.nowMs });
    expect(again.state.tutorialChoice).toBe('play');
    expect(again.state.onboardingStep).toBe(0);
    expect(again.state.rooms.room_1.bowls.some((b) => b.kind === 'seed')).toBe(true);
    expect(again.state.toyBin.find((t) => t.itemId === 'seed_bowl')?.qty ?? 0).toBe(0);
    expect(again.state.rescuePoints).toBe(77);
    expect(again.state.speedUps).toBe(2);
  });

  it('Skip the tutorial marks the guide done and saves at once; progress after skipping survives a reload', () => {
    const storage = new MemoryStorage();
    const clock = { nowMs: T };
    const store = new Store({ storage, rng: seededRng(9), now: () => clock.nowMs });
    const rpBefore = store.state.rescuePoints;
    let saved = 0;
    store.onSaved(() => { saved += 1; });
    clock.nowMs += 1000;
    const res = store.skipFirstPlayGuide();
    expect(res.ok).toBe(true);
    expect(res.message).toMatch(/skipped/i);
    expect(store.state.tutorialChoice).toBe('skip');
    expect(store.state.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);
    expect(store.state.tutorialStep).toBeGreaterThanOrEqual(FIRST_PLAY_GUIDE_DONE);
    // Nothing is taken away by skipping: RP, Speed Ups and the free Starter Kit stay.
    expect(store.state.rescuePoints).toBe(rpBefore);
    expect(store.state.speedUps).toBe(BALANCE.SPEED_UP.starter);
    expect(store.state.toyBin.some((t) => t.itemId === 'seed_bowl' && t.qty > 0)).toBe(true);
    expect(saved).toBe(1);
    const disk = JSON.parse(storage.getItem(BALANCE.SAVE_KEY)!) as { tutorialChoice: string; onboardingStep: number };
    expect(disk.tutorialChoice).toBe('skip');
    expect(disk.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);

    // Reload: the skip is kept, so the welcome card does not ask again.
    clock.nowMs += 3000;
    const reloaded = new Store({ storage, rng: seededRng(9), now: () => clock.nowMs });
    expect(reloaded.state.tutorialChoice).toBe('skip');
    expect(reloaded.state.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);

    // Free play after skipping saves and restores: place a starter item, catch a bird, change currency.
    expect(reloaded.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    const bird = reloaded.qaAddBird({ ailment: 'stringfoot', name: 'Tester', roomId: 'room_1' });
    expect(bird.name).toBe('Tester');
    reloaded.state.rescuePoints = 77;
    reloaded.state.speedUps = 2;
    expect(reloaded.saveNow()).toBe(true);
    clock.nowMs += 4000;
    const again = new Store({ storage, rng: seededRng(9), now: () => clock.nowMs });
    expect(again.state.tutorialChoice).toBe('skip');
    expect(again.state.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);
    expect(again.state.rooms.room_1.bowls.some((b) => b.kind === 'seed')).toBe(true);
    expect(again.state.toyBin.find((t) => t.itemId === 'seed_bowl')?.qty ?? 0).toBe(0);
    expect(again.state.birds.map((b) => b.name)).toContain('Tester');
    expect(again.state.rescuePoints).toBe(77);
    expect(again.state.speedUps).toBe(2);
  });

  it('save codes keep the choice, so importing a skipped save does not ask again', () => {
    const state = createInitialState(T);
    state.tutorialChoice = 'skip';
    state.onboardingStep = FIRST_PLAY_GUIDE_DONE;
    const imported = importSaveCode(exportSaveCode(state), T + 100);
    expect(imported.ok).toBe(true);
    expect(imported.state!.tutorialChoice).toBe('skip');
    expect(imported.state!.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);
    // An old code without the field imports as 'play'.
    const old: any = JSON.parse(JSON.stringify(state));
    delete old.tutorialChoice;
    const oldImported = importSaveCode(exportSaveCode(old), T + 100);
    expect(oldImported.ok).toBe(true);
    expect(oldImported.state!.tutorialChoice).toBe('play');
  });
});

describe('v1.50 guided entry point wiring', () => {
  it('the First Play Guide page has a guided start button wired to the store', async () => {
    const fs = await nodeImport('node:fs');
    const path = await nodeImport('node:path');
    const modals: string = fs.readFileSync(path.join(nodeProc.cwd(), 'src', 'ui', 'modals.ts'), 'utf8');
    expect(modals).toContain('data-first-guide-start');
    expect(modals).toContain('this.store.startFirstPlayGuide()');
    expect(modals).toContain('this.store.firstPlayGuideEntryStep()');
    expect(modals).toContain('Start the guided tutorial');
    expect(modals).toContain('Continue the guided tutorial');
    expect(modals).toContain('data-open-first-guide');
  });
});

describe('v1.47 mid-guide skip: the player can stop the First Play Guide at any step', () => {
  it('skipping at step 6 of 10 ends the guide at once, saves, and keeps progress', () => {
    const state = freshSave(T);
    state.tutorialChoice = 'play';
    state.onboardingStep = 5;
    state.tutorialStep = 5;
    state.rescuePoints = 240;
    const storage = new MemoryStorage();
    const clock = { nowMs: T };
    const store = new Store({ state, storage, rng: seededRng(11), now: () => clock.nowMs });
    expect(store.state.tutorialChoice).toBe('play');
    expect(store.state.onboardingStep).toBe(5);
    const birdsBefore = store.state.birds.length;
    let saved = 0;
    store.onSaved(() => { saved += 1; });
    clock.nowMs += 1000;
    const res = store.skipFirstPlayGuide();
    expect(res.ok).toBe(true);
    expect(res.message).toMatch(/skipped/i);
    expect(store.state.tutorialChoice).toBe('skip');
    expect(store.state.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);
    expect(store.state.tutorialStep).toBeGreaterThanOrEqual(FIRST_PLAY_GUIDE_DONE);
    expect(saved).toBe(1);
    // Nothing is taken away by a mid-guide skip.
    expect(store.state.rescuePoints).toBe(240);
    expect(store.state.speedUps).toBe(BALANCE.SPEED_UP.starter);
    expect(store.state.birds.length).toBe(birdsBefore);
    const disk = JSON.parse(storage.getItem(BALANCE.SAVE_KEY)!) as { tutorialChoice: string; onboardingStep: number; savedAtMs: number };
    expect(disk.tutorialChoice).toBe('skip');
    expect(disk.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);
    expect(disk.savedAtMs).toBe(T + 1000);

    // Reload: the skip is kept, so the welcome card does not ask again, and progress stays.
    clock.nowMs += 3000;
    const reloaded = new Store({ storage, rng: seededRng(11), now: () => clock.nowMs });
    expect(reloaded.state.tutorialChoice).toBe('skip');
    expect(reloaded.state.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);
    expect(reloaded.state.rescuePoints).toBe(240);
    expect(reloaded.state.birds[0]?.name).toBe('Pebble');
    // The guide never moves back after the skip: a later guided-loop action leaves step 10.
    expect(reloaded.placeFurnitureFromBin('seed_bowl', 2, 2, 0).ok).toBe(true);
    expect(reloaded.state.onboardingStep).toBe(FIRST_PLAY_GUIDE_DONE);
    expect(reloaded.state.tutorialChoice).toBe('skip');
  });

  it('the step card has the two-tap Skip tutorial control, wired to the skip action in main', async () => {
    const fs = await nodeImport('node:fs');
    const path = await nodeImport('node:path');
    const coach: string = fs.readFileSync(path.join(nodeProc.cwd(), 'src', 'ui', 'tutorialCoach.ts'), 'utf8');
    const main: string = fs.readFileSync(path.join(nodeProc.cwd(), 'src', 'main.ts'), 'utf8');
    for (const hook of ['data-tut-skip', 'data-tut-skip-confirm', 'data-tut-skip-no', 'data-tut-skip-yes']) {
      expect(coach).toContain(hook);
    }
    expect(coach).toContain('Skip tutorial');
    expect(coach).toContain('Skip the rest of the tutorial?');
    expect(coach).toContain('Keep going');
    expect(coach).toContain('Yes, skip');
    // The card's own controls stay keyboard usable while the coach blocks the rest of the screen.
    expect(coach).toContain('this.bubble.contains(el)');
    expect(main).toMatch(/new TutorialCoach\(appEl, resolveTutorialFrame,[\s\S]{0,700}?store\.skipFirstPlayGuide\(\)/);
  });
});
