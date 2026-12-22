/**
 * Particles, trails and flashes, rebuilt from scratch every frame. Each one is
 * placed by arithmetic on the battle time, so rewinding needs nothing special.
 */
import * as THREE from 'three';
import { NOISE } from './material.ts';

export type Shape = 'soft' | 'drop' | 'smoke' | 'spark' | 'ring' | 'flame' | 'stain' | 'star';
const SHAPES: Record<Shape, number> = { soft: 0, drop: 1, smoke: 2, spark: 3, ring: 4, flame: 5, stain: 6, star: 7 };

export interface Bit {
  shape: Shape;
  at: THREE.Vector3;
  size: number;
  color: THREE.Color;
  /** Brightness multiplier; above 1 it blooms. */
  power?: number;
  alpha?: number;
  /** 1 adds light, 0 covers what is behind. */
  add?: number;
  /** World-space direction to stretch along, for sparks and drops. */
  along?: THREE.Vector3;
  stretch?: number;
  spin?: number;
  seed?: number;
  /** Lies flat on the ground instead of facing the camera. */
  flat?: boolean;
}

const MAX = 1800;
const RODS = 400;

export class Effects {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private count = 0;
  private place = new Float32Array(MAX * 4);
  private tint = new Float32Array(MAX * 4);
  private kind = new Float32Array(MAX * 4);
  private axis = new Float32Array(MAX * 4);
  private geometry: THREE.InstancedBufferGeometry;
  private ribbons: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; used: boolean }[] = [];

  /** Solid sticks: arrows, strings, roots. Cones share the shape with one end pinched. */
  private rods = [false, true].map((pointed) => {
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(pointed ? 0.02 : 1, 1, 1, 6, 1), new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.1 }), RODS);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.setColorAt(0, new THREE.Color());
    mesh.count = 0;
    return mesh;
  });

  constructor() {
    this.group.add(...this.rods);
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = (this.geometry = new THREE.InstancedBufferGeometry());
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position!);
    g.setAttribute('uv', quad.attributes.uv!);
    for (const [name, array] of [['place', this.place], ['tint', this.tint], ['kind', this.kind], ['axis', this.axis]] as const) {
      g.setAttribute(name, new THREE.InstancedBufferAttribute(array, 4).setUsage(THREE.DynamicDrawUsage));
    }
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { time: this.time },
      vertexShader: /* glsl */ `
        attribute vec4 place, tint, kind, axis; varying vec2 at; varying vec4 color; varying vec4 what; varying float high, wide;
        void main() {
          at = uv * 2. - 1.; wide = axis.w < 0. ? 0. : place.w; color = tint; what = kind;
          vec3 world;
          if (axis.w < 0.) { // flat on the ground
            float c = cos(kind.z), s = sin(kind.z); vec2 q = mat2(c, s, -s, c) * position.xy * place.w;
            world = place.xyz + vec3(q.x, 0., q.y);
          } else if (axis.w > 0.) { // stretched along a direction, turned to the camera
            vec3 d = normalize(axis.xyz + 1e-5), side = normalize(cross(d, cameraPosition - place.xyz));
            world = place.xyz + side * position.x * place.w + d * position.y * place.w * axis.w;
          } else {
            float c = cos(kind.z), s = sin(kind.z); vec2 q = mat2(c, s, -s, c) * position.xy * place.w;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            world = place.xyz + right * q.x + up * q.y;
          }
          high = world.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time; varying vec2 at; varying vec4 color; varying vec4 what; varying float high, wide; ${NOISE}
        void main() {
          float r = length(at), a = 0.; vec3 c = color.rgb; float seed = what.w; float soften = step(3., wide);
          int k = int(what.x + .5);
          if (k == 0) a = pow(max(0., 1. - r), 2.2);
          else if (k == 1) { a = smoothstep(1., .72, r); vec3 n = vec3(at, sqrt(max(0., 1. - r * r))); c = c * (.35 + .8 * max(0., dot(n, normalize(vec3(-.4, .8, .5))))) + .35 * pow(max(0., dot(n, normalize(vec3(-.3, .7, .6)))), 18.); }
          else if (k == 2) { float n = fbm3(at * 1.4 + seed * 17. + time * .05); a = smoothstep(1., .1, r + (n - .5) * 1.1) * .9; c *= .55 + n; a *= mix(1., smoothstep(0., .9, high), soften); }
          else if (k == 3) { a = smoothstep(1., 0., abs(at.x)) * smoothstep(1., .2, abs(at.y)); a *= a; }
          else if (k == 4) { a = smoothstep(.16, 0., abs(r - .8)) * (.6 + .6 * fbm3(at * 3. + seed * 9.)); }
          else if (k == 5) { vec2 q = at; q.x += (fbm3(vec2(q.x * 1.5 + seed, q.y * 1.2 - time * 2.6)) - .5) * (.5 + q.y * .7); float w = .55 * sqrt(clamp((q.y + 1.) * .9, 0., 1.)) * (1. - smoothstep(-.3, 1., q.y)); a = smoothstep(w, w * .25, abs(q.x)) * step(-1., q.y); c = mix(c, vec3(1., .93, .75) * max(c.r, max(c.g, c.b)), smoothstep(.5, 0., abs(q.x) + q.y * .4 + .2)); }
          else if (k == 6) { float n = fbm(at * 2.3 + seed * 31.); a = smoothstep(.62, .5, r * (.75 + n * .9)); a = max(a, smoothstep(.76, .8, vnoise(at * 7. + seed * 50.)) * smoothstep(1., .6, r)); }
          else { float s = max(0., 1. - abs(at.x) * 9.) * (1. - abs(at.y)) + max(0., 1. - abs(at.y) * 9.) * (1. - abs(at.x)); a = clamp(s + pow(max(0., 1. - r), 4.) * 1.5, 0., 1.5); }
          a *= color.a;
          if (a < .003) discard;
          gl_FragColor = vec4(c * a, a * (1. - what.y));
        }`,
    });
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    this.group.add(mesh);
  }

  begin(seconds: number): void {
    this.count = 0;
    for (const r of this.rods) r.count = 0;
    this.time.value = seconds % 1000;
    for (const r of this.ribbons) r.used = false;
  }

  add(bit: Bit): void {
    if (this.count >= MAX || (bit.alpha ?? 1) <= 0.004 || bit.size <= 0) return;
    const i = this.count++ * 4;
    const power = bit.power ?? 1;
    this.place.set([bit.at.x, bit.at.y, bit.at.z, bit.size], i);
    this.tint.set([bit.color.r * power, bit.color.g * power, bit.color.b * power, bit.alpha ?? 1], i);
    this.kind.set([SHAPES[bit.shape], bit.add ?? 0, bit.spin ?? 0, bit.seed ?? 0], i);
    this.axis.set(bit.flat ? [0, 0, 0, -1] : bit.along ? [bit.along.x, bit.along.y, bit.along.z, bit.stretch ?? 1] : [0, 0, 0, 0], i);
  }

  rod(from: THREE.Vector3, to: THREE.Vector3, radius: number, tint: string, pointed = false): void {
    const mesh = this.rods[pointed ? 1 : 0]!;
    if (mesh.count >= RODS) return;
    const d = to.clone().sub(from);
    const long = d.length();
    if (long < 1e-4) return;
    const m = new THREE.Matrix4().compose(from.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(long)), new THREE.Vector3(radius, long, radius));
    mesh.setMatrixAt(mesh.count, m);
    mesh.setColorAt(mesh.count, new THREE.Color(tint));
    mesh.count++;
  }

  /** The smear a weapon leaves: pairs of (inner, outer) points, newest first. */
  ribbon(pairs: [THREE.Vector3, THREE.Vector3][], color: THREE.Color, alpha: number): void {
    if (pairs.length < 2 || alpha <= 0.01) return;
    let slot = this.ribbons.find((r) => !r.used);
    if (!slot) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(64 * 2), 2).setUsage(THREE.DynamicDrawUsage));
      geometry.setIndex(Array.from({ length: 31 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
      const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { color: { value: new THREE.Color() }, alpha: { value: 1 } },
        vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform vec3 color; uniform float alpha; varying vec2 at; ${NOISE}
          void main() { float edge = pow(max(0., at.y), 3.) * .5 + 2.2 * smoothstep(.88, .97, at.y) * smoothstep(1., .97, at.y); float tail = pow(max(0., 1. - at.x), 1.6);
            float grain = .55 + .9 * vnoise(vec2(at.x * 3., at.y * 26.)); gl_FragColor = vec4(color * edge * tail * grain * alpha, 1.); }`,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.ribbons.push((slot = { mesh, used: true }));
    }
    slot.used = true;
    const { geometry, material } = slot.mesh;
    const n = Math.min(32, pairs.length);
    const position = geometry.attributes.position as THREE.BufferAttribute;
    const uv = geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      position.setXYZ(i * 2, ...pairs[i]![0].toArray());
      position.setXYZ(i * 2 + 1, ...pairs[i]![1].toArray());
      uv.setXY(i * 2, i / (n - 1), 0);
      uv.setXY(i * 2 + 1, i / (n - 1), 1);
    }
    position.needsUpdate = uv.needsUpdate = true;
    geometry.setDrawRange(0, (n - 1) * 6);
    material.uniforms.color!.value.copy(color);
    material.uniforms.alpha!.value = alpha;
  }

  end(): void {
    for (const r of this.rods) {
      r.visible = r.count > 0;
      r.instanceMatrix.needsUpdate = true;
      r.instanceColor!.needsUpdate = true;
    }
    this.geometry.instanceCount = this.count;
    for (const name of ['place', 'tint', 'kind', 'axis']) {
      const a = this.geometry.attributes[name] as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
    for (const r of this.ribbons) r.mesh.visible = r.used;
  }
}

/** Repeatable randomness for effects. */
export function chance(n: number): number {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
}
