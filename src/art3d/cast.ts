/** Who has been sculpted so far. Kept apart from the renderer, so asking costs no download. */
import type { BattleReplay, FighterInfo } from '../engine/battle.ts';

const MODELS = new Set(['human_knight', 'troll_avenger', 'goblin_necromancer', 'skeleton']);

export function modelName(f: FighterInfo): string {
  return f.race ? `${f.race}_${f.cls}` : f.cls;
}

const asked = (word: string) => typeof location !== 'undefined' && new URLSearchParams(location.search).has(word);

/** ?3d opens a sample battle. Adding &paper shows the same one in the old art, to compare. */
export const PREVIEW = asked('3d');

/** The new art is opt-in until every character has been sculpted. */
export const SCULPTED = PREVIEW && !asked('paper');

/** Only battles whose every fighter has been sculpted can be shown with the new art. */
export function canSculpt(replay: BattleReplay): boolean {
  return replay.fighters.every((f) => MODELS.has(modelName(f))) && !replay.scenes.some((s) => s.before.some((x) => x.bear));
}
