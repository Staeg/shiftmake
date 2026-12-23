/** A land with its gate standing in it, and everything there that moves by itself. */
import * as THREE from 'three';
import type { ClassId, SummonId } from '../engine/content.ts';
import type { Actor } from './actor.ts';
import { LOOKS, WEATHER, type LandId } from './lands.ts';
import { MAGIC, UP, bowstring } from './magic.ts';
import { NOISE, skin, type Skin } from './material.ts';
import type { Model } from './model.ts';
import type { Loan, Studio } from './studio.ts';
import { World } from './world.ts';

const color = (s: string) => new THREE.Color(s);
const FLAME = color('#ff8c2e');
const EYE = new THREE.Vector3(0, 2.1, 13);

/** Where the land's own pieces are cut apart. Shared by every picture of the same land. */
const pieces = new WeakMap<Model, { key: string; geometry: THREE.BufferGeometry; box: THREE.Box3 }[]>();

export class Place {
  readonly world: World;
  readonly land: LandId;
  private readonly studio: Studio;
  private readonly big: boolean;
  /** Far-off things that turn or drift. */
  private movers: { mesh: THREE.Object3D; axis: THREE.Vector3; speed: number; bob: number; seed: number }[] = [];
  private rift?: THREE.ShaderMaterial;
  private skins: Skin[] = [];

  private constructor(studio: Studio, land: LandId, big: boolean, loan: Loan) {
    this.studio = studio;
    this.land = land;
    this.big = big;
    this.world = new World(studio, land, big, loan);
  }

  /** `big` places fill the screen; the others are windows on a page. */
  static async create(studio: Studio, land: LandId, big: boolean): Promise<Place> {
    const made = new Place(studio, land, big, await studio.borrow(land, big));
    try {
      await made.load();
    } catch (error) {
      made.dispose();
      throw error;
    }
    return made;
  }

  private async load(): Promise<void> {
    const [gate, plain] = await Promise.all([this.studio.library.load('gate'), this.studio.library.load(`land_${this.land}`)]);
    const material = skin(gate);
    this.skins.push(material);
    const stand = new THREE.Mesh(gate.geometry, material);
    stand.position.set(0, -0.15, -10.2);
    stand.scale.setScalar(1.2);
    stand.castShadow = stand.receiveShadow = true;
    stand.add(this.makeRift(gate.info.center as number[], gate.info.radius as number));
    this.world.scene.add(stand);
    this.setScenery(plain);
  }

  /** `quake` counts the seconds since the ground jolted; 0 when it is still. `surge` makes the Rift flare. */
  animate(seconds: number, quake = 0, surge = 0): void {
    WEATHER[this.land](this.studio.fx, seconds, this.studio.low || !this.big ? 26 : 60, quake);
    this.moveScenery(seconds, quake);
    this.world.fissures.value = LOOKS[this.land].floor.lit * (0.8 + 0.2 * Math.sin(seconds * 1.3) + (quake > 0 ? 3 * Math.exp(-quake * 2.2) : 0));
    this.world.riftLight.intensity = 34 * (0.9 + 0.1 * Math.sin(seconds * 5.1) * Math.sin(seconds * 1.7));
    if (this.rift) {
      this.rift.uniforms.time!.value = seconds % 900;
      this.rift.uniforms.surge!.value = surge;
    }
  }

  dispose(): void {
    this.skins.forEach((m) => m.dispose());
    this.rift?.dispose();
    this.world.dispose();
  }

  /** Splits the scenery into what stays put and what turns or drifts, going by the names it was sculpted with. */
  private setScenery(model: Model): void {
    const { scene } = this.world;
    const material = skin(model);
    this.skins.push(material);
    for (const { key, geometry, box } of piecesOf(model)) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      // Giants on the horizon would only waste the shadow map.
      mesh.castShadow = !key || box.max.z > -12;
      mesh.frustumCulled = false;
      if (!key) {
        scene.add(mesh);
        continue;
      }
      const middle = box.getCenter(new THREE.Vector3());
      const pivot = new THREE.Group();
      pivot.position.copy(middle);
      // In thick fog the giants come closer and smaller: they look the same size, but can be seen.
      if (this.land === 'haze') {
        pivot.position.sub(EYE).multiplyScalar(0.5).add(EYE);
        pivot.scale.setScalar(0.5);
      }
      mesh.position.copy(middle).negate();
      pivot.add(mesh);
      scene.add(pivot);
      const seed = Number(/\d+/.exec(key)![0]);
      const size = box.getSize(new THREE.Vector3());
      const spin = key.startsWith('spin');
      // Rings turn about their own flat side: the direction in which they are thinnest.
      const tilt = [[62, 18], [24, -30], [80, 40]][seed] ?? [0, 0];
      const axis = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), (tilt[0]! * Math.PI) / 180).applyAxisAngle(new THREE.Vector3(0, 1, 0), (tilt[1]! * Math.PI) / 180);
      this.movers.push({ mesh: pivot, axis: spin ? axis : new THREE.Vector3(0, 1, 0), speed: spin ? 0.16 * (seed % 2 ? -1.4 : 1) : 0, bob: spin ? 0 : Math.min(0.9, size.y * 0.06), seed });
    }
  }

  private moveScenery(seconds: number, quake: number): void {
    for (const m of this.movers) {
      const { y } = (m.mesh.userData.home ??= m.mesh.position.clone()) as THREE.Vector3;
      if (m.speed) m.mesh.quaternion.setFromAxisAngle(m.axis, seconds * m.speed);
      else {
        m.mesh.position.y = y + Math.sin(seconds * 0.45 + m.seed * 2.1) * m.bob - (quake > 0 ? 0.3 * Math.exp(-quake * 3) * Math.sin(quake * 20) : 0);
        m.mesh.rotation.set(Math.sin(seconds * 0.31 + m.seed) * 0.03, Math.sin(seconds * 0.17 + m.seed * 3) * 0.07, Math.sin(seconds * 0.27 + m.seed * 5) * 0.03);
      }
    }
  }

  private makeRift(center: number[], radius: number): THREE.Mesh {
    this.rift = riftMaterial(this.land);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.04, radius * 2.04), this.rift);
    this.world.own.push(mesh.geometry);
    mesh.position.set(center[0]!, center[1]!, center[2]!);
    mesh.renderOrder = 1;
    return mesh;
  }
}

/** The hole in the world, inside its gate. */
export function riftMaterial(land: LandId): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: { value: 0 }, surge: { value: 0 }, rim: { value: color(LOOKS[land].rift) } },
    vertexShader: 'varying vec2 at; void main() { at = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float time, surge; uniform vec3 rim; varying vec2 at; ${NOISE}
      void main() {
        float r = length(at), a = atan(at.y, at.x);
        // Everything inside is pulled round and down, like water into a drain.
        float turn = a + 2.4 / (r + .35) - time * .16; vec2 q = vec2(cos(turn), sin(turn)) * (r * 2.2 + time * .05);
        float n = fbm3(q * 1.5 + 3.), m = fbm(q * 3.4 - time * .11 + n * 2.);
        float ragged = r + (fbm3(vec2(cos(a), sin(a)) * 2.4 + vec2(9., time * .3)) - .5) * .34;
        float inside = smoothstep(.99, .93, ragged);
        vec3 c = mix(vec3(.012, .006, .022), vec3(.20, .055, .26), smoothstep(.42, .8, m));
        c += rim * vec3(1., .75, .5) * pow(smoothstep(.50, .86, n * .6 + m * .5), 2.) * 1.5 * smoothstep(.15, .9, r);
        c += mix(rim, vec3(1., .8, .5), .25) * exp(-abs(ragged - .93) * 26.) * (1.3 + surge * 4.);
        // Far off, something with a great many lights for eyes.
        vec2 g = at * 9.; vec2 i = floor(g); vec2 o = hash2(i) ; float blink = smoothstep(.2, .5, sin(time * (.3 + o.x * .5) + o.y * 40.));
        c += vec3(1., .75, .4) * smoothstep(.13, .0, length(fract(g) - .25 - o * .5)) * step(.86, hash1(i + 4.)) * blink * smoothstep(.75, .3, r) * 2.4;
        gl_FragColor = vec4(c, inside);
      }`,
  });
}

/** What portraits stand in front of, across the whole picture. */
export function smokeMaterial(tint: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false, uniforms: { time: { value: 0 }, tint: { value: tint } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `uniform float time; uniform vec3 tint; varying vec2 at; ${NOISE}
      void main() {
        vec2 q = at * vec2(1., 1.2) + vec2(0., -time * .03); float n = fbm3(q * 1.3 + fbm3(q * 1.7 + 4.) * 1.8);
        float glow = exp(-dot(at - vec2(.1, .25), at - vec2(.1, .25)) * 1.7);
        vec3 c = mix(vec3(.010, .008, .012), tint * .32 + .012, glow * (.25 + n * 1.1));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
}

/** Splits scenery into what stays put and what turns or drifts, going by the names it was sculpted with. */
export function piecesOf(model: Model): { key: string; geometry: THREE.BufferGeometry; box: THREE.Box3 }[] {
  const known = pieces.get(model);
  if (known) return known;
  const groups = new Map<string, [number, number][]>();
  for (const [name, first, count] of (model.info.parts as [string, number, number][] | undefined) ?? [['all', 0, model.geometry.index!.count / 3] as [string, number, number]]) {
    const key = /^(spin|float|seat|prop)\d+/.exec(name)?.[0] ?? '';
    groups.set(key, [...(groups.get(key) ?? []), [first, count]]);
  }
  const index = model.geometry.index!.array;
  const made = [...groups].map(([key, ranges]) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(model.geometry.attributes)) geometry.setAttribute(name, attribute as THREE.BufferAttribute);
    const picked = new Uint16Array(ranges.reduce((n, r) => n + r[1] * 3, 0));
    let at = 0;
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const [first, count] of ranges) for (let i = first * 3; i < (first + count) * 3; i++) {
      picked[at++] = index[i]!;
      box.expandByPoint(v.fromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute, index[i]!));
    }
    geometry.setIndex(new THREE.BufferAttribute(picked, 1));
    return { key, geometry, box };
  });
  pieces.set(model, made);
  return made;
}

/** The fires, lights and strings someone carries. Call after posing them. */
export function flames(fx: Studio['fx'], actor: Actor, cls: string, seconds: number): void {
  const { info } = actor;
  const size = (info.gear as number) ?? 1;
  const blaze = (info.blaze as number) ?? 1;
  const tint = MAGIC[cls as ClassId | SummonId];
  for (const p of info.flames ?? []) fx.add({ shape: 'flame', at: actor.wear('head', p), size: 0.1 * blaze * size, color: blaze > 1 ? tint ?? FLAME : FLAME, power: blaze > 1 ? 3.4 : 5, add: 1, seed: p[0] * 50 + p[2] * 20, along: UP, stretch: 1.7 });
  for (const p of (info.packflames as [number, number, number][] | undefined) ?? []) fx.add({ shape: 'flame', at: actor.wear('chest', p), size: 0.085 * size, color: MAGIC.necromancer!, power: 4, add: 1, seed: p[0] * 9, along: UP, stretch: 1.7 });
  if (info.weapon === 'staff' && tint) {
    const at = actor.where('weapon', [0, 0.70 * size, 0]);
    if (cls === 'necromancer' || cls === 'elementalist') fx.add({ shape: 'flame', at: at.clone().add(new THREE.Vector3(0, 0.05, 0)), size: 0.26 * size, color: tint, power: 2.6, add: 1, seed: 8, along: UP, stretch: 1.5 });
    fx.add({ shape: 'soft', at, size: 0.85 * size, color: tint, power: 0.45, alpha: 0.8 + 0.2 * Math.sin(seconds * (cls === 'priest' ? 2 : 9)), add: 1 });
  }
  if (cls === 'elemental') for (let i = 0; i < 5; i++) fx.add({ shape: 'flame', at: actor.where(i % 2 ? 'chest' : 'hips', [Math.sin(i * 2.4) * 0.14, i % 2 ? 1.45 : 0.9 - i * 0.08, 0.06]), size: 0.34, color: MAGIC.elementalist!, power: 1.8, alpha: 0.8, add: 1, seed: i * 2.2, along: UP, stretch: 1.6 });
  if (info.weapon === 'bow') string(fx, actor, size);
}

/** Drawn while the right hand is near it. */
function string(fx: Studio['fx'], actor: Actor, size: number): void {
  const { drawn } = actor;
  const tip = (y: number) => actor.where('off', [0, y * size, -0.155 * size]);
  bowstring(fx, tip(0.83), tip(-0.83), actor.where('weapon', [0, 0, 0]), actor.where('off', [0, 0.02, 0.02]), drawn);
}
