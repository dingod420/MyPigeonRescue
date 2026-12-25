import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { createPebble } from '../src/state/factories';
import { CURRENT_SAVE_VERSION } from '../src/state/save';
import { Store } from '../src/state/store';
import type { SaveState } from '../src/state/types';
import {
  CLOUD_SYNC_KEY,
  createCloudSave,
  cloudDisplayName,
  hasSaveProgress,
  oauthErrorFromUrl,
  pickSaveSync,
  readCloudConfig,
  readCloudSaveRow,
  readSyncMark,
  writeSyncMark,
  type CloudClientLike,
  type CloudStatus,
} from '../src/systems/cloudSave';
import { emptySave, freshSave, MemoryStorage, seededRng } from './helpers';

const T = 1_700_000_000_000;
const KEY = 'sb_publishable_abcdefghijklmnopqrstuvwxyz';

describe('v1.23 cloud save helpers', () => {
  it('reads the Supabase config only when both URL and public key are valid', () => {
    expect(readCloudConfig(undefined)).toBeNull();
    expect(readCloudConfig({})).toBeNull();
    expect(readCloudConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_ANON_KEY: 'short' })).toBeNull();
    expect(readCloudConfig({ VITE_SUPABASE_URL: 'http://abc.supabase.co', VITE_SUPABASE_ANON_KEY: KEY })).toBeNull();
    expect(readCloudConfig({ VITE_SUPABASE_URL: 'not a url', VITE_SUPABASE_ANON_KEY: KEY })).toBeNull();
    expect(readCloudConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co/', VITE_SUPABASE_ANON_KEY: KEY }))
      .toEqual({ url: 'https://abc.supabase.co', anonKey: KEY });
    // The newer publishable key name works too.
    expect(readCloudConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: KEY }))
      .toEqual({ url: 'https://abc.supabase.co', anonKey: KEY });
  });

  it('shows the Facebook name when shared, then the email, then nothing', () => {
    expect(cloudDisplayName({ email: 'player@example.com', user_metadata: { full_name: 'Pigeon Pal' } })).toBe('Pigeon Pal');
    expect(cloudDisplayName({ email: 'player@example.com', user_metadata: { name: '  Pal  ' } })).toBe('Pal');
    expect(cloudDisplayName({ email: 'player@example.com', user_metadata: {} })).toBe('player@example.com');
    expect(cloudDisplayName({ email: null, user_metadata: {} })).toBeNull();
    expect(cloudDisplayName(null)).toBeNull();
  });

  it('reads the OAuth error from the return URL and ignores normal URLs', () => {
    expect(oauthErrorFromUrl(undefined)).toBeNull();
    expect(oauthErrorFromUrl('https://game.example/')).toBeNull();
    expect(oauthErrorFromUrl('https://game.example/?code=abc')).toBeNull();
    expect(oauthErrorFromUrl('https://game.example/#error=access_denied&error_description=User+denied+access')).toBe('User denied access');
    expect(oauthErrorFromUrl('https://game.example/?error=access_denied&error_code=access_denied')).toBe('access_denied');
    expect(oauthErrorFromUrl('not a url')).toBeNull();
  });

  it('counts a save as real progress only after a rescue, level, unlock or album entry', () => {
    expect(hasSaveProgress(emptySave(T))).toBe(false);
    // Onboarding taps alone do not count, so a just-reset game never overwrites a cloud sanctuary.
    const tapped = emptySave(T);
    tapped.onboardingStep = 3;
    expect(hasSaveProgress(tapped)).toBe(false);
    const withBird = emptySave(T);
    withBird.birds = [createPebble()];
    expect(hasSaveProgress(withBird)).toBe(true);
    const levelled = emptySave(T);
    levelled.xp = 12;
    expect(hasSaveProgress(levelled)).toBe(true);
    const unlocked = emptySave(T);
    unlocked.room2Unlocked = true;
    expect(hasSaveProgress(unlocked)).toBe(true);
    const album = emptySave(T);
    album.flockAlbum = [{ id: 'pebble', name: 'Pebble', morph: 'blue_bar', attitude: 'chill', firstCaredAtMs: T, milestones: [] }];
    expect(hasSaveProgress(album)).toBe(true);
  });

  it('never uploads a fresh game over an existing account save', () => {
    // No cloud yet: wait for real progress, then upload.
    expect(pickSaveSync({ hasCloud: false, cloudSavedAtMs: 0, localSavedAtMs: T, localHasProgress: false, lastSyncedCloudAtMs: 0 })).toBe('none');
    expect(pickSaveSync({ hasCloud: false, cloudSavedAtMs: 0, localSavedAtMs: T, localHasProgress: true, lastSyncedCloudAtMs: 0 })).toBe('upload');
    // Cloud exists, local is new/reset: the account save wins.
    expect(pickSaveSync({ hasCloud: true, cloudSavedAtMs: T - 86_400_000, localSavedAtMs: T, localHasProgress: false, lastSyncedCloudAtMs: 0 })).toBe('download');
    // First sync on this device with real local play: the account save still wins until this device has synced once.
    expect(pickSaveSync({ hasCloud: true, cloudSavedAtMs: T - 86_400_000, localSavedAtMs: T, localHasProgress: true, lastSyncedCloudAtMs: 0 })).toBe('download');
  });

  it('uploads new local play when the cloud did not change, and lets the newer save win after another device saves', () => {
    // Synced before, cloud unchanged, local autosave is newer: upload.
    expect(pickSaveSync({ hasCloud: true, cloudSavedAtMs: T, localSavedAtMs: T + 20_000, localHasProgress: true, lastSyncedCloudAtMs: T })).toBe('upload');
    // Synced before, cloud unchanged, local within the slack margin: nothing to do.
    expect(pickSaveSync({ hasCloud: true, cloudSavedAtMs: T, localSavedAtMs: T + 1_000, localHasProgress: true, lastSyncedCloudAtMs: T })).toBe('none');
    // Another device saved something newer: download.
    expect(pickSaveSync({ hasCloud: true, cloudSavedAtMs: T + 60_000, localSavedAtMs: T, localHasProgress: true, lastSyncedCloudAtMs: T })).toBe('download');
    // Another device saved, but this device played even later: upload.
    expect(pickSaveSync({ hasCloud: true, cloudSavedAtMs: T + 60_000, localSavedAtMs: T + 120_000, localHasProgress: true, lastSyncedCloudAtMs: T })).toBe('upload');
    // A big clock gap on another device never lets a no-progress local save win.
    expect(pickSaveSync({ hasCloud: true, cloudSavedAtMs: T, localSavedAtMs: T + 999_999, localHasProgress: false, lastSyncedCloudAtMs: T })).toBe('download');
  });

  it('reads valid cloud rows and rejects damaged or newer-version rows', () => {
    const save = freshSave(T);
    save.xp = 77;
    save.savedAtMs = T + 5000;
    const snap = readCloudSaveRow({ save, saved_at_ms: T + 5000 }, T);
    expect(snap).not.toBeNull();
    expect(snap!.savedAtMs).toBe(T + 5000);
    expect(snap!.state.xp).toBe(77);
    expect(snap!.state.birds[0]?.name).toBe('Pebble');
    // Damaged rows.
    expect(readCloudSaveRow(null, T)).toBeNull();
    expect(readCloudSaveRow({}, T)).toBeNull();
    expect(readCloudSaveRow({ save, saved_at_ms: 0 }, T)).toBeNull();
    expect(readCloudSaveRow({ save: { birds: 'nope' }, saved_at_ms: T }, T)).toBeNull();
    // A save from a newer game version is never read or overwritten.
    expect(readCloudSaveRow({ save: { ...save, saveVersion: CURRENT_SAVE_VERSION + 1 }, saved_at_ms: T }, T)).toBeNull();
  });

  it('keeps a separate sync mark per account', () => {
    const storage = new MemoryStorage();
    expect(readSyncMark(storage, 'user-a')).toBe(0);
    writeSyncMark(storage, { userId: 'user-a', cloudSavedAtMs: T });
    expect(readSyncMark(storage, 'user-a')).toBe(T);
    expect(readSyncMark(storage, 'user-b')).toBe(0);
    storage.setItem(CLOUD_SYNC_KEY, 'not json');
    expect(readSyncMark(storage, 'user-a')).toBe(0);
    expect(readSyncMark(undefined, 'user-a')).toBe(0);
  });
});

describe('v1.23 store cloud restore and save hook', () => {
  it('replaces a fresh local game with the account save and writes it locally without bumping the cloud time', () => {
    const storage = new MemoryStorage();
    const store = new Store({ storage, rng: seededRng(3), now: () => T });
    // A brand-new browser starts empty and unsaved.
    expect(store.state.birds).toHaveLength(0);
    expect(storage.getItem(BALANCE.SAVE_KEY)).toBeNull();
    // A page-hide autosave of the fresh game must not matter: the account copy still wins in pickSaveSync.
    expect(store.saveNow()).toBe(true);
    expect(hasSaveProgress(store.state)).toBe(false);
    const reasons: string[] = [];
    store.onChange((r) => reasons.push(r));
    const cloudState = freshSave(T - 60_000);
    cloudState.birds[0].name = 'Cloud Pebble';
    cloudState.savedAtMs = T - 60_000;
    store.adoptCloudSave(cloudState, T - 60_000);
    expect(store.state.birds[0]?.name).toBe('Cloud Pebble');
    expect(store.state.savedAtMs).toBe(T - 60_000);
    expect(reasons).toContain('cloud');
    const disk = JSON.parse(storage.getItem(BALANCE.SAVE_KEY)!) as { savedAtMs: number; birds: Array<{ name: string }> };
    expect(disk.savedAtMs).toBe(T - 60_000);
    expect(disk.birds[0].name).toBe('Cloud Pebble');
    // The replaced local save stays in the backup slot.
    expect(storage.getItem(BALANCE.SAVE_BACKUP_KEY)).toBeTruthy();
    // Reloading from disk brings the cloud sanctuary back.
    const reloaded = new Store({ storage, rng: seededRng(4), now: () => T + 1000 });
    expect(reloaded.state.birds[0]?.name).toBe('Cloud Pebble');
  });

  it('calls save listeners after each successful local save, but not on a cloud restore', () => {
    let saved = 0;
    const store = new Store({ storage: new MemoryStorage(), rng: seededRng(5), now: () => T });
    store.onSaved(() => { saved++; });
    expect(store.saveNow()).toBe(true);
    expect(saved).toBe(1);
    store.adoptCloudSave(freshSave(T), T);
    expect(saved).toBe(1);
  });
});

// ---- v1.28 live cloud manager tests with an in-memory fake Supabase client -----------------

interface FakeRow {
  save: Record<string, unknown>;
  saved_at_ms: number;
}
type FakeUser = { id: string; email?: string; user_metadata?: Record<string, unknown> } | null;
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function makeFakeCloud(opts: {
  user?: FakeUser;
  row?: FakeRow | null;
  rpcSupported?: boolean;
  uploadError?: { message: string; code?: string } | null;
  oauthError?: { message: string } | null;
} = {}) {
  let row: FakeRow | null = opts.row ?? null;
  let user: FakeUser = opts.user === undefined ? { id: 'user-1', email: 'player@example.com' } : opts.user;
  const calls: string[] = [];
  const uploads: number[] = [];
  let authCb: ((event: string, session: unknown) => void) | null = null;
  const client: CloudClientLike = {
    from: (table) => ({
      select: (cols) => ({
        eq: (col) => ({
          maybeSingle: async () => {
            calls.push(`select:${table}:${cols}:${col}`);
            return { data: row ? { save: row.save, saved_at_ms: row.saved_at_ms } : null, error: null };
          },
        }),
      }),
      upsert: async (payload) => {
        calls.push('upsert');
        if (opts.uploadError) return { error: opts.uploadError };
        row = { save: payload.save as Record<string, unknown>, saved_at_ms: Number(payload.saved_at_ms) };
        uploads.push(Number(payload.saved_at_ms));
        return { error: null };
      },
    }),
    auth: {
      onAuthStateChange: (cb) => {
        authCb = cb as unknown as (event: string, session: unknown) => void;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      getSession: async () => ({ data: { session: user ? ({ user } as never) : null }, error: null }),
      signInWithOAuth: async (o) => {
        calls.push(`oauth:${o.provider}:${o.options?.redirectTo ?? ''}`);
        return { error: opts.oauthError ?? null };
      },
      signOut: async () => {
        calls.push('signout');
        user = null;
        return { error: null };
      },
    },
  };
  if (opts.rpcSupported !== false) {
    client.rpc = async (_fn, args) => {
      calls.push('rpc');
      if (opts.uploadError) return { data: null, error: opts.uploadError };
      const p = args as unknown as { p_save: Record<string, unknown>; p_saved_at_ms: number };
      if (row && row.saved_at_ms > p.p_saved_at_ms) return { data: false, error: null };
      row = { save: p.p_save, saved_at_ms: p.p_saved_at_ms };
      uploads.push(p.p_saved_at_ms);
      return { data: true, error: null };
    };
  }
  return {
    client,
    calls,
    uploads,
    setRow: (r: FakeRow | null) => { row = r; },
    getRow: () => row,
    triggerAuth: (event: string, nextUser: FakeUser) => {
      user = nextUser;
      authCb?.(event, nextUser ? { user: nextUser } : null);
    },
  };
}

function rowOf(state: SaveState): FakeRow {
  return { save: JSON.parse(JSON.stringify(state)) as Record<string, unknown>, saved_at_ms: state.savedAtMs };
}

function makeLiveHandle(state: SaveState, fake: ReturnType<typeof makeFakeCloud>, refuseApply = false) {
  const ref: { state: SaveState; applied: number; appliedAt?: number } = { state, applied: 0 };
  const statuses: CloudStatus[] = [];
  const notices: Array<{ text: string; tone: string }> = [];
  const storage = new MemoryStorage();
  const handle = createCloudSave({
    getState: () => ref.state,
    applyCloudState: (s, savedAtMs) => {
      if (refuseApply) return false;
      ref.applied += 1;
      ref.state = s;
      ref.appliedAt = savedAtMs;
      return true;
    },
    onStatus: (s) => statuses.push(s),
    onNotice: (text, tone) => notices.push({ text, tone }),
    onApplied: () => {},
    now: () => T,
    storage,
    createClient: async () => fake.client,
  }, { url: 'https://abc.supabase.co', anonKey: KEY });
  return { handle, ref, statuses, notices, storage };
}

describe('v1.28 live cloud save manager (fake client)', () => {
  it('stays off without keys and refuses Facebook sign-in politely', async () => {
    const fake = makeFakeCloud();
    const handle = createCloudSave({
      getState: () => emptySave(T),
      applyCloudState: () => true,
      onStatus: () => {},
      onNotice: () => {},
      onApplied: () => {},
      now: () => T,
      storage: new MemoryStorage(),
      createClient: async () => fake.client,
    }, null);
    handle.start();
    await handle.signInWithFacebook();
    expect(handle.getStatus().configured).toBe(false);
    expect(handle.getStatus().phase).toBe('error');
    expect(handle.getStatus().message).toContain('not ready');
    expect(fake.calls).toEqual([]);
  });

  it('starts Facebook sign-in and reports a friendly error when Facebook refuses', async () => {
    const fake = makeFakeCloud({ user: null });
    const h = makeLiveHandle(emptySave(T), fake);
    h.handle.start();
    await tick();
    expect(h.handle.getStatus().signedIn).toBe(false);
    await h.handle.signInWithFacebook();
    expect(fake.calls.filter((c) => c.startsWith('oauth:facebook:')).length).toBe(1);
    expect(h.handle.getStatus().phase).toBe('idle');
    expect(h.handle.getStatus().message).toContain('Finish signing in with Facebook');
    // A refusal from Facebook (for example the player cancels) shows a calm, clear message.
    const refused = makeFakeCloud({ user: null, oauthError: { message: 'access_denied' } });
    const h2 = makeLiveHandle(emptySave(T), refused);
    h2.handle.start();
    await tick();
    await h2.handle.signInWithFacebook();
    expect(h2.handle.getStatus().phase).toBe('error');
    expect(h2.handle.getStatus().message).toContain('cancelled');
  });

  it('uploads local progress when the account has no save yet', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 500;
    const fake = makeFakeCloud({ row: null });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    expect(fake.calls).toContain('rpc');
    expect(fake.uploads).toEqual([T + 500]);
    expect(h.handle.getStatus().phase).toBe('synced');
    expect(h.handle.getStatus().message).toContain('Saved to the cloud');
    expect(h.handle.getStatus().displayName).toBe('player@example.com');
    expect(readSyncMark(h.storage, 'user-1')).toBe(T + 500);
    expect(h.ref.applied).toBe(0);
  });

  it('loads the account save on a fresh device', async () => {
    const local = emptySave(T);
    local.savedAtMs = T;
    const cloud = freshSave(T - 60_000);
    cloud.savedAtMs = T - 60_000;
    cloud.birds[0].name = 'Cloud Pebble';
    const fake = makeFakeCloud({ row: rowOf(cloud), user: { id: 'user-1', email: 'player@example.com', user_metadata: { full_name: 'Pigeon Pal' } } });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    await tick();
    expect(h.ref.applied).toBe(1);
    expect(h.ref.state.birds[0].name).toBe('Cloud Pebble');
    expect(h.handle.getStatus().displayName).toBe('Pigeon Pal');
    expect(h.handle.getStatus().message).toContain('Cloud save loaded');
    expect(h.notices[0]?.text).toContain('Welcome back');
    expect(fake.uploads).toEqual([]);
  });

  it('keeps the account save on first sync even if local play is newer, and tells the player the local copy is a restorable backup', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 60_000;
    local.birds[0].name = 'Local Pebble';
    const cloud = freshSave(T - 86_400_000);
    cloud.savedAtMs = T - 86_400_000;
    cloud.birds[0].name = 'Cloud Pebble';
    const fake = makeFakeCloud({ row: rowOf(cloud) });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    await tick();
    expect(h.ref.applied).toBe(1);
    expect(h.ref.state.birds[0].name).toBe('Cloud Pebble');
    expect(h.notices[0]?.text).toContain('kept as a backup');
    expect(h.notices[0]?.text).toContain('Settings');
    expect(fake.uploads).toEqual([]);
  });

  it('does not apply a cloud save when the live game refuses it (newer-version local save)', async () => {
    const local = emptySave(T);
    const cloud = freshSave(T - 1000);
    cloud.savedAtMs = T - 1000;
    const fake = makeFakeCloud({ row: rowOf(cloud) });
    const h = makeLiveHandle(local, fake, true);
    h.handle.start();
    await tick();
    await tick();
    expect(h.ref.applied).toBe(0);
    expect(h.handle.getStatus().phase).toBe('error');
    expect(h.handle.getStatus().message).toContain('newer-version');
  });

  it('flush pushes right away; a push pulls a newer cloud save instead of overwriting it', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 500;
    const fake = makeFakeCloud({ row: null });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    expect(fake.uploads).toEqual([T + 500]);

    const cloud = freshSave(T + 60_000);
    cloud.savedAtMs = T + 60_000;
    cloud.birds[0].name = 'Other Device';
    fake.setRow(rowOf(cloud));
    h.ref.state.savedAtMs = T + 30_000;
    h.ref.state.rescuePoints += 10;
    await h.handle.flush();
    await tick();
    await tick();
    expect(fake.uploads).toEqual([T + 500]); // no overwrite of the newer cloud save
    expect(h.ref.applied).toBe(1);
    expect(h.ref.state.birds[0].name).toBe('Other Device');
    expect(fake.getRow()?.saved_at_ms).toBe(T + 60_000);
  });

  it('notifySaved schedules a throttled push and flush clears the timer', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 500;
    const fake = makeFakeCloud({ row: null });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    h.ref.state.savedAtMs = T + 9000;
    h.handle.notifySaved();
    await h.handle.flush();
    expect(fake.uploads).toEqual([T + 500, T + 9000]);
    expect(h.handle.getStatus().message).toContain('Saved to the cloud');
  });

  it('retries with a pull when the server refuses a stale write, then loads the newer save', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 1000;
    const fake = makeFakeCloud({ row: null });
    let first = true;
    fake.client.rpc = async () => {
      fake.calls.push('rpc');
      if (first) {
        first = false;
        const newer = freshSave(T + 50_000);
        newer.savedAtMs = T + 50_000;
        newer.birds[0].name = 'Other Device';
        fake.setRow(rowOf(newer));
        return { data: false, error: null };
      }
      return { data: true, error: null };
    };
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    await tick();
    await tick();
    expect(fake.calls.filter((c) => c === 'rpc')).toHaveLength(1);
    expect(fake.uploads).toEqual([]);
    expect(h.ref.applied).toBe(1);
    expect(h.ref.state.birds[0].name).toBe('Other Device');
  });

  it('falls back to plain upsert when the database has no put_game_save function yet', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 300;
    const fake = makeFakeCloud({ row: null, rpcSupported: false });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    expect(fake.calls).toContain('upsert');
    expect(fake.uploads).toEqual([T + 300]);
    expect(h.handle.getStatus().phase).toBe('synced');
  });

  it('keeps the local game when upload fails and reports an error', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 500;
    local.birds[0].name = 'Keep Me';
    const fake = makeFakeCloud({ row: null, uploadError: { message: 'network down' } });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    expect(h.ref.state.birds[0].name).toBe('Keep Me');
    expect(h.ref.applied).toBe(0);
    expect(h.handle.getStatus().phase).toBe('error');
    expect(h.handle.getStatus().message).toContain('Cloud save failed');
    expect(fake.uploads).toEqual([]);
    await h.handle.syncNow();
    expect(h.notices.some((n) => n.tone === 'warn')).toBe(true);
  });

  it('runs a full reconcile after Sync now is pressed while a push is in flight', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 500;
    const fake = makeFakeCloud({ row: null });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    expect(h.handle.getStatus().phase).toBe('synced');
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let gated = true;
    fake.client.rpc = async (_fn, args) => {
      fake.calls.push('rpc');
      if (gated) { gated = false; await gate; }
      const p = args as unknown as { p_save: Record<string, unknown>; p_saved_at_ms: number };
      fake.setRow({ save: p.p_save, saved_at_ms: p.p_saved_at_ms });
      return { data: true, error: null };
    };
    h.ref.state.savedAtMs = T + 20_000;
    const flushP = h.handle.flush();
    await tick();
    await h.handle.syncNow(); // push is busy: must queue a reconcile, not a push
    release();
    await flushP;
    await tick();
    await tick();
    const selects = fake.calls.filter((c) => c.startsWith('select:')).length;
    expect(selects).toBeGreaterThanOrEqual(2);
    expect(h.handle.getStatus().phase).toBe('synced');
    expect(h.handle.getStatus().message).toContain('Cloud save is ready');
  });

  it('signs out and keeps the local save', async () => {
    const local = freshSave(T);
    local.savedAtMs = T + 500;
    const fake = makeFakeCloud({ row: null });
    const h = makeLiveHandle(local, fake);
    h.handle.start();
    await tick();
    await h.handle.signOut();
    expect(fake.calls).toContain('signout');
    expect(h.handle.getStatus().signedIn).toBe(false);
    expect(h.handle.getStatus().message).toContain('Signed out');
    expect(h.notices.at(-1)?.tone).toBe('info');
    expect(h.ref.state.birds[0].name).toBe(local.birds[0].name);
  });
});
