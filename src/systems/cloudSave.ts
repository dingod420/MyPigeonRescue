import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { CURRENT_SAVE_VERSION, MAX_MIGRATION_VERSION, isPlausibleSave, migrateSave } from '../state/save';
import type { SaveState } from '../state/types';

/**
 * v1.23 cloud save: optional account sign-in with one save per player in Supabase (Auth + Postgres).
 * Sign-in uses Facebook Login (OAuth) through Supabase Auth. The pure helpers stay free of the SDK
 * and the browser so tests run fast. The live client is loaded only when VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) exist.
 */

/**
 * v1.29: the game is local-save only for now. Accounts are parked until a future login screen
 * (Login with Facebook or Play as guest). Keep this false to hide and disable cloud accounts.
 */
export const CLOUD_ACCOUNTS_ENABLED = false;

export interface CloudConfig {
  url: string;
  anonKey: string;
}

/** v1.28: minimal client surface used by the live manager, so tests can inject a fake Supabase client. */
export interface CloudErrorLike {
  message?: string;
  code?: string;
}

export interface CloudClientLike {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): Promise<{ data: unknown; error: CloudErrorLike | null }>;
      };
    };
    upsert(row: Record<string, unknown>, options?: { onConflict?: string }): Promise<{ error: CloudErrorLike | null }>;
  };
  rpc?(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: CloudErrorLike | null }>;
  auth: {
    onAuthStateChange(cb: (event: AuthChangeEvent, session: Session | null) => void): { data?: unknown } | void;
    getSession(): Promise<{ data: { session: Session | null }; error?: CloudErrorLike | null }>;
    signInWithOAuth(opts: { provider: 'facebook'; options?: { redirectTo?: string } }): Promise<{ error: CloudErrorLike | null }>;
    signOut(): Promise<{ error?: CloudErrorLike | null }>;
  };
}

type CloudEnv = Record<string, string | undefined>;

/** Read the public cloud-save settings from Vite env. Keys are public client keys, safe in the browser. */
export function readCloudConfig(env: CloudEnv | undefined = (import.meta as unknown as { env?: CloudEnv }).env): CloudConfig | null {
  if (!env) return null;
  const url = (env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const anonKey = (env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  if (!url || anonKey.length < 20) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

/**
 * True when a save shows real play, so a freshly started or reset local game must never overwrite
 * a player's cloud sanctuary. Onboarding taps alone do not count; the first rescued bird does.
 */
export function hasSaveProgress(s: SaveState): boolean {
  return (
    s.birds.length > 0 ||
    s.level > 1 ||
    s.xp > 0 ||
    s.totalRescues > 0 ||
    s.releaseCount > 0 ||
    s.totalReleases > 0 ||
    s.hatchedCount > 0 ||
    s.adoptedCount > 0 ||
    s.room2Unlocked ||
    s.aviaryUnlocked ||
    (s.pendingCrates?.length ?? 0) > 0 ||
    (s.outbreaksCleared ?? 0) > 0 ||
    (s.drawHistory?.length ?? 0) > 0 ||
    (s.pendingDrawQueue?.length ?? 0) > 0 ||
    (s.flockAlbum?.length ?? 0) > 0 ||
    (s.albumRewardsClaimed ?? 0) > 0 ||
    (s.releasedAlumni?.length ?? 0) > 0 ||
    (s.adoptedAlumni?.length ?? 0) > 0 ||
    (s.unlockedCityZones?.length ?? 0) > 1
  );
}

export type SaveSyncPick = 'upload' | 'download' | 'none';

export interface SaveSyncInput {
  hasCloud: boolean;
  cloudSavedAtMs: number;
  localSavedAtMs: number;
  /** True when the local save has real play worth keeping (see hasSaveProgress). */
  localHasProgress: boolean;
  /** Cloud saved_at_ms this device last synced with; 0 when this device never synced. */
  lastSyncedCloudAtMs: number;
}

/**
 * Decide what a sync should do:
 * - No cloud save yet: upload a local save that has progress; otherwise wait.
 * - Cloud save exists and local has no progress: download the account save.
 * - This device never synced with this account: download the account save, so a new or half-played
 *   local game never overwrites the player's real sanctuary.
 * - This device synced before: if the cloud did not change, upload local play since then; if the
 *   cloud changed on another device, the newer save wins.
 */
export function pickSaveSync(o: SaveSyncInput, marginMs = 3000): SaveSyncPick {
  if (!o.hasCloud) return o.localHasProgress ? 'upload' : 'none';
  if (!o.localHasProgress) return 'download';
  if (o.lastSyncedCloudAtMs > 0) {
    if (o.cloudSavedAtMs === o.lastSyncedCloudAtMs) {
      return o.localSavedAtMs > o.lastSyncedCloudAtMs + marginMs ? 'upload' : 'none';
    }
    return o.localSavedAtMs > o.cloudSavedAtMs + marginMs ? 'upload' : 'download';
  }
  return 'download';
}

export interface CloudSnapshot {
  state: SaveState;
  savedAtMs: number;
}

/** Validate and migrate one row from public.game_saves. Returns null when unreadable or from a newer game version. */
export function readCloudSaveRow(row: unknown, nowMs: number = Date.now()): CloudSnapshot | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const savedAt = Number(r.saved_at_ms);
  if (!Number.isFinite(savedAt) || savedAt <= 0) return null;
  if (!isPlausibleSave(r.save)) return null;
  try {
    const fromVersion = Number((r.save as Record<string, unknown>).saveVersion);
    if (fromVersion > CURRENT_SAVE_VERSION) return null;
    const target = Math.min(CURRENT_SAVE_VERSION, MAX_MIGRATION_VERSION);
    const state = migrateSave(r.save, target, nowMs);
    return { state, savedAtMs: savedAt };
  } catch {
    return null;
  }
}

// ---- Per-device sync mark ----------------------------------------------------------

export const CLOUD_SYNC_KEY = 'mpr_cloud_sync';

export interface CloudSyncStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface CloudSyncMark {
  userId: string;
  cloudSavedAtMs: number;
}

/** The cloud saved_at_ms this device last synced with for this user (0 when unknown). */
export function readSyncMark(storage: CloudSyncStorage | undefined, userId: string): number {
  if (!storage || !userId) return 0;
  try {
    const raw = storage.getItem(CLOUD_SYNC_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Partial<CloudSyncMark>;
    if (parsed?.userId !== userId) return 0;
    const n = Number(parsed.cloudSavedAtMs);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function writeSyncMark(storage: CloudSyncStorage | undefined, mark: CloudSyncMark): void {
  if (!storage) return;
  try {
    storage.setItem(CLOUD_SYNC_KEY, JSON.stringify(mark));
  } catch {
    // Storage may be full or blocked: sync still works online, it just forgets the last mark.
  }
}

// ---- Live cloud save manager (browser only) ------------------------------------------

export type CloudPhase = 'off' | 'idle' | 'signingIn' | 'syncing' | 'saving' | 'synced' | 'error';

export interface CloudStatus {
  configured: boolean;
  signedIn: boolean;
  /** Facebook name (or email) of the signed-in player, when known. */
  displayName: string | null;
  phase: CloudPhase;
  message: string;
  lastSyncedAtMs: number | null;
}

export interface CloudSaveDeps {
  getState: () => SaveState;
  /** Replace the live game with the account copy (Store.adoptCloudSave). Return false to refuse (newer-version save on disk). */
  applyCloudState: (state: SaveState, savedAtMs: number) => void | boolean;
  onStatus: (status: CloudStatus) => void;
  onNotice: (text: string, tone: 'info' | 'good' | 'warn') => void;
  /** Called after a cloud save has been applied, so the scenes can reload. */
  onApplied: () => void;
  now?: () => number;
  storage?: CloudSyncStorage;
  /** v1.28: optional client factory for tests; defaults to the lazy Supabase SDK. */
  createClient?: (config: CloudConfig) => Promise<CloudClientLike>;
}

export interface CloudSaveHandle {
  start(): void;
  getStatus(): CloudStatus;
  /** v1.32: start Facebook Login through Supabase. The browser returns here signed in. */
  signInWithFacebook(): Promise<void>;
  syncNow(): Promise<void>;
  signOut(): Promise<void>;
  /** Call after a local save so the account copy follows along (throttled). */
  notifySaved(): void;
  /** v1.28: push right away (used when the app is hidden or closed). */
  flush(): Promise<void>;
}

/** Cloud autosave gap: at most one upload per this many seconds while playing. */
export const CLOUD_PUSH_GAP_MS = 12000;
/** Clock slack so a save that was just loaded does not bounce back to the cloud. */
export const CLOUD_SYNC_MARGIN_MS = 3000;

/** Name to show for a signed-in player: Facebook name if shared, else email, else null. */
export function cloudDisplayName(user: { email?: string | null; user_metadata?: Record<string, unknown> | null } | null | undefined): string | null {
  const meta = user?.user_metadata ?? {};
  for (const key of ['full_name', 'name']) {
    const value = meta[key];
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 60);
  }
  const email = (user?.email ?? '').trim();
  return email || null;
}

/** Read the OAuth error Supabase adds to the return URL when sign-in fails or is cancelled. */
export function oauthErrorFromUrl(href: string | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
    const read = (key: string): string => url.searchParams.get(key) ?? hashParams.get(key) ?? '';
    if (!read('error') && !read('error_description') && !read('error_code')) return null;
    return read('error_description') || read('error_code') || read('error');
  } catch {
    return null;
  }
}

function friendlyAuthError(message: string): string {
  if (/access_denied|denied|cancel/i.test(message)) return 'Facebook sign-in was cancelled. Tap Continue with Facebook to try again.';
  if (/redirect|url blocked|invalid.*uri|domain/i.test(message)) return 'Facebook could not return to this page. Check the Facebook app settings and try again.';
  if (/rate limit|too many/i.test(message)) return 'Please wait a minute, then try Facebook sign-in again.';
  const clean = message.trim();
  return clean.length > 140 ? `${clean.slice(0, 137)}…` : clean || 'Facebook sign-in could not start. Try again in a moment.';
}

export function createCloudSave(deps: CloudSaveDeps, config: CloudConfig | null = readCloudConfig()): CloudSaveHandle {
  const now = deps.now ?? (() => Date.now());
  const getStorage = (): CloudSyncStorage | undefined => {
    if (deps.storage) return deps.storage;
    try {
      return typeof localStorage !== 'undefined' ? localStorage : undefined;
    } catch {
      return undefined;
    }
  };
  let client: CloudClientLike | null = null;
  let started = false;
  let userId: string | null = null;
  let baseCloudAtMs = 0;
  let busy = false;
  let pendingPush = false;
  let pendingSyncNow = false;
  let pushTimer: ReturnType<typeof setTimeout> | null = null;
  let lastPushAtMs = 0;

  let status: CloudStatus = {
    configured: Boolean(config),
    signedIn: false,
    displayName: null,
    phase: config ? 'idle' : 'off',
    message: '',
    lastSyncedAtMs: null,
  };

  const setStatus = (patch: Partial<CloudStatus>): void => {
    status = { ...status, ...patch };
    deps.onStatus({ ...status });
  };

  const upload = async (uid: string, snapshot: SaveState): Promise<{ ok: boolean; stale?: boolean }> => {
    if (!client) return { ok: false };
    // v1.28: prefer the conditional server-side write (newer save always wins, even in a race).
    if (typeof client.rpc === 'function') {
      const { data, error } = await client.rpc('put_game_save', { p_save: snapshot, p_saved_at_ms: snapshot.savedAtMs });
      if (!error) return data === false ? { ok: false, stale: true } : { ok: true };
      const msg = error.message ?? '';
      const code = error.code ?? '';
      const missingFn = code === 'PGRST202' || /could not find the function|function .* does not exist/i.test(msg);
      if (!missingFn) return { ok: false };
      // Older schema.sql without put_game_save: fall back to the plain upsert below.
    }
    const { error } = await client.from('game_saves').upsert({
      user_id: uid,
      save: snapshot,
      saved_at_ms: snapshot.savedAtMs,
      updated_at: new Date(now()).toISOString(),
    }, { onConflict: 'user_id' });
    return { ok: !error };
  };

  const queuePush = (): void => {
    if (!client || !userId || pushTimer) return;
    const wait = Math.max(0, CLOUD_PUSH_GAP_MS - (now() - lastPushAtMs));
    pushTimer = setTimeout(() => {
      pushTimer = null;
      void push();
    }, wait);
  };

  const push = async (): Promise<void> => {
    if (!client || !userId) return;
    if (busy) {
      pendingPush = true;
      return;
    }
    busy = true;
    const uid = userId;
    let pullNewer = false;
    try {
      setStatus({ phase: 'saving', message: 'Saving to the cloud…' });
      const local = deps.getState();
      const { data, error } = await client.from('game_saves').select('saved_at_ms').eq('user_id', uid).maybeSingle();
      if (error) throw error;
      const cloudAt = data ? Number((data as { saved_at_ms?: number }).saved_at_ms) || 0 : 0;
      if (cloudAt > local.savedAtMs + CLOUD_SYNC_MARGIN_MS) {
        // Another device saved newer progress: pull that save instead of overwriting it.
        pullNewer = true;
        return;
      }
      if (!hasSaveProgress(local)) {
        setStatus({ phase: 'synced', message: 'Cloud save is on. It saves as you play ✓' });
        return;
      }
      const snapshot = JSON.parse(JSON.stringify(local)) as SaveState;
      const res = await upload(uid, snapshot);
      if (res.stale) {
        // Another device wrote a newer save between our check and write: pull that one instead.
        pullNewer = true;
        return;
      }
      if (!res.ok) {
        setStatus({ phase: 'error', message: 'Cloud save failed. Your game is safe on this device; we will try again.' });
        return;
      }
      baseCloudAtMs = snapshot.savedAtMs;
      writeSyncMark(getStorage(), { userId: uid, cloudSavedAtMs: snapshot.savedAtMs });
      lastPushAtMs = now();
      setStatus({ phase: 'synced', message: 'Saved to the cloud ✓', lastSyncedAtMs: now() });
    } catch {
      setStatus({ phase: 'error', message: 'Cloud save is unreachable right now. Your game is still saved on this device.' });
    } finally {
      busy = false;
      if (pullNewer) void reconcile();
      else if (pendingSyncNow) {
        pendingSyncNow = false;
        void reconcile(true);
      } else if (pendingPush) {
        pendingPush = false;
        queuePush();
      }
    }
  };

  const reconcile = async (manual = false): Promise<void> => {
    if (!client || !userId || busy) return;
    busy = true;
    const uid = userId;
    let retryReconcile = false;
    setStatus({ phase: 'syncing', message: manual ? 'Checking your cloud save…' : 'Loading your cloud save…' });
    try {
      const { data, error } = await client.from('game_saves').select('save, saved_at_ms').eq('user_id', uid).maybeSingle();
      if (error) throw error;
      const row = data as { save?: unknown; saved_at_ms?: number } | null;
      const snap = row ? readCloudSaveRow(row, now()) : null;
      if (row && !snap) {
        setStatus({ phase: 'error', message: 'Your cloud save could not be read. Update the game before syncing.' });
        return;
      }
      const local = deps.getState();
      const pick = pickSaveSync({
        hasCloud: Boolean(snap),
        cloudSavedAtMs: snap?.savedAtMs ?? 0,
        localSavedAtMs: local.savedAtMs,
        localHasProgress: hasSaveProgress(local),
        lastSyncedCloudAtMs: baseCloudAtMs,
      }, CLOUD_SYNC_MARGIN_MS);
      if (pick === 'download' && snap) {
        const same = baseCloudAtMs === snap.savedAtMs && local.savedAtMs === snap.savedAtMs;
        if (!same) {
          const hadLocalProgress = hasSaveProgress(local);
          const firstSync = baseCloudAtMs === 0;
          const applied = deps.applyCloudState(snap.state, snap.savedAtMs);
          if (applied === false) {
            setStatus({ phase: 'error', message: 'Your cloud save was not loaded because this browser holds a newer-version save. Update the game first.' });
            return;
          }
          deps.onApplied();
          deps.onNotice(firstSync && hadLocalProgress
            ? 'Your cloud sanctuary is loaded. The local save from this device is kept as a backup — restore it in Settings if you want it instead.'
            : 'Welcome back! Your cloud sanctuary is loaded.', 'good');
        }
        baseCloudAtMs = snap.savedAtMs;
        writeSyncMark(getStorage(), { userId: uid, cloudSavedAtMs: snap.savedAtMs });
        lastPushAtMs = 0;
        setStatus({ phase: 'synced', message: same ? 'Already up to date ✓' : 'Cloud save loaded ✓', lastSyncedAtMs: now() });
        return;
      }
      if (pick === 'upload') {
        const snapshot = JSON.parse(JSON.stringify(local)) as SaveState;
        const res = await upload(uid, snapshot);
        if (res.stale) {
          // Another device saved newer progress during this sync: check again and pull it.
          retryReconcile = true;
          return;
        }
        if (!res.ok) {
          setStatus({ phase: 'error', message: 'Cloud save failed. Your game is safe on this device; we will try again.' });
          if (manual) deps.onNotice('Cloud save failed. Your game is safe on this device.', 'warn');
          return;
        }
        baseCloudAtMs = snapshot.savedAtMs;
        writeSyncMark(getStorage(), { userId: uid, cloudSavedAtMs: snapshot.savedAtMs });
        lastPushAtMs = now();
        setStatus({ phase: 'synced', message: 'Saved to the cloud ✓', lastSyncedAtMs: now() });
        if (manual) deps.onNotice('Synced. This device and the cloud match.', 'good');
        return;
      }
      setStatus({ phase: 'synced', message: 'Cloud save is ready. It saves as you play ✓', lastSyncedAtMs: now() });
    } catch {
      setStatus({ phase: 'error', message: 'Cloud save is unreachable right now. Your game is still saved on this device.' });
    } finally {
      busy = false;
      if (retryReconcile) void reconcile(manual);
      else if (pendingSyncNow) {
        pendingSyncNow = false;
        void reconcile(true);
      } else if (pendingPush) {
        pendingPush = false;
        queuePush();
      }
    }
  };

  const handleAuthEvent = async (event: AuthChangeEvent, session: Session | null): Promise<void> => {
    if (event === 'SIGNED_OUT') {
      userId = null;
      baseCloudAtMs = 0;
      setStatus({ signedIn: false, displayName: null, phase: 'idle' });
      return;
    }
    const u = session?.user ?? null;
    if (!u) return;
    const name = cloudDisplayName(u);
    if (userId === u.id) {
      if (!status.signedIn || status.displayName !== name) setStatus({ signedIn: true, displayName: name });
      return;
    }
    userId = u.id;
    baseCloudAtMs = readSyncMark(getStorage(), u.id);
    setStatus({ signedIn: true, displayName: name, message: '' });
    await reconcile();
  };

  const start = (): void => {
    if (started) return;
    started = true;
    deps.onStatus({ ...status });
    if (!config) return;
    void (async () => {
      try {
        if (deps.createClient) {
          client = await deps.createClient(config);
        } else {
          // Lazy load the SDK so the game still boots fast and works offline without an account.
          const { createClient } = await import('@supabase/supabase-js');
          client = createClient(config.url, config.anonKey, {
            auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
          }) as unknown as CloudClientLike;
        }
      } catch {
        setStatus({ phase: 'error', message: 'Cloud save could not start. Check your connection and reload the game.' });
        return;
      }
      client.auth.onAuthStateChange((event, session) => {
        // Never await Supabase calls inside this callback; run after the auth lock is released.
        setTimeout(() => { void handleAuthEvent(event, session); }, 0);
      });
      try {
        const { data } = await client.auth.getSession();
        const u = data.session?.user ?? null;
        if (u && userId !== u.id) {
          userId = u.id;
          baseCloudAtMs = readSyncMark(getStorage(), u.id);
          setStatus({ signedIn: true, displayName: cloudDisplayName(u), message: '' });
          await reconcile();
        } else if (!u) {
          // Back from Facebook with no session: show why (for example the player tapped Cancel).
          const urlError = oauthErrorFromUrl(typeof window !== 'undefined' ? window.location.href : undefined);
          if (urlError) setStatus({ phase: 'error', message: friendlyAuthError(urlError) });
        }
      } catch {
        setStatus({ phase: 'error', message: 'Could not check your sign-in. You can keep playing offline.' });
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', () => {
          if (!userId) return;
          if (status.phase === 'error') void reconcile();
          else queuePush();
        });
      }
    })();
  };

  const signInWithFacebook = async (): Promise<void> => {
    if (!client) {
      setStatus({ phase: 'error', message: 'Cloud save is not ready. Reload the game and try again.' });
      return;
    }
    setStatus({ phase: 'signingIn', message: 'Opening Facebook sign-in…' });
    try {
      const redirect = typeof window !== 'undefined'
        ? window.location.origin + window.location.pathname.replace(/index\.html$/, '')
        : undefined;
      const { error } = await client.auth.signInWithOAuth({
        provider: 'facebook',
        options: redirect ? { redirectTo: redirect } : undefined,
      });
      if (error) {
        setStatus({ phase: 'error', message: friendlyAuthError(error.message ?? '') });
        return;
      }
      // The browser leaves for Facebook and returns here. onAuthStateChange then signs the player in.
      setStatus({ phase: 'idle', message: 'Finish signing in with Facebook, then you come back here.' });
    } catch {
      setStatus({ phase: 'error', message: 'Could not reach Facebook sign-in. Check your connection and try again.' });
    }
  };

  const syncNow = async (): Promise<void> => {
    if (!client || !userId) return;
    if (busy) {
      // v1.28: a manual Sync now must run a full check once the current sync finishes, not just a push.
      pendingSyncNow = true;
      return;
    }
    await reconcile(true);
  };

  const flush = async (): Promise<void> => {
    if (!client || !userId) return;
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    if (busy) {
      pendingPush = true;
      return;
    }
    await push();
  };

  const signOut = async (): Promise<void> => {
    if (!client) return;
    try {
      await client.auth.signOut();
    } catch {
      // Local sign-out below still clears the screen state.
    }
    userId = null;
    baseCloudAtMs = 0;
    setStatus({ signedIn: false, displayName: null, phase: 'idle', message: 'Signed out. Your save stays on this device.' });
    deps.onNotice('Signed out. Your sanctuary stays saved on this device.', 'info');
  };

  const notifySaved = (): void => {
    if (!client || !userId) return;
    queuePush();
  };

  return {
    start,
    getStatus: () => ({ ...status }),
    signInWithFacebook,
    syncNow,
    signOut,
    notifySaved,
    flush,
  };
}
