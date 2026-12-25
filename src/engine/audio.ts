import type { Settings, WeatherPreset } from '../state/types';
import { cooSyllables, type BirdVoice, type CooSyllablePlan } from '../systems/coos';

type SfxName =
  | 'click' | 'toggle' | 'open' | 'close' | 'snip' | 'success' | 'error' | 'penalty'
  | 'heart' | 'coin' | 'levelUp' | 'coo' | 'scuffle' | 'splash' | 'spray' | 'draw' | 'crate'
  | 'release' | 'miss' | 'capture' | 'tada' | 'page' | 'tickGood' | 'tickBad' | 'pour' | 'wipe' | 'sparkle' | 'egg' | 'wheelTick'
  | 'place' | 'pickup' | 'rotate' | 'window' | 'buy' | 'unlock' | 'sweep' | 'toss' | 'treat' | 'drip' | 'scale' | 'hatch' | 'weather' | 'chirp' | 'party' | 'egg_tap';

const CUSTOM_AUDIO_MANIFEST = 'audio/manifest.json';

// ---- Wave 3: context helpers (pure, unit-tested) -----------------------------------------

export type MusicMood = 'cozy' | 'aviary' | 'city' | 'night';

export type AmbienceProfile =
  | 'silent' | 'room_day' | 'room_night'
  | 'aviary_day' | 'aviary_golden' | 'aviary_dusk' | 'aviary_rain' | 'aviary_snow' | 'aviary_night'
  | 'city_park' | 'city_rooftop' | 'city_station' | 'city_winter';

export interface AmbienceContext {
  view: 'room' | 'city';
  roomId: string;
  weatherOn: boolean;
  weatherPreset: WeatherPreset;
  isNight: boolean;
  zoneId?: string;
}

/** Which environment-noise mix fits the current screen, room and weather. */
export function ambienceProfileFor(c: AmbienceContext): AmbienceProfile {
  if (c.view === 'city') {
    switch (c.zoneId) {
      case 'rooftop_terrace': return 'city_rooftop';
      case 'train_station': return 'city_station';
      case 'winter_plaza': return 'city_winter';
      default: return 'city_park';
    }
  }
  if (c.roomId === 'aviary_1') {
    if (c.weatherOn) {
      switch (c.weatherPreset) {
        case 'morning': return 'aviary_day';
        case 'golden_hour': return 'aviary_golden';
        case 'dusk': return 'aviary_dusk';
        case 'rain': return 'aviary_rain';
        case 'snow': return 'aviary_snow';
        default: break;
      }
    }
    return c.isNight ? 'aviary_night' : 'aviary_day';
  }
  return c.isNight ? 'room_night' : 'room_day';
}

/** Which background-music track fits the current screen, room and weather. */
export function musicMoodFor(c: AmbienceContext): MusicMood {
  if (c.view === 'city') return 'city';
  if (c.roomId === 'aviary_1') {
    if (c.weatherOn && (c.weatherPreset === 'dusk' || c.weatherPreset === 'rain' || c.weatherPreset === 'snow')) return 'night';
    return c.isNight ? 'night' : 'aviary';
  }
  return c.isNight ? 'night' : 'cozy';
}

type AmbienceLayerName =
  | 'roomTone' | 'breeze' | 'leaves' | 'rain' | 'rainLow' | 'wind' | 'traffic' | 'trafficMid' | 'crickets';

const AMBIENCE_LAYER_BASE: Record<AmbienceLayerName, number> = {
  roomTone: 0.13, breeze: 0.13, leaves: 0.05, rain: 0.32, rainLow: 0.16, wind: 0.26, traffic: 0.24, trafficMid: 0.085, crickets: 0.02,
};
/** Output trim so the quiet procedural layers sit at a clearly audible level. */
const OUTPUT_TRIM = 1.5;
const MUSIC_TRIM = 1.6;
/** Master level so phone speakers stay audible at low media volume; the limiter after the master stage tames the peaks. */
const MASTER_LEVEL = 2;

/** Layer mix per profile: 0..1 multipliers over the layer base levels. */
const AMBIENCE_MIX: Record<AmbienceProfile, Partial<Record<AmbienceLayerName, number>>> = {
  silent: {},
  room_day: { roomTone: 0.9, breeze: 0.18 },
  room_night: { roomTone: 0.85, breeze: 0.08, crickets: 0.4 },
  aviary_day: { breeze: 0.85, leaves: 0.45 },
  aviary_golden: { breeze: 0.7, leaves: 0.3, crickets: 0.22 },
  aviary_dusk: { breeze: 0.4, leaves: 0.2, crickets: 0.85 },
  aviary_rain: { rain: 0.95, rainLow: 0.8, breeze: 0.3, leaves: 0.1 },
  aviary_snow: { wind: 0.85, breeze: 0.25, leaves: 0.15 },
  aviary_night: { roomTone: 0.2, breeze: 0.35, crickets: 0.8 },
  city_park: { breeze: 0.5, leaves: 0.55, traffic: 0.32, trafficMid: 0.4 },
  city_rooftop: { wind: 0.72, breeze: 0.4, traffic: 0.28 },
  city_station: { traffic: 0.66, trafficMid: 0.55, roomTone: 0.45, wind: 0.1 },
  city_winter: { wind: 0.8, breeze: 0.2, traffic: 0.2 },
};

/** Occasional one-shot flavor sounds layered on top of each environment. */
const AMBIENCE_FLAVOR: Record<AmbienceProfile, 'none' | 'birds' | 'coo' | 'drips'> = {
  silent: 'none',
  room_day: 'coo',
  room_night: 'none',
  aviary_day: 'birds',
  aviary_golden: 'birds',
  aviary_dusk: 'none',
  aviary_rain: 'drips',
  aviary_snow: 'none',
  aviary_night: 'coo',
  city_park: 'birds',
  city_rooftop: 'none',
  city_station: 'none',
  city_winter: 'none',
};

interface TrackChord { bass: number; notes: number[] }

interface TrackOpts {
  bpm: number;
  bars: number;
  chords: TrackChord[];
  melody: number[][];
  pad: number;
  padTri?: number;
  bassMode: 'half' | 'walk' | 'long';
  bassGain?: number;
  arp: number;
  arpTop?: number;
  arpOctave?: number;
  shaker: number;
  melodyGain: number;
  melodyEvery?: number;
  birdGrace?: boolean;
  musicBox?: boolean;
}

const COZY_CHORDS: TrackChord[] = [
  { bass: 174.61, notes: [261.63, 329.63, 392.0, 440.0] }, // Fmaj7
  { bass: 130.81, notes: [246.94, 261.63, 329.63, 392.0] }, // Cmaj7
  { bass: 146.83, notes: [220.0, 261.63, 329.63, 392.0] }, // Dm7
  { bass: 196.0, notes: [246.94, 293.66, 349.23, 392.0] }, // G7-ish
  { bass: 174.61, notes: [261.63, 329.63, 392.0, 523.25] }, // Fmaj7
  { bass: 130.81, notes: [261.63, 329.63, 392.0, 493.88] }, // Cmaj9
  { bass: 146.83, notes: [220.0, 261.63, 329.63, 440.0] }, // Dm7
  { bass: 110.0, notes: [220.0, 261.63, 329.63, 392.0] }, // Am7 -> leads back
];

const COZY_MELODY: number[][] = [
  [523.25, 0, 659.25, 587.33, 0, 523.25, 440.0, 0],
  [392.0, 0, 493.88, 523.25, 0, 440.0, 392.0, 0],
  [587.33, 0, 523.25, 440.0, 0, 392.0, 440.0, 0],
  [493.88, 0, 440.0, 392.0, 0, 392.0, 0, 0],
];

let silentWavUrl: string | null = null;

/** 0.05 s of silent 16-bit mono audio at 44.1 kHz as a WAV data URL, for the iPhone audio-session keeper. */
export function silentWavDataUrl(): string {
  if (silentWavUrl) return silentWavUrl;
  const rate = 44100;
  const bytes = 4410; // 2205 samples * 2 bytes, all zero = silence
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const write = (offset: number, text: string): void => {
    for (let i = 0; i < text.length; i++) v.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); write(8, 'WAVE'); write(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  write(36, 'data'); v.setUint32(40, bytes, true);
  const u8 = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  silentWavUrl = `data:audio/wav;base64,${btoa(bin)}`;
  return silentWavUrl;
}

/** True on iPhone, iPad and iPod touch (iPadOS reports a desktop Mac user agent). */
export function isIOSDevice(): boolean {
  try {
    const nav = navigator as Navigator & { maxTouchPoints?: number };
    if (/iP(hone|ad|od)/.test(nav.userAgent || '')) return true;
    return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;
  } catch {
    return false;
  }
}

/** Key of the early audio seed that index.html stores on the first tap, before the app bundle loads. */
export const EARLY_AUDIO_KEY = Symbol.for('mpr.earlyAudio');

export interface EarlyAudioSeed {
  ctx: AudioContext;
  dest?: MediaStreamAudioDestinationNode | null;
  el?: HTMLAudioElement | null;
}

function readEarlyAudioSeed(): EarlyAudioSeed | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = (window as any)[EARLY_AUDIO_KEY] as EarlyAudioSeed | undefined;
    if (!raw || typeof raw !== 'object' || !raw.ctx || typeof raw.ctx.createGain !== 'function') return null;
    return raw;
  } catch {
    return null;
  }
}

/**
 * Web Audio soundscape: looped background music tracks, a full SFX bank, and layered environment noise.
 * Clean hooks let `public/audio/manifest.json` provide custom music stems with automatic fallback to the synth tracks.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmFade: GainNode | null = null;
  private customSource: AudioBufferSourceNode | null = null;
  private settings: Settings = {
    musicVol: 0.5, sfxVol: 0.75, ambienceVol: 0.7, muted: false, reducedMotion: false, lockDaylight: false,
    showFloorDroppings: true, weatherEnabled: false, weatherPreset: 'morning', useCustomMusic: false, godMode: false,
  };
  private unlocked = false;
  private blocked = false;
  private bgmStarted = false;
  private customTried = false;
  private customActive = false;
  private lastCooAt = 0;
  private lastBirdCooAt = -10; // v1.31: short gap after every individual bird coo
  // Wave 3: music moods
  private mood: MusicMood = 'cozy';
  private moodBuffers = new Map<MusicMood, AudioBuffer>();
  private prewarmed = false;
  // Wave 3: environment noise
  private ambienceLayers = new Map<AmbienceLayerName, { gain: GainNode }>();
  private ambienceProfile: AmbienceProfile = 'silent';
  private flavorAccum = 0;
  private flavorNext = 3;
  /** True after the page was hidden: the next tap does a short suspend + resume so iPhone brings sound back. */
  private wakeCycle = false;
  /** Tiny looping silent <audio> element: keeps iPhone Safari in its media-playback audio session. */
  private keeper: HTMLAudioElement | null = null;
  /** iPhone inside an iframe: <audio> element that plays the whole mix through the media channel. */
  private bridgeEl: HTMLAudioElement | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  /** True only while the audio context is really running and can make sound. */
  get isUnlocked(): boolean {
    return this.unlocked && !!this.ctx && this.ctx.state === 'running';
  }

  /** True after a start or resume attempt when the browser kept audio suspended (autoplay block). */
  get isBlocked(): boolean {
    return this.blocked;
  }

  get isRunning(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** True when the inline script in index.html already seeded audio from a tap on the loading screen. */
  get hasEarlyAudio(): boolean {
    return !this.unlocked && readEarlyAudioSeed() !== null;
  }

  /** Optional hook: called when audio starts or stops running (used to refresh the sound hint). */
  onRunningChange?: () => void;

  get currentMood(): MusicMood {
    return this.mood;
  }

  get currentAmbience(): AmbienceProfile {
    return this.ambienceProfile;
  }

  applySettings(s: Settings): void {
    this.settings = { ...s };
    this.updateGains();
    this.syncAudioSession();
    if (s.muted) this.stopPlaybackHelpers();
    else if (this.unlocked) this.startPlaybackHelpers();
    if (this.unlocked && s.useCustomMusic && !this.customTried) void this.tryCustomMusic();
    if (this.unlocked && !s.useCustomMusic && this.customActive) {
      this.stopCustom();
      this.startSynthBgm(this.mood);
    }
  }

  /** Must be called from a real user gesture: click, touchend, pointerup, mouse pointerdown or keydown. */
  async unlock(): Promise<void> {
    if (this.unlocked) {
      await this.resume(true);
      this.healAudioSession();
      return;
    }
    try {
      // A tap on the loading screen can seed the AudioContext before this bundle loads (inline script
      // in index.html). Adopt that context: it was created inside the tap, so it is already unlocked.
      const early = readEarlyAudioSeed();
      if (early) {
        try { delete (window as any)[EARLY_AUDIO_KEY]; } catch { /* noop */ }
        this.wakeCycle = false;
        this.ctx = early.ctx;
      } else {
        // iPhone Safari: ask for the media "playback" audio session BEFORE the AudioContext exists.
        // A context created first is born as "ambient" sound, which the Ring/Silent switch mutes.
        this.preferPlaybackSession();
        const Ctor = window.AudioContext || (window as any).webkitAudioContext;
        if (!Ctor) return;
        this.wakeCycle = false;
        this.ctx = new Ctor({ latencyHint: 'interactive' });
      }
      this.master = this.ctx.createGain();
      // Gentle limiter keeps boosted layers clear without clipping.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 20;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.25;
      this.master.connect(comp);
      this.connectOutput(comp, early);
      // Ask the context to start now, inside this tap, before the heavy setup below. The inline seed
      // script in index.html starts the context the same way; iPhone needs the start() call inside the tap.
      if (this.ctx.state !== 'running') {
        try { void this.ctx.resume().catch(() => {}); } catch { /* noop */ }
      }
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.master);
      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.connect(this.master);
      // 1 second of reusable white noise
      const len = Math.floor(this.ctx.sampleRate * 1);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.unlocked = true;
      this.syncAudioSession();
      // Older iPhones want a sound source started inside the tap itself: one silent sample does that.
      this.primeOutput();
      this.startPlaybackHelpers();
      try {
        this.ctx.addEventListener('statechange', () => {
          const running = !!this.ctx && this.ctx.state === 'running';
          this.blocked = this.unlocked && !running;
          this.onRunningChange?.();
        });
      } catch { /* older WebKit has no addEventListener on AudioContext */ }
      this.updateGains();
      this.initAmbience();
      if (this.settings.useCustomMusic) void this.tryCustomMusic();
      else this.startSynthBgm(this.mood);
      this.prewarmMoods();
      await this.resume(true);
      this.healAudioSession();
    } catch {
      this.unlocked = false;
      this.blocked = false;
      this.stopPlaybackHelpers();
      this.syncAudioSession();
    }
  }

  private audioSession(): { type: string } | null {
    try {
      return (navigator as Navigator & { audioSession?: { type: string } }).audioSession ?? null;
    } catch {
      return null;
    }
  }

  /** iPhone Safari: ask for the media "playback" session before the AudioContext is created. */
  private preferPlaybackSession(): void {
    if (this.settings.muted) return;
    // Inside the iPhone preview frame Safari refuses the playback session; the <audio> bridge handles
    // that case (see shouldBridgeOutput). The inline seed script in index.html skips it there too.
    if (isIOSDevice()) {
      let framed = true;
      try { framed = window.top !== window; } catch { framed = true; }
      if (framed) return;
    }
    const session = this.audioSession();
    if (!session) return;
    try { if (session.type !== 'playback') session.type = 'playback'; } catch { /* Audio Session API is not available */ }
  }

  /**
   * iPhone Safari plays Web Audio as "ambient" sound by default, so the Ring/Silent switch mutes it
   * even while the AudioContext reports "running". Safari 16.4+ lets a page ask for the media
   * "playback" audio session instead: game sound then plays like a music app (not muted by the
   * Silent switch, follows the media volume). Other browsers have no audioSession object.
   */
  private syncAudioSession(): void {
    const session = this.audioSession();
    if (!session) return;
    try {
      const want = this.unlocked && !this.settings.muted ? 'playback' : 'auto';
      if (session.type !== want) session.type = want;
    } catch { /* Audio Session API is not available */ }
  }

  /**
   * On iPhone Safari a tab can stay silent while every API still says "running" (WebKit bug 323104).
   * Setting the same session type again does nothing, so cycle ambient -> playback to make Safari
   * apply the playback session again. Sound usually comes back at once.
   */
  healAudioSession(): void {
    const session = this.audioSession();
    if (!session || !this.unlocked || this.settings.muted) return;
    try {
      if (session.type === 'playback') {
        session.type = 'ambient';
        setTimeout(() => {
          const s = this.audioSession();
          if (!s) return;
          try { s.type = this.unlocked && !this.settings.muted ? 'playback' : 'auto'; } catch { /* noop */ }
        }, 0);
      } else {
        session.type = 'playback';
      }
    } catch { /* Audio Session API is not available */ }
  }

  /** Start one silent sample inside the user gesture; older iPhones need this before later sounds play. */
  private primeOutput(): void {
    if (!this.ctx) return;
    try {
      const buf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch { /* noop */ }
  }

  /**
   * On iPhone and iPad inside an iframe (the built-in preview), Safari refuses the "playback" audio
   * session for the frame, so Web Audio-only sound follows the Ring/Silent switch. An <audio> element
   * that plays the same mix through a MediaStream uses the normal media channel instead.
   */
  private shouldBridgeOutput(): boolean {
    try {
      if (typeof Audio === 'undefined' || typeof window === 'undefined' || window.top === window) return false;
      if (!this.ctx || typeof this.ctx.createMediaStreamDestination !== 'function') return false;
      return isIOSDevice();
    } catch {
      return false;
    }
  }

  /** Send the mixed game sound to the speakers, directly or through the iPhone preview's media channel. */
  private connectOutput(comp: AudioNode, seed: EarlyAudioSeed | null = null): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // Reuse the <audio> bridge that the early seed already started inside the loading-screen tap.
    const seedEl = seed?.el ?? null;
    const seedDest = seed?.dest ?? null;
    if (seedEl && seedDest && seedEl.srcObject === seedDest.stream) {
      try {
        this.wireBridge(comp, seedDest, seedEl);
        return;
      } catch {
        this.bridgeEl = null;
        this.streamDest = null;
      }
    }
    if (this.shouldBridgeOutput()) {
      try {
        const dest = ctx.createMediaStreamDestination();
        const el = new Audio();
        el.setAttribute('playsinline', '');
        el.srcObject = dest.stream;
        this.wireBridge(comp, dest, el);
        return;
      } catch {
        this.bridgeEl = null;
        this.streamDest = null;
      }
    }
    comp.connect(ctx.destination);
  }

  /** Route the mix through an <audio> bridge element; fall back to the speakers if it cannot play. */
  private wireBridge(comp: AudioNode, dest: MediaStreamAudioDestinationNode, el: HTMLAudioElement): void {
    const ctx = this.ctx;
    if (!ctx) return;
    comp.connect(dest);
    this.streamDest = dest;
    this.bridgeEl = el;
    const fallback = (): void => {
      try { el.pause(); } catch { /* noop */ }
      try { el.srcObject = null; } catch { /* noop */ }
      try { comp.disconnect(dest); } catch { /* noop */ }
      try { comp.connect(ctx.destination); } catch { /* noop */ }
      if (this.bridgeEl === el) this.bridgeEl = null;
      if (this.streamDest === dest) this.streamDest = null;
      this.startPlaybackHelpers();
    };
    let p: Promise<void>;
    try { p = Promise.resolve(el.play()); } catch (e) { p = Promise.reject(e); }
    p.catch(fallback);
  }

  /** Start whichever media element keeps iPhone sound on the media channel; safe to call anytime. */
  private startPlaybackHelpers(): void {
    if (this.settings.muted) return;
    const bridge = this.bridgeEl;
    if (bridge) {
      try { if (bridge.paused) void bridge.play().catch(() => {}); } catch { /* noop */ }
      return;
    }
    this.startSessionKeeper();
  }

  private stopPlaybackHelpers(): void {
    this.stopSessionKeeper();
    const bridge = this.bridgeEl;
    if (!bridge) return;
    try { bridge.pause(); } catch { /* noop */ }
  }

  /**
   * iPhone Safari also switches to the media-playback session while an <audio> element is playing.
   * This tiny silent loop starts inside the first tap (so the element is allowed to play) and is
   * paused while sound is muted or the page is hidden. It backs up the Audio Session API above.
   */
  private startSessionKeeper(): void {
    if (this.settings.muted || typeof Audio === 'undefined' || this.bridgeEl) return;
    try {
      if (!this.keeper) {
        const el = new Audio(silentWavDataUrl());
        el.loop = true;
        el.setAttribute('playsinline', '');
        el.preload = 'auto';
        this.keeper = el;
      }
      if (this.keeper.paused) void this.keeper.play().catch(() => {});
    } catch { /* noop */ }
  }

  private stopSessionKeeper(): void {
    const el = this.keeper;
    if (!el) return;
    try { el.pause(); } catch { /* noop */ }
  }

  /**
   * Resume the audio context after a tap or a return to the tab.
   * `fromGesture` is true when the user tapped. After the page was hidden, the first tap does a short
   * suspend + resume: iPhone Safari can report "running" and still be silent until it is restarted in a tap.
   * Waits at most 700 ms: some browsers keep resume() pending forever when autoplay is blocked
   * (for example inside an embedded preview frame). `isBlocked` then becomes true so the UI can say so.
   */
  async resume(fromGesture = false): Promise<void> {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const stateOf = (): string => ctx.state; // read fresh: the state changes asynchronously after resume() / suspend()
    let wake = false;
    if (fromGesture && this.wakeCycle) {
      this.wakeCycle = false;
      wake = true;
      if (ctx.state === 'running') {
        try {
          await Promise.race([
            ctx.suspend().catch(() => {}),
            new Promise<void>((resolve) => { setTimeout(resolve, 250); }),
          ]);
        } catch { /* noop */ }
      }
    }
    if (stateOf() !== 'running') {
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise<void>((resolve) => { window.setTimeout(resolve, 700); }),
      ]);
      if (stateOf() === 'running' && this.unlocked && !this.bgmStarted && !this.customActive && !this.settings.useCustomMusic) {
        this.startSynthBgm(this.mood);
      }
    }
    const running = stateOf() === 'running';
    const wasBlocked = this.blocked;
    this.blocked = this.unlocked && !running;
    if (wasBlocked !== this.blocked) this.onRunningChange?.();
    if (running && this.unlocked) this.startPlaybackHelpers();
    if (wake && running) this.healAudioSession();
  }

  /** One more resume try from a later event of the same tap (for example click after pointerup). Safe before unlock. */
  retryResume(): void {
    if (!this.unlocked || !this.ctx) return;
    const ctx = this.ctx;
    try {
      if (ctx.state !== 'running') void Promise.resolve(ctx.resume()).catch(() => {});
    } catch { /* noop */ }
    if (ctx.state === 'running') {
      const wasBlocked = this.blocked;
      this.blocked = false;
      this.startPlaybackHelpers();
      if (wasBlocked) this.onRunningChange?.();
    }
  }

  /** Pause sound while the page is hidden (screen locked or app switched). Safe to call anytime. */
  suspend(): void {
    this.wakeCycle = true;
    this.stopPlaybackHelpers();
    if (!this.ctx || this.ctx.state !== 'running') return;
    try { void this.ctx.suspend().catch(() => {}); } catch { /* noop */ }
  }

  private updateGains(): void {
    if (!this.ctx || !this.master || !this.musicGain || !this.sfxGain || !this.ambienceGain) return;
    const t = this.ctx.currentTime;
    const muted = this.settings.muted;
    this.master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, t, 0.03);
    this.musicGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.settings.musicVol)) * 0.85, t, 0.05);
    this.sfxGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.settings.sfxVol)) * 1.1, t, 0.03);
    this.ambienceGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.settings.ambienceVol)) * 0.95, t, 0.05);
  }

  // =====================================================================================
  // Wave 3: environment noise (ambience)
  // =====================================================================================

  /** Switch the environment noise mix. Safe before unlock: the mix applies once audio starts. */
  setAmbience(profile: AmbienceProfile): void {
    if (this.ambienceProfile === profile) return;
    this.ambienceProfile = profile;
    this.flavorAccum = 0;
    this.flavorNext = 1.6 + Math.random() * 2.6;
    if (this.unlocked) this.applyAmbienceMix(0.7);
  }

  private initAmbience(): void {
    if (!this.ctx || !this.ambienceGain || !this.noiseBuffer || this.ambienceLayers.size > 0) return;
    const ctx = this.ctx;
    const addNoise = (name: AmbienceLayerName, chain: Array<{ type: BiquadFilterType; freq: number; q?: number }>, lfo?: { rate: number; depth: number }) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer!;
      src.loop = true;
      let node: AudioNode = src;
      for (const f of chain) {
        const flt = ctx.createBiquadFilter();
        flt.type = f.type;
        flt.frequency.value = f.freq;
        if (f.q != null) flt.Q.value = f.q;
        node.connect(flt);
        node = flt;
      }
      const gain = ctx.createGain();
      gain.gain.value = 0;
      node.connect(gain);
      gain.connect(this.ambienceGain!);
      if (lfo) {
        const mod = ctx.createGain();
        mod.gain.value = AMBIENCE_LAYER_BASE[name] * lfo.depth;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = lfo.rate;
        osc.connect(mod);
        mod.connect(gain.gain);
        osc.start();
      }
      src.start();
      this.ambienceLayers.set(name, { gain });
    };
    addNoise('roomTone', [{ type: 'lowpass', freq: 380 }], { rate: 0.09, depth: 0.25 });
    addNoise('breeze', [{ type: 'bandpass', freq: 900, q: 0.5 }], { rate: 0.14, depth: 0.35 });
    addNoise('leaves', [{ type: 'highpass', freq: 2600 }], { rate: 0.21, depth: 0.5 });
    addNoise('rain', [{ type: 'highpass', freq: 700 }, { type: 'lowpass', freq: 5200 }], { rate: 0.33, depth: 0.12 });
    addNoise('rainLow', [{ type: 'lowpass', freq: 320 }], { rate: 0.11, depth: 0.3 });
    addNoise('wind', [{ type: 'lowpass', freq: 430 }], { rate: 0.08, depth: 0.5 });
    addNoise('traffic', [{ type: 'lowpass', freq: 200 }], { rate: 0.07, depth: 0.35 });
    addNoise('trafficMid', [{ type: 'bandpass', freq: 460, q: 0.8 }], { rate: 0.05, depth: 0.6 });
    // Crickets: gentle high trill with a fast amplitude flutter.
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 4300;
    const cg = ctx.createGain();
    cg.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 17;
    const lfoG = ctx.createGain();
    lfoG.gain.value = AMBIENCE_LAYER_BASE.crickets * 0.9;
    lfo.connect(lfoG);
    lfoG.connect(cg.gain);
    osc.connect(cg);
    cg.connect(this.ambienceGain);
    osc.start();
    lfo.start();
    this.ambienceLayers.set('crickets', { gain: cg });
    this.applyAmbienceMix(0.05);
  }

  private applyAmbienceMix(smooth = 0.6): void {
    if (!this.ctx) return;
    const mix = AMBIENCE_MIX[this.ambienceProfile] ?? {};
    const t = this.ctx.currentTime;
    for (const [name, layer] of this.ambienceLayers) {
      const target = AMBIENCE_LAYER_BASE[name] * (mix[name] ?? 0);
      layer.gain.gain.setTargetAtTime(target, t, smooth);
    }
  }

  /** Call every frame: schedules the occasional soft bird chirp, coo or rain drip for the current environment. */
  updateAmbience(dt: number): void {
    if (!this.unlocked || !this.ctx || !this.ambienceGain) return;
    const kind = AMBIENCE_FLAVOR[this.ambienceProfile] ?? 'none';
    if (kind === 'none') return;
    this.flavorAccum += dt;
    if (this.flavorAccum < this.flavorNext) return;
    this.flavorAccum = 0;
    this.flavorNext = 2.4 + Math.random() * 4.2;
    this.playAmbientFlavor(kind);
  }

  private ambienceTone(freqA: number, freqB: number, dur: number, gain: number, delay = 0): void {
    if (!this.ctx || !this.ambienceGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(40, freqA), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqB), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.ambienceGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private playAmbientFlavor(kind: 'birds' | 'coo' | 'drips'): void {
    if (kind === 'birds') {
      // Tiny wild-sparrow style chirp flurry.
      const base = 2300 + Math.random() * 900;
      const n = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        const f = base * (0.9 + Math.random() * 0.3);
        this.ambienceTone(f, f * 1.35, 0.09, 0.045, i * 0.13);
      }
      if (Math.random() < 0.35) this.ambienceTone(base * 1.2, base * 0.95, 0.07, 0.033, n * 0.13 + 0.08);
    } else if (kind === 'coo') {
      const base = 300 + Math.random() * 60;
      this.ambienceTone(base * 0.9, base * 1.06, 0.14, 0.06);
      this.ambienceTone(base * 1.06, base * 0.85, 0.3, 0.05, 0.16);
    } else {
      // Soft rain drips.
      const drops = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < drops; i++) this.ambienceTone(950 + Math.random() * 500, 620 + Math.random() * 200, 0.06, 0.045, i * 0.11);
    }
  }

  // =====================================================================================
  // Background music: four cozy procedural tracks with crossfade
  // =====================================================================================

  /** Switch the background-music mood. Ignored while custom music is playing. */
  setMusicMood(mood: MusicMood): void {
    if (this.mood === mood) return;
    this.mood = mood;
    if (!this.unlocked || !this.ctx || this.customActive) return;
    this.startSynthBgm(mood);
  }

  private getMoodBuffer(mood: MusicMood): AudioBuffer | null {
    const cached = this.moodBuffers.get(mood);
    if (cached) return cached;
    const buf = this.composeMood(mood);
    if (buf) this.moodBuffers.set(mood, buf);
    return buf;
  }

  private composeMood(mood: MusicMood): AudioBuffer | null {
    switch (mood) {
      case 'aviary':
        return this.buildTrack({
          bpm: 96, bars: 8,
          chords: [
            { bass: 196.0, notes: [246.94, 293.66, 392.0, 440.0] }, // G
            { bass: 146.83, notes: [246.94, 293.66, 369.99, 440.0] }, // D
            { bass: 164.81, notes: [246.94, 293.66, 392.0, 493.88] }, // Em
            { bass: 130.81, notes: [261.63, 329.63, 392.0, 493.88] }, // C
            { bass: 196.0, notes: [246.94, 293.66, 392.0, 493.88] }, // G
            { bass: 146.83, notes: [246.94, 293.66, 369.99, 440.0] }, // D
            { bass: 164.81, notes: [246.94, 293.66, 392.0, 440.0] }, // Em
            { bass: 130.81, notes: [261.63, 329.63, 392.0, 440.0] }, // C
          ],
          melody: [
            [783.99, 0, 880.0, 987.77, 0, 783.99, 659.25, 0],
            [739.99, 0, 880.0, 783.99, 0, 659.25, 587.33, 0],
            [659.25, 0, 783.99, 880.0, 0, 739.99, 659.25, 0],
            [587.33, 0, 659.25, 783.99, 0, 880.0, 0, 0],
          ],
          pad: 0.038, bassMode: 'half', bassGain: 0.095, arp: 0.052, arpTop: 0.014, arpOctave: 2,
          shaker: 0.011, melodyGain: 0.05, melodyEvery: 2, birdGrace: true,
        });
      case 'city':
        return this.buildTrack({
          bpm: 104, bars: 8,
          chords: [
            { bass: 130.81, notes: [261.63, 329.63, 392.0, 523.25] }, // C
            { bass: 110.0, notes: [261.63, 329.63, 440.0, 523.25] }, // Am
            { bass: 87.31, notes: [220.0, 261.63, 349.23, 440.0] }, // F
            { bass: 98.0, notes: [246.94, 293.66, 392.0, 440.0] }, // G
            { bass: 130.81, notes: [261.63, 329.63, 392.0, 523.25] }, // C
            { bass: 110.0, notes: [261.63, 329.63, 440.0, 523.25] }, // Am
            { bass: 73.42, notes: [220.0, 261.63, 349.23, 440.0] }, // Dm
            { bass: 98.0, notes: [246.94, 293.66, 392.0, 493.88] }, // G
          ],
          melody: [
            [659.25, 0, 783.99, 0, 880.0, 783.99, 659.25, 0],
            [783.99, 0, 659.25, 0, 587.33, 659.25, 783.99, 0],
            [880.0, 0, 783.99, 659.25, 0, 587.33, 659.25, 0],
            [587.33, 0, 659.25, 783.99, 0, 880.0, 0, 0],
          ],
          pad: 0.03, bassMode: 'walk', bassGain: 0.11, arp: 0.046, arpTop: 0.014, arpOctave: 2,
          shaker: 0.018, melodyGain: 0.048, melodyEvery: 2,
        });
      case 'night':
        return this.buildTrack({
          bpm: 68, bars: 8,
          chords: [
            { bass: 174.61, notes: [261.63, 329.63, 392.0, 440.0] }, // Fmaj7
            { bass: 130.81, notes: [246.94, 261.63, 329.63, 392.0] }, // Cmaj7
            { bass: 146.83, notes: [220.0, 261.63, 329.63, 392.0] }, // Dm7
            { bass: 110.0, notes: [220.0, 261.63, 329.63, 392.0] }, // Am7
            { bass: 174.61, notes: [261.63, 329.63, 392.0, 440.0] }, // Fmaj7
            { bass: 130.81, notes: [246.94, 261.63, 329.63, 392.0] }, // Cmaj7
            { bass: 116.54, notes: [233.08, 293.66, 349.23, 440.0] }, // Bbmaj7
            { bass: 130.81, notes: [246.94, 261.63, 329.63, 392.0] }, // C
          ],
          melody: [
            [659.25, 0, 0, 523.25, 0, 0, 440.0, 0],
            [523.25, 0, 0, 392.0, 0, 0, 440.0, 0],
            [587.33, 0, 0, 440.0, 0, 0, 392.0, 0],
            [440.0, 0, 0, 392.0, 0, 0, 0, 0],
          ],
          pad: 0.05, padTri: 0.02, bassMode: 'long', bassGain: 0.1, arp: 0.034, arpOctave: 2,
          shaker: 0, melodyGain: 0.042, melodyEvery: 2, musicBox: true,
        });
      default:
        return this.buildTrack({
          bpm: 84, bars: 8,
          chords: COZY_CHORDS, melody: COZY_MELODY,
          pad: 0.045, padTri: 0.028, bassMode: 'half', bassGain: 0.11, arp: 0.05, arpTop: 0.018, arpOctave: 2,
          shaker: 0.016, melodyGain: 0.05, melodyEvery: 2,
        });
    }
  }

  private buildTrack(o: TrackOpts): AudioBuffer | null {
    if (!this.ctx) return null;
    const sr = this.ctx.sampleRate;
    const beat = 60 / o.bpm;
    const barDur = 4 * beat;
    const dur = o.bars * barDur;
    const len = Math.floor(sr * dur);
    const buf = this.ctx.createBuffer(2, len, sr);
    const L = buf.getChannelData(0);
    const R = buf.getChannelData(1);
    for (let bar = 0; bar < o.bars; bar++) {
      const ch = o.chords[bar % o.chords.length];
      const t0 = bar * barDur;
      // Soft pad for the bar
      for (const n of ch.notes) {
        this.addNoteToBuffer(L, R, sr, t0, barDur * 0.98, n, o.pad, 'sine', 0.35, 0.7);
        if (o.padTri) this.addNoteToBuffer(L, R, sr, t0, barDur * 0.98, n * 1.003, o.padTri, 'triangle', 0.4, 0.3);
      }
      // Bass
      const bg = o.bassGain ?? 0.11;
      if (o.bassMode === 'half') {
        this.addNoteToBuffer(L, R, sr, t0, beat * 1.6, ch.bass, bg, 'sine', 0.02, 0.5);
        this.addNoteToBuffer(L, R, sr, t0 + beat * 2, beat * 1.4, ch.bass, bg * 0.73, 'sine', 0.02, 0.5);
      } else if (o.bassMode === 'walk') {
        const steps = [1, 1.5, 2, 1.5];
        for (let i = 0; i < 4; i++) this.addNoteToBuffer(L, R, sr, t0 + beat * i, beat * 0.82, ch.bass * steps[i], bg * 0.72, 'sine', 0.015, 0.5);
      } else {
        this.addNoteToBuffer(L, R, sr, t0, beat * 3.4, ch.bass, bg * 0.9, 'sine', 0.06, 0.5);
        this.addNoteToBuffer(L, R, sr, t0 + beat * 2, beat * 1.7, ch.bass * 1.5, bg * 0.4, 'sine', 0.08, 0.5);
      }
      // Marimba / music-box arpeggio
      const beats = o.musicBox ? [0.25, 1.25, 2.25, 3.25] : [0.5, 1.5, 2.5, 3.5];
      const oct = o.arpOctave ?? 2;
      for (let i = 0; i < 4; i++) {
        const note = ch.notes[(bar + i) % ch.notes.length] * oct;
        this.addNoteToBuffer(L, R, sr, t0 + beat * beats[i], beat * 0.55, note, o.arp, 'sine', 0.005, 0.35 + (i % 2) * 0.2);
        if (o.arpTop) this.addNoteToBuffer(L, R, sr, t0 + beat * beats[i], beat * 0.25, note * 2, o.arpTop, 'triangle', 0.002, 0.6);
      }
      // Sparse melody
      const every = o.melodyEvery ?? 2;
      if (bar % every === 0) {
        const pat = o.melody[(bar / every) % o.melody.length];
        for (let i = 0; i < pat.length; i++) {
          if (pat[i] <= 0) continue;
          this.addNoteToBuffer(L, R, sr, t0 + beat * i, beat * (o.musicBox ? 1.1 : 0.7), pat[i], o.melodyGain, o.musicBox ? 'sine' : 'triangle', o.musicBox ? 0.004 : 0.008, 0.3);
        }
      }
      // Soft shaker ticks on beats 2 and 4
      if (o.shaker > 0) {
        for (let i = 0; i < 8; i++) this.addShakerToBuffer(L, R, sr, t0 + i * beat * 0.5, i % 2 === 1 ? o.shaker : o.shaker * 0.44);
      }
      // Tiny bird-like grace notes on some bars of the aviary track.
      if (o.birdGrace && bar % 4 === 1) {
        this.addNoteToBuffer(L, R, sr, t0 + beat * 2.75, beat * 0.22, 1568.0, 0.016, 'sine', 0.004, 0.7);
        this.addNoteToBuffer(L, R, sr, t0 + beat * 2.95, beat * 0.2, 1760.0, 0.013, 'sine', 0.004, 0.7);
      }
    }
    // Smooth loop seam: fade first/last 30 ms just in case
    const fade = Math.floor(sr * 0.03);
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      L[i] *= k; R[i] *= k;
      L[len - 1 - i] *= k; R[len - 1 - i] *= k;
    }
    return buf;
  }

  private addNoteToBuffer(
    L: Float32Array, R: Float32Array, sr: number, startSec: number, durSec: number,
    freq: number, gain: number, type: 'sine' | 'triangle', attack: number, pan: number,
  ): void {
    const start = Math.floor(startSec * sr);
    const len = Math.floor(durSec * sr);
    const total = L.length;
    gain *= MUSIC_TRIM;
    const lGain = gain * (1 - pan * 0.75);
    const rGain = gain * (0.25 + pan * 0.75);
    for (let i = 0; i < len; i++) {
      const idx = (start + i) % total;
      const t = i / sr;
      const env = Math.min(1, t / Math.max(0.004, attack)) * Math.min(1, (durSec - t) / Math.max(0.02, durSec * 0.35));
      if (env <= 0) continue;
      const ph = 2 * Math.PI * freq * t;
      let s: number;
      if (type === 'sine') {
        s = Math.sin(ph) + 0.22 * Math.sin(ph * 2) * Math.exp(-t * 5) + 0.08 * Math.sin(ph * 3) * Math.exp(-t * 9);
      } else {
        // Soft triangle-ish pluck
        s = (Math.sin(ph) + (1 / 9) * Math.sin(3 * ph) + (1 / 25) * Math.sin(5 * ph)) * Math.exp(-t * 1.4);
      }
      L[idx] += s * env * lGain;
      R[idx] += s * env * rGain;
    }
  }

  private addShakerToBuffer(L: Float32Array, R: Float32Array, sr: number, startSec: number, gain: number): void {
    const start = Math.floor(startSec * sr);
    const len = Math.floor(sr * 0.055);
    const total = L.length;
    gain *= MUSIC_TRIM;
    for (let i = 0; i < len; i++) {
      const idx = (start + i) % total;
      const t = i / sr;
      const env = Math.exp(-t * 75) * Math.min(1, t / 0.003);
      const s = (Math.random() * 2 - 1) * env * gain;
      L[idx] += s * 0.85;
      R[idx] += s * 0.65;
    }
  }

  private startSynthBgm(mood: MusicMood = this.mood): void {
    if (!this.ctx || !this.musicGain || this.customActive) return;
    const buf = this.getMoodBuffer(mood);
    if (!buf) return;
    this.stopSynthBgm(0.9);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const fade = this.ctx.createGain();
    const t = this.ctx.currentTime;
    fade.gain.setValueAtTime(0.0001, t);
    fade.gain.linearRampToValueAtTime(1, t + 0.8);
    src.connect(fade);
    fade.connect(this.musicGain);
    src.start(t);
    this.bgmSource = src;
    this.bgmFade = fade;
    this.bgmStarted = true;
  }

  private stopSynthBgm(fadeSec = 0.05): void {
    const src = this.bgmSource;
    const fade = this.bgmFade;
    this.bgmSource = null;
    this.bgmFade = null;
    this.bgmStarted = false;
    if (!src) return;
    if (this.ctx && fade && fadeSec > 0.05) {
      const t = this.ctx.currentTime;
      try {
        const cur = Math.max(0.0001, fade.gain.value);
        fade.gain.cancelScheduledValues(t);
        fade.gain.setValueAtTime(cur, t);
        fade.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
        src.stop(t + fadeSec + 0.05);
      } catch {
        try { src.stop(); } catch { /* noop */ }
      }
    } else {
      try { src.stop(); } catch { /* noop */ }
    }
    window.setTimeout(() => {
      try { src.disconnect(); } catch { /* noop */ }
      try { fade?.disconnect(); } catch { /* noop */ }
    }, Math.ceil((fadeSec + 0.2) * 1000));
  }

  /** Build the other three moods shortly after audio starts, so mood switches never hitch. */
  private prewarmMoods(): void {
    if (this.prewarmed || !this.ctx) return;
    this.prewarmed = true;
    const rest: MusicMood[] = (['aviary', 'city', 'night', 'cozy'] as MusicMood[]).filter((m) => m !== this.mood && !this.moodBuffers.has(m));
    const next = (i: number) => {
      if (i >= rest.length || !this.ctx) return;
      this.getMoodBuffer(rest[i]);
      window.setTimeout(() => next(i + 1), 900);
    };
    window.setTimeout(() => next(0), 1400);
  }

  private stopCustom(): void {
    if (this.customSource) {
      try { this.customSource.stop(); } catch { /* noop */ }
      try { this.customSource.disconnect(); } catch { /* noop */ }
      this.customSource = null;
    }
    this.customActive = false;
  }

  /** Wave 3 hook: look for custom music stems in /audio/manifest.json and fall back to the synth loop. */
  private async tryCustomMusic(): Promise<void> {
    if (!this.ctx || !this.musicGain || this.customTried) return;
    this.customTried = true;
    try {
      const res = await fetch(CUSTOM_AUDIO_MANIFEST, { cache: 'force-cache' });
      if (!res.ok) throw new Error('no manifest');
      const manifest = await res.json() as { tracks?: Array<{ file: string; volume?: number }> };
      const track = manifest.tracks?.[0];
      if (!track?.file) throw new Error('no tracks');
      const audioRes = await fetch(`audio/${track.file}`);
      if (!audioRes.ok) throw new Error('no audio');
      const arr = await audioRes.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      if (!this.settings.useCustomMusic) return;
      this.stopSynthBgm(0.4);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = Math.max(0.2, Math.min(1, track.volume ?? 0.8));
      src.connect(g);
      g.connect(this.musicGain);
      src.start();
      this.customSource = src;
      this.customActive = true;
    } catch {
      // No custom stems available: keep the synthesized cozy loop.
      if (this.settings.useCustomMusic && this.musicGain) this.startSynthBgm(this.mood);
    }
  }

  // ---- SFX synthesis ------------------------------------------------------------------

  private tone(freqA: number, freqB: number, dur: number, type: OscillatorType, gain: number, delay = 0, attack = 0.006): void {
    if (!this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqA), t0);
    if (freqB !== freqA) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), t0 + dur);
    gain *= OUTPUT_TRIM;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, gain: number, filterFreq: number, filterType: BiquadFilterType = 'bandpass', delay = 0, q = 1): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.value = q;
    const g = this.ctx.createGain();
    gain *= OUTPUT_TRIM;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }

  /** Soft attitude-pitched pigeon coo (pitch bias from the attitude table). */
  coo(pitchBias = 0, gain = 0.07): void {
    if (!this.ctx || !this.sfxGain) return;
    const base = 320 * Math.pow(2, pitchBias * 1.6);
    gain *= OUTPUT_TRIM;
    const now = this.ctx.currentTime;
    if (now - this.lastCooAt < 0.45) return;
    this.lastCooAt = now;
    const t0 = now;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 0.9, t0);
    osc.frequency.linearRampToValueAtTime(base * 1.08, t0 + 0.12);
    osc.frequency.linearRampToValueAtTime(base * 0.86, t0 + 0.42);
    lfo.frequency.value = 26;
    lfoGain.gain.value = base * 0.035;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.06);
    g.gain.setValueAtTime(gain, t0 + 0.26);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t0); lfo.start(t0);
    osc.stop(t0 + 0.54); lfo.stop(t0 + 0.54);
    // Second short note of the coo
    this.tone(base * 1.04, base * 0.92, 0.3, 'sine', gain * 0.7, 0.36);
  }

  /**
   * v1.31: one bird's own quiet coo. Pitch, length, rhythm and softness come from voice (see birdVoice).
   * It plays through the SFX bus, so Mute and the SFX volume slider still apply.
   * Safe while locked, suspended or muted: nothing plays then.
   */
  birdCoo(voice: BirdVoice, opts: { short?: boolean; volume?: number; delayMs?: number } = {}): void {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    if (this.ctx.state !== 'running') { void this.ctx.resume().catch(() => {}); return; }
    const now = this.ctx.currentTime;
    // Keep a short gap after every bird coo so two birds never pile up on top of each other.
    if (now - this.lastBirdCooAt < 0.35) return;
    const delay = Math.max(0, opts.delayMs ?? 0) / 1000;
    this.lastBirdCooAt = now + delay;
    const notes = cooSyllables(voice, opts.short === true);
    const vol = voice.gain * (opts.volume ?? 1) * OUTPUT_TRIM;
    let at = now + 0.02 + delay;
    for (const n of notes) {
      this.cooSyllable(voice, n, vol * n.gainMul, at);
      at += n.durMs / 1000 + n.gapMs / 1000;
    }
  }

  /** One soft coo syllable: a gentle rise and fall, low throat flutter and a warm low-pass tone. */
  private cooSyllable(voice: BirdVoice, note: CooSyllablePlan, gain: number, t0: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const dur = note.durMs / 1000;
    const f = voice.pitchHz * note.freqMul;
    const osc = ctx.createOscillator();
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    // Main tone: starts a little low, swells to the middle, then falls away at the end.
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f * 0.92, t0);
    osc.frequency.linearRampToValueAtTime(f * 1.05, t0 + dur * 0.34);
    osc.frequency.linearRampToValueAtTime(f * 0.86, t0 + dur);
    // Quiet round body one octave up: more for males, less for soft female voices.
    body.type = 'triangle';
    body.frequency.setValueAtTime(f * 2.0, t0);
    body.frequency.linearRampToValueAtTime(f * 2.08, t0 + dur * 0.34);
    body.frequency.linearRampToValueAtTime(f * 1.78, t0 + dur);
    bodyGain.gain.value = 0.22 - voice.softness * 0.12;
    // Slow throat flutter: males lower and rounder, females lighter.
    lfo.frequency.value = 21 - (1 - voice.softness) * 5;
    lfoGain.gain.value = f * (0.016 + (1 - voice.softness) * 0.012);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    // A soft low-pass keeps every voice warm and never shrill.
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2200, f * 3.4 + 420), t0);
    filter.Q.value = 0.5;
    const attack = Math.max(0.035, Math.min(0.09, dur * 0.22));
    const peak = Math.max(0.0003, gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.setValueAtTime(peak, t0 + dur * 0.62);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(filter);
    body.connect(bodyGain);
    bodyGain.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    for (const o of [osc, body, lfo]) {
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    }
  }

  play(name: SfxName | string, pitchBias = 0): void {
    if (!this.unlocked || !this.ctx) return;
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    switch (name) {
      case 'click': this.tone(620, 700, 0.07, 'triangle', 0.12); break;
      case 'toggle': this.tone(480, 660, 0.09, 'triangle', 0.12); break;
      case 'open': this.tone(420, 660, 0.14, 'sine', 0.11); break;
      case 'close': this.tone(560, 360, 0.13, 'sine', 0.1); break;
      case 'page': this.noise(0.11, 0.07, 1900, 'bandpass'); break;
      case 'snip': this.noise(0.045, 0.2, 3600, 'highpass'); this.tone(1900, 1100, 0.06, 'square', 0.045, 0.01); break;
      case 'tickGood': this.tone(760, 980, 0.09, 'sine', 0.11); break;
      case 'tickBad': this.tone(340, 190, 0.16, 'triangle', 0.13); break;
      case 'success': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, i) => this.tone(n, n, 0.18, 'triangle', 0.11, i * 0.085));
        break;
      }
      case 'tada': {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((n, i) => this.tone(n, n, 0.26, 'triangle', 0.11, i * 0.09));
        this.tone(1568, 1568, 0.5, 'sine', 0.07, 0.48);
        break;
      }
      case 'error': this.tone(420, 280, 0.2, 'triangle', 0.12); this.tone(280, 210, 0.2, 'triangle', 0.09, 0.12); break;
      case 'penalty': this.tone(420, 200, 0.26, 'sawtooth', 0.06); break;
      case 'heart': this.tone(760, 1040, 0.12, 'sine', 0.1); this.tone(1040, 1240, 0.16, 'sine', 0.07, 0.1); break;
      case 'coin': this.tone(1175, 1175, 0.08, 'square', 0.06); this.tone(1568, 1568, 0.22, 'square', 0.055, 0.07); break;
      case 'levelUp': {
        const notes = [392, 523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, i) => { this.tone(n, n, 0.26, 'triangle', 0.12, i * 0.11); this.tone(n * 2, n * 2, 0.2, 'sine', 0.045, i * 0.11); });
        break;
      }
      case 'coo': this.coo(pitchBias); break;
      case 'scuffle': this.noise(0.1, 0.09, 1400, 'bandpass'); this.tone(360 + pitchBias * 80, 300, 0.11, 'triangle', 0.06, 0.03); this.noise(0.14, 0.06, 1200, 'bandpass', 0.08); break;
      case 'splash': this.noise(0.26, 0.14, 1100, 'bandpass'); this.tone(640, 320, 0.16, 'sine', 0.05, 0.02); break;
      case 'spray': this.noise(0.24, 0.1, 4200, 'highpass'); break;
      case 'wipe': this.noise(0.2, 0.08, 2200, 'bandpass'); break;
      case 'pour': this.noise(0.32, 0.08, 700, 'lowpass'); this.tone(340, 250, 0.22, 'sine', 0.04); break;
      case 'draw': this.tone(659.25, 659.25, 0.14, 'triangle', 0.1); this.tone(987.77, 987.77, 0.24, 'triangle', 0.09, 0.11); break;
      case 'crate': this.tone(160, 90, 0.16, 'sine', 0.2); this.noise(0.12, 0.1, 500, 'lowpass'); this.tone(880, 1320, 0.22, 'sine', 0.09, 0.1); break;
      case 'egg': this.tone(620, 900, 0.1, 'sine', 0.08); this.tone(900, 760, 0.16, 'triangle', 0.08, 0.09); break;
      case 'release': {
        this.noise(0.55, 0.1, 1300, 'bandpass');
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((n, i) => this.tone(n, n, 0.3, 'sine', 0.085, i * 0.1));
        break;
      }
      case 'miss': this.tone(520, 380, 0.16, 'sine', 0.09); break;
      case 'capture': this.tone(300, 380, 0.12, 'sine', 0.14); this.tone(660, 880, 0.16, 'triangle', 0.09, 0.1); break;
      case 'sparkle': this.tone(1320, 1760, 0.1, 'sine', 0.07); this.tone(1760, 2093, 0.14, 'sine', 0.05, 0.08); break;
      case 'wheelTick': this.tone(1280 + pitchBias * 520, 880 + pitchBias * 380, 0.045, 'triangle', 0.1); this.noise(0.018, 0.05, 2600 + pitchBias * 900, 'bandpass'); break;
      // ---- Wave 3 additions ----
      case 'place': this.tone(190, 130, 0.12, 'sine', 0.16); this.noise(0.07, 0.05, 520, 'lowpass'); this.tone(660, 880, 0.08, 'triangle', 0.05, 0.05); break;
      case 'pickup': this.tone(360, 520, 0.1, 'triangle', 0.1); this.noise(0.06, 0.04, 1500, 'bandpass'); break;
      case 'rotate': this.tone(520, 600, 0.06, 'triangle', 0.1); this.noise(0.03, 0.04, 2200, 'bandpass'); break;
      case 'window': this.tone(1320, 1760, 0.1, 'sine', 0.07); this.tone(1760, 2093, 0.14, 'sine', 0.05, 0.07); this.noise(0.12, 0.05, 3800, 'highpass'); break;
      case 'buy': this.tone(988, 1319, 0.09, 'triangle', 0.11); this.tone(1319, 1568, 0.2, 'triangle', 0.09, 0.08); this.noise(0.05, 0.04, 4200, 'highpass', 0.02); break;
      case 'unlock': {
        this.noise(0.4, 0.07, 900, 'bandpass');
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((n, i) => this.tone(n, n, 0.32, 'triangle', 0.11, i * 0.1));
        this.tone(1568, 1568, 0.55, 'sine', 0.06, 0.52);
        break;
      }
      case 'sweep': this.noise(0.16, 0.09, 2600, 'bandpass', 0, 0.7); this.noise(0.2, 0.08, 1900, 'bandpass', 0.11, 0.7); break;
      case 'toss': this.noise(0.09, 0.07, 1200, 'bandpass'); this.tone(480, 680, 0.08, 'sine', 0.06, 0.02); break;
      case 'treat': this.tone(660, 880, 0.09, 'sine', 0.09); this.tone(880, 1100, 0.12, 'triangle', 0.07, 0.07); break;
      case 'drip': this.tone(900, 1350, 0.07, 'sine', 0.09); this.noise(0.04, 0.03, 3200, 'bandpass', 0.01); break;
      case 'scale': this.tone(880, 880, 0.12, 'sine', 0.07); break;
      case 'hatch': this.noise(0.05, 0.12, 2800, 'bandpass'); this.tone(1400, 2100, 0.12, 'sine', 0.08, 0.04); this.tone(2100, 1700, 0.1, 'sine', 0.07, 0.15); break;
      case 'egg_tap': this.noise(0.028, 0.09, 2800, 'bandpass'); this.tone(1050, 860, 0.05, 'triangle', 0.05, 0.01); break;
      case 'weather': this.noise(0.5, 0.08, 1400, 'bandpass', 0, 0.5); this.tone(659.25, 659.25, 0.22, 'sine', 0.07, 0.06); this.tone(987.77, 987.77, 0.34, 'sine', 0.06, 0.2); break;
      case 'chirp': this.tone(2200, 2900, 0.08, 'sine', 0.07); this.tone(2600, 2000, 0.09, 'sine', 0.06, 0.1); break;
      case 'party': {
        // v1.14: a jaunty four-note radio jingle (radio dance party).
        this.tone(523.25, 659.25, 0.11, 'triangle', 0.09);
        this.tone(659.25, 783.99, 0.11, 'triangle', 0.09, 0.13);
        this.tone(783.99, 1046.5, 0.12, 'triangle', 0.09, 0.26);
        this.tone(1046.5, 783.99, 0.18, 'sine', 0.07, 0.4);
        break;
      }
      default: this.tone(600, 600, 0.06, 'triangle', 0.08); break;
    }
  }
}
