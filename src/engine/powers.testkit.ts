/** Shared by the powers.*.test.ts files, which are split so they run in parallel. */
import { describe, expect, it } from 'vitest';
import { replay, type BattleInput, type SideInput } from './battle.ts';
import { CLASS_IDS, RACE_IDS, type ClassId, type RaceId, type UnitSpec } from './content.ts';
import { rollGuardians } from './match.ts';
import { POWER_LIST, type Power, type PowerKind } from './powers.ts';
import { Rng } from './rng.ts';

const side = (units: UnitSpec[], powers: string[] = []): SideInput => ({ units, powers, boost: 0 });
const input = (seed: number, a: SideInput, b: SideInput): BattleInput => ({ seed, mutator: null, sides: [a, b] });

/** A party that includes the race or class a powerup needs. */
function partyFor(power: Power, rng: Rng, size: number): UnitSpec[] {
  const race = power.kind === 'race' ? (power.for as RaceId) : rng.pick(RACE_IDS)!;
  const cls = power.kind === 'class' ? (power.for as ClassId) : rng.pick(CLASS_IDS)!;
  const rest = rng.shuffle(RACE_IDS.filter((r) => r !== race));
  const classes = rng.shuffle(CLASS_IDS.filter((c) => c !== cls));
  return [{ race, cls }, ...rest.slice(0, size - 1).map((r, i) => ({ race: r, cls: classes[i]! }))];
}

export function testPowers(kind: PowerKind): void {
  describe(`every ${kind} powerup`, () => {
    it.each(POWER_LIST.filter((p) => p.kind === kind).map((p) => [p.id, p] as const))('%s changes battles', (_id, power) => {
      expect(power.text.length).toBeGreaterThan(20);
      let changed = 0;
      // Stop at the first few differences: more seeds would prove nothing new.
      for (let seed = 0; seed < 60 && changed < 3; seed++) {
        const rng = new Rng(seed + 100);
        const party = partyFor(power, rng, 1 + (seed % 4));
        // Hex, Zeal and stat-loss effects need a source, so both runs get one.
        // Masterwork needs a powerup that names someone in the party: one per race covers everyone.
        const fitting = power.id === 'masterwork' ? ['holdStandard', 'silvershot', 'gallowsworn', 'mossblood', 'aleHearty', 'seeingRed', 'glamour'] : [];
        const base = ['fervor', 'malediction', ...fitting].filter((id) => id !== power.id);
        const foes = side(rollGuardians(rng, 3), ['diggyHole']);
        const without = replay(input(seed, side(party, base), foes));
        const withIt = replay(input(seed, side(party, [...base, power.id]), foes));
        if (JSON.stringify(without.scenes) !== JSON.stringify(withIt.scenes)) changed++;
      }
      expect(changed).toBeGreaterThan(0);
    });
  });
}
