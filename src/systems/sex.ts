import type { BirdSex, Pigeon, RoomState } from '../state/types';

// v1.16: hidden sex. Every pigeon is male or female, but the player only learns it
// from a DNA test or when the bird lays an egg. Males are spunkier, females gentler.

/** Stable hidden sex from a bird id: used for older saves and for every newly created bird. */
export function deterministicSex(id: string): BirdSex {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return h % 2 === 0 ? 'male' : 'female';
}

/** True when the two birds are one male and one female: the only pair that builds a nest and lays an egg. */
export function isOppositeSex(a: { sex?: BirdSex }, b: { sex?: BirdSex }): boolean {
  return (a.sex === 'male' && b.sex === 'female') || (a.sex === 'female' && b.sex === 'male');
}

/** Short label for a known sex. */
export function sexLabel(sex: BirdSex | undefined): string {
  return sex === 'male' ? '♂ Male' : sex === 'female' ? '♀ Female' : 'Sex unknown';
}

/** v1.16 migration: give every bird a hidden sex, and keep existing nest parents one male and one female. */
export function ensureBirdSexes(birds: Pigeon[], rooms: Record<string, RoomState>): void {
  const byId = new Map(birds.map((b) => [b.id, b]));
  for (const b of birds) {
    if (b.sex !== 'male' && b.sex !== 'female') b.sex = deterministicSex(String(b.id));
    b.sexKnown = b.sexKnown === true;
    if (typeof b.dnaTestAtMs !== 'number' || !Number.isFinite(b.dnaTestAtMs)) b.dnaTestAtMs = null;
  }
  for (const room of Object.values(rooms)) {
    for (const nest of room.nests ?? []) {
      const a = byId.get(nest.parentAId);
      const b = byId.get(nest.parentBId);
      // Existing nests keep working: if both parents turned out male, parent B becomes female.
      if (a && b && a.sex === 'male' && b.sex === 'male') b.sex = 'female';
    }
  }
}
