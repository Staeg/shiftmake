/**
 * Draws a battle with sculpted characters. A frame depends
 * only on the replay and the time, so rewinding and scrubbing need no extra work.
 */
import * as THREE from 'three';
import type { BattleEvent, FighterInfo, Snap } from '../engine/battle.ts';
import type { MutatorId } from '../engine/content.ts';
import { drawPlates, drawPopups, type Plate } from '../art/plates.ts';
import { clamp, lerp, span } from '../art/time.ts';
import { afterScene, impactOf, sceneAt, type Staging } from '../art/staging.ts';
import { Actor, figure } from './actor.ts';
import { chance, type Effects } from './fx.ts';
import { modelName } from './cast.ts';
import { HIT, LOOSE, attack, cheer, dodge, fall, flinch, hitstop, idle, isBeast, march, rise, travel, type Style3D } from './moves.ts';
import type { Pose } from './rig.ts';
import { MAGIC, arrive, hueOf, marks, shoot, show, transform, wave, type Struck } from './magic.ts';
import { landOf } from './lands.ts';
import { Place, flames } from './place.ts';
import type { Shot, Studio } from './studio.ts';
import { groundHeight, type World } from './world.ts';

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
  private place: Place;
  readonly studio: Studio;
  /** Everyone as they are at this moment; `people` and `bears` are the two shapes a Druid can have. */
  private actors: Actor[] = [];
  private people: Actor[] = [];
  private bears = new Map<number, Actor>();
  private fx: Effects;
  /** A window on the main screen rather than the whole screen: closer, with bars but no names. */
  private mini: boolean;
  private staging: Staging;
  private spots: THREE.Vector3[] = [];
  private stains: Stain[] = [];
  private spell = new THREE.PointLight('#ffffff', 0, 9, 1.8);
  private half = 3;
  private crowd = 0;
  /** The screen is taller than wide. */
  private upright = false;
  private css = { w: 1, h: 1 };
  private feet = new Map<number, { x: number; y: number; top: number; wide: number }>();

  private constructor(studio: Studio, staging: Staging, mutator: MutatorId | null, mini: boolean) {
    this.studio = studio;
    this.mini = mini;
    this.place = new Place(studio, landOf(mutator), !mini);
    this.world = this.place.world;
    this.fx = studio.fx;
    this.staging = staging;
    this.world.scene.add(this.spell);
  }

  static async create(studio: Studio, staging: Staging, mutator: MutatorId | null, mini = false): Promise<Stage3D> {
    const stage = new Stage3D(studio, staging, mutator, mini);
    try {
      await stage.load();
    } catch (error) {
      stage.dispose();
      throw error;
    }
    return stage;
  }

  private async load(): Promise<void> {
    const { replay } = this.staging;
    const cast = this.studio.library;
    const [models] = await Promise.all([Promise.all(replay.fighters.map((f) => figure(cast, modelName(f, replay.fighters), !this.mini))), this.place.load()]);
    this.actors = this.people = models.map((m) => new Actor(m));
    const shifters = replay.fighters.filter((f) => replay.scenes.some((s) => s.before[f.id]?.bear) || replay.final[f.id]?.bear);
    if (shifters.length) {
      const bear = await figure(cast, 'bear', !this.mini);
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
    await this.studio.prepare(this.world);
  }

  /** Places everyone for this shape of screen, and works out how far back the camera must stand. */
  private layout(aspect: number): void {
    this.upright = aspect < 1.1;
    const sides = [0, 1].map((side) => this.staging.replay.fighters.filter((f) => f.side === side).length);
    // Big fights are seen from higher up, with more room between the rows.
    this.crowd = clamp((Math.max(...sides) - 2) / 4);
    const deep = lerp(7.5, 10.5, this.crowd);
    this.half = 0;
    this.spots = this.staging.spots.map((s) => new THREE.Vector3((s.x - 0.5) * lerp(9.6, 12.5, this.crowd), 0, (s.y - 0.74) * deep));
    // The tall stand behind the short, so a Troll never hides a Goblin.
    for (const side of [0, 1]) {
      const members = this.staging.replay.fighters.filter((f) => f.side === side).map((f) => f.id);
      const depths = members.map((id) => this.spots[id]!.z).sort((a, b) => a - b);
      [...members].sort((a, b) => this.people[b]!.info.height! - this.people[a]!.info.height! || a - b).forEach((id, i) => { this.spots[id]!.z = depths[i]!; });
      // And nobody directly behind anyone else.
      const wide = (id: number) => 0.24 * this.people[id]!.info.height! * (1 - 0.35 * this.crowd);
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
        for (const id of members) if (this.spots[id]!.x * inner < 1.15) this.spots[id]!.x = inner * 1.15;
      }
    }
    if (this.upright) this.stack();
    // How far back the camera must stand for the outermost fighter to stay in frame.
    const slope = Math.tan((this.world.camera.fov * Math.PI) / 360) * aspect;
    this.spots.forEach((s, i) => { this.half = Math.max(this.half, (Math.abs(s.x) + (this.upright ? 0.33 : 0.44) * this.people[i]!.info.height! + (this.upright ? 0.15 : 0.3) + (this.bears.has(i) ? 0.5 : 0)) / slope + s.z); });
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

  /** On an upright phone the enemy stands beyond your own side instead of across from it, so everyone can be bigger. */
  private stack(): void {
    let z = 0;
    for (const side of [1, 0]) {
      const members = this.staging.replay.fighters.filter((f) => f.side === side).map((f) => f.id);
      members.sort((a, b) => this.people[b]!.info.height! - this.people[a]!.info.height! || a - b);
      const cols = members.length > 4 ? 3 : 2;
      const lean = side === 0 ? -1 : 1;
      members.forEach((id, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, members.length - row * cols);
        const col = (i % cols) - (inRow - 1) / 2;
        this.spots[id]!.set(lean * (cols === 3 ? 0.2 : 0.5) + col * 1.45 + (row % 2 ? 0.3 : 0), 0, z + row * 1.7 + (i % cols) * 0.45);
      });
      z += (Math.ceil(members.length / cols) - 1) * 1.7 + 0.45 + 3.4;
    }
    const deepest = Math.max(...this.spots.map((s) => s.z));
    for (const s of this.spots) s.z -= deepest / 2;
  }

  /** Draws onto the studio's own canvas, with bars and numbers on `ctx`. With `copy`, the picture goes onto `ctx` too. */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, frame: Frame3D, copy = this.mini): void {
    if (!w || !h) return;
    const { world, staging, fx } = this;
    const { replay, cleared } = staging;
    if (this.css.w !== w || this.css.h !== h) {
      this.css = { w, h };
      this.layout(w / h);
    }
    world.scene.add(fx.group);
    world.resize(w, h);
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
    this.place.animate(seconds, calm ? 0 : quake, scene.events.some((e) => e.k === 'summon') && landed ? 1 - q : 0);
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
        if (sink <= 0.3 * height) flames(fx, actor, f.cls, seconds);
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

    this.aim(seconds, strike, p, calm ? 0 : shake, calm, deaths.size > 0);
    const shot: Shot = calm ? { jolt: 0, hush: 0 } : { jolt, hush };
    ctx.clearRect(0, 0, w, h);
    world.render(seconds, shot, copy ? ctx : null, w, h);
    this.overlay(ctx, w, h, shown, scene, index, raw, impact);
  }

  private aim(seconds: number, strike: { u: number; t: number } | undefined, p: number, shake: number, calm: boolean, kill: boolean): void {
    const { camera } = this.world;
    const lens = Math.tan((camera.fov * Math.PI) / 360);
    // Wide enough for every fighter, tall enough for a troll and the gate behind.
    const back = Math.max(this.half, (this.mini ? 1.75 : 2.15) / lens + 0.8);
    const eye = new THREE.Vector3(0, this.upright ? back * 0.45 : lerp(2.15, 4.4, this.crowd * 0.8), back);
    const look = new THREE.Vector3(0, this.upright ? 0.75 : 1.78 - 0.45 * this.crowd, 0);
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
    const { replay } = this.staging;
    const k = this.mini ? clamp(Math.min(w / 330, h / 190), 0.7, 1.3) : clamp(Math.min(w / 760, h / 480), 0.82, 1.45) * (1 - 0.18 * this.crowd);
    const moment = { p, impact, timePasses: scene.events[0]!.k === 'time' };
    const plates: Plate[] = [];
    for (const now of shown) {
      const was = scene.before[now.id];
      const f = replay.fighters[now.id]!;
      const spot = this.spots[now.id]!;
      const tall = this.actors[now.id]!.info.height! * this.actors[now.id]!.mesh.scale.x;
      const foot = this.project(new THREE.Vector3(spot.x, 0, spot.z + 0.35), w, h);
      const head = this.project(new THREE.Vector3(spot.x, tall, spot.z), w, h);
      this.feet.set(now.id, { x: foot.x, y: foot.y, top: head.y, wide: (foot.y - head.y) * 0.34 });
      const alpha = index === 0 && f.race ? span(p, 0.4, 0.8) : now.alive ? (was && !was.hidden ? 1 : span(p, impact, impact + 0.2)) : was?.alive ? 1 - span(p, impact + 0.2, 0.9) : 0;
      if (alpha > 0) plates.push({ x: foot.x, y: foot.y + (this.mini ? 2 : 8) * k, was: was ?? now, now, who: f, alpha });
    }
    drawPlates(ctx, plates, moment, k, w, h, !this.mini);
    drawPopups(ctx, scene.events, moment, k * (this.mini ? 0.9 : 1), w, (id) => {
      if (!this.feet.has(id)) return null;
      const body = this.actors[id]!.mesh.position;
      return this.project(new THREE.Vector3(body.x, this.actors[id]!.info.height!, body.z), w, h);
    });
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

  dispose(): void {
    for (const a of [...this.people, ...this.bears.values()]) a.dispose();
    this.spell.dispose();
    this.place.dispose();
  }
}
