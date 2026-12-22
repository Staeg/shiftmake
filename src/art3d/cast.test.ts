import { expect, test } from 'vitest';
import { replay, type BattleInput } from '../engine/battle.ts';
import type { UnitSpec } from '../engine/content.ts';
import { stageBattle } from '../art/stage.ts';
import { canSculpt, modelName } from './cast.ts';

const fight = (a: UnitSpec[], b: UnitSpec[]) => {
  const input: BattleInput = { seed: 5, mutator: 'decay', sides: [{ units: a, powers: [], boost: 0 }, { units: b, powers: [], boost: 0 }] };
  return replay(input);
};
const files = new Set(Object.keys(import.meta.glob('/public/models/*')));
const knight: UnitSpec = { race: 'human', cls: 'knight' };
const avenger: UnitSpec = { race: 'troll', cls: 'avenger' };
const necromancer: UnitSpec = { race: 'goblin', cls: 'necromancer' };

test('only battles whose whole cast is sculpted use the new art', () => {
  expect(canSculpt(fight([knight, necromancer], [avenger, necromancer]))).toBe(true);
  expect(canSculpt(fight([knight], [{ race: 'elf', cls: 'knight' }]))).toBe(false);
});

test('every sculpted fighter has its files, in both sizes', () => {
  for (const f of fight([knight, necromancer], [avenger, necromancer]).fighters) {
    for (const part of ['bin', 'color.webp', 'data.webp', 'lo.bin', 'lo.color.webp', 'lo.data.webp']) expect(files.has(`/public/models/${modelName(f)}.${part}`), `${modelName(f)}.${part}`).toBe(true);
  }
});

test('heavier blows change only how long scenes last', () => {
  const battle = fight([knight], [avenger]);
  const paper = stageBattle(battle);
  const heavy = stageBattle(battle, true);
  expect(heavy.total).toBeGreaterThan(paper.total);
  expect(heavy.spots).toEqual(paper.spots);
  expect(heavy.starts.length).toBe(battle.scenes.length);
});
