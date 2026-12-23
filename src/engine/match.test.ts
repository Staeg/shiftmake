import { describe, expect, it } from 'vitest';
import { CLASS_IDS, RACE_IDS } from './content.ts';
import { act, assignProblem, blocker, canDraft, clashes, matchHash, newMatch, resolveCycle, veteransFrom, type Action, type Match, closingRift, withFourRifts } from './match.ts';
import { botPlan } from './bot.ts';

function play(match: Match, budget = 60): Match {
  while (!match.finished) {
    for (let who = 0; who < match.players.length; who++) match = botPlan(match, who, { budget });
    match = resolveCycle(match).match;
  }
  return match;
}

describe('match', () => {
  it('never lets a party repeat a race or a class', () => {
    let match = newMatch('campaign', 1, ['A']);
    const p = match.players[0]!;
    p.raceOffer = null;
    p.races = ['elf', 'human'];
    p.roster = [
      { id: 'a', race: 'elf', cls: 'archer', rift: null },
      { id: 'b', race: 'elf', cls: 'druid', rift: null },
      { id: 'c', race: 'human', cls: 'archer', rift: null },
      { id: 'd', race: 'human', cls: 'knight', rift: null },
    ];
    // Even the old exceptions do not lift the rule.
    p.powers = ['tubthumping', 'rSelected'];
    const rift = match.rifts[0]!.id;
    match = act(match, 0, { a: 'assign', unit: 'a', rift });
    expect(() => act(match, 0, { a: 'assign', unit: 'b', rift })).toThrow(/Elven/);
    expect(() => act(match, 0, { a: 'assign', unit: 'c', rift })).toThrow(/class/);
    expect(assignProblem(match, 0, match.players[0]!.roster[3]!, rift)).toBeNull();
  });

  it('gives Guardians the same restriction', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (const rift of newMatch('campaign', seed, ['A']).rifts) {
        rift.guardians.forEach((a, i) => rift.guardians.slice(i + 1).forEach((b) => expect(clashes(a, b)).toBeNull()));
        expect(rift.guardians.length).toBe(rift.tier);
      }
    }
  });

  it('offers one race, one class and one synergy powerup per draft', () => {
    let match = newMatch('campaign', 9, ['A']);
    for (let i = 0; i < 2; i++) match = act(match, 0, { a: 'race', race: match.players[0]!.raceOffer![i]!.race });
    match = act(match, 0, { a: 'draft' });
    const draft = match.players[0]!.draft!;
    expect(draft.units).toHaveLength(3);
    expect(draft.powers).toHaveLength(3);
    match = act(match, 0, { a: 'reroll', side: 'powers' });
    expect(match.players[0]!.draft!.powers).not.toEqual(draft.powers);
    expect(() => act(match, 0, { a: 'reroll', side: 'units' })).toThrow();
  });

  it('asks for the race choice and one finished draft before a cycle can end', () => {
    let match = newMatch('campaign', 9, ['A']);
    expect(blocker(match, 0)).toMatch(/race/);
    for (let i = 0; i < 2; i++) match = act(match, 0, { a: 'race', race: match.players[0]!.raceOffer![i]!.race });
    expect(canDraft(match, 0)).toBe(true);
    expect(blocker(match, 0)).not.toBeNull();
    match = act(match, 0, { a: 'draft' });
    match = act(match, 0, { a: 'takeUnit', index: 0 });
    expect(blocker(match, 0)).not.toBeNull();
    match = act(match, 0, { a: 'takePower', index: 0 });
    expect(blocker(match, 0)).toBeNull();
    expect(canDraft(match, 0)).toBe(false);
    expect(canDraft(resolveCycle(match).match, 0)).toBe(true);
  });

  it('does not require everyone to be assigned', () => {
    let match = newMatch('campaign', 2, ['A']);
    for (let i = 0; i < 2; i++) match = act(match, 0, { a: 'race', race: match.players[0]!.raceOffer![i]!.race });
    const { match: next, records } = resolveCycle(match);
    expect(records).toHaveLength(0);
    expect(next.cycle).toBe(2);
    expect(next.players[0]!.essence).toBe(4);
  });

  it.each(['campaign', 'ladder'] as const)('plays %s to the end', (mode) => {
    const end = play(newMatch(mode, 5, ['A']));
    expect(end.cycle).toBe(10);
    expect(end.players[0]!.races).toHaveLength(4);
    expect(end.players[0]!.vp).toBeGreaterThan(0);
    for (const u of end.players[0]!.roster) expect(RACE_IDS.includes(u.race) && CLASS_IDS.includes(u.cls)).toBe(true);
  });

  it('plays a contest to the end and holds Rifts between cycles', () => {
    let match = newMatch('contest', 8, ['A', 'B']);
    let held = false;
    while (!match.finished) {
      for (const who of [0, 1]) match = botPlan(match, who, { budget: 60 });
      match = resolveCycle(match).match;
      for (const rift of match.rifts) {
        if (rift.holder === null) continue;
        held = true;
        expect(match.players[rift.holder]!.roster.some((u) => u.rift === rift.id)).toBe(true);
      }
    }
    expect(held).toBe(true);
    expect(match.rifts.map((r) => r.tier).sort()).toEqual([1, 2, 3, 4]);
  });

  it.each(['campaign', 'ladder', 'contest'] as const)('always has four Rifts in %s', (mode) => {
    let match = newMatch(mode, 3, mode === 'contest' ? ['A', 'B'] : ['A']);
    while (!match.finished) {
      expect(match.rifts).toHaveLength(4);
      expect(new Set(match.rifts.map((r) => r.id)).size).toBe(4);
      match = resolveCycle(match).match;
    }
  });

  it('closes the announced Rift of a contest, pays for it one last time and sends everyone home', () => {
    let match = newMatch('contest', 8, ['A', 'B']);
    expect(closingRift(match)).toBeNull();
    match = resolveCycle(match).match;
    const doomed = closingRift(match)!;
    for (const option of match.players[0]!.raceOffer!.slice(0, 2)) match = act(match, 0, { a: 'race', race: option.race });
    const [keeper, visitor] = match.players[0]!.roster;
    match.rifts[0]!.holder = 0;
    keeper!.rift = doomed.id;
    visitor!.rift = null;
    const next = resolveCycle(match).match;
    expect(next.players[0]!.vp).toBe(1);
    expect(next.players[0]!.roster[0]!.rift).toBeNull();
    expect(next.rifts.map((r) => r.tier)).toEqual([2, 1, 1, 1]);
    expect(closingRift(next)).toBeNull();
  });

  it('brings contests saved with another number of Rifts to four', () => {
    const match = newMatch('contest', 8, ['A', 'B']);
    const few = { ...match, rifts: match.rifts.slice(0, 3) };
    expect(withFourRifts(few).rifts.map((r) => r.id)).toEqual(match.rifts.map((r) => r.id));
    const many = { ...match, rifts: [...match.rifts.slice(0, 3), ...[2, 3, 4].map((tier) => ({ ...match.rifts[3]!, id: `x${tier}`, tier }))] };
    expect(withFourRifts(many).rifts.map((r) => r.tier)).toEqual([1, 2, 3, 4]);
  });

  it('reaches the same state whichever player is applied first, even after a JSON round trip', () => {
    const start = newMatch('online', 77, ['A', 'B']);
    const plan = (who: number): Action[] => {
      const actions: Action[] = [];
      let m = start;
      for (let i = 0; i < 2; i++) actions.push({ a: 'race', race: m.players[who]!.raceOffer![i]!.race });
      actions.push({ a: 'draft' }, { a: 'takeUnit', index: 1 }, { a: 'takePower', index: 2 });
      for (const action of actions) m = act(m, who, action);
      actions.push({ a: 'assign', unit: m.players[who]!.roster[0]!.id, rift: m.rifts[0]!.id });
      return actions;
    };
    const run = (order: number[], m: Match) => order.reduce((acc, who) => plan(who).reduce((s, action) => act(s, who, action), acc), m);
    const a = resolveCycle(run([0, 1], start)).match;
    const b = resolveCycle(run([1, 0], JSON.parse(JSON.stringify(start)))).match;
    expect(matchHash(a)).toBe(matchHash(b));
  });

  it('turns winning parties into Ladder Guardians', () => {
    let match = newMatch('ladder', 21, ['A']);
    match = botPlan(match, 0, { budget: 300 });
    const { match: next, records } = resolveCycle(match);
    const veterans = veteransFrom(next, records);
    expect(veterans.length).toBeGreaterThan(0);
    const later = newMatch('ladder', 22, ['A'], veterans);
    expect(later.rifts.some((r) => r.origin === 'veteran')).toBe(true);
  });
});
