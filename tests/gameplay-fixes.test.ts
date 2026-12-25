import { describe, expect, it } from 'vitest';
import { MED_BOTTLE_CHARGES, MEDS } from '../src/data/meds';
import { freshSave, makeStore, seededRng } from './helpers';
import { tickContagion, bowlSpreadAilment } from '../src/systems/contagion';
import { isBenchReady, pickBenchCandidate } from '../src/systems/benchPriority';
import { pulseFinishText } from '../src/minigames/precisionPulse';

const T = 1_700_000_000_000;

describe('gameplay fixes from the phone review', () => {
  it('Mite Mist can be bought before Winter Plaza is unlocked', () => {
    const { store } = makeStore(31);
    store.state.unlockedCityZones = store.state.unlockedCityZones.filter((z) => z !== 'winter_plaza');
    store.state.rescuePoints = MEDS.mite_mist.price + 50;
    const res = store.buyMed('mite_mist');
    expect(res.ok).toBe(true);
    expect(store.state.medCharges.mite_mist).toBe(MED_BOTTLE_CHARGES);
    expect(store.state.unlockedCityZones.includes('winter_plaza')).toBe(false);
  });

  it('a flagged shared bowl passes on the sick bird’s own illness, not canker', () => {
    const { store } = makeStore(7, T);
    store.state.birds = [];
    const room = store.state.rooms.room_1;
    room.bowls = [{ id: 'bowl_a', kind: 'water', x: 2, y: 5, fill: 1, flagged: false, sanitizeStep: 0 }];
    room.messes = [];
    room.contagionDrinkAccumSec = 0;
    room.contagionRiskAccumSec = 0;
    const sick = store.qaAddBird({ ailment: 'coccidiosis', isContagious: true, name: 'Cocci', roomId: 'room_1' });
    const well = store.qaAddBird({ ailment: 'none', isContagious: false, name: 'Well', roomId: 'room_1' });
    expect(sick.ailment).toBe('coccidiosis');

    let flagged: any = null;
    for (let i = 0; i < 200 && !flagged; i++) {
      flagged = tickContagion(store.state, 'room_1', 0.1, true, seededRng(3)).find((e) => e.type === 'bowlFlagged');
    }
    expect(flagged).toBeTruthy();
    expect(room.bowls[0].flagged).toBe(true);
    expect(room.bowls[0].sourceAilment).toBe('coccidiosis');

    const events = tickContagion(store.state, 'room_1', 90.1, true, () => 0);
    expect(events.some((e) => e.type === 'birdInfected' && e.birdId === well.id)).toBe(true);
    expect(well.ailment).toBe('coccidiosis');
    expect(well.isContagious).toBe(true);
    expect(well.inRoomInfection).toBe(true);
    expect(sick.ailment).toBe('coccidiosis');
  });

  it('feather mites do not flag a shared bowl; bowl-spread illnesses map to their own illness', () => {
    expect(bowlSpreadAilment('canker')).toBe('canker');
    expect(bowlSpreadAilment('respiratory_fluffed')).toBe('respiratory_infection');
    expect(bowlSpreadAilment('sour_crop')).toBe('sour_crop');
    expect(bowlSpreadAilment('feather_mites')).toBeNull();

    const { store } = makeStore(7, T);
    store.state.birds = [];
    const room = store.state.rooms.room_1;
    room.bowls = [{ id: 'bowl_b', kind: 'water', x: 2, y: 5, fill: 1, flagged: false, sanitizeStep: 0 }];
    room.messes = [];
    room.contagionDrinkAccumSec = 0;
    room.contagionRiskAccumSec = 0;
    store.qaAddBird({ ailment: 'feather_mites', isContagious: true, name: 'Mitey', roomId: 'room_1' });
    const well = store.qaAddBird({ ailment: 'none', isContagious: false, name: 'Well', roomId: 'room_1' });
    for (let i = 0; i < 200; i++) {
      const ev = tickContagion(store.state, 'room_1', 0.1, true, seededRng(5 + i));
      expect(ev.some((e) => e.type === 'birdInfected')).toBe(false);
    }
    expect(room.bowls[0].flagged).toBe(false);
    expect(well.ailment).toBe('none');
  });

  it('Care Bench picks any finished water-course bird, not only canker', () => {
    const { store } = makeStore(31, T);
    const now = T + 1000;
    store.state.birds = [];
    const cankerMid = store.qaAddBird({ ailment: 'canker', isContagious: false, name: 'CankerMid', roomId: 'room_1' });
    cankerMid.treatmentStage = 1;
    cankerMid.healCompleteAtMs = now + 60_000;
    expect(isBenchReady(cankerMid, now)).toBe(false);

    const cocciDone = store.qaAddBird({ ailment: 'coccidiosis', isContagious: false, name: 'CocciDone', roomId: 'room_1' });
    cocciDone.treatmentStage = 1;
    cocciDone.healCompleteAtMs = now - 1;
    expect(isBenchReady(cocciDone, now)).toBe(true);

    const pick = pickBenchCandidate(store.state.birds, (b) => b.roomId === 'room_1', now);
    expect(pick?.id).toBe(cocciDone.id);

    // A finished respiratory bird also beats one still mid-course.
    const respDone = store.qaAddBird({ ailment: 'respiratory_fluffed', isContagious: false, name: 'RespDone', roomId: 'room_1' });
    respDone.treatmentStage = 1;
    respDone.healCompleteAtMs = now - 5;
    cankerMid.pendingTriage = false;
    expect(pickBenchCandidate([cankerMid, respDone], () => true, now)?.id).toBe(respDone.id);

    // Pending triage still comes first.
    const triage = store.qaAddBird({ ailment: 'none', name: 'Triage', roomId: 'room_1' });
    triage.pendingTriage = true;
    expect(pickBenchCandidate([cankerMid, cocciDone, triage], () => true, now)?.id).toBe(triage.id);

    // Mid-course fallback uses the water-course rule too: a coccidiosis bird mid-course is picked before a non-water bird.
    cankerMid.pendingTriage = false;
    const cocciMid = store.qaAddBird({ ailment: 'coccidiosis', isContagious: false, name: 'CocciMid', roomId: 'room_1' });
    cocciMid.treatmentStage = 1;
    cocciMid.healCompleteAtMs = now + 60_000;
    const legBird = store.qaAddBird({ ailment: 'wing_injury', name: 'Wing', roomId: 'room_1' });
    legBird.treatmentStage = 1;
    legBird.healCompleteAtMs = now + 60_000;
    expect(pickBenchCandidate([legBird, cocciMid], () => true, now)?.id).toBe(cocciMid.id);
  });

  it('gives coccidiosis, sour crop and feather mites their own pulse finish text', () => {
    const cocci = pulseFinishText('coccidiosis');
    const crop = pulseFinishText('sour_crop');
    const mites = pulseFinishText('feather_mites');
    expect(cocci).toBeTruthy();
    expect(crop).toBeTruthy();
    expect(mites).toBeTruthy();
    expect(cocci).not.toBe(crop);
    expect(crop).not.toBe(mites);
    expect(cocci!.toLowerCase()).not.toContain('swallow');
    expect(crop!.toLowerCase()).not.toContain('swallow');
    expect(mites!.toLowerCase()).not.toContain('swallow');
    expect(mites!.toLowerCase()).toContain('mist');
    expect(crop!.toLowerCase()).toContain('crop');
    expect(cocci!.toLowerCase()).toContain('water');
    // The original canker copy is unchanged and handled by the template default.
    expect(pulseFinishText('canker')).toBeNull();
  });
});
