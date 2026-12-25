import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { adoptionApplicantsFor, adoptionNeeds, adopterMeetsNeeds } from '../src/data/adoption';
import { dayKey } from '../src/state/clock';
import { roomCapacity } from '../src/state/factories';
import { normalizeState } from '../src/state/save';
import { adoptionEligibility, releaseEligibility } from '../src/systems/genetics';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

describe('God mode (testing switch in Settings)', () => {
  it('is off by default and leaves normal rules in place', () => {
    const { store } = makeStore(51, T);
    expect(store.state.settings.godMode).toBe(false);
    expect(store.godMode).toBe(false);
    expect(roomCapacity(store.state, 'room_1')).toBe(12);
    expect(store.getCarrierCapacity()).toBe(1);
  });

  it('turning it on fills the test kit, unlocks every room, zone and carrier, and removes caps', () => {
    const { store } = makeStore(51, T);
    store.setSettings({ godMode: true });
    const st = store.state;
    expect(st.settings.godMode).toBe(true);
    expect(st.rescuePoints).toBeGreaterThanOrEqual(BALANCE.GOD_MODE.rp);
    expect(st.goldenTokens).toBeGreaterThanOrEqual(BALANCE.GOD_MODE.tokens);
    expect(st.epicSpins).toBeGreaterThanOrEqual(BALANCE.GOD_MODE.spins);
    expect(st.legendarySpins).toBeGreaterThanOrEqual(BALANCE.GOD_MODE.spins);
    expect(st.freeWindowCutVouchers).toBeGreaterThanOrEqual(BALANCE.GOD_MODE.cutVouchers);
    expect(st.room2Unlocked).toBe(true);
    expect(st.aviaryUnlocked).toBe(true);
    expect(st.rooms.room_2).toBeTruthy();
    expect(st.rooms.aviary_1).toBeTruthy();
    expect(st.carrierTier).toBe(3);
    expect(st.unlockedCityZones).toEqual(expect.arrayContaining(['park_plaza', 'rooftop_terrace', 'train_station', 'winter_plaza']));
    expect(st.roomExpansion).toEqual({
      room_1: BALANCE.ROOM_EXPANSION.maxTier,
      room_2: BALANCE.ROOM_EXPANSION.maxTier,
      aviary_1: BALANCE.ROOM_EXPANSION.maxTier,
    });
    for (const food of ['basic_seed', 'safflower', 'peanuts', 'maple_peas', 'sunflower_hearts', 'pigeon_grit'] as const) {
      expect(st.pantry[food]).toBeGreaterThanOrEqual(BALANCE.GOD_MODE.foods);
    }
    expect(roomCapacity(st, 'room_1')).toBe(BALANCE.GOD_MODE.roomCap);
    expect(store.getCarrierCapacity()).toBe(BALANCE.GOD_MODE.carrierCap);
  });

  it('makes purchases, spins, check-ins, tickets and pools free and repeatable', () => {
    const { store } = makeStore(51, T);
    store.setSettings({ godMode: true });
    store.state.rescuePoints = 0;
    store.state.goldenTokens = 0;
    store.state.epicSpins = 0;
    store.state.legendarySpins = 0;

    expect(store.buyFood('basic_seed').ok).toBe(true);
    expect(store.buyMed('mite_mist').ok).toBe(true);
    expect(store.state.rescuePoints).toBe(0);

    const leg = store.spinLegendaryGacha();
    expect(leg.ok).toBe(true);
    expect(leg.queueItem).toBeTruthy();
    expect(store.state.goldenTokens).toBe(0);
    expect(store.spinEpicGacha().ok).toBe(true);
    expect(store.spinEpicGacha().ok).toBe(true);
    expect(store.state.epicSpins).toBe(0);

    expect(store.buyEnrichmentTicket().ok).toBe(true);
    expect(store.buyEnrichmentTicket().ok).toBe(true);
    expect(store.state.rescuePoints).toBe(0); // no price was taken (check-in rewards are not added yet)
    expect(store.claimDailyCheckIn().ok).toBe(true);
    expect(store.claimDailyCheckIn().ok).toBe(true);
  });

  it('removes release and adoption care gates and lets any applicant adopt', () => {
    const { store } = makeStore(51, T);
    const bird = store.state.birds[0];
    bird.health = 40;
    bird.ailment = 'canker';
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(false);
    expect(adoptionEligibility(store.state, bird.id).eligible).toBe(false);

    store.setSettings({ godMode: true });
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(true);
    const ad = adoptionEligibility(store.state, bird.id);
    expect(ad.eligible).toBe(true);

    const mate = ad.bondedMateId ? store.state.birds.find((b) => b.id === ad.bondedMateId) ?? null : null;
    const applicants = adoptionApplicantsFor(bird, mate, dayKey(T));
    const needs = adoptionNeeds(bird, mate);
    const pick = applicants.find((a) => !adopterMeetsNeeds(a, needs).ok) ?? applicants[0];
    const res = store.adoptSanctuaryBird(bird.id, pick.id);
    expect(res.ok).toBe(true);
    expect(res.adoptedIds).toContain(bird.id);
    expect(store.state.adoptedCount).toBe(1);
  });

  it('turning it off brings back normal prices, caps and care gates; unlocks stay', () => {
    const { store } = makeStore(51, T);
    store.setSettings({ godMode: true });
    store.setSettings({ godMode: false });
    expect(store.state.settings.godMode).toBe(false);
    expect(roomCapacity(store.state, 'room_1')).toBe(20); // fully expanded rooms stay expanded
    expect(store.getCarrierCapacity()).toBe(3);

    store.state.rescuePoints = 0;
    const foodBefore = store.state.pantry.basic_seed;
    const buy = store.buyFood('basic_seed');
    expect(buy.ok).toBe(false);
    expect(store.state.pantry.basic_seed).toBe(foodBefore);

    const bird = store.state.birds[0];
    bird.health = 40;
    bird.ailment = 'canker';
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(false);
    expect(adoptionEligibility(store.state, bird.id).eligible).toBe(false);

    store.state.epicSpins = 0;
    expect(store.spinEpicGacha().ok).toBe(false);
  });

  it('keeps the switch through save normalization', () => {
    const { store } = makeStore(51, T);
    store.setSettings({ godMode: true });
    const copy = JSON.parse(JSON.stringify(store.state));
    const norm = normalizeState(copy);
    expect(norm.settings.godMode).toBe(true);
  });
});
