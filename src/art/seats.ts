/** Where the company sits around its fire. */
import { clamp, lerp } from './time.ts';

const ACROSS = 1.32;
/** How much of the ground's depth is left on the screen, and how high the middle of the picture lies above the fire's foot. */
const SLOPE = 0.58;
const MIDDLE = 0.35;
/** Repeatable untidiness, up to one side or the other. */
const stray = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v) - 0.5;
};

/** Seats around the fire for this many, nearest first, filling a diamond of this shape. */
export function seats(count: number, aspect: number): { x: number; z: number }[] {
  const wide = clamp(aspect, 0.4, 2.6);
  const deep = lerp(1.95, 1.5, clamp((aspect - 0.6) / 0.6));
  const all: { x: number; z: number; far: number }[] = [];
  for (let row = -6; row <= 5; row++) for (let col = -7; col <= 7; col++) {
    const x = (col + (row % 2 ? 0.5 : 0)) * ACROSS;
    const z = row * deep;
    // The fire needs its room, and nobody sits between it and the viewer.
    if (Math.abs(x) < 0.9 && row >= -1 && row <= 2 && !(row === -1 && Math.abs(x) > 0.5)) continue;
    // How big a diamond on the screen must be to hold somebody sitting here, from hat to boots.
    const far = (Math.abs(x) + 0.4) / wide + Math.max(Math.abs(1.2 - z * SLOPE - MIDDLE), Math.abs(-(z + 0.35) * SLOPE - MIDDLE));
    all.push({ x: row === 1 ? x * 1.12 : x, z, far });
  }
  all.sort((a, b) => a.far - b.far || a.z - b.z || a.x - b.x);
  return all.slice(0, count).map(({ x, z }) => ({ x: x + stray(x * 3 + z) * 0.16, z: z + stray(x + z * 5) * 0.2 }));
}
