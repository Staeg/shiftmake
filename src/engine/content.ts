/** Races, classes, summons and Rift mutators. Pure data. */

export const RACE_IDS = ['human', 'elf', 'goblin', 'troll', 'dwarf', 'orc', 'fae'] as const;
export const CLASS_IDS = [
  'soldier', 'archer', 'avenger', 'beastmaster', 'champion', 'druid', 'elementalist',
  'knight', 'militia', 'necromancer', 'priest', 'ranger', 'shaman', 'wizard',
] as const;
export const SUMMON_IDS = ['wolf', 'skeleton', 'elemental', 'recruit'] as const;
export const MUTATOR_IDS = ['momentum', 'haze', 'heavyAir', 'corrosion', 'quakes', 'decay'] as const;

export type RaceId = (typeof RACE_IDS)[number];
export type ClassId = (typeof CLASS_IDS)[number];
export type SummonId = (typeof SUMMON_IDS)[number];
export type MutatorId = (typeof MUTATOR_IDS)[number];
export type Style = 'melee' | 'ranged' | 'caster';
export type StatKey = 'health' | 'damage' | 'rate' | 'armor' | 'size';
export type Stats = Record<StatKey, number>;

/** A Unit is identified by its race and class; a roster never holds two of the same pair. */
export interface UnitSpec {
  race: RaceId;
  cls: ClassId;
}

export interface RaceDef {
  name: string;
  /** Used in "Elven Archer". */
  adjective: string;
  /** Multipliers in percent, applied to the class stats. */
  pct: Partial<Record<'health' | 'damage' | 'rate', number>>;
  flat: Partial<Record<'armor' | 'size', number>>;
  trait?: { name: string; text: string };
  native: ClassId[];
}

export const RACES: Record<RaceId, RaceDef> = {
  human: {
    name: 'Humans', adjective: 'Human',
    pct: { health: 10, damage: 10, rate: 10 }, flat: { armor: 1 },
    native: ['soldier', 'archer', 'knight', 'priest', 'wizard'],
  },
  elf: {
    name: 'Elves', adjective: 'Elven',
    pct: { health: -10, damage: 10, rate: 20 }, flat: {},
    native: ['archer', 'ranger', 'druid', 'beastmaster', 'champion'],
  },
  goblin: {
    name: 'Goblins', adjective: 'Goblin',
    pct: { health: -20, damage: -10, rate: 35 }, flat: { armor: -1, size: -1 },
    native: ['militia', 'soldier', 'shaman', 'necromancer', 'wizard'],
  },
  troll: {
    name: 'Trolls', adjective: 'Troll',
    pct: { health: 30, damage: 20, rate: -20 }, flat: { size: 1 },
    trait: { name: 'Regeneration', text: 'At the end of its turn, restores 6 health.' },
    native: ['champion', 'avenger', 'priest', 'shaman', 'elementalist'],
  },
  dwarf: {
    name: 'Dwarves', adjective: 'Dwarven',
    pct: { health: 20, rate: -10 }, flat: { armor: 3 },
    native: ['soldier', 'knight', 'avenger', 'necromancer', 'elementalist'],
  },
  orc: {
    name: 'Orcs', adjective: 'Orcish',
    pct: { health: 10, damage: 10, rate: 10 }, flat: { armor: -1, size: 1 },
    trait: { name: 'Frenzy', text: 'Whenever it loses health, gains 1 damage.' },
    native: ['militia', 'soldier', 'champion', 'avenger', 'beastmaster'],
  },
  fae: {
    name: 'Fae', adjective: 'Fae',
    pct: { health: -20, rate: 10 }, flat: { armor: -2, size: -1 },
    trait: { name: 'Wild Companion', text: 'Starts battle with 1 Wolf.' },
    native: ['ranger', 'druid', 'shaman', 'wizard', 'elementalist'],
  },
};

export interface ClassDef {
  name: string;
  style: Style;
  stats: Stats;
  trait: { name: string; text: string };
}

const s = (health: number, damage: number, rate: number, armor: number, size: number): Stats => ({ health, damage, rate, armor, size });

export const CLASSES: Record<ClassId, ClassDef> = {
  soldier: { name: 'Soldier', style: 'melee', stats: s(130, 16, 10, 4, 4), trait: { name: 'Drilled', text: 'Starts battle with 40 readiness.' } },
  archer: { name: 'Archer', style: 'ranged', stats: s(80, 18, 11, 0, 2), trait: { name: 'Volley', text: 'Every third attack also hits a second enemy.' } },
  avenger: { name: 'Avenger', style: 'melee', stats: s(190, 14, 10, 0, 6), trait: { name: 'Vengeance', text: 'Whenever an ally dies, gains 5 damage and 3 rate.' } },
  beastmaster: { name: 'Beastmaster', style: 'melee', stats: s(105, 13, 8, 0, 4), trait: { name: 'Wolfpack', text: 'Starts battle with 2 Wolves.' } },
  champion: { name: 'Champion', style: 'melee', stats: s(140, 21, 11, 1, 4), trait: { name: 'Valor', text: 'On kill, all allies restore 20 health.' } },
  druid: { name: 'Druid', style: 'caster', stats: s(80, 13, 9, 0, 2), trait: { name: 'Bear Form', text: 'At the end of its third turn, becomes a Bear: +90 health, +12 damage, +3 rate, +2 size, and attacks in melee.' } },
  elementalist: { name: 'Elementalist', style: 'caster', stats: s(80, 13, 9, 0, 2), trait: { name: 'Conjure', text: 'At the end of every second turn, summons an Elemental.' } },
  knight: { name: 'Knight', style: 'melee', stats: s(170, 16, 7, 8, 6), trait: { name: 'Taunt', text: 'At the end of its turn, forces the next enemy attack to target it.' } },
  militia: { name: 'Militia', style: 'melee', stats: s(95, 12, 12, 0, 3), trait: { name: 'Bring a Friend', text: 'Starts battle with 1 Recruit.' } },
  necromancer: { name: 'Necromancer', style: 'caster', stats: s(80, 15, 8, 0, 2), trait: { name: 'Raise Dead', text: 'Once between its turns, when a Unit falls, consumes the corpse to summon a Skeleton.' } },
  priest: { name: 'Priest', style: 'caster', stats: s(80, 8, 9, 0, 2), trait: { name: 'Mend', text: 'At the end of its turn, all allies restore 9 health.' } },
  ranger: { name: 'Ranger', style: 'ranged', stats: s(85, 19, 11, 0, 2), trait: { name: 'Quicken', text: 'At the end of its turn, gains 1 rate.' } },
  shaman: { name: 'Shaman', style: 'caster', stats: s(80, 10, 9, 0, 2), trait: { name: 'Enhance', text: 'At the start of battle and at the end of its turn, a random ally gains 3 damage and 2 rate. Prefers allies who are not casters.' } },
  wizard: { name: 'Wizard', style: 'caster', stats: s(75, 8, 8, 0, 2), trait: { name: 'Blast', text: 'On attack, all enemies lose 7 health.' } },
};

export interface SummonDef {
  name: string;
  style: Style;
  stats: Stats;
  text: string;
  /** Readiness on arrival. Creatures called mid-battle would otherwise often die before acting. */
  ready: number;
  /** Fading creatures leave no corpse. */
  fading: boolean;
}

export const SUMMONS: Record<SummonId, SummonDef> = {
  wolf: { name: 'Wolf', style: 'melee', stats: s(50, 8, 12, 0, 2), ready: 0, fading: false, text: 'Pack: attacks deal 1 extra damage per other ally.' },
  skeleton: { name: 'Skeleton', style: 'melee', stats: s(50, 11, 10, 0, 2), ready: 50, fading: true, text: 'Arrives with 50 readiness. Fading: leaves no corpse.' },
  elemental: { name: 'Elemental', style: 'melee', stats: s(55, 12, 9, 4, 3), ready: 50, fading: false, text: 'Armored. Arrives with 50 readiness.' },
  recruit: { name: 'Recruit', style: 'melee', stats: s(45, 8, 11, 0, 2), ready: 0, fading: false, text: 'An eager amateur. Counts as Militia.' },
};

export const MUTATORS: Record<MutatorId, { name: string; text: string }> = {
  momentum: { name: 'Momentum', text: 'Everyone gains 8 extra readiness each beat.' },
  haze: { name: 'Haze', text: 'Everyone has 4 less rate.' },
  heavyAir: { name: 'Heavy Air', text: 'Ranged attacks deal half damage.' },
  corrosion: { name: 'Corrosion', text: 'Nobody can have positive armor.' },
  quakes: { name: 'Quakes', text: 'Every 15 beats, readiness is shuffled between everyone on the field.' },
  decay: { name: 'Decay', text: 'Everyone loses 4 health at the end of their turn.' },
};

export function unitName(spec: UnitSpec): string {
  return `${RACES[spec.race].adjective} ${CLASSES[spec.cls].name}`;
}

export function specKey(spec: UnitSpec): string {
  return `${spec.race}/${spec.cls}`;
}

export function baseStats(spec: UnitSpec): Stats {
  const race = RACES[spec.race];
  const base = CLASSES[spec.cls].stats;
  const pct = (key: 'health' | 'damage' | 'rate') => Math.max(1, Math.round((base[key] * (100 + (race.pct[key] ?? 0))) / 100));
  return {
    health: pct('health'),
    damage: pct('damage'),
    rate: pct('rate'),
    armor: base.armor + (race.flat.armor ?? 0),
    size: Math.max(1, base.size + (race.flat.size ?? 0)),
  };
}
