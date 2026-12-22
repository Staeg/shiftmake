/** The order of battle: where everyone stands and where it is watched from. Shared by Rifts being planned and the fights in them. */
import * as THREE from 'three';
import { clamp, lerp } from '../art/time.ts';

export interface Body {
  side: 0 | 1;
  /** Place on the field as fractions of it, from `staging.ts`. */
  x: number;
  y: number;
  height: number;
  /** Turns into a Bear at some point, so it needs more room. */
  bear?: boolean;
}

export interface Order {
  spots: THREE.Vector3[];
  /** How far back the camera must stand for the outermost to stay in frame. */
  back: number;
  /** 0 for a few, 1 for a battlefield full of summons. */
  crowd: number;
  /** The picture is taller than wide. */
  upright: boolean;
}

export function arrange(bodies: Body[], aspect: number, fov: number): Order {
  const upright = aspect < 1.1;
  const members = ([0, 1] as const).map((side) => bodies.flatMap((b, i) => (b.side === side ? [i] : [])));
  // Big fights are seen from higher up, with more room between the rows.
  const crowd = clamp((Math.max(...members.map((m) => m.length)) - 2) / 4);
  const deep = lerp(7.5, 10.5, crowd);
  const spots = bodies.map((b) => new THREE.Vector3((b.x - 0.5) * lerp(9.6, 12.5, crowd), 0, (b.y - 0.74) * deep));
  const tallest = (ids: number[]) => [...ids].sort((a, b) => bodies[b]!.height - bodies[a]!.height || a - b);
  members.forEach((ids, side) => {
    // The tall stand behind the short, so a Troll never hides a Goblin.
    const depths = ids.map((id) => spots[id]!.z).sort((a, b) => a - b);
    tallest(ids).forEach((id, i) => { spots[id]!.z = depths[i]!; });
    // And nobody directly behind anyone else.
    const wide = (id: number) => 0.24 * bodies[id]!.height * (1 - 0.35 * crowd);
    const inner = side === 0 ? -1 : 1;
    for (let round = 0; round < 12; round++) {
      for (const a of ids) for (const b of ids) {
        if (a >= b) continue;
        const [p, q] = [spots[a]!, spots[b]!];
        const [left, right] = p.x < q.x || (p.x === q.x && p.z < q.z) ? [p, q] : [q, p];
        const short = wide(a) + wide(b) - (right.x - left.x);
        if (short <= 0) continue;
        left.x -= short / 2;
        right.x += short / 2;
      }
      for (const id of ids) if (spots[id]!.x * inner < 1.15) spots[id]!.x = inner * 1.15;
    }
  });
  if (upright) stack(members.map(tallest), spots);
  const slope = Math.tan((fov * Math.PI) / 360) * aspect;
  let back = 0;
  spots.forEach((s, i) => { back = Math.max(back, (Math.abs(s.x) + (upright ? 0.33 : 0.44) * bodies[i]!.height + (upright ? 0.15 : 0.3) + (bodies[i]!.bear ? 0.5 : 0)) / slope + s.z); });
  return { spots, back, crowd, upright };
}

/** On an upright phone the enemy stands beyond your own side instead of across from it, so everyone can be bigger. */
function stack(members: number[][], spots: THREE.Vector3[]): void {
  let z = 0;
  for (const side of [1, 0]) {
    const ids = members[side]!;
    const cols = ids.length > 4 ? 3 : 2;
    const lean = side === 0 ? -1 : 1;
    ids.forEach((id, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, ids.length - row * cols);
      const col = (i % cols) - (inRow - 1) / 2;
      spots[id]!.set(lean * (cols === 3 ? 0.2 : 0.5) + col * 1.45 + (row % 2 ? 0.3 : 0), 0, z + row * 1.7 + (i % cols) * 0.45);
    });
    z += Math.max(0, Math.ceil(ids.length / cols) - 1) * 1.7 + 0.45 + 3.4;
  }
  const deepest = Math.max(...spots.map((s) => s.z));
  for (const s of spots) s.z -= deepest / 2;
}

/** Halfway between two orders, `t` from 0 to 1. */
export function between(a: Order, b: Order, t: number): Order {
  return { spots: b.spots.map((s, i) => (a.spots[i] ?? s).clone().lerp(s, t)), back: lerp(a.back, b.back, t), crowd: lerp(a.crowd, b.crowd, t), upright: b.upright };
}

/** Where the camera stands and looks while nothing moves it. */
export function view({ back, crowd, upright }: Pick<Order, 'back' | 'crowd' | 'upright'>, fov: number, mini: boolean): { eye: THREE.Vector3; look: THREE.Vector3 } {
  // Wide enough for every fighter, tall enough for a troll and the gate behind.
  const far = Math.max(back, (mini ? 1.75 : 2.15) / Math.tan((fov * Math.PI) / 360) + 0.8);
  return { eye: new THREE.Vector3(0, upright ? far * 0.45 : lerp(2.15, 4.4, crowd * 0.8), far), look: new THREE.Vector3(0, upright ? 0.75 : (mini ? 1.6 : 1.78) - 0.45 * crowd, 0) };
}

/** Keeps neighbours from breathing in step, and everyone in their own rhythm from planning into battle. */
export function phaseOf(who: string, side: number): number {
  let n = side * 3;
  for (let i = 0; i < who.length; i++) n = (n * 7 + who.charCodeAt(i)) % 97;
  return n * 0.37;
}
