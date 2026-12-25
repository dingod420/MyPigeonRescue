import { describe, expect, it } from 'vitest';
import {
  birdVoice,
  cooSyllables,
  roomCooCandidates,
  roomCooGapMs,
  roomCooMaxPerMinute,
  RoomCooChorus,
  ROOM_COO_CROWDED_MAX_PER_MINUTE,
  ROOM_COO_MAX_EXTRA_GAP_MS,
  ROOM_COO_MAX_PER_MINUTE,
  ROOM_COO_MIN_GAP_MS,
  type BirdVoice,
  type CooCandidate,
} from '../src/systems/coos';
import { AudioManager } from '../src/engine/audio';

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function candidates(n: number): CooCandidate[] {
  const out: CooCandidate[] = [];
  for (let i = 0; i < n; i++) out.push({ id: `bird_${i + 1}`, voice: birdVoice({ id: `bird_${i + 1}` }) });
  return out;
}

function simulate(birds: CooCandidate[], ms: number, seed = 7, stepMs = 100): Array<{ t: number; id: string }> {
  const chorus = new RoomCooChorus();
  const rng = seededRng(seed);
  const picks: Array<{ t: number; id: string }> = [];
  for (let t = 0; t <= ms; t += stepMs) {
    const p = chorus.tick(t, birds, rng);
    if (p) picks.push({ t, id: p.id });
  }
  return picks;
}

function maxInAnyMinute(picks: Array<{ t: number }>): number {
  let best = 0;
  for (let i = 0; i < picks.length; i++) {
    let n = 0;
    for (let j = i; j < picks.length && picks[j].t - picks[i].t < 60_000; j++) n++;
    if (n > best) best = n;
  }
  return best;
}

describe('v1.31 individual pigeon coos — voices', () => {
  it('gives each bird a stable voice from its id and hidden sex', () => {
    const a1 = birdVoice({ id: 'bird_124', sex: 'female' });
    const a2 = birdVoice({ id: 'bird_124', sex: 'female' });
    expect(a1).toEqual(a2);
    expect(a1.female).toBe(true);
    expect(birdVoice({ id: 'bird_125', sex: 'male' }).female).toBe(false);
    expect(birdVoice({ id: 'bird_126' }).female).toBeNull();
    // An empty id still gets a safe voice.
    expect(birdVoice({ id: '' }).pitchHz).toBeGreaterThan(0);
  });

  it('makes female voices higher, shorter and softer than male voices', () => {
    for (let i = 1; i <= 20; i++) {
      const f = birdVoice({ id: `bird_${i}`, sex: 'female' });
      const m = birdVoice({ id: `bird_${i}`, sex: 'male' });
      const u = birdVoice({ id: `bird_${i}` });
      expect(f.pitchHz).toBeGreaterThan(m.pitchHz);
      expect(f.pitchHz - m.pitchHz).toBeGreaterThan(100);
      expect(f.syllableMs).toBeLessThan(m.syllableMs);
      expect(f.gain).toBeLessThan(m.gain);
      expect(f.softness).toBeGreaterThan(m.softness);
      // Unknown sex sits between male and female pitch.
      expect(u.pitchHz).toBeGreaterThan(m.pitchHz);
      expect(u.pitchHz).toBeLessThan(f.pitchHz);
    }
    // Across many ids, female voices stay above male voices (easy to tell by ear).
    const fMin = Math.min(...Array.from({ length: 60 }, (_, i) => birdVoice({ id: `flock_${i}`, sex: 'female' }).pitchHz));
    const mMax = Math.max(...Array.from({ length: 60 }, (_, i) => birdVoice({ id: `flock_${i}`, sex: 'male' }).pitchHz));
    expect(fMin).toBeGreaterThan(mMax);
  });

  it('gives different birds different pitch, length or rhythm', () => {
    const voices = Array.from({ length: 40 }, (_, i) => birdVoice({ id: `bird_${i + 1}`, sex: i % 2 ? 'female' : 'male' }));
    const pitches = new Set(voices.map((v) => v.pitchHz));
    const lengths = new Set(voices.map((v) => v.syllableMs));
    const rhythms = new Set(voices.map((v) => `${v.syllables}-${v.rhythm}`));
    const whole = new Set(voices.map((v) => `${v.pitchHz}-${v.syllableMs}-${v.syllables}-${v.rhythm}`));
    expect(pitches.size).toBeGreaterThan(20);
    expect(lengths.size).toBeGreaterThan(20);
    expect(rhythms.size).toBeGreaterThanOrEqual(4);
    expect(whole.size).toBeGreaterThan(30);
    // Sequential ids like bird_124 and bird_125 must not land on near-identical voices.
    const a = birdVoice({ id: 'bird_124', sex: 'female' });
    const b = birdVoice({ id: 'bird_125', sex: 'female' });
    expect(a.pitchHz !== b.pitchHz || a.syllableMs !== b.syllableMs || a.rhythm !== b.rhythm).toBe(true);
  });

  it('makes soft, quiet voices and one short reply note', () => {
    for (const sex of ['female', 'male', undefined] as const) {
      for (let i = 1; i <= 12; i++) {
        const v = birdVoice({ id: `bird_${i}`, sex });
        expect(v.gain).toBeGreaterThan(0.03);
        expect(v.gain).toBeLessThanOrEqual(0.065); // always softer than the default 0.07 coo
        expect(v.pitchHz).toBeGreaterThanOrEqual(260);
        expect(v.pitchHz).toBeLessThanOrEqual(515);
        expect(v.syllableMs).toBeGreaterThanOrEqual(370);
        expect(v.syllableMs).toBeLessThanOrEqual(680);
        expect(v.gapMs).toBeGreaterThanOrEqual(70);
        expect(v.gapMs).toBeLessThanOrEqual(140);

        const full = cooSyllables(v, false);
        expect(full.length).toBe(v.syllables);
        expect(full[full.length - 1].gapMs).toBe(0);
        const totalMs = full.reduce((s, n) => s + n.durMs + n.gapMs, 0);
        expect(totalMs).toBeGreaterThan(400);
        expect(totalMs).toBeLessThan(2300);
        for (const n of full) {
          expect(n.durMs).toBeGreaterThan(200);
          expect(n.freqMul).toBeGreaterThan(0.9);
          expect(n.freqMul).toBeLessThan(1.1);
          expect(n.gainMul).toBeGreaterThan(0.5);
          expect(n.gainMul).toBeLessThanOrEqual(1.1);
        }

        const short = cooSyllables(v, true);
        expect(short.length).toBe(1);
        expect(short[0].gapMs).toBe(0);
        const shortMs = short[0].durMs;
        expect(shortMs).toBeLessThan(totalMs);
        expect(shortMs).toBeGreaterThan(250);
        // The reply keeps one of the bird's own notes (same pitch shift), just one short "coo".
        expect(full.some((n) => Math.abs(n.freqMul - short[0].freqMul) < 1e-9)).toBe(true);
      }
    }
  });
});

describe('v1.31 individual pigeon coos — room chorus', () => {
  it('keeps a short gap after each coo and stretches it as the room fills up', () => {
    expect(roomCooGapMs(1)).toBe(ROOM_COO_MIN_GAP_MS);
    expect(roomCooGapMs(2)).toBeGreaterThan(roomCooGapMs(1));
    expect(roomCooGapMs(4)).toBeGreaterThan(roomCooGapMs(2));
    expect(roomCooGapMs(6)).toBe(ROOM_COO_MIN_GAP_MS + ROOM_COO_MAX_EXTRA_GAP_MS);
    expect(roomCooGapMs(30)).toBe(ROOM_COO_MIN_GAP_MS + ROOM_COO_MAX_EXTRA_GAP_MS); // capped, never silent forever
    expect(roomCooGapMs(0)).toBe(ROOM_COO_MIN_GAP_MS);
  });

  it('caps the room at 5 coos a minute, and at 4 a minute when 4 or more birds share it', () => {
    expect(roomCooMaxPerMinute(1)).toBe(ROOM_COO_MAX_PER_MINUTE);
    expect(roomCooMaxPerMinute(3)).toBe(ROOM_COO_MAX_PER_MINUTE);
    expect(roomCooMaxPerMinute(4)).toBe(ROOM_COO_CROWDED_MAX_PER_MINUTE);
    expect(roomCooMaxPerMinute(12)).toBe(ROOM_COO_CROWDED_MAX_PER_MINUTE);

    const solo = simulate(candidates(1), 10 * 60_000);
    expect(solo.length).toBeGreaterThan(20);
    expect(solo.length).toBeLessThanOrEqual(50);
    expect(solo[0].t).toBeGreaterThanOrEqual(ROOM_COO_MIN_GAP_MS);
    for (let i = 1; i < solo.length; i++) expect(solo[i].t - solo[i - 1].t).toBeGreaterThanOrEqual(ROOM_COO_MIN_GAP_MS);
    expect(maxInAnyMinute(solo)).toBeLessThanOrEqual(ROOM_COO_MAX_PER_MINUTE);

    const small = simulate(candidates(3), 10 * 60_000, 11);
    expect(maxInAnyMinute(small)).toBeLessThanOrEqual(ROOM_COO_MAX_PER_MINUTE);
    for (let i = 1; i < small.length; i++) expect(small[i].t - small[i - 1].t).toBeGreaterThanOrEqual(roomCooGapMs(3));

    const crowd = simulate(candidates(12), 10 * 60_000, 23);
    expect(crowd.length).toBeGreaterThan(20);
    expect(crowd.length).toBeLessThan(solo.length + 5);
    expect(maxInAnyMinute(crowd)).toBeLessThanOrEqual(ROOM_COO_CROWDED_MAX_PER_MINUTE);
    for (let i = 1; i < crowd.length; i++) expect(crowd[i].t - crowd[i - 1].t).toBeGreaterThanOrEqual(roomCooGapMs(12));
  });

  it('never repeats the same bird twice in a row when another bird can sing', () => {
    const birds = candidates(2);
    const rng = () => 0; // always picks the first bird; the chorus must rotate to the other one
    const chorus = new RoomCooChorus();
    const order: string[] = [];
    for (let t = 0; t <= 5 * 60_000; t += 100) {
      const p = chorus.tick(t, birds, rng);
      if (p) order.push(p.id);
    }
    expect(order.length).toBeGreaterThan(5);
    for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1]);
    expect(new Set(order).size).toBe(2);
  });

  it('starts quiet, stays safe with no birds, and can be paused and reset', () => {
    const chorus = new RoomCooChorus();
    expect(chorus.active).toBe(false);
    expect(chorus.tick(0, candidates(2), seededRng(1))).toBeNull(); // no coo right on the first frame
    expect(chorus.active).toBe(true);
    expect(chorus.tick(1000, [], seededRng(1))).toBeNull();
    expect(chorus.tick(100_000, [], seededRng(1))).toBeNull();
    // After a reset the next coo waits for a fresh gap again.
    chorus.reset();
    expect(chorus.active).toBe(false);
    const birds = candidates(1);
    expect(chorus.tick(500_000, birds, seededRng(2))).toBeNull();
    let first: number | null = null;
    for (let t = 500_000; t <= 530_000; t += 100) {
      if (chorus.tick(t, birds, seededRng(3))) { first = t; break; }
    }
    expect(first).not.toBeNull();
    expect(first! - 500_000).toBeGreaterThanOrEqual(roomCooGapMs(1));
    expect(first! - 500_000).toBeLessThanOrEqual(roomCooGapMs(1) + 4000);
  });

  it('lists only grown floor birds that are awake and in the room', () => {
    const birds = [
      { id: 'adult_a', lifeStage: 'adult' as const, sex: 'female' as const },
      { id: 'fledge_b', lifeStage: 'fledgling' as const, sex: 'male' as const },
      { id: 'squab_c', lifeStage: 'squab' as const, sex: 'male' as const },
      { id: 'egg_d', lifeStage: 'egg' as const },
      { id: 'vet_e', lifeStage: 'adult' as const, atVet: true },
      { id: 'carrier_f', lifeStage: 'adult' as const, inCarrier: true },
      { id: 'away_g', lifeStage: 'adult' as const },
    ];
    const list = roomCooCandidates(birds, (b) => b.id !== 'away_g');
    expect(list.map((c) => c.id)).toEqual(['adult_a', 'fledge_b']);
    expect(list[0].voice.pitchHz).toBe(birdVoice({ id: 'adult_a', sex: 'female' }).pitchHz);
    expect(list[1].voice.female).toBe(false);
  });
});

describe('v1.31 individual pigeon coos — audio routing', () => {
  it('birdCoo is safe before the first tap (locked audio)', () => {
    const a = new AudioManager();
    expect(() => a.birdCoo(birdVoice({ id: 'bird_1', sex: 'female' }))).not.toThrow();
    expect(() => a.birdCoo(birdVoice({ id: 'bird_2', sex: 'male' }), { short: true, delayMs: 300 })).not.toThrow();
  });

  it('plays each voice as soft sine coos through the SFX bus, so Mute and the SFX slider still apply', async () => {
    const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');

    const gainLog: Array<{ value: number; targets: number[] }> = [];
    const oscLog: Array<{ type: string; freqStarts: number[]; started: number[]; stopped: number[] }> = [];
    const gainParam = () => {
      const rec = { value: 0, targets: [] as number[] };
      gainLog.push(rec);
      return {
        get value() { return rec.value; },
        set value(v: number) { rec.value = v; },
        setValueAtTime() {},
        setTargetAtTime(v: number) { rec.targets.push(v); },
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
        cancelScheduledValues() {},
      };
    };
    const plainParam = () => ({
      value: 0, setValueAtTime(_v: number, _t?: number) {}, setTargetAtTime() {}, linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
    });
    class FakeAudioContext {
      static made: FakeAudioContext[] = [];
      state = 'suspended';
      sampleRate = 100;
      currentTime = 0;
      destination = {};
      constructor() { FakeAudioContext.made.push(this); }
      createGain() { return { gain: gainParam(), connect() {}, disconnect() {} }; }
      createDynamicsCompressor() {
        return { threshold: plainParam(), knee: plainParam(), ratio: plainParam(), attack: plainParam(), release: plainParam(), connect() {} };
      }
      createBuffer(ch: number, len: number) {
        const data = Array.from({ length: ch }, () => new Float32Array(len));
        return { length: len, getChannelData: (i: number) => data[i] };
      }
      createBufferSource() { return { buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} }; }
      createBiquadFilter() { return { type: 'lowpass', frequency: plainParam(), Q: plainParam(), connect() {} }; }
      createOscillator() {
        const rec = { type: 'sine', freqStarts: [] as number[], started: [] as number[], stopped: [] as number[] };
        oscLog.push(rec);
        const frequency = {
          value: 0,
          setValueAtTime(v: number) { rec.freqStarts.push(v); },
          setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {},
        };
        return {
          get type() { return rec.type; },
          set type(v: string) { rec.type = v; },
          frequency,
          connect() {},
          start(t: number) { rec.started.push(t); },
          stop(t: number) { rec.stopped.push(t); },
        };
      }
      addEventListener() {}
      resume() { this.state = 'running'; return Promise.resolve(); }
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
    Object.defineProperty(globalThis, 'window', { value: { AudioContext: FakeAudioContext, setTimeout: () => 0 }, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'Audio', { value: FakeAudio, configurable: true, writable: true });
    try {
      const a = new AudioManager();
      const base = {
        musicVol: 0.5, sfxVol: 0.5, ambienceVol: 0.5, muted: false, reducedMotion: false, lockDaylight: false,
        showFloorDroppings: true, weatherEnabled: false, weatherPreset: 'morning', useCustomMusic: false, godMode: false,
      } as any;
      await a.unlock();
      expect(a.isUnlocked).toBe(true);
      const ctx = FakeAudioContext.made[0];
      // Gain creation order in unlock(): master, music, sfx, ambience.
      const master = gainLog[0];
      const sfx = gainLog[2];
      a.applySettings(base);
      expect(master.targets[master.targets.length - 1]).toBe(2); // MASTER_LEVEL
      expect(sfx.targets[sfx.targets.length - 1]).toBeCloseTo(0.5 * 1.1, 5);

      // A three-note voice plays three sine coo syllables: main tone + quiet body + flutter LFO each.
      const voice3: BirdVoice = { female: true, pitchHz: 470, softness: 0.8, syllableMs: 420, syllables: 3, rhythm: 'even', gain: 0.05, gapMs: 90 };
      const before = oscLog.length;
      a.birdCoo(voice3, { volume: 0.85 });
      const made = oscLog.slice(before);
      expect(made.length).toBe(9);
      // Main tones are sine oscillators with a pitched contour; the throat LFOs have no frequency contour.
      const mains = made.filter((o) => o.type === 'sine' && o.freqStarts.length > 0);
      expect(mains.length).toBe(3);
      expect(made.filter((o) => o.type === 'triangle').length).toBe(3);
      expect(made.filter((o) => o.freqStarts.length === 0).length).toBe(3);
      expect(mains[0].freqStarts[0]).toBeGreaterThan(380);
      expect(mains[0].freqStarts[0]).toBeLessThan(440);
      for (const o of made) {
        expect(o.started.length).toBe(1);
        expect(o.started[0]).toBeGreaterThanOrEqual(0);
        expect(o.stopped[0]).toBeGreaterThan(o.started[0]);
      }
      // Syllables play one after another, never all at once.
      const starts = mains.map((o) => o.started[0]).sort((x, y) => x - y);
      expect(starts[1]).toBeGreaterThan(starts[0] + 0.35);
      expect(starts[2]).toBeGreaterThan(starts[1] + 0.35);

      // Short gap after every bird coo: a second call in the same instant is skipped.
      const afterFirst = oscLog.length;
      a.birdCoo(voice3);
      expect(oscLog.length).toBe(afterFirst);

      // After the gap, the short reply is one syllable (three oscillators).
      ctx.currentTime = 1;
      a.birdCoo(voice3, { short: true, delayMs: 300 });
      const reply = oscLog.slice(afterFirst);
      expect(reply.length).toBe(3);
      expect(reply.filter((o) => o.type === 'sine' && o.freqStarts.length > 0).length).toBe(1);
      expect(reply[0].started[0]).toBeGreaterThanOrEqual(ctx.currentTime + 0.3);

      // Mute and the SFX volume slider still apply to bird coos (same SFX bus under the master mute).
      a.applySettings({ ...base, muted: true });
      expect(master.targets[master.targets.length - 1]).toBe(0);
      a.applySettings({ ...base, muted: false, sfxVol: 0 });
      expect(sfx.targets[sfx.targets.length - 1]).toBe(0);
      a.applySettings({ ...base, sfxVol: 1 });
      expect(sfx.targets[sfx.targets.length - 1]).toBeCloseTo(1.1, 5);
      expect(master.targets[master.targets.length - 1]).toBe(2);
    } finally {
      if (origNav) Object.defineProperty(globalThis, 'navigator', origNav); else delete (globalThis as any).navigator;
      if (origWin) Object.defineProperty(globalThis, 'window', origWin); else delete (globalThis as any).window;
      if (origAudio) Object.defineProperty(globalThis, 'Audio', origAudio); else delete (globalThis as any).Audio;
    }
  });
});
