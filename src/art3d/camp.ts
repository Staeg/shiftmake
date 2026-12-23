/**
 * A Rift on the board. While planning, the player's Units stand across from whoever holds it, exactly
 * where the fight will start. When the cycle ends, the battle takes over the same land without a cut.
 */
import * as THREE from 'three';
import { CLASSES, type ClassId } from '../engine/content.ts';
import { unitPlaces, type Staging } from '../art/staging.ts';
import type { Safe } from '../art/carve.ts';
import { clamp } from '../art/time.ts';
import type { MutatorId } from '../engine/content.ts';
import { Actor, figure } from './actor.ts';
import { CREST } from './cast.ts';
import { landOf } from './lands.ts';
import { idle, march, type Style3D } from './moves.ts';
import { arrange, phaseOf, view, type Order } from './order.ts';
import { Place, flames } from './place.ts';
import { Stage3D } from './stage3d.ts';
import type { Studio } from './studio.ts';

export interface Muster {
  /** "race/class", at most one of each per side. */
  who: string;
  side: 0 | 1;
  /** Not there yet, or on its way out: shown as a ghost. */
  ghost?: boolean;
}

interface Member extends Muster {
  key: string;
  actor: Actor;
  at: THREE.Vector3 | null;
  /** How much of it has burned away: 0 whole, 1 gone. */
  gone: number;
  leaving: boolean;
}

const CALM = { jolt: 0, hush: 0 };
const BLACK = new THREE.Color('#000000');
const GHOST = 0.42;
export const keyOf = (m: Muster) => `${m.side}:${m.who}`;

export class Camp {
  private readonly studio: Studio;
  private readonly place: Place;
  private readonly mutator: MutatorId;
  private members: Member[] = [];
  private wanted: Muster[] = [];
  private stage: Stage3D | null = null;
  private clock: () => number = () => 0;
  private seen: Pick<Order, 'back' | 'crowd' | 'upright'> | null = null;
  private last = 0;
  private closed = false;
  private restless = true;
  /** Where everyone was in the latest picture, in CSS pixels. Empty during battles. */
  readonly boxes = new Map<string, { x: number; y: number; w: number; h: number }>();

  private constructor(studio: Studio, place: Place, mutator: MutatorId) {
    this.studio = studio;
    this.place = place;
    this.mutator = mutator;
  }

  static async create(studio: Studio, mutator: MutatorId, muster: Muster[]): Promise<Camp> {
    const figures = Promise.all(muster.map((m) => figure(studio.library, m.who)));
    // If the land fails first, nobody else is left to notice a failed figure.
    figures.catch(() => {});
    const place = await Place.create(studio, landOf(mutator), false);
    const made = new Camp(studio, place, mutator);
    try {
      await figures;
      await made.plan(muster);
      // Whoever was here before the picture opened did not just arrive.
      for (const m of made.members) m.gone = m.ghost ? GHOST : 0;
      await studio.prepare(place.world);
    } catch (error) {
      made.dispose();
      throw error;
    }
    return made;
  }

  /** Who should be standing here. The left side must come in roster order, as it does in battle. */
  async plan(muster: Muster[]): Promise<void> {
    this.wanted = muster;
    const figures = new Map(await Promise.all(muster.map(async (m) => [keyOf(m), await figure(this.studio.library, m.who)] as const)));
    // A newer plan may have been made while these loaded.
    if (this.wanted !== muster || this.closed) return;
    for (const m of muster) {
      const key = keyOf(m);
      const old = this.members.find((x) => x.key === key);
      if (old) {
        Object.assign(old, { ghost: m.ghost, leaving: false });
        continue;
      }
      const actor = new Actor(figures.get(key)!);
      actor.look.ember.value.set(CREST[m.who.split('/')[1]!] ?? '#ff7a2a');
      this.place.world.scene.add(actor.mesh);
      this.members.push({ ...m, key, actor, at: null, gone: 1, leaving: false });
    }
    const rank = new Map(muster.map((m, i) => [keyOf(m), i]));
    for (const m of this.members) m.leaving = !rank.has(m.key);
    this.members.sort((a, b) => (rank.get(a.key) ?? 99) - (rank.get(b.key) ?? 99));
    this.restless = true;
  }

  /** Loads a battle in this Rift. It replaces the plan as soon as it is ready, showing the moment `clock` says. */
  async fight(staging: Staging, clock: () => number): Promise<void> {
    const made = await Stage3D.create(this.studio, staging, this.mutator, { mini: true, place: this.place });
    if (this.closed) return made.dispose();
    this.stage?.dispose();
    this.stage = made;
    this.clock = clock;
  }

  /** Back to planning. */
  rest(): void {
    this.stage?.dispose();
    this.stage = null;
    this.restless = true;
  }

  /** Somebody is walking or fading, so the picture must be drawn again even where movement is unwanted. */
  busy(): boolean {
    return !!this.stage || this.restless;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, now: number, calm: boolean, safe: Safe = { x: 0, y: 0, w, h }): void {
    const seconds = now / 1000;
    this.boxes.clear();
    if (this.stage) {
      for (const m of this.members) m.actor.mesh.visible = false;
      this.stage.draw(ctx, w, h, this.clock(), { seconds, selected: null, calm: true, safe });
      return;
    }
    const { studio, place, members } = this;
    const { fx } = studio;
    const { world } = place;
    const delta = Math.min(0.1, seconds - this.last);
    this.last = seconds;
    const speed = calm ? 1 : 1 - Math.exp(-delta * 7);
    const here = members.filter((m) => !m.leaving);
    const spots = ([0, 1] as const).map((side) => unitPlaces(here.filter((m) => m.side === side).map((m) => CLASSES[m.who.split('/')[1] as ClassId].style === 'melee')));
    const next = [0, 0];
    const order = arrange(here.map((m) => {
      const s = spots[m.side]![next[m.side]!++]!;
      return { side: m.side, x: m.side ? 1 - s.x : s.x, y: s.y, height: m.actor.info.height! };
    }), safe.w / safe.h, world.camera.fov);
    this.seen = this.seen && this.seen.upright === order.upright
      ? { back: this.seen.back + (order.back - this.seen.back) * speed, crowd: this.seen.crowd + (order.crowd - this.seen.crowd) * speed, upright: order.upright }
      : { back: order.back, crowd: order.crowd, upright: order.upright };
    this.restless = Math.abs(this.seen.back - order.back) > 0.01;

    world.scene.add(fx.group);
    world.resize(w, h, safe);
    const { eye, look } = view(this.seen, world.camera.fov, true);
    world.camera.position.copy(eye);
    world.camera.lookAt(look);
    world.camera.updateProjectionMatrix();
    world.camera.updateMatrixWorld();
    fx.begin(seconds);
    place.animate(seconds);
    for (const m of [...members]) {
      const { actor } = m;
      const target = order.spots[here.indexOf(m)] ?? m.at;
      const goal = m.leaving ? 1 : m.ghost ? GHOST : 0;
      m.gone += Math.sign(goal - m.gone) * Math.min(Math.abs(goal - m.gone), calm ? 1 : delta * 2.2);
      if (!target || (m.leaving && m.gone >= 1)) {
        actor.dispose();
        members.splice(members.indexOf(m), 1);
        continue;
      }
      m.at ??= target.clone();
      const left = target.distanceTo(m.at);
      m.at.lerp(target, speed);
      if (left > 0.01 || m.gone !== goal) this.restless = true;
      const style = actor.info.weapon as Style3D;
      const phase = phaseOf(m.who, m.side);
      const height = actor.info.height!;
      actor.mesh.visible = true;
      actor.mesh.position.copy(m.at);
      actor.mesh.rotation.y = (m.side === 0 ? 1 : -1) * 1.08;
      actor.look.glow.value = 0.45;
      actor.look.gone.value = m.ghost && m.gone === GHOST ? GHOST + 0.04 * Math.sin(seconds * 2.2) : m.gone;
      actor.pose(left > 0.05 ? march(style, seconds, phase, clamp(left * 1.5)) : idle(style, seconds, phase), undefined, Math.sin(seconds * 1.3 + phase) * 0.7 + Math.sin(seconds * 3.7 + phase) * 0.3);
      actor.mesh.updateMatrixWorld();
      if (m.gone < 0.5) flames(fx, actor, m.who.split('/').pop()!, seconds);
      const solid = 1 - m.gone;
      for (const foot of ['foot.L', 'foot.R']) fx.add({ shape: 'soft', at: actor.where(foot, [0, 0, 0]).setY(0.025), size: 0.36 * height, color: BLACK, alpha: 0.75 * solid, flat: true });
      fx.add({ shape: 'soft', at: new THREE.Vector3(m.at.x, 0.02, m.at.z), size: height * 1.05, color: BLACK, alpha: 0.55 * solid, flat: true });

      const point = (y: number) => {
        const v = new THREE.Vector3(m.at!.x, y, m.at!.z).project(world.camera);
        return { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h };
      };
      const foot = point(-0.1);
      const top = point((actor.info.tall as number | undefined) ?? height);
      const tall = foot.y - top.y;
      if (!m.leaving) this.boxes.set(m.key, { x: foot.x - tall * 0.27, y: top.y, w: tall * 0.54, h: tall });
    }
    fx.end();
    world.render(seconds, CALM, ctx, w, h);
  }

  dispose(): void {
    this.closed = true;
    this.stage?.dispose();
    this.members.forEach((m) => m.actor.dispose());
    this.place.dispose();
  }
}

/** Fetches and unpacks what a Rift will need, ahead of time. */
export async function foresee(studio: Studio, mutator: MutatorId, who: string[]): Promise<void> {
  for (const name of who) await figure(studio.library, name);
  (await Place.create(studio, landOf(mutator), false)).dispose();
}
