import { BALANCE } from '../data/balance';
import type { SaveStorage } from '../state/save';
import type { PreloaderController } from '../ui/preloader';

/**
 * v1.36: Facebook Instant Games SDK 8.0 wrapper.
 *
 * - Inside the Facebook frame the real SDK (loaded from the CDN in index.html) drives the game:
 *   initializeAsync -> setLoadingProgress -> startGameAsync, onPause, and player data.
 * - Outside any frame (local dev and tests) a small in-memory mock takes its place.
 * - Inside a frame with no SDK the platform refuses to start, so the mock never hides a broken host.
 *
 * Player data has a hard 1 MB cap per player. Saves are compacted and kept under a smaller budget.
 */

export const FB_SDK_URL = 'https://connect.facebook.net/en_US/fbinstant.8.0.js';
export const MAX_PLAYER_DATA_BYTES = 1_000_000;
export const PLAYER_DATA_BUDGET_BYTES = 900_000;
export const PLAYER_DATA_KEYS = [BALANCE.SAVE_KEY, BALANCE.SAVE_BACKUP_KEY] as const;

export interface FBInstantPlayerLike {
  getDataAsync(keys: string[]): Promise<Record<string, string>>;
  setDataAsync(data: Record<string, string>): Promise<void>;
  flushDataAsync(): Promise<void>;
}

export interface FBInstantLike {
  initializeAsync(): Promise<void>;
  setLoadingProgress(percent: number): void;
  startGameAsync(): Promise<void>;
  onPause(callback: () => void): void;
  getSupportedAPIs(): string[];
  openExternalLinkAsync?(url: string): Promise<void>;
  player: FBInstantPlayerLike;
}

export type InstantRuntimeMode = 'sdk' | 'mock' | 'unavailable';

export interface InstantGlobal {
  FBInstant?: unknown;
  self?: unknown;
  top?: unknown;
}

type SmallStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type InstantHostWindow = InstantGlobal & { localStorage?: SmallStorage };

/** True when the page runs inside a frame (the Facebook host). A cross-origin parent throws on window.top. */
export function isEmbedded(win: Pick<InstantGlobal, 'self' | 'top'>): boolean {
  try {
    return win.self !== win.top;
  } catch {
    return true;
  }
}

/** Shape check for the SDK global. Avoids calling into a half-loaded or wrong-version SDK. */
export function isFBInstantLike(value: unknown): value is FBInstantLike {
  if (!value || typeof value !== 'object') return false;
  const api = value as Record<string, unknown>;
  if (typeof api.initializeAsync !== 'function' || typeof api.setLoadingProgress !== 'function') return false;
  if (typeof api.startGameAsync !== 'function' || typeof api.onPause !== 'function') return false;
  if (typeof api.getSupportedAPIs !== 'function') return false;
  const player = api.player as Record<string, unknown> | null | undefined;
  if (!player || typeof player !== 'object') return false;
  return (
    typeof player.getDataAsync === 'function' &&
    typeof player.setDataAsync === 'function' &&
    typeof player.flushDataAsync === 'function'
  );
}

/** The mock runs strictly outside any frame. Inside a frame without the SDK the mode is "unavailable". */
export function resolveInstantMode(win: InstantGlobal): InstantRuntimeMode {
  if (!isEmbedded(win)) return 'mock';
  return isFBInstantLike(win.FBInstant) ? 'sdk' : 'unavailable';
}

// ---------------------------------------------------------------------------------------------
// Local mock (outside any frame only)
// ---------------------------------------------------------------------------------------------

export interface MockInstantOptions {
  data?: Record<string, string>;
  storage?: SmallStorage;
  storagePrefix?: string;
}

export class MockFBInstant implements FBInstantLike {
  readonly calls: string[] = [];
  readonly progress: number[] = [];
  started = false;
  initialized = false;
  private readonly memory = new Map<string, string>();
  private readonly pauseCallbacks: Array<() => void> = [];
  private readonly storage: SmallStorage | undefined;
  private readonly storagePrefix: string;
  readonly player: FBInstantPlayerLike;

  constructor(options: MockInstantOptions = {}) {
    this.storage = options.storage;
    this.storagePrefix = options.storagePrefix ?? 'mpr_fb_mock:';
    for (const [key, value] of Object.entries(options.data ?? {})) {
      if (typeof value === 'string') this.memory.set(key, value);
    }
    if (this.storage) {
      for (const key of PLAYER_DATA_KEYS) {
        try {
          const saved = this.storage.getItem(this.storagePrefix + key);
          if (saved && !this.memory.has(key)) this.memory.set(key, saved);
        } catch {
          // Private mode: keep the mock data in memory only.
        }
      }
    }
    this.player = {
      getDataAsync: async (keys: string[]) => {
        this.calls.push('player.getDataAsync');
        const out: Record<string, string> = {};
        for (const key of keys) {
          const value = this.memory.get(key);
          if (value !== undefined) out[key] = value;
        }
        return out;
      },
      setDataAsync: async (data: Record<string, string>) => {
        this.calls.push('player.setDataAsync');
        for (const [key, value] of Object.entries(data)) {
          if (typeof value !== 'string') throw new Error('INVALID_PARAM: player data values must be strings.');
          this.memory.set(key, value);
        }
        this.persist();
      },
      flushDataAsync: async () => {
        this.calls.push('player.flushDataAsync');
        this.persist();
      },
    };
  }

  async initializeAsync(): Promise<void> {
    this.calls.push('initializeAsync');
    this.initialized = true;
  }

  setLoadingProgress(percent: number): void {
    this.calls.push('setLoadingProgress');
    this.progress.push(percent);
  }

  async startGameAsync(): Promise<void> {
    this.calls.push('startGameAsync');
    this.started = true;
  }

  onPause(callback: () => void): void {
    this.calls.push('onPause');
    this.pauseCallbacks.push(callback);
  }

  getSupportedAPIs(): string[] {
    // No openExternalLinkAsync: the mock never opens outside links.
    return [
      'initializeAsync',
      'setLoadingProgress',
      'startGameAsync',
      'onPause',
      'getSupportedAPIs',
      'player.getDataAsync',
      'player.setDataAsync',
      'player.flushDataAsync',
    ];
  }

  /** Test helper: fire the pause callbacks like the host does. */
  simulatePause(): void {
    for (const cb of [...this.pauseCallbacks]) cb();
  }

  /** Test helper: a copy of the stored player data. */
  snapshot(): Record<string, string> {
    return Object.fromEntries(this.memory);
  }

  private persist(): void {
    if (!this.storage) return;
    for (const key of PLAYER_DATA_KEYS) {
      const value = this.memory.get(key);
      try {
        if (value === undefined || value === '') this.storage.removeItem(this.storagePrefix + key);
        else this.storage.setItem(this.storagePrefix + key, value);
      } catch {
        // Keep the in-memory copy when the browser blocks storage.
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Player data write queue
// ---------------------------------------------------------------------------------------------

function errorText(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    const code = (err as { code?: unknown }).code;
    const message = (err as { message?: unknown }).message;
    if (typeof code === 'string' && typeof message === 'string' && message) return `${code}: ${message}`;
    if (typeof message === 'string' && message) return message;
    if (typeof code === 'string' && code) return code;
  }
  return 'Unknown error';
}

export interface PlayerDataWriterOptions {
  player: Pick<FBInstantPlayerLike, 'setDataAsync' | 'flushDataAsync'>;
  /** Base delay before a retry; grows with each attempt. */
  retryDelayMs?: number;
  maxRetries?: number;
  /** Test seam: replace the retry timer. */
  schedule?: (fn: () => void, ms: number) => () => void;
}

function defaultSchedule(fn: () => void, ms: number): () => void {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
}

/**
 * One write at a time. Updates that arrive while a write is in flight are merged into the
 * next write, so the player data never gets overlapping requests (PENDING_REQUEST).
 * A failed write keeps the newest values and retries a few times before giving up.
 */
export class PlayerDataWriter {
  readonly stats = { writes: 0, failures: 0 };
  lastError: string | null = null;
  private readonly player: Pick<FBInstantPlayerLike, 'setDataAsync' | 'flushDataAsync'>;
  private readonly retryDelayMs: number;
  private readonly maxRetries: number;
  private readonly schedule: (fn: () => void, ms: number) => () => void;
  private readonly queue = new Map<string, string>();
  private readonly idleWaiters: Array<() => void> = [];
  private inFlight = false;
  private pendingRetry = false;
  private retries = 0;

  constructor(options: PlayerDataWriterOptions) {
    this.player = options.player;
    this.retryDelayMs = options.retryDelayMs ?? 700;
    this.maxRetries = options.maxRetries ?? 3;
    this.schedule = options.schedule ?? defaultSchedule;
  }

  /** Keys waiting for the next write. */
  get pending(): number {
    return this.queue.size;
  }

  /** Queue the latest value for a key. Replaces any unsent value for the same key. */
  enqueue(key: string, value: string): void {
    this.queue.set(key, value);
    this.pump();
  }

  /** Resolves when everything queued so far has been written (or the last retry failed). */
  flush(): Promise<void> {
    if (!this.inFlight && !this.pendingRetry && this.queue.size === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.idleWaiters.push(resolve);
    });
  }

  private settleIdle(): void {
    if (this.inFlight || this.pendingRetry || this.queue.size > 0) return;
    const waiters = this.idleWaiters.splice(0);
    for (const resolve of waiters) resolve();
  }

  private pump(): void {
    if (this.inFlight || this.pendingRetry || this.queue.size === 0) {
      this.settleIdle();
      return;
    }
    const snapshot: Record<string, string> = {};
    for (const [key, value] of this.queue) snapshot[key] = value;
    this.queue.clear();
    this.inFlight = true;
    void (async () => {
      try {
        await this.player.setDataAsync(snapshot);
        await this.player.flushDataAsync();
        this.stats.writes += 1;
        this.retries = 0;
        this.lastError = null;
        this.inFlight = false;
        this.pump();
      } catch (err) {
        this.inFlight = false;
        this.stats.failures += 1;
        this.lastError = errorText(err);
        // Put the failed values back under anything newer that was queued while in flight.
        for (const [key, value] of Object.entries(snapshot)) {
          if (!this.queue.has(key)) this.queue.set(key, value);
        }
        if (this.retries < this.maxRetries) {
          this.retries += 1;
          this.pendingRetry = true;
          this.schedule(() => {
            this.pendingRetry = false;
            this.pump();
          }, this.retryDelayMs * this.retries);
        } else {
          this.retries = 0;
          this.queue.clear();
          this.settleIdle();
        }
      }
    })();
  }
}

// ---------------------------------------------------------------------------------------------
// Save size helpers + storage facade
// ---------------------------------------------------------------------------------------------

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Trim the lists that can grow over a long play history until the save fits the budget.
 * Alumni stay capped at BALANCE.MAX_ALUMNI, pet timestamps at 8, draw history at 80 entries.
 * Returns the raw text unchanged when it already fits or cannot be parsed.
 */
export function compactSaveJson(raw: string, budgetBytes: number = PLAYER_DATA_BUDGET_BYTES): string {
  if (utf8ByteLength(raw) <= budgetBytes) return raw;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return raw;
    const trimTail = (key: string, max: number): void => {
      const list = parsed[key];
      if (Array.isArray(list) && list.length > max) parsed[key] = list.slice(-max);
    };
    trimTail('releasedAlumni', BALANCE.MAX_ALUMNI);
    trimTail('adoptedAlumni', BALANCE.MAX_ALUMNI);
    trimTail('drawHistory', 80);
    const birds = parsed.birds;
    if (Array.isArray(birds)) {
      for (const bird of birds) {
        if (!bird || typeof bird !== 'object') continue;
        const pet = (bird as { petTimesMs?: unknown }).petTimesMs;
        if (Array.isArray(pet) && pet.length > 8) (bird as { petTimesMs?: unknown }).petTimesMs = pet.slice(-8);
      }
    }
    const compacted = JSON.stringify(parsed);
    return utf8ByteLength(compacted) < utf8ByteLength(raw) ? compacted : raw;
  } catch {
    return raw;
  }
}

export interface InstantSaveStore {
  storage: SaveStorage;
  flush(): Promise<void>;
  bytesInUse(): number;
  lastError(): string | null;
  readonly writer: PlayerDataWriter;
}

/**
 * SaveStorage facade over Instant Games player data.
 * The store reads and writes synchronously; this facade keeps a memory copy and sends the
 * latest values to the player data writer. Reads always see the newest local state.
 */
export function createInstantSaveStorage(
  writer: PlayerDataWriter,
  initial: Record<string, string> = {},
  budgetBytes: number = PLAYER_DATA_BUDGET_BYTES,
): InstantSaveStore {
  const memory = new Map<string, string>();
  for (const key of PLAYER_DATA_KEYS) {
    const value = initial[key];
    if (typeof value === 'string' && value.length > 0) memory.set(key, value);
  }
  const totalBytes = (): number => {
    let bytes = 4;
    for (const [key, value] of memory) bytes += utf8ByteLength(key) + utf8ByteLength(value);
    return bytes;
  };
  const storage: SaveStorage = {
    getItem(key: string): string | null {
      const value = memory.get(key);
      return value === undefined ? null : value;
    },
    setItem(key: string, value: string): void {
      const isMain = key === BALANCE.SAVE_KEY;
      const next = isMain ? compactSaveJson(value, budgetBytes) : value;
      if (utf8ByteLength(next) > budgetBytes) {
        throw new Error('Save data is too large for player data.');
      }
      const previous = memory.get(key);
      memory.set(key, next);
      if (totalBytes() > budgetBytes) {
        if (!isMain) {
          // A backup that does not fit next to the main save stays out of player data.
          if (previous === undefined) memory.delete(key);
          else memory.set(key, previous);
          return;
        }
        // The main save wins. Drop the stored backup so both keys stay under the budget.
        if (memory.has(BALANCE.SAVE_BACKUP_KEY)) {
          memory.delete(BALANCE.SAVE_BACKUP_KEY);
          writer.enqueue(BALANCE.SAVE_BACKUP_KEY, '');
        }
      }
      writer.enqueue(key, next);
    },
    removeItem(key: string): void {
      if (memory.delete(key)) writer.enqueue(key, '');
    },
  };
  return {
    storage,
    writer,
    flush: () => writer.flush(),
    bytesInUse: totalBytes,
    lastError: () => writer.lastError,
  };
}

/**
 * Only https links on the allowlist may open, and only through the SDK helper.
 * The Facebook build has no outbound links today; this is the single gate if one is added later.
 */
export function isAllowedExternalUrl(url: string, allowlist: readonly string[]): boolean {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return false;
  }
  if (target.protocol !== 'https:') return false;
  return allowlist.some((entry) => {
    let allowed: URL;
    try {
      allowed = new URL(entry);
    } catch {
      return false;
    }
    if (allowed.protocol !== 'https:' || target.origin !== allowed.origin) return false;
    if (allowed.pathname === '/' || allowed.pathname === '') return true;
    return (
      target.pathname === allowed.pathname ||
      target.pathname.startsWith(allowed.pathname.endsWith('/') ? allowed.pathname : `${allowed.pathname}/`)
    );
  });
}

function normalizePlayerData(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of PLAYER_DATA_KEYS) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === 'string' && value.length > 0) out[key] = value;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Platform bridge
// ---------------------------------------------------------------------------------------------

export interface InstantPlatform {
  readonly mode: InstantRuntimeMode;
  readonly isMock: boolean;
  readonly progress: readonly number[];
  readonly playerDataError: string | null;
  /** Calls FBInstant.initializeAsync() and caches the supported API list. */
  initialize(): Promise<void>;
  /** Passes loading percent (0-100) to the host progress bar. Values only go up. */
  setLoadingProgress(percent: number): void;
  /** Calls FBInstant.startGameAsync() once. */
  startGame(): Promise<void>;
  onPause(callback: () => void): void;
  /** Reads the save and backup keys from player data. Returns {} when the read fails. */
  loadPlayerData(): Promise<Record<string, string>>;
  createStorage(initial: Record<string, string>): InstantSaveStore;
  /** Waits for queued player-data writes to finish. */
  flush(): Promise<void>;
  isApiSupported(name: string): boolean;
  /** Opens an allowlisted https link with FBInstant.openExternalLinkAsync when the host supports it. */
  openExternalLink(url: string, allowlist: readonly string[]): Promise<boolean>;
}

export function createInstantPlatform(
  win: InstantHostWindow = globalThis as unknown as InstantHostWindow,
): InstantPlatform {
  const mode = resolveInstantMode(win);
  let api: FBInstantLike;
  if (mode === 'sdk') {
    api = win.FBInstant as FBInstantLike;
  } else if (mode === 'mock') {
    let storage: SmallStorage | undefined;
    try {
      storage = win.localStorage;
    } catch {
      storage = undefined;
    }
    api = new MockFBInstant({ storage, storagePrefix: 'mpr_fb_mock:' });
  } else {
    throw new Error('The Instant Games SDK 8.0 did not load. Open the game inside the Instant Games player and try again.');
  }

  const progress: number[] = [];
  let supported: string[] = [];
  let supportedReady = false;
  let started = false;
  let saveStore: InstantSaveStore | null = null;
  let playerDataError: string | null = null;

  const readSupported = (): string[] => {
    if (supportedReady) return supported;
    try {
      const list = api.getSupportedAPIs();
      supported = Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
    } catch {
      supported = [];
    }
    supportedReady = true;
    return supported;
  };

  return {
    mode,
    get isMock(): boolean {
      return mode === 'mock';
    },
    progress,
    get playerDataError(): string | null {
      return playerDataError;
    },
    async initialize(): Promise<void> {
      await api.initializeAsync();
      readSupported();
    },
    setLoadingProgress(percent: number): void {
      if (!Number.isFinite(percent)) return;
      const value = Math.max(0, Math.min(100, Math.round(percent)));
      const last = progress.length > 0 ? progress[progress.length - 1] : -1;
      if (value <= last) return;
      progress.push(value);
      try {
        api.setLoadingProgress(value);
      } catch {
        // The host progress bar is best-effort.
      }
    },
    async startGame(): Promise<void> {
      if (started) return;
      started = true;
      await api.startGameAsync();
    },
    onPause(callback: () => void): void {
      try {
        api.onPause(callback);
      } catch {
        // Pause callbacks are optional on some hosts.
      }
    },
    async loadPlayerData(): Promise<Record<string, string>> {
      try {
        const raw = await api.player.getDataAsync([...PLAYER_DATA_KEYS]);
        return normalizePlayerData(raw);
      } catch (err) {
        // A failed read must not stop the game from opening.
        playerDataError = errorText(err);
        return {};
      }
    },
    createStorage(initial: Record<string, string>): InstantSaveStore {
      saveStore = createInstantSaveStorage(new PlayerDataWriter({ player: api.player }), initial);
      return saveStore;
    },
    flush(): Promise<void> {
      return saveStore ? saveStore.flush() : Promise.resolve();
    },
    isApiSupported(name: string): boolean {
      return readSupported().includes(name);
    },
    async openExternalLink(url: string, allowlist: readonly string[]): Promise<boolean> {
      if (mode !== 'sdk') return false;
      if (!isAllowedExternalUrl(url, allowlist)) return false;
      if (!readSupported().includes('openExternalLinkAsync')) return false;
      if (typeof api.openExternalLinkAsync !== 'function') return false;
      try {
        await api.openExternalLinkAsync(url);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/**
 * Wrap the preloader so loading percent also reaches the host progress bar, and the host's
 * startGameAsync() is called once the game is ready. A 6 second fallback opens the game even
 * if the host never answers.
 */
export function wrapPreloaderForInstant(raw: PreloaderController, platform: InstantPlatform): PreloaderController {
  let finishing = false;
  return {
    setProgress(pct: number, phase?: string): void {
      platform.setLoadingProgress(pct);
      raw.setProgress(pct, phase);
    },
    finish(): void {
      if (finishing) return;
      finishing = true;
      platform.setLoadingProgress(100);
      let closed = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const close = (): void => {
        if (closed) return;
        closed = true;
        if (timer !== undefined) clearTimeout(timer);
        raw.finish();
      };
      timer = setTimeout(close, 6000);
      void platform.startGame().catch(() => undefined).finally(close);
    },
    hideNow(): void {
      raw.hideNow();
    },
    waitForAssets(maxWaitMs?: number): Promise<void> {
      return raw.waitForAssets(maxWaitMs);
    },
  };
}
