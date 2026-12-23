/**
 * The steps an agent can take. Every choice must carry a hypothesis, and every
 * hypothesis must be reviewed. That is enforced here rather than trusted.
 */
import { analyse, explain } from './attribution.ts';
import { act, blocker, clashes, resolveCycle, type Action, type Match } from '../src/engine/match.ts';
import { specKey, type UnitSpec } from '../src/engine/content.ts';
import { POWERS } from '../src/engine/powers.ts';
import {
  addBattles, claimCycle, loadBase, loadBattles, loadBook, planned, saveBase, saveBook, seatIndex,
  type Debrief, type Entry, type Fought, type Seat, type Seatbook, type Verdict,
} from './store.ts';

interface Belief { claim?: string; confidence?: number; instead?: string }
export type Step =
  | ({ do: 'race'; race: string } & Belief)
  | { do: 'draft' }
  | { do: 'reroll'; side: 'units' | 'powers' }
  | ({ do: 'unit' | 'power'; pick: number } & Belief)
  | ({ do: 'send'; rift: string; units: string[] } & Belief)
  | { do: 'recall'; rift: string }
  | { do: 'review'; id: string; verdict: Verdict; evidence: string; surprise: number; lesson?: string }
  | { do: 'whatif'; battle: string; expect: string; drop?: string; add?: string; swap?: [string, string] }
  | { do: 'end' }
  | ({ do: 'debrief' } & Debrief);

export const WHAT_IFS_PER_CYCLE = 2;
const REVIEW_KINDS: Verdict[] = ['confirmed', 'refuted', 'mixed', 'untested'];

function belief(step: Belief, what: string): Pick<Entry, 'claim' | 'confidence' | 'instead'> {
  if (!step.claim || step.claim.length < 25) throw new Error(`${what}: "claim" must say why, and what you expect to see if you are right.`);
  if (typeof step.confidence !== 'number' || step.confidence < 1 || step.confidence > 99) throw new Error(`${what}: "confidence" must be 1 to 99.`);
  return { claim: step.claim, confidence: Math.round(step.confidence), ...(step.instead ? { instead: step.instead } : {}) };
}

/** Battles this seat still has to look back on. */
export const unreviewed = (book: Seatbook, cycle: number) => book.entries.filter((e) => e.kind === 'battle' && e.cycle < cycle && !e.review);

export function takeStep(id: string, seat: Seat, step: Step): string {
  const base = loadBase(id);
  const book = loadBook(id, seat);
  const who = seatIndex(seat);
  let match = planned(base, seat, book);
  const player = () => match.players[who]!;
  const looksBack = step.do === 'review' || step.do === 'whatif' || step.do === 'debrief';
  if (match.finished && !looksBack) throw new Error('The match is over. Review what is open, then debrief.');
  if (book.ended && !looksBack) throw new Error('You ended this cycle. Use the wait command.');

  const go = (action: Action) => {
    match = act(match, who, action);
    book.actions.push(action);
  };
  const note = (entry: Omit<Entry, 'id' | 'cycle'>): string => {
    const n = book.entries.filter((e) => e.cycle === match.cycle).length + 1;
    const made: Entry = { id: `${seat}${match.cycle}.${n}`, cycle: match.cycle, ...entry };
    book.entries.push(made);
    return made.id;
  };
  const done = (text: string) => {
    saveBook(id, seat, book);
    return text;
  };

  switch (step.do) {
    case 'race': {
      const b = belief(step, 'race');
      const options = (player().raceOffer ?? []).map((o) => o.race);
      go({ a: 'race', race: step.race as never });
      return done(`${note({ kind: 'race', choice: step.race, options, ...b })}: took ${step.race}.`);
    }
    case 'draft':
      go({ a: 'draft' });
      return done(offerText(match, who));
    case 'reroll':
      go({ a: 'reroll', side: step.side });
      return done(offerText(match, who));
    case 'unit':
    case 'power': {
      const b = belief(step, step.do);
      const draft = player().draft;
      const options = step.do === 'unit' ? (draft?.units ?? []).map(specKey) : (draft?.powers ?? []);
      go({ a: step.do === 'unit' ? 'takeUnit' : 'takePower', index: step.pick });
      const choice = options[step.pick]!;
      return done(`${note({ kind: step.do, choice, options, ...b })}: took ${choice}.`);
    }
    case 'send': {
      const b = belief(step, 'send');
      if (!step.units?.length) throw new Error('send: name at least one Unit.');
      for (const u of player().roster.filter((x) => x.rift === step.rift)) go({ a: 'assign', unit: u.id, rift: null });
      for (const key of step.units) go({ a: 'assign', unit: `${who}-${key}`, rift: step.rift });
      book.entries = book.entries.filter((e) => !(e.kind === 'battle' && e.cycle === match.cycle && e.rift === step.rift));
      return done(`${note({ kind: 'battle', choice: step.units.join(' + '), options: [], rift: step.rift, ...b })}: sent to ${step.rift}.`);
    }
    case 'recall':
      for (const u of player().roster.filter((x) => x.rift === step.rift)) go({ a: 'assign', unit: u.id, rift: null });
      book.entries = book.entries.filter((e) => !(e.kind === 'battle' && e.cycle === match.cycle && e.rift === step.rift));
      return done(`Recalled everyone from ${step.rift}.`);
    case 'review': {
      const entry = book.entries.find((e) => e.id === step.id);
      if (!entry) throw new Error(`No decision ${step.id}.`);
      if (entry.kind === 'battle' && !entry.outcome) throw new Error(`${step.id} has not been fought yet.`);
      if (!REVIEW_KINDS.includes(step.verdict)) throw new Error(`verdict must be one of ${REVIEW_KINDS.join(', ')}.`);
      if (!step.evidence || step.evidence.length < 20) throw new Error('review: "evidence" must cite numbers from the battle reports.');
      if (![0, 1, 2, 3].includes(step.surprise)) throw new Error('review: "surprise" is 0 (as expected) to 3 (I had this wrong).');
      entry.review = { cycle: match.cycle, verdict: step.verdict, evidence: step.evidence, surprise: step.surprise, lesson: step.lesson ?? '' };
      return done(`Reviewed ${step.id}: ${step.verdict}.`);
    }
    case 'whatif': return whatIf(id, seat, book, match, step, done);
    case 'end': {
      const late = unreviewed(book, match.cycle);
      if (late.length) throw new Error(`Review these battles first: ${late.map((e) => e.id).join(', ')}.`);
      const stuck = blocker(match, who);
      if (stuck) throw new Error(stuck);
      const stray = new Set(player().roster.filter((u) => u.rift && base.rifts.find((r) => r.id === u.rift)?.holder !== who).map((u) => u.rift));
      for (const e of book.entries) if (e.kind === 'battle' && e.cycle === match.cycle) stray.delete(e.rift!);
      if (stray.size) throw new Error(`No prediction for ${[...stray].join(', ')}.`);
      book.ended = true;
      saveBook(id, seat, book);
      return resolveIfReady(id) ? 'Both players are done and the cycle has been fought. Use the view command.' : 'Cycle ended. Your rival is still planning. Use the wait command.';
    }
    case 'debrief': {
      if (!match.finished) throw new Error('Debrief when the match is over.');
      const open = book.entries.filter((e) => !e.review);
      if (open.length) throw new Error(`Still to review: ${open.map((e) => `${e.id} (${e.choice})`).join(', ')}.`);
      const { surprises, questions, strongest, weakest, feel } = step;
      for (const list of [surprises, questions, strongest, weakest]) if (!Array.isArray(list)) throw new Error('debrief needs lists: surprises, questions, strongest, weakest. And "feel", a text.');
      book.debrief = { surprises, questions, strongest, weakest, feel: feel ?? '' };
      return done('Debrief saved. You are finished.');
    }
    default: throw new Error(`Unknown step ${JSON.stringify(step)}.`);
  }
}

export function offerText(match: Match, who: number): string {
  const draft = match.players[who]!.draft;
  if (!draft) return 'No open draft.';
  return [
    draft.unitTaken ? 'Unit taken.' : `Units: ${draft.units.map((u, i) => `[${i}] ${specKey(u)}`).join('  ')}`,
    ...(draft.powerTaken ? ['Powerup taken.'] : draft.powers.map((p, i) => `Power [${i}] ${p}: ${POWERS[p]!.name}. ${POWERS[p]!.text}`)),
    draft.rerolled ? 'Reroll used.' : 'One side can be rerolled once.',
  ].join('\n');
}

/** Replay one finished battle with one thing changed. A single extra sample, not a win rate. */
function whatIf(id: string, seat: Seat, book: Seatbook, match: Match, step: Extract<Step, { do: 'whatif' }>, done: (t: string) => string): string {
  // The last cycle's battles are looked back on after it ends, so they get their own allowance.
  const limit = match.finished ? WHAT_IFS_PER_CYCLE * 2 : WHAT_IFS_PER_CYCLE;
  if (book.whatIfs.filter((w) => w.cycle === match.cycle).length >= limit) throw new Error(`Only ${WHAT_IFS_PER_CYCLE} what-ifs per cycle. Reason from the reports instead.`);
  if (!step.expect || step.expect.length < 15) throw new Error('whatif: "expect" must say what you think will change.');
  const fought = loadBattles(id).find((b) => b.id === step.battle);
  if (!fought) throw new Error(`No battle ${step.battle}.`);
  const side = fought.seats[0] === seat ? 0 : fought.seats[1] === seat ? 1 : null;
  if (side === null) throw new Error('That was not your battle.');
  const input = structuredClone(fought.input);
  const mine = input.sides[side];
  let change = '';
  if (step.drop) {
    if (!mine.powers.includes(step.drop)) throw new Error(`You did not have ${step.drop}.`);
    mine.powers = mine.powers.filter((p) => p !== step.drop);
    change = `without ${step.drop}`;
  } else if (step.add) {
    if (!POWERS[step.add]) throw new Error(`No powerup ${step.add}.`);
    mine.powers.push(step.add);
    change = `with ${step.add}`;
  } else if (step.swap) {
    const [out, into] = step.swap;
    const at = mine.units.findIndex((u) => specKey(u) === out);
    if (at < 0) throw new Error(`${out} was not in that battle.`);
    const [race, cls] = into.split('/') as [UnitSpec['race'], UnitSpec['cls']];
    mine.units[at] = { race, cls };
    const clash = mine.units.find((u, i) => i !== at && clashes(u, mine.units[at]!));
    if (clash) throw new Error(`${into} may not share a party with ${specKey(clash)}.`);
    change = `${out} replaced by ${into}`;
  } else throw new Error('whatif needs drop, add or swap.');
  const report = analyse(input);
  const brief = (r: { winner: number | null; healthLeft: [number, number] }) => `${r.winner === side ? 'won' : 'lost'} (${r.healthLeft[side]}% against ${r.healthLeft[1 - side]}%)`;
  book.whatIfs.push({ cycle: match.cycle, battle: step.battle, change, expect: step.expect, before: brief(fought.report), after: brief(report) });
  return done(`${step.battle} ${change}: ${brief(fought.report)} became ${brief(report)}.\nThis is ONE battle and the dice fall differently after a change, so weigh the breakdown more than the winner.\n${explain(input, report, labelsFor(fought, seat))}`);
}

export function labelsFor(fought: Fought, seat: Seat): [string, string] {
  return fought.seats.map((s) => (s === null ? 'Guardians' : s === seat ? 'You' : 'Rival')) as [string, string];
}

function resolveIfReady(id: string): boolean {
  const base = loadBase(id);
  const books = { A: loadBook(id, 'A'), B: loadBook(id, 'B') };
  if (!books.A.ended || !books.B.ended || !claimCycle(id, base.cycle)) return false;
  const both = (['A', 'B'] as const).reduce((m, seat) => planned(m, seat, books[seat]), base);
  const { match: next, records, closed } = resolveCycle(both);
  const seatOf = (n: 0 | 1 | null): Seat | null => (n === null ? null : n === 0 ? 'A' : 'B');
  addBattles(id, records.map((r) => ({
    id: r.id, cycle: r.cycle, rift: r.riftId, tier: r.tier,
    seats: [seatOf(r.players[0])!, seatOf(r.players[1])], input: r.input, report: analyse(r.input),
  })));
  for (const seat of ['A', 'B'] as const) {
    const book = books[seat];
    for (const e of book.entries) {
      if (e.kind === 'battle' && e.cycle === base.cycle) e.outcome = [...next.rifts, ...closed].find((r) => r.id === e.rift)?.holder === seatIndex(seat) ? 'won' : 'lost';
    }
    saveBook(id, seat, { ...book, actions: [], ended: false });
  }
  // Last, because this is what the waiting player watches for.
  saveBase(id, next);
  return true;
}

