import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { simulate } from '../src/engine/battle.ts';
import { MUTATOR_IDS } from '../src/engine/content.ts';
import { newMatch, rollGuardians } from '../src/engine/match.ts';
import { POWER_LIST } from '../src/engine/powers.ts';
import { Rng } from '../src/engine/rng.ts';

const root = mkdtempSync(join(tmpdir(), 'lab-'));
vi.stubEnv('LAB_ROOT', root);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const claim = 'A long enough reason, with something to look for.';
let store: typeof import('./store.ts'), play: typeof import('./play.ts'), views: typeof import('./view.ts'), analyse: typeof import('./attribution.ts').analyse;
beforeAll(async () => {
  store = await import('./store.ts');
  play = await import('./play.ts');
  views = await import('./view.ts');
  ({ analyse } = await import('./attribution.ts'));
});

describe('lab', () => {
  it('explains battles without changing them', () => {
    for (let seed = 0; seed < 60; seed++) {
      const rng = new Rng(seed);
      const powers = () => rng.shuffle(POWER_LIST).slice(0, 10).map((p) => p.id);
      const input = { seed, mutator: MUTATOR_IDS[seed % 6]!, sides: [{ units: rollGuardians(rng, 3), powers: powers(), boost: 0 }, { units: rollGuardians(rng, 3), powers: powers(), boost: 0 }] } as Parameters<typeof simulate>[0];
      const { winner, beats, survivors, healthLeft, fighters } = analyse(input);
      expect({ winner, beats, survivors, healthLeft }).toEqual(simulate(input));
      for (const f of fighters) expect(f.lost).toBeGreaterThanOrEqual(0);
    }
  });

  it('plays a cycle: hypotheses are required, plans stay secret, reviews are enforced', () => {
    const id = 's/m';
    store.create(id, newMatch('contest', 7, ['A', 'B']));
    const see = (seat: 'A' | 'B') => {
      const base = store.loadBase(id), book = store.loadBook(id, seat);
      return views.view(base, store.planned(base, seat, book), seat, book, store.loadBattles(id));
    };
    expect(() => play.takeStep(id, 'A', { do: 'race', race: 'orc' })).toThrow(/claim/);
    for (const seat of ['A', 'B'] as const) {
      const offer = store.loadBase(id).players[store.seatIndex(seat)]!.raceOffer!;
      for (const o of offer.slice(0, 2)) play.takeStep(id, seat, { do: 'race', race: o.race, claim, confidence: 60 });
    }
    expect(() => play.takeStep(id, 'A', { do: 'end' })).toThrow(/Draft/);
    const draft = (seat: 'A' | 'B') => {
      play.takeStep(id, seat, { do: 'draft' });
      for (const pick of ['unit', 'power'] as const) play.takeStep(id, seat, { do: pick, pick: 0, claim, confidence: 60 });
    };
    draft('A');
    draft('B');
    const unit = store.loadBase(id).players[0]!.raceOffer![0]!.units[0]!;
    const key = `${unit.race}/${unit.cls}`;
    play.takeStep(id, 'A', { do: 'send', rift: 'c1r1', units: [key], claim, confidence: 55, instead: 'staying home' });
    expect(see('B')).toContain("Rival's Units (as of the start of this cycle; races: none)");
    play.takeStep(id, 'A', { do: 'end' });
    expect(() => play.takeStep(id, 'A', { do: 'draft' })).toThrow(/ended/);
    play.takeStep(id, 'B', { do: 'end' });

    expect(store.loadBase(id).cycle).toBe(2);
    const entry = store.loadBook(id, 'A').entries.find((e) => e.kind === 'battle')!;
    expect(entry.outcome).toBe(store.loadBase(id).rifts[0]!.holder === 0 ? 'won' : 'lost');
    expect(() => play.takeStep(id, 'A', { do: 'end' })).toThrow(/Review/);
    play.takeStep(id, 'A', { do: 'review', id: entry.id, verdict: 'mixed', evidence: 'It dealt 40 and lost 60.', surprise: 1 });
    play.takeStep(id, 'A', { do: 'whatif', battle: store.loadBattles(id)[0]!.id, add: 'fervor', expect: 'a slightly faster fight' });
    draft('A');
    play.takeStep(id, 'A', { do: 'end' });
  });
});
