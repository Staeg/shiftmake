/** App state: which screen is showing, the current match, saves and online play. */
import { useEffect, useState } from 'preact/hooks';
import { act, newMatch, resolveCycle, veteransFrom, type Action, type BattleRecord, type Match, type Mode, type Veteran, withFourRifts } from '../engine/match.ts';
import { botPlan } from '../engine/bot.ts';
import { Online, joinRoom, newRoom } from '../net/online.ts';
import type { SessionData } from '../net/session.ts';

export const SLOTS = [1, 2, 3] as const;
export type Slot = (typeof SLOTS)[number] | 'online';

export interface AppState {
  screen: 'menu' | 'game' | 'battle';
  match: Match | null;
  slot: Slot | null;
  /** Which player is sitting at this screen. */
  me: 0 | 1;
  online: Online | null;
  battle: BattleRecord | null;
  /** Battles from the cycle that just ended, playing on the board as it was before them. */
  results: { records: BattleRecord[]; before: Match } | null;
  /** Battles whose outcome the player has seen. */
  seen: Set<string>;
  busy: boolean;
  toast: string | null;
}

let state: AppState = {
  screen: 'menu', match: null, slot: null, me: 0, online: null, battle: null, results: null, seen: new Set(), busy: false, toast: null,
};
const listeners = new Set<() => void>();

export function useApp(): AppState {
  const [, bump] = useState(0);
  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
  return state;
}

export function set(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

let toastTimer = 0;
export function toast(text: string): void {
  clearTimeout(toastTimer);
  set({ toast: text });
  toastTimer = window.setTimeout(() => set({ toast: null }), 3200);
}

// ---- Storage ---------------------------------------------------------------

function read<T>(key: string): T | null {
  try {
    const text = localStorage.getItem(`shiftmake2.${key}`);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(`shiftmake2.${key}`);
    else localStorage.setItem(`shiftmake2.${key}`, JSON.stringify(value));
  } catch {
    toast('Your browser is blocking saves, so this game will be lost when you close the page.');
  }
}

export function loadSlot(slot: number): Match | null {
  const match = read<Match>(`slot.${slot}`);
  return match?.version === 1 ? withFourRifts(match) : null;
}

export const savedRoom = () => read<SessionData>('online');
export const savedName = () => read<string>('name') ?? '';
export const saveName = (name: string) => write('name', name);

const MAX_VETERANS = 120;
export const veterans = () => read<Veteran[]>('veterans') ?? [];

function save(): void {
  if (state.slot === 'online') write('online', state.online?.session.data ?? null);
  else if (state.slot && state.match) write(`slot.${state.slot}`, state.match);
}

// ---- Starting and leaving ------------------------------------------------------

export function startMatch(mode: Exclude<Mode, 'online'>, slot: 1 | 2 | 3): void {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  const names = mode === 'contest' ? ['You', 'Rival'] : ['You'];
  set({ match: newMatch(mode, seed, names, mode === 'ladder' ? veterans() : []), slot, me: 0, screen: 'game', results: null, seen: new Set() });
  save();
}

export function continueMatch(slot: 1 | 2 | 3): void {
  const match = loadSlot(slot);
  if (match) set({ match, slot, me: 0, screen: 'game', results: null, seen: new Set(match.archive.map((r) => r.id)) });
}

export function deleteSlot(slot: number): void {
  write(`slot.${slot}`, null);
  set({});
}

export function toMenu(): void {
  save();
  state.online?.close();
  set({ screen: 'menu', match: null, slot: null, online: null, results: null, battle: null });
}

// ---- Online -------------------------------------------------------------------------

function goOnline(data: SessionData): void {
  state.online?.close();
  const online: Online = new Online(data, (records) => {
    // Read now: the new match is set before the records arrive.
    const before = state.match;
    // The first callbacks can arrive before the constructor has returned.
    queueMicrotask(() => {
      if (state.online !== online) return;
      const match = online.session.view;
      set({ match, ...(records?.length && before ? { results: { records, before } } : {}) });
      save();
    });
  });
  const seen = new Set(data.base?.archive.map((r) => r.id) ?? []);
  set({ online, slot: 'online', me: data.role, match: online.session.view, screen: 'game', results: null, seen });
  save();
}

export function hostOnline(name: string): void {
  saveName(name);
  goOnline(newRoom(name));
}

export function joinOnline(code: string, name: string): void {
  saveName(name);
  goOnline(joinRoom(code, name));
}

export function resumeOnline(): void {
  const data = savedRoom();
  if (!data) return;
  const base = data.base && withFourRifts(data.base);
  // A plan made for Rifts that are no longer there has to be made again.
  goOnline(base === data.base ? data : { ...data, base, actions: [], nonce: null });
}

export function forgetOnline(): void {
  write('online', null);
  set({});
}

// ---- Playing --------------------------------------------------------------------------

/** One planning action by the player at this screen. */
export function doAction(action: Action): boolean {
  if (!state.match) return false;
  try {
    if (state.online) {
      state.online.session.plan(action);
    } else {
      set({ match: act(state.match, state.me, action) });
      save();
    }
    return true;
  } catch (error) {
    toast(error instanceof Error ? error.message : 'That is not possible right now.');
    return false;
  }
}

export function endCycle(): void {
  if (state.online) {
    state.online.session.submit();
    return;
  }
  if (!state.match || state.busy) return;
  set({ busy: true });
  // Let the button repaint before the simulations start.
  setTimeout(() => {
    const before = state.match!;
    const planned = before.mode === 'contest' ? botPlan(before, 1) : before;
    const ladder = planned.mode === 'ladder';
    const pool = ladder ? veterans() : [];
    const { match, records } = resolveCycle(planned, pool);
    if (ladder) write('veterans', [...veteransFrom(match, records), ...pool].slice(0, MAX_VETERANS));
    set({ match, results: records.length ? { records, before } : null, busy: false });
    save();
  }, 30);
}

export function markSeen(ids: string[]): void {
  set({ seen: new Set([...state.seen, ...ids]) });
}

/** Move on from the finished cycle's battles, watched or not. */
export function dismissResults(): void {
  markSeen(state.results?.records.map((r) => r.id) ?? []);
  set({ results: null });
}

export function watch(record: BattleRecord): void {
  set({ battle: record, screen: 'battle' });
}

export function leaveBattle(): void {
  if (state.battle) markSeen([state.battle.id]);
  set({ screen: 'game', battle: null });
}

