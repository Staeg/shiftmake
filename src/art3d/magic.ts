/**
 * Spells, shots and the visible side of powerups. Everything is a function of
 * how far along the moment is, so it can be replayed in any order.
 */
import * as THREE from 'three';
import type { BattleEvent } from '../engine/battle.ts';
import type { ClassId, SummonId } from '../engine/content.ts';
import { clamp, span } from '../art/poses.ts';
import { chance, type Effects } from './fx.ts';
import { LOOSE, HIT } from './moves.ts';

const color = (s: string) => new THREE.Color(s);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);

/** Each caster has a color of its own, matching the light on their staff. */
export const MAGIC: Partial<Record<ClassId | SummonId, THREE.Color>> = {
  necromancer: color('#46ff95'), wizard: color('#5c93ff'), elementalist: color('#ff7a22'), priest: color('#ffcf66'), druid: color('#9be03c'), shaman: color('#36e6d2'),
};
const PALE = color('#fff3da');
const STEEL = color('#d9dde4');
const FIRE = color('#ff8c2e');
const ASH = color('#2a2226');
const HEX = color('#8a2cff');
const DIRT = color('#5a4d49');

/** Which colour a powerup shows itself in, by name. */
const HUES: [RegExp, THREE.Color][] = [
  [/Blast|Echo|Sevenfold|Arcane/, MAGIC.wizard!], [/Mitosis|Explosion|Chain Reaction|Living Circuit|Conjure/, MAGIC.elementalist!], [/Storm|War Drums|Enhance|In Step/, MAGIC.shaman!],
  [/Mend|Light|Mercy|Grace|Holy|Anointed|Virtue|Valor/, MAGIC.priest!], [/Grave|Hemomancy|Wounds|Saintbane|Gallows/, color('#e0243a')], [/Hex|Curse|Maledic/, HEX],
  [/Moss|Regrowth|Regeneration|Forest|Ent|Form|Wild/, MAGIC.druid!], [/Glamour|Changeling|Whimsy/, color('#ff6ad0')], [/Rune|Shield|Standard|Drill/, color('#7fb4ff')],
];
export const hueOf = (via: string, other = PALE) => HUES.find(([r]) => r.test(via))?.[1] ?? other;

export interface Cast {
  fx: Effects;
  /** Lights up the surroundings. */
  light: (at: THREE.Vector3, tint: THREE.Color, strength: number) => void;
  muzzle: THREE.Vector3;
  /** The free hand, where casters gather power. */
  palm: THREE.Vector3;
  target: THREE.Vector3;
  p: number;
  /** Seconds since impact; negative before it. */
  since: number;
  seconds: number;
  seed: number;
  /** +1 when flying to the right. */
  side: number;
}

const arc = (a: THREE.Vector3, b: THREE.Vector3, t: number, lift: number) => a.clone().lerp(b, clamp(t)).add(V(0, Math.sin(clamp(t) * Math.PI) * lift, 0));

/** A glowing line between two points. */
export function beam(fx: Effects, a: THREE.Vector3, b: THREE.Vector3, width: number, tint: THREE.Color, power: number, alpha = 1): void {
  const d = b.clone().sub(a);
  const long = d.length();
  if (long < 1e-4) return;
  fx.add({ shape: 'spark', at: a.clone().addScaledVector(d, 0.5), size: width, color: tint, power, alpha, add: 1, along: d.normalize(), stretch: (long * 1.25) / width });
}

/** Lightning: a line that cannot make up its mind. */
export function lightning(fx: Effects, a: THREE.Vector3, b: THREE.Vector3, tint: THREE.Color, seed: number, alpha: number, wild = 0.35, n = 9): void {
  let from = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const loose = Math.sin(t * Math.PI) * wild;
    const to = i === n ? b : a.clone().lerp(b, t).add(V((chance(seed + i) - 0.5) * 2 * loose, (chance(seed + i * 3) - 0.5) * loose, (chance(seed + i * 7) - 0.5) * 2 * loose));
    beam(fx, from, to, 0.16, tint, 2.4, alpha * 0.7);
    beam(fx, from, to, 0.05, PALE, 6, alpha);
    if (i % 3 === 1 && i < n - 1) beam(fx, to, to.clone().add(V((chance(seed + i * 11) - 0.5) * 1.1, -0.2 - chance(seed + i * 5) * 0.5, 0.1)), 0.05, tint, 4, alpha * 0.7);
    from = to;
  }
}

/** Power gathering on the staff and in the palm before a spell. */
function gather({ fx, light, muzzle, palm, p }: Cast, tint: THREE.Color): void {
  const charge = span(p, 0.06, 0.32) * (1 - span(p, 0.36, 0.44));
  if (charge <= 0) return;
  fx.add({ shape: 'soft', at: muzzle, size: 0.6 + 1.0 * charge, color: tint, power: 1.6, alpha: charge, add: 1 });
  fx.add({ shape: 'soft', at: palm, size: 0.35 + 0.3 * charge, color: tint, power: 2.2, alpha: charge, add: 1 });
  for (let i = 0; i < 20; i++) {
    const t = (p * 5 + chance(i)) % 1;
    const a = chance(i * 3) * 6.3 + p * 9;
    const r = (1 - t) * 0.85;
    fx.add({ shape: 'soft', at: (i % 3 ? muzzle : palm).clone().add(V(Math.cos(a) * r, (chance(i * 7) - 0.5) * r * 2, Math.sin(a) * r)), size: 0.06, color: tint, power: 4, alpha: charge * t, add: 1 });
  }
  light(muzzle, tint, 18 * charge);
}

/** Bits flung outward from a point, falling. */
function burst({ fx, since, seed }: Cast, at: THREE.Vector3, n: number, tint: THREE.Color, speed: number, life: number, look: { shape: 'spark' | 'drop' | 'soft'; size: number; power: number; add: number; fall?: number }): void {
  for (let i = 0; i < n; i++) {
    const last = life * (0.5 + chance(seed + i * 2.7) * 0.5);
    if (since > last) continue;
    const a = chance(seed + i) * 6.3;
    const u = chance(seed + i * 3.3) * 2 - 0.7;
    const v = V(Math.cos(a), u, Math.sin(a)).multiplyScalar(speed * (0.4 + chance(seed + i * 5.1) * 0.6));
    const q = at.clone().addScaledVector(v, since);
    q.y -= (look.fall ?? 4) * since * since;
    v.y -= 2 * (look.fall ?? 4) * since;
    if (q.y < 0.02) continue;
    fx.add({ shape: look.shape, at: q, size: look.size * (0.6 + chance(seed + i * 9)), color: tint, power: look.power, alpha: 1 - since / last, add: look.add, ...(look.shape === 'soft' ? {} : { along: v.normalize(), stretch: look.shape === 'spark' ? 6 : 1.6 }) });
  }
}

const SPELLS: Partial<Record<ClassId | SummonId, (c: Cast, fly: number, hit: number) => void>> = {
  /** A knot of grave fire that would like to be a skull. */
  necromancer: (c, fly, hit) => {
    const { fx, light, muzzle, target, seconds, seed } = c;
    const tint = MAGIC.necromancer!;
    if (fly > 0 && fly < 1) {
      for (let i = 12; i >= 0; i--) {
        const t = fly - i * 0.045;
        if (t < 0) continue;
        fx.add({ shape: i ? 'smoke' : 'soft', at: arc(muzzle, target, t, 0.5).add(V(0, Math.sin(t * 22 + i) * 0.06, Math.cos(t * 19) * 0.08)), size: i ? 0.5 - i * 0.028 : 0.75, color: tint, power: i ? 1.8 : 3.2, alpha: 1 - i / 14, add: 1, seed: i + seconds });
      }
      const head = arc(muzzle, target, fly, 0.5);
      for (const x of [-0.07, 0.07]) fx.add({ shape: 'soft', at: head.clone().add(V(x, 0.04, 0.15)), size: 0.13, color: ASH, alpha: 0.95 });
      light(head, tint, 26);
    }
    if (hit >= 0 && hit < 1) {
      fx.add({ shape: 'ring', at: target, size: 0.4 + (1 - (1 - hit) ** 3) * 2.1, color: tint, power: 2.2, alpha: (1 - hit) ** 2, add: 1 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.3 + chance(seed + i);
        fx.add({ shape: 'flame', at: target.clone().add(V(Math.cos(a) * hit * 1.1, Math.sin(a) * hit * 0.9 + hit * 0.5, 0.15)), size: 0.42 * (1 - hit), color: tint, power: 2.6, alpha: 1 - hit, add: 1, seed: i * 2.3, along: UP, stretch: 1.6 });
      }
      light(target.clone().add(V(0, 0.2, 0.7)), tint, 40 * (1 - hit) ** 2);
    }
  },
  /** Seven splinters of a dead star, arriving one after another. */
  wizard: (c, fly, hit) => {
    const { fx, light, muzzle, target, seconds, seed } = c;
    const tint = MAGIC.wizard!;
    for (let i = 0; i < 7; i++) {
      const t = clamp(fly * 1.35 - i * 0.05);
      if (t <= 0 || t >= 1) continue;
      const a = (i / 7) * 6.3 + seconds * 2;
      const wide = Math.sin(t * Math.PI) * 0.75;
      const at = (k: number) => muzzle.clone().lerp(target, k).add(V(0, Math.cos(a) * wide, Math.sin(a) * wide));
      const here = at(t);
      beam(fx, at(Math.max(0, t - 0.16)), here, 0.1, tint, 3);
      fx.add({ shape: 'star', at: here, size: 0.5, color: PALE, power: 2.4, add: 1, spin: seconds * 6 + i });
      if (!i) light(here, tint, 24);
    }
    if (hit >= 0 && hit < 1) {
      const wave = 1 - (1 - hit) ** 3;
      for (const [k, w] of [[0.5, 1], [0.8, 0.6]] as const) fx.add({ shape: 'ring', at: target, size: wave * 3 * k + 0.2, color: tint, power: 2.6 * w, alpha: (1 - hit) ** 1.5, add: 1, spin: hit * 2 });
      fx.add({ shape: 'star', at: target, size: 2.6 * (1 - hit), color: PALE, power: 2, alpha: 1 - hit, add: 1, spin: chance(seed) });
      burst(c, target, 22, tint, 4.5, 0.5, { shape: 'spark', size: 0.045, power: 6, add: 1, fall: 1 });
      light(target.clone().add(V(0, 0.2, 0.7)), tint, 46 * (1 - hit) ** 2);
    }
  },
  /** A stone out of a volcano. */
  elementalist: (c, fly, hit) => {
    const { fx, light, muzzle, target, seed } = c;
    const tint = MAGIC.elementalist!;
    if (fly > 0 && fly < 1) {
      for (let i = 14; i >= 0; i--) {
        const t = fly - i * 0.032;
        if (t < 0) continue;
        const at = arc(muzzle, target, t, 1.1);
        if (i > 4) fx.add({ shape: 'smoke', at: at.add(V(0, i * 0.02, 0)), size: 0.3 + i * 0.04, color: ASH, alpha: 0.5 * (1 - i / 15), seed: i + seed });
        else fx.add({ shape: 'flame', at, size: 0.75 - i * 0.09, color: tint, power: 3.6, add: 1, seed: i * 3, along: arc(muzzle, target, t - 0.05, 1.1).sub(arc(muzzle, target, t + 0.02, 1.1)).normalize(), stretch: 1.5 });
      }
      const head = arc(muzzle, target, fly, 1.1);
      fx.add({ shape: 'drop', at: head, size: 0.17, color: ASH });
      fx.add({ shape: 'soft', at: head, size: 1.2, color: tint, power: 1.6, add: 1 });
      light(head, tint, 34);
    }
    if (hit >= 0 && hit < 1) {
      for (let i = 0; i < 14; i++) {
        const a = chance(seed + i) * 6.3;
        const out = (1 - (1 - hit) ** 3) * (0.5 + chance(seed + i * 3) * 0.7);
        const at = target.clone().add(V(Math.cos(a) * out, Math.sin(a) * out * 0.8 + hit * 0.7, 0.1));
        if (hit < 0.6) fx.add({ shape: 'flame', at, size: 0.95 * (1 - hit), color: tint, power: 3.2, alpha: 1 - hit / 0.6, add: 1, seed: i * 1.7, along: UP, stretch: 1.3 });
        fx.add({ shape: 'smoke', at: at.clone().add(V(0, hit * 0.8, -0.1)), size: 0.5 + hit * 0.9, color: ASH, alpha: 0.55 * span(hit, 0.05, 0.25) * (1 - hit), seed: i + seed });
      }
      burst(c, target, 26, FIRE, 5, 0.6, { shape: 'spark', size: 0.04, power: 7, add: 1, fall: 6 });
      burst(c, target, 12, ASH, 4, 0.6, { shape: 'drop', size: 0.07, power: 1, add: 0, fall: 7 });
      light(target.clone().add(V(0, 0.3, 0.7)), tint, 60 * (1 - hit) ** 2);
    }
  },
  /** Judgement, from directly above. */
  priest: (c, fly, hit) => {
    const { fx, light, target, seconds, seed } = c;
    const tint = MAGIC.priest!;
    const open = span(fly, 0, 0.9);
    const fade = hit < 0 ? open : 1 - hit;
    if (fade <= 0) return;
    const top = V(target.x, 6.5, target.z);
    const floor = V(target.x, 0.02, target.z);
    const fallen = floor.clone().lerp(top, 1 - span(fly, 0.55, 1));
    // First a warning on the ground, then the light arrives.
    fx.add({ shape: 'ring', at: V(target.x, 0.05, target.z), size: 1.7 + 0.5 * (1 - open), color: tint, power: 2, alpha: fade, add: 1, flat: true, spin: seconds });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.3 + seconds * 0.7;
      fx.add({ shape: 'star', at: V(target.x + Math.cos(a) * 0.72, 0.05, target.z + Math.sin(a) * 0.72), size: 0.3, color: tint, power: 1.8, alpha: fade, add: 1, flat: true });
    }
    if (fly > 0.55) {
      const wide = hit < 0 ? 0.6 : 1.5 * (1 - hit) ** 0.7;
      beam(fx, top, fallen, wide * 1.5, tint, 1.1, fade * 0.8);
      beam(fx, top, fallen, wide * 0.5, PALE, 3, fade);
      light(target.clone().add(V(0, 0.5, 0.8)), tint, 50 * fade ** 2);
    }
    if (hit >= 0) {
      for (let i = 0; i < 20; i++) {
        const t = hit * (0.6 + chance(seed + i) * 0.8);
        fx.add({ shape: 'soft', at: V(target.x + (chance(seed + i * 3) - 0.5) * 1.3, t * 2.8, target.z + (chance(seed + i * 5) - 0.5) * 1.3), size: 0.09, color: tint, power: 4, alpha: 1 - hit, add: 1 });
      }
    }
  },
  /** Leaves with edges, then roots with opinions. */
  druid: (c, fly, hit) => {
    const { fx, light, muzzle, target, seconds, seed } = c;
    const tint = MAGIC.druid!;
    if (fly > 0 && fly < 1.2 && hit < 0.2) {
      for (let i = 0; i < 34; i++) {
        const t = clamp(fly * 1.4 - chance(seed + i) * 0.4);
        if (t <= 0 || t >= 1) continue;
        const a = t * 11 + i * 2.4;
        const wide = Math.sin(t * Math.PI) * 0.42 + 0.06;
        const at = arc(muzzle, target, t, 0.35).add(V(0, Math.cos(a) * wide, Math.sin(a) * wide));
        fx.add({ shape: 'drop', at, size: 0.045 + chance(i) * 0.03, color: i % 4 ? color('#4d7a22') : color('#9a6a22'), power: 1.6, along: V(Math.cos(a + 1), Math.sin(a), 0.4), stretch: 2.2 });
        if (i % 5 === 0) fx.add({ shape: 'soft', at, size: 0.28, color: tint, power: 1.6, alpha: 0.8, add: 1 });
      }
      light(arc(muzzle, target, fly, 0.35), tint, 20);
    }
    const grow = hit < 0 ? 0 : span(hit, 0, 0.18) * (1 - span(hit, 0.55, 1));
    if (grow > 0) {
      // Thorned roots close over the target.
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * 6.3 + chance(seed + i);
        let from = V(target.x + Math.cos(a) * 0.85, 0, target.z + Math.sin(a) * 0.6);
        for (let k = 1; k <= 6; k++) {
          const t = (k / 6) * grow;
          const to = V(target.x + Math.cos(a + t * 1.4) * (0.85 - t * 0.55), t * (1.1 + chance(seed + i * 3) * 0.7), target.z + Math.sin(a + t * 1.4) * (0.6 - t * 0.35));
          fx.rod(from, to, 0.05 * (1.15 - t), '#3a2b1c');
          if (k % 2) fx.rod(to, to.clone().add(V(Math.cos(a) * 0.12, 0.09, Math.sin(a) * 0.12)), 0.018, '#6a5a34', true);
          from = to;
        }
      }
      light(target.clone().add(V(0, 0, 0.7)), tint, 26 * grow);
      fx.add({ shape: 'ring', at: V(target.x, 0.05, target.z), size: 2 + hit, color: tint, power: 1.6, alpha: grow, add: 1, flat: true, spin: seconds * 0.5 });
      burst(c, V(target.x, 0.1, target.z), 14, DIRT, 3.4, 0.6, { shape: 'drop', size: 0.06, power: 1, add: 0, fall: 5 });
    }
  },
  /** Something answers from very high up. */
  shaman: (c, fly, hit) => {
    const { fx, light, muzzle, target, seconds, seed } = c;
    const tint = MAGIC.shaman!;
    if (fly > 0 && hit < 0) {
      // Three wisps go ahead to mark the place.
      for (let i = 0; i < 3; i++) {
        const t = clamp(fly * 1.3 - i * 0.1);
        for (let k = 0; k < 7; k++) {
          const s = clamp(t - k * 0.03);
          const a = s * 9 + i * 2.1;
          fx.add({ shape: k ? 'smoke' : 'soft', at: arc(muzzle, target.clone().add(V(0, 1.4, 0)), s, 0.9).add(V(0, Math.cos(a) * 0.25, Math.sin(a) * 0.3)), size: k ? 0.32 - k * 0.03 : 0.42, color: tint, power: k ? 1.4 : 3, alpha: 1 - k / 8, add: 1, seed: i + k });
        }
      }
      light(arc(muzzle, target, fly, 0.9), tint, 18);
    }
    if (hit >= 0 && hit < 0.75) {
      const flick = Math.floor(seconds * 24);
      const alpha = (1 - hit / 0.75) * (chance(flick) > 0.25 ? 1 : 0.35);
      const top = V(target.x + 0.8, 7, target.z - 1);
      lightning(fx, top, target, tint, seed + (flick % 5) * 17, alpha, 0.7, 11);
      lightning(fx, target, V(target.x + chance(flick) - 0.5, 0, target.z + 0.3), tint, seed + flick * 3, alpha, 0.3, 4);
      fx.add({ shape: 'ring', at: V(target.x, 0.05, target.z), size: 0.5 + hit * 4, color: tint, power: 2.4, alpha: 1 - hit / 0.75, add: 1, flat: true });
      fx.add({ shape: 'soft', at: target, size: 2.4, color: tint, power: 1.3, alpha, add: 1 });
      burst(c, target, 24, tint, 5, 0.45, { shape: 'spark', size: 0.04, power: 7, add: 1, fall: 5 });
      light(target.clone().add(V(0, 0.4, 0.8)), tint, 70 * alpha);
    }
  },
};

/** A thrown spell, or the shot of a bow, crossbow or flung hatchet. */
export function shoot(cls: ClassId | SummonId, c: Cast): void {
  const spell = SPELLS[cls];
  if (spell) {
    gather(c, MAGIC[cls]!);
    spell(c, (c.p - 0.345) / (HIT - 0.345), c.since / 0.62);
    return;
  }
  const { fx, muzzle, target, p, since, seconds, side } = c;
  const fly = (p - LOOSE) / (HIT - LOOSE);
  if (cls === 'beastmaster') {
    if (fly <= 0 || fly >= 1) return;
    const at = arc(muzzle, target, fly, 0.6);
    const a = -side * fly * 22;
    const d = V(Math.sin(a), Math.cos(a), 0);
    fx.rod(at.clone().addScaledVector(d, -0.2), at.clone().addScaledVector(d, 0.2), 0.016, '#4a3322');
    const head = at.clone().addScaledVector(d, 0.17);
    fx.rod(head, head.clone().add(V(d.y * side, -d.x * side, 0).multiplyScalar(0.15)), 0.07, '#8b8c90', true);
    fx.add({ shape: 'ring', at, size: 0.5, color: STEEL, power: 0.8, alpha: 0.5, add: 1 });
    return;
  }
  const bolt = cls === 'ranger';
  const long = bolt ? 0.5 : 0.85;
  const dir = target.clone().sub(muzzle).normalize();
  if (fly > 0 && fly < 1) {
    const at = arc(muzzle, target, fly, bolt ? 0 : 0.18);
    arrow(fx, at, dir, long, bolt);
    beam(fx, at.clone().addScaledVector(dir, -2.2), at, 0.05, STEEL, 1.6, 0.6);
  }
  // It stays in, for a while.
  if (since >= 0 && since < 0.9) {
    const shiver = Math.sin(since * 90) * 0.05 * Math.exp(-since * 9);
    arrow(fx, target.clone().addScaledVector(dir, 0.03), dir.clone().add(V(0, shiver - 0.1, 0)).normalize(), long * (1 - span(since, 0.75, 0.9)), bolt);
    if (since < 0.14) fx.add({ shape: 'star', at: target, size: 1.1 * (1 - since / 0.14), color: PALE, power: 2, add: 1, spin: seconds });
  }
  if (bolt && p > LOOSE && p < LOOSE + 0.05) fx.add({ shape: 'smoke', at: muzzle, size: 0.4, color: STEEL, alpha: 0.4, seed: 4 });
}

export function arrow(fx: Effects, tip: THREE.Vector3, dir: THREE.Vector3, long: number, bolt = false): void {
  const tail = tip.clone().addScaledVector(dir, -long);
  fx.rod(tail, tip, bolt ? 0.013 : 0.009, bolt ? '#8b8c90' : '#8a6c42');
  fx.rod(tip.clone().addScaledVector(dir, -0.05), tip.clone().addScaledVector(dir, 0.07), 0.024, '#a9abb0', true);
  fx.rod(tail.clone().addScaledVector(dir, 0.16), tail, 0.034, bolt ? '#1f6f72' : '#c9bfa2', true);
}

/** The bowstring, drawn back while an arrow is on it. `pull` is 0 at rest, 1 at full draw. */
export function bowstring(fx: Effects, top: THREE.Vector3, bottom: THREE.Vector3, hand: THREE.Vector3, grip: THREE.Vector3, pull: number): void {
  const nock = top.clone().add(bottom).multiplyScalar(0.5).lerp(hand, pull);
  fx.rod(top, nock, 0.0045, '#cfc6a8');
  fx.rod(nock, bottom, 0.0045, '#cfc6a8');
  if (pull > 0.05) {
    const dir = grip.clone().sub(nock).normalize();
    arrow(fx, nock.clone().addScaledVector(dir, 0.85), dir, 0.85);
  }
}

export interface Struck {
  fx: Effects;
  light: Cast['light'];
  /** Middle of the body, and the ground under it. */
  chest: THREE.Vector3;
  foot: THREE.Vector3;
  tall: number;
  /** 0 to 1 through the aftermath. */
  q: number;
  since: number;
  seconds: number;
  seed: number;
}

const STAT: Record<string, THREE.Color> = { health: color('#ff5a5a'), damage: color('#ff9a35'), rate: color('#ffe066'), armor: color('#9cc4ff'), size: color('#d8c9a8'), readiness: color('#ffd98a') };

/** The visible side of everything that is not a wound. */
export function show(e: BattleEvent, s: Struck): void {
  const { fx, light, chest, foot, tall, q, since, seconds, seed } = s;
  const out = 1 - q;
  if (out <= 0.01) return;
  const column = (tint: THREE.Color, n: number, up: boolean, streak: boolean) => {
    for (let i = 0; i < n; i++) {
      const t = clamp(q * 1.5 - chance(seed + i) * 0.5);
      if (t <= 0 || t >= 1) continue;
      const a = chance(seed + i * 3) * 6.3 + (streak ? 0 : t * 2.5);
      const r = tall * (0.16 + chance(seed + i * 5) * 0.14);
      const y = (up ? t : 1 - t) * tall * 1.05;
      const at = V(foot.x + Math.cos(a) * r, y, foot.z + Math.sin(a) * r + 0.1);
      const alpha = Math.sin(t * Math.PI);
      if (streak) fx.add({ shape: 'spark', at, size: 0.05, color: tint, power: 4, alpha, add: 1, along: UP, stretch: 7 });
      else fx.add({ shape: 'soft', at, size: 0.12, color: tint, power: 3.6, alpha, add: 1 });
    }
  };
  if (e.k === 'heal') {
    const tint = hueOf(e.via, color('#c9e86a'));
    column(tint, 22, true, false);
    fx.add({ shape: 'soft', at: chest, size: tall * 0.9, color: tint, power: 0.7, alpha: Math.sin(q * Math.PI), add: 1 });
    fx.add({ shape: 'ring', at: V(foot.x, 0.05, foot.z), size: 0.6 + tall * 0.6 * span(q, 0, 0.5), color: tint, power: 1.6, alpha: out, add: 1, flat: true });
    light(chest.clone().add(V(0, 0, 0.7)), tint, 12 * Math.sin(q * Math.PI));
  } else if (e.k === 'stat') {
    if (!e.amt) return;
    const good = e.amt > 0;
    column(good ? STAT[e.stat] ?? PALE : HEX, 9 + Math.min(12, Math.abs(e.amt)), good, true);
    fx.add({ shape: 'ring', at: V(foot.x, 0.05 + (good ? q : out) * tall * 0.8, foot.z), size: tall * 0.62, color: good ? STAT[e.stat] ?? PALE : HEX, power: 1.5, alpha: Math.sin(q * Math.PI), add: 1, flat: true });
    if (e.stat === 'armor' && good) for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.3 + seconds * 0.8;
      fx.add({ shape: 'star', at: V(foot.x + Math.cos(a) * tall * 0.3, chest.y + Math.sin(a * 2) * 0.1, foot.z + Math.sin(a) * tall * 0.3), size: 0.4 * out, color: STAT.armor!, power: 2, add: 1 });
    }
  } else if (e.k === 'stack') {
    const zeal = e.stack === 'zeal';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.3 + (zeal ? q : -q) * 2;
      const r = tall * (zeal ? 0.22 + q * 0.12 : 0.42 * out + 0.12);
      const at = V(foot.x + Math.cos(a) * r, zeal ? q * tall * 0.7 : tall * (0.95 - q * 0.45), foot.z + Math.sin(a) * r);
      if (zeal) fx.add({ shape: 'flame', at, size: 0.5 * out, color: FIRE, power: 3, alpha: out, add: 1, seed: i, along: UP, stretch: 1.7 });
      else fx.add({ shape: 'smoke', at, size: 0.42, color: HEX, power: 1.6, alpha: out * 0.8, add: i % 2, seed: i + seed });
    }
    light(chest.clone().add(V(0, 0, 0.7)), zeal ? FIRE : HEX, 14 * out);
  } else if (e.k === 'survive') {
    // Death was at the door, and was sent away.
    fx.add({ shape: 'star', at: chest, size: 3.4 * out, color: PALE, power: 2.4, alpha: out, add: 1, spin: 0.4 });
    fx.add({ shape: 'ring', at: chest, size: 0.6 + span(q, 0, 0.6) * 2.6, color: MAGIC.priest!, power: 2.4, alpha: out ** 1.5, add: 1 });
    column(MAGIC.priest!, 26, true, true);
    light(chest.clone().add(V(0, 0, 0.8)), PALE, 40 * out * out);
  } else if (e.k === 'note') {
    const tint = hueOf(e.via, color('#ff6ad0'));
    for (let i = 0; i < 14; i++) {
      const a = i * 0.9 + since * 5;
      const r = tall * 0.24 * (0.5 + i / 14);
      fx.add({ shape: 'soft', at: V(foot.x + Math.cos(a) * r, tall * (0.85 + i * 0.012), foot.z + Math.sin(a) * r), size: 0.13, color: tint, power: 3, alpha: Math.sin(q * Math.PI), add: 1 });
    }
  } else if (e.k === 'hurt') {
    const tint = hueOf(e.via, HEX);
    fx.add({ shape: 'ring', at: chest, size: 0.4 + span(since, 0, 0.4) * 1.9, color: tint, power: 2.2, alpha: 1 - span(since, 0.05, 0.42), add: 1 });
    if (since < 0.4) light(chest.clone().add(V(0, 0, 0.7)), tint, 22 * (1 - since / 0.4));
    if (/Storm|Living Circuit/.test(e.via) && since < 0.4) lightning(fx, V(chest.x - 0.5, 6.5, chest.z - 0.6), chest, tint, seed + Math.floor(seconds * 20), 1 - since / 0.4, 0.6);
  }
}

/** A wave of force rolling from where a spell landed out to everyone else it caught. */
export function wave(fx: Effects, from: THREE.Vector3, to: THREE.Vector3[], since: number, tint: THREE.Color, seed: number): void {
  const t = since / 0.45;
  if (t < 0 || t >= 1) return;
  const far = Math.max(1.5, ...to.map((x) => x.distanceTo(from)));
  const r = (1 - (1 - t) ** 2) * (far + 0.8);
  const ground = V(from.x, 0.06, from.z);
  fx.add({ shape: 'ring', at: ground, size: r * 2.5, color: tint, power: 3, alpha: (1 - t) ** 1.2, add: 1, flat: true });
  fx.add({ shape: 'ring', at: ground, size: r * 2, color: PALE, power: 1.5, alpha: (1 - t) ** 2, add: 1, flat: true });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.3 + chance(seed + i) * 0.2;
    fx.add({ shape: 'smoke', at: V(from.x + Math.cos(a) * r, 0.18, from.z + Math.sin(a) * r), size: 0.65, color: tint, power: 1.1, alpha: 0.5 * (1 - t), add: 1, seed: i });
  }
  to.forEach((x, i) => lightning(fx, from, x, tint, seed + i * 13, (1 - t) * 0.8, 0.25, 6));
}

/** Marks that stay for as long as the effect does. */
export function marks(state: { zeal: number; hex: number; taunt: boolean; charmed: boolean }, s: Omit<Struck, 'q' | 'since'>, calm: boolean): void {
  const { fx, foot, tall, seconds, seed } = s;
  const n = Math.min(7, Math.ceil(state.zeal / 2));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.3 + seed;
    fx.add({ shape: 'flame', at: V(foot.x + Math.cos(a) * tall * 0.2, 0.16, foot.z + Math.sin(a) * tall * 0.17), size: 0.26 + state.zeal * 0.008, color: FIRE, power: 2.6, alpha: 0.85, add: 1, seed: i * 3.1 + seed, along: UP, stretch: 1.8 });
  }
  for (let i = 0; i < Math.min(8, state.hex + 1) && state.hex; i++) {
    const t = (seconds * 0.35 + i / 8 + seed) % 1;
    fx.add({ shape: 'smoke', at: V(foot.x + Math.sin(i * 2.4 + seconds) * tall * 0.17, tall * (1 - t * 0.7), foot.z + Math.cos(i * 2.4) * tall * 0.14 + 0.1), size: 0.34, color: HEX, power: 1.1, alpha: Math.sin(t * Math.PI) * 0.75, add: i % 2, seed: i });
  }
  if (state.taunt) {
    const beat = calm ? 0.5 : 0.5 + 0.5 * Math.sin(seconds * 3);
    fx.add({ shape: 'ring', at: V(foot.x, 0.05, foot.z), size: tall * 0.75 + beat * 0.12, color: color('#ff3a22'), power: 1.8, alpha: 0.9, add: 1, flat: true, spin: -seconds * 0.5 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.3 - seconds * 0.5;
      fx.add({ shape: 'flame', at: V(foot.x + Math.cos(a) * tall * 0.31, 0.12, foot.z + Math.sin(a) * tall * 0.31), size: 0.22, color: color('#ff3a22'), power: 2.4, add: 1, seed: i, along: UP, stretch: 1.6 });
    }
  }
  if (state.charmed) for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + seconds * 1.6;
    fx.add({ shape: 'soft', at: V(foot.x + Math.cos(a) * tall * 0.2, tall * 0.96 + Math.sin(a * 2) * 0.05, foot.z + Math.sin(a) * tall * 0.2), size: 0.13, color: color('#ff6ad0'), power: 3, alpha: 0.3 + i * 0.07, add: 1 });
  }
}

/** Something arriving: what the ground does depends on who called it. */
export function arrive(kind: string, s: Struck): void {
  const { fx, light, foot, q, seed } = s;
  const tint = kind === 'skeleton' ? MAGIC.necromancer! : kind === 'elemental' ? MAGIC.elementalist! : MAGIC.druid!;
  const glow = 1 - span(q, 0.45, 1);
  if (kind === 'recruit' || kind === 'wolf') return;
  fx.add({ shape: 'ring', at: V(foot.x, 0.04, foot.z), size: 1.1 + q * 1.3, color: tint, power: 2.4, alpha: glow, add: 1, flat: true, spin: q * 2 });
  fx.add({ shape: 'soft', at: V(foot.x, 0.25, foot.z), size: 2.4, color: tint, power: 0.9, alpha: glow, add: 1 });
  for (let i = 0; i < 18; i++) {
    const t = q * 1.3 - chance(seed + i * 2) * 0.4;
    if (t <= 0) continue;
    const a = chance(seed + i) * 6.3;
    const y = 3.1 * t - 5.4 * t * t;
    if (y < 0) continue;
    const far = 0.2 + t * (0.5 + chance(seed + i * 5));
    fx.add({ shape: 'drop', at: V(foot.x + Math.cos(a) * far, y, foot.z + Math.sin(a) * far), size: 0.03 + chance(seed + i * 7) * 0.05, color: DIRT });
  }
  if (kind === 'elemental') for (let i = 0; i < 9; i++) fx.add({ shape: 'flame', at: V(foot.x + (chance(seed + i) - 0.5) * 1.1, 0.25 + q * 0.6, foot.z + (chance(seed + i * 3) - 0.5) * 0.8), size: 0.7 * glow, color: tint, power: 3, alpha: glow, add: 1, seed: i, along: UP, stretch: 1.8 });
  light(V(foot.x, 0.7, foot.z + 0.4), tint, 16 * glow);
}

/** A Druid stops pretending to be a person. */
export function transform(s: Struck): void {
  const { fx, light, foot, tall, q, seconds, seed } = s;
  const tint = MAGIC.druid!;
  const out = 1 - q;
  for (let i = 0; i < 44; i++) {
    const t = clamp(q * 1.4 - chance(seed + i) * 0.4);
    if (t <= 0 || t >= 1) continue;
    const a = i * 2.4 + t * 8;
    const r = tall * (0.15 + 0.5 * t);
    fx.add({ shape: 'drop', at: V(foot.x + Math.cos(a) * r, chance(seed + i * 3) * tall + t * 0.8, foot.z + Math.sin(a) * r), size: 0.06, color: i % 3 ? color('#4d7a22') : color('#9a6a22'), power: 1.6, along: V(Math.cos(a + 1), 0.4, Math.sin(a)), stretch: 2 });
  }
  for (let i = 0; i < 8; i++) fx.add({ shape: 'smoke', at: V(foot.x + (chance(seed + i) - 0.5) * tall, chance(seed + i * 2) * tall * 0.8, foot.z + 0.4), size: 1.4 * (0.4 + q), color: tint, power: 1.2, alpha: out * 0.7, add: 1, seed: i });
  fx.add({ shape: 'ring', at: V(foot.x, 0.05, foot.z), size: 1 + q * 4, color: tint, power: 2.6, alpha: out, add: 1, flat: true, spin: seconds });
  light(V(foot.x, 1, foot.z + 0.9), tint, 55 * out * out);
}
