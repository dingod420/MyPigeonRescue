import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_DEFS } from '../src/systems/draws';
import { normalizeState } from '../src/state/save';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

describe('v1.11 player achievements, XP and wall trophies', () => {
  it('defines badges and trophies with unique ids and positive XP rewards', () => {
    const ids = ACHIEVEMENT_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const def of ACHIEVEMENT_DEFS) {
      expect(def.xp).toBeGreaterThan(0);
      expect(['badge', 'trophy']).toContain(def.kind);
      expect(def.target).toBeGreaterThan(0);
    }
    expect(ACHIEVEMENT_DEFS.filter((d) => d.kind === 'trophy').length).toBeGreaterThanOrEqual(4);
  });

  it('grants XP once when an achievement unlocks', () => {
    const { store, clock } = makeStore(3, T);
    store.tick(clock.nowMs); // first tick settles the daily check-in before we measure
    clock.advance(1000);
    store.tick(clock.nowMs);

    const xpBefore = store.state.xp;
    const lvlBefore = store.state.level;
    store.state.totalReleases = 1;
    store.tick(clock.nowMs + 1000);

    const def = ACHIEVEMENT_DEFS.find((d) => d.id === 'first_release')!;
    expect(store.state.achievements.first_release?.claimed).toBe(true);
    // If no level-up happened, the delta is exactly the award XP.
    if (store.state.level === lvlBefore) expect(store.state.xp - xpBefore).toBe(def.xp);
    expect(store.state.xp).toBeGreaterThanOrEqual(xpBefore);

    // A second tick must not grant the same award XP again.
    const xpAfterUnlock = store.state.xp;
    const lvlAfterUnlock = store.state.level;
    store.tick(clock.nowMs + 2000);
    if (store.state.level === lvlAfterUnlock) expect(store.state.xp).toBe(xpAfterUnlock);
  });

  it('tracks new petting, Coo of the Day and golden feather counters', () => {
    const { store, clock } = makeStore(11, T);
    store.tick(clock.nowMs);
    const pebble = store.state.birds[0];

    const xpBefore = store.state.xp;
    const lvlBefore = store.state.level;
    const pet = store.petBird(pebble.id);
    expect(pet.ok).toBe(true);
    expect(store.state.achievements.first_pet?.progress).toBe(1);
    // Only one bird lives here, so Pebble is the Coo of the Day star.
    if (pet.coo) expect(store.state.achievements.coo_pet?.progress).toBe(1);

    const xpAfterPet = store.state.xp;
    const lvlAfterPet = store.state.level;
    clock.advance(1000);
    store.tick(clock.nowMs);
    expect(store.state.achievements.first_pet?.claimed).toBe(true);
    if (pet.coo) expect(store.state.achievements.coo_pet?.claimed).toBe(true);
    // Award XP is granted by the next tick (the pet itself also pays a small task XP).
    if (store.state.level === lvlAfterPet) {
      const awardXp = store.state.xp - xpAfterPet;
      expect(awardXp).toBeGreaterThanOrEqual(pet.coo ? 25 : 10);
    }
    if (store.state.level === lvlBefore) expect(xpBefore).toBeLessThanOrEqual(store.state.xp);

    // Catch the golden feather on three different days to earn Feather Finder.
    for (let d = 0; d < 3; d++) {
      clock.advance(DAY);
      store.tick(clock.nowMs);
      const res = store.claimGoldenFeather();
      expect(res.ok).toBe(true);
    }
    clock.advance(1000);
    store.tick(clock.nowMs);
    expect(store.state.achievements.golden_feather?.claimed).toBe(true);
  });

  it('hangs and takes down earned trophies on free Rescue Room wall tiles only', () => {
    const { store, clock } = makeStore(5, T);
    store.tick(clock.nowMs);
    store.state.totalReleases = 10;
    clock.advance(1000);
    store.tick(clock.nowMs);
    const def = ACHIEVEMENT_DEFS.find((d) => d.id === 'releases_10')!;
    expect(def.kind).toBe('trophy');
    expect(store.state.achievements.releases_10?.claimed).toBe(true);

    // Unearned awards cannot hang.
    expect(store.hangTrophy('first_hatch', 'back', 2, 2).ok).toBe(false);

    // Wall fixture (Care Bench corner) and windows block the tile.
    expect(store.hangTrophy('releases_10', 'back', 0, 0).ok).toBe(false);
    expect(store.hangTrophy('releases_10', 'back', 4, 1).ok).toBe(false); // window in the test fixture
    expect(store.hangTrophy('releases_10', 'back', 10, 0).ok).toBe(false);
    expect(store.hangTrophy('releases_10', 'back', 2, 3).ok).toBe(false);

    // Free tile on the back wall works.
    const hang = store.hangTrophy('releases_10', 'back', 2, 2);
    expect(hang.ok).toBe(true);
    expect(store.activeRoom.wallTrophies).toHaveLength(1);
    const uid = store.activeRoom.wallTrophies[0].uid;
    expect(store.activeRoom.wallTrophies[0]).toMatchObject({ achievementId: 'releases_10', wall: 'back', col: 2, row: 2 });
    expect(store.hungTrophy('releases_10')?.roomId).toBe('room_1');

    // One copy per save: cannot hang the same trophy twice in this room or another room.
    expect(store.hangTrophy('releases_10', 'left', 5, 2).ok).toBe(false);
    store.state.activeRoomId = 'room_2';
    const otherRoom = store.hangTrophy('releases_10', 'back', 2, 2);
    expect(otherRoom.ok).toBe(false);
    expect(otherRoom.error).toContain('Rescue Room 1');

    // Aviary walls are screen mesh: trophies cannot hang there.
    store.state.activeRoomId = 'aviary_1';
    const aviary = store.hangTrophy('releases_10', 'back', 2, 2);
    expect(aviary.ok).toBe(false);
    store.state.activeRoomId = 'room_1';

    // Take down, then hang again on the left wall.
    const down = store.takeDownTrophy(uid);
    expect(down.ok).toBe(true);
    expect(down.achievementId).toBe('releases_10');
    expect(store.activeRoom.wallTrophies).toHaveLength(0);
    expect(store.takeDownTrophy(uid).ok).toBe(false);
    expect(store.hangTrophy('releases_10', 'left', 5, 2).ok).toBe(true);
    expect(store.activeRoom.wallTrophies[0]).toMatchObject({ wall: 'left', col: 5, row: 2 });
  });

  it('normalizes wall trophies in old and damaged saves', () => {
    const { store, clock } = makeStore(9, T);
    store.tick(clock.nowMs);
    store.state.totalReleases = 10;
    clock.advance(1000);
    store.tick(clock.nowMs);
    expect(store.hangTrophy('releases_10', 'back', 2, 2).ok).toBe(true);

    const raw = JSON.parse(JSON.stringify(store.state));
    // Old save: room_1 has no wallTrophies field at all.
    delete raw.rooms.room_1.wallTrophies;
    // Damaged room_2: one valid entry, one junk entry, one bad wall side, one out-of-range row, one duplicate uid.
    raw.rooms.room_2.wallTrophies = [
      { uid: 'tr_77', achievementId: 'first_release', wall: 'left', col: 3, row: 1 },
      { uid: 'tr_78', achievementId: 'first_release', wall: 'ceiling', col: 1, row: 1 },
      { uid: 'tr_77', achievementId: 'first_release', wall: 'back', col: 1, row: 1 },
      null,
      { uid: 'tr_79', achievementId: 'first_release', wall: 'back', col: 99, row: 9 },
      { uid: 5, achievementId: 'first_release', wall: 'back', col: 1, row: 1 },
    ];
    const out = normalizeState(raw, T);
    expect(out.rooms.room_1.wallTrophies).toEqual([]);
    expect(out.rooms.room_2.wallTrophies).toEqual([
      { uid: 'tr_77', achievementId: 'first_release', wall: 'left', col: 3, row: 1 },
      { uid: 'tr_79', achievementId: 'first_release', wall: 'back', col: 9, row: 2 },
    ]);
    // All three room factories start with an empty trophy wall.
    expect(out.rooms.aviary_1.wallTrophies).toEqual([]);
  });
});
