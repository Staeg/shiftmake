/** Files of a lab match. Everything is plain JSON under lab/sessions/<session>/<match>/. */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BattleInput } from '../src/engine/battle.ts';
import { act, type Action, type Match } from '../src/engine/match.ts';
import type { BattleReport } from './attribution.ts';

export const ROOT = process.env.LAB_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), 'sessions');
export type Seat = 'A' | 'B';
export const seatIndex = (seat: Seat): 0 | 1 => (seat === 'A' ? 0 : 1);

export type Verdict = 'confirmed' | 'refuted' | 'mixed' | 'untested';

/** One decision, what was expected of it, and what happened. */
export interface Entry {
  id: string;
  cycle: number;
  kind: 'race' | 'unit' | 'power' | 'battle';
  choice: string;
  options: string[];
  /** Why, and what should be seen if that is right. */
  claim: string;
  /** Percent. For a battle: the chance of holding the Rift when the cycle ends. */
  confidence: number;
  /** Set when the player believes this is NOT the best choice, naming what is. */
  instead?: string;
  /** Battles only. */
  rift?: string;
  outcome?: 'won' | 'lost';
  review?: { cycle: number; verdict: Verdict; evidence: string; surprise: number; lesson: string };
}

export interface WhatIf { cycle: number; battle: string; change: string; expect: string; before: string; after: string }
export interface Debrief { surprises: string[]; questions: string[]; strongest: string[]; weakest: string[]; feel: string }

export interface Seatbook {
  /** Actions taken this cycle, replayed on top of the shared state. */
  actions: Action[];
  ended: boolean;
  entries: Entry[];
  whatIfs: WhatIf[];
  debrief: Debrief | null;
}

export interface Fought {
  id: string;
  cycle: number;
  rift: string;
  tier: number;
  /** Seat on each side of the battle. null is the Guardians. */
  seats: [Seat, Seat | null];
  input: BattleInput;
  report: BattleReport;
}

export const dirOf = (id: string) => join(ROOT, id);
const file = (id: string, name: string) => join(dirOf(id), name);
const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Two agents share these files, so reads and swaps retry if Windows has one locked. */
function patiently<T>(work: () => T): T {
  for (let i = 0; ; i++) {
    try {
      return work();
    } catch (e) {
      if (i >= 40) throw e;
      sleep(25);
    }
  }
}
function save(path: string, data: unknown): void {
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(data, null, 1));
  patiently(() => renameSync(temp, path));
}
const load = <T>(path: string): T => patiently(() => JSON.parse(readFileSync(path, 'utf8')) as T);

export const exists = (id: string) => existsSync(file(id, 'state.json'));
export const loadBase = (id: string) => load<Match>(file(id, 'state.json'));
export const saveBase = (id: string, match: Match) => save(file(id, 'state.json'), match);
export const loadBook = (id: string, seat: Seat) => load<Seatbook>(file(id, `${seat}.json`));
export const saveBook = (id: string, seat: Seat, book: Seatbook) => save(file(id, `${seat}.json`), book);

export function create(id: string, match: Match): void {
  if (exists(id)) throw new Error(`${id} already exists.`);
  mkdirSync(dirOf(id), { recursive: true });
  for (const seat of ['A', 'B'] as const) saveBook(id, seat, { actions: [], ended: false, entries: [], whatIfs: [], debrief: null });
  writeFileSync(file(id, 'battles.jsonl'), '');
  saveBase(id, match);
}

export function loadBattles(id: string): Fought[] {
  return readFileSync(file(id, 'battles.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Fought);
}
export function addBattles(id: string, battles: Fought[]): void {
  appendFileSync(file(id, 'battles.jsonl'), battles.map((b) => `${JSON.stringify(b)}\n`).join(''));
}

/** Only one process may resolve a cycle, even if both players end it together. */
export function claimCycle(id: string, cycle: number): boolean {
  try {
    mkdirSync(file(id, `.resolved-${cycle}`));
    return true;
  } catch {
    return false;
  }
}

/** The match as this seat sees it: the shared state plus its own unrevealed actions. */
export function planned(base: Match, seat: Seat, book: Seatbook): Match {
  return book.actions.reduce((match, action) => act(match, seatIndex(seat), action), base);
}

export function matchesIn(session: string): string[] {
  return readdirSync(join(ROOT, session), { withFileTypes: true }).filter((d) => d.isDirectory() && exists(`${session}/${d.name}`)).map((d) => `${session}/${d.name}`);
}
