import { describe, expect, it } from 'vitest';
import { DIAGNOSIS_CARDS } from '../src/data/ailments';
import { FIELD_GUIDE, fieldGuideById, fieldGuideForLevel } from '../src/data/fieldGuide';

/**
 * v1.52: every diagnosis case now has a Field Guide card.
 * Two cases share a card that is named for the sign: respiratory infection uses the
 * fluffed card, and the cat-bite puncture emergency uses the emergency card.
 * The other 20 cases have a card with their own id.
 */
const CASE_CARD: Record<string, string> = {
  stringfoot: 'stringfoot',
  wing_injury: 'wing',
  leg_injury: 'leg',
  open_wound: 'open_wound',
  canker: 'canker',
  respiratory_infection: 'fluffed',
  coccidiosis: 'coccidiosis',
  sour_crop: 'sour_crop',
  banded_lost: 'banded',
  event_release_domestic: 'event_release',
  internal_worms: 'internal_worms',
  feather_mites: 'feather_mites',
  pmv_wobble: 'pmv',
  puncture_vet: 'emergency',
  blow_dart: 'blow_dart',
  event_painted: 'event_painted',
  partial_blind: 'partial_blind',
  blind: 'blind',
  crop_blockage: 'crop_blockage',
  hit_by_car: 'hit_by_car',
  hawk_attack: 'hawk_attack',
  bullied_scalp: 'bullied_scalp',
};

describe('v1.52 Field Guide coverage for all 22 cases', () => {
  it('the diagnosis pool still has 22 cases and each one maps to a real Field Guide card', () => {
    expect(DIAGNOSIS_CARDS).toHaveLength(22);
    expect(Object.keys(CASE_CARD).sort()).toEqual([...DIAGNOSIS_CARDS].sort());
    for (const caseId of DIAGNOSIS_CARDS) {
      const card = fieldGuideById(CASE_CARD[caseId]);
      expect(card, `missing guide card for ${caseId}`).toBeTruthy();
    }
  });

  it('the five new case cards are open cards (no unlock lock) and a card per case id exists', () => {
    for (const id of ['open_wound', 'coccidiosis', 'sour_crop', 'internal_worms', 'feather_mites']) {
      const card = fieldGuideById(id);
      expect(card, id).toBeTruthy();
      expect(card!.requiresUnlock, id).toBeFalsy();
      expect(card!.minLevel, id).toBeFalsy();
      expect(card!.paragraphs.length, id).toBeGreaterThanOrEqual(3);
      expect(card!.safetyNote, id).toBeTruthy();
      expect(fieldGuideForLevel(1).some((c) => c.id === id), id).toBe(true);
    }
  });

  it('new cards carry the real-world safety line and never quote a real dose', () => {
    for (const id of ['open_wound', 'coccidiosis', 'sour_crop', 'internal_worms', 'feather_mites']) {
      const card = fieldGuideById(id)!;
      const text = `${card.title} ${card.summary} ${card.paragraphs.join(' ')} ${card.safetyNote ?? ''}`;
      expect(text, id).toMatch(/vet|rehabber/i);
      expect(text, id).not.toMatch(/mg\s*\/\s*kg/i);
    }
  });

  it('new card copy matches the in-game steps and rules', () => {
    expect(fieldGuideById('open_wound')!.paragraphs.join(' ')).toContain('non-stick pad');
    expect(fieldGuideById('coccidiosis')!.paragraphs.join(' ')).toContain('3 timed medicated-water refreshes');
    expect(fieldGuideById('coccidiosis')!.paragraphs.join(' ')).toContain('diluted white vinegar');
    expect(fieldGuideById('sour_crop')!.paragraphs.join(' ')).toContain('not antibiotics');
    expect(fieldGuideById('sour_crop')!.paragraphs.join(' ')).toContain('not contagious');
    expect(fieldGuideById('internal_worms')!.paragraphs.join(' ')).toContain('Quarantine is required');
    expect(fieldGuideById('internal_worms')!.paragraphs.join(' ')).toContain('2 treated-water refreshes');
    expect(fieldGuideById('feather_mites')!.paragraphs.join(' ')).toContain('Mite Mist');
    expect(fieldGuideById('feather_mites')!.paragraphs.join(' ')).toContain('15 minutes');
  });

  it('the respiratory and emergency cards name their case in the title', () => {
    expect(fieldGuideById('fluffed')!.title.toLowerCase()).toContain('respiratory infection');
    expect(fieldGuideById('emergency')!.title.toLowerCase()).toContain('cat bites');
    expect(fieldGuideById('emergency')!.title.toLowerCase()).toContain('puncture');
  });

  it('no duplicate card ids and every card has a title, tag, summary and paragraphs', () => {
    const ids = FIELD_GUIDE.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of FIELD_GUIDE) {
      expect(c.title.trim(), c.id).not.toBe('');
      expect(c.tag.trim(), c.id).not.toBe('');
      expect(c.summary.trim(), c.id).not.toBe('');
      expect(c.paragraphs.length, c.id).toBeGreaterThan(0);
    }
  });
});
