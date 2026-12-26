import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { dayKey } from '../src/state/clock';
import { classifySnipTap } from '../src/minigames/aimAndSnip';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

describe('v1.53 playtest fixes', () => {
  it('daily goals gift pays its full XP even when the routine-task XP cap is used up', () => {
    const { store } = makeStore(5, T);
    // Pet 3 birds.
    store.qaAddBird({ roomId: 'room_1' });
    store.qaAddBird({ roomId: 'room_1' });
    for (const b of store.state.birds.slice(0, 3)) expect(store.petBird(b.id).ok).toBe(true);
    // Clean 2 messes.
    for (let i = 0; i < BALANCE.DAILY_GOALS.clean; i++) {
      const m = { id: `goal_mess_${i}`, kind: 'pellet' as const, x: 2 + i, y: 3, contaminated: false, createdAtSec: Math.floor(T / 1000) };
      store.state.rooms.room_1.messes.push(m);
      expect(store.cleanMess(m.id).ok).toBe(true);
    }
    // Scout once.
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    expect(store.getDailyGoals().allDone).toBe(true);
    // Use up today's routine task XP cap first, and reset XP progress so the gift cannot level up.
    store.state.taskRewardDay = dayKey(T);
    store.state.taskXpToday = BALANCE.TASKS.dailyXpCap;
    store.state.xp = 0;
    const claim = store.claimDailyGoals();
    expect(claim.ok).toBe(true);
    expect(claim.rp).toBe(BALANCE.DAILY_GOALS.rewardRp);
    expect(claim.xp).toBe(BALANCE.DAILY_GOALS.rewardXp);
    expect(store.state.xp).toBe(BALANCE.DAILY_GOALS.rewardXp);
    // The routine-task cap is still in place for real routine tasks.
    expect(store.state.taskXpToday).toBe(BALANCE.TASKS.dailyXpCap);
  });

  it('a snip tap snips a live gap, ignores an already-snipped gap, and counts a real miss as a slip', () => {
    const gaps = [
      { x: 126, y: 138, r: 23, done: true },
      { x: 142, y: 168, r: 23, done: false },
    ];
    const radiusOf = (g: { r: number }) => g.r * 0.62;
    const tap = (x: number, y: number) => classifySnipTap({ x, y }, gaps, 22, radiusOf);
    // A second tap on the just-snipped spot (the green marker is gone) is ignored, never a slip.
    expect(tap(128, 136)).toEqual({ kind: 'ignore' });
    expect(tap(126, 138)).toEqual({ kind: 'ignore' });
    // A live gap is snipped.
    expect(tap(142, 168)).toEqual({ kind: 'snip', index: 1 });
    // A real miss still counts as a pinch slip.
    expect(tap(20, 20)).toEqual({ kind: 'slip' });
    // After the last gap is snipped, taps give neither a snip nor a slip.
    const done = gaps.map((g) => ({ ...g, done: true }));
    expect(classifySnipTap({ x: 142, y: 168 }, done, 22, radiusOf)).toEqual({ kind: 'ignore' });
  });
});
