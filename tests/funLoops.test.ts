import { describe, expect, it } from 'vitest';
import { BALANCE, xpForNextLevel } from '../src/data/balance';
import { loadSave, normalizeState } from '../src/state/save';
import { Store } from '../src/state/store';
import { AIDirector } from '../src/engine/aiDirector';
import {
  faceYaw, isNearTap, partyDancerCount, pickSocialMoment, ROOM_FUN, SOCIAL_ANIM, SOCIAL_EMOJI, SOCIAL_FUN, socialKindForAnim,
  ADOPT_GOODBYE, adoptHeartPoint, adoptLoopPoint, adoptStartAngle, adoptTimeline,
  benchActFor, BENCH_ACT, canJoinWeatherJoy, eggNearHatch, eggWobbleRock, needsFirstHop, rainLineUp, RELEASE_FLIGHT, releaseFlightSeconds, releaseLoopPoint, releaseSkyPoint, releaseStartAngle, releaseTimeline, squabPeekWait, STAGE_FUN, STAGE_JOY_EMOJI, sunSway, swingRock,
  TOY_EMOJI, TOY_FUN, toyAt, toySpotAt, WEATHER_FUN, WEATHER_JOY_EMOJI, weatherJoyForPreset, weatherJoySec, windowAtTile,
  type ToySpot, type WeatherJoyKind,
} from '../src/systems/roomFun';
import type { Pigeon } from '../src/state/types';
import { previewPet } from '../src/systems/interactions';
import { dayKey } from '../src/state/clock';
import { freshSave, makeStore, MemoryStorage } from './helpers';

const T = 1_700_000_000_000;

/** RP from any Flock Album pin-count rewards granted between two claim counters. */
function albumRpBetween(from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += BALANCE.ALBUM.rewards[i]?.rp ?? 0;
  return sum;
}

describe('v1.9 fun loops: Coo of the Day, combo chain, Flock Album', () => {
  it('picks one stable Coo of the Day star per day and makes it the only bird with double petting', () => {
    const { store, clock } = makeStore(7, T);
    const pebble = store.state.birds[0];
    const other = store.qaAddBird({ name: 'Sky', roomId: 'room_1' });

    store.tick(clock.nowMs);
    const starId = store.getCooBirdId();
    expect(starId).toBeTruthy();
    expect([pebble.id, other.id]).toContain(starId);
    // Stable: asking again on the same day returns the same star.
    expect(store.ensureCooOfDay(clock.nowMs)?.id).toBe(starId);

    const star = store.state.birds.find((b) => b.id === starId)!;
    const base = previewPet(star, T, dayKey(T));
    const rpBefore = store.state.rescuePoints;
    const pet = store.petBird(star.id);
    expect(pet.ok).toBe(true);
    expect(pet.coo).toBe(true);
    expect(pet.cooRp).toBe(BALANCE.COO.bonusRp);
    expect(pet.combo).toBeNull(); // first step of a fresh chain: no tier yet
    expect(pet.cooHappiness).toBeGreaterThan(0);
    expect(pet.cooHappiness).toBeLessThanOrEqual(base.happinessGain);
    expect(pet.happinessGain).toBe(base.happinessGain + (pet.cooHappiness ?? 0));
    expect(pet.happinessGain).toBeGreaterThan(base.happinessGain);
    // RP = normal pet reward + the Coo bonus (no combo tier and no album reward on step 1).
    expect(store.state.rescuePoints - rpBefore).toBe(pet.rpGained ?? 0);

    // The other bird is NOT the star: no Coo bonus, no double Happiness.
    const nonStar = starId === pebble.id ? other : pebble;
    clock.advance(1000);
    const rpMid = store.state.rescuePoints;
    const plain = store.petBird(nonStar.id);
    expect(plain.ok).toBe(true);
    expect(plain.coo).toBe(false);
    expect(plain.cooRp).toBe(0);
    expect(plain.cooHappiness).toBe(0);
    expect(plain.combo).toBeNull(); // step 2 of the combo: still below the first tier
    expect(store.state.rescuePoints - rpMid).toBe(plain.rpGained ?? 0);

    // A new local day picks a star again (stable for that day).
    clock.advance(24 * 60 * 60 * 1000);
    store.tick(clock.nowMs);
    expect(store.state.cooDay).toBe(dayKey(clock.nowMs));
    const nextStar = store.getCooBirdId();
    expect(nextStar).toBeTruthy();
    expect(store.ensureCooOfDay(clock.nowMs)?.id).toBe(nextStar);

    // No resident birds: the star clears.
    for (const b of store.state.birds) b.roomId = 'city';
    store.tick(clock.nowMs);
    expect(store.getCooBirdId()).toBeNull();
  });

  it('does not pick eggs or birds waiting at the Care Bench as the Coo of the Day', () => {
    const { store, clock } = makeStore(3, T);
    const pebble = store.state.birds[0];
    pebble.pendingTriage = true;
    store.tick(clock.nowMs);
    expect(store.getCooBirdId()).toBeNull();
    const egg = store.qaAddBird({ name: 'Egg', roomId: 'room_1', lifeStage: 'egg' });
    store.tick(clock.nowMs);
    expect(store.getCooBirdId()).toBeNull();
    expect(egg.lifeStage).toBe('egg');
  });

  it('builds a combo chain with tiers at 3, 5 and 7, then resets after the window', () => {
    const { store, clock } = makeStore(11, T);
    store.tick(clock.nowMs); // lock Pebble as today's star so the pets below are plain pets
    const starId = store.getCooBirdId();
    const birds = Array.from({ length: 10 }, (_, i) => store.qaAddBird({ name: `Chain${i}`, roomId: 'room_1' }));
    const plainBirds = birds.filter((b) => b.id !== starId);
    expect(plainBirds.length).toBeGreaterThanOrEqual(9);

    const W = BALANCE.COMBO.windowMs;
    const tiers = BALANCE.COMBO.tiers;
    const seen: Array<number | null> = [];
    for (let i = 0; i < 7; i++) {
      clock.advance(400);
      const rpBefore = store.state.rescuePoints;
      const claimedBefore = store.state.albumRewardsClaimed;
      const r = store.petBird(plainBirds[i].id);
      expect(r.ok).toBe(true);
      expect(r.coo).toBe(false);
      const tier = tiers.find((t) => t.count === i + 1);
      if (tier) {
        expect(r.combo).toEqual({ count: tier.count, label: tier.label, icon: tier.icon, rp: tier.rp });
      } else {
        expect(r.combo).toBeNull();
      }
      expect(store.state.comboCount).toBe(i + 1);
      // RP delta = base pet reward + combo tier bonus (if any) + any album pin-count reward.
      const albumRp = albumRpBetween(claimedBefore, store.state.albumRewardsClaimed);
      expect(store.state.rescuePoints - rpBefore).toBe((r.rpGained ?? 0) + (tier?.rp ?? 0) + albumRp);
      seen.push(r.combo?.count ?? null);
      const info = store.comboInfo();
      if (tier) {
        expect(info).toMatchObject({ count: tier.count, label: tier.label });
      } else if (i < 2) {
        expect(info).toBeNull();
      }
    }
    expect(seen).toEqual([null, null, 3, null, 5, null, 7]);
    expect(store.comboInfo()).toMatchObject({ count: 7, label: 'Best Friends!', tier: 3 });

    // Pause longer than the combo window: the chain drops and the next action starts at 1.
    clock.advance(W + 1);
    expect(store.comboInfo()).toBeNull();
    const afterPause = store.petBird(plainBirds[7].id);
    expect(afterPause.ok).toBe(true);
    expect(afterPause.combo).toBeNull();
    expect(store.state.comboCount).toBe(1);
    expect(store.comboInfo()).toBeNull();

    // Two quick actions in the new chain: count 2, still no tier.
    clock.advance(1000);
    const second = store.petBird(plainBirds[8].id);
    expect(second.ok).toBe(true);
    expect(store.state.comboCount).toBe(2);
    expect(second.combo).toBeNull();
    expect(store.comboInfo()).toBeNull();

    // Head-scratch also counts toward the chain: the 3rd step reaches "Nice!".
    clock.advance(500);
    const third = store.scritchBird(plainBirds[8].id);
    expect(third.ok).toBe(true);
    expect(third.combo).toMatchObject({ count: 3, label: tiers[0].label, rp: tiers[0].rp });
    expect(store.comboInfo()).toMatchObject({ count: 3, label: tiers[0].label, tier: 1 });
  });

  it('adds Flock Album pins with deduped milestone stickers and grants the 6-pin reward once', () => {
    const { store, clock } = makeStore(21, T);
    store.tick(clock.nowMs); // lock Pebble as star; Pebble is not petted in this test
    const starId = store.getCooBirdId();
    const birds = Array.from({ length: 7 }, (_, i) => store.qaAddBird({ name: `Pin${i}`, roomId: 'room_1', attitude: 'goofy' }))
      .filter((b) => b.id !== starId);
    expect(birds.length).toBeGreaterThanOrEqual(7);
    expect(store.state.flockAlbum.length).toBe(0);
    expect(store.state.albumRewardsClaimed).toBe(0);

    for (let i = 0; i < 6; i++) {
      clock.advance(300);
      const rpBefore = store.state.rescuePoints;
      const claimedBefore = store.state.albumRewardsClaimed;
      const r = store.petBird(birds[i].id);
      expect(r.ok).toBe(true);
      expect(r.coo).toBe(false);
      const albumRp = albumRpBetween(claimedBefore, store.state.albumRewardsClaimed);
      expect(store.state.rescuePoints - rpBefore).toBe((r.rpGained ?? 0) + (r.combo?.rp ?? 0) + albumRp);
      if (i === 5) {
        // 6th pin: the 200 RP album reward is granted exactly now.
        expect(store.state.albumRewardsClaimed).toBe(1);
        expect(albumRp).toBe(BALANCE.ALBUM.rewards[0].rp);
      } else {
        expect(store.state.albumRewardsClaimed).toBe(0);
      }
    }
    expect(store.state.flockAlbum.length).toBe(6);
    const pin0 = store.state.flockAlbum.find((p) => p.id === birds[0].id)!;
    expect(pin0).toMatchObject({ name: 'Pin0', attitude: 'goofy', morph: birds[0].morph });
    expect(pin0.milestones).toEqual(['petted']);

    // Another care action on the same bird adds a sticker to the SAME pin (no duplicate pin, no extra reward).
    clock.advance(300);
    const claimedBefore = store.state.albumRewardsClaimed;
    const scritch = store.scritchBird(birds[0].id);
    expect(scritch.ok).toBe(true);
    expect(store.state.flockAlbum.filter((p) => p.id === birds[0].id).length).toBe(1);
    expect(pin0.milestones).toContain('scritch');
    expect(pin0.milestones.filter((m) => m === 'petted').length).toBe(1);
    expect(store.state.albumRewardsClaimed).toBe(claimedBefore);

    // A 7th pin does not re-grant the 6-pin reward.
    clock.advance(300);
    store.petBird(birds[6].id);
    expect(store.state.flockAlbum.length).toBe(7);
    expect(store.state.albumRewardsClaimed).toBe(1);

    // Sticker metadata exists for every milestone type on a pin.
    for (const m of pin0.milestones) expect(Store.ALBUM_STICKERS[m]).toBeTruthy();
  });

  it('lets healthy adults fly for joy in Rescue Room 1 and Room 2 too, while flightless birds stay on the floor', () => {
    const { store } = makeStore(5, T);
    store.state.birds = [];
    const flyers = Array.from({ length: 6 }, (_, i) => store.qaAddBird({ name: `Flyer${i}`, roomId: 'room_1' }));
    const grounded = store.qaAddBird({ name: 'Grounded', roomId: 'room_1', hasPermanentDisability: true, disabilityType: 'wing_droop' });
    const director = new AIDirector(store);
    director.setMode('room');

    const runRoom = (birds: typeof flyers, groundedBird: typeof grounded) => {
      const peak = new Map<string, number>();
      const flyAnims = new Set<string>();
      for (let i = 0; i < 2400; i++) {
        director.update(0.05);
        for (const b of [...birds, groundedBird]) {
          peak.set(b.id, Math.max(peak.get(b.id) ?? 0, b.pos[1]));
          if (director.getAnim(b.id) === 'fly_loop') flyAnims.add(b.id);
        }
      }
      return { peak, flyAnims };
    };

    // Rescue Room 1: healthy adults take off; a wing-droop bird never leaves the floor.
    const r1 = runRoom(flyers, grounded);
    expect(flyers.filter((b) => (r1.peak.get(b.id) ?? 0) > 0.2).length).toBeGreaterThan(0);
    expect(r1.flyAnims.size).toBeGreaterThan(0);
    expect(r1.peak.get(grounded.id) ?? 0).toBeLessThan(0.01);
    expect(r1.flyAnims.has(grounded.id)).toBe(false);
    for (const f of flyers) {
      expect(r1.peak.get(f.id) ?? 0).toBeLessThan(BALANCE.FLIGHT.roomPeakMax + 0.05);
    }

    // Rescue Room 2: the same joy flights work there.
    for (const b of flyers) { b.roomId = 'room_2'; b.pos[1] = 0; }
    grounded.roomId = 'room_2';
    store.state.activeRoomId = 'room_2';
    const r2 = runRoom(flyers, grounded);
    expect(flyers.filter((b) => (r2.peak.get(b.id) ?? 0) > 0.2).length).toBeGreaterThan(0);
    expect(r2.flyAnims.size).toBeGreaterThan(0);
    expect(r2.peak.get(grounded.id) ?? 0).toBeLessThan(0.01);
  });

  it('normalizes album, Coo and combo fields for old saves and rejects junk values', () => {
    const storage = new MemoryStorage();
    const old = freshSave() as any;
    delete old.flockAlbum;
    delete old.albumRewardsClaimed;
    delete old.cooDay;
    delete old.cooBirdId;
    delete old.comboCount;
    delete old.comboLastAtMs;
    delete old.goldenFeatherDay;
    delete old.goldenFeatherRoomId;
    delete old.goldenFeatherTile;
    delete old.goldenFeatherTakenDay;
    storage.setItem(BALANCE.SAVE_KEY, JSON.stringify(old));
    const migrated = loadSave(T, storage).state;
    expect(migrated.flockAlbum).toEqual([]);
    expect(migrated.albumRewardsClaimed).toBe(0);
    expect(migrated.cooDay).toBeNull();
    expect(migrated.cooBirdId).toBeNull();
    expect(migrated.comboCount).toBe(0);
    expect(migrated.comboLastAtMs).toBe(0);
    expect(migrated.goldenFeatherDay).toBeNull();
    expect(migrated.goldenFeatherRoomId).toBeNull();
    expect(migrated.goldenFeatherTile).toBeNull();
    expect(migrated.goldenFeatherTakenDay).toBeNull();

    const dirty = freshSave() as any;
    dirty.flockAlbum = [
      { id: 'a', name: 'A', morph: 'checker', attitude: 'bold', firstCaredAtMs: 5, milestones: ['petted', 'coo', 'bogus', 'petted'] },
      { id: 'a', name: 'Duplicate', morph: 'checker', attitude: 'bold', firstCaredAtMs: 5, milestones: [] },
      { id: 'b', name: 'B', morph: 'checker', attitude: 'chill', firstCaredAtMs: 6, milestones: ['treated', 42] },
      null,
    ];
    dirty.albumRewardsClaimed = -4;
    dirty.comboCount = -2;
    dirty.comboLastAtMs = 'nope';
    dirty.goldenFeatherDay = 7;
    dirty.goldenFeatherTakenDay = [];
    dirty.goldenFeatherRoomId = 'kitchen';
    dirty.goldenFeatherTile = [99, -1];
    dirty.cooDay = '2023-11-14';
    dirty.cooBirdId = 'pebble';
    storage.setItem(BALANCE.SAVE_KEY, JSON.stringify(dirty));
    const clean = loadSave(T, storage).state;
    expect(clean.flockAlbum.length).toBe(2);
    expect(clean.flockAlbum[0].milestones).toEqual(['petted', 'coo']);
    expect(clean.flockAlbum[1].milestones).toEqual([]);
    expect(clean.albumRewardsClaimed).toBe(0);
    expect(clean.comboCount).toBe(0);
    expect(clean.comboLastAtMs).toBe(0);
    expect(clean.cooDay).toBe('2023-11-14');
    expect(clean.cooBirdId).toBe('pebble');
    expect(clean.goldenFeatherDay).toBeNull();
    expect(clean.goldenFeatherTakenDay).toBeNull();
    expect(clean.goldenFeatherRoomId).toBeNull();
    expect(clean.goldenFeatherTile).toBeNull();
  });

  it('hides one golden feather per day, pays RP once, and moves it the next day', () => {
    const { store, clock } = makeStore(31, T);
    store.tick(clock.nowMs);
    const spot = store.goldenFeatherSpot(clock.nowMs);
    expect(spot).toBeTruthy();
    expect(spot!.roomId).toBe('room_1');
    expect(spot!.tileX).toBeGreaterThanOrEqual(BALANCE.FEATHER_HUNT.minTile);
    expect(spot!.tileX).toBeLessThanOrEqual(BALANCE.FEATHER_HUNT.maxTile);
    expect(spot!.tileY).toBeGreaterThanOrEqual(BALANCE.FEATHER_HUNT.minTile);
    expect(spot!.tileY).toBeLessThanOrEqual(BALANCE.FEATHER_HUNT.maxTile);
    // The spot is stable for the whole day.
    store.tick(clock.nowMs + 60_000);
    expect(store.goldenFeatherSpot(clock.nowMs + 60_000)).toEqual(spot);

    const rpBefore = store.state.rescuePoints;
    const first = store.claimGoldenFeather();
    expect(first.ok).toBe(true);
    expect(first.rp).toBe(BALANCE.FEATHER_HUNT.rp);
    expect(store.state.rescuePoints).toBeGreaterThanOrEqual(rpBefore + BALANCE.FEATHER_HUNT.rp);
    expect(store.goldenFeatherSpot(clock.nowMs)).toBeNull();
    const rpAfter = store.state.rescuePoints;
    const again = store.claimGoldenFeather();
    expect(again.ok).toBe(false);
    expect(store.state.rescuePoints).toBe(rpAfter);
    expect(store.state.goldenFeatherTakenDay).toBe(dayKey(T));

    // Next local day: a fresh hiding spot appears and can be caught again.
    clock.advance(24 * 60 * 60 * 1000);
    store.tick(clock.nowMs);
    const next = store.goldenFeatherSpot(clock.nowMs);
    expect(next).toBeTruthy();
    expect(next!.roomId).toBe('room_1');
    expect(store.claimGoldenFeather().ok).toBe(true);

    // In another room the feather cannot be caught.
    clock.advance(24 * 60 * 60 * 1000);
    store.tick(clock.nowMs);
    store.state.room2Unlocked = true;
    store.state.activeRoomId = 'room_2';
    const wrongRoom = store.claimGoldenFeather();
    if (store.state.goldenFeatherRoomId !== 'room_2') expect(wrongRoom.ok).toBe(false);
  });

  it('pays a Tidy Streak bonus for three quick mess clean-ups and resets after a pause', () => {
    const { store, clock } = makeStore(33, T);
    const room = store.activeRoom;
    const addMesses = (prefix: string, n: number) => {
      for (let i = 0; i < n; i++) room.messes.push({ id: `${prefix}${i}`, kind: 'pellet', x: 2 + i, y: 3, contaminated: false, createdAtSec: 0 });
    };
    addMesses('t', 6);
    for (let i = 0; i < 3; i++) {
      clock.advance(400);
      const res = store.cleanMess(`t${i}`);
      expect(res.ok).toBe(true);
      if (i < 2) expect(res.tidyStreakRp ?? 0).toBe(0);
      else expect(res.tidyStreakRp).toBe(BALANCE.TIDY_STREAK.rp);
    }
    // A long pause resets the streak: one clean-up, then two more quick ones make a new streak of three.
    clock.advance(BALANCE.TIDY_STREAK.windowMs + 1);
    const a = store.cleanMess('t3');
    expect(a.tidyStreakRp ?? 0).toBe(0);
    expect(a.tidyStreakCount).toBe(1);
    clock.advance(1000);
    const b = store.cleanMess('t4');
    expect(b.tidyStreakRp ?? 0).toBe(0);
    expect(b.tidyStreakCount).toBe(2);
    clock.advance(1000);
    const c = store.cleanMess('t5');
    expect(c.tidyStreakRp).toBe(BALANCE.TIDY_STREAK.rp);
    expect(c.tidyStreakCount).toBe(3);
  });
});

describe('v1.13 level-up gifts', () => {
  it('queues one gift per level gained and pays the picked reward', () => {
    const { store } = makeStore(51, T);
    expect(store.state.levelGiftsDue).toBe(0);
    expect(store.claimLevelUpGift().ok).toBe(false);
    // Stop one XP short of the next level; the daily care check-in crosses it.
    store.state.xp = xpForNextLevel(store.state.level) - 1;
    const startLevel = store.state.level;
    const checkIn = store.claimDailyCheckIn();
    expect(checkIn.ok).toBe(true);
    const gained = store.state.level - startLevel;
    expect(gained).toBeGreaterThanOrEqual(1);
    expect(store.state.levelGiftsDue).toBe(gained);
    const before = { rp: store.state.rescuePoints, tokens: store.state.goldenTokens, spins: store.state.epicSpins };
    const res = store.claimLevelUpGift();
    expect(res.ok).toBe(true);
    expect(res.reward).toBeTruthy();
    expect(store.state.levelGiftsDue).toBe(gained - 1);
    const r = res.reward!;
    if (r.kind === 'rp') expect(store.state.rescuePoints - before.rp).toBe(r.amount);
    else if (r.kind === 'tokens') expect(store.state.goldenTokens - before.tokens).toBe(r.amount);
    else expect(store.state.epicSpins - before.spins).toBe(r.amount);
    while (store.state.levelGiftsDue > 0) expect(store.claimLevelUpGift().ok).toBe(true);
    expect(store.claimLevelUpGift().ok).toBe(false);
  });

  it('normalizes old saves without gift fields and clamps bad values', () => {
    const raw = freshSave(T) as any;
    delete raw.levelGiftsDue;
    expect(normalizeState(raw).levelGiftsDue).toBe(0);
    raw.levelGiftsDue = -4;
    expect(normalizeState(raw).levelGiftsDue).toBe(0);
    raw.levelGiftsDue = 3;
    expect(normalizeState(raw).levelGiftsDue).toBe(3);
  });
});

describe('v1.13 daily goals & feather bag', () => {
  const T0 = 1_700_000_000_000;

  it('tracks three short goals, pays once, and resets on the next day', () => {
    const { store, clock } = makeStore(77, T0);
    const start = store.getDailyGoals();
    expect(start.doneCount).toBe(0);
    expect(store.claimDailyGoals().ok).toBe(false);
    // Pet 3 birds: Pebble plus two new rescues.
    store.qaAddBird({ roomId: 'room_1' });
    store.qaAddBird({ roomId: 'room_1' });
    for (const b of store.state.birds.slice(0, 3)) expect(store.petBird(b.id).ok).toBe(true);
    expect(store.getDailyGoals().pet).toBe(BALANCE.DAILY_GOALS.pet);
    // Clean 2 messes.
    for (let i = 0; i < BALANCE.DAILY_GOALS.clean; i++) {
      const m = { id: `goal_mess_${i}`, kind: 'pellet' as const, x: 2 + i, y: 3, contaminated: false, createdAtSec: Math.floor(T0 / 1000) };
      store.state.rooms.room_1.messes.push(m); // re-read each time: cleanMess replaces the array
      expect(store.cleanMess(m.id).ok).toBe(true);
    }
    expect(store.getDailyGoals().clean).toBe(BALANCE.DAILY_GOALS.clean);
    expect(store.getDailyGoals().allDone).toBe(false);
    // Scout once.
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    const done = store.getDailyGoals();
    expect(done.scout).toBe(BALANCE.DAILY_GOALS.scout);
    expect(done.doneCount).toBe(3);
    expect(done.allDone).toBe(true);
    const rpBefore = store.state.rescuePoints;
    const claim = store.claimDailyGoals();
    expect(claim.ok).toBe(true);
    expect(claim.rp).toBe(BALANCE.DAILY_GOALS.rewardRp);
    expect(store.state.rescuePoints - rpBefore).toBeGreaterThanOrEqual(BALANCE.DAILY_GOALS.rewardRp);
    expect(store.state.dailyGoalsClaimed).toBe(true);
    expect(store.claimDailyGoals().ok).toBe(false);
    // Goal progress stops after the claim.
    const again = store.petBird(store.state.birds[0].id);
    expect(again.ok).toBe(true);
    expect(store.getDailyGoals().pet).toBe(BALANCE.DAILY_GOALS.pet);
    // New local day: goals reset and the gift box is locked again.
    clock.advance(24 * 60 * 60 * 1000);
    const nextDay = store.getDailyGoals();
    expect(nextDay.doneCount).toBe(0);
    expect(nextDay.allDone).toBe(false);
    expect(nextDay.claimed).toBe(false);
  });

  it('gives one free feather bag per cooldown with RP, tokens, or a room gift', () => {
    const { store, clock } = makeStore(9, T0);
    const rpBefore = store.state.rescuePoints;
    const tokBefore = store.state.goldenTokens;
    const first = store.openFeatherBag();
    expect(first.ok).toBe(true);
    expect(first.reward).toBeTruthy();
    const r = first.reward!;
    expect(['rp', 'tokens', 'decor']).toContain(r.kind);
    if (r.kind === 'rp') expect(store.state.rescuePoints - rpBefore).toBe(r.amount);
    else if (r.kind === 'tokens') expect(store.state.goldenTokens - tokBefore).toBe(r.amount);
    else expect(store.state.toyBin.some((t) => t.itemId === r.itemId && t.qty > 0)).toBe(true);
    expect(store.state.featherBagReadyAtMs).toBe(T0 + BALANCE.FEATHER_BAG.cooldownMs);
    const blocked = store.openFeatherBag();
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain('ready in');
    clock.advance(BALANCE.FEATHER_BAG.cooldownMs - 1000);
    expect(store.openFeatherBag().ok).toBe(false);
    clock.advance(1000);
    expect(store.openFeatherBag().ok).toBe(true);
  });

  it('normalizes new daily and feather bag fields in old saves', () => {
    const raw = freshSave(T0) as any;
    delete raw.dailyGoalsDay; delete raw.dailyGoalsPet; delete raw.dailyGoalsClean; delete raw.dailyGoalsScout;
    delete raw.dailyGoalsClaimed; delete raw.featherBagReadyAtMs;
    const n = normalizeState(raw);
    expect(n.dailyGoalsDay).toBe('');
    expect(n.dailyGoalsPet).toBe(0);
    expect(n.dailyGoalsClean).toBe(0);
    expect(n.dailyGoalsScout).toBe(0);
    expect(n.dailyGoalsClaimed).toBe(false);
    expect(n.featherBagReadyAtMs).toBe(0);
    raw.featherBagReadyAtMs = -500;
    raw.dailyGoalsPet = -2;
    raw.dailyGoalsClaimed = 'yes';
    const m = normalizeState(raw);
    expect(m.featherBagReadyAtMs).toBe(0);
    expect(m.dailyGoalsPet).toBe(0);
    expect(m.dailyGoalsClaimed).toBe(false);
  });
});

describe('v1.14 follow finger, room taps & radio', () => {
  it('marks birds inside the tap radius as near and turns them toward the tap', () => {
    expect(isNearTap(0, 0, 1.5, 0)).toBe(true);
    expect(isNearTap(0, 0, ROOM_FUN.followRadius, 0)).toBe(true);
    expect(isNearTap(0, 0, 2.2, 0)).toBe(false);
    expect(isNearTap(1, 1, 1 + ROOM_FUN.followRadius * 0.6, 1 + ROOM_FUN.followRadius * 0.6)).toBe(true);
    expect(ROOM_FUN.followStareSec).toBeGreaterThan(ROOM_FUN.followLookSec);
    // A bird at the origin facing +z looks straight ahead at a tap in front of it.
    expect(faceYaw(0, 0, 0, 2)).toBeCloseTo(0, 5);
    expect(faceYaw(0, 0, 2, 0)).toBeCloseTo(Math.PI / 2, 5);
    expect(faceYaw(0, 0, -2, 0)).toBeCloseTo(-Math.PI / 2, 5);
    expect(faceYaw(0, 0, 0, -3)).toBeCloseTo(Math.PI, 5);
  });

  it('finds cut windows on wall tiles and gives a zero sun sway at start and end', () => {
    const { store } = makeStore(1, T);
    const room = store.activeRoom;
    expect(windowAtTile(room, 'back', 4, 1)).toBe(true);
    expect(windowAtTile(room, 'back', 4, 2)).toBe(false);
    expect(windowAtTile(room, 'left', 4, 1)).toBe(false);
    expect(windowAtTile(room, 'back', 5, 1)).toBe(false);
    room.windows.push({ wall: 'left', col: 2, row: 0 });
    expect(windowAtTile(room, 'left', 2, 0)).toBe(true);
    expect(sunSway(0)).toBe(0);
    expect(sunSway(1)).toBe(0);
    expect(Math.abs(sunSway(0.25))).toBeGreaterThan(0.4);
    expect(Math.sign(sunSway(0.3))).toBe(-Math.sign(sunSway(0.8)));
  });

  it('caps the radio dance party at six dancers', () => {
    expect(partyDancerCount(0)).toBe(0);
    expect(partyDancerCount(4)).toBe(4);
    expect(partyDancerCount(20)).toBe(ROOM_FUN.partyMaxDancers);
    expect(ROOM_FUN.partyMaxDancers).toBe(6);
    expect(partyDancerCount(-3)).toBe(0);
  });

  it('holds room birds still for a follow-the-finger stare, then lets them walk again', () => {
    const { store, clock } = makeStore(5, T);
    store.tick(clock.nowMs);
    const pebble = store.state.birds[0];
    pebble.roomId = 'room_1';
    pebble.pendingTriage = false;
    pebble.pos = [0, 0, 0];
    pebble.trust = 100; // high trust: the greeting walk gives a fixed goal near the camera (+z)
    const director = new AIDirector(store);
    director.setMode('room');
    director.onEnterRoom('room_1');
    for (let i = 0; i < 8; i++) director.update(0.05);
    const walkedZ = pebble.pos[2];
    expect(walkedZ).toBeGreaterThan(0.1); // the bird is walking toward its goal
    // A stare hold freezes the walk in place.
    director.holdBirds([pebble.id], ROOM_FUN.followStareSec);
    const heldZ = pebble.pos[2];
    for (let i = 0; i < 22; i++) director.update(0.05); // 1.1 s, inside the 2.1 s hold
    expect(pebble.pos[2]).toBeCloseTo(heldZ, 6);
    // After the hold expires the bird walks on toward the same goal (before its next think).
    for (let i = 0; i < 26; i++) director.update(0.05); // 1.3 s: 0.3 s of walking after the hold ends
    expect(pebble.pos[2]).toBeGreaterThan(heldZ + 0.05);
  });
});

describe('v1.15 bird-to-bird moments & toy reactions', () => {
  it('picks a social moment by bond, bowl, twig and falls back to a shoulder nudge', () => {
    expect(pickSocialMoment({ bonded: true, atSeedBowl: true, atTwig: true })).toMatchObject({ kind: 'preen', anim: 'preen', sec: SOCIAL_FUN.preenSec, emoji: '💞' });
    expect(pickSocialMoment({ bonded: false, atSeedBowl: true, atTwig: true })).toMatchObject({ kind: 'share', anim: 'food_share', emoji: '🌾' });
    expect(pickSocialMoment({ bonded: false, atTwig: true })).toMatchObject({ kind: 'tug', anim: 'tug_play', emoji: '🌿' });
    expect(pickSocialMoment({ bonded: false })).toMatchObject({ kind: 'nudge', anim: 'shoulder_nudge', emoji: '🪶' });
    // v1.16: two males play-fight, two females groom; a shared bowl or twig still comes first.
    expect(pickSocialMoment({ bonded: false, bothMale: true })).toMatchObject({ kind: 'spar', anim: 'spar_play', sec: SOCIAL_FUN.sparSec, emoji: '🥊' });
    expect(pickSocialMoment({ bonded: false, bothFemale: true })).toMatchObject({ kind: 'preen', anim: 'preen', emoji: '💞' });
    expect(pickSocialMoment({ bonded: false, bothMale: true, atSeedBowl: true })).toMatchObject({ kind: 'share' });
    expect(pickSocialMoment({ bonded: true, bothMale: true })).toMatchObject({ kind: 'preen' });
    for (const kind of ['preen', 'nudge', 'share', 'tug', 'spar'] as const) {
      expect(socialKindForAnim(SOCIAL_ANIM[kind])).toBe(kind);
      expect(SOCIAL_EMOJI[kind].length).toBeGreaterThan(0);
    }
    expect(socialKindForAnim('idle')).toBeNull();
    expect(socialKindForAnim(undefined)).toBeNull();
  });

  it('finds toy spots by height band and radius, with swing over pool over hideout over window', () => {
    const spots: ToySpot[] = [
      { kind: 'window', x: 0, z: 0, yMin: -0.02, yMax: 0.2, r: 0.85, yaw: Math.PI },
      { kind: 'hideout', x: 0, z: 0, yMin: -0.02, yMax: 0.2, r: 1.0 },
      { kind: 'pool', x: 0, z: 0, yMin: 0.03, yMax: 0.24, r: 1.0 },
      { kind: 'swing', x: 0, z: 0, yMin: 0.3, yMax: 1.05, r: 0.65 },
    ];
    expect(toyAt(0, 0.6, 0, spots)).toBe('swing');
    expect(toyAt(0, 0.1, 0, spots)).toBe('pool');
    expect(toyAt(0, 0.01, 0, spots)).toBe('hideout');
    expect(toyAt(0, 1.2, 0, spots)).toBeNull(); // above the swing perch band
    expect(toyAt(0, 0.25, 0, spots)).toBeNull(); // between the pool and swing bands
    expect(toyAt(2, 0.1, 0, spots)).toBeNull(); // too far from the spot
    expect(toySpotAt(0, 0.1, 0, spots)?.kind).toBe('pool');
    const windowOnly: ToySpot[] = [{ kind: 'window', x: -0.5, z: -4.15, yMin: -0.02, yMax: 0.2, r: 0.85, yaw: Math.PI }];
    expect(toyAt(-0.5, 0.05, -4.15, windowOnly)).toBe('window');
    expect(toySpotAt(-0.5, 0.05, -4.15, windowOnly)?.yaw).toBeCloseTo(Math.PI, 5);
  });

  it('rocks a swing back and forth gently and gives every toy an emoji', () => {
    expect(swingRock(0)).toBe(0);
    expect(swingRock(Math.PI / (2 * TOY_FUN.swingSpeed))).toBeCloseTo(1, 5);
    expect(swingRock(Math.PI / TOY_FUN.swingSpeed)).toBeCloseTo(0, 5);
    expect(Math.abs(swingRock(1.234))).toBeLessThanOrEqual(1);
    for (const kind of ['swing', 'pool', 'hideout', 'window'] as const) expect(TOY_EMOJI[kind].length).toBeGreaterThan(0);
    expect(TOY_FUN.swingAmp).toBeLessThan(0.2);
  });

  /** Two room birds 0.6 tiles apart, held still in place, with Math.random fixed so flight rolls fail and social rolls pass. */
  function socialRun(seed: number, setup: (pebble: Pigeon, sky: Pigeon, store: Store) => void, updates: number): { director: AIDirector; pebble: Pigeon; sky: Pigeon } {
    const { store, clock } = makeStore(seed, T);
    store.tick(clock.nowMs);
    const pebble = store.state.birds[0];
    pebble.roomId = 'room_1';
    pebble.pendingTriage = false;
    pebble.favActivity = 'window';
    pebble.pos = [0, 0, 0];
    const sky = store.qaAddBird({ name: 'Sky', roomId: 'room_1', pos: [0.6, 0, 0], favActivity: 'window', trust: 40, attitude: 'chill' });
    // Default to a male + female pair so plain tests get a shoulder nudge; sex tests override this.
    pebble.sex = 'male';
    sky.sex = 'female';
    setup(pebble, sky, store);
    const director = new AIDirector(store);
    director.setMode('room');
    director.onEnterRoom('room_1');
    director.holdBirds([pebble.id, sky.id], 12);
    const realRandom = Math.random;
    Math.random = () => 0.2; // 0.2 >= 0.16 skips the flight roll; 0.2 < 0.35 passes the social roll
    try {
      for (let i = 0; i < updates; i++) director.update(0.05);
    } finally {
      Math.random = realRandom;
    }
    return { director, pebble, sky };
  }

  it('starts a shoulder nudge between two calm birds, then waits out the room gap', () => {
    const mid = socialRun(8, () => {}, 16); // 0.8 s
    expect(mid.director.getAnim(mid.pebble.id)).toBe('shoulder_nudge');
    expect(mid.director.getAnim(mid.sky.id)).toBe('shoulder_nudge');
    const late = socialRun(8, () => {}, 66); // 3.3 s: the 2.0 s moment is over, the 5–9 s room gap still holds
    expect([mid.director.getAnim(mid.pebble.id)]).not.toContain('preen');
    expect(['shoulder_nudge', 'preen', 'food_share', 'tug_play']).not.toContain(late.director.getAnim(late.pebble.id));
    expect(['shoulder_nudge', 'preen', 'food_share', 'tug_play']).not.toContain(late.director.getAnim(late.sky.id));
  });

  it('makes bonded pairs groom each other instead of nudging', () => {
    const run = socialRun(9, (pebble, sky) => {
      pebble.isBondedMate = true; pebble.bondTargetId = sky.id;
      sky.isBondedMate = true; sky.bondTargetId = pebble.id;
    }, 16);
    expect(run.director.getAnim(run.pebble.id)).toBe('preen');
    expect(run.director.getAnim(run.sky.id)).toBe('preen');
  });

  it('makes two calm birds near a full seed bowl share food', () => {
    const run = socialRun(10, (pebble, sky) => {
      pebble.pos = [-1.5, 0, 0.5]; // on the seed bowl at tile (3,5)
      sky.pos = [-1.0, 0, 0.5]; // 0.5 tiles away, both within reach of the bowl
    }, 16);
    expect(run.director.getAnim(run.pebble.id)).toBe('food_share');
    expect(run.director.getAnim(run.sky.id)).toBe('food_share');
  });

  it('makes two calm birds near a loose twig away from bowls play tug', () => {
    const run = socialRun(11, (pebble, sky, store) => {
      pebble.pos = [2.5, 0, -2.1];
      sky.pos = [2.9, 0, -2.1];
      store.state.rooms.room_1.props.push({ id: 'twig_qa', itemId: 'twig_bundle', kind: 'twig', x: 7, y: 2, yaw: 0, ageSec: 0, usedSec: 0 });
    }, 16);
    expect(run.director.getAnim(run.pebble.id)).toBe('tug_play');
    expect(run.director.getAnim(run.sky.id)).toBe('tug_play');
  });

  it('makes two males play-fight with wing slaps and two females groom gently', () => {
    const males = socialRun(12, (pebble, sky) => { pebble.sex = 'male'; sky.sex = 'male'; }, 16);
    expect(males.director.getAnim(males.pebble.id)).toBe('spar_play');
    expect(males.director.getAnim(males.sky.id)).toBe('spar_play');
    const females = socialRun(13, (pebble, sky) => { pebble.sex = 'female'; sky.sex = 'female'; }, 16);
    expect(females.director.getAnim(females.pebble.id)).toBe('preen');
    expect(females.director.getAnim(females.sky.id)).toBe('preen');
    const mixed = socialRun(14, (pebble, sky) => { pebble.sex = 'male'; sky.sex = 'female'; }, 16);
    expect(mixed.director.getAnim(mixed.pebble.id)).toBe('shoulder_nudge');
    expect(mixed.director.getAnim(mixed.sky.id)).toBe('shoulder_nudge');
  });
});

describe('v1.18 weather joy helpers', () => {
  it('maps each aviary sky to its weather mood, and keeps dusk calm', () => {
    expect(weatherJoyForPreset('rain')).toBe('rain');
    expect(weatherJoyForPreset('snow')).toBe('snow');
    expect(weatherJoyForPreset('morning')).toBe('sun');
    expect(weatherJoyForPreset('golden_hour')).toBe('sun');
    expect(weatherJoyForPreset('dusk')).toBeNull();
    expect(weatherJoyForPreset(null)).toBeNull();
    expect(weatherJoyForPreset(undefined)).toBeNull();
  });

  it('gives rain and snow a fixed length and picks sunbathing length in its range', () => {
    expect(weatherJoySec('rain')).toBe(WEATHER_FUN.rainSec);
    expect(weatherJoySec('snow')).toBe(WEATHER_FUN.snowSec);
    expect(weatherJoySec('sun', () => 0)).toBe(WEATHER_FUN.sunMinSec);
    expect(weatherJoySec('sun', () => 1)).toBe(WEATHER_FUN.sunMaxSec);
    const mid = weatherJoySec('sun', () => 0.5);
    expect(mid).toBeGreaterThan(WEATHER_FUN.sunMinSec);
    expect(mid).toBeLessThan(WEATHER_FUN.sunMaxSec);
  });

  it('lets only calm ground-level floor birds join a weather mood', () => {
    expect(canJoinWeatherJoy(0, 0, 'floor')).toBe(true);
    expect(canJoinWeatherJoy(-0.05, 0, 'floor')).toBe(true);
    expect(canJoinWeatherJoy(0, 0.6, 'floor')).toBe(false); // swing, perch or nest height
    expect(canJoinWeatherJoy(0.4, 0.4, 'floor')).toBe(false);
    expect(canJoinWeatherJoy(0, 0, 'nest')).toBe(false);
    expect(canJoinWeatherJoy(0, 0, 'quarantine')).toBe(false);
  });

  it('builds a rain line-up from the starter and the nearest calm neighbours, capped at the max', () => {
    const starter = { id: 'a', x: 0, z: 0 };
    const others = [
      { id: 'b', x: 1.2, z: 0, calm: true },
      { id: 'c', x: 0.4, z: 0, calm: true },
      { id: 'd', x: 2.0, z: 0, calm: true },
      { id: 'e', x: 0.2, z: 0, calm: false }, // moving or busy
      { id: 'f', x: WEATHER_FUN.lineUpRadius + 0.4, z: 0, calm: true }, // too far
    ];
    expect(rainLineUp(starter, others, 3)).toEqual(['a', 'c', 'b']);
    expect(rainLineUp(starter, others, 2)).toEqual(['a', 'c']);
    expect(rainLineUp(starter, others, 1)).toEqual(['a']);
    expect(rainLineUp(starter, others)).toHaveLength(WEATHER_FUN.maxBathers);
  });

  it('gives every weather mood an emoji bubble and keeps the bather cap small', () => {
    const kinds: WeatherJoyKind[] = ['rain', 'sun', 'snow'];
    for (const k of kinds) expect(WEATHER_JOY_EMOJI[k].length).toBeGreaterThan(0);
    expect(new Set(kinds.map((k) => WEATHER_JOY_EMOJI[k])).size).toBe(3);
    expect(WEATHER_FUN.maxBathers).toBeLessThanOrEqual(3);
    expect(WEATHER_FUN.gapMinSec).toBeGreaterThanOrEqual(3);
  });
});

describe('v1.19 egg and squab cuteness helpers', () => {
  it('starts egg wobble only in the last 90 active seconds before hatching', () => {
    expect(STAGE_FUN.eggWobbleSec).toBe(90);
    expect(eggNearHatch(240)).toBe(false);
    expect(eggNearHatch(90.5)).toBe(false);
    expect(eggNearHatch(90)).toBe(true);
    expect(eggNearHatch(12)).toBe(true);
    expect(eggNearHatch(0)).toBe(false);
    expect(eggNearHatch(-3)).toBe(false);
  });

  it('rocks the egg in short bursts with quiet pauses, and stays gentle', () => {
    let peak = 0;
    let quiet = 0;
    for (let t = 0; t < STAGE_FUN.eggWobbleEverySec; t += 0.02) {
      const r = eggWobbleRock(t, 0);
      expect(Math.abs(r)).toBeLessThanOrEqual(1);
      peak = Math.max(peak, Math.abs(r));
      if (r === 0) quiet++;
    }
    expect(peak).toBeGreaterThan(0.5);
    expect(quiet).toBeGreaterThan(0); // the pause between bursts stays still
    // A seed shifts when the bursts happen, so two nests never match.
    expect(eggWobbleRock(0.3, 0)).not.toBe(eggWobbleRock(0.3, 1.2));
    // Across the whole near-hatch window the rock stays bounded.
    for (let t = 0; t <= 90; t += 1.7) expect(Math.abs(eggWobbleRock(t, 2.4))).toBeLessThanOrEqual(1);
  });

  it('gives a nest squab a short peek with a quiet wait between peeks', () => {
    expect(STAGE_FUN.squabPeekSec).toBeLessThanOrEqual(2);
    expect(squabPeekWait(() => 0)).toBe(STAGE_FUN.squabPeekMinSec);
    expect(squabPeekWait(() => 1)).toBe(STAGE_FUN.squabPeekMaxSec);
    const mid = squabPeekWait(() => 0.5);
    expect(mid).toBeGreaterThan(STAGE_FUN.squabPeekMinSec);
    expect(mid).toBeLessThan(STAGE_FUN.squabPeekMaxSec);
    expect(STAGE_FUN.squabPeekMinSec).toBeGreaterThanOrEqual(STAGE_FUN.squabPeekSec + 2);
  });

  it('plays the wobbly first hop once, only for a nest fledgling', () => {
    expect(needsFirstHop('fledgling', 'nest', false)).toBe(true);
    expect(needsFirstHop('fledgling', 'nest', true)).toBe(false);
    expect(needsFirstHop('fledgling', 'floor', false)).toBe(false);
    expect(needsFirstHop('squab', 'nest', false)).toBe(false);
    expect(needsFirstHop('adult', 'nest', false)).toBe(false);
  });

  it('gives each young-bird moment its own emoji bubble', () => {
    const emojis = Object.values(STAGE_JOY_EMOJI);
    expect(emojis).toHaveLength(3);
    expect(new Set(emojis).size).toBe(3);
    for (const e of emojis) expect(e.length).toBeGreaterThan(0);
  });
});

describe('v1.20 Care Bench acting helpers', () => {
  it('maps each Care Bench moment to its acting beat and length', () => {
    expect(benchActFor('before_treat')).toEqual({ kind: 'flinch', sec: BENCH_ACT.flinchSec });
    expect(benchActFor('after_treat')).toEqual({ kind: 'relaxed', sec: BENCH_ACT.relaxSec });
    expect(benchActFor('outcome')).toEqual({ kind: 'proud', sec: BENCH_ACT.proudSec });
  });

  it('keeps every bench beat short so the Care Bench never feels slow', () => {
    expect(BENCH_ACT.flinchSec).toBeLessThanOrEqual(0.8);
    expect(BENCH_ACT.relaxSec).toBeLessThanOrEqual(1.5);
    expect(BENCH_ACT.proudSec).toBeLessThanOrEqual(2);
    expect(BENCH_ACT.flinchSec).toBeLessThan(BENCH_ACT.relaxSec);
    expect(BENCH_ACT.relaxSec).toBeLessThan(BENCH_ACT.proudSec);
  });
});

describe('v1.21 adoption goodbye helpers', () => {
  it('gives the goodbye one full lap, a landing, a heart drop and a short hold', () => {
    const tl = adoptTimeline(false);
    expect(tl.landAt).toBeGreaterThanOrEqual(ADOPT_GOODBYE.riseSec + ADOPT_GOODBYE.loopSec);
    expect(tl.heartAt).toBeGreaterThan(tl.landAt);
    expect(tl.heartHit).toBeGreaterThan(tl.heartAt);
    expect(tl.end).toBeGreaterThan(tl.heartHit);
    expect(tl.end).toBeLessThanOrEqual(4);
    expect(ADOPT_GOODBYE.heartDropSec).toBeLessThan(1);
  });

  it('skips the lap for reduced motion and keeps the goodbye short', () => {
    const red = adoptTimeline(true);
    const full = adoptTimeline(false);
    expect(red.end).toBeLessThan(full.landAt);
    expect(red.end).toBeLessThanOrEqual(1.5);
    expect(red.landAt).toBeLessThan(red.heartAt);
    expect(red.heartHit).toBeLessThan(red.end);
  });

  it('flies one closed lap around the room, matching the starting angle and returning to it', () => {
    const ang0 = adoptStartAngle(2.0, 1.0);
    const start = adoptLoopPoint(ang0, 0);
    const end = adoptLoopPoint(ang0, 1);
    expect(end.x).toBeCloseTo(start.x, 5);
    expect(end.z).toBeCloseTo(start.z, 5);
    expect(end.y).toBeCloseTo(start.y, 5);
    // Mid lap stays inside the room ellipse.
    const mid = adoptLoopPoint(ang0, 0.5);
    expect(Math.abs(mid.x - ADOPT_GOODBYE.centerX)).toBeLessThanOrEqual(ADOPT_GOODBYE.radiusX + 0.01);
    expect(Math.abs(mid.z - ADOPT_GOODBYE.centerZ)).toBeLessThanOrEqual(ADOPT_GOODBYE.radiusZ + 0.01);
    expect(mid.y).toBeGreaterThanOrEqual(ADOPT_GOODBYE.flyY - 0.23);
    // Heading follows the tangent, so the bird turns all the way round the lap.
    const q1 = adoptLoopPoint(0, 0.25);
    const q3 = adoptLoopPoint(0, 0.75);
    expect(Math.abs(q1.yaw - q3.yaw)).toBeGreaterThan(1);
  });

  it('drops the heart from above the perched bird down onto the new owner picture', () => {
    const start = adoptHeartPoint(0);
    const end = adoptHeartPoint(1);
    expect(start.y).toBeCloseTo(ADOPT_GOODBYE.frameTopY + 0.6, 5);
    expect(start.y).toBeGreaterThan(end.y);
    expect(end.y).toBeGreaterThan(0.5);
    expect(end.y).toBeLessThan(ADOPT_GOODBYE.frameTopY);
    expect(end.x).toBeGreaterThan(ADOPT_GOODBYE.pictureX);
    expect(end.z).toBeGreaterThan(ADOPT_GOODBYE.pictureZ);
    // Mid drop is still between start and end, and out-of-range progress clamps.
    const mid = adoptHeartPoint(0.5);
    expect(mid.y).toBeLessThan(start.y);
    expect(mid.y).toBeGreaterThan(end.y);
    expect(adoptHeartPoint(-1).y).toBeCloseTo(start.y, 5);
    expect(adoptHeartPoint(2).y).toBeCloseTo(end.y, 5);
  });
});

describe('v1.22 release flight helpers', () => {
  it('gives the release a take-off, a short loop, a way out and a moment in the sky', () => {
    const tl = releaseTimeline(false);
    expect(tl.takeOffAt).toBeGreaterThan(0);
    expect(tl.loopAt).toBeGreaterThan(tl.takeOffAt);
    expect(tl.exitAt).toBeGreaterThan(tl.loopAt);
    expect(tl.skyFlightEnd).toBeGreaterThan(tl.exitAt);
    expect(tl.end).toBeGreaterThan(tl.skyFlightEnd);
    expect(tl.end).toBeLessThanOrEqual(4);
    expect(tl.skyFlightEnd - tl.exitAt).toBeCloseTo(RELEASE_FLIGHT.skySec, 5);
    expect(tl.end - tl.skyFlightEnd).toBeCloseTo(RELEASE_FLIGHT.skyFadeSec, 5);
  });

  it('skips the loop and shortens the sky moment for reduced motion', () => {
    const red = releaseTimeline(true);
    const full = releaseTimeline(false);
    expect(red.loopAt).toBe(red.takeOffAt);
    expect(red.end).toBeLessThan(full.exitAt);
    expect(red.end).toBeLessThanOrEqual(2);
    expect(red.skyFlightEnd).toBeGreaterThan(red.exitAt);
    expect(red.end).toBeGreaterThan(red.skyFlightEnd);
  });

  it('adds the pair stagger to the total wait only for a bonded pair', () => {
    expect(releaseFlightSeconds(false)).toBeCloseTo(releaseTimeline(false).end, 5);
    expect(releaseFlightSeconds(false, true)).toBeCloseTo(releaseTimeline(false).end + RELEASE_FLIGHT.pairStaggerSec, 5);
    expect(releaseFlightSeconds(true, true)).toBeCloseTo(releaseTimeline(true).end + RELEASE_FLIGHT.reducedPairStaggerSec, 5);
    expect(RELEASE_FLIGHT.pairStaggerSec).toBeLessThan(RELEASE_FLIGHT.loopSec + RELEASE_FLIGHT.exitSec);
  });

  it('flies one closed take-off loop above the room with a gentle bank', () => {
    const ang0 = releaseStartAngle(1.8, 1.4);
    const start = releaseLoopPoint(ang0, 0);
    const end = releaseLoopPoint(ang0, 1);
    expect(end.x).toBeCloseTo(start.x, 5);
    expect(end.y).toBeCloseTo(start.y, 5);
    expect(end.z).toBeCloseTo(start.z, 5);
    for (let k = 0; k <= 1.0001; k += 0.05) {
      const p = releaseLoopPoint(ang0, k);
      expect(Math.abs(p.x - RELEASE_FLIGHT.loopCenterX)).toBeLessThanOrEqual(RELEASE_FLIGHT.loopRadiusX + 0.01);
      expect(Math.abs(p.z - RELEASE_FLIGHT.loopCenterZ)).toBeLessThanOrEqual(RELEASE_FLIGHT.loopRadiusZ + 0.01);
      expect(p.y).toBeGreaterThan(1);
      expect(Math.abs(p.roll)).toBeLessThanOrEqual(RELEASE_FLIGHT.loopRoll + 0.001);
    }
    // The heading turns around the loop, so the bird comes back round to the window.
    const q1 = releaseLoopPoint(0, 0.25);
    const q3 = releaseLoopPoint(0, 0.75);
    expect(Math.abs(q1.yaw - q3.yaw)).toBeGreaterThan(1);
    // Out-of-range progress clamps smoothly at the loop ends.
    expect(releaseLoopPoint(ang0, 1.4).x).toBeCloseTo(end.x, 5);
    expect(releaseLoopPoint(ang0, -0.4).x).toBeCloseTo(start.x, 5);
  });

  it('crosses the sky view from left to right and shrinks into the distance', () => {
    const a = releaseSkyPoint(0, 0);
    const b = releaseSkyPoint(1, 0);
    expect(a.x).toBeLessThan(0);
    expect(b.x).toBeGreaterThan(0);
    expect(b.x - a.x).toBeCloseTo(RELEASE_FLIGHT.skyW * 0.82, 5);
    expect(b.scale).toBeLessThan(a.scale);
    expect(a.scale).toBeLessThanOrEqual(0.5);
    const mid = releaseSkyPoint(0.5, 0);
    expect(mid.y).toBeGreaterThan((a.y + b.y) / 2);
    // The second bird of a pair flies on its own lane so the two never overlap.
    expect(Math.abs(releaseSkyPoint(0.5, 1).y - mid.y)).toBeGreaterThan(0.2);
    // Every lane stays inside the sky panel, and out-of-range progress clamps.
    for (const lane of [0, 1, 2]) {
      for (let k = 0; k <= 1; k += 0.1) {
        const p = releaseSkyPoint(k, lane);
        expect(Math.abs(p.x)).toBeLessThanOrEqual(RELEASE_FLIGHT.skyW * 0.5);
        expect(Math.abs(p.y)).toBeLessThan(RELEASE_FLIGHT.skyH * 0.5);
      }
    }
    expect(releaseSkyPoint(-1, 0).x).toBeCloseTo(a.x, 5);
    expect(releaseSkyPoint(2, 0).x).toBeCloseTo(b.x, 5);
  });

  it('keeps feather sparkles frequent and the sky moment short', () => {
    expect(RELEASE_FLIGHT.featherEverySec).toBeGreaterThan(0);
    expect(RELEASE_FLIGHT.featherEverySec).toBeLessThanOrEqual(0.25);
    expect(RELEASE_FLIGHT.sparkleEverySec).toBeLessThanOrEqual(0.5);
    expect(RELEASE_FLIGHT.skySec).toBeLessThanOrEqual(1.5);
    expect(RELEASE_FLIGHT.skySec).toBeGreaterThan(0.8);
  });
});
