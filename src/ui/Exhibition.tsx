/** One battle that shows the new art: open the game with ?3d. Goes away once the whole cast is sculpted. */
import { useMemo } from 'preact/hooks';
import { simulate, type BattleInput } from '../engine/battle.ts';
import type { UnitSpec } from '../engine/content.ts';
import { newMatch, type BattleRecord } from '../engine/match.ts';
import { Battle } from './Battle.tsx';

export function Exhibition({ onExit }: { onExit: () => void }) {
  const [record, match] = useMemo(() => {
    const query = new URLSearchParams(location.search);
    // ?3d&crowd fills the field, to test speed at the worst.
    const crowd: UnitSpec[] = query.has('crowd') ? [{ race: 'troll', cls: 'avenger' }, { race: 'human', cls: 'knight' }] : [];
    const input: BattleInput = {
      seed: Number(query.get('seed') ?? 5),
      mutator: 'decay',
      sides: [
        { units: [{ race: 'human', cls: 'knight' }, { race: 'goblin', cls: 'necromancer' }, ...crowd], powers: [], boost: 0 },
        { units: [{ race: 'troll', cls: 'avenger' }, { race: 'goblin', cls: 'necromancer' }, ...crowd], powers: [], boost: 0 },
      ],
    };
    const made: BattleRecord = { id: 'exhibition', cycle: 1, riftId: 'exhibition', tier: 1, input, result: simulate(input), players: [0, null], vp: 0 };
    return [made, newMatch('campaign', 1, ['You'])] as const;
  }, []);
  return <Battle record={record} match={match} me={0} onExit={onExit} />;
}
