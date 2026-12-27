import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { BASIC_FURNITURE_IDS, ENRICHMENT_POOL } from '../src/data/catalog';
import { intakeSeverityFor } from '../src/data/ailments';
import { applyPet, applyScritch } from '../src/systems/interactions';
import { tradeTokens } from '../src/systems/draws';
import { migrateSave } from '../src/state/save';
import { freshSave, makeStore } from './helpers';

const T = 1_700_000_000_000;

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

async function readProjectFile(...parts: string[]): Promise<string> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  return fs.readFileSync(path.join(nodeProc.cwd(), ...parts), 'utf8');
}

describe('v1.51 logic fixes', () => {
  it('save normalization keeps a real 0 for Health, Happiness and Trust', () => {
    const raw: any = JSON.parse(JSON.stringify(freshSave(T)));
    raw.birds[0].health = 0;
    raw.birds[0].happiness = 0;
    raw.birds[0].trust = 0;
    const loaded = migrateSave(raw, BALANCE.SAVE_VERSION, T);
    expect(loaded.birds[0].health).toBe(0);
    expect(loaded.birds[0].happiness).toBe(0);
    expect(loaded.birds[0].trust).toBe(0);
    // Missing or blank values still get the old defaults.
    const raw2: any = JSON.parse(JSON.stringify(freshSave(T)));
    delete raw2.birds[0].health;
    raw2.birds[0].happiness = '';
    const loaded2 = migrateSave(raw2, BALANCE.SAVE_VERSION, T);
    expect(loaded2.birds[0].health).toBe(100);
    expect(loaded2.birds[0].happiness).toBe(70);
  });

  it('furniture Trust and fresh-toy boost cannot be farmed by storing and re-placing', () => {
    const { store } = makeStore(7, T);
    const room = store.state.rooms.room_1;
    const bird = store.qaAddBird({ ailment: 'none', name: 'Cozy', roomId: 'room_1', favActivity: 'hideout', trust: 10 });
    store.state.toyBin = [{ itemId: 'cardboard_cubby', qty: 1, noveltyBoost: true }];
    const trust0 = bird.trust;
    const placed = store.placeFurnitureFromBin('cardboard_cubby', 1, 7, 0);
    expect(placed.ok).toBe(true);
    expect(bird.trust).toBe(trust0 + BALANCE.TRUST.favActivityItem);
    const item = room.furniture.find((f) => f.uid === placed.uid)!;
    expect(item.noveltySec).toBeGreaterThan(0);

    // Store it and place it again: no second Trust, and the fresh-toy timer does not restart.
    expect(store.storeFurniture(item.uid).ok).toBe(true);
    const binEntry = store.state.toyBin.find((t) => t.itemId === 'cardboard_cubby')!;
    expect(binEntry.noveltyBoost).toBe(false);
    expect(binEntry.trustedBirdIds).toContain(bird.id);
    const trust1 = bird.trust;
    const placed2 = store.placeFurnitureFromBin('cardboard_cubby', 1, 7, 0);
    expect(placed2.ok).toBe(true);
    expect(bird.trust).toBe(trust1);
    const item2 = room.furniture.find((f) => f.uid === placed2.uid)!;
    expect(item2.noveltySec).toBe(0);
    expect(item2.trustedBirdIds).toContain(bird.id);
  });

  it('a carrier swap pays no capture XP, so swapping birds in and out cannot farm XP', () => {
    const { store } = makeStore(23, T);
    store.state.carrierTier = 2;
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    const a = store.qaAddBird({ roomId: 'city', origin: 'wild', ailment: 'stringfoot', name: 'SwapA' });
    const b = store.qaAddBird({ roomId: 'city', origin: 'wild', ailment: 'stringfoot', name: 'SwapB' });
    const c = store.qaAddBird({ roomId: 'city', origin: 'wild', ailment: 'stringfoot', name: 'SwapC' });
    const cap1 = store.finishCityCapture(a.id, true);
    expect(cap1.result).toBe('captured');
    expect(cap1.xp).toBe(BALANCE.XP.capture);
    const cap2 = store.finishCityCapture(b.id, true);
    expect(cap2.result).toBe('captured');
    expect(cap2.xp).toBe(BALANCE.XP.capture);

    const xpBefore = store.state.xp;
    const swap1 = store.finishCityCapture(c.id, true, a.id);
    expect(swap1.ok).toBe(true);
    expect(swap1.xp).toBe(0);
    expect(store.state.xp).toBe(xpBefore);
    expect(a.inCarrier).toBe(false);
    expect(a.roomId).toBe('city');
    expect(c.inCarrier).toBe(true);

    // Swap back: still no XP.
    const swap2 = store.finishCityCapture(a.id, true, c.id);
    expect(swap2.ok).toBe(true);
    expect(swap2.xp).toBe(0);
    expect(store.state.xp).toBe(xpBefore);
  });

  it('scritch and pet report the real clamped gains at 100% Happiness', () => {
    const { store } = makeStore(31, T);
    const bird = store.qaAddBird({ ailment: 'none', name: 'Full', roomId: 'room_1', happiness: 100, trust: 40, attitude: 'goofy' });
    const sc = store.scritchBird(bird.id);
    expect(sc.ok).toBe(true);
    expect(sc.happinessGain).toBe(0);
    expect(bird.happiness).toBe(100);
    const pet = store.petBird(bird.id);
    expect(pet.ok).toBe(true);
    expect(pet.happinessGain).toBe(0);
    expect(bird.happiness).toBe(100);
    // Direct interaction math agrees, and a bird below the cap still gets its normal gain.
    const capped = store.qaAddBird({ ailment: 'none', name: 'Cap', roomId: 'room_1', happiness: 100, trust: 40, attitude: 'chill' });
    expect(applyScritch(capped, T, '2026-12-26').happinessGain).toBe(0);
    expect(applyPet(capped, T, '2026-12-26').happinessGain).toBe(0);
    const fresh = store.qaAddBird({ ailment: 'none', name: 'Fresh', roomId: 'room_1', happiness: 50, trust: 40, attitude: 'chill' });
    expect(applyScritch(fresh, T, '2026-12-26').happinessGain).toBeGreaterThan(0);
    expect(applyPet(fresh, T, '2026-12-26').happinessGain).toBeGreaterThan(0);
  });

  it('wild city intakes can arrive severe (hawk attacks always, risk cases about 1 in 6)', () => {
    expect(intakeSeverityFor('hawk_attack', 'bird_101')).toBe('severe');
    expect(intakeSeverityFor('wing_injury', 'bird_102')).toBe('severe');
    expect(intakeSeverityFor('leg_injury', 'bird_107')).toBe('mild');
    expect(intakeSeverityFor('stringfoot', 'bird_114')).toBe('severe');
    expect(intakeSeverityFor('canker', 'bird_102')).toBe('mild');
    expect(intakeSeverityFor('none', 'bird_102')).toBe('mild');

    const { store } = makeStore(41, T);
    expect(store.startCityTrip('basic_seed').ok).toBe(true);
    // The First Play Guide Stringfoot patient stays mild so Step 8 release never stalls.
    const crumb = store.state.birds.find((b) => b.roomId === 'city' && b.name === 'Crumb');
    expect(crumb?.intakeSeverity).toBe('mild');
    for (const b of store.state.birds.filter((x) => x.roomId === 'city')) {
      if (b.ailment === 'hawk_attack') expect(b.intakeSeverity).toBe('severe');
      if (b.ailment === 'none' || b.ailment === 'banded_lost' || b.ailment === 'event_release_domestic' || b.ailment === 'event_painted') {
        expect(b.intakeSeverity).not.toBe('severe');
      }
    }
    // Later trips use the same rule for every wild bird with a care case.
    store.returnToRoomFromCity();
    store.state.firstTripDone = true;
    store.state.birds = store.state.birds.filter((b) => b.roomId !== 'city');
    expect(store.startCityTrip('safflower').ok).toBe(true);
    for (const b of store.state.birds.filter((x) => x.roomId === 'city' && x.origin === 'wild' && x.ailment !== 'none')) {
      expect(b.intakeSeverity).toBe(intakeSeverityFor(b.ailment, b.id));
    }
  });

  it('Golden Token Choice Pack never gives a Store basic (green-rank) item', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const save = freshSave(T);
      save.goldenTokens = BALANCE.TOKENS.choicePackCost;
      const res = tradeTokens(save, 'choice_pack', { rng: () => i / 100, nowMs: T });
      expect(res.ok).toBe(true);
      const id = res.queueItem?.itemId ?? '';
      seen.add(id);
      expect((BASIC_FURNITURE_IDS as readonly string[]).includes(id)).toBe(false);
      expect(ENRICHMENT_POOL.some((e) => e.id === id)).toBe(true);
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('service worker navigation fallback never answers /privacy (or /terms) with index.html', async () => {
    const src = await readProjectFile('vite.config.ts');
    expect(src).toMatch(/navigateFallbackDenylist:\s*\[\/\^\\\/privacy\/,\s*\/\^\\\/terms\/\]/);
  });

  it('the Care Bench shelf leaves the Glucose + Vitamins bottle to the free sip toggle unless it is the main medicine', async () => {
    const bench = await readProjectFile('src', 'minigames', 'careBench.ts');
    expect(bench).toContain("ids: MED_IDS.filter((id) => id !== 'glucose_vitamins' || neededMed === 'glucose_vitamins')");
    // The wrong-bottle note no longer claims "no harm": it names the 5 Happiness dip and zero charge.
    expect(bench).not.toContain('No harm done — try again');
    const adopt = await readProjectFile('src', 'ui', 'modals.ts');
    expect(adopt).toContain("must fit both birds' needs");
    expect(adopt).toContain("'need' : 'needs'");
  });

  it('docs and in-game copy match the code (22 cases, wrong pick costs, 4 blind chimes, glucose sip)', async () => {
    const docs = await readProjectFile('docs', 'FEATURES_AND_HOW_TO_PLAY.md');
    expect(docs).toContain('22-case diagnosis grid');
    expect(docs).not.toContain('16-case diagnosis grid');
    expect(docs).not.toContain('wrong bottle costs nothing');
    expect(docs).not.toContain('wrong diagnosis or wrong bottle costs nothing');
    expect(docs).toContain('A wrong bottle spends no charge and does no Health harm: it costs 5 Happiness');
    expect(docs).toContain('A wrong diagnosis costs −5 Health and −8 Happiness. A wrong bottle spends no charge and costs −5 Happiness.');
    expect(docs).toContain('Glucose + vitamin water sip');
    expect(docs).toContain('22-case diagnosis grid');
    expect(docs).toContain('A wrong pick is gentle: you get a hint and a small dip');
    const info = await readProjectFile('infographic', 'index.html');
    expect(info).not.toContain('wrong bottle costs nothing');
    expect(info).not.toContain('harms no bird');
    expect(info).toContain('wrong bottle spends no charge and costs 5 Happiness');
    const ailments = await readProjectFile('src', 'data', 'ailments.ts');
    expect(ailments).toContain('tap four soft chimes');
    expect(ailments).toContain('Tap 4 soft chimes');
    expect(ailments).not.toContain('three soft chimes');
    expect(ailments).not.toContain('Tap 3 soft chimes');
    const guide = await readProjectFile('src', 'data', 'fieldGuide.ts');
    expect(guide).toContain('four soft chimes');
    expect(guide).not.toContain('three soft chimes');
    // A wrong bottle still costs only 5 Happiness and no charge: the code and MEDS comment agree.
    expect(BALANCE.OUTCOMES.wrongMedHappiness).toBe(-5);
  });
});
