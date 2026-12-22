/**
 * Any battle, straight from the address, for looking at the art:
 * ?battle&a=human/knight,fae/druid&b=troll/avenger&mutator=quakes&pa=barrage&pb=...&seed=5
 */
import { useMemo } from 'preact/hooks';
import { simulate, type BattleInput } from '../engine/battle.ts';
import type { ClassId, MutatorId, RaceId, UnitSpec } from '../engine/content.ts';
import { newMatch, type BattleRecord } from '../engine/match.ts';
import { Battle } from './Battle.tsx';

export function Exhibition({ onExit }: { onExit: () => void }) {
  const [record, match] = useMemo(() => {
    const query = new URLSearchParams(location.search);
    const party = (key: string, other: string): UnitSpec[] => (query.get(key) ?? other).split(',').map((u) => {
      const [race, cls] = u.split('/');
      return { race: race as RaceId, cls: cls as ClassId };
    });
    const powers = (key: string) => (query.get(key) ?? '').split(',').filter(Boolean);
    const land = query.get('mutator') ?? 'decay';
    const input: BattleInput = {
      seed: Number(query.get('seed') ?? 5),
      mutator: land === 'none' ? null : (land as MutatorId),
      sides: [
        { units: party('a', 'human/knight,goblin/necromancer'), powers: powers('pa'), boost: 0 },
        { units: party('b', 'troll/avenger,fae/wizard'), powers: powers('pb'), boost: 0 },
      ],
    };
    const made: BattleRecord = { id: 'exhibition', cycle: 1, riftId: 'exhibition', tier: 1, input, result: simulate(input), players: [0, null], vp: 0 };
    return [made, newMatch('campaign', 1, ['You'])] as const;
  }, []);
  return <Battle record={record} match={match} me={0} onExit={onExit} />;
}
