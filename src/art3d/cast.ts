/** Who is drawn with which models. Kept apart from the renderer, so asking costs no download. */
import type { FighterInfo } from '../engine/battle.ts';

/** "race/class" for people, or the name of a creature. */
export function modelName(f: FighterInfo, all: FighterInfo[] = []): string {
  if (f.race) return `${f.race}/${f.cls}`;
  // Recruits come from the same people as the Militia who brought them.
  if (f.cls === 'recruit') return `${all.find((x) => x.side === f.side && x.cls === 'militia')?.race ?? 'human'}/recruit`;
  return f.cls;
}

/** The files a model name needs. */
export function filesOf(name: string): string[] {
  const [race, cls] = name.split('/');
  return cls === undefined ? [name] : [`body_${race}`, `gear_${cls}`];
}

const asked = (word: string) => typeof location !== 'undefined' && new URLSearchParams(location.search).has(word);

/** ?3d opens a sample battle. Adding &paper shows the same one in the old art, to compare. */
export const PREVIEW = asked('3d');

/** The new art is opt-in until it is finished. */
export const SCULPTED = PREVIEW && !asked('paper');
