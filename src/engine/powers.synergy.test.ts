import { expect, test } from 'vitest';
import { POWER_LIST } from './powers.ts';
import { testPowers } from './powers.testkit.ts';

test('every powerup has its own id and name', () => {
  expect(new Set(POWER_LIST.map((p) => p.id)).size).toBe(POWER_LIST.length);
  expect(new Set(POWER_LIST.map((p) => p.name)).size).toBe(POWER_LIST.length);
});

testPowers('synergy');
