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

/** The signature color of each class, bright enough to light a portrait or edge a card. */
export const CREST: Record<string, string> = {
  soldier: '#c23a28', militia: '#c9a45a', knight: '#5b86c9', champion: '#d9a832', avenger: '#a3202a', beastmaster: '#b5835a', archer: '#7d9a3c', ranger: '#2f9aa0',
  necromancer: '#46ff95', priest: '#ffcf66', wizard: '#5c93ff', elementalist: '#ff7a22', druid: '#9be03c', shaman: '#36e6d2', recruit: '#8d8468', skeleton: '#5fae86', elemental: '#ff7a22', wolf: '#7f8a94', bear: '#8a7a4a',
};

/** Small pictures of everyone, taken from the models by `scripts/stills.ts`. */
export const stillOf = (who: string) => `${import.meta.env.BASE_URL}stills/${who.replace('/', '-')}.webp`;

/** The company on the title screen: one of each people, no class twice. */
export const COMPANY = [
  { who: 'human/knight', x: 0.3, z: 0.9, yaw: 0.12 }, { who: 'troll/avenger', x: -1.4, z: -0.9, yaw: 0.35 }, { who: 'orc/champion', x: 1.35, z: -0.7, yaw: -0.25 },
  { who: 'goblin/necromancer', x: -0.7, z: 1.5, yaw: 0.3 }, { who: 'elf/wizard', x: -2.45, z: 0.3, yaw: 0.5 }, { who: 'dwarf/ranger', x: 1.8, z: 1.35, yaw: -0.3 }, { who: 'fae/druid', x: 2.95, z: 0.3, yaw: -0.5 },
];
