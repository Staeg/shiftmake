import { expect, test } from 'vitest';
import { replay, type BattleInput } from '../engine/battle.ts';
import { CLASS_IDS, MUTATORS, RACE_IDS, type UnitSpec } from '../engine/content.ts';
import { POWERS } from '../engine/powers.ts';
import { filesOf, modelName } from './cast.ts';

const fight = (a: UnitSpec[], b: UnitSpec[]) => {
  const input: BattleInput = { seed: 5, mutator: 'decay', sides: [{ units: a, powers: [], boost: 0 }, { units: b, powers: [], boost: 0 }] };
  return replay(input);
};
const files = new Set(Object.keys(import.meta.glob('/public/models/*')));
const stills = new Set(Object.keys(import.meta.glob('/public/stills/*')));
const knight: UnitSpec = { race: 'human', cls: 'knight' };

test('every race, class and creature has its files, in both sizes', () => {
  const names = [...RACE_IDS.flatMap((r) => CLASS_IDS.map((c) => `${r}/${c}`)), 'human/recruit', 'wolf', 'skeleton', 'elemental', 'bear'];
  const missing = [...new Set(names.flatMap(filesOf))].flatMap((n) => ['bin', 'color.webp', 'data.webp', 'lo.bin', 'lo.color.webp', 'lo.data.webp'].map((part) => `/public/models/${n}.${part}`)).filter((f) => !files.has(f));
  const scenery = ['gate', ...['wilds', ...Object.keys(MUTATORS)].map((l) => `land_${l}`)].flatMap((n) => ['lo.bin', 'lo.color.webp', 'lo.data.webp'].map((part) => `/public/models/${n}.${part}`)).filter((f) => !files.has(f));
  expect([...missing, ...scenery]).toEqual([]);
});

test('recruits look like the militia who brought them', () => {
  const { fighters } = fight([{ race: 'orc', cls: 'militia' }], [knight, { race: 'fae', cls: 'militia' }]);
  const recruits = fighters.filter((f) => f.cls === 'recruit');
  expect(recruits.map((f) => [f.side, modelName(f, fighters)]).sort()).toEqual([[0, 'orc/recruit'], [1, 'fae/recruit']]);
});

test('everyone and every powerup has a still picture', () => {
  const names = [...RACE_IDS.flatMap((r) => [...CLASS_IDS, 'recruit'].map((c) => `${r}-${c}`)), 'wolf', 'skeleton', 'elemental', 'bear', 'title', 'title-tall', 'land-wilds', ...Object.keys(MUTATORS).map((m) => `land-${m}`), ...Object.keys(POWERS).map((p) => `power-${p}`)];
  expect(names.filter((n) => !stills.has(`/public/stills/${n}.webp`))).toEqual([]);
});
