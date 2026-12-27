import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { dayKey } from '../src/state/clock';
import { applyTug, previewTug, tugTimesInWindow } from '../src/systems/interactions';
import type { Pigeon } from '../src/state/types';
import { makeStore } from './helpers';

const I = BALANCE.INTERACTION;

function spawn(store: ReturnType<typeof makeStore>['store'], over: Partial<Pigeon> = {}): Pigeon {
  return store.qaAddBird({ ailment: 'none', name: 'Mochi', roomId: 'room_1', attitude: 'chill', trust: 50, happiness: 50, lifeStage: 'adult', pendingTriage: false, ...over } as any);
}

describe('v1.58 Play: tug-of-war mini-game rewards', () => {
  it('gives the daily bonus on the first game, a small top-up on repeats, and allows 3 games per rolling 24 hours', () => {
    const { store, clock } = makeStore();
    const bird = spawn(store);
    const today = dayKey(clock.nowMs);

    const pv = previewTug(bird, clock.nowMs, today);
    expect(pv).toMatchObject({ canPlay: true, firstToday: true, happinessGain: 4, trustGain: 2, playsUsed: 0, playsLeft: 3, limitReached: false });

    const g1 = applyTug(bird, clock.nowMs, today);
    expect(g1).toMatchObject({ ok: true, firstToday: true, happinessGain: 4, trustGain: 2 });
    expect(bird.happiness).toBe(54);
    expect(bird.trust).toBe(52);
    expect(bird.tugTimesMs).toHaveLength(1);
    expect(bird.lastTugDay).toBe(today);

    clock.advance(60_000);
    const g2 = applyTug(bird, clock.nowMs, today);
    expect(g2).toMatchObject({ ok: true, firstToday: false, happinessGain: 1, trustGain: 0 });
    expect(bird.happiness).toBe(55);
    expect(bird.trust).toBe(52);

    clock.advance(60_000);
    const g3 = applyTug(bird, clock.nowMs, today);
    expect(g3).toMatchObject({ ok: true, happinessGain: 1, trustGain: 0 });
    expect(bird.happiness).toBe(56);
    expect(bird.tugTimesMs).toHaveLength(3);

    // 4th game inside 24 hours: refused, no stats, no new timestamp.
    const pv4 = previewTug(bird, clock.nowMs, today);
    expect(pv4).toMatchObject({ canPlay: false, limitReached: true, playsUsed: 3, playsLeft: 0 });
    expect(pv4.error).toContain('3 tug-of-war games in 24 hours');
    expect(pv4.error).toMatch(/Try again in/);
    clock.advance(60_000);
    const refused = applyTug(bird, clock.nowMs, today);
    expect(refused.ok).toBe(false);
    expect(refused.error).toContain('3 tug-of-war games in 24 hours');
    expect(bird.happiness).toBe(56);
    expect(bird.trust).toBe(52);
    expect(bird.tugTimesMs).toHaveLength(3);

    // Each bird has its own limit.
    const other = spawn(store, { name: 'Biscuit' });
    expect(previewTug(other, clock.nowMs, today).canPlay).toBe(true);

    // 2 s before the first game leaves the window: still refused. After it: one more game, with the daily bonus... if a new day started.
    clock.advance(24 * 60 * 60 * 1000 - 180_000 - 2000); // now = first game + 24 h - 2 s
    expect(previewTug(bird, clock.nowMs, today).canPlay).toBe(false);
    clock.advance(3000);
    const nextDay = dayKey(clock.nowMs);
    expect(nextDay).not.toBe(today);
    // The oldest game left the window: 2 games still count, so 1 game is left and the daily bonus is back.
    expect(tugTimesInWindow(bird, clock.nowMs)).toHaveLength(2);
    expect(previewTug(bird, clock.nowMs, nextDay)).toMatchObject({ canPlay: true, firstToday: true, playsUsed: 2, playsLeft: 1 });
    const g4 = applyTug(bird, clock.nowMs, nextDay);
    expect(g4).toMatchObject({ ok: true, firstToday: true, happinessGain: 4, trustGain: 2 });
    expect(bird.tugTimesMs).toHaveLength(3);
    expect(previewTug(bird, clock.nowMs, nextDay).playsLeft).toBe(0);
  });

  it('keeps the rolling window at exactly 3: a 4th game works once the oldest one is 24 h old', () => {
    const { clock } = makeStore();
    const bird = spawn(makeStore().store);
    const t0 = clock.nowMs;
    bird.tugTimesMs = [t0 - 23 * 60 * 60 * 1000, t0 - 1000, t0 - 500];
    const today = dayKey(t0);
    expect(tugTimesInWindow(bird, t0)).toHaveLength(3);
    expect(previewTug(bird, t0, today).canPlay).toBe(false);
    clock.advance(60 * 60 * 1000); // oldest is now 24 h old
    expect(tugTimesInWindow(bird, clock.nowMs)).toHaveLength(2);
    expect(previewTug(bird, clock.nowMs, today).canPlay).toBe(true);
  });

  it('blocks tug-of-war in the city, while waiting for Care Bench intake, and for eggs', () => {
    const { store, clock } = makeStore();
    const today = dayKey(clock.nowMs);
    const city = spawn(store, { name: 'City', roomId: 'city' });
    const triage = spawn(store, { name: 'Triage', pendingTriage: true });
    const egg = spawn(store, { name: 'Egg', lifeStage: 'egg' });
    expect(previewTug(city, clock.nowMs, today)).toMatchObject({ canPlay: false, error: 'Tug-of-war happens in the Rescue Room.' });
    expect(previewTug(triage, clock.nowMs, today)).toMatchObject({ canPlay: false, error: 'Finish Care Bench intake first.' });
    expect(previewTug(egg, clock.nowMs, today)).toMatchObject({ canPlay: false, error: 'Wait until the egg hatches.' });
    expect(applyTug(city, clock.nowMs, today).ok).toBe(false);
    expect(city.tugTimesMs ?? []).toHaveLength(0);
    // Squabs and fledglings can play: active play is how they grow up.
    const squab = spawn(store, { name: 'Squab', lifeStage: 'squab' });
    expect(previewTug(squab, clock.nowMs, today).canPlay).toBe(true);
  });

  it('scales the gains with attitude and reports only the real, clamped gains', () => {
    const { store, clock } = makeStore();
    const today = dayKey(clock.nowMs);
    const goofy = spawn(store, { name: 'Goofy', attitude: 'goofy', happiness: 50, trust: 50 });
    expect(previewTug(goofy, clock.nowMs, today)).toMatchObject({ happinessGain: 5, trustGain: 2 }); // 4 x 1.25
    const shy = spawn(store, { name: 'Shy', attitude: 'shy', happiness: 50, trust: 50 });
    expect(previewTug(shy, clock.nowMs, today)).toMatchObject({ happinessGain: 4, trustGain: 3 }); // 2 x 1.5
    const full = spawn(store, { name: 'Full', happiness: 100, trust: 99 });
    const g = applyTug(full, clock.nowMs, today);
    expect(g).toMatchObject({ ok: true, happinessGain: 0, trustGain: 1 });
    expect(full.happiness).toBe(100);
    expect(full.trust).toBe(100);
  });

  it('tugBird pays XP and RP, raises stats, and refuses a 4th game with no reward', () => {
    const { store, clock } = makeStore();
    store.ensureCooOfDay(clock.nowMs);
    const bird = spawn(store);
    const xp0 = store.state.xp;
    const rp0 = store.state.rescuePoints;
    const happy0 = bird.happiness;
    const trust0 = bird.trust;

    const r1 = store.tugBird(bird.id);
    expect(r1.ok).toBe(true);
    expect(r1.happinessGain).toBe(4);
    expect(r1.trustGain).toBe(2);
    expect(r1.xpGained).toBe(BALANCE.XP.tug);
    expect(r1.rpGained).toBe(BALANCE.RP.tug);
    expect(bird.happiness).toBe(happy0 + 4);
    expect(bird.trust).toBe(trust0 + 2);
    expect(store.state.xp).toBe(xp0 + BALANCE.XP.tug);
    expect(store.state.rescuePoints).toBe(rp0 + BALANCE.RP.tug);
    expect(bird.tugTimesMs).toHaveLength(1);

    clock.advance(1000);
    const r2 = store.tugBird(bird.id);
    expect(r2.ok).toBe(true);
    expect(r2.happinessGain).toBe(1);
    expect(r2.trustGain).toBe(0);
    clock.advance(1000);
    expect(store.tugBird(bird.id).ok).toBe(true);

    // 4th game: refused, no XP, no RP, no stat change.
    clock.advance(1000);
    const xp3 = store.state.xp;
    const rp3 = store.state.rescuePoints;
    const h3 = bird.happiness;
    const r4 = store.tugBird(bird.id);
    expect(r4.ok).toBe(false);
    expect(r4.error).toContain('3 tug-of-war games in 24 hours');
    expect(store.state.xp).toBe(xp3);
    expect(store.state.rescuePoints).toBe(rp3);
    expect(bird.happiness).toBe(h3);
    expect(bird.tugTimesMs).toHaveLength(3);

    // Unknown bird is refused cleanly.
    expect(store.tugBird('nope').ok).toBe(false);
  });
});
