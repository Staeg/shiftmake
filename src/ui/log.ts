import type { BattleEvent, BattleReplay } from '../engine/battle.ts';

export interface LogLine {
  scene: number;
  beat: number;
  /** Fighter ids in the text are written as {id}. */
  text: string;
  tone: 'attack' | 'hurt' | 'good' | 'death' | 'note';
  /** Effects are indented under the attack that caused them. */
  nested: boolean;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const from = (via: string) => (via === 'attack' ? '' : ` (${via})`);

function describe(e: BattleEvent): Omit<LogLine, 'scene' | 'beat' | 'nested'> | null {
  switch (e.k) {
    case 'time':
    case 'turn': return null;
    case 'attack': return { tone: 'attack', text: `{${e.u}} attacks {${e.t}} for ${e.dmg}${e.via ? from(e.via) : ''}` };
    case 'dodge': return { tone: 'note', text: `The attack on {${e.u}} misses${from(e.via)}` };
    case 'hurt': return { tone: 'hurt', text: `{${e.u}} loses ${e.amt} health${from(e.via)}` };
    case 'heal': return { tone: 'good', text: `{${e.u}} restores ${e.amt} health${from(e.via)}` };
    case 'stat': return { tone: e.amt > 0 ? 'good' : 'hurt', text: `{${e.u}} ${signed(e.amt)} ${e.stat}${from(e.via)}` };
    case 'stack': return { tone: e.stack === 'zeal' ? 'good' : 'hurt', text: `{${e.u}} gains ${e.amt} ${e.stack === 'zeal' ? 'Zeal' : 'Hex'}${from(e.via)}` };
    case 'summon': return { tone: 'good', text: `{${e.u}} joins the battle${from(e.via)}` };
    case 'death': return { tone: 'death', text: e.by === null ? `{${e.u}} dies` : `{${e.by}} kills {${e.u}}` };
    case 'survive': return { tone: 'good', text: `{${e.u}} survives a deadly blow${from(e.via)}` };
    case 'note': return { tone: 'note', text: `{${e.u}} ${e.text}${from(e.via)}` };
  }
}

export function buildLog(replay: BattleReplay): LogLine[] {
  return replay.scenes.flatMap((scene, index) => {
    const attacks = scene.events.some((e) => e.k === 'attack');
    return scene.events.flatMap((e) => {
      const line = describe(e);
      return line ? [{ ...line, scene: index, beat: scene.beat, nested: attacks && e.k !== 'attack' }] : [];
    });
  });
}
