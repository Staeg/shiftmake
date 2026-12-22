/**
 * Draws a battle with sculpted characters. Like the paper stage, a frame depends
 * only on the replay and the time, so rewinding and scrubbing need no extra work.
 */
import * as THREE from 'three';
import type { BattleEvent, FighterInfo, Snap } from '../engine/battle.ts';
import { drawStatIcon } from '../art/icons.ts';
import { clamp, lerp, span } from '../art/poses.ts';
import { afterScene, impactOf, popups, sceneAt, type Staging } from '../art/stage.ts';
import { Actor } from './actor.ts';
import { Effects, chance } from './fx.ts';
import { Library } from './model.ts';
import { modelName } from './cast.ts';
import { HIT, attack, cheer, dodge, fall, flinch, hitstop, idle, rise, travel, type Style3D } from './moves.ts';
import type { Pose } from './rig.ts';
import { DECAY, World, groundHeight, type Shot } from './world.ts';
import { NOISE, skin } from './material.ts';

/** How far each weapon reaches, and the part of it that cuts: [grip end, tip]. */
const REACH: Record<Style3D, number> = { sword: 1.35, axe: 2.05, staff: 1.2, rusty: 1.2 };
const EDGE: Record<Style3D, [number, number]> = { sword: [0.25, 0.98], axe: [0.6, 1.4], staff: [0.5, 0.8], rusty: [0.2, 0.84] };
const WEIGHT: Record<Style3D, number> = { sword: 0.7, axe: 1.5, staff: 0.3, rusty: 0.35 };

const color = (s: string) => new THREE.Color(s);
const RED = color('#7d0806');
const GORE: Record<string, THREE.Color> = { human: RED, troll: color('#5a0a14'), goblin: color('#38420a') };
const DUST = color('#8d8175');
const BONE = color('#c9b98f');
const GREEN = color('#46ff95');
const FLAME = color('#ff8c2e');
const SPARK = color('#ffc27a');
const WHITE = color('#ffffff');
const BLACK = color('#000000');
const goreOf = (f: FighterInfo) => (f.race ? GORE[f.race] ?? RED : BONE);

const UP = new THREE.Vector3(0, 1, 0);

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
  private actors: Actor[] = [];
  private fx = new Effects();
  private staging: Staging;
  private spots: THREE.Vector3[] = [];
  private stains: Stain[] = [];
  private spell = new THREE.PointLight('#ffffff', 0, 9, 1.8);
  private rift?: THREE.ShaderMaterial;
  private half = 3;
  private crowd = 0;
  private css = { w: 1, h: 1 };
  private feet = new Map<number, { x: number; y: number; top: number; wide: number }>();
  private slow = 0;

  private constructor(canvas: HTMLCanvasElement, staging: Staging, low: boolean, seed: number) {
    this.world = new World(canvas, low);
    this.staging = staging;
    this.world.setLook(DECAY, seed);
    this.world.scene.add(this.fx.group, this.spell);
  }

  static async create(canvas: HTMLCanvasElement, staging: Staging, seed: number): Promise<Stage3D> {
    const low = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
    const stage = new Stage3D(canvas, staging, low, seed % 89);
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
      Promise.all(replay.fighters.map((f) => cast.load(modelName(f)))), props.load('gate'), props.load('decay'),
    ]);
    this.actors = models.map((m) => new Actor(m));
    this.actors.forEach((a) => this.world.scene.add(a.mesh));
    for (const [model, place] of [[gate, [0, -0.15, -10.2, 1.2]], [plain, [0, 0, 0, 1]]] as const) {
      const material = skin(model);
      const mesh = new THREE.Mesh(model.geometry, material);
      mesh.position.set(place[0], place[1], place[2]);
      mesh.scale.setScalar(place[3]);
      mesh.castShadow = mesh.receiveShadow = true;
      this.world.scene.add(mesh);
      if (model === gate) mesh.add(this.makeRift(gate.info.center as number[], gate.info.radius as number));
    }
  }

  private makeRift(center: number[], radius: number): THREE.Mesh {
    this.rift = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: { value: 0 }, surge: { value: 0 } },
      vertexShader: 'varying vec2 at; void main() { at = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float time, surge; varying vec2 at; ${NOISE}
        void main() {
          float r = length(at), a = atan(at.y, at.x);
          // Everything inside is pulled round and down, like water into a drain.
          float turn = a + 2.4 / (r + .35) - time * .16; vec2 q = vec2(cos(turn), sin(turn)) * (r * 2.2 + time * .05);
          float n = fbm3(q * 1.5 + 3.), m = fbm(q * 3.4 - time * .11 + n * 2.);
          float ragged = r + (fbm3(vec2(cos(a), sin(a)) * 2.4 + vec2(9., time * .3)) - .5) * .34;
          float inside = smoothstep(.99, .93, ragged);
          vec3 c = mix(vec3(.012, .006, .022), vec3(.20, .055, .26), smoothstep(.42, .8, m));
          c += vec3(1., .38, .10) * pow(smoothstep(.50, .86, n * .6 + m * .5), 2.) * 1.5 * smoothstep(.15, .9, r);
          c += vec3(1., .52, .20) * exp(-abs(ragged - .93) * 26.) * (1.3 + surge * 4.);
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
    // How far back the camera must stand for the outermost fighter to stay in frame.
    const slope = Math.tan((this.world.camera.fov * Math.PI) / 360) * aspect;
    this.spots.forEach((s, i) => { this.half = Math.max(this.half, (Math.abs(s.x) + 0.36 * this.actors[i]!.model.info.height! + 0.15) / slope + s.z); });
    const { replay } = this.staging;
    this.stains = [];
    replay.scenes.forEach((scene, index) => {
      const at = this.staging.starts[index]! + impactOf(scene) * this.staging.durations[index]!;
      scene.events.forEach((e, i) => {
        const hurt = e.k === 'attack' ? [e.t, e.dmg] : e.k === 'hurt' ? [e.u, e.amt] : e.k === 'death' ? [e.u, 40] : null;
        if (!hurt || !hurt[1] || !replay.fighters[hurt[0]!]!.race) return;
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
    const { world, staging, fx, actors } = this;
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

    const hurtBy = new Map<number, number>();
    for (const e of scene.events) {
      if (e.k === 'attack' && e.dmg > 0) hurtBy.set(e.t, (hurtBy.get(e.t) ?? 0) + e.dmg);
      if (e.k === 'hurt') hurtBy.set(e.u, (hurtBy.get(e.u) ?? 0) + e.amt);
    }
    const dodged = new Set(scene.events.flatMap((e) => (e.k === 'dodge' ? [e.u] : [])));
    const deaths = new Set(scene.events.flatMap((e) => (e.k === 'death' ? [e.u] : [])));
    const styleOf = (id: number) => actors[id]!.model.info.weapon as Style3D;
    const force = (id: number) => clamp((hurtBy.get(id) ?? 0) / (after[id]!.maxHp * 0.18), 0.35, 1.4);
    const landedBlow = strike && !dodged.has(strike.t) && hurtBy.has(strike.t);
    // Blows bite: everything holds still for an instant, longer for heavy weapons and kills.
    const hold = landedBlow && !calm ? 0.025 + 0.03 * WEIGHT[styleOf(strike.u)] + (deaths.has(strike.t) ? 0.03 : 0) : 0;
    const p = hold ? hitstop(raw, hold) : raw;
    const landed = raw >= impact;
    const q = clamp((p - impact) / (1 - impact));
    const sceneTime = staging.durations[index]! / 1000;
    const since = (raw - impact) * sceneTime;

    fx.begin(seconds);
    this.spell.intensity = 0;
    this.drawStains(time);
    this.drawAir(seconds);

    const shown: Snap[] = [];
    // Anyone not in this moment is off the field, even right after a rewind.
    actors.forEach((a) => { a.mesh.visible = false; });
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
      const { fx: look } = actor.material;
      const side = f.side === 0 ? 1 : -1;
      const height = actor.model.info.height!;
      // Half turned to the enemy, half to the viewer.
      let yaw = side * (now.charmed ? -1.15 : 1.08);
      let sink = 0;
      let pose: Pose;
      let drag: THREE.Vector3 | undefined;
      actor.mesh.position.set(spot.x, 0, spot.z);
      look.gone.value = 0;
      look.flash.value.setRGB(0, 0, 0);
      look.ember.value.copy(f.race ? FLAME : GREEN);
      const state = landed ? now : was ?? now;
      const health = was ? lerp(was.hp / Math.max(1, was.maxHp), now.hp / Math.max(1, now.maxHp), clamp(since * 6)) : 1;
      look.wound.value = f.race ? clamp(1 - health) ** 1.2 * 0.85 : 0;
      look.glow.value = now.alive ? 0.45 + 0.9 * clamp(lerp((was ?? now).ready, now.ready, raw) / 100) : 0;
      look.rim.value.setRGB(0, 0, 0);
      if (state.zeal) look.rim.value.add(color('#ff7a1c').multiplyScalar(Math.min(1.4, 0.25 + state.zeal * 0.08)));
      if (state.hex) look.rim.value.add(color('#8a2cff').multiplyScalar(Math.min(1.4, 0.3 + state.hex * 0.08)));

      if (was && !was.alive) {
        pose = fall(style, 1);
        if (!f.race) actor.mesh.visible = false;
      } else if (!now.alive && landed) {
        pose = fall(style, q, seconds, phase);
        look.glow.value = 1 - span(q, 0, 0.3);
        if (!f.race) look.gone.value = span(q, 0.35, 1);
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
        const run = strike.style === 'melee' ? Math.max(0, distance - REACH[style] - 0.18 * actors[strike.t]!.model.info.height!) : 0;
        const at = (when: number) => {
          const { out, hop } = travel(style, when);
          return actor.mesh.position.copy(spot).addScaledVector(toward, out * run).setY(run ? hop : 0);
        };
        const far = clamp(run / 2);
        if (strike.style === 'melee' && p > 0.34 && p < 0.66 && !calm) {
          // Sample the last moments of the swing for the smear behind the blade.
          const pairs: [THREE.Vector3, THREE.Vector3][] = [];
          const [inner, outer] = EDGE[style];
          for (let i = 0; i < 14; i++) {
            const when = p - i * 0.0075;
            if (when < 0.3) break;
            at(when);
            actor.mesh.rotation.y = yaw;
            actor.mesh.updateMatrixWorld();
            actor.rig.solve(attack(style, when, seconds, phase, far));
            pairs.push([actor.where('weapon', [0, inner, 0]), actor.where('weapon', [0, outer, 0])]);
          }
          fx.ribbon(pairs, color(style === 'rusty' ? '#7dffb4' : '#ffe2bd'), 0.75 * span(p, 0.36, 0.42) * (1 - span(p, 0.54, 0.66)));
        }
        const before = travel(style, p - 0.03).out;
        const pace = ((travel(style, p).out - before) * run) / (0.03 * sceneTime);
        drag = new THREE.Vector3(0, 0, clamp(-pace * 0.09, -0.9, 0.6));
        at(p);
        pose = attack(style, p, seconds, phase, far);
        if (style === 'axe' && !calm && landedBlow) this.dust(target, q * 1.3, 0.9, index);
      } else if (dodged.has(f.id) && landed) {
        pose = dodge(style, q, seconds, phase);
      } else if (hurtBy.has(f.id) && landed) {
        const power = force(f.id);
        pose = flinch(style, q, seconds, phase, power);
        // Knocked back, boots sliding.
        const shove = span(q, 0, 0.12) * (1 - span(q, 0.4, 0.95)) * 0.28 * power / (0.6 + WEIGHT[style]);
        actor.mesh.position.x -= side * shove;
      } else if (!was || was.hidden) {
        const up = rise(style, q, seconds, phase);
        pose = up.pose;
        sink = up.sink * height * 1.02;
        look.glow.value = 1 + 3 * (1 - q);
        this.grave(spot, q, index * 5 + f.id);
      } else {
        pose = idle(style, seconds, phase);
      }
      if (strike?.t === f.id && landedBlow && landed && !calm) {
        const white = clamp(1 - since / 0.07) * 0.5;
        look.flash.value.setRGB(white, white * 0.75, white * 0.6);
      }
      if (state.veiled && now.alive) {
        look.gone.value = 0.34 + 0.05 * Math.sin(seconds * 1.4 + phase);
        look.ember.value.set('#5b4dff');
      }

      actor.mesh.rotation.y = yaw;
      actor.mesh.position.y -= sink;
      actor.pose(pose, drag, Math.sin(seconds * 1.3 + phase) * 0.7 + Math.sin(seconds * 3.7 + phase) * 0.3);
      actor.mesh.updateMatrixWorld();
      if (state.alive) this.flames(actor, seconds);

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
    let shake = 0;
    if (landed) {
      for (const [id, amount] of hurtBy) {
        const f = replay.fighters[id]!;
        const chest = actors[id]!.where('chest', (actors[id]!.model.info.chest as [number, number, number]) ?? [0, 1.2, 0.2]);
        const hit = strike?.t === id;
        const burst = scene.events.some((e) => e.k === 'hurt' && e.u === id && /Blast|Echo|Mitosis/.test(e.via));
        if (!hit && !burst) {
          // The land itself wearing them down: ash lifting off the skin.
          for (let i = 0; i < 9 && since < 0.7; i++) fx.add({ shape: 'smoke', at: chest.clone().add(new THREE.Vector3((chance(id + i) - 0.5) * 0.8, (chance(id + i * 3) - 0.5) * 1.1 + since * 0.9, 0.2)), size: 0.22 + since * 0.5, color: BLACK, alpha: 0.55 * (1 - since / 0.7), seed: i + id });
          continue;
        }
        this.wound(chest, since, amount, force(id), f, index * 31 + id, hit && styleOf(id) === 'sword');
        if (!hit && !calm) fx.add({ shape: 'ring', at: chest, size: 0.4 + span(since, 0, 0.4) * 1.9, color: color('#9a6bff'), power: 2.2, alpha: 1 - span(since, 0.05, 0.42), add: 1 });
      }
      if (landedBlow) {
        const power = force(strike.t) * (0.45 + 0.6 * WEIGHT[styleOf(strike.u)]) + (deaths.has(strike.t) ? 0.45 : 0);
        shake = power * Math.exp(-since * 7.5);
        jolt = clamp(1 - since / 0.16) * power;
        if (deaths.has(strike.t)) hush = clamp(since * 12) * (1 - span(since, 0.25, 0.9));
      }
    }
    if (strike && strike.style !== 'melee') this.bolt(strike, p, since, seconds);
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
    const look = new THREE.Vector3(0, lerp(1.78, 2.0, tall), 0);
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

  private flames(actor: Actor, seconds: number): void {
    const { info } = actor.model;
    for (const f of info.flames ?? []) this.fx.add({ shape: 'flame', at: actor.where('head', f), size: 0.1, color: FLAME, power: 5, add: 1, seed: f[0] * 50, along: UP, stretch: 1.7 });
    if (info.packflame) this.fx.add({ shape: 'flame', at: actor.where('chest', info.packflame as [number, number, number]), size: 0.085, color: GREEN, power: 4, add: 1, seed: 3, along: UP, stretch: 1.7 });
    if (info.weapon === 'staff') {
      // The caged fire.
      const at = actor.where('weapon', [0, 0.72, 0]);
      this.fx.add({ shape: 'flame', at: at.clone().add(new THREE.Vector3(0, 0.05, 0)), size: 0.26, color: GREEN, power: 2.6, add: 1, seed: 8, along: UP, stretch: 1.5 });
      this.fx.add({ shape: 'soft', at, size: 0.95, color: GREEN, power: 0.5, alpha: 0.8 + 0.2 * Math.sin(seconds * 9), add: 1 });
    }
  }

  private drawStains(time: number): void {
    let last = this.stains.length;
    while (last > 0 && this.stains[last - 1]!.at > time) last--;
    for (const s of this.stains.slice(Math.max(0, last - 70), last)) {
      const age = time - s.at;
      this.fx.add({ shape: 'stain', at: new THREE.Vector3(s.x, groundHeight(s.x, s.z) + 0.018, s.z), size: s.size * (0.5 + 0.5 * clamp(age / 220)), color: s.tint, power: 0.34, alpha: 0.86, seed: s.seed, spin: s.seed * 6.3, flat: true });
    }
  }

  /** Ash drifting toward the Rift. */
  private drawAir(seconds: number): void {
    const n = this.world.low ? 26 : 60;
    for (let i = 0; i < n; i++) {
      const life = (seconds * (0.05 + chance(i) * 0.05) + chance(i * 3.3)) % 1;
      const x = (chance(i * 1.9) - 0.5) * 13 * (1 - life * 0.45) + Math.sin(seconds * 0.6 + i) * 0.3;
      const at = new THREE.Vector3(x, 0.2 + chance(i * 7.7) * 3.6 + life * 0.9, 5 - life * 12);
      const hot = i % 4 === 0;
      this.fx.add({ shape: 'soft', at, size: hot ? 0.055 : 0.045 + chance(i * 5) * 0.03, color: hot ? FLAME : DUST, power: hot ? 3.5 : 0.8, alpha: Math.sin(life * Math.PI) * (hot ? 0.9 : 0.5), add: hot ? 1 : 0 });
    }
    for (let i = 0; i < 5; i++) {
      const life = (seconds * 0.022 + i / 5) % 1;
      this.fx.add({ shape: 'smoke', at: new THREE.Vector3(-9 + life * 18, 0.5, -3.6 - i * 0.6), size: 5.5, color: color('#54494f'), alpha: Math.sin(life * Math.PI) * 0.16, seed: i * 1.7 });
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

  /** The ground breaking open under something that should have stayed down. */
  private grave(at: THREE.Vector3, q: number, seed: number): void {
    const glow = 1 - span(q, 0.45, 1);
    this.fx.add({ shape: 'ring', at: new THREE.Vector3(at.x, 0.04, at.z), size: 1.1 + q * 1.3, color: GREEN, power: 2.4, alpha: glow, add: 1, flat: true, spin: q * 2 });
    this.fx.add({ shape: 'soft', at: new THREE.Vector3(at.x, 0.25, at.z), size: 2.4, color: GREEN, power: 0.9, alpha: glow, add: 1 });
    this.dust(at, q * 1.1, 0.8, seed);
    for (let i = 0; i < 18; i++) {
      const t = q * 1.3 - chance(seed + i * 2) * 0.4;
      if (t <= 0) continue;
      const a = chance(seed + i) * 6.3;
      const y = 3.1 * t - 5.4 * t * t;
      if (y < 0) continue;
      const out = 0.2 + t * (0.5 + chance(seed + i * 5));
      this.fx.add({ shape: 'drop', at: new THREE.Vector3(at.x + Math.cos(a) * out, y, at.z + Math.sin(a) * out), size: 0.03 + chance(seed + i * 7) * 0.05, color: color('#5a4d49') });
    }
    this.spell.color.copy(GREEN);
    this.spell.position.set(at.x, 0.7, at.z + 0.4);
    this.spell.intensity = Math.max(this.spell.intensity, 16 * glow);
  }

  private wound(from: THREE.Vector3, since: number, amount: number, power: number, f: FighterInfo, seed: number, metal: boolean): void {
    const { fx } = this;
    const away = f.side === 0 ? -1 : 1;
    const tint = goreOf(f);
    const wet = f.race !== null;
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

  /** Grave fire thrown from the staff. */
  private bolt(strike: { u: number; t: number; dmg: number }, p: number, since: number, seconds: number): void {
    const { fx, actors } = this;
    const muzzle = actors[strike.u]!.where('weapon', [0, 0.75, 0]);
    const target = actors[strike.t]!.where('chest', (actors[strike.t]!.model.info.chest as [number, number, number]) ?? [0, 1.2, 0.2]);
    const charge = span(p, 0.08, 0.33) * (1 - span(p, 0.36, 0.42));
    if (charge > 0) {
      fx.add({ shape: 'soft', at: muzzle, size: 0.6 + 1.1 * charge, color: GREEN, power: 1.6, alpha: charge, add: 1 });
      for (let i = 0; i < 16; i++) {
        const t = (p * 5 + chance(i)) % 1;
        const a = chance(i * 3) * 6.3 + p * 9;
        const r = (1 - t) * 0.9;
        fx.add({ shape: 'soft', at: muzzle.clone().add(new THREE.Vector3(Math.cos(a) * r, (chance(i * 7) - 0.5) * r * 2, Math.sin(a) * r)), size: 0.07, color: GREEN, power: 4, alpha: charge * t, add: 1 });
      }
    }
    this.spell.color.copy(GREEN);
    this.spell.position.copy(muzzle);
    this.spell.intensity = Math.max(this.spell.intensity, 18 * charge);
    const flight = (p - 0.345) / (HIT - 0.345);
    if (flight > 0 && since < 0) {
      const path = (t: number) => muzzle.clone().lerp(target, clamp(t)).add(new THREE.Vector3(0, Math.sin(clamp(t) * Math.PI) * 0.5, 0));
      for (let i = 12; i >= 0; i--) {
        const t = flight - i * 0.045;
        if (t < 0) continue;
        const wobble = new THREE.Vector3(0, Math.sin(t * 22 + i) * 0.06, Math.cos(t * 19) * 0.08);
        fx.add({ shape: i ? 'smoke' : 'soft', at: path(t).add(wobble), size: i ? 0.5 - i * 0.028 : 0.75, color: GREEN, power: i ? 1.8 : 3.2, alpha: 1 - i / 14, add: 1, seed: i + seconds });
      }
      fx.add({ shape: 'star', at: path(flight), size: 0.9, color: color('#d8ffe6'), power: 2.5, add: 1, spin: seconds * 7 });
      this.spell.position.copy(path(flight));
      this.spell.intensity = 26;
    }
    if (since >= 0 && since < 0.6) {
      const t = since / 0.6;
      fx.add({ shape: 'ring', at: target, size: 0.4 + (1 - (1 - t) ** 3) * 2.1, color: GREEN, power: 2.2, alpha: (1 - t) ** 2, add: 1 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.3 + chance(strike.u + i);
        fx.add({ shape: 'flame', at: target.clone().add(new THREE.Vector3(Math.cos(a) * t * 1.1, Math.sin(a) * t * 0.9 + t * 0.5, 0.15)), size: 0.42 * (1 - t), color: GREEN, power: 2.6, alpha: 1 - t, add: 1, seed: i * 2.3, along: UP, stretch: 1.6 });
      }
      this.spell.position.copy(target).add(new THREE.Vector3(0, 0.2, 0.7));
      this.spell.intensity = 40 * (1 - t) ** 2;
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
    const k = clamp(Math.min(w / 760, h / 480), 0.82, 1.45);
    const timePasses = scene.events[0]!.k === 'time';
    for (const now of shown) {
      const was = scene.before[now.id];
      const f = replay.fighters[now.id]!;
      const spot = this.spots[now.id]!;
      const tall = this.actors[now.id]!.model.info.height!;
      const foot = this.project(new THREE.Vector3(spot.x, 0, spot.z + 0.35), w, h);
      const head = this.project(new THREE.Vector3(spot.x, tall, spot.z), w, h);
      this.feet.set(now.id, { x: foot.x, y: foot.y, top: head.y, wide: (foot.y - head.y) * 0.34 });
      const fade = now.alive ? (was && !was.hidden ? 1 : span(p, impact, impact + 0.2)) : was?.alive ? 1 - span(p, impact + 0.2, 0.9) : 0;
      if (fade > 0) plate(ctx, foot.x, Math.min(h - 32 * k, foot.y + 8 * k), was ?? now, now, p, impact, timePasses, f, fade, k, w);
    }
    if (p < impact) return;
    for (const [id, list] of popups(scene.events)) {
      if (!this.feet.has(id)) continue;
      const body = this.actors[id]!.mesh.position;
      const crown = this.project(new THREE.Vector3(body.x, this.actors[id]!.model.info.height!, body.z), w, h);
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
    this.actors.forEach((a) => a.dispose());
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
