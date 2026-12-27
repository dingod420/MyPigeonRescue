import { BALANCE } from '../data/balance';
import { formatDuration } from '../state/clock';
import { clamp } from '../state/factories';
import type { FoodId, Pigeon } from '../state/types';

/**
 * v1.5 Petting and interaction math.
 * Every gentle action (pet, head-scritch, hand-treat) scales with:
 *  - attitude (bold, chill, goofy, shy, sassy, homebody)
 *  - Trust tier (low < 35, steady, high >= 80)
 *  - care state (birds still in active treatment rest more and tire faster)
 *  - a comfort meter that rises with each pet and decays with real time
 */

export function attitudePetProfile(attitude: Pigeon['attitude']) {
  return BALANCE.ATTITUDE_PET[attitude] ?? BALANCE.ATTITUDE_PET.chill;
}

/** Comfort 0..100 right now, after real-time decay since the last pet. */
export function petComfortNow(bird: Pick<Pigeon, 'petComfort' | 'petComfortAtMs'>, nowMs: number): number {
  const I = BALANCE.INTERACTION;
  const raw = Math.max(0, Math.min(100, Number(bird.petComfort) || 0));
  const at = typeof bird.petComfortAtMs === 'number' && Number.isFinite(bird.petComfortAtMs) ? bird.petComfortAtMs : nowMs;
  const elapsedSec = Math.max(0, (nowMs - at) / 1000);
  return Math.max(0, raw - elapsedSec * I.petComfortDecayPerSec);
}

/**
 * v1.5: pet timestamps that still count toward the 3-per-24-hour limit.
 * A rolling window is used, so a pet lets go exactly 24 hours after it happened.
 */
export function petTimesInWindow(bird: Pick<Pigeon, 'petTimesMs'>, nowMs: number): number[] {
  const cutoff = nowMs - BALANCE.INTERACTION.petLimitWindowMs;
  const raw = Array.isArray(bird.petTimesMs) ? bird.petTimesMs : [];
  return raw.filter((t) => typeof t === 'number' && Number.isFinite(t) && t > cutoff);
}

/** True while a treatment is still running (the bird is resting). */
function isResting(bird: Pick<Pigeon, 'treatmentStage' | 'healCompleteAtMs'>, nowMs: number): boolean {
  return bird.treatmentStage > 0 && bird.healCompleteAtMs != null && bird.healCompleteAtMs > nowMs;
}

export interface PetPreview {
  canPet: boolean;
  error?: string;
  comfort: number; // rounded, before the pet
  comfortAfter: number; // rounded, after the pet
  happinessGain: number;
  trustGain: number;
  firstToday: boolean;
  line: string;
  petsUsed: number; // pets inside the current 24-hour window
  petsLeft: number; // pets still allowed before the 24-hour limit
  limitReached: boolean;
  limitResetsInMs: number; // time until the oldest counted pet leaves the window
}

/** Work out what the next pet would do, without changing the bird. */
export function previewPet(bird: Pigeon, nowMs: number, today: string): PetPreview {
  const I = BALANCE.INTERACTION;
  const prof = attitudePetProfile(bird.attitude);
  const comfort = petComfortNow(bird, nowMs);
  const firstToday = bird.lastPetDate !== today;
  const recentPets = petTimesInWindow(bird, nowMs);
  const petsUsed = recentPets.length;
  const petsLeft = Math.max(0, I.petMaxPer24h - petsUsed);
  const limitReached = petsLeft <= 0;
  const oldest = recentPets.length ? Math.min(...recentPets) : nowMs;
  const limitResetsInMs = limitReached ? Math.max(1000, oldest + I.petLimitWindowMs - nowMs) : 0;
  const lowTrust = bird.trust < I.petLowTrustMax;
  const highTrust = bird.trust >= I.petHighTrustMin;

  const happyMult = prof.happiness * (lowTrust ? I.lowTrustHappyMult : highTrust ? I.highTrustHappyMult : 1);
  const rawHappy = (firstToday ? I.petDailyHappiness : I.petExtraHappiness) * happyMult;
  const happinessGain = firstToday ? Math.max(1, Math.round(rawHappy)) : Math.round(rawHappy * 10) / 10;
  const trustGain = firstToday ? Math.max(1, Math.round(I.petDailyTrust * prof.trust)) : 0;

  let comfortMult = prof.comfort * (lowTrust ? I.lowTrustComfortMult : highTrust ? I.highTrustComfortMult : 1);
  if (isResting(bird, nowMs)) comfortMult *= I.restingComfortMult;
  const comfortAfter = Math.round(Math.min(100, comfort + I.petComfortGain * comfortMult));

  const held = bird.petBreakHold === true && comfort >= I.petComfortResumeBelow;
  const comfortBlocked = comfort >= I.petComfortBreakAt || held;
  const canPet = !limitReached && !comfortBlocked;
  const out: PetPreview = {
    canPet,
    comfort: Math.round(comfort),
    comfortAfter,
    happinessGain,
    trustGain,
    firstToday,
    line: prof.line,
    petsUsed,
    petsLeft,
    limitReached,
    limitResetsInMs,
  };
  if (limitReached) {
    out.error = `${bird.name} already had ${I.petMaxPer24h} pets in 24 hours. Try again in ${formatDuration(limitResetsInMs)}.`;
  } else if (comfortBlocked) {
    out.error = `${bird.name} is all wiggled out. Let them settle for a moment.`;
  }
  return out;
}

export interface PetOutcome {
  ok: boolean;
  error?: string;
  happinessGain?: number;
  trustGain?: number;
  comfort?: number;
  line?: string;
  firstToday?: boolean;
}

/** Apply one pet: enforce the 3-per-24-hour limit, update the comfort meter, daily bonus and capped stats. */
export function applyPet(bird: Pigeon, nowMs: number, today: string): PetOutcome {
  const p = previewPet(bird, nowMs, today);
  if (p.limitReached) {
    // 24-hour pet limit: refused pets give nothing and do not put the bird on a comfort hold.
    bird.petComfort = Math.min(100, Math.round(p.comfort));
    bird.petComfortAtMs = nowMs;
    bird.petTimesMs = petTimesInWindow(bird, nowMs);
    return { ok: false, error: p.error, comfort: p.comfort };
  }
  if (!p.canPet) {
    // Save the decayed comfort and hold the bird until it settles below the resume mark.
    bird.petComfort = Math.min(100, p.comfort);
    bird.petComfortAtMs = nowMs;
    bird.petBreakHold = true;
    return { ok: false, error: p.error, comfort: p.comfort };
  }
  bird.petComfort = p.comfortAfter;
  bird.petComfortAtMs = nowMs;
  bird.petBreakHold = false;
  bird.lastPetAtMs = nowMs;
  bird.petTimesMs = [...petTimesInWindow(bird, nowMs), nowMs];
  if (p.firstToday) bird.lastPetDate = today;
  const beforeHappy = bird.happiness;
  const beforeTrust = bird.trust;
  bird.happiness = clamp(bird.happiness + p.happinessGain, 0, 100);
  bird.trust = clamp(bird.trust + p.trustGain, 0, 100);
  // v1.51: report the real clamped gain, so a bird at 100% never shows "+Happiness".
  return {
    ok: true,
    happinessGain: Math.max(0, Math.round((bird.happiness - beforeHappy) * 10) / 10),
    trustGain: Math.max(0, Math.round(bird.trust - beforeTrust)),
    comfort: p.comfortAfter,
    line: p.line,
    firstToday: p.firstToday,
  };
}

export interface ScritchOutcome {
  ok: boolean;
  error?: string;
  trustGain?: number;
  happinessGain?: number;
}

/** Head-scritch: once per day, +Trust, attitude-scaled Happiness, and it calms the comfort meter. */
export function applyScritch(bird: Pigeon, nowMs: number, today: string): ScritchOutcome {
  const T = BALANCE.TRUST;
  const I = BALANCE.INTERACTION;
  if (bird.trust < T.scritchMinTrust) return { ok: false, error: `Reach Trust ${T.scritchMinTrust} to unlock head-scritches. Offer favorite food to build Trust!` };
  if (bird.roomId === 'city') return { ok: false, error: 'Head-scritches happen in the Rescue Room.' };
  if (bird.lastScritchDay === today) return { ok: false, error: `${bird.name} already had today's head-scritch. Come back tomorrow!` };
  const prof = attitudePetProfile(bird.attitude);
  const comfort = petComfortNow(bird, nowMs);
  const happinessGain = Math.max(1, Math.round(I.scritchBaseHappiness * prof.happiness));
  const beforeHappy = bird.happiness;
  const beforeTrust = bird.trust;
  bird.lastScritchDay = today;
  bird.trust = clamp(bird.trust + T.scritch, 0, 100);
  bird.happiness = clamp(bird.happiness + happinessGain, 0, 100);
  bird.petComfort = Math.max(0, Math.round(comfort - I.petComfortGain * I.scritchCalmPct));
  bird.petComfortAtMs = nowMs;
  bird.petBreakHold = false;
  // v1.51: report the real clamped gains (a bird at 100% shows +0 Happiness, not +8).
  return {
    ok: true,
    trustGain: Math.max(0, Math.round(bird.trust - beforeTrust)),
    happinessGain: Math.max(0, Math.round(bird.happiness - beforeHappy)),
  };
}

export interface TreatMath {
  favorite: boolean;
  repeat: boolean;
  happinessGain: number;
  trustGain: number;
}

/** Hand-treat math: favorite food doubles Happiness, attitude scales it, back-to-back treats are half a snack. */
export function treatMath(bird: Pigeon, foodId: FoodId, nowMs: number): TreatMath {
  const I = BALANCE.INTERACTION;
  const prof = attitudePetProfile(bird.attitude);
  const favorite = foodId === bird.favFood;
  const inWindow = typeof bird.lastTreatAtMs === 'number' && nowMs >= bird.lastTreatAtMs && nowMs - bird.lastTreatAtMs < I.treatFreshSec * 1000;
  const repeat = inWindow;
  const baseHappy = 6 * (favorite ? BALANCE.NEEDS.favFoodHappinessMult : 1) * prof.happiness;
  const happinessGain = Math.max(1, Math.round(baseHappy * (repeat ? I.treatRepeatHappyMult : 1)));
  const baseTrust = favorite ? BALANCE.TRUST.favoriteTreat : 2;
  const trustGain = repeat ? Math.max(1, Math.round(baseTrust * I.treatRepeatTrustMult)) : baseTrust;
  return { favorite, repeat, happinessGain, trustGain };
}

/**
 * v1.58 Play: tug-of-war mini-game.
 * Each bird can play up to 3 games in a rolling 24 hours. The first game of the day gives the daily
 * Happiness and Trust bonus; later games in the same day give a small Happiness top-up only.
 */
export function tugTimesInWindow(bird: Pick<Pigeon, 'tugTimesMs'>, nowMs: number): number[] {
  const cutoff = nowMs - BALANCE.INTERACTION.tugLimitWindowMs;
  const raw = Array.isArray(bird.tugTimesMs) ? bird.tugTimesMs : [];
  return raw.filter((t) => typeof t === 'number' && Number.isFinite(t) && t > cutoff);
}

export interface TugPreview {
  canPlay: boolean;
  error?: string;
  firstToday: boolean;
  happinessGain: number;
  trustGain: number;
  playsUsed: number; // games inside the current 24-hour window
  playsLeft: number; // games still allowed before the 24-hour limit
  limitReached: boolean;
  limitResetsInMs: number; // time until the oldest counted game leaves the window
}

/** Work out what the next tug-of-war game would give, without changing the bird. */
export function previewTug(bird: Pigeon, nowMs: number, today: string): TugPreview {
  const I = BALANCE.INTERACTION;
  const prof = attitudePetProfile(bird.attitude);
  const recent = tugTimesInWindow(bird, nowMs);
  const playsUsed = recent.length;
  const playsLeft = Math.max(0, I.tugMaxPer24h - playsUsed);
  const limitReached = playsLeft <= 0;
  const oldest = recent.length ? Math.min(...recent) : nowMs;
  const limitResetsInMs = limitReached ? Math.max(1000, oldest + I.tugLimitWindowMs - nowMs) : 0;
  const firstToday = bird.lastTugDay !== today;
  const rawHappy = (firstToday ? I.tugDailyHappiness : I.tugExtraHappiness) * prof.happiness;
  const happinessGain = Math.max(firstToday ? 1 : 0, Math.round(rawHappy * 10) / 10);
  const trustGain = firstToday ? Math.max(1, Math.round(I.tugDailyTrust * prof.trust)) : 0;
  const out: TugPreview = { canPlay: false, firstToday, happinessGain, trustGain, playsUsed, playsLeft, limitReached, limitResetsInMs };
  if (bird.roomId === 'city') out.error = 'Tug-of-war happens in the Rescue Room.';
  else if (bird.lifeStage === 'egg') out.error = 'Wait until the egg hatches.';
  else if (bird.pendingTriage) out.error = 'Finish Care Bench intake first.';
  else if (limitReached) out.error = `${bird.name} already had ${I.tugMaxPer24h} tug-of-war games in 24 hours. Try again in ${formatDuration(limitResetsInMs)}.`;
  else out.canPlay = true;
  return out;
}

export interface TugOutcome {
  ok: boolean;
  error?: string;
  happinessGain?: number;
  trustGain?: number;
  firstToday?: boolean;
}

/** Apply one finished tug-of-war game: enforce the 3-per-24-hour limit and add the capped stat gains. */
export function applyTug(bird: Pigeon, nowMs: number, today: string): TugOutcome {
  const p = previewTug(bird, nowMs, today);
  if (!p.canPlay) {
    bird.tugTimesMs = tugTimesInWindow(bird, nowMs);
    return { ok: false, error: p.error };
  }
  bird.tugTimesMs = [...tugTimesInWindow(bird, nowMs), nowMs];
  if (p.firstToday) bird.lastTugDay = today;
  const beforeHappy = bird.happiness;
  const beforeTrust = bird.trust;
  bird.happiness = clamp(bird.happiness + p.happinessGain, 0, 100);
  bird.trust = clamp(bird.trust + p.trustGain, 0, 100);
  // Report the real clamped gains, so a bird at 100% never shows "+Happiness".
  return {
    ok: true,
    firstToday: p.firstToday,
    happinessGain: Math.max(0, Math.round((bird.happiness - beforeHappy) * 10) / 10),
    trustGain: Math.max(0, Math.round(bird.trust - beforeTrust)),
  };
}
