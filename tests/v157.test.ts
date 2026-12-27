import { describe, expect, it } from 'vitest';
import { clearLabelOverlap } from '../src/ui/hud';

const overlaps = (a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }): boolean =>
  a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;

describe('v1.57: golden feather label clearance', () => {
  it('leaves a feather label alone when no other label touches it', () => {
    // Chip hangs above its tile: 120x50 box with the bottom edge (anchor y) at 430.
    const box = { left: 100, right: 220, top: 380, bottom: 430 };
    expect(clearLabelOverlap(box, [{ left: 90, right: 230, top: 430, bottom: 480 }], 92, 844)).toBe(430);
    expect(clearLabelOverlap(box, [{ left: 300, right: 400, top: 380, bottom: 430 }], 92, 844)).toBe(430);
    expect(clearLabelOverlap(box, [], 92, 844)).toBe(430);
  });

  it('lifts the feather label just above a label it overlaps, with a 4 px gap', () => {
    const box = { left: 100, right: 220, top: 380, bottom: 430 };
    const other = { left: 90, right: 230, top: 350, bottom: 400 };
    const bottom = clearLabelOverlap(box, [other], 92, 844);
    expect(bottom).toBe(346); // top 296, gap 4 px above the other label's top (350)
    expect(overlaps({ ...box, top: bottom - 50, bottom }, other)).toBe(false);
    expect(other.top - bottom).toBe(4);
  });

  it('clears two stacked labels in one call', () => {
    const box = { left: 100, right: 220, top: 380, bottom: 430 };
    const other1 = { left: 90, right: 230, top: 350, bottom: 400 };
    const other2 = { left: 90, right: 230, top: 300, bottom: 354 };
    const bottom = clearLabelOverlap(box, [other1, other2], 92, 844);
    expect(bottom).toBe(296); // lifted over both: 300 - 4
    expect(bottom).toBeLessThan(other2.top - 3);
  });

  it('drops the feather label just below when the top clamp leaves no room above', () => {
    // Chip near the top HUD rows (top clamp 92), overlapping a label that starts above the clamp.
    const box = { left: 100, right: 220, top: 96, bottom: 146 };
    const other = { left: 90, right: 230, top: 60, bottom: 120 };
    const bottom = clearLabelOverlap(box, [other], 92, 844);
    expect(bottom).toBe(174); // top 124, 4 px below the other label's bottom (120)
    expect(overlaps({ ...box, top: bottom - 50, bottom }, other)).toBe(false);
  });

  it('keeps the placed spot when there is no room above or below', () => {
    // Bottom of the play area (vh - 150 = 694): the chip cannot go lower, and the top clamp blocks going higher.
    const box = { left: 100, right: 220, top: 650, bottom: 694 };
    const other = { left: 90, right: 230, top: 30, bottom: 680 };
    expect(clearLabelOverlap(box, [other], 92, 844)).toBe(694);
  });
});
