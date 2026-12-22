/**
 * The computer player: drafts at random, then uses real battle simulations to
 * find the smallest party that reliably wins each Rift. Used for Contest vs AI
 * and for the balance report.
 */
import { simulate } from './battle.ts';
import { act, assignProblem, clashes, defenderSide, isGarrison, partySide, type Match, type Rift, type Unit } from './match.ts';
import { Rng, seedFrom } from './rng.ts';

/** Every legal party, smallest first. */
export function legalParties(units: Unit[], max = 4): Unit[][] {
  let layer: Unit[][] = [[]];
  const all: Unit[][] = [];
  for (let size = 1; size <= max; size++) {
    const next: Unit[][] = [];
    for (const party of layer) {
      const from = party.length ? units.indexOf(party[party.length - 1]!) + 1 : 0;
      for (const unit of units.slice(from)) if (!party.some((ally) => clashes(ally, unit))) next.push([...party, unit]);
    }
    all.push(...next);
    layer = next;
  }
  return all;
}

/** Out of `rounds` battles, how many does this party win? Stops early on two losses. */
function wins(match: Match, who: number, rift: Rift, party: Unit[], rounds: number): number {
  const sides: Parameters<typeof simulate>[0]['sides'] = [partySide(match.players[who]!, party), defenderSide(match, rift)];
  let won = 0;
  for (let i = 0; i < rounds; i++) {
    if (simulate({ seed: seedFrom(match.seed, 'think', rift.id, match.cycle, i), mutator: rift.mutator, sides }).winner === 0) won++;
    else if (i - won >= 1) break;
  }
  return won;
}

export interface BotOptions {
  /** Most battles to simulate per cycle. */
  budget: number;
}

export function botPlan(match: Match, who: number, options: BotOptions = { budget: 600 }): Match {
  const rng = new Rng(seedFrom(match.seed, 'bot', who, match.cycle));
  const player = () => match.players[who]!;

  while (player().raceOffer) match = act(match, who, { a: 'race', race: rng.pick(player().raceOffer!.filter((o) => !player().races.includes(o.race)))!.race });
  for (;;) {
    if (!player().draft) {
      try {
        match = act(match, who, { a: 'draft' });
      } catch {
        break;
      }
    }
    const draft = player().draft!;
    if (!draft.unitTaken) match = act(match, who, { a: 'takeUnit', index: rng.int(draft.units.length) });
    if (player().draft && !player().draft!.powerTaken) match = act(match, who, { a: 'takePower', index: rng.int(player().draft!.powers.length) });
  }

  // Start from a clean slate, then take the most valuable Rifts first.
  for (const unit of player().roster) if (unit.rift && !isGarrison(match, who, unit)) match = act(match, who, { a: 'assign', unit: unit.id, rift: null });
  let budget = options.budget;
  const targets = match.rifts.filter((r) => r.holder !== who).sort((a, b) => b.tier - a.tier);
  for (const [i, rift] of targets.entries()) {
    const free = player().roster.filter((u) => !u.rift && !assignProblem(match, who, u, rift.id));
    let share = Math.floor(budget / (targets.length - i));
    const parties = legalParties(free);
    const tries = [1, 2, 3, 4].flatMap((size) => rng.shuffle(parties.filter((p) => p.length === size)).slice(0, Math.ceil(share / 6)));
    for (const party of tries) {
      if (share <= 0) break;
      share -= 3;
      budget -= 3;
      if (wins(match, who, rift, party, 3) < 2) continue;
      for (const unit of party) match = act(match, who, { a: 'assign', unit: unit.id, rift: rift.id });
      break;
    }
  }
  return match;
}
