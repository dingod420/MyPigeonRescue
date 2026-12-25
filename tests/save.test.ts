import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { createInitialState } from '../src/state/factories';
import {
  CURRENT_SAVE_VERSION,
  backupRawSave,
  exportSaveCode,
  fnv1aHex,
  hasNewerLocalSave,
  importSaveCode,
  loadSave,
  migrateSave,
  saveToLocal,
} from '../src/state/save';
import { Store } from '../src/state/store';
import { MemoryStorage, freshSave, seededRng } from './helpers';

describe('save.ts — export / import and local storage', () => {
  it('round-trips export/import with birds, rooms, currencies and tokens intact', () => {
    const state = freshSave(1_700_000_000_000);
    state.rescuePoints = 777;
    state.goldenTokens = 42;
    state.level = 3;
    state.xp = 55;
    state.rooms.room_1.furniture.push({
      uid: 'pl_test', itemId: 'fleece_donut_bed', x: 6, y: 6, rotation: 90, trustedBirdIds: ['pebble'], noveltySec: 12,
    });
    state.releasedAlumni.push({ name: 'Crumb', morph: 'blue_bar', releasedAtMs: 1_700_000_000_000 });
    state.birds.push({
      ...state.birds[0],
      id: 'bird_test_1',
      name: 'Pickle',
      morph: 'checker',
      trust: 66,
      pos: [1, 0, 2],
    });

    const code = exportSaveCode(state);
    expect(code.startsWith(`${BALANCE.CODE_PREFIX}.`)).toBe(true);
    expect(code.split('.')).toHaveLength(3);
    expect(code.length).toBeGreaterThan(40);

    const result = importSaveCode(code, 1_700_000_100_000);
    expect(result.ok).toBe(true);
    const imported = result.state!;
    expect(imported.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(imported.rescuePoints).toBe(777);
    expect(imported.goldenTokens).toBe(42);
    expect(imported.level).toBe(3);
    expect(imported.xp).toBe(55);
    expect(imported.birds.map((b) => b.name)).toEqual(['Pebble', 'Pickle']);
    expect(imported.rooms.room_1.furniture.find((f) => f.uid === 'pl_test')?.rotation).toBe(90);
    expect(imported.releasedAlumni[0].name).toBe('Crumb');
  });

  it('rejects truncated, corrupted, empty and non-save strings cleanly', () => {
    const code = exportSaveCode(freshSave());
    const parts = code.split('.');
    const truncated = `${parts[0]}.${parts[1]}.${parts[2].slice(0, Math.floor(parts[2].length / 2))}`;
    for (const bad of ['', '   ', 'hello world', truncated, `${parts[0]}.00000000.${parts[2]}`, `WRONG.${parts[1]}.${parts[2]}`, `${code}.extra`]) {
      const res = importSaveCode(bad);
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
      expect(res.state).toBeUndefined();
    }
  });

  it('detects a flipped character in the compressed payload via checksum', () => {
    const code = exportSaveCode(freshSave());
    const [prefix, checksum, compressed] = code.split('.');
    const flipped = (compressed[4] === 'A' ? 'B' : 'A');
    const tampered = `${prefix}.${checksum}.${compressed.slice(0, 4)}${flipped}${compressed.slice(5)}`;
    const res = importSaveCode(tampered);
    expect(res.ok).toBe(false);
  });

  it('computes the documented FNV-1a checksum', () => {
    expect(fnv1aHex('hello')).toBe('4f9f2cab');
    expect(fnv1aHex('')).toBe('811c9dc5');
  });

  it('saves locally and loads a v1 save while keeping a rolling pre-migration backup', () => {
    const storage = new MemoryStorage();
    const state = freshSave();
    state.rescuePoints = 321;
    state.birds[0].name = 'Pebble';
    const raw = JSON.stringify(state);
    storage.setItem(BALANCE.SAVE_KEY, raw);

    const loaded = loadSave(1_700_000_000_000, storage);
    expect(loaded.fresh).toBe(false);
    expect(loaded.state.rescuePoints).toBe(321);
    expect(loaded.state.birds[0].name).toBe('Pebble');
    expect(loaded.state.saveVersion).toBe(2);
    // Rolling backup contains exactly what was on disk before migration/normalization.
    expect(storage.getItem(BALANCE.SAVE_BACKUP_KEY)).toBe(raw);

    const ok = saveToLocal(loaded.state, storage);
    expect(ok).toBe(true);
    expect(loadSave(Date.now(), storage).state.rescuePoints).toBe(321);
  });

  it('preserves a damaged primary save and restores the rolling backup when the primary file is unreadable', () => {
    const storage = new MemoryStorage();
    const good = freshSave(1_700_000_000_000);
    good.rescuePoints = 654;
    good.birds[0].name = 'Lucky';
    const goodRaw = JSON.stringify(good);
    storage.setItem(BALANCE.SAVE_BACKUP_KEY, goodRaw);
    storage.setItem(BALANCE.SAVE_KEY, '{not valid json');
    const loaded = loadSave(1_700_000_000_000, storage);
    expect(loaded.fresh).toBe(false);
    expect(loaded.restoredFromBackup).toBe(true);
    expect(loaded.corruptPreserved).toBe(true);
    expect(loaded.error).toContain('restored your backup save');
    expect(loaded.state.birds[0].name).toBe('Lucky');
    expect(loaded.state.rescuePoints).toBe(654);
    // The damaged primary raw is kept separately and the good backup is not overwritten.
    expect(storage.getItem(BALANCE.SAVE_CORRUPT_KEY)).toBe('{not valid json');
    expect(storage.getItem(BALANCE.SAVE_BACKUP_KEY)).toBe(goodRaw);
  });

  it('starts fresh with a clear message when a save is unreadable and no backup exists, without poisoning the backup slot', () => {
    const storage = new MemoryStorage();
    storage.setItem(BALANCE.SAVE_KEY, '{not valid json');
    const loaded = loadSave(1_700_000_000_000, storage);
    expect(loaded.fresh).toBe(true);
    expect(loaded.error).toBeTruthy();
    expect(loaded.state.birds.length).toBe(0); // empty-start fallback
    expect(loaded.state.freeWindowCutVouchers).toBe(1);
    expect(storage.getItem(BALANCE.SAVE_CORRUPT_KEY)).toBe('{not valid json');
    expect(storage.getItem(BALANCE.SAVE_BACKUP_KEY)).toBeNull();
  });

  it('leaves a save from a newer game version untouched and marks it protected', () => {
    const storage = new MemoryStorage();
    const raw = JSON.stringify({ ...freshSave(), saveVersion: CURRENT_SAVE_VERSION + 1 });
    const goodBackup = JSON.stringify(freshSave());
    storage.setItem(BALANCE.SAVE_KEY, raw);
    storage.setItem(BALANCE.SAVE_BACKUP_KEY, goodBackup);
    const loaded = loadSave(1_700_000_000_000, storage);
    expect(loaded.fresh).toBe(true);
    expect(loaded.newerSaveObserved).toBe(true);
    expect(loaded.error).toContain('newer version');
    expect(loaded.state.birds.length).toBe(0);
    expect(storage.getItem(BALANCE.SAVE_KEY)).toBe(raw);
    expect(storage.getItem(BALANCE.SAVE_BACKUP_KEY)).toBe(goodBackup);
    expect(storage.getItem(BALANCE.SAVE_CORRUPT_KEY)).toBeNull();
  });

  it('fills nested city, nest, crate and vet-return fields from older saves and clamps future timestamps', () => {
    const T = 1_700_000_000_000;
    const raw = JSON.parse(JSON.stringify(freshSave(T)));
    raw.city = { zoneId: 'park_plaza', carrier: 'oops', retryLedgeByBird: null, piles: [{ x: 1, z: 2 }] };
    raw.rooms.room_1.nests.push({ id: 'nest_old', eggState: 'incubating', parentAId: 'a', parentBId: 'b' });
    raw.rooms.room_1.nests.push({ broken: true });
    raw.pendingCrates = [{ id: 'crate_1', itemId: 'mystery_crate_small' }, { bad: true }];
    raw.pendingVetReturns = [{ id: 'bird_vet_1', name: 'Vetty', origin: 'wild' }, { broken: true }];
    raw.savedAtMs = T + 400 * 24 * 60 * 60 * 1000;
    const out = migrateSave(raw, 2, T);
    expect(out.savedAtMs).toBe(T);
    expect(out.city?.retryLedgeByBird).toEqual({});
    expect(Array.isArray(out.city?.carrier)).toBe(true);
    expect(out.city?.tripStamp).toBe(T);
    expect(out.city?.piles).toHaveLength(1);
    const nest = out.rooms.room_1.nests.find((n) => n.id === 'nest_old')!;
    expect(nest.roomId).toBe('room_1');
    expect(nest.twigs).toBe(0);
    expect(nest.activeSessionDone).toBe(false);
    expect(out.rooms.room_1.nests).toHaveLength(1);
    expect(out.pendingCrates).toHaveLength(1);
    expect(out.pendingCrates[0].roomId).toBe('room_1');
    expect(out.pendingVetReturns).toHaveLength(1);
    expect(out.pendingVetReturns[0].name).toBe('Vetty');
    expect(out.pendingVetReturns[0].sex === 'male' || out.pendingVetReturns[0].sex === 'female').toBe(true);
    expect(out.pendingVetReturns[0].treatmentStage).toBe(0);
  });

  it('tracks when another tab wrote a clearly newer save on disk', () => {
    const storage = new MemoryStorage();
    storage.setItem(BALANCE.SAVE_KEY, JSON.stringify({ ...freshSave(), savedAtMs: 1_700_000_100_000 }));
    expect(hasNewerLocalSave(storage, 1_700_000_000_000)).toBe(true);
    expect(hasNewerLocalSave(storage, 1_700_000_096_000)).toBe(false);
    storage.setItem(BALANCE.SAVE_KEY, 'broken');
    expect(hasNewerLocalSave(storage, 1)).toBe(false);
  });

  it('normalize fills missing newer fields without deleting birds or tokens', () => {
    const state = freshSave();
    state.goldenTokens = 99;
    state.birds.push({ ...state.birds[0], id: 'bird_x_1', name: 'Waffles' });
    const raw = JSON.parse(JSON.stringify(state));
    delete raw.pantry.sunflower_hearts;
    delete raw.pantry.pigeon_grit;
    delete raw.settings.muted;
    delete raw.drawHistory;
    const loaded = migrateSave(raw, 2, 1_700_000_000_000);
    expect(loaded.birds.map((b) => b.name)).toEqual(['Pebble', 'Waffles']);
    expect(loaded.goldenTokens).toBe(99);
    expect(loaded.pantry.sunflower_hearts).toBe(0);
    expect(loaded.pantry.pigeon_grit).toBe(0);
    expect(loaded.settings.muted).toBe(false);
    expect(Array.isArray(loaded.drawHistory)).toBe(true);
  });
});

describe('save.ts — forward migrations (v1 -> v2 -> v3)', () => {
  it('migrates a v1 save to v2 without losing birds, names, rooms or tokens', () => {
    const v1 = freshSave();
    v1.rescuePoints = 905;
    v1.goldenTokens = 60;
    v1.rooms.room_1.bowls[0].fill = 0.42;
    v1.birds.push({ ...v1.birds[0], id: 'bird_v1_7', name: 'Toast', trust: 54 });
    const raw = JSON.parse(JSON.stringify(v1));
    raw.saveVersion = 1;
    delete raw.pantry.sunflower_hearts;
    delete raw.pantry.pigeon_grit;
    delete raw.pendingVetReturns;
    delete raw.unlockedFieldGuideIds;
    delete raw.unlockedCityZones;
    delete raw.wave2SchemaReady;

    const v2 = migrateSave(raw, 2, 1_700_000_000_000);
    expect(v2.saveVersion).toBe(2);
    expect(v2.birds.map((b) => b.name)).toEqual(['Pebble', 'Toast']);
    expect(v2.birds.find((b) => b.name === 'Toast')?.trust).toBe(54);
    expect(v2.rescuePoints).toBe(905);
    expect(v2.goldenTokens).toBe(60);
    expect(v2.rooms.room_1.bowls[0].fill).toBeCloseTo(0.42, 3);
    expect(v2.pantry.sunflower_hearts).toBe(0);
    expect(v2.pantry.pigeon_grit).toBe(0);
    expect((v2 as any).wave2SchemaReady).toBe(true);
  });

  it('chains v1 -> v3 and creates aviary_1 defaults safely', () => {
    const raw = JSON.parse(JSON.stringify(freshSave()));
    delete raw.rooms.aviary_1;
    raw.aviaryUnlocked = undefined;
    const v3 = migrateSave(raw, 3, 1_700_000_000_000);
    expect(v3.saveVersion).toBe(3);
    expect(v3.rooms.aviary_1).toBeTruthy();
    expect(v3.aviaryUnlocked).toBe(false);
    expect(v3.birds[0].name).toBe('Pebble');
    expect((v3 as any).wave3SchemaReady).toBe(true);
  });

  it('refuses to load a save from a newer schema than the build supports', () => {
    const raw = JSON.parse(JSON.stringify(freshSave()));
    raw.saveVersion = 9;
    expect(() => migrateSave(raw, 1)).toThrow(/newer/);
    const res = importSaveCode(exportSaveCode({ ...freshSave(), saveVersion: 9 }));
    expect(res.ok).toBe(false);
  });

  it('keeps the rolling pre-migration backup exact', () => {
    const storage = new MemoryStorage();
    const raw = JSON.stringify({ ...freshSave(), rescuePoints: 444 });
    backupRawSave(raw, storage);
    expect(storage.getItem(BALANCE.SAVE_BACKUP_KEY)).toBe(raw);
  });

  it('initial state is on saveVersion 2 for Wave 2', () => {
    expect(createInitialState(0).saveVersion).toBe(2);
    expect(CURRENT_SAVE_VERSION).toBe(2);
  });
});

describe('v1.28 save recovery, backup restore and two-tab guard', () => {
  const T = 1_700_000_000_000;

  it('a Store auto-restores the backup on a damaged primary save and shows a warning; the next save repairs the primary', () => {
    const storage = new MemoryStorage();
    const good = freshSave(T);
    good.birds[0].name = 'Lucky';
    storage.setItem(BALANCE.SAVE_BACKUP_KEY, JSON.stringify(good));
    storage.setItem(BALANCE.SAVE_KEY, '{broken');
    const store = new Store({ storage, rng: seededRng(1), now: () => T });
    expect(store.state.birds[0].name).toBe('Lucky');
    expect(store.restoredFromBackup).toBe(true);
    expect(store.loadWarning).toContain('backup');
    expect(store.saveNow()).toBe(true);
    expect(JSON.parse(storage.getItem(BALANCE.SAVE_KEY)!).birds[0].name).toBe('Lucky');
    expect(storage.getItem(BALANCE.SAVE_CORRUPT_KEY)).toBe('{broken');
  });

  it('protects a save from a newer game version: saving and backup restore are refused, the primary raw is untouched', () => {
    const storage = new MemoryStorage();
    const newerRaw = JSON.stringify({ ...freshSave(T), saveVersion: CURRENT_SAVE_VERSION + 1, rescuePoints: 999 });
    storage.setItem(BALANCE.SAVE_KEY, newerRaw);
    storage.setItem(BALANCE.SAVE_BACKUP_KEY, JSON.stringify(freshSave(T)));
    const store = new Store({ storage, rng: seededRng(1), now: () => T });
    expect(store.newerSaveObserved).toBe(true);
    expect(store.loadWarning).toContain('newer version');
    expect(store.saveNow()).toBe(false);
    expect(storage.getItem(BALANCE.SAVE_KEY)).toBe(newerRaw);
    expect(store.restoreBackupSave().ok).toBe(false);
    expect(storage.getItem(BALANCE.SAVE_KEY)).toBe(newerRaw);
    expect(store.adoptCloudSave(freshSave(T), T)).toBe(false);
  });

  it('a stale tab stops saving when another tab wrote a clearly newer save, so it cannot clobber it', () => {
    const storage = new MemoryStorage();
    let now = T;
    const tabA = new Store({ storage, rng: seededRng(11), now: () => now });
    tabA.qaAddBird({ name: 'Mine' });
    expect(tabA.saveNow()).toBe(true);
    now = T + 8000;
    const tabB = new Store({ storage, rng: seededRng(12), now: () => now });
    expect(tabB.state.birds[0].name).toBe('Mine');
    tabB.state.birds[0].name = 'From tab B';
    expect(tabB.saveNow()).toBe(true);
    const afterB = storage.getItem(BALANCE.SAVE_KEY)!;
    expect(afterB).toContain('From tab B');
    now = T + 30_000;
    tabA.state.birds[0].name = 'Stale tab A';
    expect(tabA.saveNow()).toBe(false);
    expect(storage.getItem(BALANCE.SAVE_KEY)).toBe(afterB);
    expect(JSON.parse(afterB).birds[0].name).toBe('From tab B');
  });

  it('restores the backup on request and makes it the new primary save', () => {
    const storage = new MemoryStorage();
    const store = new Store({ storage, rng: seededRng(13), now: () => T });
    store.qaAddBird({ name: 'Current' });
    expect(store.saveNow()).toBe(true);
    // A second load normally creates the backup; simulate a good older backup copy.
    const backup = JSON.parse(JSON.stringify(store.state));
    backup.birds[0].name = 'Backup Bird';
    storage.setItem(BALANCE.SAVE_BACKUP_KEY, JSON.stringify(backup));
    expect(store.hasBackupSave()).toBe(true);
    const res = store.restoreBackupSave();
    expect(res.ok).toBe(true);
    expect(store.state.birds[0].name).toBe('Backup Bird');
    expect(JSON.parse(storage.getItem(BALANCE.SAVE_KEY)!).birds[0].name).toBe('Backup Bird');
    const fresh = new Store({ storage, rng: seededRng(14), now: () => T + 1000 });
    expect(fresh.state.birds[0].name).toBe('Backup Bird');
    expect(fresh.restoreBackupSave().ok).toBe(true);
  });

  it('a fresh Store with no backup reports restore unavailable', () => {
    const store = new Store({ storage: new MemoryStorage(), rng: seededRng(15), now: () => T });
    expect(store.hasBackupSave()).toBe(false);
    const res = store.restoreBackupSave();
    expect(res.ok).toBe(false);
    expect(res.error).toContain('No backup save');
  });

  it('reading the export code does not change the save timestamp', () => {
    const store = new Store({ storage: new MemoryStorage(), rng: seededRng(16), now: () => T });
    store.qaAddBird({ name: 'Pure' });
    expect(store.saveNow()).toBe(true);
    const before = store.state.savedAtMs;
    const code = store.exportCode();
    expect(store.state.savedAtMs).toBe(before);
    expect(importSaveCode(code, T + 1000).ok).toBe(true);
  });
});
