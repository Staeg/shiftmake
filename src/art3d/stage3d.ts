/**
 * Draws a battle with sculpted characters. Like the paper stage, a frame depends
 * only on the replay and the time, so rewinding and scrubbing need no extra work.
 */
import * as THREE from 'three';
import type { BattleEvent, FighterInfo, Snap } from '../engine/battle.ts';
import type { MutatorId } from '../engine/content.ts';
import { drawStatIcon } from '../art/icons.ts';
import { clamp, lerp, span } from '../art/poses.ts';
import { afterScene, impactOf, popups, sceneAt, type Staging } from '../art/stage.ts';
import { Actor, figure } from './actor.ts';
import { Effects, chance } from './fx.ts';
import { Library, type Model } from './model.ts';
import { modelName } from './cast.ts';
import { HIT, LOOSE, attack, cheer, dodge, fall, flinch, hitstop, idle, isBeast, march, rise, travel, type Style3D } from './moves.ts';
import type { Pose } from './rig.ts';
import { MAGIC, UP, arrive, bowstring, hueOf, marks, shoot, show, transform, wave, type Struck } from './magic.ts';
import { LOOKS, WEATHER, landOf, type LandId } from './lands.ts';
import { World, groundHeight, type Shot } from './world.ts';
import { NOISE, skin } from './material.ts';

/** How far each weapon reaches, and the part of it that cuts: [grip end, tip]. */
const REACH: Record<Style3D, number> = { sword: 1.35, spear: 1.75, fork: 1.65, axe: 2.0, greatsword: 1.95, hatchet: 1.05, bow: 1.2, crossbow: 1.2, staff: 1.2, rusty: 1.2, slam: 1.1, wolf: 1.35, bear: 1.55 };
const EDGE: Record<Style3D, [number, number]> = {
  sword: [0.25, 0.98], spear: [1.0, 1.44], fork: [0.95, 1.25], axe: [0.5, 1.15], greatsword: [0.35, 1.5], hatchet: [0.28, 0.46], bow: [0.1, 0.3], crossbow: [0.1, 0.3], staff: [0.5, 0.8], rusty: [0.2, 0.84], slam: [-0.12, 0.12], wolf: [-0.1, 0.1], bear: [-0.2, 0.2],
};
const WEIGHT: Record<Style3D, number> = { sword: 0.7, spear: 0.6, fork: 0.5, axe: 1.5, greatsword: 1.3, hatchet: 0.8, bow: 0.35, crossbow: 0.5, staff: 0.3, rusty: 0.35, slam: 1.3, wolf: 0.6, bear: 1.6 };
/** Weapons that ring and throw sparks. */
const METAL = new Set<Style3D>(['sword', 'spear', 'greatsword']);

const color = (s: string) => new THREE.Color(s);
const RED = color('#7d0806');
const EYE = new THREE.Vector3(0, 2.1, 13);
/** What each people bleeds. */
const GORE: Record<string, THREE.Color> = { human: RED, troll: color('#5a0a14'), goblin: color('#38420a'), elf: color('#8a6a1c'), dwarf: color('#8f2406'), orc: color('#3d0508'), fae: color('#0f6a62'), wolf: RED, recruit: RED };
/** A Druid keeps its people's coloring as a Bear. */
const PELT: Record<string, string> = { human: '#a5866c', elf: '#e9e6dc', goblin: '#a8ad4e', troll: '#7f9cab', dwarf: '#d9763c', orc: '#6f8a56', fae: '#b48fd0' };
const DUST = color('#8d8175');
const BONE = color('#c9b98f');
const FLAME = color('#ff8c2e');
const SPARK = color('#ffc27a');
const WHITE = color('#ffffff');
const BLACK = color('#000000');
const goreOf = (f: FighterInfo) => GORE[f.race ?? f.cls] ?? (f.cls === 'elemental' ? color('#4a403c') : BONE);
const bleeds = (f: FighterInfo) => f.race !== null || f.cls === 'wolf' || f.cls === 'recruit';

interface Stain {
  at: number;
  x: number;
  z: number;
  size: number;
  tint: THREE.Color;
  seed: number;
}

export interface Frame3D {
  seconds: number;
  selected: number | null;
  /** No camera moves, shaking or flashes: for high speed and reduced motion. */
  calm: boolean;
}

export class Stage3D {
  readonly world: World;
  /** Everyone as they are at this moment; `people` and `bears` are the two shapes a Druid can have. */
  private actors: Actor[] = [];
  private people: Actor[] = [];
  private bears = new Map<number, Actor>();
  private fx = new Effects();
  private staging: Staging;
  private spots: THREE.Vector3[] = [];
  private stains: Stain[] = [];
  private spell = new THREE.PointLight('#ffffff', 0, 9, 1.8);
  private land: LandId;
  /** Far-off things that turn or drift. */
  private movers: { mesh: THREE.Object3D; axis: THREE.Vector3; speed: number; bob: number; seed: number }[] = [];
  private rift?: THREE.ShaderMaterial;
  private half = 3;
  private crowd = 0;
  private css = { w: 1, h: 1 };
  private feet = new Map<number, { x: number; y: number; top: number; wide: number }>();
  private slow = 0;

  private constructor(canvas: HTMLCanvasElement, staging: Staging, low: boolean, seed: number, land: LandId) {
    this.world = new World(canvas, low);
    this.staging = staging;
    this.land = land;
    this.world.setLook(LOOKS[land], seed);
    this.world.scene.add(this.fx.group, this.spell);
  }

  static async create(canvas: HTMLCanvasElement, staging: Staging, seed: number, mutator: MutatorId | null): Promise<Stage3D> {
    const low = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
    const stage = new Stage3D(canvas, staging, low, seed % 89, landOf(mutator));
    try {
      await stage.load(low);
    } catch (error) {
      stage.dispose();
      throw error;
    }
    return stage;
  }

  private async load(low: boolean): Promise<void> {
    const { replay } = this.staging;
    const cast = new Library(this.world.renderer, low);
    // Scenery is never looked at closely, so everyone gets the small versions.
    const props = new Library(this.world.renderer, true);
    const [models, gate, plain] = await Promise.all([
      Promise.all(replay.fighters.map((f) => figure(cast, modelName(f, replay.fighters)))), props.load('gate'), props.load(`land_${this.land}`),
    ]);
    this.actors = this.people = models.map((m) => new Actor(m));
    const shifters = replay.fighters.filter((f) => replay.scenes.some((s) => s.before[f.id]?.bear) || replay.final[f.id]?.bear);
    if (shifters.length) {
      const bear = await figure(cast, 'bear');
      for (const f of shifters) {
        const made = new Actor(bear);
        // Bigger peoples make bigger bears.
        made.mesh.scale.setScalar(((this.people[f.id]!.info.height ?? 2) / 2) ** 0.45);
        for (const m of made.materials) m.color.set(PELT[f.race!] ?? '#ffffff');
        this.bears.set(f.id, made);
      }
    }
    for (const a of [...this.people, ...this.bears.values()]) this.world.scene.add(a.mesh);
    replay.fighters.forEach((f) => { for (const a of [this.people[f.id]!, this.bears.get(f.id)]) a?.look.blood.value.copy(goreOf(f)).multiplyScalar(0.5); });
    const stand = new THREE.Mesh(gate.geometry, skin(gate));
    stand.position.set(0, -0.15, -10.2);
    stand.scale.setScalar(1.2);
    stand.castShadow = stand.receiveShadow = true;
    stand.add(this.makeRift(gate.info.center as number[], gate.info.radius as number));
    this.world.scene.add(stand);
    this.setScenery(plain);
  }

  /** Splits the scenery into what stays put and what turns or drifts, going by the names it was sculpted with. */
  private setScenery(model: Model): void {
    const { scene } = this.world;
    const material = skin(model);
    const groups = new Map<string, [number, number][]>();
    for (const [name, first, count] of (model.info.parts as [string, number, number][] | undefined) ?? [['all', 0, model.geometry.index!.count / 3] as [string, number, number]]) {
      const key = /^(spin|float)\d+/.exec(name)?.[0] ?? '';
      groups.set(key, [...(groups.get(key) ?? []), [first, count]]);
    }
    const index = model.geometry.index!.array;
    for (const [key, ranges] of groups) {
      const geometry = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(model.geometry.attributes)) geometry.setAttribute(name, attribute as THREE.BufferAttribute);
      const picked = new Uint16Array(ranges.reduce((n, r) => n + r[1] * 3, 0));
      let at = 0;
      const box = new THREE.Box3();
      const v = new THREE.Vector3();
      for (const [first, count] of ranges) for (let i = first * 3; i < (first + count) * 3; i++) {
        picked[at++] = index[i]!;
        if (key) box.expandByPoint(v.fromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute, index[i]!));
      }
      geometry.setIndex(new THREE.BufferAttribute(picked, 1));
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
    this.rift = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: { value: 0 }, surge: { value: 0 }, rim: { value: color(LOOKS[this.land].rift) } },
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
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.04, radius * 2.04), this.rift);
    mesh.position.set(center[0]!, center[1]!, center[2]!);
    mesh.renderOrder = 1;
    return mesh;
  }

  /** Places everyone for this shape of screen, and works out how far back the camera must stand. */
  private layout(aspect: number): void {
    const tall = clamp((1.5 - aspect) / 0.9);
    const across = lerp(9.6, 5.3, tall);
    const sides = [0, 1].map((side) => this.staging.replay.fighters.filter((f) => f.side === side).length);
    // Big fights are seen from higher up, with more room between the rows.
    this.crowd = clamp((Math.max(...sides) - 2) / 4);
    const deep = lerp(lerp(7.5, 10.5, this.crowd), 13, tall);
    this.half = 0;
    this.spots = this.staging.spots.map((s) => new THREE.Vector3((s.x - 0.5) * across, 0, (s.y - 0.74) * deep));
    // The tall stand behind the short, so a Troll never hides a Goblin.
    for (const side of [0, 1]) {
      const members = this.staging.replay.fighters.filter((f) => f.side === side).map((f) => f.id);
      const depths = members.map((id) => this.spots[id]!.z).sort((a, b) => a - b);
      [...members].sort((a, b) => this.people[b]!.info.height! - this.people[a]!.info.height! || a - b).forEach((id, i) => { this.spots[id]!.z = depths[i]!; });
      // And nobody directly behind anyone else.
      const wide = (id: number) => 0.24 * this.people[id]!.info.height! * (1 - 0.35 * this.crowd) * (1 - 0.4 * tall);
      const inner = side === 0 ? -1 : 1;
      for (let round = 0; round < 12; round++) {
        for (const a of members) for (const b of members) {
          if (a >= b) continue;
          const [p, q] = [this.spots[a]!, this.spots[b]!];
          const [left, right] = p.x < q.x || (p.x === q.x && p.z < q.z) ? [p, q] : [q, p];
          const short = wide(a) + wide(b) - (right.x - left.x);
          if (short <= 0) continue;
          left.x -= short / 2;
          right.x += short / 2;
        }
        for (const id of members) if (this.spots[id]!.x * inner < 1.15 * (1 - 0.35 * tall)) this.spots[id]!.x = inner * 1.15 * (1 - 0.35 * tall);
      }
    }
    // How far back the camera must stand for the outermost fighter to stay in frame.
    const slope = Math.tan((this.world.camera.fov * Math.PI) / 360) * aspect;
    this.spots.forEach((s, i) => { this.half = Math.max(this.half, (Math.abs(s.x) + 0.44 * this.actors[i]!.info.height! + 0.3) / slope + s.z); });
    const { replay } = this.staging;
    this.stains = [];
    replay.scenes.forEach((scene, index) => {
      const at = this.staging.starts[index]! + impactOf(scene) * this.staging.durations[index]!;
      scene.events.forEach((e, i) => {
        const hurt = e.k === 'attack' ? [e.t, e.dmg] : e.k === 'hurt' ? [e.u, e.amt] : e.k === 'death' ? [e.u, 40] : null;
        if (!hurt || !hurt[1] || !bleeds(replay.fighters[hurt[0]!]!)) return;
        const f = replay.fighters[hurt[0]!]!;
        const spot = this.spots[f.id]!;
        const seed = index * 13 + i * 3.7 + f.id;
        const away = f.side === 0 ? -1 : 1;
        const n = Math.min(4, 1 + Math.floor(hurt[1]! / 14));
        for (let j = 0; j < n; j++) this.stains.push({ at: at + 260 + j * 40, x: spot.x + away * (0.1 + chance(seed + j) * 1.3), z: spot.z + (chance(seed + j * 2.1) - 0.5) * 1.1, size: (e.k === 'death' ? 1.5 : 0.35) + chance(seed + j * 5) * 0.6, tint: goreOf(f), seed: chance(seed + j * 9) });
      });
    });
    this.stains.sort((a, b) => a.at - b.at);
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, frame: Frame3D): void {
    if (!w || !h) return;
    const { world, staging, fx } = this;
    const { replay, cleared } = staging;
    if (this.css.w !== w || this.css.h !== h) {
      this.css = { w, h };
      this.layout(w / h);
    }
    world.resize(w, h, Math.min(world.low ? 1.6 : 2, devicePixelRatio || 1));
    const { seconds, calm } = frame;
    const { index, p: raw } = sceneAt(staging, time);
    const scene = replay.scenes[index]!;
    const after = afterScene(replay, index);
    const over = index === replay.scenes.length - 1 && raw >= 1;
    const strike = scene.events.find((e): e is Extract<BattleEvent, { k: 'attack' }> => e.k === 'attack');
    const impact = impactOf(scene);
    const landed = raw >= impact;
    const actors = (this.actors = this.people.map((a, i) => {
      const bear = this.bears.get(i);
      return bear && (landed ? after[i] : scene.before[i])?.bear ? bear : a;
    }));

    const hurtBy = new Map<number, number>();
    for (const e of scene.events) {
      if (e.k === 'attack' && e.dmg > 0) hurtBy.set(e.t, (hurtBy.get(e.t) ?? 0) + e.dmg);
      if (e.k === 'hurt') hurtBy.set(e.u, (hurtBy.get(e.u) ?? 0) + e.amt);
    }
    const dodged = new Set(scene.events.flatMap((e) => (e.k === 'dodge' ? [e.u] : [])));
    const turned = new Set(after.flatMap((s) => (s.bear && !scene.before[s.id]?.bear ? [s.id] : [])));
    // The army walks on together, and nobody swings or dies the same way twice running.
    const opening = index === 0 && !calm;
    const variant = (id: number) => Math.floor(chance(index * 3.1 + id * 7.7) * 97);
    const deathOf = (id: number) => Math.floor(chance(id * 5.3 + replay.fighters.length) * 97);
    const deaths = new Set(scene.events.flatMap((e) => (e.k === 'death' ? [e.u] : [])));
    const styleOf = (id: number) => actors[id]!.info.weapon as Style3D;
    const force = (id: number) => clamp((hurtBy.get(id) ?? 0) / (after[id]!.maxHp * 0.18), 0.35, 1.4);
    const landedBlow = strike && !dodged.has(strike.t) && hurtBy.has(strike.t);
    // Blows bite: everything holds still for an instant, longer for heavy weapons and kills.
    const hold = landedBlow && !calm ? 0.025 + 0.03 * WEIGHT[styleOf(strike.u)] + (deaths.has(strike.t) ? 0.03 : 0) : 0;
    const p = hold ? hitstop(raw, hold) : raw;
    const q = clamp((p - impact) / (1 - impact));
    const sceneTime = staging.durations[index]! / 1000;
    const since = (raw - impact) * sceneTime;

    fx.begin(seconds);
    this.spell.intensity = 0;
    this.drawStains(time);
    // The ground moves when Quakes shuffles everyone.
    const shaken = scene.events.some((e) => 'via' in e && e.via === 'Quakes');
    const quake = shaken && landed ? since : 0;
    WEATHER[this.land](fx, seconds, this.world.low ? 26 : 60, calm ? 0 : quake);
    this.moveScenery(seconds, calm ? 0 : quake);
    this.world.fissures.value = LOOKS[this.land].floor.lit * (0.8 + 0.2 * Math.sin(seconds * 1.3) + (shaken && landed ? 3 * Math.exp(-since * 2.2) : 0));

    const shown: Snap[] = [];
    // Anyone not in this moment is off the field, even right after a rewind.
    for (const a of [...this.people, ...this.bears.values()]) a.mesh.visible = false;
    this.feet.clear();
    for (const now of after) {
      const actor = actors[now.id]!;
      const f = replay.fighters[now.id]!;
      const was = scene.before[now.id];
      const gone = cleared[now.id];
      const absent = now.hidden || ((!was || was.hidden) && !landed) || (gone !== undefined && index >= gone && !now.alive);
      actor.mesh.visible = !absent;
      if (absent) continue;
      shown.push(now);

      const style = styleOf(f.id);
      const phase = f.id * 1.7;
      const spot = this.spots[f.id]!;
      const { look } = actor;
      const side = f.side === 0 ? 1 : -1;
      const height = actor.info.height! * actor.mesh.scale.x;
      // Half turned to the enemy, half to the viewer.
      let yaw = side * (now.charmed ? -1.15 : 1.08);
      let sink = 0;
      let pose: Pose;
      let drag: THREE.Vector3 | undefined;
      actor.mesh.position.set(spot.x, 0, spot.z);
      look.gone.value = 0;
      look.flash.value.setRGB(0, 0, 0);
      look.ember.value.copy(f.cls === 'skeleton' ? MAGIC.necromancer! : FLAME);
      const state = landed ? now : was ?? now;
      const health = was ? lerp(was.hp / Math.max(1, was.maxHp), now.hp / Math.max(1, now.maxHp), clamp(since * 6)) : 1;
      look.wound.value = bleeds(f) ? clamp(1 - health) ** 1.2 * 0.85 : 0;
      look.glow.value = now.alive ? 0.45 + 0.9 * clamp(lerp((was ?? now).ready, now.ready, raw) / 100) : 0;
      look.rim.value.setRGB(0, 0, 0);
      if (state.zeal) look.rim.value.add(color('#ff7a1c').multiplyScalar(Math.min(1.4, 0.25 + state.zeal * 0.08)));
      if (state.hex) look.rim.value.add(color('#8a2cff').multiplyScalar(Math.min(1.4, 0.3 + state.hex * 0.08)));

      if (was && !was.alive) {
        pose = fall(style, 1, 0, 0, deathOf(f.id));
        if (f.summoned) actor.mesh.visible = false;
      } else if (!now.alive && landed) {
        pose = fall(style, q, seconds, phase, deathOf(f.id));
        look.glow.value = 1 - span(q, 0, 0.3);
        if (f.summoned) look.gone.value = span(q, 0.45, 1);
        if (!calm) this.dust(spot, clamp((q - 0.58) / 0.42), 0.5 + height * 0.35, index * 7 + f.id);
      } else if (over && replay.winner === f.side) {
        pose = cheer(style, seconds, phase);
      } else if (strike?.u === f.id) {
        const target = this.spots[strike.t]!;
        const toward = target.clone().sub(spot);
        const distance = toward.length();
        toward.normalize();
        const facing = Math.atan2(toward.x, toward.z);
        yaw += Math.atan2(Math.sin(facing - yaw), Math.cos(facing - yaw)) * span(p, 0.03, 0.22) * (1 - span(p, 0.72, 0.98)) * (strike.style === 'melee' ? 0.93 : 0.8);
        const run = strike.style === 'melee' ? Math.max(0, distance - REACH[style] * (0.4 + 0.3 * height) - 0.18 * actors[strike.t]!.info.height!) : 0;
        const at = (when: number) => {
          const { out, hop } = travel(style, when);
          return actor.mesh.position.copy(spot).addScaledVector(toward, out * run).setY(run ? hop : 0);
        };
        const far = clamp(run / 2);
        if (strike.style === 'melee' && p > 0.34 && p < 0.66 && !calm) {
          // Sample the last moments of the swing for the smear behind the blade.
          const pairs: [THREE.Vector3, THREE.Vector3][] = [];
          const [inner, outer] = EDGE[style];
          const size = (actor.info.gear as number) ?? 1;
          for (let i = 0; i < 14; i++) {
            const when = p - i * 0.0075;
            if (when < 0.3) break;
            at(when);
            actor.mesh.rotation.y = yaw;
            actor.mesh.updateMatrixWorld();
            actor.rig.solve(attack(style, when, seconds, phase, far, variant(f.id)));
            pairs.push([actor.where('weapon', [0, inner * size, 0]), actor.where('weapon', [0, outer * size, 0])]);
          }
          fx.ribbon(pairs, color(style === 'rusty' ? '#7dffb4' : '#ffe2bd'), 0.75 * span(p, 0.36, 0.42) * (1 - span(p, 0.54, 0.66)));
        }
        const before = travel(style, p - 0.03).out;
        const pace = ((travel(style, p).out - before) * run) / (0.03 * sceneTime);
        drag = new THREE.Vector3(0, 0, clamp(-pace * 0.09, -0.9, 0.6));
        at(p);
        pose = attack(style, p, seconds, phase, far, variant(f.id));
        if (WEIGHT[style] > 1.2 && !calm && landedBlow) this.dust(target, q * 1.3, 0.9, index);
      } else if (dodged.has(f.id) && landed) {
        pose = dodge(style, q, seconds, phase);
      } else if (hurtBy.has(f.id) && landed) {
        const power = force(f.id);
        pose = flinch(style, q, seconds, phase, power);
        // Knocked back, boots sliding.
        const shove = span(q, 0, 0.12) * (1 - span(q, 0.4, 0.95)) * 0.28 * power / (0.6 + WEIGHT[style]);
        actor.mesh.position.x -= side * shove;
      } else if (!was || was.hidden) {
        if (f.cls === 'wolf' || f.cls === 'recruit') {
          // These have legs: they run in from behind their own side.
          pose = march(style, seconds, phase, 1 - span(q, 0.6, 0.9));
          actor.mesh.position.x -= side * 4.2 * (1 - span(q, 0, 0.8));
        } else {
          const up = rise(style, q, seconds, phase);
          pose = up.pose;
          sink = up.sink * height * 1.02;
          look.glow.value = 1 + 3 * (1 - q);
          this.dust(spot, q * 1.1, 0.8, index * 5 + f.id);
        }
        arrive(f.cls, this.struck(f.id, height, q, since, seconds, index));
      } else if (opening && f.race) {
        const late = chance(f.id * 3.3) * 0.25;
        const here = span(raw, late, 0.7 + late);
        pose = march(style, seconds, phase, 1 - span(raw, 0.5 + late, 0.75 + late));
        actor.mesh.position.x -= side * 1.5 * (1 - here);
      } else {
        pose = idle(style, seconds, phase);
        // Everyone looks to whoever is acting.
        if (strike && now.alive && !isBeast(style)) {
          const to = this.spots[landed ? strike.t : strike.u]!.clone().sub(spot);
          const turn = Math.atan2(to.x, to.z) - yaw;
          pose = { ...pose, head: [pose.head[0], pose.head[1] + clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) / 0.7, -1, 1) * 0.55 * span(raw, 0.02, 0.2) * (1 - span(raw, 0.8, 1)), pose.head[2]] };
        }
      }
      if (turned.has(f.id) && landed) {
        look.flash.value.setRGB(0.3, 0.6, 0.1).multiplyScalar(1 - span(q, 0, 0.5));
        transform(this.struck(f.id, height, q, since, seconds, index));
      }
      if (strike?.t === f.id && landedBlow && landed && !calm) {
        const white = clamp(1 - since / 0.07) * 0.5;
        look.flash.value.setRGB(white, white * 0.75, white * 0.6);
      }
      if (state.veiled && now.alive) {
        look.gone.value = 0.34 + 0.05 * Math.sin(seconds * 1.4 + phase);
        look.ember.value.set('#5b4dff');
      }

      actor.drawn = strike?.u === f.id && style === 'bow' ? span(p, 0.14, 0.3) * (p < LOOSE ? 1 : 0) : 0;
      actor.mesh.rotation.y = yaw;
      actor.mesh.position.y -= sink;
      actor.pose(pose, drag, Math.sin(seconds * 1.3 + phase) * 0.7 + Math.sin(seconds * 3.7 + phase) * 0.3);
      actor.mesh.updateMatrixWorld();
      if (state.alive) {
        this.flames(actor, f, seconds, sink > 0.3 * height);
        if (!sink) marks(state, this.struck(f.id, height, 0, 0, seconds, 0), calm);
      }

      // Contact shadows, so nobody seems to float.
      if (!sink) {
        const { x, z } = actor.mesh.position;
        const near = 1 - clamp(actor.mesh.position.y * 2);
        const flat = was && !was.alive ? 1.7 : 1;
        for (const foot of ['foot.L', 'foot.R']) fx.add({ shape: 'soft', at: actor.where(foot, [0, 0, 0]).setY(0.025), size: 0.36 * height * near, color: BLACK, alpha: 0.75, flat: true });
        fx.add({ shape: 'soft', at: new THREE.Vector3(x, 0.02, z), size: height * 1.05 * near * flat, color: BLACK, alpha: 0.55, flat: true });
      }
      if (frame.selected === f.id) fx.add({ shape: 'ring', at: new THREE.Vector3(spot.x, 0.05, spot.z), size: height * 0.45 + 0.7, color: color('#e9dfc4'), power: 1.6, add: 1, flat: true });
      else if (scene.events[0]!.k === 'turn' && scene.events[0]!.u === f.id && now.alive) fx.add({ shape: 'ring', at: new THREE.Vector3(spot.x, 0.05, spot.z), size: height * 0.45 + 0.6, color: color('#ff9a35'), power: 0.9, alpha: strike?.style === 'melee' ? 1 - span(raw, 0.08, 0.25) : 1 - span(raw, 0.7, 1), add: 1, flat: true, spin: seconds * 0.4 });
    }

    // Blood, sparks and magic.
    let jolt = 0;
    let hush = 0;
    let shake = quake > 0 ? 0.9 * Math.exp(-quake * 2.6) : 0;
    if (landed) {
      for (const [id, amount] of hurtBy) {
        const f = replay.fighters[id]!;
        const chest = actors[id]!.where('chest', (actors[id]!.info.chest as [number, number, number]) ?? [0, 1.2, 0.2]);
        const hit = strike?.t === id;
        const via = scene.events.find((e): e is Extract<BattleEvent, { k: 'hurt' }> => e.k === 'hurt' && e.u === id)?.via ?? '';
        if (!hit && via === 'Decay') {
          // The land itself wearing them down: ash lifting off the skin.
          for (let i = 0; i < 9 && since < 0.7; i++) fx.add({ shape: 'smoke', at: chest.clone().add(new THREE.Vector3((chance(id + i) - 0.5) * 0.8, (chance(id + i * 3) - 0.5) * 1.1 + since * 0.9, 0.2)), size: 0.22 + since * 0.5, color: BLACK, alpha: 0.55 * (1 - since / 0.7), seed: i + id });
          continue;
        }
        this.wound(chest, since, amount, force(id), f, index * 31 + id, hit && (METAL.has(styleOf(strike.u)) && after[id]!.armor > 2));
      }
      if (landedBlow) {
        const power = force(strike.t) * (0.45 + 0.6 * WEIGHT[styleOf(strike.u)]) + (deaths.has(strike.t) ? 0.45 : 0);
        shake = power * Math.exp(-since * 7.5);
        jolt = clamp(1 - since / 0.16) * power;
        if (deaths.has(strike.t)) hush = clamp(since * 12) * (1 - span(since, 0.25, 0.9));
      }
    }
    if (landed) {
      const shownFor = new Set<string>();
      for (const e of scene.events) {
        if (!('u' in e) || !actors[e.u]?.mesh.visible) continue;
        if (e.k === 'hurt' && e.via === 'Decay') continue;
        // Ten gains of the same kind on one Unit are still one flourish.
        const key = `${e.u}${e.k}${'stat' in e ? e.stat : ''}`;
        if (shownFor.has(key)) continue;
        shownFor.add(key);
        show(e, this.struck(e.u, actors[e.u]!.info.height! * actors[e.u]!.mesh.scale.x, q, since, seconds, index));
      }
      const blasts = scene.events.filter((e): e is Extract<BattleEvent, { k: 'hurt' }> => e.k === 'hurt' && /Blast|Echo|Explosion|Mitosis|Chain Reaction/.test(e.via));
      if (blasts.length) {
        const first = blasts[0]!;
        const from = strike ? strike.t : first.src ?? first.u;
        const middle = (id: number) => this.struck(id, 0, 0, 0, 0, 0).chest;
        wave(fx, middle(from), blasts.filter((e) => e.u !== from).map((e) => middle(e.u)), since, hueOf(first.via), index);
        if (!calm) shake = Math.max(shake, 0.5 * Math.exp(-since * 6));
      }
    }
    if (strike && strike.style !== 'melee') {
      const shooter = actors[strike.u]!;
      const cls = replay.fighters[strike.u]!.cls;
      const size = (shooter.info.gear as number) ?? 1;
      const style = styleOf(strike.u);
      shoot(cls, {
        fx, light: this.shine, p, since, seconds, seed: index, side: replay.fighters[strike.u]!.side === 0 ? 1 : -1,
        muzzle: style === 'bow' ? shooter.where('off', [0, 0, 0.1]) : shooter.where('weapon', [0, (style === 'crossbow' ? 0.5 : 0.72) * size, 0]),
        palm: shooter.where('off', [0, 0, 0]), target: this.struck(strike.t, 0, 0, 0, 0, 0).chest,
      });
    }
    fx.end();

    if (this.rift) {
      this.rift.uniforms.time!.value = seconds % 900;
      this.rift.uniforms.surge!.value = scene.events.some((e) => e.k === 'summon') && landed ? 1 - q : 0;
    }
    world.riftLight.intensity = 34 * (0.9 + 0.1 * Math.sin(seconds * 5.1) * Math.sin(seconds * 1.7));
    this.aim(w / h, seconds, strike, p, calm ? 0 : shake, calm, deaths.size > 0);
    const shot: Shot = calm ? { jolt: 0, hush: 0 } : { jolt, hush };
    world.render(seconds, shot);
    this.overlay(ctx, w, h, shown, scene, index, raw, impact);
  }

  private aim(aspect: number, seconds: number, strike: { u: number; t: number } | undefined, p: number, shake: number, calm: boolean, kill: boolean): void {
    const { camera } = this.world;
    const lens = Math.tan((camera.fov * Math.PI) / 360);
    const tall = clamp((1.5 - aspect) / 0.9);
    // Wide enough for every fighter, tall enough for a troll and the gate behind.
    const back = Math.max(this.half, 2.15 / lens + 0.8);
    const eye = new THREE.Vector3(0, lerp(2.15, 4.4, Math.max(tall, this.crowd * 0.8)), back);
    const look = new THREE.Vector3(0, lerp(1.78, 2.0, tall) - 0.45 * this.crowd, 0);
    if (!calm) {
      eye.x += Math.sin(seconds * 0.23) * 0.22;
      eye.y += Math.sin(seconds * 0.31) * 0.08;
      if (strike) {
        const push = span(p, 0.1, HIT) * (1 - span(p, 0.68, 1));
        const middle = this.spots[strike.t]!.clone().lerp(this.spots[strike.u]!, 0.3);
        const near = (kill ? 0.25 : 0.14) * push;
        look.lerp(new THREE.Vector3(middle.x, 1.4, middle.z), 0.34 * push);
        eye.lerp(new THREE.Vector3(middle.x * 0.8, 1.5, middle.z), near);
      }
      if (shake > 0.004) {
        eye.x += Math.sin(seconds * 83) * shake * 0.055;
        eye.y += Math.sin(seconds * 97 + 1) * shake * 0.075;
        look.x += Math.sin(seconds * 71 + 2) * shake * 0.04;
      }
    }
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // ---- Effects -----------------------------------------------------------------

  private shine = (at: THREE.Vector3, tint: THREE.Color, strength: number): void => {
    // One lamp for all magic: the brightest spell of the moment holds it.
    if (strength <= this.spell.intensity) return;
    this.spell.color.copy(tint);
    this.spell.position.copy(at);
    this.spell.intensity = strength;
  };

  private struck(id: number, tall: number, q: number, since: number, seconds: number, seed: number): Struck {
    const actor = this.actors[id]!;
    const { x, y, z } = actor.mesh.position;
    return { fx: this.fx, light: this.shine, chest: actor.where('chest', (actor.info.chest as [number, number, number]) ?? [0, 1.2, 0.2]), foot: new THREE.Vector3(x, Math.max(0, y), z), tall, q, since, seconds, seed: seed * 13 + id * 3.7 };
  }

  private flames(actor: Actor, f: FighterInfo, seconds: number, buried: boolean): void {
    const { info } = actor;
    const { fx } = this;
    const size = (info.gear as number) ?? 1;
    const blaze = (info.blaze as number) ?? 1;
    const tint = MAGIC[f.cls];
    if (buried) return;
    for (const p of info.flames ?? []) fx.add({ shape: 'flame', at: actor.wear('head', p), size: 0.1 * blaze * size, color: blaze > 1 ? tint ?? FLAME : FLAME, power: blaze > 1 ? 3.4 : 5, add: 1, seed: p[0] * 50 + p[2] * 20, along: UP, stretch: 1.7 });
    for (const p of (info.packflames as [number, number, number][] | undefined) ?? []) fx.add({ shape: 'flame', at: actor.wear('chest', p), size: 0.085 * size, color: MAGIC.necromancer!, power: 4, add: 1, seed: p[0] * 9, along: UP, stretch: 1.7 });
    if (info.weapon === 'staff' && tint) {
      const at = actor.where('weapon', [0, 0.70 * size, 0]);
      if (f.cls === 'necromancer' || f.cls === 'elementalist') fx.add({ shape: 'flame', at: at.clone().add(new THREE.Vector3(0, 0.05, 0)), size: 0.26 * size, color: tint, power: 2.6, add: 1, seed: 8, along: UP, stretch: 1.5 });
      fx.add({ shape: 'soft', at, size: 0.85 * size, color: tint, power: 0.45, alpha: 0.8 + 0.2 * Math.sin(seconds * (f.cls === 'priest' ? 2 : 9)), add: 1 });
    }
    if (f.cls === 'elemental') for (let i = 0; i < 5; i++) fx.add({ shape: 'flame', at: actor.where(i % 2 ? 'chest' : 'hips', [Math.sin(i * 2.4) * 0.14, i % 2 ? 1.45 : 0.9 - i * 0.08, 0.06]), size: 0.34, color: MAGIC.elementalist!, power: 1.8, alpha: 0.8, add: 1, seed: i * 2.2, along: UP, stretch: 1.6 });
    if (info.weapon === 'bow') this.string(actor, size);
  }

  /** Drawn while the right hand is near it. */
  private string(actor: Actor, size: number): void {
    const { drawn } = actor;
    const tip = (y: number) => actor.where('off', [0, y * size, -0.155 * size]);
    bowstring(this.fx, tip(0.83), tip(-0.83), actor.where('weapon', [0, 0, 0]), actor.where('off', [0, 0.02, 0.02]), drawn);
  }

  private drawStains(time: number): void {
    let last = this.stains.length;
    while (last > 0 && this.stains[last - 1]!.at > time) last--;
    for (const s of this.stains.slice(Math.max(0, last - 70), last)) {
      const age = time - s.at;
      this.fx.add({ shape: 'stain', at: new THREE.Vector3(s.x, groundHeight(s.x, s.z) + 0.018, s.z), size: s.size * (0.5 + 0.5 * clamp(age / 220)), color: s.tint, power: 0.34, alpha: 0.86, seed: s.seed, spin: s.seed * 6.3, flat: true });
    }
  }

  private dust(at: THREE.Vector3, t: number, size: number, seed: number): void {
    if (t <= 0 || t >= 1) return;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + chance(seed + i);
      const out = (1 - (1 - t) ** 3) * size * (0.8 + chance(seed + i * 3) * 0.7);
      this.fx.add({ shape: 'smoke', at: new THREE.Vector3(at.x + Math.cos(a) * out, 0.12 + t * 0.4, at.z + Math.sin(a) * out * 0.7), size: size * (0.5 + t * 1.1), color: DUST, power: 0.42, alpha: 0.55 * (1 - t) ** 1.4, seed: seed + i });
    }
  }

  private wound(from: THREE.Vector3, since: number, amount: number, power: number, f: FighterInfo, seed: number, metal: boolean): void {
    const { fx } = this;
    const away = f.side === 0 ? -1 : 1;
    const tint = goreOf(f);
    const wet = bleeds(f);
    if (since < 0.22) {
      const t = since / 0.22;
      fx.add({ shape: 'star', at: from, size: 1.3 * power * (0.5 + t), color: metal ? SPARK : WHITE, power: 2.4, alpha: (1 - t) ** 2, add: 1, spin: chance(seed) * 3 });
      if (wet && !metal) fx.add({ shape: 'smoke', at: from.clone().add(new THREE.Vector3(-away * t * 0.3, 0.05, 0.25)), size: (0.5 + t * 1.0) * power, color: tint, power: 1.5, alpha: 0.85 * (1 - t), seed });
    }
    const count = Math.min(46, 12 + Math.round(amount * 0.9));
    for (let i = 0; i < count; i++) {
      const a = chance(seed + i * 3.1);
      const b = chance(seed + i * 5.7);
      const c = chance(seed + i * 8.3);
      // Most of it bursts back out of the wound, where it can be seen; the rest is carried on through.
      const v = new THREE.Vector3((i % 3 ? -away : away * 1.3) * (0.3 + a * 2.6), 0.6 + b * 3.4, 0.3 + c * 2.4).multiplyScalar(0.75 + power * 0.35);
      const at = from.clone().addScaledVector(v, since);
      at.y -= 5.2 * since * since;
      if (at.y < 0.03 || since > 1) continue;
      v.y -= 10.4 * since;
      const speed = v.length();
      fx.add({ shape: 'drop', at, size: (0.028 + a * a * 0.065) * (wet ? 1 : 1.3), color: tint, power: wet ? 1.7 : 0.7, along: v.normalize(), stretch: wet ? 1 + speed * 0.38 : 1.4 });
    }
    if (metal) {
      for (let i = 0; i < 22; i++) {
        const life = 0.18 + chance(seed + i) * 0.3;
        if (since > life) continue;
        const v = new THREE.Vector3((chance(seed + i * 2) - 0.5) * 7 + away * 1.5, chance(seed + i * 4) * 4.5, (chance(seed + i * 6) - 0.3) * 5);
        const at = from.clone().addScaledVector(v, since);
        at.y -= 4.9 * since * since;
        v.y -= 9.8 * since;
        fx.add({ shape: 'spark', at, size: 0.034, color: SPARK, power: 7, alpha: 1 - since / life, add: 1, along: v.normalize(), stretch: 7 });
      }
    }
  }

  // ---- Bars and text ---------------------------------------------------------------

  private project(at: THREE.Vector3, w: number, h: number): { x: number; y: number } {
    const v = at.clone().project(this.world.camera);
    return { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h };
  }

  private overlay(ctx: CanvasRenderingContext2D, w: number, h: number, shown: Snap[], scene: Staging['replay']['scenes'][number], index: number, p: number, impact: number): void {
    ctx.clearRect(0, 0, w, h);
    const { replay } = this.staging;
    const k = clamp(Math.min(w / 760, h / 480), 0.82, 1.45) * (1 - 0.18 * this.crowd);
    const timePasses = scene.events[0]!.k === 'time';
    const plates: { x: number; y: number; wide: number; high: number; draw: (y: number) => void }[] = [];
    for (const now of shown) {
      const was = scene.before[now.id];
      const f = replay.fighters[now.id]!;
      const spot = this.spots[now.id]!;
      const tall = this.actors[now.id]!.info.height! * this.actors[now.id]!.mesh.scale.x;
      const foot = this.project(new THREE.Vector3(spot.x, 0, spot.z + 0.35), w, h);
      const head = this.project(new THREE.Vector3(spot.x, tall, spot.z), w, h);
      this.feet.set(now.id, { x: foot.x, y: foot.y, top: head.y, wide: (foot.y - head.y) * 0.34 });
      const fade = index === 0 && f.race ? span(p, 0.4, 0.8) : now.alive ? (was && !was.hidden ? 1 : span(p, impact, impact + 0.2)) : was?.alive ? 1 - span(p, impact + 0.2, 0.9) : 0;
      if (fade > 0) plates.push({ x: foot.x, y: foot.y + 8 * k, wide: (f.summoned ? 56 : 104) * k, high: (f.summoned ? 17 : 31) * k, draw: (y) => plate(ctx, foot.x, y, was ?? now, now, p, impact, timePasses, f, fade, k, w) });
    }
    // Plates that would cover each other slide down, further the more they overlap, so nothing jumps.
    plates.sort((a, b) => a.y - b.y);
    plates.forEach((a, i) => {
      for (const b of plates.slice(0, i)) {
        const shared = (a.wide + b.wide) / 2 - Math.abs(a.x - b.x);
        a.y += Math.max(0, b.y + b.high - a.y) * clamp(shared / (24 * k));
      }
      a.y = Math.min(a.y, h - a.high);
      a.draw(a.y);
    });
    if (p < impact) return;
    for (const [id, list] of popups(scene.events)) {
      if (!this.feet.has(id)) continue;
      const body = this.actors[id]!.mesh.position;
      const crown = this.project(new THREE.Vector3(body.x, this.actors[id]!.info.height!, body.z), w, h);
      list.forEach((label, i) => {
        const q = clamp((p - impact - i * 0.04) / (1 - impact));
        if (q <= 0) return;
        ctx.save();
        ctx.globalAlpha = clamp(q * 10) * (1 - span(q, 0.7, 1));
        const size = label.size * k * (label.color === '#e23d3d' ? 1.25 : 1.05) * (1 + 0.9 * (1 - span(q, 0, 0.14)));
        ctx.font = `700 ${size}px Grenze, "Alegreya Sans", serif`;
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 5 * k;
        ctx.strokeStyle = 'rgba(10,7,10,.88)';
        const y = Math.max((24 + i * 20) * k, crown.y - 6 * k - q * 22 * k - i * 20 * k);
        const icon = label.icon ? size : 0;
        const x = Math.max(34 * k, Math.min(w - 34 * k, crown.x - icon * 0.6));
        ctx.strokeText(label.text, x, y);
        ctx.fillStyle = BRIGHT[label.color] ?? label.color;
        ctx.fillText(label.text, x, y);
        if (label.icon) drawStatIcon(ctx, label.icon, x + ctx.measureText(label.text).width / 2 + icon * 0.35, y - icon * 0.32, icon);
        ctx.restore();
      });
    }
  }

  /** Which fighter is under this point, in CSS pixels? */
  pick(x: number, y: number, time: number): number | null {
    const { before } = this.staging.replay.scenes[sceneAt(this.staging, time).index]!;
    let best: { id: number; y: number } | null = null;
    for (const [id, at] of this.feet) {
      const snap = before[id];
      if (!snap?.alive || snap.hidden) continue;
      if (Math.abs(x - at.x) < Math.max(24, at.wide) && y < at.y + 26 && y > at.top - 8 && (!best || at.y > best.y)) best = { id, y: at.y };
    }
    return best?.id ?? null;
  }

  /** Drops resolution when frames come too slowly. Call once per displayed frame. */
  pace(delta: number): void {
    this.slow = delta > 24 && delta < 400 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 24 && this.world.scale > 0.5) {
      this.world.scale = Math.max(0.5, this.world.scale * 0.85);
      this.slow = 0;
    }
  }

  dispose(): void {
    for (const a of [...this.people, ...this.bears.values()]) a.dispose();
    this.world.dispose();
  }
}

/** The paper stage's label colours, brightened for a dark field. */
const BRIGHT: Record<string, string> = { '#e23d3d': '#ff5a44', '#3f9e52': '#7fe08c', '#5b6b8c': '#c4cbdc', '#c77a12': '#ffb648', '#8a43b0': '#c98aff', '#2f6fa8': '#8fd0ff', '#8a4a4a': '#e09a8a', '#a97708': '#ffd35c' };

function plate(ctx: CanvasRenderingContext2D, x: number, y: number, was: Snap, now: Snap, p: number, impact: number, timePasses: boolean, f: FighterInfo, alpha: number, k: number, stageWidth: number): void {
  const w = (f.summoned ? 46 : 78) * k;
  x = Math.max(w / 2 + 5 * k, Math.min(stageWidth - w / 2 - 5 * k, x));
  const left = x - w / 2;
  const max = Math.max(was.maxHp, now.maxHp, 1);
  const hp = clamp(lerp(was.hp, now.hp, span(p, impact, impact + 0.08)) / max);
  const trail = clamp(lerp(was.hp, now.hp, span(p, impact + 0.18, impact + 0.42)) / max);
  const ready = clamp(lerp(was.ready, now.ready, timePasses ? p : span(p, 0, 0.4)) / 100);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(9,7,10,.86)';
  ctx.fillRect(left - 2 * k, y - 2 * k, w + 4 * k, 14 * k);
  ctx.strokeStyle = f.side === 0 ? '#5f8fb8' : '#b8574a';
  ctx.lineWidth = 1.2 * k;
  ctx.strokeRect(left - 2 * k, y - 2 * k, w + 4 * k, 14 * k);
  ctx.fillStyle = '#f0dcc0';
  ctx.fillRect(left, y, w * trail, 6 * k);
  const tone = hp > 0.5 ? ['#a9d06a', '#4f7d2c'] : hp > 0.25 ? ['#f0b84a', '#a0640f'] : ['#ff6a4d', '#97180f'];
  const fill = ctx.createLinearGradient(0, y, 0, y + 6 * k);
  fill.addColorStop(0, tone[0]!);
  fill.addColorStop(1, tone[1]!);
  ctx.fillStyle = fill;
  ctx.fillRect(left, y, w * hp, 6 * k);
  ctx.fillStyle = ready >= 1 ? '#ffd98a' : '#d9822b';
  ctx.fillRect(left, y + 7.5 * k, w * ready, 2.5 * k);
  const state = p >= impact ? now : was;
  const pips: [string, string][] = [];
  if (state.zeal) pips.push([`${state.zeal}`, '#c86a10']);
  if (state.hex) pips.push([`${state.hex}`, '#7a35a8']);
  if (state.taunt) pips.push(['!', '#b0301f']);
  if (state.charmed) pips.push(['?', '#b04aa2']);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  pips.forEach(([text, tint], i) => {
    const px = left + w + (10 + i * 16) * k;
    ctx.beginPath();
    ctx.arc(px, y + 5 * k, 7.5 * k, 0, 7);
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.strokeStyle = 'rgba(9,7,10,.9)';
    ctx.stroke();
    ctx.fillStyle = '#fff6e4';
    ctx.font = `700 ${11 * k}px "Alegreya Sans", sans-serif`;
    ctx.fillText(text, px, y + 5.6 * k);
  });
  if (!f.summoned) {
    ctx.font = `600 ${15 * k}px Grenze, serif`;
    ctx.textBaseline = 'top';
    ctx.lineWidth = 3.5 * k;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(9,7,10,.85)';
    // Names near the edge slide inward rather than being cut off.
    const room = ctx.measureText(f.name).width / 2 + 5 * k;
    const at = Math.max(room, Math.min(stageWidth - room, x));
    ctx.strokeText(f.name, at, y + 13 * k);
    ctx.fillStyle = '#efe4cc';
    ctx.fillText(f.name, at, y + 13 * k);
  }
  ctx.restore();
}
