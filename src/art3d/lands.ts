/** The seven lands: one for each rule a Rift can have, and one for Rifts without. */
import * as THREE from 'three';
import type { MutatorId } from '../engine/content.ts';
import { clamp } from '../art/poses.ts';
import { chance, type Effects } from './fx.ts';

export type LandId = MutatorId | 'wilds';

export interface Look {
  /** Sky colours from zenith to horizon, and the light behind the clouds. */
  zenith: string;
  horizon: string;
  murk: string;
  fog: string;
  density: number;
  key: string;
  keyPower: number;
  /** Light from the Rift behind the fighters. */
  rift: string;
  ground: [string, string, string];
  sky: {
    /** What hangs behind the gate: a dead sun, an eye, twin suns, a shattered sun, or nothing. */
    sun: 'dead' | 'eye' | 'twins' | 'shards' | 'none';
    /** How much cloud, and how far the wind has pulled it sideways. */
    cloud: number;
    rush: number;
  };
  floor: {
    /** Dried cracks, standing water, light coming up through the cracks, and what the light looks like. */
    cracks: number;
    water: number;
    lit: number;
    glow: string;
    /** Grooves worn by wind. */
    grooves: number;
  };
}

export const LOOKS: Record<LandId, Look> = {
  // A plain of ash under a dead sun.
  decay: {
    zenith: '#0b0a12', horizon: '#6d5a5c', murk: '#2a2230', fog: '#463c45', density: 0.021, key: '#cdd6ea', keyPower: 12, rift: '#ff8a35', ground: ['#1f1f26', '#38373e', '#625f66'],
    sky: { sun: 'dead', cloud: 0.85, rush: 1 }, floor: { cracks: 1, water: 1, lit: 0, glow: '#000000', grooves: 0 },
  },
  // Rust-gold flats where the wind has only ever blown one way.
  momentum: {
    zenith: '#123238', horizon: '#c98a4a', murk: '#3d5a56', fog: '#96704e', density: 0.019, key: '#ffe2b4', keyPower: 13, rift: '#ffd35e', ground: ['#3a2618', '#7a5433', '#b58a58'],
    sky: { sun: 'eye', cloud: 0.7, rush: 7 }, floor: { cracks: 0.15, water: 0, lit: 0, glow: '#000000', grooves: 1 },
  },
  // A drowned mire where nothing hurries.
  haze: {
    zenith: '#2c3b35', horizon: '#8b9a80', murk: '#53635a', fog: '#74836e', density: 0.045, key: '#dbe6c4', keyPower: 9, rift: '#d8ef8e', ground: ['#1c231c', '#343d2e', '#5d6647'],
    sky: { sun: 'none', cloud: 0.5, rush: 1 }, floor: { cracks: 0, water: 3.2, lit: 0, glow: '#000000', grooves: 0 },
  },
  // Slate flats under a mountain that hangs the wrong way up.
  heavyAir: {
    zenith: '#0a0e1c', horizon: '#7088bd', murk: '#33426c', fog: '#465886', density: 0.0155, key: '#c4d2f6', keyPower: 15, rift: '#7ea6ff', ground: ['#10141d', '#262d3c', '#4b566c'],
    sky: { sun: 'none', cloud: 1, rush: 2.6 }, floor: { cracks: 1.7, water: 0.3, lit: 0, glow: '#000000', grooves: 0 },
  },
  // Acid shallows and what they have left of a great many suits of armor.
  corrosion: {
    zenith: '#12190c', horizon: '#94a03c', murk: '#3a4620', fog: '#5d6a2c', density: 0.024, key: '#eef0b8', keyPower: 11, rift: '#c4ff48', ground: ['#1b1c10', '#4a4526', '#7f7440'],
    sky: { sun: 'twins', cloud: 0.9, rush: 1 }, floor: { cracks: 0.3, water: 2.2, lit: 1, glow: '#86d818', grooves: 0 },
  },
  // Basalt that has not finished breaking.
  quakes: {
    zenith: '#0d090c', horizon: '#a3583c', murk: '#30232a', fog: '#4b3734', density: 0.019, key: '#ffe6d6', keyPower: 13, rift: '#ff6a2a', ground: ['#141217', '#302c33', '#5f585f'],
    sky: { sun: 'shards', cloud: 0.95, rush: 1.4 }, floor: { cracks: 2.4, water: 0, lit: 1.5, glow: '#ff4a10', grooves: 0 },
  },
  // Cold moorland between two enormous hands.
  wilds: {
    zenith: '#0c1230', horizon: '#8fa2cf', murk: '#33416f', fog: '#5a6a94', density: 0.0145, key: '#dbe7ff', keyPower: 15, rift: '#b48aff', ground: ['#161c22', '#303c40', '#5b6a68'],
    sky: { sun: 'eye', cloud: 0.55, rush: 1.6 }, floor: { cracks: 0.2, water: 0.8, lit: 0, glow: '#000000', grooves: 0 },
  },
};

export const landOf = (mutator: MutatorId | null): LandId => mutator ?? 'wilds';

const c = (s: string) => new THREE.Color(s);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TINTS = {
  ember: c('#ffb056'), ash: c('#8f8a92'), sand: c('#d9b27a'), leaf: c('#7a3f1f'), mist: c('#93a287'), firefly: c('#d6ff8a'), slate: c('#8293bb'), acid: c('#b2ff3a'), fume: c('#7f9130'), magma: c('#ff5a18'), smoke: c('#3b2a2c'), pollen: c('#a8ccff'), veil: c('#5b6c96'), haze: c('#54494f'),
};

type Weather = (fx: Effects, seconds: number, n: number, quake: number) => void;

/** Low banks of fog sliding past behind the fighters. */
function banks(fx: Effects, seconds: number, tint: THREE.Color, n: number, alpha: number, speed = 0.022, size = 5.5, low = 0.5): void {
  for (let i = 0; i < n; i++) {
    const life = (seconds * speed + i / n) % 1;
    fx.add({ shape: 'smoke', at: V(-9 + life * 18, low + (i % 2) * 0.5, -3.4 - (i % 5) * 0.7), size, color: tint, alpha: Math.sin(life * Math.PI) * alpha, seed: i * 1.7 });
  }
}

export const WEATHER: Record<LandId, Weather> = {
  /** Ash drifting toward the Rift. */
  decay: (fx, seconds, n) => {
    for (let i = 0; i < n; i++) {
      const life = (seconds * (0.05 + chance(i) * 0.05) + chance(i * 3.3)) % 1;
      const x = (chance(i * 1.9) - 0.5) * 13 * (1 - life * 0.45) + Math.sin(seconds * 0.6 + i) * 0.3;
      const hot = i % 4 === 0;
      fx.add({ shape: 'soft', at: V(x, 0.2 + chance(i * 7.7) * 3.6 + life * 0.9, 5 - life * 12), size: hot ? 0.055 : 0.045 + chance(i * 5) * 0.03, color: hot ? TINTS.ember : TINTS.ash, power: hot ? 3.5 : 0.8, alpha: Math.sin(life * Math.PI) * (hot ? 0.9 : 0.5), add: hot ? 1 : 0 });
    }
    banks(fx, seconds, TINTS.haze, 5, 0.16);
  },
  /** Sand and leaves going by, flat out. */
  momentum: (fx, seconds, n) => {
    for (let i = 0; i < n * 1.3; i++) {
      const life = (seconds * (0.55 + chance(i) * 0.55) + chance(i * 3.3)) % 1;
      const y = 0.08 + chance(i * 7.7) ** 1.6 * 3.8 + Math.sin(life * 7 + i) * 0.1;
      const at = V(-9 + life * 18, y, -6 + chance(i * 1.9) * 10);
      if (i % 6 === 0) fx.add({ shape: 'drop', at, size: 0.05, color: TINTS.leaf, power: 1.6, along: V(Math.cos(seconds * 9 + i), Math.sin(seconds * 9 + i), 0.3), stretch: 1.8 });
      else fx.add({ shape: 'spark', at, size: 0.022 + chance(i * 5) * 0.02, color: TINTS.sand, power: 1.1, alpha: Math.sin(life * Math.PI) * 0.7, add: 0.4, along: V(1, 0.03 * Math.sin(i), 0), stretch: 16 });
    }
    banks(fx, seconds, TINTS.sand, 6, 0.13, 0.22, 4.5, 0.3);
  },
  /** Fog with things glowing in it. */
  haze: (fx, seconds, n) => {
    banks(fx, seconds, TINTS.mist, 11, 0.30, 0.012, 6.5, 0.3);
    for (let i = 0; i < 4; i++) {
      const life = (seconds * 0.014 + i / 4) % 1;
      fx.add({ shape: 'smoke', at: V(-7 + life * 14, 0.25, 1.5 + (i % 3)), size: 4.2, color: TINTS.mist, alpha: Math.sin(life * Math.PI) * 0.13, seed: i * 3.7 });
    }
    for (let i = 0; i < n * 0.5; i++) {
      const at = V((chance(i) - 0.5) * 13 + Math.sin(seconds * 0.21 + i * 2) * 0.9, 0.3 + chance(i * 3) * 2.6 + Math.sin(seconds * 0.33 + i) * 0.35, -5 + chance(i * 5) * 8);
      fx.add({ shape: 'soft', at, size: 0.075, color: TINTS.firefly, power: 4, alpha: clamp(Math.sin(seconds * (0.5 + chance(i) * 0.5) + i * 9) * 1.3), add: 1 });
    }
  },
  /** Grit dropping straight down, like stones. */
  heavyAir: (fx, seconds, n) => {
    for (let i = 0; i < n; i++) {
      const life = (seconds * (0.5 + chance(i) * 0.3) + chance(i * 3.3)) % 1;
      const y = 6.5 * (1 - life * life);
      const x = (chance(i * 1.9) - 0.5) * 14;
      const z = -7 + chance(i * 7.1) * 11;
      fx.add({ shape: 'spark', at: V(x, y, z), size: 0.02 + chance(i * 5) * 0.015, color: TINTS.slate, power: 1, alpha: 0.7, add: 0.3, along: V(0, 1, 0), stretch: 5 + life * 14 });
      if (life > 0.92) fx.add({ shape: 'ring', at: V(x, 0.05, z), size: (life - 0.92) * 7, color: TINTS.slate, power: 0.9, alpha: (1 - life) * 7, add: 1, flat: true });
    }
    banks(fx, seconds, TINTS.veil, 7, 0.2, 0.016, 5, 0.12);
  },
  /** Drizzle that hisses, and bubbles. */
  corrosion: (fx, seconds, n) => {
    for (let i = 0; i < n * 1.1; i++) {
      const life = (seconds * (0.9 + chance(i) * 0.3) + chance(i * 3.3)) % 1;
      const x = (chance(i * 1.9) - 0.5) * 14;
      const z = -7 + chance(i * 7.1) * 11;
      fx.add({ shape: 'spark', at: V(x + life * 0.5, 6 * (1 - life), z), size: 0.018, color: TINTS.acid, power: 1.5, alpha: 0.55, add: 1, along: V(-0.08, 1, 0), stretch: 12 });
      if (i % 3 === 0) fx.add({ shape: 'smoke', at: V(x + 0.5, 0.1 + life * 0.7, z), size: 0.25 + life * 0.5, color: TINTS.fume, power: 1, alpha: 0.35 * (1 - life), seed: i });
    }
    for (let i = 0; i < n * 0.4; i++) {
      const life = (seconds * 0.3 + chance(i * 2.3)) % 1;
      fx.add({ shape: 'soft', at: V((chance(i) - 0.5) * 14, life * 1.6, -6 + chance(i * 5) * 9), size: 0.07, color: TINTS.acid, power: 3, alpha: Math.sin(life * Math.PI) * 0.8, add: 1 });
    }
    banks(fx, seconds, TINTS.fume, 7, 0.22, 0.018, 5);
  },
  /** Sparks up, and pebbles that jump when the ground does. */
  quakes: (fx, seconds, n, quake) => {
    for (let i = 0; i < n; i++) {
      const life = (seconds * (0.12 + chance(i) * 0.18) + chance(i * 3.3)) % 1;
      fx.add({ shape: 'soft', at: V((chance(i * 1.9) - 0.5) * 14 + Math.sin(seconds + i) * 0.3, life * 5, -7 + chance(i * 7.1) * 10), size: 0.05, color: TINTS.magma, power: 5, alpha: (1 - life) * 0.95, add: 1 });
    }
    for (let i = 0; i < 26; i++) {
      const hop = quake > 0 ? Math.abs(Math.sin(quake * 9 * (0.7 + chance(i) * 0.6) + i)) * Math.exp(-quake * 2) * 0.9 : Math.max(0, Math.sin(seconds * 21 + i * 4)) * 0.012;
      fx.add({ shape: 'drop', at: V((chance(i * 2.9) - 0.5) * 11, 0.03 + hop, -3.5 + chance(i * 4.3) * 7), size: 0.035 + chance(i * 6) * 0.045, color: TINTS.smoke, power: 1.4 });
    }
    banks(fx, seconds, TINTS.smoke, 7, 0.32, 0.03, 5.5, 0.9);
  },
  /** Seeds, or spirits, on a cold wind. */
  wilds: (fx, seconds, n) => {
    for (let i = 0; i < n * 0.8; i++) {
      const life = (seconds * (0.035 + chance(i) * 0.04) + chance(i * 3.3)) % 1;
      fx.add({ shape: 'soft', at: V(-8 + life * 16, 0.3 + chance(i * 7.7) * 3.4 + Math.sin(seconds * 0.7 + i * 3) * 0.35, -6 + chance(i * 1.9) * 10), size: 0.045 + chance(i * 5) * 0.03, color: TINTS.pollen, power: 2.4, alpha: Math.sin(life * Math.PI) * 0.8, add: 1 });
    }
    banks(fx, seconds, TINTS.veil, 6, 0.17, 0.025);
  },
};
