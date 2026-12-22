/**
 * Draws one frame of a battle. A frame depends only on the replay, the scene
 * and how far through it we are, so rewinding and scrubbing need no extra work.
 */
import type { BattleEvent, BattleReplay, FighterInfo, Scene, Snap } from '../engine/battle.ts';
import type { MutatorId } from '../engine/content.ts';
import { IMPACT, appear, attack, cheer, clamp, dodge, fall, flinch, idle, lerp, span } from './poses.ts';
import { drawStatIcon, type StatIconId } from './icons.ts';
import { INK, bloodColor, drawPuppet, magicColor, puppetHeight, type Pose, type PuppetSpec } from './puppet.ts';

type Ctx = CanvasRenderingContext2D;

export interface View {
  w: number;
  h: number;
}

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

export interface Staging {
  replay: BattleReplay;
  spots: Spot[];
  /** Summons whose place on the field was later taken by another: scene index when that happens. */
  cleared: (number | undefined)[];
  durations: number[];
  starts: number[];
  total: number;
}

export function specOf(f: FighterInfo, snap?: Snap): PuppetSpec {
  return { race: f.race, cls: f.cls, ...(snap?.bear ? { bear: true } : {}) };
}

export function afterScene(replay: BattleReplay, index: number): Snap[] {
  return replay.scenes[index + 1]?.before ?? replay.final;
}

function duration(scene: Scene, heavy: boolean): number {
  const first = scene.events[0]!;
  if (first.k === 'time') return first.beats === 0 ? 1100 : Math.min(1000, 130 + first.beats * 60) + (scene.events.length > 1 ? 650 : 0);
  const attackEvent = scene.events.find((e) => e.k === 'attack');
  const died = scene.events.some((e) => e.k === 'death');
  // Sculpted characters have weight, so their blows take longer.
  if (attackEvent && heavy) return (attackEvent.k === 'attack' && attackEvent.extra ? 1050 : 1500) + (died ? 600 : 0);
  if (attackEvent) return (attackEvent.k === 'attack' && attackEvent.extra ? 780 : 1050) + (died ? 350 : 0);
  // A turn with no attack and no effects needs no screen time.
  return scene.events.length > 1 ? 750 : 1;
}

export function stageBattle(replay: BattleReplay, heavy = false): Staging {
  const spots: Spot[] = [];
  const cleared: (number | undefined)[] = [];
  for (const side of [0, 1] as const) {
    const flip = (s: Spot): Spot => (side === 0 ? s : { x: 1 - s.x, y: s.y });
    const units = replay.fighters.filter((f) => f.side === side && !f.summoned);
    // Melee Units take the forward places (even slots).
    const style = (f: FighterInfo) => (replay.scenes[0]!.before[f.id]?.style === 'melee' ? 0 : 1);
    const layout = UNIT_SPOTS[units.length] ?? UNIT_SPOTS[4]!;
    const places = [...layout].sort((a, b) => b.x - a.x);
    [...units].sort((a, b) => style(a) - style(b)).forEach((f, i) => (spots[f.id] = flip(places[i] ?? layout[0]!)));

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
  const durations = replay.scenes.map((scene) => duration(scene, heavy));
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

// ---- Backdrops ----------------------------------------------------------------

interface Backdrop {
  sky: [string, string];
  far: string;
  near: string;
  ground: string;
  speck: string;
}

const BACKDROPS: Record<MutatorId, Backdrop> = {
  momentum: { sky: ['#8ecbd6', '#e9efc9'], far: '#86b7a6', near: '#5f9a7d', ground: '#8dbb6f', speck: '#a9d084' },
  haze: { sky: ['#a9a5bd', '#dcd3d6'], far: '#9590a9', near: '#7a7893', ground: '#8f93a0', speck: '#a5a9b3' },
  heavyAir: { sky: ['#4d5b85', '#b98fa3'], far: '#5a5f8a', near: '#454a72', ground: '#6b7596', speck: '#7f89a8' },
  corrosion: { sky: ['#9aa648', '#e6dc92'], far: '#7f8c40', near: '#646f38', ground: '#a39c56', speck: '#b8b26c' },
  quakes: { sky: ['#d98658', '#f3d59b'], far: '#b56c4f', near: '#8f4f42', ground: '#c08a5e', speck: '#d3a274' },
  decay: { sky: ['#3b3557', '#8f6a86'], far: '#4b4168', near: '#372f50', ground: '#665a77', speck: '#7a6d8b' },
};

const backdropCache = new Map<string, HTMLCanvasElement>();

function wobble(n: number): number {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
}

export function drawBackdrop(ctx: Ctx, view: View, mutator: MutatorId | null, seed: number): void {
  // A canvas that has just left the page has no size.
  if (!view.w || !view.h) return;
  const key = `${mutator}|${seed % 997}|${view.w}x${view.h}`;
  let cached = backdropCache.get(key);
  if (!cached) {
    cached = document.createElement('canvas');
    // Twice the size, so it stays crisp on dense screens.
    cached.width = view.w * 2;
    cached.height = view.h * 2;
    cached.getContext('2d')!.scale(2, 2);
    paintBackdrop(cached.getContext('2d')!, view, BACKDROPS[mutator ?? 'momentum'], seed % 997);
    if (backdropCache.size > 24) backdropCache.clear();
    backdropCache.set(key, cached);
  }
  ctx.drawImage(cached, 0, 0, view.w, view.h);
}

function paintBackdrop(ctx: Ctx, { w, h }: View, b: Backdrop, seed: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.4);
  sky.addColorStop(0, b.sky[0]);
  sky.addColorStop(1, b.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // The Rift itself: a torn hole in the paper sky.
  const cx = w / 2;
  const cy = h * 0.165;
  const tear = (grow: number) => {
    const path = new Path2D();
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const jag = 0.75 + wobble(seed + (i % 18)) * 0.5;
      const x = cx + Math.cos(a) * (h * 0.062 * jag + grow);
      const y = cy + Math.sin(a) * (h * 0.13 * jag + grow);
      if (i) path.lineTo(x, y);
      else path.moveTo(x, y);
    }
    path.closePath();
    return path;
  };
  ctx.fillStyle = '#fbf8ec';
  ctx.fill(tear(7));
  ctx.fillStyle = '#2b2350';
  ctx.fill(tear(0));
  ctx.save();
  ctx.clip(tear(0));
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = i % 3 ? '#fbe7a8' : '#ff9bb3';
    ctx.beginPath();
    ctx.arc(cx + (wobble(seed + i * 3) - 0.5) * h * 0.24, cy + (wobble(seed + i * 5) - 0.5) * h * 0.4, 0.8 + wobble(i) * 1.6, 0, 7);
    ctx.fill();
  }
  ctx.restore();

  const hills = (base: number, height: number, color: string, salt: number) => {
    const path = new Path2D();
    path.moveTo(-20, h);
    path.lineTo(-20, base);
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * (w + 40) - 20;
      path.quadraticCurveTo(x - w / n / 2, base - height * wobble(seed + salt + i), x, base - height * 0.4 * wobble(seed + salt + i + 50));
    }
    path.lineTo(w + 20, h);
    path.closePath();
    ctx.save();
    ctx.shadowColor = 'rgba(20,16,40,.3)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = -3;
    ctx.fillStyle = color;
    ctx.fill(path);
    ctx.restore();
    ctx.strokeStyle = 'rgba(251,248,236,.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke(path);
  };
  hills(h * 0.31, h * 0.17, b.far, 10);
  hills(h * 0.35, h * 0.1, b.near, 200);
  hills(h * 0.39, h * 0.03, b.ground, 400);
  for (let i = 0; i < 70; i++) {
    const y = h * (0.42 + 0.58 * wobble(seed + i * 7));
    const x = w * wobble(seed + i * 13 + 1);
    const k = 0.5 + ((y / h - 0.4) / 0.6) * 1;
    ctx.fillStyle = b.speck;
    ctx.beginPath();
    ctx.ellipse(x, y, 10 * k, 2.6 * k, 0, 0, 7);
    ctx.fill();
  }
}

// ---- Battle frame -----------------------------------------------------------------

export interface Popup {
  text: string;
  color: string;
  size: number;
  icon?: StatIconId;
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
    if (e.k === 'attack' && e.dmg > 0) add(e.t, 'hurt', e.dmg, (n) => ({ text: `-${n}`, color: '#e23d3d', size: 25 }));
    if (e.k === 'hurt') add(e.u, 'hurt', e.amt, (n) => ({ text: `-${n}`, color: '#e23d3d', size: 25 }));
    if (e.k === 'heal') add(e.u, 'heal', e.amt, (n) => ({ text: `+${n}`, color: '#3f9e52', size: 21 }));
    if (e.k === 'dodge') add(e.u, 'dodge', 0, () => ({ text: 'Miss', color: '#5b6b8c', size: 19 }));
    if (e.k === 'survive') add(e.u, 'survive', 0, () => ({ text: 'Survives!', color: '#c77a12', size: 17 }));
    if (e.k === 'stack') add(e.u, e.stack, e.amt, (n) => ({ text: `${signed(n)} ${e.stack === 'zeal' ? 'Zeal' : 'Hex'}`, color: e.stack === 'zeal' ? '#c77a12' : '#8a43b0', size: 15 }));
    if (e.k === 'stat' && e.stat !== 'readiness') add(e.u, e.stat, e.amt, (n) => ({ text: n ? signed(n) : '', color: n > 0 ? '#2f6fa8' : '#8a4a4a', size: 17, icon: e.stat }));
    if (e.k === 'stat' && e.stat === 'readiness' && Math.abs(e.amt) >= 10) add(e.u, e.stat, e.amt, (n) => ({ text: n ? signed(n) : '', color: '#a97708', size: 17, icon: e.stat }));
  }
  const out = new Map<number, Popup[]>();
  for (const [u, own] of sums) out.set(u, [...own.values()].map(({ amt, make }) => make(amt)).filter((p) => p.text).slice(0, 5));
  return out;
}

export interface FrameOptions {
  mutator: MutatorId | null;
  seed: number;
  seconds: number;
  selected: number | null;
  labels: boolean;
  /** Enlarges characters and text relative to the stage, for tiny battles. */
  zoom?: number;
}

export function unitScale(view: View): number {
  return view.h / 560;
}

export function drawFrame(ctx: Ctx, view: View, staging: Staging, time: number, options: FrameOptions): void {
  const { replay, spots, cleared } = staging;
  const { index, p } = sceneAt(staging, time);
  const scene = replay.scenes[index]!;
  const after = afterScene(replay, index);
  const impact = impactOf(scene);
  const k = unitScale(view) * (options.zoom ?? 1);
  const over = index === replay.scenes.length - 1 && p >= 1;

  drawBackdrop(ctx, view, options.mutator, options.seed);

  const strike = scene.events.find((e): e is Extract<BattleEvent, { k: 'attack' }> => e.k === 'attack');
  const attackerInfo = strike ? replay.fighters[strike.u]! : null;
  const at = (id: number) => ({ x: spots[id]!.x * view.w, y: spots[id]!.y * view.h });
  const depth = (y: number) => k * (0.88 + 0.26 * ((y / view.h - 0.5) / 0.42));

  const hurtBy = new Map<number, number>();
  for (const e of scene.events) {
    if (e.k === 'attack' && e.dmg > 0) hurtBy.set(e.t, (hurtBy.get(e.t) ?? 0) + e.dmg);
    if (e.k === 'hurt') hurtBy.set(e.u, (hurtBy.get(e.u) ?? 0) + e.amt);
  }
  const dodged = new Set(scene.events.filter((e) => e.k === 'dodge').map((e) => e.u));
  const labels = popups(scene.events);

  const present = after.filter((now) => {
    const was = scene.before[now.id];
    if (now.hidden || ((!was || was.hidden) && p < impact)) return false;
    const gone = cleared[now.id];
    return !(gone !== undefined && index >= gone && !now.alive);
  });
  // Paint from back to front, with the attacker on top of its own row.
  const row = (id: number) => (strike?.u === id && strike.style === 'melee' && p > 0.2 && p < 0.8 ? at(strike.t).y + 1 : at(id).y);
  const order = [...present].sort((a, b) => row(a.id) - row(b.id));

  for (const now of order) {
    const f = replay.fighters[now.id]!;
    const was = scene.before[now.id];
    const spot = at(f.id);
    const scale = depth(spot.y);
    const flip = f.side === 1;
    const phase = f.id * 1.7;
    const landed = p >= impact;
    const q = clamp((p - impact) / (1 - impact));
    const spec = specOf(f, landed ? now : was ?? now);
    let pose: Pose;
    let alpha = 1;
    let flash = 0;

    if (was && !was.alive) {
      pose = fall(spec, 1);
      alpha = 0.55;
    } else if (!now.alive && landed) {
      pose = fall(spec, q);
      alpha = 1 - 0.45 * q;
      flash = clamp(1 - q * 5) * 0.8;
    } else if (strike?.u === f.id) {
      let reach = 0;
      if (strike.style === 'melee') {
        const target = at(strike.t);
        const gap = Math.abs(target.x - spot.x) / scale;
        reach = Math.max(0, gap - 62);
      }
      pose = attack(spec, p, options.seconds, phase, reach);
      if (reach) {
        // Close the vertical distance too, so the blow lines up.
        const rise = (at(strike.t).y - spot.y) / scale;
        pose.y += rise * (span(p, 0.05, 0.4) - span(p, 0.62, 0.98));
      }
    } else if (dodged.has(f.id) && landed) {
      pose = dodge(spec, q, options.seconds, phase);
    } else if (hurtBy.has(f.id) && landed) {
      const force = clamp(hurtBy.get(f.id)! / (now.maxHp * 0.18), 0.35, 1.4);
      pose = flinch(spec, q, options.seconds, phase, force);
      flash = clamp(1 - q * 6) * 0.85;
    } else if (!was || was.hidden) {
      pose = appear(spec, q, options.seconds, phase);
      alpha = clamp(q * 5);
    } else if (over && replay.winner === f.side) {
      pose = cheer(spec, options.seconds, phase);
    } else {
      pose = idle(spec, options.seconds, phase);
    }
    if (now.veiled && now.alive) alpha *= 0.6;

    if (options.selected === f.id) ring(ctx, spot.x, spot.y, 30 * scale, '#fbf8ec');
    else if (scene.events[0]!.k === 'turn' && (scene.events[0] as { u: number }).u === f.id && now.alive) ring(ctx, spot.x, spot.y, 28 * scale, '#f2b632');
    const facing = now.charmed ? !flip : flip;
    drawPuppet(ctx, spec, pose, spot.x, spot.y, { flip: facing, scale, alpha, flash });
    if (hurtBy.has(f.id) && landed) droplets(ctx, spot.x, spot.y - puppetHeight(spec) * 0.55 * scale, q, hurtBy.get(f.id)!, f.side === 0 ? -1 : 1, bloodColor(spec), index * 31 + f.id, scale, spot.y);
  }

  if (strike && strike.style !== 'melee' && p > 0.34 && p < IMPACT + 0.12) {
    const from = at(strike.u);
    const to = at(strike.t);
    const a = specOf(attackerInfo!, scene.before[strike.u]);
    const t = specOf(replay.fighters[strike.t]!, scene.before[strike.t]);
    const dir = to.x >= from.x ? 1 : -1;
    const start = { x: from.x + dir * 34 * depth(from.y), y: from.y - puppetHeight(a) * 0.62 * depth(from.y) };
    const end = { x: to.x, y: to.y - puppetHeight(t) * 0.55 * depth(to.y) };
    projectile(ctx, start, end, clamp((p - 0.35) / (IMPACT - 0.35)), p, strike.style, magicColor(a), k);
  }
  if (scene.events.some((e) => e.k === 'hurt' && /Blast|Echo|Mitosis/.test(e.via)) && p >= impact) {
    const q = (p - impact) / (1 - impact);
    for (const e of scene.events) if (e.k === 'hurt' && /Blast|Echo|Mitosis/.test(e.via)) burst(ctx, at(e.u).x, at(e.u).y - 36 * k, q, k);
  }

  // Bars and text go on last, so no puppet ever covers them.
  for (const now of order) {
    const was = scene.before[now.id];
    const spot = at(now.id);
    const f = replay.fighters[now.id]!;
    const fade = now.alive ? 1 : was?.alive ? 1 - span(p, impact + 0.2, 1) : 0;
    if (fade > 0) bars(ctx, spot.x, spot.y + 9 * k, was ?? now, now, p, impact, scene.events[0]!.k === 'time', f, options.labels, fade, k);
  }
  for (const [id, list] of labels) {
    if (p < impact || !present.some((s) => s.id === id)) continue;
    const spot = at(id);
    const top = spot.y - (puppetHeight(specOf(replay.fighters[id]!, scene.before[id])) + 10) * depth(spot.y);
    list.forEach((label, i) => {
      const q = clamp((p - impact - i * 0.04) / (1 - impact));
      if (q <= 0) return;
      ctx.save();
      ctx.globalAlpha = clamp(q * 8) * (1 - span(q, 0.75, 1));
      const pop = 1 + 0.5 * (1 - span(q, 0, 0.2));
      ctx.font = `700 ${label.size * k * pop}px "Alegreya Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5 * k;
      ctx.strokeStyle = '#fbf8ec';
      const y = Math.max(20 * k, top) - q * 14 * k - i * 17 * k + (list.length > 1 ? 10 * k : 0);
      const icon = label.icon ? label.size * k * pop : 0;
      const x = spot.x - icon * 0.6;
      ctx.strokeText(label.text, x, y);
      ctx.fillStyle = label.color;
      ctx.fillText(label.text, x, y);
      if (label.icon) drawStatIcon(ctx, label.icon, x + ctx.measureText(label.text).width / 2 + icon * 0.15, y - icon * 0.32, icon);
      ctx.restore();
    });
  }
}

function ring(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.3, 0, 0, 7);
  ctx.stroke();
  ctx.restore();
}

function bars(ctx: Ctx, x: number, y: number, was: Snap, now: Snap, p: number, impact: number, timePasses: boolean, f: FighterInfo, labels: boolean, alpha: number, k: number): void {
  const w = (f.summoned ? 44 : 66) * k;
  const left = x - w / 2;
  const hp = lerp(was.hp, now.hp, span(p, impact, impact + 0.12));
  const trail = lerp(was.hp, now.hp, span(p, impact + 0.2, impact + 0.45));
  const ready = lerp(was.ready, now.ready, timePasses ? p : span(p, 0, 0.5));
  const max = Math.max(was.maxHp, now.maxHp, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(left - 2 * k, y - 2 * k, w + 4 * k, 15 * k, 4 * k);
  ctx.fill();
  ctx.fillStyle = '#4a4f63';
  ctx.fillRect(left, y, w, 6.5 * k);
  ctx.fillRect(left, y + 8 * k, w, 3 * k);
  ctx.fillStyle = '#fbf8ec';
  ctx.fillRect(left, y, (w * clamp(trail / max)), 6.5 * k);
  const share = hp / max;
  ctx.fillStyle = share > 0.5 ? '#6cc05a' : share > 0.25 ? '#efb02e' : '#e5483f';
  ctx.fillRect(left, y, w * clamp(share), 6.5 * k);
  ctx.fillStyle = ready >= 100 ? '#fff0ad' : '#5fb7e6';
  ctx.fillRect(left, y + 8 * k, w * clamp(ready / 100), 3 * k);

  const pips: [string, string][] = [];
  const state = p >= impact ? now : was;
  if (state.zeal) pips.push([`${state.zeal}`, '#e08a1a']);
  if (state.hex) pips.push([`${state.hex}`, '#8a43b0']);
  if (state.taunt) pips.push(['!', '#c8432f']);
  if (state.charmed) pips.push(['?', '#c65bb8']);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  pips.forEach(([text, color], i) => {
    const px = left + w + (9 + i * 15) * k;
    ctx.fillStyle = '#fbf8ec';
    ctx.beginPath();
    ctx.arc(px, y + 5 * k, 8 * k, 0, 7);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, y + 5 * k, 6.6 * k, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${10.5 * k}px "Alegreya Sans", sans-serif`;
    ctx.fillText(text, px, y + 5.6 * k);
  });
  if (labels && !f.summoned) {
    ctx.font = `700 ${12.5 * k}px "Alegreya Sans", sans-serif`;
    ctx.textBaseline = 'top';
    ctx.lineWidth = 3.5 * k;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(251,248,236,.92)';
    ctx.strokeText(f.name, x, y + 15 * k);
    ctx.fillStyle = INK;
    ctx.fillText(f.name, x, y + 15 * k);
  }
  ctx.restore();
}

/** Blood (or bone chips, or stone) thrown away from the blow. */
function droplets(ctx: Ctx, x: number, y: number, q: number, amount: number, dir: number, color: string, seed: number, k: number, floor: number): void {
  const count = Math.min(22, 5 + Math.round(amount * 0.6));
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8 * k;
  for (let i = 0; i < count; i++) {
    const a = wobble(seed + i * 3.1);
    const b = wobble(seed + i * 5.7);
    const t = q * 1.7;
    const vx = dir * (18 + a * 95) - dir * 14 * b;
    const vy = -55 - b * 120;
    const px = x + vx * t * k;
    const py = Math.min(floor + (a - 0.4) * 10 * k, y + (vy * t + 300 * t * t) * k);
    const grounded = py >= floor + (a - 0.4) * 10 * k - 0.01;
    const r = (1.6 + a * 2.6) * k;
    ctx.globalAlpha = 1 - span(q, 0.6, 1);
    ctx.beginPath();
    ctx.ellipse(px, py, grounded ? r * 1.6 : r, grounded ? r * 0.5 : r * 1.25, 0, 0, 7);
    ctx.fill();
    if (!grounded) ctx.stroke();
  }
  ctx.restore();
}

function projectile(ctx: Ctx, from: Spot, to: Spot, t: number, p: number, style: string, magic: string, k: number): void {
  const x = lerp(from.x, to.x, t);
  const arc = style === 'ranged' ? -26 * k * Math.sin(t * Math.PI) : 0;
  const y = lerp(from.y, to.y, t) + arc;
  const spent = span(p, IMPACT, IMPACT + 0.12);
  ctx.save();
  ctx.globalAlpha = 1 - spent;
  if (style === 'ranged') {
    const slope = Math.atan2(to.y - from.y - 26 * k * Math.PI * Math.cos(t * Math.PI), to.x - from.x);
    ctx.translate(x, y);
    ctx.rotate(slope);
    ctx.lineCap = 'round';
    for (const [color, width] of [['#fbf8ec', 6], [INK, 3.6], ['#c9a06a', 1.8]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * k;
      ctx.beginPath();
      ctx.moveTo(-26 * k, 0);
      ctx.lineTo(6 * k, 0);
      ctx.stroke();
    }
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(4 * k, -5 * k);
    ctx.lineTo(15 * k, 0);
    ctx.lineTo(4 * k, 5 * k);
    ctx.fill();
  } else {
    for (let i = 5; i >= 0; i--) {
      const back = clamp(t - i * 0.05);
      ctx.globalAlpha = (1 - spent) * (1 - i / 7);
      const r = (10 - i * 1.2) * k * (1 + spent * 2.2);
      const px = lerp(from.x, to.x, back);
      const py = lerp(from.y, to.y, back) + Math.sin(back * 14) * 4 * k;
      ctx.fillStyle = magic;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, 7);
      ctx.fill();
      if (!i) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8 * k;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, r * 0.45, 0, 7);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function burst(ctx: Ctx, x: number, y: number, q: number, k: number): void {
  if (q > 0.45) return;
  const t = q / 0.45;
  ctx.save();
  ctx.globalAlpha = 1 - t;
  ctx.strokeStyle = '#8fb7ff';
  ctx.lineWidth = 6 * (1 - t) * k + 1;
  ctx.beginPath();
  ctx.arc(x, y, (12 + 34 * t) * k, 0, 7);
  ctx.stroke();
  ctx.restore();
}

/** Which fighter is under this point? Used for tapping Units in a battle. */
export function fighterAt(staging: Staging, view: View, time: number, x: number, y: number): number | null {
  const { index } = sceneAt(staging, time);
  const k = unitScale(view);
  let best: { id: number; y: number } | null = null;
  for (const snap of staging.replay.scenes[index]!.before) {
    if (!snap.alive || snap.hidden) continue;
    const spot = staging.spots[snap.id]!;
    const sx = spot.x * view.w;
    const sy = spot.y * view.h;
    const height = puppetHeight(specOf(staging.replay.fighters[snap.id]!, snap)) * k;
    if (Math.abs(x - sx) < 32 * k && y < sy + 24 * k && y > sy - height && (!best || sy > best.y)) best = { id: snap.id, y: sy };
  }
  return best?.id ?? null;
}
