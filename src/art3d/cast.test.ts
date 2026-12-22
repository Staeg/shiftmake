import { expect, test } from 'vitest';
import { replay, type BattleInput } from '../engine/battle.ts';
import { CLASS_IDS, RACE_IDS, type UnitSpec } from '../engine/content.ts';
import { stageBattle } from '../art/stage.ts';
import { filesOf, modelName } from './cast.ts';

const fight = (a: UnitSpec[], b: UnitSpec[]) => {
  const input: BattleInput = { seed: 5, mutator: 'decay', sides: [{ units: a, powers: [], boost: 0 }, { units: b, powers: [], boost: 0 }] };
  return replay(input);
};
const files = new Set(Object.keys(import.meta.glob('/public/models/*')));
const knight: UnitSpec = { race: 'human', cls: 'knight' };
const avenger: UnitSpec = { race: 'troll', cls: 'avenger' };

test('every race, class and creature has its files, in both sizes', () => {
  const names = [...RACE_IDS.flatMap((r) => CLASS_IDS.map((c) => `${r}/${c}`)), 'human/recruit', 'wolf', 'skeleton', 'elemental', 'bear'];
  const missing = [...new Set(names.flatMap(filesOf))].flatMap((n) => ['bin', 'color.webp', 'data.webp', 'lo.bin', 'lo.color.webp', 'lo.data.webp'].map((part) => `/public/models/${n}.${part}`)).filter((f) => !files.has(f));
  expect(missing).toEqual([]);
});

test('recruits look like the militia who brought them', () => {
  const { fighters } = fight([{ race: 'orc', cls: 'militia' }], [knight, { race: 'fae', cls: 'militia' }]);
  const recruits = fighters.filter((f) => f.cls === 'recruit');
  expect(recruits.map((f) => [f.side, modelName(f, fighters)]).sort()).toEqual([[0, 'orc/recruit'], [1, 'fae/recruit']]);
});

test('heavier blows change only how long scenes last', () => {
  const battle = fight([knight], [avenger]);
  const paper = stageBattle(battle);
  const heavy = stageBattle(battle, true);
  expect(heavy.total).toBeGreaterThan(paper.total);
  expect(heavy.spots).toEqual(paper.spots);
  expect(heavy.starts.length).toBe(battle.scenes.length);
});
