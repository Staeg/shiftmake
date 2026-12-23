/** How everyone sits at the fire: one seat for all bodies, what each kind of fighter does with its weapon, and ways to pass the time. */
import { clamp, span } from '../art/time.ts';
import { chance } from './fx.ts';
import { blend, type Style3D } from './moves.ts';
import { aim, type Pose } from './rig.ts';

/** Height of a seat, for someone whose hips stand at 0.98. */
export const SEAT = 0.34;

const seat: Pose = {
  hips: [0, -0.5, -0.02], hipR: [-0.02, 0, 0], torso: [0.3, 0, 0], head: [-0.12, 0, 0], jaw: 0,
  w: [-0.24, -0.36, 0.32], wq: aim([0.2, 0.3, 1]), two: 0, lg: 0, o: [0.22, -0.36, 0.33], oq: aim([-0.9, 0.2, 0.3], [0, 1, 0]),
  fl: [0.17, 0.42, 0, 0, 0.25], fr: [-0.18, 0.36, 0, 0, -0.3], charge: 0.15,
};

interface Rest {
  pose: Partial<Pose>;
  /** The free hand can be held out to the fire. */
  free?: boolean;
  /** The left hand works along the weapon between these two places, with a whetstone or a rag. */
  rub?: [number, number];
}

const RESTS: Partial<Record<Style3D, Rest>> = {
  // Shield against the knee, sword point in the dirt.
  sword: { pose: { torso: [0.2, 0.05, 0], w: [-0.3, -0.16, 0.36], wq: aim([0.12, -1, 0.12], [0, 0, 1]), o: [0.36, -0.36, 0.22], oq: aim([0.12, 1, 0.1], [0.5, 0, -0.86]) } },
  spear: { pose: { torso: [0.24, 0, 0], w: [-0.36, -0.12, 0.3], wq: aim([0.06, 1, -0.24]), o: [0.36, -0.36, 0.22], oq: aim([0.12, 1, 0.1], [0.5, 0, -0.86]) } },
  fork: { pose: { torso: [0.42, 0, 0], head: [-0.25, 0, 0], w: [-0.34, -0.14, 0.32], wq: aim([0.05, 1, -0.36]) }, free: true },
  axe: { pose: { torso: [0.42, 0, 0], head: [-0.3, 0, 0], w: [-0.3, -0.3, 0.34], wq: aim([0.94, 0.28, 0.12], [0, 0.4, 1]), two: 1, lg: 0.45, fl: [0.26, 0.42, 0, 0, 0.35], fr: [-0.27, 0.38, 0, 0, -0.4] }, rub: [0.3, 0.58] },
  greatsword: { pose: { torso: [0.2, 0, 0], head: [-0.06, 0, 0], w: [-0.02, -0.12, 0.42], wq: aim([0.02, -1, 0.02], [1, 0, 0]), two: 1, lg: -0.13, fl: [0.24, 0.42, 0, 0, 0.35], fr: [-0.25, 0.4, 0, 0, -0.35] } },
  hatchet: { pose: { torso: [0.46, 0, 0], head: [-0.4, 0, 0], w: [-0.26, -0.3, 0.34], wq: aim([0.45, -0.5, 0.75], [0, 1, 0.4]), o: [0.26, -0.3, 0.34], oq: aim([-0.45, -0.5, 0.75], [0, 1, 0.4]), fl: [0.27, 0.4, 0, 0, 0.4], fr: [-0.28, 0.36, 0, 0, -0.45] } },
  bow: { pose: { torso: [0.24, 0, 0], o: [0.36, -0.2, 0.3], oq: aim([0.12, 1, -0.22], [0.5, 0, -0.85]), w: [-0.2, -0.36, 0.34], wq: aim([0.6, 0.2, 0.6]) } },
  crossbow: { pose: { torso: [0.34, 0, 0], head: [-0.05, 0, 0], w: [-0.2, -0.3, 0.32], wq: aim([0.86, 0.36, 0.34], [0, 0.3, 1]), two: 1, lg: 0.26 }, rub: [0.14, 0.34] },
  staff: { pose: { torso: [0.3, 0, 0], head: [-0.18, 0, 0], w: [-0.34, -0.12, 0.3], wq: aim([0.04, 1, -0.26]), charge: 0.35 }, free: true },
  rusty: { pose: { torso: [0.5, 0, 0.08], head: [0.1, 0, -0.14], jaw: 0.1, w: [-0.24, -0.34, 0.34], wq: aim([0.3, -0.4, 0.85], [0, 1, 0]) } },
};

const restOf = (style: Style3D): Rest => RESTS[style] ?? { pose: {}, free: true };
/** How long everyone keeps at one thing, in seconds. */
const SPELL = 8;

/** Sitting by the fire. `phase` decides who does what when. */
export function sit(style: Style3D, seconds: number, phase: number): Pose {
  const { pose, free, rub } = restOf(style);
  const breath = Math.sin(seconds * 1.25 + phase);
  const sway = Math.sin(seconds * 0.43 + phase * 2.3);
  const p: Pose = { ...seat, ...pose };
  const own = seconds + phase * 3.1;
  const turn = Math.floor(own / SPELL);
  const t = own / SPELL - turn;
  const dice = chance(turn * 7.3 + phase * 13.7);
  // In, and out again before the next thing.
  const on = span(t, 0.02, 0.16) * (1 - span(t, 0.84, 0.98));
  let now: Pose = {
    ...p,
    torso: [p.torso[0] - breath * 0.022, p.torso[1] + sway * 0.05, p.torso[2] + sway * 0.02],
    head: [p.head[0] + breath * 0.012, p.head[1] + Math.sin(seconds * 0.51 + phase) * 0.1, p.head[2] - sway * 0.03],
  };
  if (rub && dice < 0.6) {
    // Long strokes out, quick ones back.
    const s = (own * 0.8) % 1;
    const stroke = s < 0.65 ? span(s, 0, 0.65) : 1 - span(s, 0.65, 1);
    now = { ...now, lg: now.lg + (rub[0] + (rub[1] - rub[0]) * stroke - now.lg) * on, torso: [now.torso[0] + 0.1 * on, now.torso[1] - 0.06 * stroke * on, now.torso[2]], head: [now.head[0] + 0.24 * on, now.head[1] - 0.12 * on, now.head[2]] };
  } else if (free && dice < 0.5) {
    // A palm held out to the heat, turned over now and then.
    const over = Math.sin(own * 1.1);
    const warm: Pose = { ...now, o: [0.14 + 0.02 * Math.sin(own * 2.3), -0.16 + 0.02 * Math.sin(own * 1.7), 0.55], oq: aim([0.1, 0.35 + 0.3 * over, 1], [1, 0.4 * over, 0]), torso: [now.torso[0] + 0.12, now.torso[1] - 0.1, now.torso[2]], head: [now.head[0] - 0.08, now.head[1], now.head[2]] };
    now = blend(now, warm, on);
  } else if (dice < 0.68) {
    // The chin sinks, and jerks back up.
    const nod = (own * 0.31) % 1;
    const sink = span(nod, 0.1, 0.8) * (1 - clamp((nod - 0.86) / 0.05));
    now = { ...now, head: [now.head[0] + (0.2 + 0.42 * sink) * on, now.head[1], now.head[2] + 0.12 * sink * on], torso: [now.torso[0] + 0.1 * sink * on, now.torso[1], now.torso[2]] };
  } else {
    // A few words with a neighbour.
    const side = chance(turn * 3.1 + phase) < 0.5 ? -1 : 1;
    const talk = Math.max(0, Math.sin(own * 7.3) * Math.sin(own * 2.9));
    now = { ...now, head: [now.head[0] - 0.05 * on + talk * 0.05 * on, now.head[1] + side * 0.6 * on, now.head[2] + side * 0.05 * on], torso: [now.torso[0], now.torso[1] + side * 0.16 * on, now.torso[2]], jaw: now.jaw + talk * 0.28 * on };
  }
  return { ...now, charge: now.charge * (0.8 + 0.2 * Math.sin(seconds * 3.1 + phase)) };
}
