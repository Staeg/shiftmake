/**
 * Every powerup in the game, plus the built-in traits of races, classes and summons.
 *
 * Three kinds of powerup:
 *  - race:    improves every Unit of one race
 *  - class:   improves every Unit of one class
 *  - synergy: improves how Units work together, whoever they are
 *
 * `unit` hooks run once per matching Unit. `side` hooks run once for the team,
 * whether or not a matching Unit is in the battle.
 *
 * Zeal and Hex are stacks that do nothing alone. Powerups hand them out, and
 * powerups give them effects. All of a team's effects apply to every stack.
 */
import type { Battle, Fighter, SideHooks, UnitHooks } from './battle.ts';
import { CLASS_IDS, CLASSES, RACE_IDS, RACES, type ClassId, type RaceId, type Style, type SummonId } from './content.ts';

export type PowerId = string;
export type PowerKind = 'race' | 'class' | 'synergy';

export interface Power {
  id: PowerId;
  name: string;
  kind: PowerKind | 'trait';
  for?: RaceId | ClassId;
  text: string;
  unit?: UnitHooks;
  side?: SideHooks;
}

const isCls = (u: Fighter, cls: ClassId) => u.cls === cls || (cls === 'militia' && u.cls === 'recruit');
const others = (b: Battle, me: Fighter) => b.allies(me.side).filter((f) => f !== me);
const healthPct = (u: Fighter, pct: number) => Math.round((u.maxHp * pct) / 100);

/** Take the oldest corpse off the field. */
function useCorpse(b: Battle): Fighter | undefined {
  const corpse = b.corpses()[0];
  if (corpse) corpse.corpse = false;
  return corpse;
}

/** Every Skeleton a Necromancer raises goes through here. */
function raise(b: Battle, me: Fighter, via: string, usedCorpse: boolean): void {
  const skeleton = b.summon(me.side, 'skeleton', me, via);
  if (skeleton && b.owned[me.side].has('explosion') && me.cls === 'necromancer') b.readiness(skeleton, 100, 'Explosion Corpse');
  if (usedCorpse && b.owned[me.side].has('explosion') && me.cls === 'necromancer') {
    for (const foe of b.foes(me.side)) {
      b.gain(foe, 'armor', -1, 'Explosion Corpse');
      b.gain(foe, 'damage', -1, 'Explosion Corpse');
    }
  }
}

function blast(b: Battle, me: Fighter, via = 'Blast', mayEcho = true): void {
  const own = b.owned[me.side];
  const elementals = own.has('stormRods') ? b.allies(me.side).filter((f) => f.cls === 'elemental').length : 0;
  const strike = (label: string) => {
    for (const foe of b.foes(me.side)) {
      const base = 7 + elementals * 2;
      const bonus = own.has('vulnerability') ? Math.round((base * 50 * foe.hex) / 100) : 0;
      b.hurt(foe, base + bonus, label, me);
      if (own.has('vulnerability') && foe.alive && b.rng.chance(25)) b.stack(foe, 'hex', 1, 'Vulnerability Hex');
    }
  };
  const echo = mayEcho && own.has('spellEcho') && b.foes(me.side).length >= 2;
  strike(via);
  if (echo) strike('Spell Echo');
}

function shapeshift(b: Battle, me: Fighter): void {
  const own = b.owned[me.side];
  me.bear = true;
  me.style = 'melee';
  b.note(me, 'Bear Form', 'becomes a Bear');
  b.gain(me, 'health', 90, 'Bear Form');
  b.gain(me, 'damage', 12, 'Bear Form');
  b.gain(me, 'rate', 3, 'Bear Form');
  b.gain(me, 'size', 2, 'Bear Form');
  if (own.has('forestFriends')) {
    b.summon(me.side, 'wolf', me, 'Forest Friends');
    b.summon(me.side, 'wolf', me, 'Forest Friends');
  }
}

function enhance(b: Battle, me: Fighter): void {
  const own = b.owned[me.side];
  const eligible = others(b, me).filter((f) => !(own.has('graveVigor') && f.mem.vigor));
  const fighters = eligible.filter((f) => f.style !== 'caster');
  const pool = fighters.length ? fighters : eligible;
  const chosen = own.has('warDrums') ? eligible : [b.rng.pick(pool)].filter((f): f is Fighter => !!f);
  for (const ally of chosen) {
    b.gain(ally, 'damage', 3, 'Enhance');
    b.gain(ally, 'rate', 2, 'Enhance');
    if (own.has('graveVigor')) {
      ally.mem.vigor = me.id + 1;
      ally.fading = true;
      ally.strikes++;
      b.note(ally, 'Grave Vigor', 'gains an extra strike and will rise as a Skeleton');
    }
  }
}

/** Mercy Before Dawn makes Priest healing stronger on the badly hurt. */
function mend(b: Battle, me: Fighter): void {
  const own = b.owned[me.side];
  for (const ally of b.allies(me.side)) {
    const weak = own.has('mercy') && ally.hp * 4 < ally.maxHp;
    const restored = b.heal(ally, weak ? 18 : 9, 'Mend');
    if (restored && own.has('bolstering')) {
      if (ally.hp === ally.maxHp) {
        b.gain(ally, 'damage', 1, 'Bolstering Light');
        b.gain(ally, 'rate', 1, 'Bolstering Light');
      } else {
        b.readiness(ally, 8, 'Bolstering Light');
      }
    }
  }
}

const trait = (id: string, name: string, text: string, unit: UnitHooks): Power => ({ id, name, kind: 'trait', text, unit });

export const RACE_TRAITS: Partial<Record<RaceId, Power>> = {
  troll: trait('t-regen', 'Regeneration', RACES.troll.trait!.text, {
    on: { turnEnd: (b, me, { u }) => { if (u === me && !me.mem.noRegen) b.heal(me, 6, 'Regeneration'); } },
  }),
  orc: trait('t-frenzy', 'Frenzy', RACES.orc.trait!.text, {
    on: { hurt: (b, me, { u }) => { if (u === me) b.gain(me, 'damage', 1, 'Frenzy'); } },
  }),
  fae: trait('t-companion', 'Wild Companion', RACES.fae.trait!.text, {
    on: { start: (b, me) => { b.summon(me.side, 'wolf', me, 'Wild Companion'); } },
  }),
};

const classTrait = (cls: ClassId, unit: UnitHooks): Power => trait(`t-${cls}`, CLASSES[cls].trait.name, CLASSES[cls].trait.text, unit);

export const CLASS_TRAITS: Record<ClassId, Power> = {
  soldier: classTrait('soldier', { on: { start: (b, me) => b.readiness(me, 40, 'Drilled') } }),
  archer: classTrait('archer', {
    on: {
      hit: (b, me, { a, t, kind }) => {
        if (a !== me || kind !== 'normal' || b.owned[me.side].has('barrage')) return;
        me.mem.volley = (me.mem.volley ?? 0) + 1;
        if (me.mem.volley % 3) return;
        const second = b.rng.pick(b.targetsFor(me).filter((f) => f !== t));
        if (second) b.attack(me, { target: second, via: 'Volley' });
      },
    },
  }),
  avenger: classTrait('avenger', {
    on: {
      death: (b, me, { u }) => {
        if (u === me || u.side !== me.side) return;
        b.gain(me, 'damage', 5, 'Vengeance');
        b.gain(me, 'rate', 3, 'Vengeance');
      },
    },
  }),
  beastmaster: classTrait('beastmaster', {
    on: { start: (b, me) => { for (let i = 0; i < 2; i++) b.summon(me.side, 'wolf', me, 'Wolfpack'); } },
  }),
  champion: classTrait('champion', {
    on: { death: (b, me, { u, by }) => { if (by === me && u !== me) for (const ally of b.allies(me.side)) b.heal(ally, 20, 'Valor'); } },
  }),
  druid: classTrait('druid', {
    on: {
      turnEnd: (b, me, { u }) => {
        if (u !== me) return;
        const second = b.owned[me.side].has('trueForm') && me.turns === 6;
        if (me.turns === 3 || second) shapeshift(b, me);
      },
    },
  }),
  elementalist: classTrait('elementalist', {
    on: { turnEnd: (b, me, { u }) => { if (u === me && me.turns % 2 === 0) b.summon(me.side, 'elemental', me, 'Conjure'); } },
  }),
  knight: classTrait('knight', {
    on: {
      turnEnd: (b, me, { u }) => {
        if (u !== me) return;
        me.taunt = true;
        b.note(me, 'Taunt', 'dares the enemy to attack');
      },
    },
  }),
  militia: classTrait('militia', { on: { start: (b, me) => { b.summon(me.side, 'recruit', me, 'Bring a Friend'); } } }),
  necromancer: classTrait('necromancer', {
    on: {
      turnStart: (_b, me, { u }) => {
        if (u !== me) return;
        me.mem.fed = me.mem.raised ?? 0;
        me.mem.raised = 0;
      },
      death: (b, me, { u }) => {
        if (u === me || !me.alive || me.mem.raised || !u.corpse) return;
        u.corpse = false;
        me.mem.raised = 1;
        raise(b, me, 'Raise Dead', true);
      },
    },
  }),
  priest: classTrait('priest', { on: { turnEnd: (b, me, { u }) => { if (u === me) mend(b, me); } } }),
  ranger: classTrait('ranger', { on: { turnEnd: (b, me, { u }) => { if (u === me) b.gain(me, 'rate', 1, 'Quicken'); } } }),
  shaman: classTrait('shaman', { on: { start: (b, me) => enhance(b, me), turnEnd: (b, me, { u }) => { if (u === me) enhance(b, me); } } }),
  wizard: classTrait('wizard', { on: { hit: (b, me, { a, kind }) => { if (a === me && kind === 'normal') blast(b, me); } } }),
};

export const SUMMON_TRAITS: Partial<Record<SummonId, Power>> = {
  wolf: trait('t-pack', 'Pack', 'Attacks deal 1 extra damage per other ally.', { dealt: (b, me) => others(b, me).length }),
};

// ---- Powerups --------------------------------------------------------------

type Draft = Omit<Power, 'id' | 'kind' | 'for'>;
const race = (id: PowerId, raceId: RaceId, draft: Draft): Power => ({ id, kind: 'race', for: raceId, ...draft });
const klass = (id: PowerId, cls: ClassId, draft: Draft): Power => ({ id, kind: 'class', for: cls, ...draft });
const synergy = (id: PowerId, draft: Draft): Power => ({ id, kind: 'synergy', ...draft });

/** Extra health, damage and rate at the start of battle. */
function bolsterAll(b: Battle, u: Fighter, pct: number, via: string): void {
  if (pct <= 0) return;
  b.gain(u, 'health', healthPct(u, pct), via);
  b.gain(u, 'damage', Math.max(1, Math.round((u.damage * pct) / 100)), via);
  b.gain(u, 'rate', Math.max(1, Math.round((u.rate * pct) / 100)), via);
}

const RACE_POWERS: Power[] = [
  race('tubthumping', 'human', {
    name: 'Tubthumping',
    text: 'Whenever a Human would lose damage or rate, it gains 1 instead.',
    unit: {},
  }),
  race('combinedArms', 'human', {
    name: 'Combined Arms',
    text: 'Humans start battle with +12% health, damage and rate for each other allied Unit.',
    unit: { on: { start: (b, me) => bolsterAll(b, me, 12 * (b.units(me.side).length - 1), 'Combined Arms') } },
  }),
  race('holdStandard', 'human', {
    name: 'Hold the Standard',
    text: 'Whenever an ally that leaves a corpse dies, each Human restores 30 health.',
    unit: { on: { death: (b, me, { u }) => { if (u !== me && u.side === me.side && !u.fading) b.heal(me, 30, 'Hold the Standard'); } } },
  }),

  race('felineGrace', 'elf', {
    name: 'Feline Grace',
    text: 'The first attack against each Elf in a battle misses.',
    unit: {
      taken: (_b, me, _a, damage) => {
        if (me.mem.graced) return damage;
        me.mem.graced = 1;
        me.mem.dodging = 1;
        return 0;
      },
    },
  }),
  race('silvershot', 'elf', {
    name: 'Silvershot Doctrine',
    text: 'Ranged and caster attacks by Elves deal 3 extra damage and drain 12 readiness.',
    unit: {
      dealt: (_b, me) => (me.style === 'melee' ? 0 : 3),
      on: { hit: (b, me, { a, t }) => { if (a === me && me.style !== 'melee') b.readiness(t, -12, 'Silvershot Doctrine'); } },
    },
  }),
  race('unerring', 'elf', {
    name: 'Unerring',
    text: 'Each time an Elf attacks an enemy it has hit before, it deals 3 more damage than the last time.',
    unit: {
      dealt: (_b, me, t) => 3 * (me.mem[`aim${t.id}`] ?? 0),
      on: { hit: (_b, me, { a, t }) => { if (a === me) me.mem[`aim${t.id}`] = (me.mem[`aim${t.id}`] ?? 0) + 1; } },
    },
  }),

  race('gallowsworn', 'goblin', {
    name: 'Gallowsworn',
    text: 'When a Goblin dies, it makes a final attack for double damage. When a Goblin kills, all enemies lose 10 readiness.',
    unit: {
      on: {
        death: (b, me, { u, by }) => {
          if (u === me) {
            // The dying Goblin gets one last swing.
            const target = b.pickTarget(me);
            if (target) b.hurt(target, Math.max(1, b.stat(me, 'damage') * 2 - b.stat(target, 'armor')), 'Gallowsworn', me);
          } else if (by === me) {
            for (const foe of b.foes(me.side)) b.readiness(foe, -10, 'Gallowsworn');
          }
        },
      },
    },
  }),
  race('horde', 'goblin', {
    name: 'Horde',
    text: 'Goblin attacks deal 3 extra damage per other ally, summons included.',
    unit: { dealt: (b, me) => 3 * others(b, me).length },
  }),
  race('overwhelmHex', 'goblin', {
    name: 'Overwhelm Hex',
    text: 'If a Goblin is present, a random enemy starts with 2 Hex. Enemies lose 3 health per Hex at the end of their turn.',
    side: {
      on: {
        start: (b, side) => {
          const foe = b.rng.pick(b.foes(side));
          if (foe && b.units(side).some((u) => u.race === 'goblin')) b.stack(foe, 'hex', 2, 'Overwhelm Hex');
        },
        turnEnd: (b, side, { u }) => { if (u.side !== side && u.hex) b.hurt(u, 3 * u.hex, 'Overwhelm Hex', null); },
      },
    },
  }),

  race('gargantuanZeal', 'troll', {
    name: 'Gargantuan Zeal',
    text: 'If a Troll is present, a random ally starts with 2 Zeal. With or without a Troll, allies deal extra damage equal to half their Size per Zeal.',
    side: {
      on: {
        start: (b, side) => {
          const ally = b.rng.pick(b.allies(side));
          if (ally && b.units(side).some((u) => u.race === 'troll')) b.stack(ally, 'zeal', 2, 'Gargantuan Zeal');
        },
      },
      dealt: (b, _side, a) => Math.round((b.stat(a, 'size') * a.zeal) / 2),
    },
  }),
  race('mossblood', 'troll', {
    name: 'Mossblood',
    text: 'Trolls gain 1 damage whenever they lose health. The first deadly hit leaves a Troll at 25 health and ends its Regeneration.',
    unit: {
      on: { hurt: (b, me, { u }) => { if (u === me) b.gain(me, 'damage', 1, 'Mossblood'); } },
      lethal: (b, me) => {
        if (me.mem.noRegen) return false;
        me.mem.noRegen = 1;
        b.survive(me, 25, 'Mossblood');
        return true;
      },
    },
  }),
  race('rowdyRegrowth', 'troll', {
    name: 'Rowdy Regrowth',
    text: 'Whenever a Troll regains health, it gains 12 readiness and 1 damage.',
    unit: {
      on: {
        healed: (b, me, { u }) => {
          if (u !== me) return;
          b.readiness(me, 12, 'Rowdy Regrowth');
          b.gain(me, 'damage', 1, 'Rowdy Regrowth');
        },
      },
    },
  }),

  race('diggyHole', 'dwarf', {
    name: 'Diggy Hole',
    text: 'Dwarves start underground, out of reach. After 10 beats they burst out ready to act, and all enemies lose 1 rate.',
    unit: { on: { start: (_b, me) => { me.hidden = true; } } },
    side: {
      on: {
        beat: (b, side) => {
          if (b.beat !== 10) return;
          for (const me of b.fighters.filter((f) => f.side === side && f.hidden && f.alive)) {
            me.hidden = false;
            b.note(me, 'Diggy Hole', 'bursts out of the ground');
            b.readiness(me, 100, 'Diggy Hole');
            for (const foe of b.foes(side)) b.gain(foe, 'rate', -1, 'Diggy Hole');
          }
        },
      },
    },
  }),
  race('aleHearty', 'dwarf', {
    name: 'Ale and Hearty',
    text: 'Dwarves have +50% rate, but have a 1 in 4 chance to stumble and lose each turn.',
    unit: {
      on: {
        start: (b, me) => b.gain(me, 'rate', Math.round(me.rate / 2), 'Ale and Hearty'),
        turnStart: (b, me, { u }) => { if (u === me && b.rng.chance(25)) me.mem.stumble = 1; },
      },
    },
  }),
  race('stallWarts', 'dwarf', {
    name: 'Stall Warts',
    text: 'The first 5 times a Dwarf is hit by a normal attack, it gains 2 armor and loses 1 rate.',
    unit: {
      on: {
        hit: (b, me, { t, kind }) => {
          if (t !== me || kind !== 'normal' || (me.mem.warts ?? 0) >= 5) return;
          me.mem.warts = (me.mem.warts ?? 0) + 1;
          b.gain(me, 'armor', 2, 'Stall Warts');
          if (me.rate > 3) b.gain(me, 'rate', -1, 'Stall Warts');
        },
      },
    },
  }),

  race('seeingRed', 'orc', {
    name: 'Seeing Red',
    text: 'Whenever an Orc kills an enemy, it loses 1 armor and gains 75 readiness.',
    unit: {
      on: {
        death: (b, me, { u, by }) => {
          if (by !== me || u === me) return;
          b.gain(me, 'armor', -1, 'Seeing Red');
          b.readiness(me, 75, 'Seeing Red');
        },
      },
    },
  }),
  race('firstBlood', 'orc', {
    name: 'First Blood',
    text: 'Orcs make a free attack at the start of battle.',
    unit: { on: { start: (b, me) => { b.attack(me, { via: 'First Blood' }); } } },
  }),
  race('berserk', 'orc', {
    name: 'Berserk',
    text: 'When an Orc would die, it instead loses all readiness, cannot be hurt, and dies at the end of its next turn.',
    unit: {
      lethal: (b, me) => {
        if (me.mem.berserkUsed) return false;
        me.mem.berserkUsed = 1;
        b.survive(me, 1, 'Berserk');
        me.mem.berserk = b.acting === me ? 2 : 1;
        b.readiness(me, -me.ready, 'Berserk');
        return true;
      },
    },
  }),

  race('glamour', 'fae', {
    name: 'Glamour',
    text: 'Once per battle, each Fae turns an attack aimed at it onto a random enemy, the attacker included.',
    unit: {
      redirect: (b, me) => {
        if (me.mem.glamoured) return null;
        const foe = b.rng.pick(b.foes(me.side));
        if (foe) me.mem.glamoured = 1;
        return foe;
      },
    },
  }),
  race('changeling', 'fae', {
    name: 'Changeling',
    text: 'If you brought a Fae, after 20 beats a random enemy spends its next 2 turns fighting for you.',
    side: {
      on: {
        beat: (b, side) => {
          if (b.beat !== 20 || !b.units(side).some((u) => u.race === 'fae')) return;
          const foe = b.rng.pick(b.foes(side));
          if (!foe) return;
          foe.charmed = 2;
          b.note(foe, 'Changeling', 'switches sides');
        },
      },
    },
  }),
  race('whimsy', 'fae', {
    name: 'Whimsy',
    text: 'After losing health, a Fae cannot be targeted until its next turn while an ally still stands.',
    unit: { on: { hurt: (_b, me, { u }) => { if (u === me) me.veiled = true; } } },
  }),
];

const CLASS_POWERS: Power[] = [
  klass('shieldDrill', 'soldier', {
    name: 'Shield Drill',
    text: 'Soldiers have 2 less armor, but ranged and caster attacks deal at most 3 damage to them.',
    unit: {
      on: { start: (b, me) => b.gain(me, 'armor', -2, 'Shield Drill') },
      taken: (_b, _me, a, damage) => (a.style === 'melee' ? damage : Math.min(3, damage)),
    },
  }),
  klass('dreamwork', 'soldier', {
    name: 'Dreamwork',
    text: 'Once between their turns, when another ally hits an enemy, a Soldier attacks that enemy too.',
    unit: {
      on: {
        turnStart: (_b, me, { u }) => { if (u === me) me.mem.dream = 0; },
        hit: (b, me, { a, t, kind }) => {
          if (a === me || a.side !== me.side || t.side === me.side || kind !== 'normal' || me.mem.dream || !t.alive) return;
          me.mem.dream = 1;
          b.attack(me, { target: t, via: 'Dreamwork' });
        },
      },
    },
  }),
  klass('martyrsZeal', 'soldier', {
    name: "Martyr's Zeal",
    text: 'When a Soldier dies, all allies gain 2 Zeal. Allies restore 4 health per Zeal at the end of their turn.',
    side: {
      on: {
        death: (b, side, { u }) => { if (u.side === side && u.cls === 'soldier') for (const ally of b.allies(side)) b.stack(ally, 'zeal', 2, "Martyr's Zeal"); },
        turnEnd: (b, side, { u }) => { if (u.side === side && u.zeal) b.heal(u, 4 * u.zeal, "Martyr's Zeal"); },
      },
    },
  }),

  klass('cripplingShots', 'archer', {
    name: 'Crippling Shots',
    text: 'Archer attacks remove 1 armor and 1 rate.',
    unit: {
      on: {
        hit: (b, me, { a, t }) => {
          if (a !== me) return;
          b.gain(t, 'armor', -1, 'Crippling Shots');
          b.gain(t, 'rate', -1, 'Crippling Shots');
        },
      },
    },
  }),
  klass('barrage', 'archer', {
    name: 'Barrage',
    text: 'Archers attack every enemy at once, for 50% damage if there is more than one. Replaces Volley.',
    unit: {},
  }),
  klass('hexingShots', 'archer', {
    name: 'Hexing Shots',
    text: 'Archer attacks put 1 Hex on enemies that have none, and deal 4 extra damage per Hex on the target.',
    unit: {
      dealt: (_b, _me, t) => 4 * t.hex,
      on: { hit: (b, me, { a, t }) => { if (a === me && !t.hex) b.stack(t, 'hex', 1, 'Hexing Shots'); } },
    },
  }),

  klass('sevenfold', 'avenger', {
    name: 'Sevenfold',
    text: 'Up to 7 times per battle, at the end of its turn an Avenger consumes a corpse to summon a Skeleton.',
    unit: {
      on: {
        turnEnd: (b, me, { u }) => {
          if (u !== me || (me.mem.sevenfold ?? 0) >= 7 || !useCorpse(b)) return;
          me.mem.sevenfold = (me.mem.sevenfold ?? 0) + 1;
          raise(b, me, 'Sevenfold', true);
        },
      },
    },
  }),
  klass('witness', 'avenger', {
    name: 'Witness',
    text: 'When an ally is killed, Avengers attack the killer and gain 30 readiness.',
    unit: {
      on: {
        death: (b, me, { u, by }) => {
          if (u === me || u.side !== me.side) return;
          b.readiness(me, 30, 'Witness');
          if (by && by.side !== me.side) b.attack(me, { target: by, via: 'Witness' });
        },
      },
    },
  }),
  klass('wagesOfVirtue', 'avenger', {
    name: 'Wages of Virtue',
    text: 'Half of all normal attacks on an Avenger hit a random ally instead. When an ally regains health, the Avenger restores the same amount.',
    unit: {
      redirect: (b, me) => (b.rng.chance(50) ? b.rng.pick(others(b, me)) : null),
      on: {
        healed: (b, me, { u, amt }) => {
          if (u === me || u.side !== me.side || isCls(u, 'avenger')) return;
          b.heal(me, amt, 'Wages of Virtue');
        },
      },
    },
  }),

  klass('throwingAxes', 'beastmaster', {
    name: 'Throwing Axes',
    text: "Beastmasters attack from range, have 1 less Size, and deal extra damage equal to 10% of the target's current health.",
    unit: {
      on: {
        start: (b, me) => b.gain(me, 'size', -1, 'Throwing Axes'),
      },
      dealt: (_b, _me, t) => Math.round(t.hp / 10),
    },
  }),
  klass('opening', 'beastmaster', {
    name: 'Opening',
    text: 'When a Beastmaster hits an enemy, all allied summons attack that enemy too.',
    unit: {
      on: {
        hit: (b, me, { a, t, kind }) => {
          if (a !== me || kind !== 'normal') return;
          for (const pet of b.allies(me.side)) if (pet.summoned && t.alive) b.attack(pet, { target: t, via: 'Opening' });
        },
      },
    },
  }),
  klass('thrillHunt', 'beastmaster', {
    name: 'Thrill of the Hunt',
    text: 'When an allied Wolf kills, it calls another Wolf and all allies gain 2 damage.',
    side: {
      on: {
        death: (b, side, { u, by }) => {
          if (!by || by.cls !== 'wolf' || by.side !== side || u.side === side) return;
          b.summon(side, 'wolf', by, 'Thrill of the Hunt');
          for (const ally of b.allies(side)) b.gain(ally, 'damage', 2, 'Thrill of the Hunt');
        },
      },
    },
  }),

  klass('anointed', 'champion', {
    name: 'Anointed Executioner',
    text: 'Champions always target the enemy with the least health. Healing and stat gains on them are half again as big, rounded up.',
    unit: {},
  }),
  klass('duel', 'champion', {
    name: 'Honorable Duel',
    text: 'A Champion duels the last enemy it attacked. That enemy can only target the Champion, and nobody else can target the Champion while another ally stands.',
    unit: { on: { hit: (_b, me, { a, t }) => { if (a === me) me.mem.duel = t.id + 1; } } },
  }),
  klass('triumphantZeal', 'champion', {
    name: 'Triumphant Zeal',
    text: 'When a Champion kills, all allies gain 1 Zeal. Allies have +8% damage and rate per Zeal.',
    side: {
      on: { death: (b, side, { u, by }) => { if (by?.cls === 'champion' && by.side === side && u.side !== side) for (const ally of b.allies(side)) b.stack(ally, 'zeal', 1, 'Triumphant Zeal'); } },
      aura: (_b, side, u, key) => (u.side === side && u.zeal && (key === 'damage' || key === 'rate') ? { pct: 8 * u.zeal } : undefined),
    },
  }),

  klass('forestFriends', 'druid', {
    name: 'Forest Friends',
    text: 'Becoming a Bear calls 2 Wolves. At the end of its turn, a Druid restores 10 health to itself and its summons.',
    unit: {
      on: { turnEnd: (b, me, { u }) => { if (u === me) for (const ally of b.allies(me.side)) if (ally === me || ally.owner === me.id) b.heal(ally, 10, 'Forest Friends'); } },
    },
  }),
  klass('trueForm', 'druid', {
    name: 'True Form',
    text: 'Druids grow into an even greater Bear at the end of their sixth turn, gaining all Bear Form bonuses again.',
    unit: {},
  }),
  klass('entsVisage', 'druid', {
    name: "Ent's Visage",
    text: 'As a Bear, a Druid makes its attackers lose 6 health, and its attacks remove 2 rate.',
    unit: {
      on: {
        hit: (b, me, { a, t, kind }) => {
          if (!me.bear) return;
          if (t === me && kind === 'normal') b.hurt(a, 6, "Ent's Visage", me);
          if (a === me) b.gain(t, 'rate', -2, "Ent's Visage");
        },
      },
    },
  }),

  klass('mitosis', 'elementalist', {
    name: 'Crackling Mitosis',
    text: 'When an allied Elemental dies, all enemies lose 8 health. Each Elemental splits in two after its second turn.',
    side: {
      on: {
        death: (b, side, { u }) => { if (u.cls === 'elemental' && u.side === side) for (const foe of b.foes(side)) b.hurt(foe, 8, 'Crackling Mitosis', null); },
        turnEnd: (b, side, { u }) => { if (u.cls === 'elemental' && u.side === side && u.turns === 2) b.summon(side, 'elemental', u, 'Crackling Mitosis'); },
      },
    },
  }),
  klass('livingCircuit', 'elementalist', {
    name: 'Living Circuit',
    text: 'At the end of an Elementalist turn, all allied Elementals gain 20 readiness. If there are any, so does the Elementalist.',
    unit: {
      on: {
        turnEnd: (b, me, { u }) => {
          if (u !== me) return;
          const elementals = b.allies(me.side).filter((f) => f.cls === 'elemental');
          for (const target of elementals.length ? [...elementals, me] : []) b.readiness(target, 20, 'Living Circuit');
        },
      },
    },
  }),
  klass('crackExploits', 'elementalist', {
    name: 'Crack Exploits',
    text: 'Elementalists have 4 less damage, but attack any enemy that loses armor. Allied Elementals remove 1 armor on attack.',
    unit: {
      on: {
        start: (b, me) => b.gain(me, 'damage', -4, 'Crack Exploits'),
        armorLost: (b, me, { u }) => { if (u.side !== me.side) b.attack(me, { target: u, via: 'Crack Exploits' }); },
      },
    },
    side: { on: { hit: (b, side, { a, t }) => { if (a.cls === 'elemental' && a.side === side && t.side !== side) b.gain(t, 'armor', -1, 'Crack Exploits'); } } },
  }),

  klass('dineInHell', 'knight', {
    name: 'Dine in Hell',
    text: 'Knights strike back at anyone who hits them with a normal attack, for 40% damage.',
    unit: { on: { hit: (b, me, { a, t, kind }) => { if (t === me && kind === 'normal' && me.alive && a.alive) b.attack(me, { target: a, pct: 40, via: 'Dine in Hell' }); } } },
  }),
  klass('sentinelRunes', 'knight', {
    name: 'Sentinel Runes',
    text: "The first enemy to attack a Knight's ally instead of the Knight is ambushed by 2 Elementals. If unused, this triggers when the Knight dies.",
    unit: {
      on: {
        hit: (b, me, { a, t, kind }) => {
          if (me.mem.runes || kind !== 'normal' || t === me || t.side !== me.side || a.side === me.side) return;
          me.mem.runes = 1;
          ambush(b, me, a);
        },
        death: (b, me, { u, by }) => {
          if (u !== me || me.mem.runes) return;
          me.mem.runes = 1;
          ambush(b, me, by);
        },
      },
    },
  }),
  klass('sunder', 'knight', {
    name: 'Sunder',
    text: 'Knight attacks destroy all armor on the target.',
    unit: { on: { hit: (b, me, { a, t }) => { if (a === me) b.gain(t, 'armor', -Math.max(0, t.armor), 'Sunder'); } } },
  }),

  klass('rSelected', 'militia', {
    name: 'R-selected',
    text: 'Militia bring 2 more Recruits. Militia and Recruits gain 8 readiness per other Militia or Recruit at the start of their turn.',
    unit: {
      on: {
        start: (b, me) => { if (me.cls === 'militia') for (let i = 0; i < 2; i++) b.summon(me.side, 'recruit', me, 'R-selected'); },
        turnStart: (b, me, { u }) => { if (u === me) b.readiness(me, 8 * others(b, me).filter((f) => isCls(f, 'militia')).length, 'R-selected'); },
      },
    },
  }),
  klass('dogpile', 'militia', {
    name: 'Dogpile',
    text: 'Militia and Recruits strike twice against an enemy that has been hit by another ally since its last turn.',
    unit: {
      on: {
        turnStart: (_b, me, { u }) => { if (u.side !== me.side) delete me.mem[`pile${u.id}`]; },
        hit: (b, me, { a, t, kind }) => {
          if (t.side === me.side) return;
          if (a !== me) {
            if (a.side === me.side) me.mem[`pile${t.id}`] = 1;
          } else if (kind === 'normal' && me.mem[`pile${t.id}`]) b.attack(me, { target: t, via: 'Dogpile' });
        },
      },
    },
  }),
  klass('cripplingHex', 'militia', {
    name: 'Crippling Hex',
    text: 'Enemies that kill Militia or Recruits gain 2 Hex. Enemies have 12% less rate per Hex.',
    side: {
      on: { death: (b, side, { u, by }) => { if (u.side === side && isCls(u, 'militia') && by && by.side !== side) b.stack(by, 'hex', 2, 'Crippling Hex'); } },
      aura: (_b, side, u, key) => (key === 'rate' && u.side !== side && u.hex ? { pct: -Math.min(70, 12 * u.hex) } : undefined),
    },
  }),

  klass('hemomancy', 'necromancer', {
    name: 'Hemomancy',
    text: 'If a Necromancer raised nothing since its last turn, it loses 10 health to summon a Skeleton. Skeletons restore 3 health to all allies at the end of their turn.',
    unit: {
      on: {
        turnEnd: (b, me, { u }) => {
          if (u !== me || me.mem.fed || me.hp <= 10 || b.allies(me.side).length >= 8) return;
          b.hurt(me, 10, 'Hemomancy', null);
          if (me.alive) raise(b, me, 'Hemomancy', false);
        },
      },
    },
    side: { on: { turnEnd: (b, side, { u }) => { if (u.side === side && u.cls === 'skeleton') for (const ally of b.allies(side)) b.heal(ally, 3, 'Hemomancy'); } } },
  }),
  klass('explosion', 'necromancer', {
    name: 'Explosion Corpse',
    text: "A Necromancer's Skeletons arrive ready to act. When it consumes a corpse, all enemies lose 1 armor and 1 damage.",
    unit: {},
  }),
  klass('saintbane', 'necromancer', {
    name: 'Saintbane',
    text: 'Up to 5 times per battle, when an enemy regains health or gains stats, a Necromancer raises a corpse as a Skeleton.',
    unit: {
      on: {
        healed: (b, me, { u }) => saintbane(b, me, u),
        gained: (b, me, { u }) => saintbane(b, me, u),
      },
    },
  }),

  klass('bolstering', 'priest', {
    name: 'Bolstering Light',
    text: 'Allies mended to full health gain 1 damage and 1 rate. Allies mended but still hurt gain 8 readiness.',
    unit: {},
  }),
  klass('mercy', 'priest', {
    name: 'Mercy Before Dawn',
    text: 'While a Priest stands, the first time each allied Unit would die, it survives at 1 health. Mend is doubled on allies below a quarter health.',
    side: {
      lethal: (b, side, u) => {
        if (u.summoned || u.mem.mercy || !b.allies(side).some((f) => f.cls === 'priest' && f !== u)) return false;
        u.mem.mercy = 1;
        b.survive(u, 1, 'Mercy Before Dawn');
        return true;
      },
    },
  }),
  klass('holyConstructs', 'priest', {
    name: 'Holy Constructs',
    text: 'While a Priest stands, the first time each allied Unit regains health, an Elemental appears. Allied Elementals restore 15 health to all allies when they die.',
    side: {
      on: {
        healed: (b, side, { u }) => {
          if (u.side !== side || u.summoned || u.mem.construct || !b.allies(side).some((f) => f.cls === 'priest')) return;
          u.mem.construct = 1;
          b.summon(side, 'elemental', u, 'Holy Constructs');
        },
        death: (b, side, { u }) => { if (u.side === side && u.cls === 'elemental') for (const ally of b.allies(side)) b.heal(ally, 15, 'Holy Constructs'); },
      },
    },
  }),

  klass('onTheHunt', 'ranger', {
    name: 'On the Hunt',
    text: 'Ranger attacks drain 30 readiness. The first 2 kills that leave a corpse each call a Wolf.',
    unit: {
      on: {
        hit: (b, me, { a, t }) => { if (a === me) b.readiness(t, -30, 'On the Hunt'); },
        death: (b, me, { u, by }) => {
          if (by !== me || !u.corpse || (me.mem.hunt ?? 0) >= 2) return;
          me.mem.hunt = (me.mem.hunt ?? 0) + 1;
          u.corpse = false;
          b.summon(me.side, 'wolf', me, 'On the Hunt');
        },
      },
    },
  }),
  klass('shadowsEmbrace', 'ranger', {
    name: "Shadow's Embrace",
    text: 'After attacking, a Ranger cannot be targeted until its next turn while an ally still stands. Its attacks deal double damage to enemies at full health.',
    unit: {
      dealt: (_b, _me, t, damage) => (t.hp >= t.maxHp ? damage : 0),
      on: { turnEnd: (_b, me, { u }) => { if (u === me) me.veiled = true; } },
    },
  }),
  klass('huntersZeal', 'ranger', {
    name: "Hunter's Zeal",
    text: 'When a Ranger kills, all allies gain 1 Zeal. Allies gain 6 readiness per Zeal at the end of their turn.',
    side: {
      on: {
        death: (b, side, { u, by }) => { if (by?.cls === 'ranger' && by.side === side && u.side !== side) for (const ally of b.allies(side)) b.stack(ally, 'zeal', 1, "Hunter's Zeal"); },
        turnEnd: (b, side, { u }) => { if (u.side === side && u.zeal) b.readiness(u, Math.min(60, 6 * u.zeal), "Hunter's Zeal"); },
      },
    },
  }),

  klass('warDrums', 'shaman', {
    name: 'War Drums',
    text: 'Enhance affects every other ally.',
    unit: {},
  }),
  klass('graveVigor', 'shaman', {
    name: 'Grave Vigor',
    text: 'Enhance also grants an extra strike, and makes the ally rise as a Skeleton when it dies. Each ally can be Enhanced only once.',
    side: {
      on: {
        death: (b, side, { u }) => {
          if (u.side === side && u.mem.vigor) b.summon(side, 'skeleton', null, 'Grave Vigor');
        },
      },
    },
  }),
  klass('finalHex', 'shaman', {
    name: 'Final Hex',
    text: 'Shaman attacks add 1 Hex. A Shaman attack on an enemy with 5 or more Hex kills it.',
    unit: {
      on: {
        hit: (b, me, { a, t }) => {
          if (a !== me || !t.alive) return;
          if (t.hex >= 5) {
            b.note(t, 'Final Hex', 'is claimed by the Hex');
            b.kill(t, me);
          } else b.stack(t, 'hex', 1, 'Final Hex');
        },
      },
    },
  }),

  klass('stormRods', 'wizard', {
    name: 'Storm Rods',
    text: 'Wizards start with 1 Elemental. Blast deals 2 extra damage per allied Elemental. Every third turn, Blast strikes 2 extra times.',
    unit: {
      on: {
        start: (b, me) => { b.summon(me.side, 'elemental', me, 'Storm Rods'); },
        turnEnd: (b, me, { u }) => {
          if (u !== me || me.turns % 3) return;
          for (let i = 0; i < 2; i++) blast(b, me, 'Storm Rods', false);
        },
      },
    },
  }),
  klass('spellEcho', 'wizard', {
    name: 'Spell Echo',
    text: 'Blast strikes a second time while at least 2 enemies stand. The extra strikes of Storm Rods do not echo.',
    unit: {},
  }),
  klass('vulnerability', 'wizard', {
    name: 'Vulnerability Hex',
    text: 'Blast has a 25% chance to add 1 Hex, and deals 50% more per Hex on the target.',
    unit: {},
  }),
];

function ambush(b: Battle, me: Fighter, target: Fighter | null): void {
  for (let i = 0; i < 2; i++) {
    const elemental = b.summon(me.side, 'elemental', me, 'Sentinel Runes');
    if (elemental && target?.alive) b.attack(elemental, { target, via: 'Sentinel Runes' });
  }
}

function saintbane(b: Battle, me: Fighter, u: Fighter): void {
  if (!me.alive || u.side === me.side || (me.mem.saintbane ?? 0) >= 5 || !useCorpse(b)) return;
  me.mem.saintbane = (me.mem.saintbane ?? 0) + 1;
  raise(b, me, 'Saintbane', true);
}

const BEATS: Record<Style, Style> = { melee: 'ranged', ranged: 'caster', caster: 'melee' };

const SYNERGY_POWERS: Power[] = [
  synergy('kindredBlades', {
    name: 'Kindred Blades',
    text: 'Whenever a Unit makes a normal attack, a random other ally gains 10 readiness.',
    side: { on: { hit: (b, side, { a, kind }) => {
      if (a.side !== side || a.summoned || kind !== 'normal') return;
      const ally = b.rng.pick(others(b, a));
      if (ally) b.readiness(ally, 10, 'Kindred Blades');
    } } },
  }),
  synergy('masterwork', {
    name: 'Masterwork',
    text: 'Your Units start with +8% health, damage and rate for each of your powerups that names their race or class.',
    side: { on: { start: (b, side) => {
      for (const u of b.units(side)) {
        const fitting = [...b.owned[side]].filter((id) => POWERS[id]?.for === u.race || POWERS[id]?.for === u.cls).length;
        bolsterAll(b, u, 8 * fitting, 'Masterwork');
      }
    } } },
  }),
  synergy('upperHand', {
    name: 'Upper Hand',
    text: 'Your Units deal 60% extra damage to the style they beat: melee beats ranged, ranged beats caster, caster beats melee.',
    side: { dealt: (_b, _side, a, t, damage) => (!a.summoned && BEATS[a.style] === t.style ? Math.round((damage * 60) / 100) : 0) },
  }),
  synergy('mixedCompany', {
    name: 'Mixed Company',
    text: 'If your party includes a melee, a ranged and a caster Unit, they start with +20% health, damage and rate.',
    side: { on: { start: (b, side) => {
      if (new Set(b.units(side).map((u) => u.style)).size === 3) for (const u of b.units(side)) bolsterAll(b, u, 20, 'Mixed Company');
    } } },
  }),
  synergy('arcaneChoir', {
    name: 'Arcane Choir',
    text: 'At the end of a caster turn, all other allied casters gain 12 readiness.',
    side: { on: { turnEnd: (b, side, { u }) => {
      if (u.side === side && u.style === 'caster') for (const ally of others(b, u)) if (ally.style === 'caster') b.readiness(ally, 12, 'Arcane Choir');
    } } },
  }),
  synergy('shieldAndSpear', {
    name: 'Shield and Spear',
    text: 'While a melee Unit stands, your ranged and caster Units take 30% less damage from attacks.',
    side: { taken: (b, side, t, _a, damage) => (t.style !== 'melee' && b.allies(side).some((f) => f.style === 'melee' && !f.summoned) ? Math.round(damage * 0.7) : damage) },
  }),
  synergy('giantSlayers', {
    name: 'Giant Slayers',
    text: "Allies deal 3 extra damage per point of Size the target has over them.",
    side: { dealt: (b, _side, a, t) => 3 * Math.max(0, b.stat(t, 'size') - b.stat(a, 'size')) },
  }),
  synergy('menagerie', {
    name: 'Menagerie',
    text: 'Your summons arrive with 50 readiness, +25% health and +25% damage.',
    side: { on: { summoned: (b, side, { u }) => {
      if (u.side !== side) return;
      b.gain(u, 'health', healthPct(u, 25), 'Menagerie');
      b.gain(u, 'damage', Math.round(u.damage / 4), 'Menagerie');
      b.readiness(u, 50, 'Menagerie');
    } } },
  }),
  synergy('noLossTooSmall', {
    name: 'No Loss Too Small',
    text: 'Whenever one of your summons dies, each of your Units gains 2 damage and restores 5 health.',
    side: { on: { death: (b, side, { u }) => {
      if (u.side !== side || !u.summoned) return;
      for (const unit of b.units(side)) {
        b.gain(unit, 'damage', 2, 'No Loss Too Small');
        b.heal(unit, 5, 'No Loss Too Small');
      }
    } } },
  }),
  synergy('fervor', {
    name: 'Fervor',
    text: 'Your Units start with 1 Zeal. Allies have +6% rate per Zeal.',
    side: {
      on: { start: (b, side) => { for (const u of b.units(side)) b.stack(u, 'zeal', 1, 'Fervor'); } },
      aura: (_b, side, u, key) => (key === 'rate' && u.side === side && u.zeal ? { pct: 6 * u.zeal } : undefined),
    },
  }),
  synergy('contagiousZeal', {
    name: 'Contagious Zeal',
    text: 'Whenever an ally kills, it gains 1 Zeal. Allies lose 6% less health to attacks per Zeal.',
    side: {
      on: { death: (b, side, { u, by }) => { if (by && by.side === side && u.side !== side) b.stack(by, 'zeal', 1, 'Contagious Zeal'); } },
      taken: (_b, _side, t, _a, damage) => Math.round((damage * (100 - Math.min(60, 6 * t.zeal))) / 100),
    },
  }),
  synergy('malediction', {
    name: 'Malediction',
    text: 'The healthiest enemy starts with 2 Hex. Enemies deal 7% less damage per Hex.',
    side: {
      on: { start: (b, side) => {
        const foes = b.foes(side);
        if (foes.length) b.stack(foes.reduce((top, f) => (f.hp > top.hp ? f : top)), 'hex', 2, 'Malediction');
      } },
      aura: (_b, side, u, key) => (key === 'damage' && u.side !== side && u.hex ? { pct: -Math.min(70, 7 * u.hex) } : undefined),
    },
  }),
  synergy('spreadingCurse', {
    name: 'Spreading Curse',
    text: 'Whenever an enemy dies, every other enemy gains 1 Hex, or 2 if the dead one had Hex.',
    side: { on: { death: (b, side, { u }) => { if (u.side !== side) for (const foe of b.foes(side)) b.stack(foe, 'hex', u.hex ? 2 : 1, 'Spreading Curse'); } } },
  }),
  synergy('chainReaction', {
    name: 'Chain Reaction',
    text: 'Whenever an ally kills, your slowest Unit gains 60 readiness.',
    side: { on: { death: (b, side, { u, by }) => {
      if (!by || by.side !== side || u.side === side) return;
      const units = b.units(side).filter((f) => f.alive && !f.hidden);
      if (units.length) b.readiness(units.reduce((low, f) => (b.stat(f, 'rate') < b.stat(low, 'rate') ? f : low)), 60, 'Chain Reaction');
    } } },
  }),
  synergy('lastStand', {
    name: 'Last Stand',
    text: 'The first time only one of your Units is left standing, it restores half its health and gains 40% damage and rate.',
    side: { on: { death: (b, side, { u }) => {
      if (u.side !== side || u.summoned || b.mem[side].lastStand) return;
      const left = b.units(side).filter((f) => f.alive);
      if (left.length !== 1) return;
      b.mem[side].lastStand = 1;
      const hero = left[0]!;
      b.heal(hero, healthPct(hero, 50), 'Last Stand');
      b.gain(hero, 'damage', Math.round(hero.damage * 0.4), 'Last Stand');
      b.gain(hero, 'rate', Math.round(hero.rate * 0.4), 'Last Stand');
    } } },
  }),
  synergy('overflow', {
    name: 'Overflowing Grace',
    text: 'Healing beyond full health permanently raises maximum health instead.',
    side: { on: {
      healed: (b, side, { u, over }) => { if (u.side === side && over > 0) b.gain(u, 'health', over, 'Overflowing Grace'); },
      overheal: (b, side, { u, over }) => { if (u.side === side) b.gain(u, 'health', over, 'Overflowing Grace'); },
    } },
  }),
  synergy('openWounds', {
    name: 'Open Wounds',
    text: 'Whenever an ally makes a normal attack, the target loses 1 armor, down to 0.',
    side: { on: { hit: (b, side, { a, t, kind }) => { if (a.side === side && t.side !== side && kind === 'normal' && t.armor > 0) b.gain(t, 'armor', -1, 'Open Wounds'); } } },
  }),
  synergy('passTheTorch', {
    name: 'Pass the Torch',
    text: 'When one of your Units dies, a random other Unit gains half its damage and a quarter of its maximum health.',
    side: { on: { death: (b, side, { u }) => {
      if (u.side !== side || u.summoned) return;
      const heir = b.rng.pick(b.units(side).filter((f) => f.alive));
      if (!heir) return;
      b.gain(heir, 'damage', Math.round(u.damage / 2), 'Pass the Torch');
      b.gain(heir, 'health', healthPct(u, 25), 'Pass the Torch');
    } } },
  }),
  synergy('focusFire', {
    name: 'Focus Fire',
    text: 'Attacks deal 5 extra damage to the enemy your team hit last.',
    side: {
      dealt: (b, side, _a, t) => (b.mem[side].focus === t.id + 1 ? 5 : 0),
      on: { hit: (b, side, { a, t }) => { if (a.side === side) b.mem[side].focus = t.id + 1; } },
    },
  }),
  synergy('inStep', {
    name: 'In Step',
    text: 'Your slower Units start battle with a rate halfway towards that of your fastest.',
    side: { on: { start: (b, side) => {
      const units = b.units(side);
      const top = Math.max(...units.map((u) => u.rate));
      for (const u of units) b.gain(u, 'rate', Math.ceil((top - u.rate) / 2), 'In Step');
    } } },
  }),
];

export const POWER_LIST: Power[] = [...RACE_POWERS, ...CLASS_POWERS, ...SYNERGY_POWERS];
export const POWERS: Record<PowerId, Power | undefined> = Object.fromEntries(POWER_LIST.map((p) => [p.id, p]));

/** "Elves", "Archers" or "Synergy". */
export function powerScope(power: Power): string {
  if (power.kind === 'race' && RACE_IDS.includes(power.for as RaceId)) return RACES[power.for as RaceId].name;
  if (power.kind === 'class' && CLASS_IDS.includes(power.for as ClassId)) return CLASSES[power.for as ClassId].name;
  return power.kind === 'synergy' ? 'Synergy' : 'Trait';
}

/** Does this powerup name this Unit's race or class? Synergies apply to everyone. */
export function appliesTo(power: Power, unit: { race: RaceId; cls: ClassId }): boolean {
  return power.for === unit.race || power.for === unit.cls;
}

