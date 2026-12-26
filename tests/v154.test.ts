import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { MEDS } from '../src/data/meds';
import { placeLabel } from '../src/ui/hud';
import { makeStore } from './helpers';

const T = 1_700_000_000_000;

describe('v1.54: code-review fixes', () => {
  it('tapping a wrong bottle with no charge and no free sample costs no Happiness', () => {
    const { store } = makeStore(3, T);
    const bird = store.qaAddBird({ ailment: 'wing_injury', roomId: 'room_1' });
    // Plenty of RP (no free Clinic Sample Dose is offered), and zero charges of this bottle.
    store.state.rescuePoints = 200;
    store.state.medCharges.antifungal_crop_drops = 0;
    const happy0 = bird.happiness;
    const res = store.pickMedForBird(bird.id, 'antifungal_crop_drops');
    expect(res.ok).toBe(false);
    expect(res.wrong).toBeFalsy();
    expect(res.error).toBe(`The ${MEDS.antifungal_crop_drops.name} bottle is empty. Buy a refill for ${MEDS.antifungal_crop_drops.price} RP.`);
    expect(bird.happiness).toBe(happy0);
    // With a charge in stock, the wrong bottle costs only 5 Happiness and keeps its charge.
    store.state.medCharges.antifungal_crop_drops = 1;
    const res2 = store.pickMedForBird(bird.id, 'antifungal_crop_drops');
    expect(res2.wrong).toBe(true);
    expect(bird.happiness).toBe(happy0 + BALANCE.OUTCOMES.wrongMedHappiness);
    expect(store.medCharges('antifungal_crop_drops')).toBe(1);
  });

  it('a world label slides left of the zoom buttons instead of sitting under them', () => {
    // 390x844 phone: zoom fabs at x 335..381, y 371..471.
    const zoom = { left: 335, top: 371, bottom: 471 };
    const size = { w: 134, h: 45 };
    // Label centred at x 360 over the zoom column: its right edge moves left of the column.
    const dodged = placeLabel({ x: 360, y: 430 }, size, 390, 844, 92, zoom);
    expect(dodged.x + size.w / 2).toBeLessThanOrEqual(zoom.left - 6);
    expect(dodged.x).toBe(335 - 6 - 67);
    // A label above the zoom column keeps its on-screen clamp.
    const above = placeLabel({ x: 360, y: 330 }, size, 390, 844, 92, zoom);
    expect(above.x).toBe(390 - 67 - 6);
    expect(above.y).toBe(330);
    // A label far left is untouched.
    expect(placeLabel({ x: 80, y: 430 }, size, 390, 844, 92, zoom)).toEqual({ x: 80, y: 430 });
    // No zoom column: the normal clamp applies.
    expect(placeLabel({ x: 360, y: 430 }, size, 390, 844, 92, null).x).toBe(317);
  });
});
