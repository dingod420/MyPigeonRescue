// Wave 3: aviary weather looks (morning, golden hour, dusk, soft rain, snowfall).
// Weather is cosmetic only: it changes light, sky and particles, never bird stats.
import type { WeatherPreset } from '../state/types';

export type { WeatherPreset };

export interface WeatherState {
  preset: WeatherPreset;
  enabled: boolean;
}

export interface WeatherLightingHint {
  skyColor: number;
  sunColor: number;
  sunIntensity: number;
  ambientWarmth: number;
}

export interface WeatherLook extends WeatherLightingHint {
  id: WeatherPreset;
  label: string;
  emoji: string;
  blurb: string;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunHalo: number;
  sunDisc: number;
  sunGlow: number;
  clouds: number;
  hillLight: number;
  hillDark: number;
  treeLight: number;
  treeMid: number;
  treeDark: number;
  particle: 'none' | 'rain' | 'snow';
}

export const WEATHER_PRESETS: WeatherPreset[] = ['morning', 'golden_hour', 'dusk', 'rain', 'snow'];

export const WEATHER_LOOKS: Record<WeatherPreset, WeatherLook> = {
  morning: {
    id: 'morning', label: 'Morning', emoji: '🌅', blurb: 'Fresh, bright morning light.',
    skyColor: 0xbfe8f6, sunColor: 0xfff2d2, sunIntensity: 1.75, ambientWarmth: 1.0,
    hemiSky: 0xffffff, hemiGround: 0xcfe6b8, hemiIntensity: 1.22,
    sunHalo: 0xfff3b8, sunDisc: 0xffe27a, sunGlow: 0xfff0a6,
    clouds: 0xfffdf6, hillLight: 0xa6d98d, hillDark: 0x97cf80,
    treeLight: 0x74c06c, treeMid: 0x63b060, treeDark: 0x58a457, particle: 'none',
  },
  golden_hour: {
    id: 'golden_hour', label: 'Golden Hour', emoji: '🌇', blurb: 'Warm low sun over the aviary.',
    skyColor: 0xffd3a6, sunColor: 0xffc47a, sunIntensity: 1.65, ambientWarmth: 1.1,
    hemiSky: 0xffe8c8, hemiGround: 0xd0a878, hemiIntensity: 1.16,
    sunHalo: 0xffe0b0, sunDisc: 0xffb85c, sunGlow: 0xfff0c0,
    clouds: 0xfff0dc, hillLight: 0xc9bd72, hillDark: 0xb5a55e,
    treeLight: 0x9ba658, treeMid: 0x8a984e, treeDark: 0x7a8a46, particle: 'none',
  },
  dusk: {
    id: 'dusk', label: 'Dusk', emoji: '🌆', blurb: 'Soft violet evening sky.',
    skyColor: 0x9d9bd6, sunColor: 0xffb48a, sunIntensity: 1.1, ambientWarmth: 0.8,
    hemiSky: 0xd8d0ff, hemiGround: 0x7f86a8, hemiIntensity: 1.08,
    sunHalo: 0xf0b6d0, sunDisc: 0xffb48a, sunGlow: 0xffd6b0,
    clouds: 0xe6d2ea, hillLight: 0x8a86b8, hillDark: 0x7b78a6,
    treeLight: 0x5f8a86, treeMid: 0x557d7a, treeDark: 0x4b7070, particle: 'none',
  },
  rain: {
    id: 'rain', label: 'Soft Rain', emoji: '🌧️', blurb: 'Light rain streaks over grey-green hills.',
    skyColor: 0xb8ccd8, sunColor: 0xdfe8ee, sunIntensity: 1.0, ambientWarmth: 0.85,
    hemiSky: 0xe8eff4, hemiGround: 0xa8bab0, hemiIntensity: 1.12,
    sunHalo: 0xe8f0f4, sunDisc: 0xdfe8ee, sunGlow: 0xf2f6f8,
    clouds: 0xd3dee4, hillLight: 0x93b09a, hillDark: 0x86a58e,
    treeLight: 0x6e9c82, treeMid: 0x63927a, treeDark: 0x588771, particle: 'rain',
  },
  snow: {
    id: 'snow', label: 'Snowfall', emoji: '❄️', blurb: 'Gentle snowflakes drift across the aviary.',
    skyColor: 0xdfeaf4, sunColor: 0xffffff, sunIntensity: 1.2, ambientWarmth: 0.95,
    hemiSky: 0xf4f8ff, hemiGround: 0xdfe9f2, hemiIntensity: 1.2,
    sunHalo: 0xf2f7ff, sunDisc: 0xfff0c8, sunGlow: 0xfffaf0,
    clouds: 0xf6fafe, hillLight: 0xeef5fb, hillDark: 0xdde9f3,
    treeLight: 0x8fb4a6, treeMid: 0x7ea899, treeDark: 0x6f998c, particle: 'snow',
  },
};

export function isWeatherPreset(value: unknown): value is WeatherPreset {
  return typeof value === 'string' && (WEATHER_PRESETS as string[]).includes(value);
}

/** Older Wave 3 hint table, kept as a light view over WEATHER_LOOKS. */
export const WAVE3_WEATHER_PRESETS: Record<WeatherPreset, WeatherLightingHint> = {
  morning: WEATHER_LOOKS.morning,
  golden_hour: WEATHER_LOOKS.golden_hour,
  dusk: WEATHER_LOOKS.dusk,
  rain: WEATHER_LOOKS.rain,
  snow: WEATHER_LOOKS.snow,
};

/** Small helper for callers that want the current look instead of reading Settings directly. */
export class WeatherSystem {
  enabled = false;
  private preset: WeatherPreset = 'morning';

  get current(): WeatherPreset {
    return this.preset;
  }

  setEnabled(flag: boolean): void {
    this.enabled = flag;
    if (!flag) this.preset = 'morning';
  }

  setPreset(preset: WeatherPreset): void {
    if (isWeatherPreset(preset)) this.preset = preset;
  }

  getLook(): WeatherLook {
    return WEATHER_LOOKS[this.preset];
  }

  getHint(): WeatherLightingHint {
    return WEATHER_LOOKS[this.preset];
  }

  /** Cosmetic rain and snow motion lives in RoomScene; this stays a harmless tick for compatibility. */
  update(_dt: number): void {
    // no-op
  }
}
