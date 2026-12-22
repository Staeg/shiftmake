/** Animations as pure functions: (puppet, progress) -> pose. No state, so battles can be scrubbed freely. */
import { weaponOf, type Pose, type PuppetSpec } from './puppet.ts';

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);
/** Progress through the window [from, to], eased. */
export const span = (p: number, from: number, to: number) => ease(clamp((p - from) / (to - from)));

/** The moment in an attack when it connects. */
export const IMPACT = 0.46;

type Keys = Partial<Omit<Pose, 'eyes'>> & { eyes?: Pose['eyes'] };

function rest(spec: PuppetSpec): Pose {
  const base: Pose = {
    x: 0, y: 0, rot: 0, lean: 0.04, head: 0, front: [0.35, 0.7], back: [-0.15, 0.4], legs: [0.18, -0.2],
    weapon: 1.2, charge: 0, squash: 0, eyes: 'open',
  };
  switch (weaponOf(spec)) {
    case 'spear':
    case 'fork': return { ...base, front: [0.1, 1.1], weapon: 0.95 };
    case 'sword': return { ...base, front: [0.2, 1], weapon: 0.9 };
    case 'greatsword': return { ...base, front: [0.4, 0.9], back: [0.75, 0.8], weapon: 1.1 };
    case 'axe': return { ...base, front: [0.3, 0.9], back: [0.6, 0.9], weapon: 1.25 };
    case 'hatchet': return { ...base, front: [0.3, 1.1], weapon: 1.1 };
    case 'bow': return { ...base, front: [0.75, 0.5], back: [0.3, 0.9], weapon: 0.15 };
    case 'staff': return { ...base, front: [0.55, 0.8], back: [0, 0.5], weapon: 1.5 };
    case 'claws': return { ...base, front: [0, 0], back: [0, 0], legs: [0.1, -0.1], lean: 0, weapon: 0 };
  }
}

function blend(a: Pose, b: Keys, t: number): Pose {
  const n = (key: 'x' | 'y' | 'rot' | 'lean' | 'head' | 'weapon' | 'charge' | 'squash') => lerp(a[key], b[key] ?? a[key], t);
  const pair = (key: 'front' | 'back' | 'legs'): [number, number] => {
    const to = b[key] ?? a[key];
    return [lerp(a[key][0], to[0], t), lerp(a[key][1], to[1], t)];
  };
  return {
    x: n('x'), y: n('y'), rot: n('rot'), lean: n('lean'), head: n('head'), weapon: n('weapon'), charge: n('charge'), squash: n('squash'),
    front: pair('front'), back: pair('back'), legs: pair('legs'), eyes: t > 0.5 ? b.eyes ?? a.eyes : a.eyes,
  };
}

/** Breathing. `phase` keeps a crowd from moving in lockstep. */
export function idle(spec: PuppetSpec, seconds: number, phase = 0): Pose {
  const pose = rest(spec);
  const breath = Math.sin(seconds * 2.1 + phase);
  pose.squash = breath * 0.012;
  pose.head += Math.sin(seconds * 1.3 + phase * 2) * 0.04;
  pose.front = [pose.front[0] + breath * 0.04, pose.front[1]];
  pose.weapon += breath * 0.03;
  if ((seconds * 0.37 + phase) % 1 > 0.97) pose.eyes = 'shut';
  return pose;
}

interface Swing {
  windup: Keys;
  strike: Keys;
}

const SWINGS: Record<ReturnType<typeof weaponOf>, Swing> = {
  // Pull the spear back level, then drive it straight in.
  spear: {
    windup: { lean: -0.2, front: [-0.75, 1.9], weapon: 0.02, legs: [0.5, -0.35] },
    strike: { lean: 0.38, front: [1.25, 0.3], weapon: 0, legs: [0.75, -0.65], back: [-0.7, 0.3] },
  },
  fork: {
    windup: { lean: -0.25, front: [-0.6, 1.9], weapon: 0.1, legs: [0.5, -0.35] },
    strike: { lean: 0.42, front: [1.2, 0.3], weapon: -0.05, legs: [0.7, -0.6] },
  },
  sword: {
    windup: { lean: -0.2, front: [2.3, 0.7], weapon: 2.3, legs: [0.4, -0.3] },
    strike: { lean: 0.35, front: [0.9, 0.25], weapon: -0.55, legs: [0.7, -0.6] },
  },
  greatsword: {
    windup: { lean: -0.3, front: [2.6, 0.5], back: [2.5, 0.7], weapon: 2.7, legs: [0.4, -0.4] },
    strike: { lean: 0.5, front: [0.8, 0.2], back: [0.95, 0.3], weapon: -0.6, legs: [0.8, -0.7] },
  },
  axe: {
    windup: { lean: -0.35, front: [2.7, 0.4], back: [2.6, 0.6], weapon: 2.6, legs: [0.4, -0.4] },
    strike: { lean: 0.6, front: [0.7, 0.2], back: [0.9, 0.3], weapon: -0.7, legs: [0.8, -0.7] },
  },
  hatchet: {
    windup: { lean: -0.2, front: [2.7, 0.7], weapon: 2.4, legs: [0.4, -0.3] },
    strike: { lean: 0.4, front: [1, 0.2], weapon: -0.5, legs: [0.7, -0.6] },
  },
  bow: {
    windup: { lean: -0.1, front: [1.5, 0.06], back: [1.05, 1.1], weapon: 0, charge: 1, legs: [0.4, -0.4] },
    strike: { lean: -0.05, front: [1.5, 0.06], back: [0.2, 1.7], weapon: 0, charge: 0, legs: [0.4, -0.4] },
  },
  staff: {
    windup: { lean: -0.15, front: [2, 0.5], back: [1.7, 0.6], weapon: 1.7, charge: 1, y: -5 },
    strike: { lean: 0.25, front: [1.35, 0.2], back: [1.5, 0.2], weapon: 0.35, charge: 0.4, legs: [0.5, -0.4] },
  },
  claws: {
    windup: { lean: 0.32, head: 0.2, front: [1.3, 0], back: [2.2, 0], charge: 1, legs: [-0.3, 0.3], y: -4 },
    strike: { lean: -0.2, head: -0.25, front: [0.7, 0], back: [0.8, 0], charge: 0.1, legs: [0.6, -0.5] },
  },
};

/** `reach` is how far to charge before striking; 0 for ranged attackers. */
export function attack(spec: PuppetSpec, p: number, seconds: number, phase: number, reach: number): Pose {
  const base = idle(spec, seconds, phase);
  const { windup, strike } = SWINGS[weaponOf(spec)];
  let pose = blend(base, windup, span(p, 0, 0.3));
  pose = blend(pose, strike, span(p, 0.34, IMPACT));
  pose = blend(pose, base, span(p, 0.62, 0.95));
  const out = span(p, 0.05, 0.4);
  const home = span(p, 0.62, 0.98);
  pose.x += reach * (out - home);
  if (reach) {
    // Hop there and back, legs scissoring.
    const stride = Math.max(Math.sin(Math.PI * clamp(p / 0.4)), Math.sin(Math.PI * clamp((p - 0.62) / 0.36)));
    pose.y -= stride * 12;
    if (p < 0.34 || p > 0.7) pose.legs = [Math.sin(p * 60) * 0.7 * stride + pose.legs[0] * (1 - stride), -Math.sin(p * 60) * 0.7 * stride + pose.legs[1] * (1 - stride)];
  }
  return pose;
}

/** Knocked back, eyes shut. `p` runs from the moment of impact. */
export function flinch(spec: PuppetSpec, p: number, seconds: number, phase: number, force: number): Pose {
  const base = idle(spec, seconds, phase);
  const hit = span(p, 0, 0.12) * (1 - span(p, 0.3, 0.8));
  const pose = blend(base, { x: -14 * force, lean: -0.42, head: -0.35, front: [-0.5, 0.9], back: [-0.9, 0.5], legs: [0.45, -0.1], eyes: 'shut' }, hit);
  pose.x += Math.sin(p * 50) * 2.4 * hit;
  return pose;
}

export function dodge(spec: PuppetSpec, p: number, seconds: number, phase: number): Pose {
  const t = span(p, 0, 0.2) * (1 - span(p, 0.5, 0.9));
  return blend(idle(spec, seconds, phase), { x: -26, y: -20, lean: 0.4, legs: [-0.8, 0.8], eyes: 'wide' }, t);
}

export function cheer(spec: PuppetSpec, seconds: number, phase: number): Pose {
  const hop = Math.abs(Math.sin(seconds * 5 + phase));
  return blend(idle(spec, seconds, phase), { y: -9 * hop, front: [2.5, 0.4], back: [2.3, 0.4], weapon: 1.5 }, 0.9);
}

/** Topples backwards and stays down. */
export function fall(spec: PuppetSpec, p: number): Pose {
  const t = span(p, 0, 0.5);
  const bounce = Math.sin(clamp((p - 0.5) / 0.3) * Math.PI) * 4;
  if (weaponOf(spec) === 'claws') {
    // Beasts and rock giants roll onto their backs, feet in the air.
    const height = spec.bear ? 62 : spec.cls === 'wolf' ? 34 : 60;
    return blend(rest(spec), { rot: -Math.PI, y: -height - bounce, legs: [0.5, -0.4], front: [0.5, 0], back: [-0.5, 0], head: -0.2 }, t);
  }
  return blend(rest(spec), {
    rot: -1.45, x: -16, y: -5 - bounce, lean: -0.1, head: -0.2, front: [1.8, 0.4], back: [-0.8, 0.3], legs: [0.35, -0.1], weapon: -1.4, eyes: 'shut',
  }, t);
}

/** Arrive with a small bounce. */
export function appear(spec: PuppetSpec, p: number, seconds: number, phase: number): Pose {
  const pose = idle(spec, seconds, phase);
  pose.squash += Math.sin(clamp(p / 0.7) * Math.PI * 2) * 0.18 * (1 - p);
  pose.y -= Math.sin(clamp(p / 0.5) * Math.PI) * 22;
  return pose;
}
