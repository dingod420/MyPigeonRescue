import type { BirdSex, LifeStage } from '../state/types';

/**
 * v1.31: individual pigeon coos.
 * Every bird has its own soft voice. Females sound higher, shorter and softer; males sound lower,
 * longer and rounder. Each bird also differs a little in pitch, length and rhythm.
 * The voice comes from the bird id and its (hidden) sex only, so a bird always sounds the same.
 */
export type CooRhythm = 'even' | 'longShort' | 'shortLong';

export interface BirdVoice {
  /** true = female voice (higher, softer), false = male voice (lower, rounder), null = sex not known. */
  female: boolean | null;
  /** Base pitch of the middle of the coo, in Hz. */
  pitchHz: number;
  /** 0..1: higher is softer and lighter (less lower body in the tone). */
  softness: number;
  /** Base length of one syllable, in ms. */
  syllableMs: number;
  /** 2 or 3 syllables in a full coo. */
  syllables: number;
  rhythm: CooRhythm;
  /** Base loudness factor (before the SFX volume slider). */
  gain: number;
  /** Small pause between syllables, in ms. */
  gapMs: number;
}

export interface CooSyllablePlan {
  freqMul: number;
  durMs: number;
  gapMs: number;
  gainMul: number;
}

/** FNV-1a plus a final avalanche mix, so ids like bird_124 and bird_125 spread far apart. */
function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The voice of one bird. Pure and stable: the same bird always gets the same voice. */
export function birdVoice(bird: { id: string; sex?: BirdSex | null }): BirdVoice {
  const h = hashString(bird.id || 'bird');
  const r1 = (h & 0x3ff) / 1023; // pitch
  const r2 = ((h >>> 10) & 0x3ff) / 1023; // length, tone softness, pause
  const r3 = ((h >>> 20) & 0x3ff) / 1023; // number of notes and rhythm
  const female: boolean | null = bird.sex === 'female' ? true : bird.sex === 'male' ? false : null;

  // Females: 440–510 Hz, soft and light. Males: 265–315 Hz, low and round. Unknown sex: 345–395 Hz, in between.
  const pitchHz = female === true ? 440 + r1 * 70 : female === false ? 265 + r1 * 50 : 345 + r1 * 50;
  const syllableMs = female === true ? 380 + r2 * 90 : female === false ? 520 + r2 * 150 : 450 + r2 * 120;
  const softness = female === true ? 0.72 + r2 * 0.2 : female === false ? 0.18 + r2 * 0.2 : 0.45 + r2 * 0.2;
  const gain = female === true ? 0.042 + r1 * 0.01 : female === false ? 0.052 + r1 * 0.012 : 0.046 + r1 * 0.01;
  const syllables = r3 < 0.45 ? 2 : 3;
  const rhythm: CooRhythm = r3 < 0.33 ? 'even' : r3 < 0.66 ? 'longShort' : 'shortLong';

  return {
    female,
    pitchHz: Math.round(pitchHz),
    softness,
    syllableMs: Math.round(syllableMs),
    syllables,
    rhythm,
    gain,
    gapMs: Math.round(70 + r2 * 70),
  };
}

function fullPlan(voice: BirdVoice): CooSyllablePlan[] {
  const n = voice.syllables === 3 ? 3 : 2;
  const notes: CooSyllablePlan[] = [];
  for (let i = 0; i < n; i++) {
    let durMul = 1;
    let gainMul = 1;
    let freqMul = 1;
    if (n === 3) {
      // Three-note call: soft opening, long full middle "coo", short closing note.
      if (i === 0) { durMul = 0.78; gainMul = 0.85; freqMul = 0.96; }
      else if (i === 1) { durMul = 1.32; gainMul = 1.05; }
      else { durMul = 0.7; gainMul = 0.8; freqMul = 0.94; }
    } else if (voice.rhythm === 'longShort') {
      if (i === 0) { durMul = 1.28; gainMul = 1.05; } else { durMul = 0.8; gainMul = 0.86; freqMul = 0.96; }
    } else if (voice.rhythm === 'shortLong') {
      if (i === 0) { durMul = 0.78; gainMul = 0.85; freqMul = 1.04; } else { durMul = 1.3; gainMul = 1.06; }
    } else if (i === 1) {
      freqMul = 0.95; gainMul = 0.92;
    }
    notes.push({
      freqMul,
      durMs: Math.round(voice.syllableMs * durMul),
      gapMs: i === n - 1 ? 0 : Math.round(voice.gapMs * (1 + i * 0.2)),
      gainMul,
    });
  }
  return notes;
}

/** The notes of one coo: the full 2–3 note call for the room, or one short note as a reply. */
export function cooSyllables(voice: BirdVoice, short = false): CooSyllablePlan[] {
  const full = fullPlan(voice);
  if (!short) return full;
  // The reply is the bird's fullest single note: same pitch and tone, just one short "coo".
  let best = full[0];
  for (const n of full) if (n.durMs > best.durMs) best = n;
  return [{ freqMul: best.freqMul, durMs: Math.round(best.durMs * 0.9), gapMs: 0, gainMul: best.gainMul }];
}

// ---- Room coo chorus: quiet, few, never noisy ----------------------------------------------

export interface CooCandidate {
  id: string;
  voice: BirdVoice;
}

/** Shortest gap after any room coo. */
export const ROOM_COO_MIN_GAP_MS = 5000;
/** The gap stretches a little for each extra bird in the room (up to five extra birds). */
export const ROOM_COO_EXTRA_GAP_PER_BIRD_MS = 900;
export const ROOM_COO_MAX_EXTRA_GAP_MS = 4500;
/** Extra random pause on top of the gap, so coos never sound like a clock. */
export const ROOM_COO_RANDOM_SPREAD_MS = 4000;
/** Hard cap for a calm room, and the tighter cap when many birds share the room. */
export const ROOM_COO_MAX_PER_MINUTE = 5;
export const ROOM_COO_CROWDED_MAX_PER_MINUTE = 4;
export const ROOM_COO_CROWDED_BIRDS = 4;

/** Gap after a coo when a room holds birdCount birds that can sing. */
export function roomCooGapMs(birdCount: number): number {
  const n = Math.max(1, Math.trunc(birdCount));
  return ROOM_COO_MIN_GAP_MS + Math.min(ROOM_COO_MAX_EXTRA_GAP_MS, ROOM_COO_EXTRA_GAP_PER_BIRD_MS * (n - 1));
}

/** Most coos the whole room may give in one minute: fewer when many birds share the room. */
export function roomCooMaxPerMinute(birdCount: number): number {
  return birdCount >= ROOM_COO_CROWDED_BIRDS ? ROOM_COO_CROWDED_MAX_PER_MINUTE : ROOM_COO_MAX_PER_MINUTE;
}

/**
 * Decides when one bird in the room coos now and then.
 * It leaves a short gap after every coo, stretches the gap a little when many birds share the room,
 * never repeats the same bird twice in a row (when there is a choice), and caps the whole room
 * at 5 coos a minute (4 when 4 or more birds share the room).
 */
export class RoomCooChorus {
  private nextAtMs = 0;
  private lastBirdId: string | null = null;
  private recentMs: number[] = [];

  /** True while a coo schedule is running; reset() clears it. */
  get active(): boolean {
    return this.nextAtMs !== 0;
  }

  reset(): void {
    this.nextAtMs = 0;
    this.lastBirdId = null;
    this.recentMs.length = 0;
  }

  /** Call every frame with the current time (ms) and the birds that can coo. Returns the bird that coos now, or null. */
  tick(nowMs: number, birds: CooCandidate[], rng: () => number = Math.random): CooCandidate | null {
    if (birds.length === 0) {
      this.nextAtMs = nowMs + roomCooGapMs(1);
      return null;
    }
    if (this.nextAtMs === 0) {
      this.nextAtMs = nowMs + roomCooGapMs(birds.length);
      return null;
    }
    if (nowMs < this.nextAtMs) return null;
    while (this.recentMs.length > 0 && nowMs - this.recentMs[0] >= 60_000) this.recentMs.shift();
    if (this.recentMs.length >= roomCooMaxPerMinute(birds.length)) {
      // Cap reached: wait until the oldest coo in the window is a minute old.
      this.nextAtMs = this.recentMs[0] + 60_000 + 400;
      return null;
    }
    let idx = Math.min(birds.length - 1, Math.floor(rng() * birds.length));
    if (birds.length > 1 && birds[idx].id === this.lastBirdId) idx = (idx + 1) % birds.length;
    const pick = birds[idx];
    this.lastBirdId = pick.id;
    this.recentMs.push(nowMs);
    this.nextAtMs = nowMs + roomCooGapMs(birds.length) + Math.floor(rng() * ROOM_COO_RANDOM_SPREAD_MS);
    return pick;
  }
}

export interface CooBirdLike {
  id: string;
  sex?: BirdSex | null;
  lifeStage?: LifeStage;
  inCarrier?: boolean;
  atVet?: boolean;
}

/**
 * Birds that can coo in a room: grown birds and fledglings on the room floor.
 * Eggs, squabs, carrier birds and birds at the vet stay quiet.
 */
export function roomCooCandidates<T extends CooBirdLike>(birds: T[], isOnFloor: (bird: T) => boolean): CooCandidate[] {
  const out: CooCandidate[] = [];
  for (const b of birds) {
    if (b.lifeStage === 'egg' || b.lifeStage === 'squab') continue;
    if (b.inCarrier || b.atVet) continue;
    if (!isOnFloor(b)) continue;
    out.push({ id: b.id, voice: birdVoice(b) });
  }
  return out;
}
