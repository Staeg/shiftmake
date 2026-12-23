/** Everything a player may know, as text. Never shows the rival's unrevealed plan. */
import { CLASSES, MUTATORS, RACES, SUMMONS, baseStats, specKey, type UnitSpec } from '../src/engine/content.ts';
import { DRAFT_COST, FINAL_CYCLE, guardianBoost, isGarrison, partyOf, type Match, closingRift } from '../src/engine/match.ts';
import { POWERS, POWER_LIST, appliesTo, powerScope } from '../src/engine/powers.ts';
import { explain } from './attribution.ts';
import { labelsFor, offerText, unreviewed } from './play.ts';
import { seatIndex, type Fought, type Seat, type Seatbook } from './store.ts';

function stats(u: UnitSpec, boost = 0): string {
  const s = baseStats(u);
  const up = (n: number) => Math.round((n * (100 + boost)) / 100);
  return `${CLASSES[u.cls].style}, ${up(s.health)} health, ${up(s.damage)} damage, ${up(s.rate)} rate, ${s.armor} armor, Size ${s.size}`;
}
const traits = (u: UnitSpec) => [RACES[u.race].trait, CLASSES[u.cls].trait].filter((t) => !!t).map((t) => `${t.name}: ${t.text}`).join(' ');

export function view(base: Match, match: Match, seat: Seat, book: Seatbook, battles: Fought[]): string {
  const who = seatIndex(seat);
  const me = match.players[who]!;
  const rival = base.players[1 - who]!;
  const out: string[] = [];
  const say = (...lines: string[]) => out.push(...lines);

  say(`== ${seat} (${me.name}), cycle ${match.cycle} of ${FINAL_CYCLE}${match.finished ? ', FINISHED' : ''}. VP: you ${me.vp}, rival ${rival.vp}. Essence ${me.essence} (a draft costs ${DRAFT_COST}).`);

  const recent = battles.filter((b) => b.cycle === (match.finished ? match.cycle : match.cycle - 1));
  if (recent.length) {
    say('', '-- Battles just fought');
    for (const b of recent) say(`[${b.id}] at ${b.rift}, tier ${b.tier}, ${b.seats[0] === seat ? 'you attacking' : 'rival attacking'} ${b.seats[1] === null ? 'Guardians' : b.seats[1] === seat ? 'you' : 'rival'}`, explain(b.input, b.report, labelsFor(b, seat)), '');
  }
  const due = match.finished ? book.entries.filter((e) => !e.review) : unreviewed(book, match.cycle);
  if (due.length) {
    say('-- You must review these now');
    for (const e of due) say(`${e.id} [${e.kind}] ${e.choice}${e.rift ? ` at ${e.rift}: you said ${e.confidence}%, you ${e.outcome}` : ` (${e.confidence}% sure)`}${e.instead ? ` DELIBERATELY WORSE than ${e.instead}` : ''}. "${e.claim}"`);
  }
  const open = match.finished ? [] : book.entries.filter((e) => e.kind !== 'battle' && !e.review);
  if (open.length) {
    say('', '-- Open hypotheses (review each once you have evidence)');
    for (const e of open) say(`${e.id} [${e.kind}] ${e.choice} (${e.confidence}%)${e.instead ? ` DELIBERATELY WORSE than ${e.instead}` : ''}. "${e.claim}"`);
  }
  if (match.finished) return out.join('\n');

  say('', '-- Rifts (holding one pays its tier in VP every cycle)');
  const closing = closingRift(match);
  if (closing) say(`${closing.id} closes at the end of this cycle, after paying. Everyone in it goes home, and a stronger Rift opens in its place.`);
  for (const rift of match.rifts) {
    const holder = rift.holder === null ? 'Guardians' : rift.holder === who ? 'YOU HOLD IT' : 'rival';
    say(`${rift.id}: tier ${rift.tier}, ${MUTATORS[rift.mutator].name} (${MUTATORS[rift.mutator].text}) Held by: ${holder}${rift.holder === null && guardianBoost(match, rift) ? `, boosted ${guardianBoost(match, rift)}% (included below)` : ''}`);
    if (rift.holder === null) {
      const boost = guardianBoost(match, rift);
      for (const g of rift.guardians) say(`    ${specKey(g)}: ${stats(g, boost)}. ${traits(g)}`);
    } else for (const u of partyOf(base.players[rift.holder]!, rift.id)) say(`    ${specKey(u)}: ${stats(u)}. ${traits(u)}`);
    const mine = rift.holder === who ? [] : partyOf(me, rift.id);
    if (mine.length) say(`    your attack this cycle: ${mine.map(specKey).join(' + ')}`);
  }

  say('', `-- Your Units (races: ${me.races.join(', ') || 'none'})`);
  for (const u of me.roster) say(`${specKey(u)}: ${stats(u)}. ${traits(u)} [${isGarrison(match, who, u) ? `holding ${u.rift}` : u.rift ? `sent to ${u.rift}` : 'free'}]`);
  say('', '-- Your powerups (always on, for every party you send or that defends)');
  for (const id of me.powers) say(powerLine(id, me.roster));

  say('', `-- Rival's Units (as of the start of this cycle; races: ${rival.races.join(', ') || 'none'})`);
  for (const u of rival.roster) say(`${specKey(u)}: ${stats(u)} [${u.rift ? `holding ${u.rift}` : 'free'}]`);
  for (const id of rival.powers) say(powerLine(id));

  if (me.raceOffer) {
    say('', `-- Choose ${me.racePicks} race(s) first`);
    for (const o of me.raceOffer.filter((x) => !me.races.includes(x.race))) {
      const r = RACES[o.race];
      const mods = [...Object.entries(r.pct).map(([k, v]) => `${v > 0 ? '+' : ''}${v}% ${k}`), ...Object.entries(r.flat).map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${k}`)].join(', ');
      say(`${o.race}: ${mods}. ${r.trait ? `${r.trait.name}: ${r.trait.text}` : ''} Classes: ${r.native.join(', ')}`);
      for (const u of o.units) say(`    brings ${specKey(u)}: ${stats(u)}. ${CLASSES[u.cls].trait.text}`);
      for (const p of o.powers) say(`    brings ${powerLine(p)}`);
    }
  }
  if (me.draft) say('', '-- Open draft', offerText(match, who));
  const probes = book.entries.filter((e) => e.instead).length;
  say('', `Deliberately worse decisions so far: ${probes}. Aim for about one every other cycle.`);
  return out.join('\n');
}

function powerLine(id: string, roster?: UnitSpec[]): string {
  const p = POWERS[id]!;
  const idle = roster && p.kind !== 'synergy' && !roster.some((u) => appliesTo(p, u)) ? ' [nobody you own uses this yet]' : '';
  return `${id}: ${p.name} (${powerScope(p)}). ${p.text}${idle}`;
}

/** Rules text. Give words to filter by, or nothing for everything. */
export function codex(words: string[]): string {
  const lines = [
    ...Object.entries(CLASSES).map(([id, c]) => `class ${id}: ${c.style}, ${c.stats.health} health, ${c.stats.damage} damage, ${c.stats.rate} rate, ${c.stats.armor} armor, Size ${c.stats.size}. ${c.trait.name}: ${c.trait.text}`),
    ...Object.entries(RACES).map(([id, r]) => `race ${id}: ${JSON.stringify(r.pct)} percent, ${JSON.stringify(r.flat)} flat. ${r.trait ? `${r.trait.name}: ${r.trait.text}` : 'No trait.'} Classes: ${r.native.join(', ')}`),
    ...Object.entries(SUMMONS).map(([id, c]) => `summon ${id}: ${c.stats.health} health, ${c.stats.damage} damage, ${c.stats.rate} rate, ${c.stats.armor} armor, Size ${c.stats.size}. ${c.text}`),
    ...POWER_LIST.map((p) => `power ${powerLine(p.id)}`),
  ];
  return lines.filter((l) => !words.length || words.some((w) => l.toLowerCase().includes(w.toLowerCase()))).join('\n');
}

