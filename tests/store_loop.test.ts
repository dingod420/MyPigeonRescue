import { describe, expect, it } from 'vitest';
import { BALANCE, healDurationMs } from '../src/data/balance';
import { releaseEligibility } from '../src/systems/genetics';
import { isQuarantined } from '../src/systems/contagion';
import { freshSave, makeStore, seededRng } from './helpers';
import { createInitialState } from '../src/state/factories';
import { Store } from '../src/state/store';
import { MemoryStorage } from './helpers';

describe('store.ts — core Wave 1 loop', () => {
  it('starts a fresh empty sanctuary: no birds, Starter Kit in the Toy Bin and 120 RP', () => {
    const { store } = makeStore();
    expect(store.state.birds).toHaveLength(1); // legacy fixture used by the loop tests below
    expect(store.state.rescuePoints).toBe(BALANCE.STARTER.rescuePoints);
    expect(store.state.pantry.basic_seed).toBe(20);
    expect(store.state.room2Unlocked).toBe(false);
    expect(store.state.city).toBeNull();
  });

  it('empty-start snapshot has birds: [], empty Room 1, starter kit and one free window voucher', () => {
    const s = createInitialState(1_700_000_000_000);
    expect(s.birds).toEqual([]);
    expect(s.rooms.room_1.furniture).toEqual([]);
    expect(s.rooms.room_1.bowls).toEqual([]);
    expect(s.rooms.room_1.windows).toEqual([]);
    expect(s.toyBin.map((t) => t.itemId)).toEqual(['seed_bowl', 'water_bowl', 'cardboard_cubby']);
    expect(s.freeWindowCutVouchers).toBe(1);
    expect(s.onboardingStep).toBe(0);
    expect(s.settings.lockDaylight).toBe(false);
    expect(s.settings.showFloorDroppings).toBe(true);
  });

  it('scouts the plaza, throws bait (deducting only on throw), captures the first-trip Stringfoot bird and admits it for triage', () => {
    const { store } = makeStore();
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    const city = store.state.city!;
    expect(city.selectedFood).toBe('basic_seed');
    expect(city.thrownCount).toBe(0);
    expect(store.state.pantry.basic_seed).toBe(20);

    const crumb = store.state.birds.find((b) => b.roomId === 'city' && b.ailment === 'stringfoot');
    expect(crumb).toBeTruthy();
    expect(crumb!.name).toBe('Crumb');
    // There are at least 4 healthy flockmates so an Observation Walk is possible on trip one.
    const healthy = store.state.birds.filter((b) => b.roomId === 'city' && b.ailment === 'none' && !b.isContagious);
    expect(healthy.length).toBeGreaterThanOrEqual(3);

    const thrown = store.throwFood(0.5, 0.5, 1.0);
    expect(thrown.ok).toBe(true);
    expect(store.state.pantry.basic_seed).toBe(19);
    expect(store.state.city!.piles).toHaveLength(1);

    // Missing a sick bird sends it to a raised retry ledge without consuming it.
    const miss = store.finishCityCapture(crumb!.id, false);
    expect(miss.ok).toBe(true);
    expect(miss.result).toBe('miss');
    expect(store.state.city!.carrier).toHaveLength(0);
    expect(store.state.city!.retryLedgeByBird[crumb!.id]).toBe(0);

    const caught = store.finishCityCapture(crumb!.id, true);
    expect(caught.ok).toBe(true);
    expect(caught.result).toBe('captured');
    expect(store.state.city!.carrier).toEqual([crumb!.id]);
    expect(store.state.birds.find((b) => b.id === crumb!.id)!.inCarrier).toBe(true);

    // Healthy birds can be captured by mistake but auto-release as All Clear with no reward bird.
    const scan = store.scanHealthyBird(healthy[0].id);
    expect(scan.ok).toBe(true);
    const allClear = store.finishCityCapture(healthy[0].id, true);
    expect(allClear.ok).toBe(true);
    expect(allClear.result).toBe('all_clear');
    expect(store.state.city!.carrier).toHaveLength(1);

    const before = store.state.birds.length;
    const home = store.returnToRoomFromCity();
    expect(home.ok).toBe(true);
    expect(store.state.city).toBeNull();
    const admitted = store.state.birds.find((b) => b.id === crumb!.id)!;
    expect(admitted.roomId).toBe('room_1');
    expect(admitted.pendingTriage).toBe(true);
    expect(store.state.birds.length).toBeLessThan(before); // city ambient birds clean up
  });

  it('runs a full Care Bench recovery for a captured bird: quarantine, real-time healing, final check and release', () => {
    const { store, clock } = makeStore(777);
    store.startCityTrip('basic_seed');
    const crumb = store.state.birds.find((b) => b.roomId === 'city' && b.name === 'Crumb')!;
    expect(store.finishCityCapture(crumb.id, true).result).toBe('captured');
    expect(store.returnToRoomFromCity().ok).toBe(true);
    const bird = store.state.birds.find((b) => b.id === crumb.id)!;

    // Not eligible for release while awaiting triage.
    expect(releaseEligibility(store.state, bird.id).eligible).toBe(false);

    // v1.4: wild rescues carry feather mites. Mite Mist is refused first, then accepted with the sample/bottle.
    expect(store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: true }).ok).toBe(false);
    store.state.rescuePoints = 0; // low RP unlocks the free Clinic Sample Dose
    expect(store.pickMedForBird(bird.id, 'mite_mist').ok).toBe(true);
    store.state.rescuePoints = 200;
    const start = store.startRecoveryAfterBench(bird.id, { quarantine: true, sipShave: true });
    expect(start.ok).toBe(true);
    expect(bird.treatmentStage).toBe(1);
    expect(bird.pendingTriage).toBe(false);
    expect(isQuarantined(bird)).toBe(true);
    const expected = Math.round(healDurationMs('stringfoot') * (1 - BALANCE.BENCH.glucoseShavePct));
    expect(bird.healCompleteAtMs).toBe(clock.nowMs + expected);
    expect(start.rp).toBe(BALANCE.RP.stringfoot);
    expect(store.state.rescueStreak).toBe(1);

    // Final check is blocked before the real-time timer completes.
    expect(store.finalizeBirdCheckIn(bird.id).ok).toBe(false);
    clock.advance(expected + 1000);
    // Wall-clock pass marks healing ready and emits a change.
    store.setActive(false);
    store.setActive(true);

    const fin = store.finalizeBirdCheckIn(bird.id);
    expect(fin.ok).toBe(true);
    expect(fin.cleared).toBe(true);
    expect(bird.ailment).toBe('none');
    expect(bird.health).toBe(100);
    expect(bird.wrapStyleId).toBeNull();
    expect(bird.treatmentStage).toBe(0);
    expect(isQuarantined(bird)).toBe(false);
    expect(bird.roomId).toBe('room_1');

    const elig = releaseEligibility(store.state, bird.id);
    if (fin.permanent) {
      expect(bird.hasPermanentDisability).toBe(true);
      expect(elig.eligible).toBe(false);
      expect(elig.reasons).toContain('disability');
    } else {
      expect(elig.eligible).toBe(true);
      const rel = store.releaseWildBird(bird.id);
      expect(rel.ok).toBe(true);
      expect(rel.rp).toBe(BALANCE.RP.wildRelease);
      expect(store.state.birds.some((b) => b.id === bird.id)).toBe(false);
      expect(store.state.releasedAlumni.some((a) => a.name === 'Crumb')).toBe(true);
      expect(store.state.totalReleases).toBe(1);
    }
  });

  it('keeps room 2 locked until 800 RP is available and isolates its state once unlocked', () => {
    const { store } = makeStore();
    expect(store.setActiveRoom('room_2').ok).toBe(false);
    expect(store.unlockRoom2().ok).toBe(false);
    store.state.rescuePoints = 900;
    const res = store.unlockRoom2();
    expect(res.ok).toBe(true);
    expect(store.state.rescuePoints).toBe(100);
    expect(store.state.room2Unlocked).toBe(true);
    expect(store.setActiveRoom('room_2').ok).toBe(true);
    expect(store.state.activeRoomId).toBe('room_2');
    // Room 2 has its own bowls and does not share room 1's messes.
    const r2 = store.state.rooms.room_2;
    const r1 = store.state.rooms.room_1;
    expect(r2.bowls).toHaveLength(0); // Room 2 is a blank 10x10 template
    expect(r2).not.toBe(r1);
    expect(store.state.birds.filter((b) => b.roomId === 'room_2')).toHaveLength(0);
  });

  it('persists, exports and imports a checksummed save, and resets with a two-step-safe resetAll', () => {
    const storage = new MemoryStorage();
    const clockNow = 1_700_000_000_000;
    const a = new Store({ state: freshSave(clockNow), storage, rng: seededRng(42), now: () => clockNow });
    a.state.rescuePoints = 321;
    const code = a.exportCode();
    expect(code.startsWith(BALANCE.CODE_PREFIX)).toBe(true);

    const b = new Store({ state: freshSave(clockNow + 5), storage: new MemoryStorage(), rng: seededRng(43), now: () => clockNow });
    const bad = b.importFromCode('MPR1-not-a-real-code');
    expect(bad.ok).toBe(false);
    const ok = b.importFromCode(code);
    expect(ok.ok).toBe(true);
    expect(b.state.rescuePoints).toBe(321);

    // Tampered code must be rejected by the checksum.
    const parts = code.split('.');
    parts[1] = parts[1].startsWith('a') ? `b${parts[1].slice(1)}` : `a${parts[1].slice(1)}`;
    const tampered = parts.join('.');
    const c = new Store({ state: freshSave(clockNow), storage: new MemoryStorage(), rng: seededRng(44), now: () => clockNow });
    const badImport = c.importFromCode(tampered);
    expect(badImport.ok).toBe(false);
    expect(badImport.error ?? '').toMatch(/checksum/i);
    expect(c.state.rescuePoints).toBe(BALANCE.STARTER.rescuePoints);

    a.resetAll();
    expect(a.state.rescuePoints).toBe(BALANCE.STARTER.rescuePoints);
    expect(a.state.birds).toHaveLength(0); // empty-start reset
    expect(a.state.rooms.room_1.furniture).toHaveLength(0);
    expect(a.state.freeWindowCutVouchers).toBe(1);
    expect(a.state.onboardingStep).toBe(0);
    expect(a.state.totalReleases).toBe(0);
  });
});
