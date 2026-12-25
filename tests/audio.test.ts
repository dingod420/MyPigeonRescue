import { describe, expect, it } from 'vitest';
import { AudioManager, EARLY_AUDIO_KEY, ambienceProfileFor, musicMoodFor, silentWavDataUrl, type AmbienceContext } from '../src/engine/audio';
import { normalizeState } from '../src/state/save';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

function ctx(over: Partial<AmbienceContext> = {}): AmbienceContext {
  return { view: 'room', roomId: 'room_1', weatherOn: false, weatherPreset: 'morning', isNight: false, zoneId: 'park_plaza', ...over };
}

describe('Wave 3 — audio scene helpers', () => {
  it('picks the room ambience for rescue rooms, day or night', () => {
    expect(ambienceProfileFor(ctx())).toBe('room_day');
    expect(ambienceProfileFor(ctx({ isNight: true }))).toBe('room_night');
    expect(ambienceProfileFor(ctx({ roomId: 'room_2' }))).toBe('room_day');
  });

  it('picks aviary ambience from weather preset, falling back to day/night sky', () => {
    const av = { roomId: 'aviary_1' };
    expect(ambienceProfileFor(ctx({ ...av, weatherOn: true, weatherPreset: 'morning' }))).toBe('aviary_day');
    expect(ambienceProfileFor(ctx({ ...av, weatherOn: true, weatherPreset: 'golden_hour' }))).toBe('aviary_golden');
    expect(ambienceProfileFor(ctx({ ...av, weatherOn: true, weatherPreset: 'dusk' }))).toBe('aviary_dusk');
    expect(ambienceProfileFor(ctx({ ...av, weatherOn: true, weatherPreset: 'rain' }))).toBe('aviary_rain');
    expect(ambienceProfileFor(ctx({ ...av, weatherOn: true, weatherPreset: 'snow' }))).toBe('aviary_snow');
    // Weather setting off ignores the stored preset.
    expect(ambienceProfileFor(ctx({ ...av, weatherOn: false, weatherPreset: 'rain' }))).toBe('aviary_day');
    expect(ambienceProfileFor(ctx({ ...av, weatherOn: false, isNight: true }))).toBe('aviary_night');
    expect(ambienceProfileFor(ctx({ ...av, weatherOn: true, weatherPreset: 'morning', isNight: true }))).toBe('aviary_day');
  });

  it('picks city ambience per city zone with a safe park fallback', () => {
    expect(ambienceProfileFor(ctx({ view: 'city', zoneId: 'park_plaza' }))).toBe('city_park');
    expect(ambienceProfileFor(ctx({ view: 'city', zoneId: 'rooftop_terrace' }))).toBe('city_rooftop');
    expect(ambienceProfileFor(ctx({ view: 'city', zoneId: 'train_station' }))).toBe('city_station');
    expect(ambienceProfileFor(ctx({ view: 'city', zoneId: 'winter_plaza' }))).toBe('city_winter');
    expect(ambienceProfileFor(ctx({ view: 'city', zoneId: 'unknown_zone' }))).toBe('city_park');
    expect(ambienceProfileFor(ctx({ view: 'city', zoneId: undefined }))).toBe('city_park');
  });

  it('picks the music mood for each view, room, weather and time of day', () => {
    expect(musicMoodFor(ctx())).toBe('cozy');
    expect(musicMoodFor(ctx({ isNight: true }))).toBe('night');
    expect(musicMoodFor(ctx({ roomId: 'room_2', isNight: true }))).toBe('night');
    expect(musicMoodFor(ctx({ view: 'city', zoneId: 'train_station' }))).toBe('city');
    expect(musicMoodFor(ctx({ view: 'city', isNight: true }))).toBe('city');

    const av = { roomId: 'aviary_1' };
    expect(musicMoodFor(ctx({ ...av, weatherOn: true, weatherPreset: 'morning' }))).toBe('aviary');
    expect(musicMoodFor(ctx({ ...av, weatherOn: true, weatherPreset: 'golden_hour' }))).toBe('aviary');
    expect(musicMoodFor(ctx({ ...av, weatherOn: true, weatherPreset: 'dusk' }))).toBe('night');
    expect(musicMoodFor(ctx({ ...av, weatherOn: true, weatherPreset: 'rain' }))).toBe('night');
    expect(musicMoodFor(ctx({ ...av, weatherOn: true, weatherPreset: 'snow' }))).toBe('night');
    // Weather off: day is aviary, night is night.
    expect(musicMoodFor(ctx({ ...av, weatherOn: false, weatherPreset: 'rain' }))).toBe('aviary');
    expect(musicMoodFor(ctx({ ...av, weatherOn: false, isNight: true }))).toBe('night');
    expect(musicMoodFor(ctx({ ...av, weatherOn: false }))).toBe('aviary');
  });

  it('ambienceVol defaults to 0.7, clamps bad values and survives save normalization', () => {
    const { store } = makeStore(31, T);
    expect(store.state.settings.ambienceVol).toBe(0.7);

    store.setSettings({ ambienceVol: 0.35 });
    expect(store.state.settings.ambienceVol).toBe(0.35);
    store.setSettings({ ambienceVol: 5 });
    expect(store.state.settings.ambienceVol).toBe(1);
    store.setSettings({ ambienceVol: -2 });
    expect(store.state.settings.ambienceVol).toBe(0);
    store.setSettings({ ambienceVol: Number.NaN });
    expect(store.state.settings.ambienceVol).toBe(0.7);

    store.setSettings({ ambienceVol: 0.4 });
    const raw: any = JSON.parse(JSON.stringify(store.state));
    expect(normalizeState(raw, T).settings.ambienceVol).toBe(0.4);

    const missing: any = JSON.parse(JSON.stringify(store.state));
    delete missing.settings.ambienceVol;
    expect(normalizeState(missing, T).settings.ambienceVol).toBe(0.7);

    const bad: any = JSON.parse(JSON.stringify(store.state));
    bad.settings.ambienceVol = 'loud';
    expect(normalizeState(bad, T).settings.ambienceVol).toBe(0);

    const over: any = JSON.parse(JSON.stringify(store.state));
    over.settings.ambienceVol = 9;
    expect(normalizeState(over, T).settings.ambienceVol).toBe(1);
  });

  it('asks iPhone for the media playback audio session while sound is on, and returns to auto when muted or locked', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const session = { type: 'auto' };
    Object.defineProperty(globalThis, 'navigator', { value: { audioSession: session }, configurable: true, writable: true });
    try {
      const a = new AudioManager();
      const base = { musicVol: 0.5, sfxVol: 0.5, ambienceVol: 0.5, muted: false, useCustomMusic: false } as any;
      // Before the first tap there is no AudioContext yet, so leave the page on auto.
      a.applySettings(base);
      expect(session.type).toBe('auto');
      // After unlock + unmuted, the page asks for media playback (ignores the Ring/Silent switch).
      (a as any).unlocked = true;
      a.applySettings(base);
      expect(session.type).toBe('playback');
      // Mute all sound: go back to auto so other apps can play.
      a.applySettings({ ...base, muted: true });
      expect(session.type).toBe('auto');
      a.applySettings({ ...base, muted: false });
      expect(session.type).toBe('playback');
      // A locked manager (failed unlock) never asks for playback.
      (a as any).unlocked = false;
      a.applySettings(base);
      expect(session.type).toBe('auto');
    } finally {
      if (original) Object.defineProperty(globalThis, 'navigator', original);
      else delete (globalThis as any).navigator;
    }
  });

  it('asks iPhone for the playback session before the AudioContext exists, heals a silent tab and keeps a silent audio element', async () => {
    const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
    const writes: string[] = [];
    const log: string[] = [];
    const session = {
      _t: 'auto',
      get type(): string { return this._t; },
      set type(v: string) { this._t = v; writes.push(v); },
    };
    const param = () => ({
      value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
    });
    class FakeAudioContext {
      state = 'suspended';
      sampleRate = 100;
      currentTime = 0;
      destination = {};
      constructor() { log.push(`ctx:${session.type}`); }
      createGain() { return { gain: param(), connect() {}, disconnect() {} }; }
      createDynamicsCompressor() {
        return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect() {} };
      }
      createBuffer(ch: number, len: number) {
        const data = Array.from({ length: ch }, () => new Float32Array(len));
        return { length: len, getChannelData: (i: number) => data[i] };
      }
      createBufferSource() { return { buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} }; }
      createBiquadFilter() { return { type: 'lowpass', frequency: param(), Q: param(), connect() {} }; }
      createOscillator() { return { type: 'sine', frequency: param(), connect() {}, start() {}, stop() {} }; }
      addEventListener() {}
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
    }
    class FakeAudio {
      src: string; loop = false; preload = ''; paused = true; plays = 0;
      constructor(src = '') { this.src = src; }
      setAttribute() {}
      play() { this.paused = false; this.plays++; return Promise.resolve(); }
      pause() { this.paused = true; }
    }
    const tick = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 10); });
    Object.defineProperty(globalThis, 'navigator', { value: { audioSession: session }, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'window', { value: { AudioContext: FakeAudioContext, setTimeout: () => 0 }, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'Audio', { value: FakeAudio, configurable: true, writable: true });
    try {
      const a = new AudioManager();
      const base = { musicVol: 0.5, sfxVol: 0.5, ambienceVol: 0.5, muted: false, useCustomMusic: false } as any;
      await a.unlock();
      // 1) The playback session is already active when the AudioContext is built.
      expect(log).toEqual(['ctx:playback']);
      // 2) Unlock cycles ambient -> playback once, so a silent iPhone tab re-applies the session.
      expect(writes.slice(0, 2)).toEqual(['playback', 'ambient']);
      await tick();
      expect(session.type).toBe('playback');
      expect(writes[writes.length - 1]).toBe('playback');
      expect(a.isUnlocked).toBe(true);
      // 3) The silent keeper <audio> loops and plays inside the first gesture.
      const keeper = (a as any).keeper as FakeAudio;
      expect(keeper.src.startsWith('data:audio/wav;base64,')).toBe(true);
      expect(keeper.loop).toBe(true);
      expect(keeper.paused).toBe(false);
      expect(keeper.plays).toBe(1);
      // 4) Mute pauses the keeper; unmute plays it again.
      a.applySettings({ ...base, muted: true });
      expect(keeper.paused).toBe(true);
      a.applySettings(base);
      expect(keeper.paused).toBe(false);
      // 5) Hide stops the keeper; the next tap restarts the context and the keeper.
      a.suspend();
      expect(keeper.paused).toBe(true);
      expect((a as any).ctx.state).toBe('suspended');
      await a.resume(true);
      await tick();
      expect((a as any).ctx.state).toBe('running');
      expect(keeper.paused).toBe(false);
      expect(session.type).toBe('playback');
    } finally {
      if (origNav) Object.defineProperty(globalThis, 'navigator', origNav); else delete (globalThis as any).navigator;
      if (origWin) Object.defineProperty(globalThis, 'window', origWin); else delete (globalThis as any).window;
      if (origAudio) Object.defineProperty(globalThis, 'Audio', origAudio); else delete (globalThis as any).Audio;
    }
  });

  it('builds a valid silent WAV data URL for the iPhone session keeper', () => {
    const url = silentWavDataUrl();
    expect(url.startsWith('data:audio/wav;base64,')).toBe(true);
    const bin = atob(url.split(',')[1]);
    expect(bin.length).toBe(44 + 4410);
    expect(bin.slice(0, 4)).toBe('RIFF');
    expect(bin.slice(8, 12)).toBe('WAVE');
  });

  it('plays the mix through an <audio> element when an iPhone runs the game inside an iframe, and falls back to the speakers if that fails', async () => {
    const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
    const param = () => ({
      value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
    });
    const connected: any[] = [];
    const destination = { tag: 'speakers' };
    const session = {
      _t: 'auto',
      get type(): string { return this._t; },
      set type(v: string) { this._t = v; },
    };
    let sessionAtCtx = '';
    class FakeAudioContext {
      state = 'suspended';
      sampleRate = 100;
      currentTime = 0;
      destination = destination;
      streamDest = { tag: 'streamDest', stream: { id: 'mix' } };
      constructor() { sessionAtCtx = session.type; }
      createGain() { return { gain: param(), connect() {}, disconnect() {} }; }
      createDynamicsCompressor() {
        return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect(t: any) { connected.push(t); }, disconnect() {} };
      }
      createMediaStreamDestination() { return this.streamDest; }
      createBuffer(ch: number, len: number) {
        const data = Array.from({ length: ch }, () => new Float32Array(len));
        return { length: len, getChannelData: (i: number) => data[i] };
      }
      createBufferSource() { return { buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} }; }
      createBiquadFilter() { return { type: 'lowpass', frequency: param(), Q: param(), connect() {} }; }
      createOscillator() { return { type: 'sine', frequency: param(), connect() {}, start() {}, stop() {} }; }
      addEventListener() {}
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
    }
    class FakeAudio {
      static rejectNext = false;
      static made: FakeAudio[] = [];
      srcObject: any = null;
      paused = true;
      loop = false;
      preload = '';
      src = '';
      constructor(src = '') { this.src = src; FakeAudio.made.push(this); }
      setAttribute() {}
      play() {
        if (FakeAudio.rejectNext) { FakeAudio.rejectNext = false; return Promise.reject(new Error('blocked')); }
        this.paused = false;
        return Promise.resolve();
      }
      pause() { this.paused = true; }
    }
    const tick = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 10); });
    Object.defineProperty(globalThis, 'navigator', {
      value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15', platform: 'iPhone', maxTouchPoints: 5, audioSession: session },
      configurable: true, writable: true,
    });
    const fakeWindow: any = { AudioContext: FakeAudioContext, Audio: FakeAudio, setTimeout: () => 0, top: {} };
    Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'Audio', { value: FakeAudio, configurable: true, writable: true });
    try {
      // 1) Inside an iframe on iPhone: the mix goes to a stream <audio> element, not straight to the speakers.
      const a = new AudioManager();
      await a.unlock();
      // The preview frame must not ask for the media playback session before the context exists.
      expect(sessionAtCtx).toBe('auto');
      const bridge = (a as any).bridgeEl as FakeAudio;
      expect(bridge).toBeInstanceOf(FakeAudio);
      expect(bridge.srcObject).toEqual((a as any).streamDest.stream);
      expect(bridge.paused).toBe(false);
      expect(connected).toContain((a as any).streamDest);
      expect(connected).not.toContain(destination);
      expect((a as any).keeper).toBeNull();
      // 2) If that element cannot play, the mix goes straight to the speakers and the silent keeper starts.
      FakeAudio.rejectNext = true;
      const b = new AudioManager();
      await b.unlock();
      await tick();
      expect((b as any).bridgeEl).toBeNull();
      expect(connected).toContain(destination);
      expect((b as any).keeper).toBeInstanceOf(FakeAudio);
      expect(((b as any).keeper as FakeAudio).paused).toBe(false);
    } finally {
      if (origNav) Object.defineProperty(globalThis, 'navigator', origNav); else delete (globalThis as any).navigator;
      if (origWin) Object.defineProperty(globalThis, 'window', origWin); else delete (globalThis as any).window;
      if (origAudio) Object.defineProperty(globalThis, 'Audio', origAudio); else delete (globalThis as any).Audio;
    }
  });

  it('retryResume safely tries again from a later event of the same tap when the first start was blocked', async () => {
    const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
    let allow = false;
    const param = () => ({
      value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
    });
    class FakeAudioContext {
      state = 'suspended';
      sampleRate = 100;
      currentTime = 0;
      destination = {};
      createGain() { return { gain: param(), connect() {}, disconnect() {} }; }
      createDynamicsCompressor() {
        return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect() {} };
      }
      createBuffer(ch: number, len: number) {
        const data = Array.from({ length: ch }, () => new Float32Array(len));
        return { length: len, getChannelData: (i: number) => data[i] };
      }
      createBufferSource() { return { buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} }; }
      createBiquadFilter() { return { type: 'lowpass', frequency: param(), Q: param(), connect() {} }; }
      createOscillator() { return { type: 'sine', frequency: param(), connect() {}, start() {}, stop() {} }; }
      addEventListener() {}
      resume() { if (allow) this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
    }
    class FakeAudio {
      paused = true; loop = false; preload = ''; src = '';
      constructor(src = '') { this.src = src; }
      setAttribute() {}
      play() { this.paused = false; return Promise.resolve(); }
      pause() { this.paused = true; }
    }
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'window', { value: { AudioContext: FakeAudioContext, Audio: FakeAudio, setTimeout: () => 0 }, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'Audio', { value: FakeAudio, configurable: true, writable: true });
    try {
      const lazy = new AudioManager();
      expect(() => lazy.retryResume()).not.toThrow(); // safe before the first tap
      const a = new AudioManager();
      let runningChanges = 0;
      a.onRunningChange = () => { runningChanges++; };
      await a.unlock();
      // The browser kept the context suspended (first attempt blocked)...
      expect(a.isUnlocked).toBe(false);
      expect(a.isBlocked).toBe(true);
      const before = runningChanges;
      expect(before).toBeGreaterThan(0);
      // ...then a later event of the same tap (click after pointerup) lets it start.
      allow = true;
      a.retryResume();
      expect(a.isUnlocked).toBe(true);
      expect(a.isBlocked).toBe(false);
      expect(runningChanges).toBe(before + 1);
    } finally {
      if (origNav) Object.defineProperty(globalThis, 'navigator', origNav); else delete (globalThis as any).navigator;
      if (origWin) Object.defineProperty(globalThis, 'window', origWin); else delete (globalThis as any).window;
      if (origAudio) Object.defineProperty(globalThis, 'Audio', origAudio); else delete (globalThis as any).Audio;
    }
  });

  it('AudioManager starts locked with a cozy mood, records scene changes before unlock and plays safely while locked', () => {
    const a = new AudioManager();
    expect(a.isUnlocked).toBe(false);
    expect(a.currentMood).toBe('cozy');
    expect(a.currentAmbience).toBe('silent');
    a.play('buy');
    a.play('unlock');
    a.coo(0.2);
    a.updateAmbience(10);
    expect(() => a.setMusicMood('aviary')).not.toThrow();
    expect(a.currentMood).toBe('aviary');
    a.setMusicMood('aviary');
    a.setMusicMood('night');
    expect(a.currentMood).toBe('night');
    a.setAmbience('aviary_rain');
    expect(a.currentAmbience).toBe('aviary_rain');
    a.setAmbience('aviary_rain');
    expect(a.currentAmbience).toBe('aviary_rain');
    expect(a.isUnlocked).toBe(false);
    expect(() => a.suspend()).not.toThrow();
    expect(() => a.applySettings({ ...({} as any), musicVol: 0.5, sfxVol: 0.5, ambienceVol: 0.5, muted: true, useCustomMusic: false })).not.toThrow();
  });
});

describe('early audio seed (loading-screen tap before the bundle loads)', () => {
  it('adopts the seeded AudioContext and iPhone preview bridge instead of creating new ones', async () => {
    const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
    const param = () => ({
      value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
    });
    const connected: any[] = [];
    const destination = { tag: 'speakers' };
    class FakeAudioContext {
      state = 'running';
      sampleRate = 100;
      currentTime = 0;
      destination = destination;
      streamDest = { tag: 'seededStream', stream: { id: 'seeded-mix' } };
      createGain() { return { gain: param(), connect() {}, disconnect() {} }; }
      createDynamicsCompressor() {
        return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect(t: any) { connected.push(t); }, disconnect() {} };
      }
      createMediaStreamDestination() { return this.streamDest; }
      createBuffer(ch: number, len: number) {
        const data = Array.from({ length: ch }, () => new Float32Array(len));
        return { length: len, getChannelData: (i: number) => data[i] };
      }
      createBufferSource() { return { buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} }; }
      createBiquadFilter() { return { type: 'lowpass', frequency: param(), Q: param(), connect() {} }; }
      createOscillator() { return { type: 'sine', frequency: param(), connect() {}, start() {}, stop() {} }; }
      addEventListener() {}
      resume() { this.state = 'running'; return Promise.resolve(); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
    }
    const seededCtx = new FakeAudioContext();
    const seededEl = {
      srcObject: seededCtx.streamDest.stream as any,
      paused: false,
      setAttribute() {},
      play() { this.paused = false; return Promise.resolve(); },
      pause() { this.paused = true; },
    };
    const madeAudios: any[] = [];
    class FakeAudio {
      src = '';
      paused = true;
      constructor(src = '') { this.src = src; madeAudios.push(this); }
      setAttribute() {}
      play() { this.paused = false; return Promise.resolve(); }
      pause() { this.paused = true; }
    }
    const fakeWindow: any = { AudioContext: FakeAudioContext, Audio: FakeAudio, setTimeout: () => 0, top: {} };
    fakeWindow[EARLY_AUDIO_KEY] = { ctx: seededCtx, dest: seededCtx.streamDest, el: seededEl };
    Object.defineProperty(globalThis, 'navigator', {
      value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15', platform: 'iPhone', maxTouchPoints: 5 },
      configurable: true, writable: true,
    });
    Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'Audio', { value: FakeAudio, configurable: true, writable: true });
    try {
      const a = new AudioManager();
      expect(a.hasEarlyAudio).toBe(true);
      await a.unlock();
      expect(a.isUnlocked).toBe(true);
      expect((a as any).ctx).toBe(seededCtx);
      expect((a as any).bridgeEl).toBe(seededEl);
      expect(seededEl.srcObject).toBe(seededCtx.streamDest.stream);
      expect(seededEl.paused).toBe(false);
      expect(connected).toContain(seededCtx.streamDest);
      expect(connected).not.toContain(destination);
      expect((a as any).keeper).toBeNull();
      expect(madeAudios).toHaveLength(0);
      expect(fakeWindow[EARLY_AUDIO_KEY]).toBeUndefined();
      expect(a.hasEarlyAudio).toBe(false);
    } finally {
      if (origNav) Object.defineProperty(globalThis, 'navigator', origNav); else delete (globalThis as any).navigator;
      if (origWin) Object.defineProperty(globalThis, 'window', origWin); else delete (globalThis as any).window;
      if (origAudio) Object.defineProperty(globalThis, 'Audio', origAudio); else delete (globalThis as any).Audio;
    }
  });
});
