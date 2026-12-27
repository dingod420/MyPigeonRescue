import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { MORPHS } from '../src/data/breeds';

const nodeImport = (specifier: string): Promise<Record<string, any>> => import(/* @vite-ignore */ specifier);
const nodeProc = (globalThis as unknown as { process: { cwd(): string } }).process;

async function readProjectFile(...parts: string[]): Promise<string> {
  const fs = await nodeImport('node:fs');
  const path = await nodeImport('node:path');
  return fs.readFileSync(path.join(nodeProc.cwd(), ...parts), 'utf8');
}

async function readBreedsData(): Promise<Array<Record<string, any>>> {
  const raw = await readProjectFile('infographic', 'breeds-data.js');
  return JSON.parse(raw.replace(/^window\.BREEDS = /, '').replace(/;\s*$/, ''));
}

describe('v1.60 review fixes: health wording, breeds, copy and links', () => {
  it('aligns the overview health-loss rule with the game: small dips, never death, floor of 5', async () => {
    // Game rule: a wrong diagnosis costs 5 Health and 8 Happiness; the harshest mini-game slip costs 5 Health.
    expect(BALANCE.BENCH.wrongDiagnosisHealth).toBe(-5);
    expect(BALANCE.BENCH.wrongDiagnosisHappiness).toBe(-8);
    const penalties = Object.values(BALANCE.MINIGAME_PENALTIES) as Array<{ health?: number; happiness?: number }>;
    for (const p of penalties) {
      if (p.health !== undefined) expect(p.health).toBeGreaterThanOrEqual(-5);
    }
    const info = await readProjectFile('infographic', 'index.html');
    expect(info).not.toContain('never cost Health');
    expect(info).not.toContain('never hurt Health');
    expect(info).not.toContain('Slips only dip Happiness');
    expect(info).toContain('Wrong guesses and slips cause a small, gentle dip (at most −5 Health, −8 Happiness). Health never drops below 5.');
    expect(info).toContain('Mini-game slips give a small, gentle dip only.');
    expect(info).toContain('Slips cause a small, gentle dip only — never death.');
    expect(info).toContain('A wrong pick gives a hint and a small, gentle dip (−5 Health, −8 Happiness).');
  });

  it('shows Spread Black as Rare with the current morph copy and Red Bar as soft gray in the breed data', async () => {
    const breeds = await readBreedsData();
    const spread = breeds.find((b) => b.id === 'spread_black')!;
    const red = breeds.find((b) => b.id === 'red_bar')!;
    expect(spread.rarity).toBe('rare');
    expect(spread.blurb).toBe('Sleek charcoal coat with vivid emerald-violet neck shimmer. Rare wild city morph.');
    expect(MORPHS.spread_black.rarity).toBe('rare');
    expect(MORPHS.spread_black.blurb).toBe('Sleek charcoal coat with vivid emerald-violet neck shimmer. Rare wild city morph.');
    expect(red.blurb).toBe(MORPHS.red_bar.blurb);
    expect(red.blurb).toContain('soft gray coat');
    const info = await readProjectFile('infographic', 'index.html');
    expect(info).not.toContain('Tier 1');
    expect(info).not.toContain('soft grey');
  });

  it('uses US copy and the lowercase contact email in the overview', async () => {
    const info = await readProjectFile('infographic', 'index.html');
    expect(info).not.toContain('Synthesised');
    expect(info).not.toContain('enquiries');
    expect(info).not.toContain('Ngdingo');
    expect(info).not.toMatch(/\bgrey\b/i);
    expect(info).toContain('Synthesized live, so no two birds share a voice.');
    expect(info).toContain('Sponsorship inquiries go to ngdingo@gmail.com');
    expect(info).toContain('href="mailto:ngdingo@gmail.com"');
  });

  it('keeps the release wording consistent on page 11 and the GitHub link exact on page 18', async () => {
    const info = await readProjectFile('infographic', 'index.html');
    expect(info).toContain('Limited sight — cannot be released safely. Release locked.');
    expect(info).toContain('Always a Sanctuary Resident, blind.</b> Cannot be released safely. Release locked.');
    expect(info).not.toContain('cannot be released safely; Release locked');
    expect(info).not.toContain('Cannot be released safely; Release locked');
    expect(info).toContain('<a class="linkcard" href="https://github.com/dingod420/MyPigeonRescue/issues">');
    expect(info).toContain('<span>github.com/dingod420/MyPigeonRescue/issues</span>');
    expect(info).not.toContain('MyPigeon Rescue/issues');
  });

  it('tightens the Homing Pigeon blurb in the game and regenerates the overview breed data from it', async () => {
    const blurb = MORPHS.homer.blurb;
    expect(blurb).toContain('after getting lost during a race — rescued here, never raced');
    expect(blurb).not.toContain('after a lost race');
    const breeds = await readBreedsData();
    expect(breeds.find((b) => b.id === 'homer')!.blurb).toBe(blurb);
  });

  it('keeps the overview on the live game URL with no link to PigeonLife.org yet', async () => {
    const info = await readProjectFile('infographic', 'index.html');
    expect(info).not.toContain('this-game-fnkcme');
    expect(info).not.toMatch(/href="[^"]*pigeonlife/i);
    expect(info).toContain('https://my-pigeon-rescue-bdy930.freebuff.site');
    expect(info).toMatch(/\(v1\.\d+, December 2026\)/);
  });
});
