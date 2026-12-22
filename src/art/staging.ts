/**
 * Turns a battle into a schedule: who stands where, and how long each scene takes.
 * A frame depends only on this and the time, so rewinding and scrubbing need no extra work.
 */
import type { BattleEvent, BattleReplay, Scene, Snap } from '../engine/battle.ts';
import type { StatIconId } from './icons.ts';
import { IMPACT, clamp } from './time.ts';

interface Spot {
  x: number;
  y: number;
}

/** Slot positions as fractions of the stage, for the left side. The right side mirrors them. */
const UNIT_SPOTS: Spot[][] = [
  [],
  [{ x: 0.25, y: 0.74 }],
  [{ x: 0.27, y: 0.62 }, { x: 0.14, y: 0.84 }],
  [{ x: 0.27, y: 0.56 }, { x: 0.12, y: 0.72 }, { x: 0.27, y: 0.88 }],
  [{ x: 0.27, y: 0.54 }, { x: 0.12, y: 0.61 }, { x: 0.27, y: 0.84 }, { x: 0.12, y: 0.91 }],
];
/** Summons fill in ahead of the party, then around it. */
const SUMMON_SPOTS: Spot[] = [
  { x: 0.37, y: 0.68 }, { x: 0.375, y: 0.93 }, { x: 0.455, y: 0.8 }, { x: 0.45, y: 0.56 },
  { x: 0.365, y: 0.47 }, { x: 0.045, y: 0.76 }, { x: 0.2, y: 0.74 }, { x: 0.455, y: 0.95 }, { x: 0.19, y: 0.47 },
];

/** Where a party on the left stands. Melee Units take the forward places. */
export function unitPlaces(melee: boolean[]): Spot[] {
  const layout = UNIT_SPOTS[melee.length] ?? UNIT_SPOTS[4]!;
  const places = [...layout].sort((a, b) => b.x - a.x);
  const out: Spot[] = [];
  [...melee.keys()].sort((a, b) => Number(melee[b]) - Number(melee[a])).forEach((i, place) => (out[i] = places[place] ?? layout[0]!));
  return out;
}

export interface Staging {
  replay: BattleReplay;
  spots: Spot[];
  /** Summons whose place on the field was later taken by another: scene index when that happens. */
  cleared: (number | undefined)[];
  durations: number[];
  starts: number[];
  total: number;
}

export function afterScene(replay: BattleReplay, index: number): Snap[] {
  return replay.scenes[index + 1]?.before ?? replay.final;
}

function duration(scene: Scene): number {
  const first = scene.events[0]!;
  if (first.k === 'time') return first.beats === 0 ? 1100 : Math.min(1000, 130 + first.beats * 60) + (scene.events.length > 1 ? 650 : 0);
  const attackEvent = scene.events.find((e) => e.k === 'attack');
  const died = scene.events.some((e) => e.k === 'death');
  if (attackEvent) return (attackEvent.k === 'attack' && attackEvent.extra ? 1050 : 1500) + (died ? 600 : 0);
  // A turn with no attack and no effects needs no screen time.
  return scene.events.length > 1 ? 750 : 1;
}

export function stageBattle(replay: BattleReplay): Staging {
  const spots: Spot[] = [];
  const cleared: (number | undefined)[] = [];
  for (const side of [0, 1] as const) {
    const flip = (s: Spot): Spot => (side === 0 ? s : { x: 1 - s.x, y: s.y });
    const units = replay.fighters.filter((f) => f.side === side && !f.summoned);
    const places = unitPlaces(units.map((f) => replay.scenes[0]!.before[f.id]?.style === 'melee'));
    units.forEach((f, i) => (spots[f.id] = flip(places[i]!)));

    const taken: (number | undefined)[] = [];
    replay.scenes.forEach((_, index) => {
      for (const snap of afterScene(replay, index)) {
        const f = replay.fighters[snap.id]!;
        if (f.side !== side || !f.summoned || spots[f.id]) continue;
        const alive = replay.scenes[index]!.before;
        const free = (id: number | undefined) => id === undefined || alive[id]?.alive === false;
        let slot = SUMMON_SPOTS.findIndex((_s, i) => taken[i] === undefined);
        if (slot < 0) slot = SUMMON_SPOTS.findIndex((_s, i) => free(taken[i]));
        if (slot < 0) slot = f.id % SUMMON_SPOTS.length;
        const previous = taken[slot];
        if (previous !== undefined) cleared[previous] = index;
        taken[slot] = f.id;
        spots[f.id] = flip(SUMMON_SPOTS[slot]!);
      }
    });
  }
  const durations = replay.scenes.map((scene) => duration(scene));
  const starts: number[] = [];
  let total = 0;
  for (const d of durations) {
    starts.push(total);
    total += d;
  }
  return { replay, spots, cleared, durations, starts, total };
}

/** The same battle seen from the other side, so the player is always on the left. */
export function mirror(staging: Staging): Staging {
  const other = (side: 0 | 1) => (1 - side) as 0 | 1;
  const { replay } = staging;
  return {
    ...staging,
    spots: staging.spots.map((p) => ({ x: 1 - p.x, y: p.y })),
    replay: { ...replay, fighters: replay.fighters.map((f) => ({ ...f, side: other(f.side) })), winner: replay.winner === null ? null : other(replay.winner) },
  };
}

export function sceneAt(staging: Staging, time: number): { index: number; p: number } {
  const { starts, durations } = staging;
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= time) lo = mid;
    else hi = mid - 1;
  }
  return { index: lo, p: clamp((time - starts[lo]!) / durations[lo]!) };
}

/** When the effects of a scene land. */
export function impactOf(scene: Scene): number {
  if (scene.events.some((e) => e.k === 'attack')) return IMPACT;
  const first = scene.events[0]!;
  return first.k === 'time' && first.beats > 0 ? 0.45 : 0.15;
}

export interface Popup {
  text: string;
  color: string;
  size: number;
  icon?: StatIconId;
  /** Wounds are written larger than everything else. */
  big?: boolean;
}

/** Fold a scene's events into a few short labels per fighter. */
export function popups(events: BattleEvent[]): Map<number, Popup[]> {
  const sums = new Map<number, Map<string, { amt: number; make: (amt: number) => Popup }>>();
  const add = (u: number, key: string, amt: number, make: (amt: number) => Popup) => {
    const own = sums.get(u) ?? new Map();
    const entry = own.get(key);
    if (entry) entry.amt += amt;
    else own.set(key, { amt, make });
    sums.set(u, own);
  };
  const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  for (const e of events) {
    if (e.k === 'attack' && e.dmg > 0) add(e.t, 'hurt', e.dmg, (n) => ({ text: `-${n}`, color: '#ff5a44', size: 25, big: true }));
    if (e.k === 'hurt') add(e.u, 'hurt', e.amt, (n) => ({ text: `-${n}`, color: '#ff5a44', size: 25, big: true }));
    if (e.k === 'heal') add(e.u, 'heal', e.amt, (n) => ({ text: `+${n}`, color: '#7fe08c', size: 21 }));
    if (e.k === 'dodge') add(e.u, 'dodge', 0, () => ({ text: 'Miss', color: '#c4cbdc', size: 19 }));
    if (e.k === 'survive') add(e.u, 'survive', 0, () => ({ text: 'Survives!', color: '#ffb648', size: 17 }));
    if (e.k === 'stack') add(e.u, e.stack, e.amt, (n) => ({ text: `${signed(n)} ${e.stack === 'zeal' ? 'Zeal' : 'Hex'}`, color: e.stack === 'zeal' ? '#ffb648' : '#c98aff', size: 15 }));
    if (e.k === 'stat' && e.stat !== 'readiness') add(e.u, e.stat, e.amt, (n) => ({ text: n ? signed(n) : '', color: n > 0 ? '#8fd0ff' : '#e09a8a', size: 17, icon: e.stat }));
    if (e.k === 'stat' && e.stat === 'readiness' && Math.abs(e.amt) >= 10) add(e.u, e.stat, e.amt, (n) => ({ text: n ? signed(n) : '', color: '#ffd35c', size: 17, icon: e.stat }));
  }
  const out = new Map<number, Popup[]>();
  for (const [u, own] of sums) out.set(u, [...own.values()].map(({ amt, make }) => make(amt)).filter((p) => p.text).slice(0, 5));
  return out;
}
