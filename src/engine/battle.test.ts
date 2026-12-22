import { describe, expect, it } from 'vitest';
import { Battle, replay, simulate, type BattleInput, type SideInput } from './battle.ts';
import { MUTATOR_IDS, type ClassId, type RaceId, type UnitSpec } from './content.ts';
import { POWER_LIST } from './powers.ts';
import { rollGuardians } from './match.ts';
import { Rng } from './rng.ts';

const unit = (race: RaceId, cls: ClassId): UnitSpec => ({ race, cls });
const side = (units: UnitSpec[], powers: string[] = []): SideInput => ({ units, powers, boost: 0 });
const input = (seed: number, a: SideInput, b: SideInput, mutator: BattleInput['mutator'] = null): BattleInput => ({ seed, mutator, sides: [a, b] });

describe('battle', () => {
  it('is deterministic, and recording does not change the outcome', () => {
    for (let seed = 0; seed < 40; seed++) {
      const rng = new Rng(seed);
      const powers = rng.shuffle(POWER_LIST).slice(0, 12).map((p) => p.id);
      const setup = input(seed, side(rollGuardians(rng, 4), powers), side(rollGuardians(rng, 4), powers.slice(6)), MUTATOR_IDS[seed % 6]);
      const a = replay(setup);
      expect(replay(setup)).toEqual(a);
      expect(simulate(setup)).toEqual({ winner: a.winner, beats: a.beats, survivors: a.survivors, healthLeft: a.healthLeft });
    }
  });

  it('always reaches a clean end, whatever powerups are combined', () => {
    for (let seed = 0; seed < 400; seed++) {
      const rng = new Rng(seed * 7 + 1);
      const powers = () => rng.shuffle(POWER_LIST).slice(0, rng.int(40)).map((p) => p.id);
      const battle = new Battle(input(seed, side(rollGuardians(rng, 1 + rng.int(4)), powers()), side(rollGuardians(rng, 1 + rng.int(4)), powers()), MUTATOR_IDS[seed % 6]), false);
      battle.run();
      expect(battle.over).toBe(true);
      for (const f of battle.fighters) {
        expect(Number.isInteger(f.hp) && Number.isInteger(f.damage) && Number.isInteger(f.rate) && Number.isInteger(f.ready)).toBe(true);
        expect(f.hp).toBeLessThanOrEqual(f.maxHp);
        expect(f.alive).toBe(f.hp > 0);
      }
    }
  });

  it('targets enemies in proportion to their Size', () => {
    // Orcish Avenger (7) against Fae Archer (1).
    const battle = new Battle(input(3, side([unit('human', 'soldier')]), side([unit('orc', 'avenger'), unit('fae', 'archer')])), false);
    const [attacker, big, small] = battle.fighters;
    expect([big!.size, small!.size]).toEqual([7, 1]);
    let hitsOnBig = 0;
    for (let i = 0; i < 8000; i++) if (battle.pickTarget(attacker!) === big) hitsOnBig++;
    expect(hitsOnBig / 8000).toBeCloseTo(7 / 8, 1);
  });

  it('makes Knights absorb the next attack after taunting', () => {
    const battle = new Battle(input(1, side([unit('human', 'soldier')]), side([unit('dwarf', 'knight'), unit('troll', 'avenger')])), false);
    battle.fighters[1]!.taunt = true;
    expect(battle.pickTarget(battle.fighters[0]!)).toBe(battle.fighters[1]);
    expect(battle.fighters[1]!.taunt).toBe(false);
  });

  it('snapshots line up with scenes', () => {
    const r = replay(input(5, side([unit('elf', 'druid'), unit('fae', 'wizard')]), side([unit('orc', 'militia'), unit('troll', 'priest')])));
    expect(r.scenes.length).toBeGreaterThan(10);
    expect(r.final.length).toBe(r.fighters.length);
    for (const scene of r.scenes) expect(scene.events.length).toBeGreaterThan(0);
  });
});
