/** What a session's matches add up to. Describes the games played; it runs no new ones. */
import { CLASS_IDS } from '../src/engine/content.ts';
import { POWERS } from '../src/engine/powers.ts';
import { analyse } from './attribution.ts';
import { loadBase, loadBattles, loadBook, matchesIn, type Entry, type Seat } from './store.ts';

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function summarise(session: string): string {
  const out: string[] = [];
  const entries: (Entry & { match: string; seat: Seat })[] = [];
  const perClass: Record<string, { fights: number; won: number; dealt: number[]; lost: number[] }> = {};
  const perPower: Record<string, { fights: number; silent: number; won: number }> = {};
  for (const id of matchesIn(session)) {
    const base = loadBase(id);
    out.push(`${id}: cycle ${base.cycle}${base.finished ? ', finished' : ''}, A ${base.players[0]!.vp} VP, B ${base.players[1]!.vp} VP`);
    for (const seat of ['A', 'B'] as const) for (const e of loadBook(id, seat).entries) entries.push({ ...e, match: id, seat });
    for (const b of loadBattles(id)) {
      for (const side of [0, 1] as const) {
        if (b.seats[side] === null) continue;
        const won = b.report.winner === side ? 1 : 0;
        b.input.sides[side].units.forEach((u) => {
          const c = (perClass[u.cls] ??= { fights: 0, won: 0, dealt: [], lost: [] });
          // Units come first in the fighter list, in party order.
          const f = b.report.fighters.filter((x) => x.side === side && !x.summoned)[b.input.sides[side].units.indexOf(u)]!;
          c.fights++; c.won += won; c.dealt.push(f.attack + f.effect); c.lost.push(f.lost);
        });
        const names = new Map(b.report.sources.filter((s) => s.side === side).map((s) => [s.name, s]));
        for (const p of b.input.sides[side].powers) {
          const silent = b.report.silent[side].includes(p);
          if (!silent && !names.has(POWERS[p]?.name ?? '')) continue;
          const t = (perPower[p] ??= { fights: 0, silent: 0, won: 0 });
          t.fights++; t.won += won; if (silent) t.silent++;
        }
      }
    }
  }

  const fought = entries.filter((e) => e.kind === 'battle' && e.outcome);
  const hit = (e: Entry) => (e.outcome === 'won' ? 1 : 0);
  out.push('', `Battle predictions: ${fought.length}. Said ${Math.round(mean(fought.map((e) => e.confidence)))}% on average, won ${Math.round(100 * mean(fought.map(hit)))}%. Brier ${mean(fought.map((e) => (e.confidence / 100 - hit(e)) ** 2)).toFixed(2)} (0.25 is guessing).`);
  for (const [lo, hi] of [[1, 34], [35, 54], [55, 74], [75, 99]] as const) {
    const band = fought.filter((e) => e.confidence >= lo && e.confidence <= hi);
    if (band.length) out.push(`  said ${lo}-${hi}%: ${band.filter(hit).length} of ${band.length} won`);
  }
  const probes = entries.filter((e) => e.instead);
  const verdicts = (list: Entry[]) => ['confirmed', 'refuted', 'mixed', 'untested'].map((v) => `${list.filter((e) => e.review?.verdict === v).length} ${v}`).join(', ');
  out.push('', `Hypotheses: ${entries.length}: ${verdicts(entries)}`, `Deliberately worse: ${probes.length}: ${verdicts(probes)} (refuted means it was fine after all)`);

  out.push('', 'Classes in players\' parties (fights, won, average dealt itself, average lost)');
  for (const c of CLASS_IDS) if (perClass[c]) { const p = perClass[c]!; out.push(`  ${c}: ${p.fights}, ${p.won}, ${Math.round(mean(p.dealt))}, ${Math.round(mean(p.lost))}`); }
  out.push('', 'Powerups that could apply (fights, won, did nothing)');
  for (const [p, t] of Object.entries(perPower).sort((a, b) => b[1].fights - a[1].fights)) out.push(`  ${p}: ${t.fights}, ${t.won}, ${t.silent}`);

  out.push('', 'Biggest surprises');
  for (const e of entries.filter((x) => (x.review?.surprise ?? 0) >= 2).sort((a, b) => b.review!.surprise - a.review!.surprise)) {
    out.push(`  [${e.review!.surprise}] ${e.match} ${e.id} ${e.kind} ${e.choice}${e.instead ? ' (deliberately worse)' : ''}: said ${e.confidence}%, ${e.review!.verdict}. ${e.review!.evidence} LESSON: ${e.review!.lesson}`);
  }
  for (const id of matchesIn(session)) for (const seat of ['A', 'B'] as const) {
    const d = loadBook(id, seat).debrief;
    if (d) out.push('', `Debrief ${id} ${seat}`, ...(['surprises', 'questions', 'strongest', 'weakest'] as const).flatMap((k) => d[k].map((t) => `  ${k}: ${t}`)), `  feel: ${d.feel}`);
  }
  return out.join('\n');
}

/** Fight the session's own battles again with today's numbers, to see what a change did to real situations. */
export function rerun(session: string): string {
  const out: string[] = [];
  let flips = 0, total = 0;
  for (const id of session.includes('/') ? [session] : matchesIn(session)) for (const b of loadBattles(id)) {
    total++;
    const now = analyse(b.input);
    const swing = (r: { healthLeft: [number, number] }) => r.healthLeft[0] - r.healthLeft[1];
    const flipped = now.winner !== b.report.winner;
    if (flipped) flips++;
    if (!flipped && Math.abs(swing(now) - swing(b.report)) < 25) continue;
    const party = (side: 0 | 1) => b.input.sides[side].units.map((u) => `${u.race}/${u.cls}`).join(' + ');
    out.push(`${flipped ? 'FLIP ' : '     '}${id} ${b.id}: ${party(0)} against ${party(1)}: ${b.report.healthLeft.join('-')} became ${now.healthLeft.join('-')}`);
  }
  return [`${total} recorded battles, ${flips} changed winner. Shown: flips and swings of 25 points or more.`, ...out].join('\n');
}
