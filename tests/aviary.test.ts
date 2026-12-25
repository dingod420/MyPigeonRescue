import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { canBirdFly } from '../src/data/ailments';
import { createAviaryState } from '../src/state/factories';
import { normalizeState } from '../src/state/save';
import type { Pigeon, SaveState } from '../src/state/types';
import { canMoveBirdToRoom, moveBirdToRoom } from '../src/systems/genetics';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

function aviaryStore() {
  const h = makeStore(77, T);
  h.store.state.rescuePoints = BALANCE.SHOP.aviary;
  return h;
}

function binQty(save: SaveState, itemId: string): number {
  return save.toyBin.find((t) => t.itemId === itemId)?.qty ?? 0;
}

function placeStarterBowls(save: SaveState): void {
  const room = save.rooms.aviary_1;
  room.bowls.push(
    { id: 'av_seed', kind: 'seed', x: 2, y: 7, fill: 1, flagged: false, sanitizeStep: 0, isBath: false },
    { id: 'av_water', kind: 'water', x: 6, y: 7, fill: 1, flagged: false, sanitizeStep: 0, isBath: false },
  );
}

describe('Wave 3 — Outdoor Aviary unlock', () => {
  it('starts locked and refuses entry until it is bought', () => {
    const { store } = makeStore(77, T);
    expect(store.state.aviaryUnlocked).toBe(false);
    const r = store.setActiveRoom('aviary_1');
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/locked/i);
    expect(store.state.activeRoomId).toBe('room_1');
  });

  it('needs 1800 RP, then unlocks the room and adds free starter bowls to the Toy Bin', () => {
    const { store } = makeStore(77, T);
    expect(BALANCE.SHOP.aviary).toBe(1800);
    store.state.rescuePoints = BALANCE.SHOP.aviary - 1;
    expect(store.unlockAviary().ok).toBe(false);
    expect(store.state.aviaryUnlocked).toBe(false);

    store.state.rescuePoints = BALANCE.SHOP.aviary + 50;
    const seedBefore = binQty(store.state, 'seed_bowl');
    const waterBefore = binQty(store.state, 'water_bowl');
    expect(store.unlockAviary().ok).toBe(true);
    expect(store.state.aviaryUnlocked).toBe(true);
    expect(store.state.rescuePoints).toBe(50);
    expect(store.state.rooms.aviary_1).toBeTruthy();
    expect(store.state.rooms.aviary_1.floorTheme).toBe('sage');
    expect(binQty(store.state, 'seed_bowl')).toBe(seedBefore + 1);
    expect(binQty(store.state, 'water_bowl')).toBe(waterBefore + 1);
    // Cannot buy it twice.
    expect(store.unlockAviary().ok).toBe(false);
  });

  it('allows entering the aviary after unlock and going back to Room 1', () => {
    const { store } = aviaryStore();
    expect(store.unlockAviary().ok).toBe(true);
    expect(store.setActiveRoom('aviary_1').ok).toBe(true);
    expect(store.state.activeRoomId).toBe('aviary_1');
    expect(store.setActiveRoom('room_1').ok).toBe(true);
    expect(store.state.activeRoomId).toBe('room_1');
  });

  it('createAviaryState is a real room with sage themes and no windows or bowls', () => {
    const room = createAviaryState();
    expect(room.id).toBe('aviary_1');
    expect(room.name).toBe('Outdoor Aviary');
    expect(room.floorTheme).toBe('sage');
    expect(room.wallTheme).toBe('sage');
    expect(room.bowls).toEqual([]);
    expect(room.windows).toEqual([]);
  });
});

describe('Wave 3 — Outdoor Aviary move rules', () => {
  function readyBird(store: ReturnType<typeof makeStore>['store']) {
    const pebble = store.state.birds.find((b) => b.id === 'pebble')!;
    pebble.lifeStage = 'adult';
    pebble.health = 100;
    pebble.ailment = 'none';
    pebble.pendingTriage = false;
    pebble.isContagious = false;
    pebble.treatmentStage = 0;
    pebble.healCompleteAtMs = null;
    pebble.wrapStyleId = null;
    pebble.hasPermanentDisability = false;
    pebble.roomId = 'room_1';
    pebble.homeRoomId = 'room_1';
    return pebble;
  }

  it('refuses the aviary while locked, then refuses without bowls, then accepts a healthy adult', () => {
    const { store } = aviaryStore();
    const pebble = readyBird(store);
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').reason).toMatch(/not unlocked/i);

    store.unlockAviary();
    const noBowls = canMoveBirdToRoom(store.state, pebble.id, 'aviary_1');
    expect(noBowls.ok).toBe(false);
    expect(noBowls.reason).toMatch(/bowl/i);

    placeStarterBowls(store.state);
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').ok).toBe(true);
    const res = store.moveBird(pebble.id, 'aviary_1');
    expect(res.ok).toBe(true);
    expect(store.state.birds.find((b) => b.id === pebble.id)!.roomId).toBe('aviary_1');
  });

  it('refuses squab, fledglings, sick, in-treatment, wrapped and post-heal birds', () => {
    const { store } = aviaryStore();
    store.unlockAviary();
    placeStarterBowls(store.state);
    const pebble = readyBird(store);

    pebble.lifeStage = 'squab';
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').ok).toBe(false);
    pebble.lifeStage = 'fledgling';
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').reason).toMatch(/adult/i);
    pebble.lifeStage = 'adult';

    pebble.health = 80;
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').ok).toBe(false);
    pebble.health = 100;

    pebble.ailment = 'canker';
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').reason).toMatch(/healthy/i);
    pebble.ailment = 'none';

    pebble.treatmentStage = 1;
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').ok).toBe(false);
    pebble.treatmentStage = 0;

    pebble.healCompleteAtMs = T + 60_000;
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').ok).toBe(false);
    pebble.healCompleteAtMs = null;

    pebble.wrapStyleId = 'figure8';
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').ok).toBe(false);
    pebble.wrapStyleId = null;

    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').ok).toBe(true);
  });

  it('lets a healthy adult with a permanent disability move in, and keeps the parent lock', () => {
    const { store } = aviaryStore();
    store.unlockAviary();
    placeStarterBowls(store.state);
    const pebble = readyBird(store);
    pebble.hasPermanentDisability = true;
    expect(canMoveBirdToRoom(store.state, pebble.id, 'aviary_1').ok).toBe(true);

    const other = store.qaAddBird({ name: 'Biscuit', roomId: 'room_1' });
    other.lifeStage = 'adult';
    other.health = 100;
    other.ailment = 'none';
    store.state.rooms.room_1.nests.push({
      id: 'nest_av', x: 1, y: 1, eggState: 'squab', parentAId: other.id, parentBId: null, progress: 0, hatchAtMs: 0,
    } as any);
    const locked = canMoveBirdToRoom(store.state, other.id, 'aviary_1');
    expect(locked.ok).toBe(false);
    expect(locked.reason).toBe(BALANCE.GENETICS.parentLockMessage);
  });

  it('moveBirdToRoom is a no-op for refused birds', () => {
    const { store } = aviaryStore();
    const pebble = readyBird(store);
    const res = moveBirdToRoom(store.state, pebble.id, 'aviary_1');
    expect(res.ok).toBe(false);
    expect(store.state.birds.find((b) => b.id === pebble.id)!.roomId).toBe('room_1');
  });
});

describe('Wave 3 — who can fly (ailment-based)', () => {
  const make = (o: Partial<Pigeon>): Pigeon => ({
    lifeStage: 'adult', ailment: 'none', wrapStyleId: null, hasPermanentDisability: false, disabilityType: undefined, ...o,
  }) as Pigeon;

  it('lets a healthy grown bird fly, but not squab or fledglings', () => {
    expect(canBirdFly(make({}))).toBe(true);
    expect(canBirdFly(make({ lifeStage: 'squab' }))).toBe(false);
    expect(canBirdFly(make({ lifeStage: 'fledgling' }))).toBe(false);
  });

  it('grounds a broken wing, illnesses and foot or leg injuries', () => {
    const grounded: Pigeon['ailment'][] = [
      'wing_injury', 'leg_injury', 'stringfoot', 'canker', 'coccidiosis', 'sour_crop',
      'respiratory_infection', 'respiratory_fluffed', 'pmv_wobble', 'puncture_vet',
    ];
    for (const ailment of grounded) expect(canBirdFly(make({ ailment })), ailment).toBe(false);
  });

  it('still lets a bird fly when the ailment does not stop flight', () => {
    const able: Pigeon['ailment'][] = ['none', 'banded_lost', 'open_wound', 'feather_mites'];
    for (const ailment of able) expect(canBirdFly(make({ ailment })), ailment).toBe(true);
  });

  it('blocks flight with a bandage, wing droop or wobble, but not with a mild limp or stub toe', () => {
    expect(canBirdFly(make({ wrapStyleId: 'figure8' }))).toBe(false);
    expect(canBirdFly(make({ hasPermanentDisability: true, disabilityType: 'wing_droop' }))).toBe(false);
    expect(canBirdFly(make({ hasPermanentDisability: true, disabilityType: 'wobble' }))).toBe(false);
    expect(canBirdFly(make({ hasPermanentDisability: true, disabilityType: 'mild_limp' }))).toBe(true);
    expect(canBirdFly(make({ hasPermanentDisability: true, disabilityType: 'stub_toe' }))).toBe(true);
  });
});

describe('Wave 3 — Outdoor Aviary save round-trip', () => {
  it('keeps activeRoomId aviary_1 and the unlock flag through normalization', () => {
    const { store } = aviaryStore();
    store.unlockAviary();
    store.setActiveRoom('aviary_1');
    const raw: any = JSON.parse(JSON.stringify(store.state));
    const out = normalizeState(raw, T);
    expect(out.aviaryUnlocked).toBe(true);
    expect(out.activeRoomId).toBe('aviary_1');
    expect(out.rooms.aviary_1.floorTheme).toBe('sage');
  });

  it('falls back to room_1 when the save says aviary_1 but the aviary is locked', () => {
    const { store } = makeStore(77, T);
    const raw: any = JSON.parse(JSON.stringify(store.state));
    raw.activeRoomId = 'aviary_1';
    raw.aviaryUnlocked = false;
    const out = normalizeState(raw, T);
    expect(out.activeRoomId).toBe('room_1');
  });
});
