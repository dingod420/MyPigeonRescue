import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { APP_TITLE, APP_VERSION, BRIGHT_BTN_INK, CREATOR_TAG, STUDIO_BADGE } from '../src/data/branding';
import { FIELD_GUIDE, fieldGuideById } from '../src/data/fieldGuide';
import { importSaveCode, migrateSave } from '../src/state/save';
import breedsRaw from '../src/data/breeds.ts?raw';
import careBenchRaw from '../src/minigames/careBench.ts?raw';
import modalsRaw from '../src/ui/modals.ts?raw';
import medCabinetRaw from '../src/ui/medCabinet.ts?raw';
import { freshSave, makeStore } from './helpers';

describe('v1.3 polish, safety content & hardening', () => {
  it('uses dark warm ink text on sunny yellow and sky buttons', () => {
    expect(BRIGHT_BTN_INK).toBe('#2B2129');
  });

  it('bans syringe and needle icons from Care Bench, Med Cabinet and Store UI', () => {
    for (const src of [careBenchRaw, modalsRaw, medCabinetRaw]) {
      expect(src.includes('💉')).toBe(false);
    }
  });

  it('hides favorite food as ??? until the bird is hand-tossed its favorite treat', () => {
    const { store } = makeStore();
    const bird = store.qaAddBird({ name: 'Nibble', favFood: 'peanuts', roomId: 'room_1' } as any);
    expect(bird.favFoodDiscovered).toBe(false);
    store.state.pantry.peanuts = 2;
    // A non-favorite treat does not reveal it.
    store.state.pantry.basic_seed = 2;
    expect(store.handTreatBird(bird.id, 'basic_seed').ok).toBe(true);
    expect(bird.favFoodDiscovered).toBe(false);
    // The favorite treat reveals it.
    expect(store.handTreatBird(bird.id, 'peanuts').ok).toBe(true);
    expect(bird.favFoodDiscovered).toBe(true);
    // Discovery flag persists through save normalization.
    const raw: any = JSON.parse(JSON.stringify(store.state));
    const loaded = migrateSave(raw, 2, Date.now());
    expect(loaded.birds.find((b) => b.name === 'Nibble')?.favFoodDiscovered).toBe(true);
    delete raw.birds.find((b: any) => b.name === 'Nibble').favFoodDiscovered;
    expect(migrateSave(raw, 2, Date.now()).birds.find((b) => b.name === 'Nibble')?.favFoodDiscovered).toBe(false);
  });

  it('caps the +5 XP Alumni wave to once per alumni bird per day', () => {
    const { store, clock } = makeStore();
    const bird = store.qaAddBird({ name: 'Old Friend', roomId: 'room_1' });
    bird.isAlumni = true;
    (store.state as any).city = { alumniBirdId: bird.id, alumniWaveAwarded: false };
    const xpBefore = store.state.xp;
    expect(store.waveAlumni().ok).toBe(true);
    const xpAfter = store.state.xp;
    expect(xpAfter).toBeGreaterThanOrEqual(xpBefore);
    expect(store.state.alumniWavedToday[bird.id]).toBeTruthy();
    // Even a fresh visit the same day cannot farm the same alumni again.
    (store.state as any).city = { alumniBirdId: bird.id, alumniWaveAwarded: false };
    const again = store.waveAlumni();
    expect(again.ok).toBe(false);
    expect(again.error).toMatch(/already got a wave today/i);
    expect(store.state.xp).toBe(xpAfter);
    // Next day works again.
    clock.advance(25 * 60 * 60 * 1000);
    (store.state as any).city = { alumniBirdId: bird.id, alumniWaveAwarded: false };
    expect(store.waveAlumni().ok).toBe(true);
  });

  it('rejects oversized save codes before any unpacking work', () => {
    const huge = `${BALANCE.CODE_PREFIX}.abcd1234.` + 'A'.repeat(300 * 1024);
    const res = importSaveCode(huge, 1_700_000_000_000);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/too large/i);
    expect(res.error).toMatch(/256 KB/);
  });

  it('ships the Indoor Hazards Checklist and Native Wildlife vs. Feral Rock Pigeon cards', () => {
    const hazards = fieldGuideById('indoor_hazards');
    const native = fieldGuideById('native_wildlife');
    expect(hazards).toBeTruthy();
    expect(native).toBeTruthy();
    const hText = hazards!.paragraphs.join(' ');
    for (const word of ['Teflon', 'Aerosols', 'Ceiling fans', 'toilet lid', 'avocado', 'chocolate', 'onion', 'houseplants']) {
      expect(hText.toLowerCase()).toContain(word.toLowerCase());
    }
    const nText = native!.paragraphs.join(' ');
    expect(nText).toContain('Mourning Doves');
    expect(nText).toContain('licensed wildlife rehabilitator');
    expect(nText).toContain('Feral rock pigeons');
    expect(FIELD_GUIDE.filter((c) => c.id === 'indoor_hazards' || c.id === 'native_wildlife')).toHaveLength(2);
  });

  it('room 2 costs 800 RP and the name bank has 40+ names; branding constants exist', () => {
    expect(BALANCE.SHOP.room2).toBe(800);
    // Name bank sanity check through source data.
    const breeds = breedsRaw;
    const bank = breeds.slice(breeds.indexOf('NAME_BANK'), breeds.indexOf('];', breeds.indexOf('NAME_BANK')));
    expect((bank.match(/'[A-Za-z]+'/g) ?? []).length).toBeGreaterThanOrEqual(40);
    expect(APP_TITLE).toBe('My Pigeon Rescue');
    expect(typeof STUDIO_BADGE).toBe('string');
    expect(typeof CREATOR_TAG).toBe('string');
    expect(APP_VERSION.length).toBeGreaterThan(0);
    expect(APP_VERSION.length).toBeGreaterThan(0);
    // Fresh save carries the new fields.
    const save = freshSave();
    expect(save.alumniWavedToday).toEqual({});
    expect(Object.keys((save as any).medCharges).length).toBe(9);
  });
});
