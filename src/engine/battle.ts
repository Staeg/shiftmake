/**
 * The combat simulation. Deterministic: the same BattleInput always gives the same battle.
 *
 * There is no map. Units build up readiness and act at 100. An attacker picks
 * its target at random, weighted by Size: a Size 6 Knight is three times as
 * likely to be hit as a Size 2 Archer.
 */
import {
  CLASSES, SUMMONS, baseStats, unitName,
  type ClassId, type MutatorId, type RaceId, type StatKey, type Style, type SummonId, type UnitSpec,
} from './content.ts';
import { POWERS, CLASS_TRAITS, RACE_TRAITS, SUMMON_TRAITS, type Power, type PowerId } from './powers.ts';
import { Rng } from './rng.ts';

export type SideIndex = 0 | 1;
export type AttackKind = 'normal' | 'extra';
export type HurtCause = 'attack' | 'effect';

export interface SideInput {
  units: UnitSpec[];
  powers: PowerId[];
  /** Percent bonus to health, damage and rate. Used by high-tier Rifts. */
  boost: number;
}

export interface BattleInput {
  seed: number;
  mutator: MutatorId | null;
  sides: [SideInput, SideInput];
}

export interface Fighter {
  id: number;
  side: SideIndex;
  race: RaceId | null;
  cls: ClassId | SummonId;
  name: string;
  style: Style;
  summoned: boolean;
  /** The Unit that summoned this creature. */
  owner: number | null;
  hp: number;
  maxHp: number;
  damage: number;
  rate: number;
  armor: number;
  size: number;
  ready: number;
  alive: boolean;
  /** Not on the field yet (Diggy Hole). */
  hidden: boolean;
  /** Leaves no corpse. */
  fading: boolean;
  corpse: boolean;
  bear: boolean;
  zeal: number;
  hex: number;
  turns: number;
  /** Turns left fighting for the other side. */
  charmed: number;
  /** Cannot be targeted while anyone else can. */
  veiled: boolean;
  taunt: boolean;
  /** Extra strikes on the next normal attack. */
  strikes: number;
  /** Free-form counters owned by individual powers. */
  mem: Record<string, number>;
  powers: Power[];
}

export type BattleEvent =
  | { k: 'time'; beats: number }
  | { k: 'turn'; u: number }
  | { k: 'attack'; u: number; t: number; dmg: number; extra: boolean; style: Style; via?: string }
  | { k: 'dodge'; u: number; via: string }
  | { k: 'hurt'; u: number; amt: number; via: string; src: number | null }
  | { k: 'heal'; u: number; amt: number; via: string }
  | { k: 'stat'; u: number; stat: StatKey | 'readiness'; amt: number; via: string }
  | { k: 'stack'; u: number; stack: 'zeal' | 'hex'; amt: number; via: string }
  | { k: 'summon'; u: number; via: string }
  | { k: 'death'; u: number; by: number | null }
  | { k: 'survive'; u: number; via: string }
  | { k: 'note'; u: number; text: string; via: string };

/** What the screen needs to know about a fighter at one moment. */
export interface Snap {
  id: number;
  hp: number;
  maxHp: number;
  ready: number;
  rate: number;
  damage: number;
  armor: number;
  size: number;
  style: Style;
  zeal: number;
  hex: number;
  alive: boolean;
  hidden: boolean;
  bear: boolean;
  taunt: boolean;
  veiled: boolean;
  charmed: boolean;
}

/** One visual moment: an attack and everything it caused, or time passing. */
export interface Scene {
  beat: number;
  events: BattleEvent[];
  before: Snap[];
}

export interface FighterInfo {
  id: number;
  side: SideIndex;
  race: RaceId | null;
  cls: ClassId | SummonId;
  name: string;
  summoned: boolean;
}

export interface BattleResult {
  /** null is a draw, which counts as a failed attack. */
  winner: SideIndex | null;
  beats: number;
  survivors: [number, number];
  /** Share of starting Unit health left on each side, in percent. */
  healthLeft: [number, number];
}

export interface BattleReplay extends BattleResult {
  fighters: FighterInfo[];
  scenes: Scene[];
  final: Snap[];
}

const READY = 100;
const EXHAUSTION_BEAT = 250;
const MAX_BEATS = 600;
const MAX_PER_SIDE = 8;
const MAX_CHAIN = 10;

export class Battle {
  readonly rng: Rng;
  readonly fighters: Fighter[] = [];
  readonly mutator: MutatorId | null;
  readonly owned: [Set<PowerId>, Set<PowerId>];
  readonly scenes: Scene[] = [];
  beat = 0;
  /** Whose turn it is. */
  acting: Fighter | null = null;
  /** Per-side counters owned by individual powers. */
  readonly mem: [Record<string, number>, Record<string, number>] = [{}, {}];

  private readonly sidePowers: [Power[], Power[]];
  private readonly record: boolean;
  private chain = 0;
  private startHealth: [number, number] = [0, 0];

  constructor(input: BattleInput, record: boolean) {
    this.rng = new Rng(input.seed);
    this.mutator = input.mutator;
    this.record = record;
    this.owned = [new Set(input.sides[0].powers), new Set(input.sides[1].powers)];
    const sideWide = (side: SideIndex) => input.sides[side].powers.map((id) => POWERS[id]).filter((p): p is Power => !!p?.side);
    this.sidePowers = [sideWide(0), sideWide(1)];
    for (const side of [0, 1] as const) {
      for (const spec of input.sides[side].units) this.addUnit(side, spec, input.sides[side].boost);
      this.startHealth[side] = this.units(side).reduce((sum, u) => sum + u.maxHp, 0);
    }
  }

  // ---- Queries ----------------------------------------------------------

  /** Everyone alive and on the field for a side, summons included. */
  allies(side: SideIndex): Fighter[] {
    return this.fighters.filter((f) => f.side === side && f.alive && !f.hidden);
  }

  foes(side: SideIndex): Fighter[] {
    return this.allies(other(side));
  }

  /** Real Units, not summons, alive or dead. */
  units(side: SideIndex): Fighter[] {
    return this.fighters.filter((f) => f.side === side && !f.summoned);
  }

  corpses(): Fighter[] {
    return this.fighters.filter((f) => !f.alive && f.corpse);
  }

  /** Current value of a stat, after stacks, team effects and mutators. */
  stat(u: Fighter, key: 'damage' | 'rate' | 'armor' | 'size'): number {
    let flat = u[key];
    let pct = 0;
    for (const side of [0, 1] as const) {
      for (const power of this.sidePowers[side]) {
        const aura = power.side!.aura?.(this, side, u, key);
        if (aura) {
          flat += aura.flat ?? 0;
          pct += aura.pct ?? 0;
        }
      }
    }
    let value = Math.round((flat * (100 + pct)) / 100);
    if (key === 'rate' && this.mutator === 'haze') value -= 4;
    if (key === 'armor') return this.mutator === 'corrosion' ? Math.min(0, value) : value;
    return Math.max(key === 'damage' ? 0 : 1, value);
  }

  get over(): boolean {
    return !this.standing(0) || !this.standing(1);
  }

  private standing(side: SideIndex): boolean {
    return this.fighters.some((f) => f.side === side && f.alive);
  }

  // ---- Changes, all logged ----------------------------------------------

  log(event: BattleEvent): void {
    if (!this.record) return;
    const last = this.scenes[this.scenes.length - 1];
    if (last) {
      const first = last.events[0]!;
      const onlyEvent = last.events.length === 1;
      if (event.k === 'time' && first.k === 'time' && onlyEvent) {
        first.beats += event.beats;
        return;
      }
      const continuesTurn = event.k === 'attack' && onlyEvent && first.k === 'turn' && first.u === event.u;
      const opensScene = event.k === 'time' || event.k === 'turn' || event.k === 'attack';
      if (!opensScene || continuesTurn) {
        last.events.push(event);
        return;
      }
    }
    this.scenes.push({ beat: this.beat, events: [event], before: this.snapshot() });
  }

  note(u: Fighter, via: string, text: string): void {
    this.log({ k: 'note', u: u.id, via, text });
  }

  hurt(u: Fighter, amount: number, via: string, src: Fighter | null, cause: HurtCause = 'effect'): void {
    if (!u.alive || amount <= 0) return;
    if (u.mem.berserk) return;
    if (cause === 'effect') this.log({ k: 'hurt', u: u.id, amt: amount, via, src: src?.id ?? null });
    u.hp -= amount;
    if (u.hp <= 0) {
      if (this.saved(u, src)) return;
      this.kill(u, src);
      return;
    }
    this.emit('hurt', { u, amt: amount, src, cause });
  }

  private saved(u: Fighter, src: Fighter | null): boolean {
    for (const power of this.sidePowers[u.side]) {
      if (power.side!.lethal?.(this, u.side, u, src)) return true;
    }
    for (const power of u.powers) {
      if (power.unit?.lethal?.(this, u, src)) return true;
    }
    return false;
  }

  /** Used by powers that prevent a death. */
  survive(u: Fighter, hp: number, via: string): void {
    u.hp = Math.min(hp, u.maxHp);
    this.log({ k: 'survive', u: u.id, via });
  }

  kill(u: Fighter, by: Fighter | null): void {
    if (!u.alive) return;
    u.hp = 0;
    u.alive = false;
    u.ready = 0;
    u.corpse = !u.fading;
    this.log({ k: 'death', u: u.id, by: by?.id ?? null });
    this.emit('death', { u, by });
  }

  heal(u: Fighter, amount: number, via: string): number {
    if (!u.alive || amount <= 0 || u.mem.berserk) return 0;
    if (this.boosted(u)) amount = Math.ceil((amount * 3) / 2);
    const restored = Math.min(amount, u.maxHp - u.hp);
    if (restored > 0) {
      u.hp += restored;
      this.log({ k: 'heal', u: u.id, amt: restored, via });
      this.emit('healed', { u, amt: restored, over: amount - restored });
    } else {
      this.emit('overheal', { u, over: amount });
    }
    return restored;
  }

  /** Change a stat for the rest of the battle. */
  gain(u: Fighter, stat: StatKey, amount: number, via: string): void {
    if (!u.alive || amount === 0) return;
    if (amount < 0 && (stat === 'damage' || stat === 'rate') && u.race === 'human' && this.owned[u.side].has('tubthumping')) {
      amount = 1;
      via = 'Tubthumping';
    }
    if (amount > 0 && this.boosted(u)) amount = Math.ceil((amount * 3) / 2);
    if (stat === 'health') {
      u.maxHp = Math.max(1, u.maxHp + amount);
      u.hp = Math.max(1, Math.min(u.maxHp, u.hp + Math.max(0, amount)));
    } else {
      u[stat] += amount;
      if (stat !== 'armor') u[stat] = Math.max(stat === 'damage' ? 0 : 1, u[stat]);
    }
    this.log({ k: 'stat', u: u.id, stat, amt: amount, via });
    if (amount > 0) this.emit('gained', { u });
    else if (stat === 'armor') this.emit('armorLost', { u });
  }

  /** Anointed Executioner makes everything good that happens to a Champion half again as big. */
  private boosted(u: Fighter): boolean {
    return u.cls === 'champion' && this.owned[u.side].has('anointed');
  }

  readiness(u: Fighter, amount: number, via: string): void {
    if (!u.alive || u.hidden) return;
    const next = Math.max(0, Math.min(200, u.ready + amount));
    if (next === u.ready) return;
    this.log({ k: 'stat', u: u.id, stat: 'readiness', amt: next - u.ready, via });
    u.ready = next;
  }

  stack(u: Fighter, stack: 'zeal' | 'hex', amount: number, via: string): void {
    if (!u.alive) return;
    u[stack] += amount;
    this.log({ k: 'stack', u: u.id, stack, amt: amount, via });
    this.emit('stacked', { u, stack, amt: amount });
  }

  summon(side: SideIndex, id: SummonId, owner: Fighter | null, via: string): Fighter | null {
    if (this.allies(side).length >= MAX_PER_SIDE || this.fighters.length >= 60) return null;
    const def = SUMMONS[id];
    const u = this.blank(side, id, def.name, def.style);
    Object.assign(u, {
      hp: def.stats.health, maxHp: def.stats.health, damage: def.stats.damage, rate: def.stats.rate,
      armor: def.stats.armor, size: def.stats.size, summoned: true, owner: owner?.id ?? null, fading: def.fading, ready: def.ready,
    });
    const classUpgrades = id === 'recruit' ? this.classPowers(side, 'militia') : [];
    u.powers = [SUMMON_TRAITS[id], ...classUpgrades].filter((p): p is Power => !!p);
    this.fighters.push(u);
    this.log({ k: 'summon', u: u.id, via });
    this.emit('summoned', { u });
    return u;
  }

  /** Make one attack. Returns false if there was nobody to hit. */
  attack(a: Fighter, opts: { target?: Fighter; kind?: AttackKind; pct?: number; via?: string } = {}): boolean {
    if (!a.alive || a.hidden || this.over || this.chain >= MAX_CHAIN) return false;
    const kind = opts.kind ?? 'extra';
    let target = opts.target ?? this.pickTarget(a);
    if (!target || !target.alive) return false;
    this.chain++;

    if (kind === 'normal') {
      const redirected = this.redirect(target, a);
      if (redirected) target = redirected;
    }

    let damage = this.stat(a, 'damage');
    const attackSide = a.charmed ? other(a.side) : a.side;
    for (const power of a.powers) damage += power.unit?.dealt?.(this, a, target, damage) ?? 0;
    for (const power of this.sidePowers[attackSide]) damage += power.side!.dealt?.(this, attackSide, a, target, damage) ?? 0;
    damage = Math.round((damage * (opts.pct ?? 100)) / 100) - this.stat(target, 'armor');
    if (this.mutator === 'heavyAir' && a.style === 'ranged') damage = Math.round(damage / 2);
    damage = Math.max(1, damage);
    for (const power of target.powers) damage = power.unit?.taken?.(this, target, a, damage) ?? damage;
    for (const power of this.sidePowers[target.side]) damage = power.side!.taken?.(this, target.side, target, a, damage) ?? damage;
    damage = Math.max(0, Math.round(damage));
    if (target.mem.berserk) damage = 0;

    this.log({ k: 'attack', u: a.id, t: target.id, dmg: damage, extra: kind === 'extra', style: a.style, ...(opts.via ? { via: opts.via } : {}) });
    if (damage === 0 && target.mem.dodging) {
      target.mem.dodging = 0;
      this.log({ k: 'dodge', u: target.id, via: 'Feline Grace' });
    } else {
      this.hurt(target, damage, 'attack', a, 'attack');
      this.emit('hit', { a, t: target, dmg: damage, kind });
    }
    this.chain--;
    return true;
  }

  private redirect(target: Fighter, attacker: Fighter): Fighter | null {
    for (const power of target.powers) {
      const next = power.unit?.redirect?.(this, target, attacker);
      if (next) {
        this.note(target, power.name, `turns the attack onto ${next.name}`);
        return next;
      }
    }
    return null;
  }

  /** Random target, weighted by Size. */
  pickTarget(a: Fighter): Fighter | undefined {
    const foes = this.targetsFor(a);
    if (!foes.length) return undefined;
    const taunting = foes.find((f) => f.taunt);
    if (taunting) {
      taunting.taunt = false;
      return taunting;
    }
    const rival = foes.find((f) => f.cls === 'champion' && f.mem.duel === a.id + 1 && this.owned[f.side].has('duel'));
    if (rival) return rival;
    const open = foes.filter((f) => !f.veiled && !this.duelLocked(f, a));
    const pool = open.length ? open : foes;
    if (a.cls === 'champion' && this.owned[a.side].has('anointed')) {
      return pool.reduce((low, f) => (f.hp < low.hp ? f : low));
    }
    return this.rng.weighted(pool, (f) => this.stat(f, 'size'));
  }

  targetsFor(a: Fighter): Fighter[] {
    const side = a.charmed ? a.side : other(a.side);
    return this.allies(side).filter((f) => f !== a);
  }

  private duelLocked(target: Fighter, attacker: Fighter): boolean {
    return target.cls === 'champion' && this.owned[target.side].has('duel') && target.mem.duel !== attacker.id + 1;
  }

  classPowers(side: SideIndex, cls: ClassId): Power[] {
    return [...this.owned[side]].map((id) => POWERS[id]).filter((p): p is Power => !!p?.unit && p.kind === 'class' && p.for === cls);
  }

  // ---- Events ------------------------------------------------------------

  emit<K extends keyof EventMap>(name: K, event: EventMap[K]): void {
    if (this.over && name !== 'death') return;
    for (const side of [0, 1] as const) {
      for (const power of this.sidePowers[side]) (power.side!.on?.[name] as SideHandler<K> | undefined)?.(this, side, event);
    }
    const subject = (event as { u?: Fighter }).u;
    // Copy first: handlers may summon, and newcomers should not react to their own cause.
    for (const u of [...this.fighters]) {
      if ((!u.alive || u.hidden) && u !== subject) continue;
      for (const power of u.powers) (power.unit?.on?.[name] as UnitHandler<K> | undefined)?.(this, u, event);
    }
  }

  // ---- Main loop -----------------------------------------------------------

  run(): BattleResult {
    // Initiative: a small random head start, so mirror matches are not ties.
    for (const u of this.fighters) u.ready = this.rng.int(11);
    this.log({ k: 'time', beats: 0 });
    this.emit('start', {});

    while (!this.over && this.beat < MAX_BEATS) {
      const actor = this.nextActor();
      if (actor) {
        this.acting = actor;
        this.takeTurn(actor);
        this.acting = null;
      } else this.passBeat();
    }
    return this.result();
  }

  private nextActor(): Fighter | undefined {
    const ready = this.fighters.filter((f) => f.alive && !f.hidden && f.ready >= READY && (f.charmed > 0 || this.targetsFor(f).length > 0));
    if (!ready.length) return undefined;
    const top = Math.max(...ready.map((f) => f.ready));
    return this.rng.pick(ready.filter((f) => f.ready === top));
  }

  private passBeat(): void {
    this.log({ k: 'time', beats: 1 });
    this.beat++;
    for (const u of this.fighters) {
      if (!u.alive || u.hidden) continue;
      // Nobody banks more than one turn while waiting for a target.
      u.ready = Math.max(u.ready, Math.min(READY + 99, u.ready + this.stat(u, 'rate') + (this.mutator === 'momentum' ? 8 : 0)));
    }
    this.emit('beat', {});
    if (this.mutator === 'quakes' && this.beat % 15 === 0) this.quake();
    if (this.beat > EXHAUSTION_BEAT && this.beat % 5 === 0) {
      const amount = Math.ceil((this.beat - EXHAUSTION_BEAT) / 5);
      for (const u of [...this.fighters]) if (!u.hidden) this.hurt(u, amount, 'Exhaustion', null);
    }
  }

  private quake(): void {
    const everyone = this.fighters.filter((f) => f.alive && !f.hidden);
    const shuffled = this.rng.shuffle(everyone.map((f) => f.ready));
    everyone.forEach((u, i) => {
      const amt = shuffled[i]! - u.ready;
      if (amt !== 0) this.log({ k: 'stat', u: u.id, stat: 'readiness', amt, via: 'Quakes' });
      u.ready = shuffled[i]!;
    });
  }

  private takeTurn(u: Fighter): void {
    this.log({ k: 'turn', u: u.id });
    u.ready -= READY;
    u.turns++;
    u.taunt = false;
    u.veiled = false;
    this.emit('turnStart', { u });
    if (!u.alive || this.over) return;

    if (u.mem.stumble) {
      u.mem.stumble = 0;
      this.note(u, 'Ale and Hearty', 'stumbles and loses the turn');
    } else {
      this.act(u);
    }
    if (this.over) return;

    if (u.alive) this.emit('turnEnd', { u });
    if (u.alive && this.mutator === 'decay') this.hurt(u, 4, 'Decay', null);
    if (u.alive && u.charmed) {
      u.charmed--;
      if (!u.charmed) this.note(u, 'Changeling', 'comes to its senses');
    }
    if (u.alive && u.mem.berserk) {
      if (u.mem.berserk > 1) u.mem.berserk--;
      else {
        u.mem.berserk = 0;
        this.kill(u, null);
      }
    }
  }

  private act(u: Fighter): void {
    if (u.cls === 'archer' && this.owned[u.side].has('barrage')) {
      const targets = this.targetsFor(u);
      const pct = targets.length > 1 ? 50 : 100;
      for (const t of targets) this.attack(u, { target: t, kind: 'normal', pct, via: 'Barrage' });
      return;
    }
    const target = this.pickTarget(u);
    if (!target) return;
    this.attack(u, { target, kind: 'normal' });
    while (u.strikes > 0 && u.alive && !this.over) {
      u.strikes--;
      this.attack(u, { ...(target.alive ? { target } : {}), via: 'Extra strike' });
    }
  }

  private result(): BattleResult {
    const alive = ([0, 1] as const).map((side) => this.standing(side));
    const left = (side: SideIndex) => {
      const total = this.startHealth[side];
      const now = this.units(side).reduce((sum, u) => sum + Math.max(0, u.hp), 0);
      return total ? Math.min(100, Math.round((now * 100) / total)) : 0;
    };
    return {
      winner: alive[0] && !alive[1] ? 0 : alive[1] && !alive[0] ? 1 : null,
      beats: this.beat,
      survivors: [this.units(0).filter((u) => u.alive).length, this.units(1).filter((u) => u.alive).length],
      healthLeft: [left(0), left(1)],
    };
  }

  // ---- Setup -----------------------------------------------------------------

  private addUnit(side: SideIndex, spec: UnitSpec, boost: number): void {
    const u = this.blank(side, spec.cls, unitName(spec), CLASSES[spec.cls].style);
    const stats = baseStats(spec);
    const up = (value: number) => Math.round((value * (100 + boost)) / 100);
    Object.assign(u, {
      race: spec.race, hp: up(stats.health), maxHp: up(stats.health), damage: up(stats.damage),
      rate: up(stats.rate), armor: stats.armor, size: stats.size,
    });
    const upgrades = [...this.owned[side]]
      .map((id) => POWERS[id])
      .filter((p): p is Power => !!p?.unit && ((p.kind === 'race' && p.for === spec.race) || (p.kind === 'class' && p.for === spec.cls)));
    // Set before battle starts, so party-wide powerups already count it as ranged.
    if (spec.cls === 'beastmaster' && this.owned[side].has('throwingAxes')) u.style = 'ranged';
    u.powers = [RACE_TRAITS[spec.race], CLASS_TRAITS[spec.cls], ...upgrades].filter((p): p is Power => !!p);
    this.fighters.push(u);
  }

  private blank(side: SideIndex, cls: ClassId | SummonId, name: string, style: Style): Fighter {
    return {
      id: this.fighters.length, side, race: null, cls, name, style, summoned: false, owner: null,
      hp: 1, maxHp: 1, damage: 0, rate: 1, armor: 0, size: 1, ready: 0,
      alive: true, hidden: false, fading: false, corpse: false, bear: false,
      zeal: 0, hex: 0, turns: 0, charmed: 0, veiled: false, taunt: false, strikes: 0, mem: {}, powers: [],
    };
  }

  snapshot(): Snap[] {
    return this.fighters.map((u) => ({
      id: u.id, hp: Math.max(0, u.hp), maxHp: u.maxHp, ready: u.ready,
      rate: this.stat(u, 'rate'), damage: this.stat(u, 'damage'), armor: this.stat(u, 'armor'), size: this.stat(u, 'size'),
      style: u.style, zeal: u.zeal, hex: u.hex, alive: u.alive, hidden: u.hidden, bear: u.bear,
      taunt: u.taunt, veiled: u.veiled, charmed: u.charmed > 0,
    }));
  }
}

export interface EventMap {
  start: Record<never, never>;
  beat: Record<never, never>;
  turnStart: { u: Fighter };
  turnEnd: { u: Fighter };
  hit: { a: Fighter; t: Fighter; dmg: number; kind: AttackKind };
  hurt: { u: Fighter; amt: number; src: Fighter | null; cause: HurtCause };
  healed: { u: Fighter; amt: number; over: number };
  overheal: { u: Fighter; over: number };
  gained: { u: Fighter };
  armorLost: { u: Fighter };
  stacked: { u: Fighter; stack: 'zeal' | 'hex'; amt: number };
  summoned: { u: Fighter };
  death: { u: Fighter; by: Fighter | null };
}

type UnitHandler<K extends keyof EventMap> = (b: Battle, me: Fighter, e: EventMap[K]) => void;
type SideHandler<K extends keyof EventMap> = (b: Battle, side: SideIndex, e: EventMap[K]) => void;

export interface UnitHooks {
  on?: { [K in keyof EventMap]?: UnitHandler<K> };
  /** Extra damage this Unit deals. */
  dealt?: (b: Battle, me: Fighter, target: Fighter, damage: number) => number;
  /** Damage this Unit takes from an attack, after armor. */
  taken?: (b: Battle, me: Fighter, attacker: Fighter, damage: number) => number;
  /** Send an incoming normal attack to someone else. */
  redirect?: (b: Battle, me: Fighter, attacker: Fighter) => Fighter | null | undefined;
  /** Return true if this death was prevented. */
  lethal?: (b: Battle, me: Fighter, src: Fighter | null) => boolean;
}

export interface SideHooks {
  on?: { [K in keyof EventMap]?: SideHandler<K> };
  dealt?: (b: Battle, side: SideIndex, attacker: Fighter, target: Fighter, damage: number) => number;
  taken?: (b: Battle, side: SideIndex, target: Fighter, attacker: Fighter, damage: number) => number;
  lethal?: (b: Battle, side: SideIndex, u: Fighter, src: Fighter | null) => boolean;
  /** Ongoing stat change on any fighter, either side. */
  aura?: (b: Battle, side: SideIndex, u: Fighter, key: 'damage' | 'rate' | 'armor' | 'size') => { flat?: number; pct?: number } | undefined;
}

export function other(side: SideIndex): SideIndex {
  return side === 0 ? 1 : 0;
}

/** Outcome only. Fast enough to run hundreds of times for the AI. */
export function simulate(input: BattleInput): BattleResult {
  return new Battle(input, false).run();
}

/** Outcome plus everything needed to show it. */
export function replay(input: BattleInput): BattleReplay {
  const battle = new Battle(input, true);
  const result = battle.run();
  return {
    ...result,
    fighters: battle.fighters.map(({ id, side, race, cls, name, summoned }) => ({ id, side, race, cls, name, summoned })),
    scenes: battle.scenes,
    final: battle.snapshot(),
  };
}
