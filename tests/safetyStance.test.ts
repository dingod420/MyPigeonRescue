import { describe, expect, it } from 'vitest';
import { BLEACH_WARNING, FIELD_GUIDE, SAFETY_STANCE_LINE, SAFETY_STANCE_SHORT, fieldGuideById, fieldGuideForLevel } from '../src/data/fieldGuide';
import { MORPHS } from '../src/data/breeds';
import { AILMENTS, EVENT_RELEASE_RELEASE_LOCK_TEXT } from '../src/data/ailments';

describe('v1.26 safety stance', () => {
  it('adds an open-from-the-start Safety stance card that names racing, free flying and event releases', () => {
    const card = fieldGuideById('safety_stance');
    expect(card).toBeTruthy();
    expect(card!.minLevel).toBeUndefined();
    expect(card!.requiresUnlock).not.toBe(true);
    expect(card!.lockedGuideId).toBeUndefined();
    expect(fieldGuideForLevel(1).some((c) => c.id === 'safety_stance')).toBe(true);
    // Near the top of the guide, right after the rehabber safety card.
    expect(FIELD_GUIDE[1].id).toBe('safety_stance');
    const text = [card!.title, card!.summary, ...card!.paragraphs, card!.safetyNote ?? ''].join(' ').toLowerCase();
    for (const word of ['racing', 'free flying', 'event releases', 'rescues']) expect(text).toContain(word);
    expect(text).toContain('never supports');
    expect(text).toContain('no racing, no free-flight training and no ceremony release');
    // Stance says these birds only appear as rescues, never as an activity to try.
    expect(text).toContain('never training or a race entry');
    expect(text).not.toContain('fun to race');
  });

  it('event-release and release guide cards repeat the stance', () => {
    const er = fieldGuideById('event_release')!;
    expect(er.paragraphs.join(' ')).toContain('never supports event releases');
    expect(er.paragraphs.join(' ')).toContain('rescues');
    const rel = fieldGuideById('release')!;
    expect(rel.paragraphs.join(' ')).toContain('never a race, a show or a ceremony release');
    expect(SAFETY_STANCE_LINE).toContain('never supports pigeon racing, free flying or event releases');
    expect(SAFETY_STANCE_SHORT).toContain('never race, free-fly or release birds at events');
    expect(SAFETY_STANCE_SHORT).toContain('rescues');
  });

  it('frames the lost racer and event-release breeds as rescues, and event releases stay permanent', () => {
    expect(MORPHS.homer.blurb.toLowerCase()).toContain('rescued');
    expect(MORPHS.homer.blurb.toLowerCase()).toContain('never raced');
    expect(MORPHS.release_dove.blurb.toLowerCase()).toContain('event release');
    expect(MORPHS.release_dove.blurb.toLowerCase()).toContain('rescue');
    expect(AILMENTS.event_release_domestic.outcome).toBe('permanent');
    expect(AILMENTS.event_release_domestic.roomCare.toLowerCase()).toContain('permanent sanctuary resident');
    expect(AILMENTS.event_release_domestic.roomCare.toLowerCase()).toContain('safe indoors for life');
    expect(EVENT_RELEASE_RELEASE_LOCK_TEXT).toContain('safe indoors for life');
  });

  it('keeps safety-card claims in line with the game code (Dec 26 safety review)', () => {
    const stanceText = fieldGuideById('safety_stance')!.paragraphs.join(' ');
    expect(stanceText).toContain('screened rooms and wire-mesh aviaries');
    expect(stanceText).not.toMatch(/roofed aviar/i);
    const hazardsText = fieldGuideById('indoor_hazards')!.paragraphs.join(' ');
    expect(hazardsText).toContain('a diluted white vinegar spray cleans messy spots and bowls');
    expect(hazardsText).toContain('Mite Mist');
    expect(hazardsText).toContain('The game never uses bleach.');
    expect(hazardsText).not.toMatch(/when birds are away|sprays near birds/i);
    const hygieneText = fieldGuideById('hygiene')!.paragraphs.join(' ');
    expect(hygieneText).toContain('In real life, clean messy spots with diluted white vinegar and water, away from the birds');
    expect(hygieneText).toContain('bowl cleaning has a rinse step');
    expect(BLEACH_WARNING).toContain('species-safe cleaner');
    expect(BLEACH_WARNING).not.toContain('away from the birds');
    expect(BLEACH_WARNING).not.toContain('vinegar spray');
    const releaseText = fieldGuideById('release')!.paragraphs.join(' ');
    expect(releaseText).toContain('75%+ Happiness and 40%+ Trust');
    expect(releaseText).not.toContain('75%+ Happiness or 50%+ Trust');
  });
});
