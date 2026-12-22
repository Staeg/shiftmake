/** Rough balance numbers. Usage: npm run report [units|powers|campaign] */
import { simulate, type SideInput } from '../src/engine/battle.ts';
import { CLASS_IDS, RACE_IDS, type UnitSpec } from '../src/engine/content.ts';
import { POWER_LIST } from '../src/engine/powers.ts';
import { newMatch, resolveCycle, rollGuardians } from '../src/engine/match.ts';
import { botPlan } from '../src/engine/bot.ts';
import { Rng } from '../src/engine/rng.ts';

const which = process.argv[2];
const side = (units: UnitSpec[], powers: string[] = []): SideInput => ({ units, powers, boost: 0 });
const pct = (won: number, n: number) => `${Math.round((won * 100) / n)}%`;

if (!which || which === 'units') {
  const tally: Record<string, [number, number]> = {};
  let beats = 0;
  const N = 12000;
  for (let i = 0; i < N; i++) {
    const rng = new Rng(i);
    const size = 1 + (i % 4);
    const sides = [rollGuardians(rng, size), rollGuardians(rng, size)] as const;
    const r = simulate({ seed: i, mutator: null, sides: [side(sides[0]), side(sides[1])] });
    beats += r.beats;
    sides.forEach((units, s) => units.forEach((u) => [u.race, u.cls].forEach((key) => {
      const t = (tally[key] ??= [0, 0]);
      t[1]++;
      if (r.winner === s) t[0]++;
    })));
  }
  console.log(`Win rate without powerups (average battle ${Math.round(beats / N)} beats)`);
  for (const ids of [RACE_IDS, CLASS_IDS]) console.log([...ids].sort((a, b) => tally[b]![0] / tally[b]![1] - tally[a]![0] / tally[a]![1]).map((id) => `${id} ${pct(...tally[id]!)}`).join(', '));
}

if (!which || which === 'powers') {
  console.log('\nWin rate against an equal party when one side adds a powerup it can use');
  const N = 500;
  const rows = POWER_LIST.map((power) => {
    let won = 0;
    for (let i = 0, n = 0; n < N; i++) {
      const rng = new Rng(i);
      const units = rollGuardians(rng, 1 + (n % 4));
      if (power.kind !== 'synergy' && !units.some((u) => u.race === power.for || u.cls === power.for)) {
        const u = units[0]!;
        const clash = power.kind === 'race' ? { race: power.for as never, cls: u.cls } : { race: u.race, cls: power.for as never };
        units[0] = clash;
      }
      n++;
      if (simulate({ seed: i, mutator: null, sides: [side(units, [power.id]), side(units)] }).winner === 0) won++;
    }
    return { name: power.name, kind: power.kind, rate: won / N };
  }).sort((a, b) => b.rate - a.rate);
  console.log(rows.map((r) => `${Math.round(r.rate * 100)}% ${r.name} (${r.kind})`).join('\n'));
}

if (!which || which === 'campaign') {
  console.log('\nBot campaigns');
  for (let seed = 0; seed < 6; seed++) {
    let match = newMatch('campaign', seed, ['Bot']);
    const line: number[] = [];
    while (!match.finished) {
      const before = match.players[0]!.vp;
      match = resolveCycle(botPlan(match, 0, { budget: 400 })).match;
      line.push(match.players[0]!.vp - before);
    }
    console.log(`seed ${seed}: ${match.players[0]!.vp} VP, by cycle ${line.join(' ')} (maximum 5 6 7 8 9 10 10 10 10 10)`);
  }
}
