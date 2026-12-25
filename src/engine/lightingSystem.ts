/**
 * Live real-world clock lighting ("Arcade Day / Cozy Lamp Night").
 * Syncs sky, window shafts, lamps and fill light to the player's local time.
 * Never muddy black: night keeps a bright royal-blue sky and warm lamp pools.
 */

export type DayPhase = 'morning' | 'midday' | 'golden' | 'evening';

export interface LightingState {
  phase: DayPhase;
  label: string;
  isNight: boolean;
  /** City sky background + fog color. */
  sky: number;
  fog: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  ambientIntensity: number;
  /** Room backdrop, window shafts and floor sun patches. */
  roomBg: number;
  beamColor: number;
  beamOpacity: number;
  patchOpacity: number;
  /** 0..1: how strongly the overhead pendant lamp / streetlamps glow. */
  lampGlow: number;
}

const MIDDAY: LightingState = {
  phase: 'midday',
  label: 'Bright Midday',
  isNight: false,
  sky: 0x38bdf8,
  fog: 0xbfe8ff,
  hemiSky: 0xfff9e8,
  hemiGround: 0x9fcfae,
  hemiIntensity: 1.2,
  sunColor: 0xfff2d2,
  sunIntensity: 1.75,
  ambientIntensity: 0.25,
  roomBg: 0xe9f4ee,
  beamColor: 0xffe9a8,
  beamOpacity: 0.17,
  patchOpacity: 0.2,
  lampGlow: 0.2,
};

const PHASES: Record<DayPhase, LightingState> = {
  morning: {
    ...MIDDAY,
    phase: 'morning',
    label: 'Morning',
    sky: 0x7dd3fc,
    fog: 0xd6f0fb,
    hemiSky: 0xfff4dc,
    hemiIntensity: 1.15,
    sunColor: 0xffe6bd,
    sunIntensity: 1.6,
    roomBg: 0xf2f7ef,
    beamColor: 0xffe3a0,
    beamOpacity: 0.2,
    patchOpacity: 0.22,
    lampGlow: 0.15,
  },
  midday: MIDDAY,
  golden: {
    ...MIDDAY,
    phase: 'golden',
    label: 'Golden Hour',
    sky: 0x7fb2f0,
    fog: 0xf7d6ae,
    hemiSky: 0xffe2b8,
    hemiGround: 0xb59a74,
    hemiIntensity: 1.12,
    sunColor: 0xffc47a,
    sunIntensity: 1.65,
    ambientIntensity: 0.26,
    roomBg: 0xf6ecdc,
    beamColor: 0xffc56b,
    beamOpacity: 0.26,
    patchOpacity: 0.28,
    lampGlow: 0.6,
  },
  evening: {
    ...MIDDAY,
    phase: 'evening',
    label: 'Lamp-Lit Evening',
    isNight: true,
    sky: 0x1d4ed8, // royal blue, never muddy black
    fog: 0x2b55c9,
    hemiSky: 0x9fb8ff,
    hemiGround: 0x3d4c86,
    hemiIntensity: 0.95,
    sunColor: 0xffd9a0,
    sunIntensity: 1.1,
    ambientIntensity: 0.34,
    roomBg: 0xc7d4f2,
    beamColor: 0xffc46b,
    beamOpacity: 0.22,
    patchOpacity: 0.26,
    lampGlow: 1,
  },
};

/** Pick the lighting mood for the player's local clock. `lockDaylight` forces bright midday. */
export function computeTimeLighting(date: Date = new Date(), lockDaylight = false): LightingState {
  if (lockDaylight) return MIDDAY;
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 5 && h < 9) return PHASES.morning;
  if (h >= 9 && h < 16) return PHASES.midday;
  if (h >= 16 && h < 19) return PHASES.golden;
  return PHASES.evening;
}
