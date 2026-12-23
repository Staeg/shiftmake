/**
 * The company's camp between the Rifts: everyone who has not been sent anywhere sits around the fire.
 * Each Unit keeps its seat for as long as the company does not grow, so an empty seat is somebody in a Rift.
 */
import * as THREE from 'three';
import { seats } from '../art/seats.ts';
import { clamp, lerp } from '../art/time.ts';
import { Actor, figure } from './actor.ts';
import { CREST } from './cast.ts';
import { chance, type Effects } from './fx.ts';
import { skin, type Skin } from './material.ts';
import type { ModelInfo } from './model.ts';
import { blend, idle, march, type Style3D } from './moves.ts';
import { phaseOf } from './order.ts';
import { flames, piecesOf } from './place.ts';
import { sit } from './sit.ts';
import type { Loan, Studio } from './studio.ts';
import { World } from './world.ts';

export interface Sitter {
  /** "race/class". Nobody has two of the same. */
  who: string;
  /** In a Rift: only the empty seat is here. */
  away?: boolean;
  /** Being carried off or brought back: shown as a ghost. */
  ghost?: boolean;
}

interface Member extends Sitter {
  actor: Actor | null;
  seat: THREE.Object3D;
  spot: THREE.Vector3;
  at: THREE.Vector3;
  yaw: number;
  /** How much of it has burned away: 0 whole, 1 gone. */
  gone: number;
  /** 0 seated, 1 on its feet. */
  up: number;
  settled: boolean;
}

const CALM = { jolt: 0, hush: 0 };
const BLACK = new THREE.Color('#000000');
const FIRE = new THREE.Color('#ff7a22');
const HOT = new THREE.Color('#ffc46a');
const SMOKE = new THREE.Color('#3a2f33');
const UP = new THREE.Vector3(0, 1, 0);
const GHOST = 0.42;
/** How far down the camera looks, in radians. */
const PITCH = 0.62;

/** Turned to the fire, but never so far that the viewer loses their face. */
const facing = (x: number, z: number) => clamp(Math.atan2(-x, -z + 1.6), -1.25, 1.25);

export class Hearth {
  private readonly studio: Studio;
  private readonly world: World;
  private skin!: Skin;
  private kit!: { step: number; pieces: ReturnType<typeof piecesOf> };
  private props: { mesh: THREE.Object3D; x: number; z: number }[] = [];
  private members: Member[] = [];
  private shape = 0;
  private frame: { x: number; y: number; back: number } | null = null;
  private last = 0;
  private closed = false;
  private restless = true;
  /** Where everyone was in the latest picture, in CSS pixels. */
  readonly boxes = new Map<string, { x: number; y: number; w: number; h: number }>();

  private constructor(studio: Studio, loan: Loan) {
    this.studio = studio;
    const world = (this.world = new World(studio, 'decay', false, loan));
    world.scene.getObjectByName('sky')!.visible = false;
    // Night: a cold moon, and the fire does the rest.
    world.key.color.set('#9fb4e6');
    world.key.intensity = 8.5;
    world.key.position.set(-4, 8, 7);
    world.back.color.set('#7f8fd0');
    world.back.intensity = 2.2;
    world.back.position.set(3, 4, -8);
    world.scene.environmentIntensity = 1.8;
    (world.scene.fog as THREE.FogExp2).color.set('#141018');
    (world.scene.fog as THREE.FogExp2).density = 0.012;
    world.riftLight.color.set('#ff8a3a');
    world.riftLight.position.set(0, 1.5, 0.35);
    world.riftLight.distance = 15;
    world.riftLight.decay = 1.35;
  }

  /** Opens with the fire. People take their seats as they load. */
  static async create(studio: Studio): Promise<Hearth> {
    const made = new Hearth(studio, await studio.borrow('decay', false));
    try {
      const model = await studio.library.load('camp');
      made.skin = skin(model);
      made.kit = { step: (model.info as ModelInfo & { step: number }).step, pieces: piecesOf(model) };
      const fire = made.piece('');
      // No leg of the tripod between the flames and the viewer.
      fire.rotation.y = Math.PI / 3;
      made.world.scene.add(fire);
      for (let i = 0; i < 5; i++) {
        const mesh = made.piece(`prop${i}`);
        made.world.scene.add(mesh);
        made.props.push({ mesh, x: 0, z: 0 });
      }
      await studio.prepare(made.world);
    } catch (error) {
      made.dispose();
      throw error;
    }
    return made;
  }

  /** One thing from the camp's kit, standing on its own middle. */
  private piece(key: string): THREE.Object3D {
    const { step, pieces } = this.kit;
    const { geometry } = pieces.find((p) => p.key === key)!;
    const mesh = new THREE.Mesh(geometry, this.skin);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const slot = !key ? 0 : key.startsWith('seat') ? Number(key.slice(4)) + 1 : Number(key.slice(4)) + 5;
    mesh.position.x = -slot * step;
    const pivot = new THREE.Group();
    pivot.add(mesh);
    return pivot;
  }

  /** Who belongs to the company, in roster order, and where they are. */
  async plan(sitters: Sitter[]): Promise<void> {
    const gone = this.members.filter((m) => !sitters.some((s) => s.who === m.who));
    for (const m of gone) this.drop(m);
    for (const s of sitters) {
      const old = this.members.find((m) => m.who === s.who);
      if (old) Object.assign(old, { away: s.away, ghost: s.ghost });
      else {
        const seat = this.piece(`seat${Math.floor(chance(this.members.length * 3.7 + 2) * 3.99)}`);
        this.world.scene.add(seat);
        this.members.push({ ...s, actor: null, seat, spot: new THREE.Vector3(), at: new THREE.Vector3(), yaw: 0, gone: 1, up: 0, settled: false });
      }
    }
    this.members.sort((a, b) => sitters.findIndex((s) => s.who === a.who) - sitters.findIndex((s) => s.who === b.who));
    this.shape = 0;
    this.restless = true;
    await Promise.all(this.members.filter((m) => !m.actor).map(async (m) => {
      const f = await figure(this.studio.library, m.who);
      if (this.closed || m.actor || !this.members.includes(m)) return;
      m.actor = new Actor(f);
      m.actor.look.ember.value.set(CREST[m.who.split('/')[1]!] ?? '#ff7a2a');
      this.world.scene.add(m.actor.mesh);
      m.settled = false;
      this.shape = 0;
      this.restless = true;
    }));
  }

  private drop(m: Member): void {
    m.actor?.dispose();
    m.seat.removeFromParent();
    this.members.splice(this.members.indexOf(m), 1);
  }

  busy(): boolean {
    return this.restless;
  }

  /** Gives everyone a place, the tall ones further back. */
  private arrange(aspect: number): void {
    const { members } = this;
    const places = seats(members.length, aspect);
    const height = (m: Member) => m.actor?.info.height ?? 1.8;
    const byDepth = places.map((_, i) => i).sort((a, b) => places[a]!.z - places[b]!.z || places[a]!.x - places[b]!.x);
    const byHeight = members.map((_, i) => i).sort((a, b) => height(members[b]!) - height(members[a]!) || a - b);
    byHeight.forEach((who, i) => {
      const m = members[who]!;
      const p = places[byDepth[i]!]!;
      m.spot.set(p.x, 0, p.z);
      if (!m.settled) m.at.copy(m.spot);
      if (m.actor) m.settled = true;
    });
    // The company's things fill the rim, wherever nobody sits.
    const rim = seats(members.length + 34, aspect).slice(members.length).filter((p) => p.z < 0 || Math.abs(p.x) > 1.5);
    const taken: { x: number; z: number }[] = [];
    this.props.forEach((prop, i) => {
      const need = i === 2 ? 2.2 : 1.45;
      const spot = rim.find((p) => (i === 0 || i === 4 || p.z < 0) && [...places, ...taken].every((q) => Math.hypot(p.x - q.x, p.z - q.z) > need) && (i < 2 || Math.sign(p.x || 1) === (i % 2 ? 1 : -1)));
      prop.mesh.visible = !!spot;
      if (!spot) return;
      taken.push(spot);
      prop.mesh.position.set(spot.x, 0, spot.z);
      prop.mesh.rotation.y = facing(spot.x, spot.z) * 0.8;
    });
  }

  /** The camera that just holds everyone inside a diamond as wide and high as the picture, with room for the fire. */
  private look(aspect: number): { x: number; y: number; back: number } {
    const lens = Math.tan((this.world.camera.fov * Math.PI) / 360);
    const [sin, cos] = [Math.sin(PITCH), Math.cos(PITCH)];
    // Measured on the plane through the fire that faces the camera, allowing for distance.
    let back = 0;
    let y = 0;
    const points: [number, number, number][] = [[-1.3, 0, 0], [1.3, 0, 0], [0, 1.6, 0], [0, 0, 1.1]];
    for (const m of this.members) {
      const h = m.actor?.info.height ?? 1.8;
      const tall = Math.max(h * 0.8, ((m.actor?.info.tall as number | undefined) ?? h) * 0.82);
      for (const s of [-1, 1]) points.push([m.spot.x + s * 0.36 * h, tall, m.spot.z], [m.spot.x + s * 0.34 * h, 0, m.spot.z + 0.35 * h]);
    }
    for (let round = 0; round < 8; round++) {
      let [lo, hi] = [Infinity, -Infinity];
      for (const [px, py, pz] of points) {
        const near = back - (pz * cos + py * sin);
        const k = near > 1 ? back / near : 1;
        const v = (py * cos - pz * sin - y) * k;
        // Towards the sides, a diamond has that much less height to give.
        const lean = (Math.abs(px) * k) / aspect;
        lo = Math.min(lo, v - lean);
        hi = Math.max(hi, v + lean);
      }
      y += (lo + hi) / 2;
      back = Math.max(back * 0.2, ((hi - lo) / 2 / lens) * 1.02, 6);
    }
    return { x: 0, y, back };
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, now: number, calm: boolean): void {
    const seconds = now / 1000;
    const { studio, world, members } = this;
    const { fx } = studio;
    const aspect = w / h;
    if (Math.abs(aspect - this.shape) > 0.02) {
      this.arrange(aspect);
      if (this.shape) for (const m of members) m.at.copy(m.spot);
      this.shape = aspect;
    }
    const delta = this.last ? Math.min(0.1, seconds - this.last) : 0;
    this.last = seconds;
    const speed = calm || !delta ? 1 : 1 - Math.exp(-delta * 5);
    const goal = this.look(aspect);
    const f = (this.frame ??= { ...goal });
    f.y += (goal.y - f.y) * speed;
    f.back += (goal.back - f.back) * speed;
    this.restless = Math.abs(f.back - goal.back) > 0.01;

    world.scene.add(fx.group);
    world.resize(w, h);
    // `y` is measured up the picture, so it moves the camera along its own up direction.
    const [sin, cos] = [Math.sin(PITCH), Math.cos(PITCH)];
    const middle = new THREE.Vector3(0, f.y * cos, -f.y * sin);
    world.camera.position.set(0, middle.y + sin * f.back, middle.z + cos * f.back);
    world.camera.lookAt(middle);
    world.camera.updateProjectionMatrix();
    world.camera.updateMatrixWorld();
    fx.begin(seconds);
    const flicker = 0.86 + 0.09 * Math.sin(seconds * 11.3) * Math.sin(seconds * 4.7) + 0.05 * Math.sin(seconds * 23);
    world.riftLight.intensity = 34 * flicker;
    world.riftLight.position.x = 0.05 * Math.sin(seconds * 7.1);
    burn(fx, seconds, flicker, studio.low);

    this.boxes.clear();
    for (const m of members) {
      const scale = this.scaleOf(m);
      m.seat.position.copy(m.spot);
      m.seat.scale.setScalar(scale);
      m.seat.rotation.y = facing(m.spot.x, m.spot.z);
      if (!m.actor) continue;
      this.person(m, seconds, delta, speed, calm);
      if (m.away && !m.ghost && m.gone >= 1) continue;
      const height = m.actor.info.height!;
      const foot = new THREE.Vector3(m.at.x, 0, m.at.z + 0.32 * height).project(world.camera);
      const tall = Math.max(height, (m.actor.info.tall as number | undefined) ?? height);
      const top = new THREE.Vector3(m.at.x, tall * lerp(0.8, 1, m.up), m.at.z).project(world.camera);
      const y = (0.5 - top.y * 0.5) * h;
      const high = (0.5 - foot.y * 0.5) * h - y;
      const wide = Math.max(26, high * 0.72);
      this.boxes.set(m.who, { x: (foot.x * 0.5 + 0.5) * w - wide / 2, y, w: wide, h: high });
    }
    fx.end();
    world.render(seconds, CALM, ctx, w, h);
  }

  private scaleOf(m: Member): number {
    return m.actor?.rig.tall ?? 0.9;
  }

  private person(m: Member, seconds: number, delta: number, speed: number, calm: boolean): void {
    const actor = m.actor!;
    const { fx } = this.studio;
    const goal = m.ghost ? GHOST : m.away ? 1 : 0;
    m.gone += Math.sign(goal - m.gone) * Math.min(Math.abs(goal - m.gone), calm ? 1 : delta * 1.9);
    // Someone called for gets up.
    const left = m.spot.distanceTo(m.at);
    const up = m.ghost || left > 0.15 ? 1 : 0;
    m.up += Math.sign(up - m.up) * Math.min(Math.abs(up - m.up), calm ? 1 : delta * 3.2);
    if (left > 0.02) m.at.addScaledVector(m.spot.clone().sub(m.at), calm ? 1 : Math.min(1, (delta * 1.7) / left) * m.up);
    else m.at.copy(m.spot);
    if (left > 0.02 || m.gone !== goal || m.up !== up) this.restless = true;
    actor.mesh.visible = m.gone < 1;
    if (m.gone >= 1) return;

    const style = (actor.info.weapon ?? 'sword') as Style3D;
    const phase = phaseOf(m.who, 0);
    const walking = left > 0.15;
    const face = walking ? Math.atan2(m.spot.x - m.at.x, m.spot.z - m.at.z) : facing(m.spot.x, m.spot.z);
    m.yaw = m.settled && Math.abs(m.yaw) + Math.abs(face) > 0 ? m.yaw + (face - m.yaw) * (this.restless ? speed : 1) : face;
    actor.mesh.position.copy(m.at);
    actor.mesh.rotation.y = m.yaw;
    actor.look.glow.value = 0.5;
    actor.look.gone.value = m.ghost && m.gone === GHOST ? GHOST + 0.04 * Math.sin(seconds * 2.2) : m.gone;
    const still = calm ? 0 : seconds;
    const stand = walking ? march(style, still, phase, clamp(left * 1.5)) : idle(style, still, phase);
    const smooth = m.up * m.up * (3 - 2 * m.up);
    // Standing up means a step forward, off the seat.
    if (!walking) actor.mesh.position.add(new THREE.Vector3(Math.sin(m.yaw), 0, Math.cos(m.yaw)).multiplyScalar(0.36 * this.scaleOf(m) * smooth));
    actor.pose(smooth >= 1 ? stand : blend(sit(style, still, phase), stand, smooth), undefined, Math.sin(still * 1.3 + phase) * 0.5 + Math.sin(still * 3.7 + phase) * 0.2);
    actor.mesh.updateMatrixWorld();
    if (m.gone < 0.5) flames(fx, actor, m.who.split('/').pop()!, seconds);
    const height = actor.info.height!;
    const solid = 1 - m.gone;
    fx.add({ shape: 'soft', at: new THREE.Vector3(m.at.x, 0.02, m.at.z + 0.1), size: height * 1.0, color: BLACK, alpha: 0.6 * solid, flat: true });
    for (const foot of ['foot.L', 'foot.R']) fx.add({ shape: 'soft', at: actor.where(foot, [0, 0, 0]).setY(0.025), size: 0.32 * height, color: BLACK, alpha: 0.6 * solid, flat: true });
  }

  dispose(): void {
    this.closed = true;
    for (const m of this.members) m.actor?.dispose();
    this.skin?.dispose();
    this.world.dispose();
  }
}

/** Flames, sparks, smoke and the light they throw on the ground. */
function burn(fx: Effects, seconds: number, flicker: number, low: boolean): void {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  fx.add({ shape: 'soft', at: V(0, 0.03, 0), size: 6.5, color: FIRE, power: 0.16 * flicker, add: 1, flat: true });
  fx.add({ shape: 'soft', at: V(0, 0.35, 0.05), size: 2.4, color: FIRE, power: 0.5 * flicker, add: 1 });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const r = i ? 0.2 : 0;
    const beat = 0.85 + 0.15 * Math.sin(seconds * (5 + i) + i * 2);
    fx.add({ shape: 'flame', at: V(Math.cos(a) * r, 0.34 + (i ? 0.04 * (i % 3) : 0.12), Math.sin(a) * r + 0.03), size: (i ? 0.4 : 0.56) * beat, color: i % 3 ? FIRE : HOT, power: 1.9, add: 1, seed: i * 3.3, along: UP, stretch: 1.75 });
  }
  const sparks = low ? 10 : 22;
  for (let i = 0; i < sparks; i++) {
    const t = seconds * (0.28 + 0.1 * chance(i)) + chance(i * 5.1);
    const life = t % 1;
    const n = Math.floor(t) * 31 + i;
    const a = chance(n) * 6.3 + life * 2.2;
    const r = 0.1 + life * (0.3 + 0.5 * chance(n + 2));
    fx.add({ shape: 'soft', at: V(Math.cos(a) * r, 0.4 + life * (1.4 + 1.2 * chance(n + 3)), Math.sin(a) * r), size: 0.05, color: HOT, power: 5, alpha: (1 - life) * Math.min(1, life * 8), add: 1 });
  }
  for (let i = 0; i < 6; i++) {
    const life = (seconds * 0.13 + i / 6) % 1;
    fx.add({ shape: 'smoke', at: V(0.12 * Math.sin(i * 4 + seconds * 0.4) + life * 0.35, 1.3 + life * 2.2, -0.1), size: 0.7 + life * 1.5, color: SMOKE, alpha: 0.2 * Math.sin(Math.PI * life), seed: i * 1.7, spin: life + i });
  }
}
