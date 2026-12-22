/**
 * Explains one battle: who did what, and what each trait and powerup contributed.
 * A handful of explained battles teaches more than thousands of win/loss results.
 *
 * Hooks that change damage leave no trace in the battle log, so they are wrapped
 * here to keep count. The wrappers never change a result.
 */
import { Battle, type BattleInput, type BattleResult, type Fighter, type SideIndex } from '../src/engine/battle.ts';
import { unitName } from '../src/engine/content.ts';
import { CLASS_TRAITS, POWERS, POWER_LIST, RACE_TRAITS, SUMMON_TRAITS, appliesTo, type Power } from '../src/engine/powers.ts';

export interface FighterReport {
  id: number;
  side: SideIndex;
  name: string;
  summoned: boolean;
  turns: number;
  /** Health removed, never more than the target had. */
  attack: number;
  effect: number;
  lost: number;
  healed: number;
  /** Damage its armor stopped. Negative when negative armor let more through. */
  soaked: number;
  kills: number;
  diedAt: number | null;
}

export interface SourceReport {
  side: SideIndex | null;
  name: string;
  times: number;
  damage: number;
  healing: number;
  /** Extra damage put on attacks, before armor. */
  bonus: number;
  /** Damage kept off allies. */
  prevented: number;
  stats: Record<string, number>;
  aura: boolean;
}

export interface BattleReport extends BattleResult {
  fighters: FighterReport[];
  sources: SourceReport[];
  /** Powerups that fit the party but left no trace. */
  silent: [string[], string[]];
}

/** These act through targeting or by changing another trait, so silence proves nothing. */
const UNTRACED = new Set(['warDrums', 'anointed', 'trueForm', 'duel', 'whimsy', 'mercy', 'shadowsEmbrace']);
const RIFT = new Set(['Decay', 'Exhaustion', 'Quakes']);
/** Their stat losses are a price paid by the owner, not something done to the enemy. */
const SELF_COST = new Set(['Seeing Red', 'Stall Warts', 'Shield Drill', 'Crack Exploits', 'Throwing Axes', 'Berserk']);

type Tally = (side: SideIndex, name: string) => SourceReport;
let tally: Tally | null = null;

function instrument(power: Power): void {
  const { unit, side } = power;
  if (unit?.dealt) {
    const original = unit.dealt;
    unit.dealt = (b, me, t, damage) => {
      const extra = original(b, me, t, damage);
      if (extra && tally) { const s = tally(me.side, power.name); s.bonus += extra; s.times++; }
      return extra;
    };
  }
  if (side?.dealt) {
    const original = side.dealt;
    side.dealt = (b, who, a, t, damage) => {
      const extra = original(b, who, a, t, damage);
      if (extra && tally) { const s = tally(who, power.name); s.bonus += extra; s.times++; }
      return extra;
    };
  }
  if (unit?.taken) {
    const original = unit.taken;
    unit.taken = (b, me, a, damage) => {
      const out = original(b, me, a, damage);
      if (out !== damage && tally) { const s = tally(me.side, power.name); s.prevented += damage - out; s.times++; }
      return out;
    };
  }
  if (side?.taken) {
    const original = side.taken;
    side.taken = (b, who, t, a, damage) => {
      const out = original(b, who, t, a, damage);
      if (out !== damage && tally) { const s = tally(who, power.name); s.prevented += damage - out; s.times++; }
      return out;
    };
  }
  if (side?.aura) {
    const original = side.aura;
    side.aura = (b, who, u, key) => {
      const out = original(b, who, u, key);
      if (out && tally) tally(who, power.name).aura = true;
      return out;
    };
  }
}
[...POWER_LIST, ...Object.values(RACE_TRAITS), ...Object.values(CLASS_TRAITS), ...Object.values(SUMMON_TRAITS)].forEach((p) => p && instrument(p));

export function analyse(input: BattleInput): BattleReport {
  const sources = new Map<string, SourceReport>();
  const source = (side: SideIndex | null, name: string): SourceReport => {
    const key = `${side}|${name}`;
    let s = sources.get(key);
    if (!s) sources.set(key, (s = { side, name, times: 0, damage: 0, healing: 0, bonus: 0, prevented: 0, stats: {}, aura: false }));
    return s;
  };
  tally = source;
  const battle = new Battle(input, true);
  const result = battle.run();
  tally = null;

  const reports: FighterReport[] = battle.fighters.map((f) => ({
    id: f.id, side: f.side, name: f.name, summoned: f.summoned, turns: f.turns,
    attack: 0, effect: 0, lost: 0, healed: 0, soaked: 0, kills: 0, diedAt: null,
  }));
  // Which sides could have caused an effect with this name.
  const owners = (name: string): SideIndex[] => ([0, 1] as const).filter((side) =>
    [...battle.owned[side]].some((id) => POWERS[id]?.name === name) ||
    battle.fighters.some((f: Fighter) => f.side === side && f.powers.some((p) => p.name === name)));
  const blame = (name: string, guess: SideIndex): SideIndex | null => {
    if (RIFT.has(name)) return null;
    const could = owners(name);
    return could.length === 1 ? could[0]! : guess;
  };
  const fits = (id: number, name: string) => battle.fighters[id]!.powers.some((p) => p.name === name);
  const flip = (side: SideIndex): SideIndex => (side === 0 ? 1 : 0);

  for (const scene of battle.scenes) {
    const hp = new Map(scene.before.map((s) => [s.id, s.hp]));
    const armor = new Map(scene.before.map((s) => [s.id, s.armor]));
    const charmed = new Set(scene.before.filter((s) => s.charmed).map((s) => s.id));
    const lose = (id: number, amount: number): number => {
      const now = hp.get(id) ?? amount;
      const lost = Math.min(now, amount);
      hp.set(id, now - lost);
      reports[id]!.lost += lost;
      return lost;
    };
    for (const e of scene.events) {
      const me = 'u' in e ? reports[e.u]! : null;
      if (e.k === 'attack') {
        const lost = lose(e.t, e.dmg);
        me!.attack += lost;
        reports[e.t]!.soaked += armor.get(e.t) ?? 0;
        // A Unit hits its own side when stolen by Changeling or deflected by Glamour.
        if (me!.side === reports[e.t]!.side) source(flip(me!.side), charmed.has(e.u) ? 'Changeling' : 'Glamour').damage += lost;
        if (e.via) { const s = source(blame(e.via, me!.side), e.via); s.times++; s.damage += lost; }
      } else if (e.k === 'hurt') {
        const lost = lose(e.u, e.amt);
        const by = e.src === null ? null : reports[e.src]!;
        if (by) by.effect += lost;
        const s = source(blame(e.via, by?.side ?? flip(me!.side)), e.via);
        s.times++;
        s.damage += lost;
      } else if (e.k === 'heal') {
        hp.set(e.u, (hp.get(e.u) ?? 0) + e.amt);
        me!.healed += e.amt;
        const s = source(blame(e.via, me!.side), e.via);
        s.times++;
        s.healing += e.amt;
      } else if (e.k === 'stat') {
        if (e.stat === 'health' && e.amt > 0) hp.set(e.u, (hp.get(e.u) ?? 0) + e.amt);
        if (e.stat === 'armor') armor.set(e.u, (armor.get(e.u) ?? 0) + e.amt);
        const s = source(blame(e.via, e.amt > 0 || (SELF_COST.has(e.via) && fits(e.u, e.via)) ? me!.side : flip(me!.side)), e.via);
        s.times++;
        s.stats[e.stat] = (s.stats[e.stat] ?? 0) + e.amt;
      } else if (e.k === 'stack') {
        const s = source(blame(e.via, e.stack === 'zeal' ? me!.side : flip(me!.side)), e.via);
        s.times++;
        s.stats[e.stack] = (s.stats[e.stack] ?? 0) + e.amt;
      } else if (e.k === 'summon') {
        const s = source(blame(e.via, me!.side), e.via);
        s.times++;
        s.stats.summons = (s.stats.summons ?? 0) + 1;
      } else if (e.k === 'survive' || e.k === 'note' || e.k === 'dodge') {
        source(blame(e.via, me!.side), e.via).times++;
        if (e.k === 'survive') hp.set(e.u, 25);
      } else if (e.k === 'death') {
        me!.diedAt = scene.beat;
        hp.set(e.u, 0);
        if (e.by !== null) reports[e.by]!.kills++;
      }
    }
  }

  const silent = ([0, 1] as const).map((side) => input.sides[side].powers.filter((id) => {
    const power = POWERS[id];
    if (!power || UNTRACED.has(id)) return false;
    const fits = power.kind === 'synergy' || input.sides[side].units.some((u) => appliesTo(power, u));
    const seen = sources.get(`${side}|${power.name}`);
    return fits && !(seen && (seen.times || seen.aura));
  })) as [string[], string[]];

  return { ...result, fighters: reports, sources: [...sources.values()].filter((s) => s.name !== 'attack'), silent };
}

/** The report as text, from one side's point of view: "+" is that side. */
export function explain(input: BattleInput, report: BattleReport, labels: [string, string]): string {
  const lines: string[] = [];
  const end = report.winner === null ? 'Draw (the attack fails)' : `${labels[report.winner]} wins`;
  lines.push(`${end} after ${report.beats} beats. Unit health left: ${labels[0]} ${report.healthLeft[0]}%, ${labels[1]} ${report.healthLeft[1]}%. Mutator: ${input.mutator ?? 'none'}.`);
  for (const side of [0, 1] as const) {
    const { units, boost } = input.sides[side];
    lines.push(`  ${labels[side]}: ${units.map(unitName).join(' + ')}${boost ? ` (boosted ${boost}%)` : ''}`);
    for (const f of report.fighters.filter((x) => x.side === side)) {
      if (f.summoned && !f.attack && !f.lost) continue;
      lines.push(`    ${f.name}${f.summoned ? '*' : ''}: ${f.turns} turns, dealt ${f.attack}${f.effect ? `+${f.effect} by effects` : ''}, lost ${f.lost}${f.healed ? `, healed ${f.healed}` : ''}${f.soaked ? `, armor ${f.soaked > 0 ? `stopped ~${f.soaked}` : `below 0 let in ~${-f.soaked}`}` : ''}${f.kills ? `, ${f.kills} kills` : ''}, ${f.diedAt === null ? 'survived' : `died at beat ${f.diedAt}`}`);
    }
    for (const s of report.sources.filter((x) => x.side === side)) lines.push(`    > ${describe(s)}`);
    if (report.silent[side].length) lines.push(`    > did nothing: ${report.silent[side].map((id) => POWERS[id]!.name).join(', ')}`);
  }
  for (const s of report.sources.filter((x) => x.side === null)) lines.push(`  Rift > ${describe(s)}`);
  return lines.join('\n');
}

function describe(s: SourceReport): string {
  const parts = [
    s.damage && `${s.damage} damage`, s.healing && `${s.healing} healing`,
    s.bonus && `${s.bonus} extra damage before armor`, s.prevented && `${s.prevented} damage prevented`,
    ...Object.entries(s.stats).filter(([, v]) => v).map(([k, v]) => `${v > 0 && k !== 'summons' ? '+' : ''}${v} ${k}`),
    s.aura && 'aura active',
  ].filter(Boolean);
  return `${s.name}: ${parts.join(', ') || 'triggered'} (${s.times} log ${s.times === 1 ? 'entry' : 'entries'})`;
}
