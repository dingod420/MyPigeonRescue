import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { Store } from '../src/state/store';
import type { PreloaderController } from '../src/ui/preloader';
import {
  MAX_PLAYER_DATA_BYTES,
  MockFBInstant,
  PlayerDataWriter,
  compactSaveJson,
  createInstantPlatform,
  createInstantSaveStorage,
  isAllowedExternalUrl,
  resolveInstantMode,
  utf8ByteLength,
  wrapPreloaderForInstant,
  type InstantHostWindow,
  type InstantPlatform,
} from '../src/platform/fbInstant';

const tick = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 0));
const FRAME = { self: {}, top: {} } as InstantHostWindow;

function sdkPlatform(mock: MockFBInstant): InstantPlatform {
  return createInstantPlatform({ ...FRAME, FBInstant: mock });
}

function deferredPlayer(): {
  player: { setDataAsync(data: Record<string, string>): Promise<void>; flushDataAsync(): Promise<void> };
  calls: Array<{ data: Record<string, string>; resolve: () => void; reject: (err: unknown) => void }>;
} {
  const calls: Array<{ data: Record<string, string>; resolve: () => void; reject: (err: unknown) => void }> = [];
  return {
    player: {
      setDataAsync(data: Record<string, string>) {
        return new Promise<void>((resolve, reject) => {
          calls.push({ data: { ...data }, resolve, reject });
        });
      },
      flushDataAsync: async () => {},
    },
    calls,
  };
}

describe('resolveInstantMode', () => {
  it('uses the real SDK only inside a frame that has a complete SDK global', () => {
    expect(resolveInstantMode({ self: {}, top: {}, FBInstant: new MockFBInstant() })).toBe('sdk');
  });

  it('uses the mock strictly outside any frame, even when an SDK global exists', () => {
    const win: InstantHostWindow = { FBInstant: new MockFBInstant() };
    win.self = win;
    win.top = win;
    expect(resolveInstantMode(win)).toBe('mock');
  });

  it('refuses to run inside a frame without a usable SDK', () => {
    expect(resolveInstantMode({ self: {}, top: {} })).toBe('unavailable');
    expect(resolveInstantMode({ self: {}, top: {}, FBInstant: {} })).toBe('unavailable');
    expect(resolveInstantMode({ self: {}, top: {}, FBInstant: { initializeAsync: async () => {} } })).toBe('unavailable');
  });

  it('treats a cross-origin parent (window.top throws) as embedded', () => {
    const win: InstantHostWindow = { FBInstant: new MockFBInstant(), self: {} };
    Object.defineProperty(win, 'top', {
      get() {
        throw new Error('Blocked a frame from accessing a cross-origin frame.');
      },
    });
    expect(resolveInstantMode(win)).toBe('sdk');
    expect(resolveInstantMode({ self: {}, get top() { throw new Error('cross-origin'); } })).toBe('unavailable');
  });

  it('createInstantPlatform throws when embedded without the SDK', () => {
    expect(() => createInstantPlatform({ self: {}, top: {} })).toThrow(/SDK 8\.0/);
  });
});

describe('Instant Games lifecycle', () => {
  it('initializes, reports rising loading progress, starts once and forwards pause', async () => {
    const mock = new MockFBInstant();
    const platform = sdkPlatform(mock);
    expect(platform.mode).toBe('sdk');
    expect(platform.isMock).toBe(false);

    await platform.initialize();
    platform.setLoadingProgress(10);
    platform.setLoadingProgress(50);
    platform.setLoadingProgress(30); // ignored: progress only goes up
    platform.setLoadingProgress(150); // clamped to 100
    platform.setLoadingProgress(Number.NaN);

    expect(mock.progress).toEqual([10, 50, 100]);
    expect(platform.progress).toEqual([10, 50, 100]);

    await platform.startGame();
    await platform.startGame();
    expect(mock.calls.filter((call) => call === 'startGameAsync')).toHaveLength(1);
    expect(mock.started).toBe(true);

    let paused = 0;
    platform.onPause(() => {
      paused += 1;
    });
    mock.simulatePause();
    expect(paused).toBe(1);
    expect(mock.calls.indexOf('initializeAsync')).toBeLessThan(mock.calls.indexOf('startGameAsync'));
  });

  it('loads and saves through player data in the mocked SDK', async () => {
    const mock = new MockFBInstant({ data: { mpr_save: '{"a":1}', other: 'ignored', mpr_save_backup: '' } });
    const platform = sdkPlatform(mock);
    await platform.initialize();
    const data = await platform.loadPlayerData();
    expect(data).toEqual({ mpr_save: '{"a":1}' }); // empty backup and unknown keys are dropped
    expect(mock.calls).toContain('player.getDataAsync');

    const save = platform.createStorage(data);
    save.storage.setItem(BALANCE.SAVE_KEY, '{"a":2}');
    await platform.flush();
    expect(mock.snapshot().mpr_save).toBe('{"a":2}');
    expect(mock.calls).toContain('player.flushDataAsync');
    await platform.flush(); // nothing pending: resolves at once
  });

  it('returns empty data and keeps the error when the player-data read fails', async () => {
    const mock = new MockFBInstant();
    const platform = createInstantPlatform({
      ...FRAME,
      FBInstant: {
        initializeAsync: () => mock.initializeAsync(),
        setLoadingProgress: (p: number) => mock.setLoadingProgress(p),
        startGameAsync: () => mock.startGameAsync(),
        onPause: (cb: () => void) => mock.onPause(cb),
        getSupportedAPIs: () => mock.getSupportedAPIs(),
        player: {
          getDataAsync: async () => {
            throw { code: 'NETWORK_FAILURE', message: 'Player is offline.' };
          },
          setDataAsync: (data: Record<string, string>) => mock.player.setDataAsync(data),
          flushDataAsync: () => mock.player.flushDataAsync(),
        },
      },
    });
    await platform.initialize();
    expect(await platform.loadPlayerData()).toEqual({});
    expect(platform.playerDataError).toBe('NETWORK_FAILURE: Player is offline.');
  });

  it('mock persists to local storage only when it runs outside a frame', async () => {
    const backing = new Map<string, string>();
    const storage = {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => {
        backing.set(key, value);
      },
      removeItem: (key: string) => {
        backing.delete(key);
      },
    };
    const win: InstantHostWindow = { localStorage: storage };
    win.self = win;
    win.top = win;
    const platform = createInstantPlatform(win);
    expect(platform.mode).toBe('mock');
    expect(platform.isMock).toBe(true);
    await platform.initialize();
    expect(await platform.loadPlayerData()).toEqual({});

    const save = platform.createStorage({});
    save.storage.setItem(BALANCE.SAVE_KEY, '{"mock":true}');
    await platform.flush();
    expect(backing.get('mpr_fb_mock:mpr_save')).toBe('{"mock":true}');

    const again = await createInstantPlatform(win).loadPlayerData();
    expect(again).toEqual({ mpr_save: '{"mock":true}' });
  });
});

describe('PlayerDataWriter', () => {
  it('keeps one write in flight and merges updates that arrive during it', async () => {
    const { player, calls } = deferredPlayer();
    const writer = new PlayerDataWriter({ player });
    writer.enqueue('mpr_save', 'v1');
    expect(calls).toHaveLength(1);
    expect(calls[0].data).toEqual({ mpr_save: 'v1' });

    writer.enqueue('mpr_save', 'v2');
    writer.enqueue('mpr_save', 'v3');
    writer.enqueue('mpr_save_backup', 'b1');
    writer.enqueue('mpr_save', 'v4');
    expect(calls).toHaveLength(1); // still no overlap
    expect(writer.pending).toBe(2);

    let flushed = false;
    const done = writer.flush().then(() => {
      flushed = true;
    });
    calls[0].resolve();
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1].data).toEqual({ mpr_save: 'v4', mpr_save_backup: 'b1' });
    expect(flushed).toBe(false);

    calls[1].resolve();
    await done;
    expect(flushed).toBe(true);
    expect(writer.stats.writes).toBe(2);
    expect(writer.stats.failures).toBe(0);
    expect(writer.lastError).toBeNull();
    expect(writer.pending).toBe(0);
  });

  it('retries a failed write with the newest values instead of dropping them', async () => {
    const scheduled: Array<{ fn: () => void; ms: number }> = [];
    const written: Array<Record<string, string>> = [];
    let attempts = 0;
    const writer = new PlayerDataWriter({
      player: {
        setDataAsync: async (data: Record<string, string>) => {
          attempts += 1;
          if (attempts === 1) throw { code: 'PENDING_REQUEST', message: 'Another request is pending.' };
          written.push({ ...data });
        },
        flushDataAsync: async () => {},
      },
      retryDelayMs: 100,
      schedule: (fn, ms) => {
        scheduled.push({ fn, ms });
        return () => {};
      },
    });

    writer.enqueue('mpr_save', 'first');
    let flushed = false;
    const done = writer.flush().then(() => {
      flushed = true;
    });
    await tick();
    expect(writer.stats.failures).toBe(1);
    expect(writer.lastError).toContain('PENDING_REQUEST');
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].ms).toBe(100);
    expect(flushed).toBe(false);

    writer.enqueue('mpr_save', 'newest');
    scheduled[0].fn();
    await done;
    expect(flushed).toBe(true);
    expect(written).toEqual([{ mpr_save: 'newest' }]);
    expect(writer.stats.writes).toBe(1);
    expect(writer.lastError).toBeNull();
  });

  it('gives up after the last retry and still resolves flush()', async () => {
    const scheduled: Array<{ fn: () => void; ms: number }> = [];
    let attempts = 0;
    const writer = new PlayerDataWriter({
      player: {
        setDataAsync: async () => {
          attempts += 1;
          throw new Error('offline');
        },
        flushDataAsync: async () => {},
      },
      maxRetries: 2,
      retryDelayMs: 50,
      schedule: (fn, ms) => {
        scheduled.push({ fn, ms });
        return () => {};
      },
    });
    writer.enqueue('mpr_save', 'x');
    const done = writer.flush();
    await tick();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].ms).toBe(50);
    scheduled[0].fn();
    await tick();
    expect(scheduled).toHaveLength(2);
    expect(scheduled[1].ms).toBe(100);
    scheduled[1].fn();
    await done;
    expect(attempts).toBe(3);
    expect(writer.stats.failures).toBe(3);
    expect(writer.pending).toBe(0);
    expect(writer.lastError).toBe('offline');

    // A later save starts fresh with a short delay again.
    writer.enqueue('mpr_save', 'y');
    await tick();
    expect(scheduled).toHaveLength(3);
    expect(scheduled[2].ms).toBe(50);
    scheduled[2].fn();
    await tick();
    expect(scheduled).toHaveLength(4);
    expect(scheduled[3].ms).toBe(100);
  });
});

describe('save size guard', () => {
  it('leaves small saves untouched', () => {
    expect(compactSaveJson('{"a":1}', 900_000)).toBe('{"a":1}');
    expect(compactSaveJson('not json', 2)).toBe('not json');
  });

  it('trims alumni, pet timestamps and draw history when the save is over budget', () => {
    const raw = JSON.stringify({
      birds: [{ name: 'A', petTimesMs: Array.from({ length: 20 }, (_, i) => i) }],
      releasedAlumni: Array.from({ length: 25 }, (_, i) => ({ name: `R${i}`, morph: 'blue_bar', releasedAtMs: i })),
      adoptedAlumni: Array.from({ length: 25 }, (_, i) => ({ name: `D${i}`, morph: 'blue_bar', adopterName: 'X', adoptedAtMs: i })),
      drawHistory: Array.from({ length: 200 }, (_, i) => ({ i, note: 'row' })),
      small: true,
    });
    const budget = 4000;
    expect(utf8ByteLength(raw)).toBeGreaterThan(budget);
    const compacted = compactSaveJson(raw, budget);
    expect(utf8ByteLength(compacted)).toBeLessThanOrEqual(budget);
    const parsed = JSON.parse(compacted);
    expect(parsed.releasedAlumni).toHaveLength(BALANCE.MAX_ALUMNI);
    expect(parsed.releasedAlumni[0].name).toBe('R15');
    expect(parsed.adoptedAlumni).toHaveLength(BALANCE.MAX_ALUMNI);
    expect(parsed.drawHistory).toHaveLength(80);
    expect(parsed.birds[0].petTimesMs).toEqual([12, 13, 14, 15, 16, 17, 18, 19]);
    expect(parsed.small).toBe(true);
  });

  it('hydrates known keys, ignores unknown keys, and sends only changed keys', async () => {
    const written: Array<Record<string, string>> = [];
    const writer = new PlayerDataWriter({
      player: {
        setDataAsync: async (data) => {
          written.push({ ...data });
        },
        flushDataAsync: async () => {},
      },
    });
    const save = createInstantSaveStorage(writer, { mpr_save: '{"a":1}', mpr_save_backup: 'old', junk: 'x' }, 500);
    expect(save.storage.getItem('mpr_save')).toBe('{"a":1}');
    expect(save.storage.getItem('mpr_save_backup')).toBe('old');
    expect(save.storage.getItem('junk')).toBeNull();
    expect(save.storage.getItem('missing')).toBeNull();

    save.storage.setItem('mpr_save', '{"a":2}');
    await save.flush();
    expect(written).toEqual([{ mpr_save: '{"a":2}' }]);
    expect(save.storage.getItem('mpr_save')).toBe('{"a":2}');

    save.storage.removeItem('mpr_save_backup');
    await save.flush();
    expect(written[written.length - 1]).toEqual({ mpr_save_backup: '' });
    expect(save.storage.getItem('mpr_save_backup')).toBeNull();
  });

  it('rejects a main save over the budget and never stores a backup that does not fit', async () => {
    const written: Array<Record<string, string>> = [];
    const writer = new PlayerDataWriter({
      player: {
        setDataAsync: async (data) => {
          written.push({ ...data });
        },
        flushDataAsync: async () => {},
      },
    });
    const save = createInstantSaveStorage(writer, { mpr_save: 'x'.repeat(50) }, 100);
    expect(() => save.storage.setItem('mpr_save', 'z'.repeat(200))).toThrow(/too large/);
    expect(save.storage.getItem('mpr_save')).toBe('x'.repeat(50));

    save.storage.setItem('mpr_save_backup', 'b'.repeat(91)); // 50 + 91 + names > 100
    await save.flush();
    expect(save.storage.getItem('mpr_save_backup')).toBeNull();
    expect(written).toEqual([]);
  });

  it('drops the stored backup when a bigger main save fills the budget', async () => {
    const written: Array<Record<string, string>> = [];
    const writer = new PlayerDataWriter({
      player: {
        setDataAsync: async (data) => {
          written.push({ ...data });
        },
        flushDataAsync: async () => {},
      },
    });
    const save = createInstantSaveStorage(writer, { mpr_save: 'a'.repeat(50), mpr_save_backup: 'b'.repeat(40) }, 130);
    save.storage.setItem('mpr_save', 'c'.repeat(90));
    await save.flush();
    expect(Object.assign({}, ...written)).toEqual({ mpr_save: 'c'.repeat(90), mpr_save_backup: '' });
    expect(save.storage.getItem('mpr_save_backup')).toBeNull();
    expect(save.bytesInUse()).toBeLessThanOrEqual(130);
  });

  it('compacts a growing save in the facade before it reaches player data', async () => {
    const written: Array<Record<string, string>> = [];
    const writer = new PlayerDataWriter({
      player: {
        setDataAsync: async (data) => {
          written.push({ ...data });
        },
        flushDataAsync: async () => {},
      },
    });
    const budget = 2500;
    const save = createInstantSaveStorage(writer, {}, budget);
    const huge = JSON.stringify({
      level: 7,
      releasedAlumni: Array.from({ length: 40 }, (_, i) => ({ name: `R${i}`, morph: 'blue_bar', releasedAtMs: i })),
      drawHistory: Array.from({ length: 120 }, (_, i) => ({ i, note: 'row' })),
    });
    expect(utf8ByteLength(huge)).toBeGreaterThan(budget);
    save.storage.setItem('mpr_save', huge);
    await save.flush();
    const persisted = written[0].mpr_save;
    expect(utf8ByteLength(persisted)).toBeLessThanOrEqual(budget);
    expect(JSON.parse(persisted).releasedAlumni).toHaveLength(BALANCE.MAX_ALUMNI);
    expect(JSON.parse(persisted).level).toBe(7);
  });
});

describe('external link gate', () => {
  it('allows only https links whose origin and path match the allowlist', () => {
    const allow = ['https://example.org/privacy', 'https://support.example.com/'];
    expect(isAllowedExternalUrl('https://example.org/privacy', allow)).toBe(true);
    expect(isAllowedExternalUrl('https://support.example.com/help', allow)).toBe(true);
    expect(isAllowedExternalUrl('https://example.org/privacy/extra', allow)).toBe(true);
    expect(isAllowedExternalUrl('https://example.org/privacy-other', allow)).toBe(false);
    expect(isAllowedExternalUrl('http://example.org/privacy', allow)).toBe(false);
    expect(isAllowedExternalUrl('https://evil.example/privacy', allow)).toBe(false);
    expect(isAllowedExternalUrl('https://example.org/privacy', [])).toBe(false);
    expect(isAllowedExternalUrl('not a url', allow)).toBe(false);
    expect(isAllowedExternalUrl('https://example.org/', ['not a url'])).toBe(false);
  });

  it('opens links only through the SDK when getSupportedAPIs includes openExternalLinkAsync', async () => {
    const opened: string[] = [];
    const mock = new MockFBInstant();
    const supported = [...mock.getSupportedAPIs(), 'openExternalLinkAsync'];
    const sdkWithLinks = {
      initializeAsync: () => mock.initializeAsync(),
      setLoadingProgress: (p: number) => mock.setLoadingProgress(p),
      startGameAsync: () => mock.startGameAsync(),
      onPause: (cb: () => void) => mock.onPause(cb),
      getSupportedAPIs: () => supported,
      openExternalLinkAsync: async (url: string) => {
        if (url.includes('cancel')) throw { code: 'USER_INPUT' };
        opened.push(url);
      },
      player: mock.player,
    };
    const platform = createInstantPlatform({ ...FRAME, FBInstant: sdkWithLinks });
    await platform.initialize();
    const allow = ['https://example.org/privacy'];
    expect(platform.isApiSupported('openExternalLinkAsync')).toBe(true);
    expect(await platform.openExternalLink('https://example.org/privacy', allow)).toBe(true);
    expect(opened).toEqual(['https://example.org/privacy']);
    expect(await platform.openExternalLink('https://example.org/cancel', ['https://example.org/cancel'])).toBe(false);
    expect(await platform.openExternalLink('https://other.example/privacy', allow)).toBe(false);
    expect(await platform.openExternalLink('http://example.org/privacy', allow)).toBe(false);
    expect(opened).toHaveLength(1);

    // Host without the API in getSupportedAPIs: never called.
    const sdkNoLinks = { ...sdkWithLinks, getSupportedAPIs: () => mock.getSupportedAPIs() };
    const platformNoLinks = createInstantPlatform({ ...FRAME, FBInstant: sdkNoLinks });
    await platformNoLinks.initialize();
    expect(platformNoLinks.isApiSupported('openExternalLinkAsync')).toBe(false);
    expect(await platformNoLinks.openExternalLink('https://example.org/privacy', allow)).toBe(false);
  });

  it('never opens links in the local mock', async () => {
    const win: InstantHostWindow = {};
    win.self = win;
    win.top = win;
    const platform = createInstantPlatform(win);
    await platform.initialize();
    expect(platform.mode).toBe('mock');
    expect(await platform.openExternalLink('https://example.org/privacy', ['https://example.org/privacy'])).toBe(false);
  });
});

describe('preloader bridge', () => {
  it('forwards progress and waits for startGameAsync before finishing', async () => {
    const rawCalls: string[] = [];
    const raw: PreloaderController = {
      setProgress: (pct, phase) => rawCalls.push(`progress:${pct}:${phase ?? ''}`),
      finish: () => rawCalls.push('finish'),
      hideNow: () => rawCalls.push('hideNow'),
      waitForAssets: async () => {},
    };
    const mock = new MockFBInstant();
    const platform = sdkPlatform(mock);
    await platform.initialize();
    const wrapped = wrapPreloaderForInstant(raw, platform);
    wrapped.setProgress(34, 'Folding the vet wraps…');
    expect(rawCalls).toEqual(['progress:34:Folding the vet wraps…']);
    expect(mock.progress).toEqual([34]);

    wrapped.finish();
    wrapped.finish(); // only once
    expect(rawCalls).toEqual(['progress:34:Folding the vet wraps…']);
    await tick();
    expect(mock.progress).toEqual([34, 100]);
    expect(mock.calls.filter((call) => call === 'startGameAsync')).toHaveLength(1);
    expect(rawCalls).toEqual(['progress:34:Folding the vet wraps…', 'finish']);
  });
});

describe('Store over Instant Games player data', () => {
  it('saves to player data and loads the same sanctuary again', async () => {
    const now = 1_760_000_000_000;
    const mock = new MockFBInstant();
    const platform = sdkPlatform(mock);
    await platform.initialize();
    const loaded = await platform.loadPlayerData();
    const save = platform.createStorage(loaded);
    const store = new Store({ storage: save.storage, now: () => now, rng: () => 0.5 });
    store.state.level = 4;
    store.state.rescuePoints = 123;
    expect(store.saveNow()).toBe(true);

    // Several quick saves in a row collapse into one write.
    store.state.rescuePoints = 124;
    expect(store.saveNow()).toBe(true);
    await platform.flush();

    const snapshot = mock.snapshot();
    expect(typeof snapshot.mpr_save).toBe('string');
    expect(save.bytesInUse()).toBeLessThan(MAX_PLAYER_DATA_BYTES);
    expect(save.lastError()).toBeNull();
    const writes = mock.calls.filter((call) => call === 'player.setDataAsync').length;
    expect(writes).toBeLessThanOrEqual(2);

    const mock2 = new MockFBInstant({ data: snapshot });
    const platform2 = sdkPlatform(mock2);
    await platform2.initialize();
    const loaded2 = await platform2.loadPlayerData();
    const save2 = platform2.createStorage(loaded2);
    const store2 = new Store({ storage: save2.storage, now: () => now + 60_000, rng: () => 0.5 });
    expect(store2.state.level).toBe(4);
    expect(store2.state.rescuePoints).toBe(124);
    expect(store2.state.birds.length).toBe(store.state.birds.length);
  });
});
