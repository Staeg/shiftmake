/** The lab's command line. See lab/README.md. */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BattleInput, SideInput } from '../src/engine/battle.ts';
import { MUTATOR_IDS } from '../src/engine/content.ts';
import { newMatch } from '../src/engine/match.ts';
import { POWERS } from '../src/engine/powers.ts';
import { seedFrom } from '../src/engine/rng.ts';
import { analyse, explain } from './attribution.ts';
import { takeStep, type Step } from './play.ts';
import { ROOT, create, loadBase, loadBattles, loadBook, planned, type Seat } from './store.ts';
import { rerun, summarise } from './summary.ts';
import { codex, view } from './view.ts';

const HELP = `node lab/cli.ts <command>
  new <session/match> <seed>        start a match
  view <session/match> <A|B>        everything that player may know
  play <session/match> <A|B>        take steps, given as a JSON list on standard input
  wait <session/match> <A|B>        block until the rival is done (up to 9 minutes)
  codex [words...]                  rules text of classes, races, summons and powerups
  stage <session>                   one staged bout, JSON on standard input (pilot only)
  summary <session>                 what the session's games add up to
  rerun <session or session/match>  fight the recorded battles again with today's numbers`;

const seatOf = (text: string | undefined): Seat => {
  if (text !== 'A' && text !== 'B') throw new Error('Say which player: A or B.');
  return text;
};
const show = (id: string, seat: Seat) => {
  const base = loadBase(id);
  const book = loadBook(id, seat);
  return view(base, planned(base, seat, book), seat, book, loadBattles(id));
};

/** "elf/archer + orc/knight" */
const party = (text: string): SideInput['units'] => text.split('+').map((t) => {
  const [race, cls] = t.trim().split('/');
  return { race, cls } as SideInput['units'][number];
});

interface Bout { question: string; expect: string; a: string; b: string; aPowers?: string[]; bPowers?: string[]; mutator?: string }

/** Staged bouts answer one question each. The guess is on record before the fight, and so is the seed. */
function stage(session: string): string {
  const bouts = JSON.parse(readFileSync(0, 'utf8')) as Bout[];
  mkdirSync(join(ROOT, session), { recursive: true });
  const path = join(ROOT, session, 'staged.jsonl');
  let n = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).length : 0;
  return bouts.map((bout) => {
    if (!bout.question || !bout.expect) throw new Error('A bout needs a question and an expectation.');
    for (const p of [...(bout.aPowers ?? []), ...(bout.bPowers ?? [])]) if (!POWERS[p]) throw new Error(`No powerup ${p}.`);
    if (bout.mutator && !(MUTATOR_IDS as readonly string[]).includes(bout.mutator)) throw new Error(`No mutator ${bout.mutator}.`);
    n++;
    const input: BattleInput = {
      seed: seedFrom(session, 'staged', bout.a, bout.b), mutator: (bout.mutator ?? null) as BattleInput['mutator'],
      sides: [{ units: party(bout.a), powers: bout.aPowers ?? [], boost: 0 }, { units: party(bout.b), powers: bout.bPowers ?? [], boost: 0 }],
    };
    const report = analyse(input);
    appendFileSync(path, `${JSON.stringify({ n, ...bout, input, report })}\n`);
    return `#${n} ${bout.question}\nExpected: ${bout.expect}\n${explain(input, report, ['a', 'b'])}`;
  }).join('\n\n');
}

function wait(id: string, seat: Seat): string {
  const until = Date.now() + 9 * 60_000;
  while (Date.now() < until) {
    if (!loadBook(id, seat).ended) return show(id, seat);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
  }
  return 'Your rival is still planning. Run the wait command again.';
}

const [command, target = '', ...rest] = process.argv.slice(2);
try {
  switch (command) {
    case 'new':
      create(target, newMatch('contest', Number(rest[0] ?? 1), ['A', 'B']));
      console.log(`Started ${target}.`);
      break;
    case 'view': console.log(show(target, seatOf(rest[0]))); break;
    case 'play': {
      const seat = seatOf(rest[0]);
      const steps = JSON.parse(readFileSync(0, 'utf8')) as Step[];
      for (const [i, step] of steps.entries()) {
        try {
          console.log(takeStep(target, seat, step));
        } catch (e) {
          throw new Error(`Step ${i + 1} (${step.do}) refused: ${(e as Error).message} Earlier steps stand, later ones did not run.`);
        }
      }
      break;
    }
    case 'wait': console.log(wait(target, seatOf(rest[0]))); break;
    case 'codex': console.log(codex([target, ...rest].filter(Boolean))); break;
    case 'stage': console.log(stage(target)); break;
    case 'summary': console.log(summarise(target)); break;
    case 'rerun': console.log(rerun(target)); break;
    default: console.log(HELP);
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
