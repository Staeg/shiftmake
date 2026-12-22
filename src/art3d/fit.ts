/**
 * Dresses a body. Outfits are cut for a human; here each piece is moved onto
 * another race's skeleton, bone by bone: turned to that bone's direction,
 * stretched to its length and let out to its girth. Because all 98 combinations
 * are made this way, a race always looks like itself, and so does a class.
 */
import * as THREE from 'three';
import type { Model, ModelInfo } from './model.ts';

type V3 = [number, number, number];

/** Which body parts an outfit covers completely, by the start of their names. */
export interface GearInfo extends ModelInfo {
  hides?: string[];
}

/** The human skull that hats are made around. */
const SKULL: V3 = [0, 1.735, 0.012];

const TAIL: Record<string, string> = {
  hips: 'spine', spine: 'chest', chest: 'neck', neck: 'head', 'clav.L': 'arm.L', 'arm.L': 'fore.L', 'fore.L': 'hand.L', 'clav.R': 'arm.R', 'arm.R': 'fore.R', 'fore.R': 'hand.R',
  'leg.L': 'shin.L', 'shin.L': 'foot.L', 'leg.R': 'shin.R', 'shin.R': 'foot.R', cape1: 'cape2', cape2: 'cape3', cape3: 'cape4', front1: 'front2', back1: 'back2',
};

function joints(info: ModelInfo): Map<string, THREE.Vector3> {
  return new Map(info.bones!.map(([name, , x, y, z]) => [name, new THREE.Vector3(x, y, z)]));
}

function facing(from: THREE.Vector3, to: THREE.Vector3): THREE.Matrix4 {
  const y = to.clone().sub(from).normalize();
  const z = new THREE.Vector3(0, 0, 1);
  z.addScaledVector(y, -z.dot(y)).normalize();
  return new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z);
}

/** For every bone, how a point near it on a human moves to the same place on this body. */
export function tailor(gear: ModelInfo, body: ModelInfo): THREE.Matrix4[] {
  const from = joints(gear);
  const to = joints(body);
  const fit = body.fit as Record<string, V3>;
  const skull = new THREE.Vector3(...(body.skull as V3));
  const size = body.gear as number;
  return gear.bones!.map(([name]) => {
    const key = name.replace(/\.[LR]$/, '').replace(/\d$/, '');
    if (key === 'weapon' || key === 'off') return new THREE.Matrix4().makeScale(size, size, size);
    const s = fit[key] ?? [1, 1, 1];
    const a = from.get(name)!;
    const b = to.get(name) ?? a;
    const m = new THREE.Matrix4();
    if (key === 'head' || key === 'jaw') {
      return m.makeTranslation(...skull.toArray()).scale(new THREE.Vector3(...s)).multiply(new THREE.Matrix4().makeTranslation(-SKULL[0], -SKULL[1], -SKULL[2]));
    }
    const scale = new THREE.Matrix4().makeScale(...s);
    const next = TAIL[name];
    // Feet, hands and the pelvis keep their upright frame; long bones turn with the limb.
    if (next && key !== 'hips') {
      const turn = facing(b, to.get(next)!).multiply(scale).multiply(facing(a, from.get(next)!).transpose());
      if (/cape|front|back/.test(key)) {
        // Hanging cloth is only moved, widened and lengthened.
        const long = to.get(next)!.distanceTo(b) / from.get(next)!.distanceTo(a);
        turn.makeScale(s[0], long, 1);
      }
      m.copy(turn);
    } else if (/cape|front|back/.test(key)) m.makeScale(s[0], (body.bones!.find((x) => x[0] === 'hips')![3] ?? 1) / 0.98, 1);
    else m.copy(scale);
    return m.setPosition(b).multiply(new THREE.Matrix4().makeTranslation(-a.x, -a.y, -a.z));
  });
}

/** A copy of an outfit's shape, recut for this body. Textures are shared by everyone who wears it. */
export function dress(gear: Model, body: Model): THREE.BufferGeometry {
  const map = tailor(gear.info, body.info).map((m) => m.elements);
  // Bones may be numbered differently in files made at different times.
  const index = new Map(body.info.bones!.map((b, i) => [b[0], i]));
  const rename = gear.info.bones!.map((b) => index.get(b[0]) ?? 0);
  const g = gear.geometry;
  const p = g.attributes.position!.array;
  const n = g.attributes.normal!.array;
  const bone = g.attributes.skinIndex!.array;
  const weight = g.attributes.skinWeight!.array;
  const count = g.attributes.position!.count;
  const position = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const bones = new Uint8Array(count * 4);
  const m = new Float64Array(12);
  // Wide brims are worn pushed back, so the face under them can always be seen.
  const hat = new Uint8Array(count);
  for (const [name, start, many] of (gear.info.parts as [string, number, number][] | undefined) ?? []) {
    if (/hat$/.test(name)) for (let i = start * 3; i < (start + many) * 3; i++) hat[g.index!.array[i]!] = 1;
  }
  const lift = -0.27;
  const [cos, sin] = [Math.cos(lift), Math.sin(lift)];
  for (let v = 0; v < count; v++) {
    m.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = weight[v * 4 + k]! / 255;
      const b = bone[v * 4 + k]!;
      bones[v * 4 + k] = rename[b]!;
      if (!w) continue;
      const e = map[b]!;
      for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[c * 3 + r]! += w * e[c * 4 + r]!;
    }
    const x = p[v * 3]!;
    let y = p[v * 3 + 1]!;
    let z = p[v * 3 + 2]!;
    let ny = n[v * 4 + 1]!;
    let nz = n[v * 4 + 2]!;
    if (hat[v]) {
      [y, z] = [SKULL[1] + (y - SKULL[1]) * cos - (z - SKULL[2]) * sin, SKULL[2] + (y - SKULL[1]) * sin + (z - SKULL[2]) * cos];
      [ny, nz] = [ny * cos - nz * sin, ny * sin + nz * cos];
    }
    for (let r = 0; r < 3; r++) position[v * 3 + r] = m[r]! * x + m[3 + r]! * y + m[6 + r]! * z + m[9 + r]!;
    // Normals turn by the cofactors, so stretched plates still catch the light properly.
    const [a, b, c, d, e, f, g2, h, i] = m as unknown as number[];
    const nx = n[v * 4]!;
    const ox = (e! * i! - f! * h!) * nx + (c! * h! - b! * i!) * ny + (b! * f! - c! * e!) * nz;
    const oy = (f! * g2! - d! * i!) * nx + (a! * i! - c! * g2!) * ny + (c! * d! - a! * f!) * nz;
    const oz = (d! * h! - e! * g2!) * nx + (b! * g2! - a! * h!) * ny + (a! * e! - b! * d!) * nz;
    const L = 127 / (Math.hypot(ox, oy, oz) || 1);
    normal[v * 4] = ox * L;
    normal[v * 4 + 1] = oy * L;
    normal[v * 4 + 2] = oz * L;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  out.setAttribute('uv', g.attributes.uv!);
  out.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  out.setAttribute('skinWeight', g.attributes.skinWeight!);
  out.setIndex(g.index);
  out.computeBoundingSphere();
  return out;
}

/** The body without whatever the outfit covers, so skin can never poke through armor. */
export function undress(body: Model, hides: string[]): THREE.BufferGeometry {
  const parts = (body.info.parts as [string, number, number][] | undefined) ?? [];
  const all = body.geometry.index!.array;
  const keep: number[] = [];
  for (const [name, start, count] of parts) {
    if (hides.some((h) => name.startsWith(h))) continue;
    for (let i = start * 3; i < (start + count) * 3; i++) keep.push(all[i]!);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(body.geometry.attributes)) out.setAttribute(name, attribute);
  out.setIndex(new THREE.BufferAttribute(new Uint16Array(keep), 1));
  out.boundingSphere = body.geometry.boundingSphere;
  return out;
}
