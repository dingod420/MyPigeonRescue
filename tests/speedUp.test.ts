import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { normalizeState } from '../src/state/save';
import { makeStore, emptySave } from './helpers';

const T = 1_700_000_000_000;

describe('v1.43 Speed Ups: end one timed wait at once', () => {
  it('new keepers start with free Speed Ups and older saves get the same gift', () => {
    expect(emptySave(T).speedUps).toBe(BALANCE.SPEED_UP.starter);
    expect(BALANCE.SPEED_UP.starter).toBeGreaterThan(0);
    expect(BALANCE.SPEED_UP.price).toBeGreaterThan(0);
    const raw: any = JSON.parse(JSON.stringify(emptySave(T)));
    delete raw.speedUps;
    expect(normalizeState(raw, T).speedUps).toBe(BALANCE.SPEED_UP.starter);
    raw.speedUps = -5;
    expect(normalizeState(raw, T).speedUps).toBe(0);
    raw.speedUps = 7.9;
    expect(normalizeState(raw, T).speedUps).toBe(7);
  });

  it('buys a Speed Up for RP and refuses when RP is short', () => {
    const { store } = makeStore(3, T);
    const start = store.state.speedUps;
    const rp = store.state.rescuePoints;
    expect(store.buySpeedUp().ok).toBe(true);
    expect(store.state.speedUps).toBe(start + 1);
    expect(store.state.rescuePoints).toBe(rp - BALANCE.SPEED_UP.price);
    store.state.rescuePoints = BALANCE.SPEED_UP.price - 1;
    const short = store.buySpeedUp();
    expect(short.ok).toBe(false);
    expect(short.error).toMatch(/Not enough RP/);
    expect(store.state.speedUps).toBe(start + 1);
    expect(store.state.rescuePoints).toBe(BALANCE.SPEED_UP.price - 1);
  });

  it('ends a bird recovery timer at once for one Speed Up, so the check-up opens now', () => {
    const { store } = makeStore(3, T);
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Crumb', roomId: 'room_1' });
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(bird.healCompleteAtMs).toBeGreaterThan(T);
    const before = store.state.speedUps;
    const res = store.useSpeedUp({ kind: 'birdRecovery', birdId: bird.id });
    expect(res.ok).toBe(true);
    expect(res.message).toContain('check-up');
    expect(store.state.speedUps).toBe(before - 1);
    expect(bird.healCompleteAtMs).toBe(T);
    expect(bird.treatmentStage).toBe(1);
    // The wait is over: the final check-in works at once, and no second Speed Up is spent on it.
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(true);
    const again = store.useSpeedUp({ kind: 'birdRecovery', birdId: bird.id });
    expect(again.ok).toBe(false);
    expect(store.state.speedUps).toBe(before - 1);
  });

  it('ends a treated-water dose timer and unwrap day at once', () => {
    const { store } = makeStore(3, T);
    const wing = store.qaAddBird({ ailment: 'wing_injury', name: 'Flap', roomId: 'room_1' });
    expect(store.startRecoveryAfterBench(wing.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    expect(wing.wrapStyleId).toBeTruthy();
    const wingRes = store.useSpeedUp({ kind: 'birdRecovery', birdId: wing.id });
    expect(wingRes.ok).toBe(true);
    expect(wingRes.message).toContain('unwrap day');
    expect(wing.readyToUnwrap).toBe(true);
    expect(wing.healCompleteAtMs).toBe(T);

    const canker = store.qaAddBird({ ailment: 'canker', name: 'Bandit', roomId: 'room_1' });
    store.state.medCharges.anti_canker_drops = 1;
    expect(store.pickMedForBird(canker.id, 'anti_canker_drops').ok).toBe(true);
    expect(store.startRecoveryAfterBench(canker.id, { quarantine: true, sipShave: false, medId: 'anti_canker_drops' }).ok).toBe(true);
    const cankerRes = store.useSpeedUp({ kind: 'birdRecovery', birdId: canker.id });
    expect(cankerRes.ok).toBe(true);
    expect(cankerRes.message).toContain('treated-water');
    expect(canker.healCompleteAtMs).toBe(T);
  });

  it('finishes a running DNA test at once for one Speed Up', () => {
    const { store } = makeStore(3, T);
    store.state.rescuePoints = 100;
    const bird = store.qaAddBird({ ailment: 'none', name: 'Quiz', roomId: 'room_1' });
    bird.sexKnown = false;
    bird.sex = undefined;
    expect(store.dnaTestBird(bird.id).ok).toBe(true);
    expect(bird.dnaTestAtMs).toBe(T + BALANCE.SEX.dnaWaitSec * 1000);
    const before = store.state.speedUps;
    const res = store.useSpeedUp({ kind: 'birdDna', birdId: bird.id });
    expect(res.ok).toBe(true);
    expect(store.state.speedUps).toBe(before - 1);
    expect(bird.sexKnown).toBe(true);
    expect(['male', 'female']).toContain(bird.sex);
    expect(bird.dnaTestAtMs).toBeNull();
    // Nothing left to speed up on this bird.
    expect(store.useSpeedUp({ kind: 'birdDna', birdId: bird.id }).ok).toBe(false);
    expect(store.state.speedUps).toBe(before - 1);
  });

  it('spends nothing when no Speed Ups are left or no wait is running', () => {
    const { store } = makeStore(3, T);
    const bird = store.qaAddBird({ ailment: 'stringfoot', name: 'Idle', roomId: 'room_1' });
    // No recovery started yet: nothing to speed up, and the Speed Up count is untouched.
    const idle = store.useSpeedUp({ kind: 'birdRecovery', birdId: bird.id });
    expect(idle.ok).toBe(false);
    expect(store.state.speedUps).toBe(BALANCE.SPEED_UP.starter);
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: false, sipShave: false }).ok).toBe(true);
    store.state.speedUps = 0;
    const none = store.useSpeedUp({ kind: 'birdRecovery', birdId: bird.id });
    expect(none.ok).toBe(false);
    expect(none.error).toMatch(/No Speed Ups/);
    expect(bird.healCompleteAtMs).toBeGreaterThan(T);
    expect(store.useSpeedUp({ kind: 'birdRecovery', birdId: 'missing' }).ok).toBe(false);
  });

  it('god mode adds a stack of Speed Ups', () => {
    const { store } = makeStore(3, T);
    store.setSettings({ godMode: true });
    expect(store.state.speedUps).toBeGreaterThanOrEqual(BALANCE.GOD_MODE.speedUps);
  });
});
