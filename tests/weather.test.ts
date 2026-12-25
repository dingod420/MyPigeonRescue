import { describe, expect, it } from 'vitest';
import { WEATHER_LOOKS, WEATHER_PRESETS, WeatherSystem, isWeatherPreset } from '../src/engine/weatherSystem';
import { normalizeState } from '../src/state/save';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

describe('Wave 3 — aviary weather looks', () => {
  it('ships five presets and every preset has full look data', () => {
    expect(WEATHER_PRESETS).toEqual(['morning', 'golden_hour', 'dusk', 'rain', 'snow']);
    for (const id of WEATHER_PRESETS) {
      const l = WEATHER_LOOKS[id];
      expect(l.id).toBe(id);
      expect(l.label.length).toBeGreaterThan(2);
      expect(l.emoji.length).toBeGreaterThan(0);
      expect(l.blurb.length).toBeGreaterThan(8);
      expect(l.sunIntensity).toBeGreaterThan(0.5);
      expect(l.hemiIntensity).toBeGreaterThan(0.5);
    }
    expect(WEATHER_LOOKS.rain.particle).toBe('rain');
    expect(WEATHER_LOOKS.snow.particle).toBe('snow');
    expect(WEATHER_LOOKS.morning.particle).toBe('none');
    expect(WEATHER_LOOKS.golden_hour.particle).toBe('none');
    expect(WEATHER_LOOKS.dusk.particle).toBe('none');
    expect(isWeatherPreset('rain')).toBe(true);
    expect(isWeatherPreset('tornado')).toBe(false);
  });

  it('keeps weather off by default, stores the picked preset and repairs bad values', () => {
    const { store } = makeStore(31, T);
    expect(store.state.settings.weatherEnabled).toBe(false);
    expect(store.state.settings.weatherPreset).toBe('morning');

    store.setSettings({ weatherEnabled: true, weatherPreset: 'rain' });
    expect(store.state.settings.weatherEnabled).toBe(true);
    expect(store.state.settings.weatherPreset).toBe('rain');

    store.setSettings({ weatherPreset: 'tornado' as never });
    expect(store.state.settings.weatherPreset).toBe('morning');
    expect(store.state.settings.weatherEnabled).toBe(true);

    store.setSettings({ weatherEnabled: false });
    expect(store.state.settings.weatherPreset).toBe('morning');
  });

  it('normalizeState keeps a valid preset and enabled flag, and fixes missing or bad presets', () => {
    const { store } = makeStore(31, T);
    store.setSettings({ weatherEnabled: true, weatherPreset: 'snow' });
    const raw: any = JSON.parse(JSON.stringify(store.state));
    const ok = normalizeState(raw, T);
    expect(ok.settings.weatherEnabled).toBe(true);
    expect(ok.settings.weatherPreset).toBe('snow');

    const bad: any = JSON.parse(JSON.stringify(store.state));
    bad.settings.weatherPreset = 'tornado';
    expect(normalizeState(bad, T).settings.weatherPreset).toBe('morning');

    const missing: any = JSON.parse(JSON.stringify(store.state));
    delete missing.settings.weatherPreset;
    expect(normalizeState(missing, T).settings.weatherPreset).toBe('morning');
    expect(normalizeState(missing, T).settings.weatherEnabled).toBe(true);
  });

  it('is cosmetic only: changing weather never changes bird stats or room state', () => {
    const { store } = makeStore(31, T);
    const birdsBefore = JSON.stringify(store.state.birds);
    const roomsBefore = JSON.stringify(store.state.rooms);
    store.setSettings({ weatherEnabled: true, weatherPreset: 'golden_hour' });
    store.setSettings({ weatherPreset: 'snow' });
    expect(JSON.stringify(store.state.birds)).toBe(birdsBefore);
    expect(JSON.stringify(store.state.rooms)).toBe(roomsBefore);
  });

  it('WeatherSystem helper falls back safely and reports the current look', () => {
    const w = new WeatherSystem();
    expect(w.current).toBe('morning');
    expect(w.getLook().id).toBe('morning');
    w.setEnabled(true);
    w.setPreset('dusk');
    expect(w.current).toBe('dusk');
    expect(w.getLook().label).toBe('Dusk');
    expect(w.getHint().skyColor).toBe(WEATHER_LOOKS.dusk.skyColor);
    w.setPreset('bogus' as never);
    expect(w.current).toBe('dusk');
    w.setEnabled(false);
    expect(w.current).toBe('morning');
  });
});
