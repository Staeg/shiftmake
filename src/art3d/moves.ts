/** The movement library: pure functions from (style, progress, time) to a pose, so battles can be scrubbed freely. */
import { Quaternion } from 'three';
import { clamp, ease, lerp, span } from '../art/poses.ts';
import { aim, type Pose, type V3 } from './rig.ts';

export type Style3D = 'sword' | 'axe' | 'staff' | 'rusty';

/** When an attack connects, as a share of its scene. */
export const HIT = 0.46;

type Keys = Partial<Pose>;

const base: Pose = {
  hips: [0, -0.05, 0], hipR: [0, 0, 0], torso: [0.08, 0, 0], head: [0, 0, 0], jaw: 0,
  w: [-0.3, -0.1, 0.25], wq: aim([0, 1, 0.3]), two: 0, lg: 0, o: [0.3, -0.25, 0.2], oq: aim([0, 0.2, 1], [1, 0, 0]),
  fl: [0.14, 0.2, 0, 0, 0.15], fr: [-0.16, -0.2, 0, 0, -0.55], charge: 0,
};

interface MoveSet {
  rest: Keys;
  windup: Keys;
  /** Just before contact, contact, and where the blow carries through to. */
  strike: Keys;
  through: Keys;
  hurt: Keys;
  /** Flat on the ground. */
  dead: Keys;
  cheer: Keys;
  /** How the body carries itself: breathing rate, sway, and how heavy its steps are. */
  breath: number;
  sway: number;
  weight: number;
}

const SETS: Record<Style3D, MoveSet> = {
  // Human Knight: square behind the shield, blade cocked at the shoulder.
  sword: {
    breath: 1.7, sway: 0.6, weight: 0.6,
    rest: { hips: [0, -0.07, -0.02], hipR: [0, -0.35, 0], torso: [0.12, -0.2, 0], head: [-0.06, 0.5, 0], w: [-0.36, 0.0, 0.16], wq: aim([-0.25, 0.86, -0.1], [0, 0, 1]), o: [0.2, -0.10, 0.36], oq: aim([0.05, 1, 0.06], [0.88, 0, -0.47]) },
    windup: { hips: [-0.04, -0.13, -0.16], hipR: [-0.05, -0.75, 0.05], torso: [-0.1, -0.55, -0.1], head: [0.05, 1.15, 0.05], w: [-0.36, 0.30, -0.14], wq: aim([-0.05, 0.5, -0.9], [0, 0.9, 0.5]), o: [0.28, 0.02, 0.34], oq: aim([0.1, 1, 0], [0.6, 0, -0.8]), fl: [0.15, 0.3, 0.05, -0.3, 0.1] },
    strike: { hips: [0.06, -0.17, 0.30], hipR: [0.12, 0.35, 0], torso: [0.42, 0.5, 0.05], head: [-0.2, -0.6, 0], w: [-0.02, -0.02, 0.56], wq: aim([0.12, 0.05, 1], [0, 1, 0.1]), o: [0.36, -0.12, 0.05], oq: aim([0.2, 1, 0.1], [0.3, 0.1, -1]), fl: [0.15, 0.52, 0, 0, 0.1], fr: [-0.17, -0.3, 0, 0.75, -0.5] },
    through: { hips: [0.08, -0.22, 0.34], hipR: [0.16, 0.5, 0], torso: [0.55, 0.62, 0.08], head: [-0.4, -0.75, 0], w: [0.18, -0.36, 0.40], wq: aim([0.75, -0.55, 0.45], [0.5, 0.8, 0]), o: [0.38, -0.14, -0.02], oq: aim([0.25, 1, 0.1], [0.2, 0.1, -1]), fl: [0.15, 0.52, 0, 0, 0.1], fr: [-0.17, -0.3, 0, 0.9, -0.5] },
    hurt: { hips: [0, -0.12, -0.2], hipR: [-0.2, -0.3, 0], torso: [-0.35, -0.3, 0.1], head: [-0.45, 0.2, 0.2], w: [-0.42, -0.2, 0.05], wq: aim([-0.7, 0.6, 0.2], [0, 0, 1]), o: [0.3, 0.05, 0.3], oq: aim([0.3, 1, -0.2], [0.8, -0.2, -0.5]), fr: [-0.2, -0.42, 0, 0.3, -0.5] },
    dead: { hips: [0, -0.84, -0.35], hipR: [-1.52, 0.15, 0.1], torso: [-0.06, 0.1, 0.1], head: [0.15, 0.5, 0], w: [-0.55, -0.12, 0.02], wq: aim([-0.6, 0.75, 0.02], [0.75, 0.6, 0]), o: [0.45, -0.3, 0.10], oq: aim([-0.15, 1, 0.05], [1, 0.1, 0]), fl: [0.2, 0.52, 0.03, -1.0, 0.5], fr: [-0.18, 0.34, 0.03, -0.75, -0.5] },
    cheer: { hips: [0, -0.02, 0], hipR: [0, -0.2, 0], torso: [-0.12, -0.1, 0], head: [-0.2, 0.2, 0], w: [-0.26, 0.55, 0.12], wq: aim([0.05, 1, 0.05], [0, 0, 1]), o: [0.34, -0.2, 0.2], oq: aim([0.1, 1, 0], [0.8, 0, -0.4]) },
  },
  // Troll Avenger: hangs over the axe, then throws his whole back into it.
  axe: {
    breath: 1.2, sway: 1.3, weight: 1.5,
    rest: { hips: [0, -0.14, -0.05], hipR: [0.1, -0.35, 0], torso: [0.3, -0.15, 0], head: [-0.35, 0.45, 0], w: [-0.12, -0.42, 0.30], wq: aim([0.55, 0.62, 0.5], [0.3, -0.6, 0.6]), two: 1, lg: 0.42, fl: [0.24, 0.24, 0, 0, 0.3], fr: [-0.26, -0.22, 0, 0, -0.6] },
    windup: { hips: [-0.03, -0.10, -0.18], hipR: [-0.15, -0.6, 0], torso: [-0.35, -0.55, -0.12], head: [0.1, 0.95, 0], jaw: 0.35, w: [-0.18, 0.42, -0.02], wq: aim([-0.15, 0.55, -0.85], [0, 0.85, 0.5]), two: 1, lg: 0.36, fl: [0.26, 0.34, 0.12, -0.3, 0.2], fr: [-0.26, -0.26, 0, 0, -0.6], charge: 0.6 },
    strike: { hips: [0.02, -0.26, 0.30], hipR: [0.3, 0.1, 0], torso: [0.65, 0.15, 0.05], head: [-0.65, -0.1, 0], jaw: 0.65, w: [-0.02, 0.22, 0.50], wq: aim([0.05, 0.63, 0.78], [0, -0.78, 0.63]), two: 1, lg: 0.40, fl: [0.27, 0.52, 0, 0, 0.2], fr: [-0.27, -0.32, 0, 0.7, -0.5], charge: 1 },
    through: { hips: [0.02, -0.38, 0.32], hipR: [0.42, 0.18, 0], torso: [0.85, 0.2, 0.05], head: [-0.9, -0.15, 0], jaw: 0.5, w: [0.04, 0.16, 0.48], wq: aim([0.14, 0.78, 0.62], [0, -0.62, 0.78]), two: 1, lg: 0.40, fl: [0.27, 0.52, 0, 0, 0.2], fr: [-0.27, -0.32, 0, 0.85, -0.5], charge: 0.7 },
    hurt: { hips: [0, -0.16, -0.16], hipR: [-0.1, -0.3, 0.05], torso: [-0.1, -0.35, 0.12], head: [-0.5, 0.3, 0.25], jaw: 0.6, w: [-0.2, -0.35, 0.26], wq: aim([0.6, 0.7, 0.2], [0.3, -0.6, 0.6]), two: 1, lg: 0.42, fl: [0.24, 0.24, 0, 0, 0.3], fr: [-0.3, -0.45, 0, 0.35, -0.6], charge: 0.8 },
    dead: { hips: [0, -0.70, 0.3], hipR: [1.36, 0.1, 0.06], torso: [0.12, 0.05, 0.1], head: [-0.2, 0.9, 0.1], jaw: 0.35, w: [-0.42, 0.34, -0.12], wq: aim([0.3, 0.95, 0.0], [0.95, -0.3, 0]), two: 0, lg: 0.3, o: [0.52, 0.32, -0.1], oq: aim([0.8, 0.2, 0.3], [0, 0, 1]), fl: [0.25, -0.62, 0.0, 1.35, 0.3], fr: [-0.24, -0.58, 0.0, 1.35, -0.3] },
    cheer: { hips: [0, -0.05, 0], hipR: [-0.1, -0.1, 0], torso: [-0.3, -0.05, 0], head: [-0.35, 0.1, 0], jaw: 0.7, w: [-0.05, 0.62, 0.15], wq: aim([0.98, 0.15, 0.1], [0, 0, 1]), two: 1, lg: 0.45, fl: [0.26, 0.12, 0, 0, 0.4], fr: [-0.28, -0.1, 0, 0, -0.5], charge: 0.8 },
  },
  // Goblin Necromancer: leans on the staff; casting lifts him to his toes.
  staff: {
    breath: 2.6, sway: 1.0, weight: 0.35,
    rest: { hips: [0, -0.10, 0], hipR: [0.15, -0.3, 0], torso: [0.3, -0.15, 0], head: [-0.35, 0.4, 0], w: [-0.30, -0.12, 0.38], wq: aim([-0.02, 1, 0.02], [1, 0, 0]), o: [0.30, -0.14, 0.36], oq: aim([-0.4, 0.55, 0.3], [0.7, 0.2, -0.5]), charge: 0.15 },
    windup: { hips: [0, 0.02, -0.08], hipR: [-0.1, -0.4, 0], torso: [-0.25, -0.35, 0], head: [-0.2, 0.7, 0], jaw: 0.3, w: [-0.28, 0.36, 0.22], wq: aim([-0.1, 1, -0.32], [1, 0, 0]), o: [0.26, 0.42, 0.34], oq: aim([-0.5, 0.8, 0.1], [0.6, 0.4, -0.5]), fl: [0.14, 0.2, 0, 0.45, 0.15], fr: [-0.16, -0.2, 0, 0.5, -0.5], charge: 1 },
    strike: { hips: [0, -0.16, 0.16], hipR: [0.2, 0.25, 0], torso: [0.45, 0.35, 0], head: [-0.45, -0.4, 0], jaw: 0.6, w: [-0.10, -0.02, 0.52], wq: aim([0.1, 0.55, 0.85], [1, 0, 0]), o: [0.24, 0.06, 0.52], oq: aim([-0.4, 0.85, 0.15], [0.5, 0.3, -0.7]), fl: [0.15, 0.42, 0, 0, 0.1], fr: [-0.16, -0.26, 0, 0.6, -0.5], charge: 0.8 },
    through: { hips: [0, -0.18, 0.17], hipR: [0.22, 0.3, 0], torso: [0.5, 0.4, 0], head: [-0.5, -0.45, 0], jaw: 0.4, w: [-0.10, -0.08, 0.52], wq: aim([0.1, 0.48, 0.9], [1, 0, 0]), o: [0.28, 0.0, 0.5], oq: aim([-0.4, 0.85, 0.15], [0.5, 0.3, -0.7]), fl: [0.15, 0.42, 0, 0, 0.1], fr: [-0.16, -0.26, 0, 0.6, -0.5], charge: 0.35 },
    hurt: { hips: [0, -0.18, -0.22], hipR: [-0.3, -0.2, 0], torso: [-0.4, -0.3, 0.15], head: [-0.5, 0.3, 0.3], jaw: 0.6, w: [-0.36, -0.05, 0.3], wq: aim([-0.4, 0.9, 0.3], [1, 0, 0]), o: [0.3, 0.2, 0.38], oq: aim([-0.4, 0.75, 0], [0.6, 0.3, -0.5]), fr: [-0.2, -0.44, 0, 0.3, -0.5], charge: 0 },
    dead: { hips: [0, -0.80, -0.3], hipR: [-1.48, 0.3, 0.15], torso: [0.12, 0.1, 0.1], head: [0.25, 0.6, 0.1], jaw: 0.4, w: [-0.5, 0.05, 0.0], wq: aim([-0.35, 0.92, 0.0], [1, 0, 0]), o: [0.44, 0.25, 0.04], oq: aim([0.5, 0.3, 0.6], [0, 0.4, -0.5]), fl: [0.22, 0.44, 0.03, -0.9, 0.6], fr: [-0.2, 0.32, 0.1, -0.5, -0.6], charge: 0 },
    cheer: { hips: [0, -0.04, 0], hipR: [0, -0.1, 0], torso: [-0.2, 0, 0], head: [-0.3, 0.1, 0], jaw: 0.6, w: [-0.3, 0.5, 0.2], wq: aim([-0.15, 1, 0.1], [1, 0, 0]), o: [0.34, 0.5, 0.2], oq: aim([0, 0.8, 0], [0.6, 0.2, -0.5]), charge: 1 },
  },
  // Skeleton: loose, jerky, held together by someone else's will.
  rusty: {
    breath: 0.9, sway: 1.8, weight: 0.3,
    rest: { hips: [0, -0.08, 0], hipR: [0.05, -0.3, 0.04], torso: [0.24, -0.1, 0.08], head: [-0.1, 0.35, -0.16], jaw: 0.12, w: [-0.36, -0.34, 0.22], wq: aim([-0.12, 0.25, 0.95], [0, 1, 0]), o: [0.36, -0.36, 0.22], oq: aim([-0.2, 0.35, 0.8], [0.8, 0, 0.1]), charge: 0.4 },
    windup: { hips: [-0.03, -0.05, -0.14], hipR: [-0.1, -0.7, 0], torso: [-0.2, -0.5, -0.1], head: [0, 1.0, -0.1], jaw: 0.5, w: [-0.34, 0.42, -0.06], wq: aim([0.1, 0.6, -0.85], [0, 0.8, 0.5]), o: [0.3, 0.0, 0.42], oq: aim([-0.3, 0.8, 0.2], [0.7, 0, -0.5]), fl: [0.14, 0.3, 0.08, -0.3, 0.1], charge: 0.8 },
    strike: { hips: [0.05, -0.16, 0.28], hipR: [0.15, 0.4, 0], torso: [0.5, 0.55, 0], head: [-0.3, -0.6, 0], jaw: 0.6, w: [-0.05, 0.08, 0.54], wq: aim([0.12, 0.48, 0.88], [0, -0.88, 0.48]), o: [0.4, -0.2, -0.1], oq: aim([0.2, 0.5, 0.6], [0.8, 0, 0]), fl: [0.15, 0.5, 0, 0, 0.1], fr: [-0.17, -0.3, 0, 0.75, -0.5], charge: 1 },
    through: { hips: [0.07, -0.2, 0.3], hipR: [0.2, 0.6, 0], torso: [0.6, 0.75, 0.05], head: [-0.45, -0.85, 0], jaw: 0.4, w: [0.2, -0.36, 0.38], wq: aim([0.75, 0.1, 0.6], [0, -0.9, 0.2]), o: [0.4, -0.2, -0.15], oq: aim([0.2, 0.5, 0.6], [0.8, 0, 0]), fl: [0.15, 0.5, 0, 0, 0.1], fr: [-0.17, -0.3, 0, 0.85, -0.5], charge: 0.7 },
    hurt: { hips: [0, -0.12, -0.2], hipR: [-0.2, -0.4, 0.1], torso: [-0.45, -0.5, 0.25], head: [-0.5, 0.1, 0.5], jaw: 0.7, w: [-0.45, -0.2, 0.1], wq: aim([-0.7, 0.4, 0.5], [0, 1, 0]), o: [0.45, 0.1, 0.2], oq: aim([0.3, 0.6, 0.4], [0.8, 0, 0]), fr: [-0.2, -0.42, 0, 0.3, -0.5], charge: 0.2 },
    dead: { hips: [0, -0.88, -0.2], hipR: [-1.5, 0.4, 0.3], torso: [0.2, 0.3, 0.5], head: [0.5, 0.9, 0.7], jaw: 0.8, w: [-0.6, 0.1, -0.05], wq: aim([-0.7, 0.7, 0], [0.7, 0.7, 0]), o: [0.5, -0.1, -0.05], oq: aim([0.5, 0.6, 0.1], [0, 0, 1]), fl: [0.35, 0.4, 0, -1.2, 0.9], fr: [-0.3, 0.2, 0, -1.2, -0.9], charge: 0 },
    cheer: { hips: [0, -0.03, 0], torso: [-0.2, 0, 0.1], head: [-0.4, 0.1, 0.2], jaw: 0.8, w: [-0.3, 0.52, 0.1], wq: aim([-0.1, 1, 0.1], [0, 0, 1]), charge: 1 },
  },
};

// Every move starts from the resting stance, so unspecified parts stay put.
for (const set of Object.values(SETS)) {
  set.rest = { ...base, ...set.rest };
  for (const key of ['windup', 'strike', 'through', 'hurt', 'dead', 'cheer'] as const) set[key] = { ...set.rest, ...set[key] };
}

export const weightOf = (style: Style3D) => SETS[style].weight;

const mixV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mixN = (a: number[], b: number[], t: number) => a.map((v, i) => lerp(v, b[i]!, t));

export function blend(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  // Parts overlap instead of moving in lockstep: hips lead, then torso, then weapon.
  const lead = clamp(t * 1.12);
  const late = clamp((t - 0.06) / 0.94);
  return {
    hips: mixV(a.hips, b.hips, lead), hipR: mixV(a.hipR, b.hipR, lead), torso: mixV(a.torso, b.torso, t), head: mixV(a.head, b.head, t), jaw: lerp(a.jaw, b.jaw, t),
    w: mixV(a.w, b.w, late), wq: new Quaternion().slerpQuaternions(a.wq, b.wq, late), two: lerp(a.two, b.two, t), lg: lerp(a.lg, b.lg, t),
    o: mixV(a.o, b.o, late), oq: new Quaternion().slerpQuaternions(a.oq, b.oq, late),
    fl: mixN(a.fl, b.fl, lead), fr: mixN(a.fr, b.fr, lead), charge: lerp(a.charge, b.charge, t),
  };
}

const full = (k: Keys) => k as Pose;

/** Breathing and small shifts of weight. `phase` keeps a crowd out of step. */
export function idle(style: Style3D, seconds: number, phase = 0): Pose {
  const { rest, breath, sway } = SETS[style];
  const r = full(rest);
  const b = Math.sin(seconds * breath + phase);
  const s = Math.sin(seconds * breath * 0.43 + phase * 2.3) * sway;
  const twitch = style === 'rusty' || style === 'staff' ? Math.max(0, Math.sin(seconds * 1.9 + phase * 5) - 0.93) * 6 : 0;
  return {
    ...r,
    hips: [r.hips[0] + s * 0.014, r.hips[1] + b * 0.008, r.hips[2]],
    hipR: [r.hipR[0], r.hipR[1] + s * 0.02, r.hipR[2] + s * 0.012],
    torso: [r.torso[0] - b * 0.035, r.torso[1] + s * 0.03, r.torso[2] - s * 0.015],
    head: [r.head[0] + b * 0.02 + twitch * 0.1, r.head[1] + Math.sin(seconds * 0.6 + phase) * 0.12, r.head[2] + twitch * 0.22],
    w: [r.w[0], r.w[1] + b * 0.012, r.w[2]],
    o: [r.o[0], r.o[1] + Math.sin(seconds * breath + phase - 0.5) * 0.014, r.o[2]],
    charge: r.charge * (0.8 + 0.2 * Math.sin(seconds * 3.1 + phase)),
  };
}

/** Time stands still for a moment when a blow lands. Returns progress with that freeze built in. */
export function hitstop(p: number, hold: number): number {
  if (p <= HIT) return p;
  const end = HIT + hold;
  const crawl = HIT + (p - HIT) * 0.08;
  if (p < end) return crawl;
  const from = HIT + hold * 0.08;
  return from + ((p - end) / (1 - end)) * (1 - from);
}

export interface Travel {
  /** Share of the way to the target, 0 to 1. */
  out: number;
  /** Height off the ground. */
  hop: number;
}

const back = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

export function travel(style: Style3D, p: number): Travel {
  const heavy = SETS[style].weight;
  const go = clamp((p - 0.05) / 0.31);
  const home = clamp((p - 0.66) / 0.3);
  // Slow to start, fast into contact.
  const out = go ** 2 * (3 - 2 * go);
  const ret = ease(home);
  return { out: out * (1 - ret), hop: Math.sin(Math.PI * clamp((p - 0.7) / 0.22)) * (0.3 / (1 + heavy)) * (ret > 0 ? 1 : 0) };
}

/** `far` is 0 when attacking from where they stand, 1 when they have to run there. */
export function attack(style: Style3D, p: number, seconds: number, phase: number, far: number): Pose {
  const set = SETS[style];
  const start = idle(style, seconds, phase);
  let pose = blend(start, full(set.windup), span(p, 0.08, 0.3));
  // The strike accelerates: most of the arc happens in the last few frames.
  const t = clamp((p - 0.36) / (HIT - 0.36));
  pose = blend(pose, full(set.strike), t * t * (1.6 - 0.6 * t));
  pose = blend(pose, full(set.through), clamp(back(clamp((p - HIT) / 0.12))));
  pose = blend(pose, start, span(p, 0.66, 0.96));
  if (far) {
    const run = Math.sin(Math.PI * clamp((p - 0.04) / 0.34)) * far;
    const retreat = Math.sin(Math.PI * clamp((p - 0.66) / 0.3)) * far;
    if (run > 0) pose = stride(pose, p * (set.weight > 1 ? 40 : 58), run, 1);
    if (retreat > 0) pose = stride(pose, p * 46, retreat * 0.7, -1);
  }
  return pose;
}

function stride(pose: Pose, angle: number, amount: number, dir: number): Pose {
  const leg = (a: number) => {
    const s = Math.sin(a);
    const c = Math.cos(a);
    return [s * 0.42 * dir, Math.max(0, c) * 0.24, s > 0 ? -0.35 * s : -0.9 * s];
  };
  const l = leg(angle);
  const r = leg(angle + Math.PI);
  const foot = (f: number[], [z, lift, pitch]: number[]) => [f[0]!, lerp(f[1]!, z!, amount), lerp(f[2]!, lift!, amount), lerp(f[3]!, pitch!, amount), lerp(f[4]!, 0, amount)];
  return {
    ...pose, fl: foot(pose.fl, l), fr: foot(pose.fr, r),
    hips: [pose.hips[0], pose.hips[1] - 0.05 * amount + Math.abs(Math.sin(angle)) * 0.05 * amount, pose.hips[2]],
    torso: [pose.torso[0] + 0.28 * amount * dir, pose.torso[1], pose.torso[2] + Math.sin(angle) * 0.05 * amount],
  };
}

/** `p` runs from the moment of impact, `force` from 0 to about 1.4. */
export function flinch(style: Style3D, p: number, seconds: number, phase: number, force: number): Pose {
  const { hurt, weight } = SETS[style];
  const snap = clamp(p / 0.07);
  const hit = snap * (2 - snap) * (1 - span(p, 0.22 + 0.1 * weight, 0.8));
  const pose = blend(idle(style, seconds, phase), full(hurt), clamp(hit * (0.35 + 0.65 * force)));
  const shiver = Math.sin(p * 90) * 0.03 * hit * clamp(1 - p * 4) * force;
  return { ...pose, torso: [pose.torso[0] + shiver, pose.torso[1], pose.torso[2] + shiver] };
}

export function dodge(style: Style3D, p: number, seconds: number, phase: number): Pose {
  const t = span(p, 0, 0.16) * (1 - span(p, 0.5, 0.9));
  const rest = idle(style, seconds, phase);
  return blend(rest, { ...rest, hips: [0.22, -0.3, -0.25], torso: [0.3, -0.4, -0.5], head: [-0.2, 0.5, 0.3], fl: [0.35, 0, 0, 0, 0.3], fr: [-0.2, -0.45, 0, 0.5, -0.5] }, t);
}

export function cheer(style: Style3D, seconds: number, phase: number): Pose {
  const t = 0.88 + 0.12 * Math.sin(seconds * 3.2 + phase);
  return blend(idle(style, seconds, phase), full(SETS[style].cheer), t);
}

/** Buckles at the knees, then goes down hard. Heavy bodies fall forward, light ones are thrown. */
export function fall(style: Style3D, p: number, seconds = 0, phase = 0): Pose {
  const set = SETS[style];
  const hurt = full(set.hurt);
  const dead = full(set.dead);
  const heavy = set.weight > 1;
  const knees: Pose = {
    ...hurt, hips: [0, -0.46, heavy ? 0.05 : -0.1], hipR: [heavy ? 0.25 : -0.35, hurt.hipR[1], 0.08], torso: [heavy ? 0.6 : -0.2, -0.2, 0.15], head: [heavy ? 0.3 : -0.2, 0.2, 0.3],
    fl: [hurt.fl[0]!, heavy ? -0.1 : 0.32, 0, heavy ? 0.9 : 0, 0.2], fr: [hurt.fr[0]!, -0.38, 0, 0.9, -0.4],
  };
  let pose = blend(idle(style, seconds, phase), hurt, clamp(p / 0.06));
  pose = blend(pose, knees, span(p, 0.10, heavy ? 0.45 : 0.3));
  const drop = clamp((p - (heavy ? 0.42 : 0.24)) / (heavy ? 0.26 : 0.22));
  pose = blend(pose, dead, drop * drop);
  // One dull bounce.
  const bounce = Math.sin(Math.PI * clamp((p - (heavy ? 0.68 : 0.46)) / 0.12)) * (heavy ? 0.035 : 0.06);
  return { ...pose, hips: [pose.hips[0], pose.hips[1] + bounce, pose.hips[2]] };
}

/** Summons drag themselves up out of the ground. */
export function rise(style: Style3D, p: number, seconds: number, phase: number): { pose: Pose; sink: number } {
  const set = SETS[style];
  const claw: Pose = { ...full(set.rest), hips: [0, -0.4, 0], torso: [0.8, 0, 0.2], head: [-0.8, 0, 0], jaw: 0.7, w: [-0.35, 0.3, 0.4], o: [0.35, 0.35, 0.45], fr: [-0.18, -0.4, 0, 0.9, -0.3], charge: 1 };
  return { pose: blend(claw, idle(style, seconds, phase), span(p, 0.5, 0.95)), sink: 1 - span(p, 0, 0.6) };
}
