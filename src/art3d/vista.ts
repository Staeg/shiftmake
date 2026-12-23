/** Pictures where nobody fights: a Unit's portrait, Units standing right on the page, and the company at its gate. */
import * as THREE from 'three';
import { clamp, lerp } from '../art/time.ts';
import { Actor, figure } from './actor.ts';
import { CREST } from './cast.ts';
import type { LandId } from './lands.ts';
import { cheer, idle, type Style3D } from './moves.ts';
import { Place, flames, smokeMaterial } from './place.ts';
import type { Loan, Studio } from './studio.ts';
import { World } from './world.ts';

export interface Standing {
  /** "race/class", or the name of a creature. */
  who: string;
  x: number;
  z: number;
  /** In radians. 0 looks at the viewer. */
  yaw: number;
}

const CALM = { jolt: 0, hush: 0 };
const CUT = { ...CALM, cut: true };
const BLACK = new THREE.Color('#000000');

/** People standing around, breathing. */
class Crowd {
  readonly actors: Actor[];
  readonly cast: Standing[];
  constructor(cast: Standing[], actors: Actor[], scene: THREE.Scene) {
    this.cast = cast;
    this.actors = actors;
    actors.forEach((a, i) => {
      a.mesh.position.set(cast[i]!.x, 0, cast[i]!.z);
      a.mesh.rotation.y = cast[i]!.yaw;
      a.look.glow.value = 0.9;
      scene.add(a.mesh);
    });
  }

  static async load(studio: Studio, cast: Standing[], scene: THREE.Scene): Promise<Crowd> {
    return new Crowd(cast, await Promise.all(cast.map(async ({ who }) => new Actor(await figure(studio.library, who)))), scene);
  }

  pose(studio: Studio, seconds: number, happy = false): void {
    this.actors.forEach((a, i) => {
      const style = (a.info.weapon ?? 'sword') as Style3D;
      const phase = i * 1.7;
      a.pose(happy ? cheer(style, seconds, phase) : idle(style, seconds, phase), undefined, Math.sin(seconds * 1.3 + phase) * 0.7 + Math.sin(seconds * 3.7 + phase) * 0.3);
      a.mesh.updateMatrixWorld();
      flames(studio.fx, a, this.cast[i]!.who.split('/').pop()!, seconds);
      const height = a.info.height!;
      for (const foot of a.info.weapon === 'wolf' ? [] : ['foot.L', 'foot.R']) studio.fx.add({ shape: 'soft', at: a.where(foot, [0, 0, 0]).setY(0.025), size: 0.36 * height, color: BLACK, alpha: 0.75, flat: true });
      studio.fx.add({ shape: 'soft', at: new THREE.Vector3(a.mesh.position.x, 0.02, a.mesh.position.z), size: height * 1.05, color: BLACK, alpha: 0.55, flat: true });
    });
  }

  dispose(): void {
    this.actors.forEach((a) => a.dispose());
  }
}

function aim(camera: THREE.PerspectiveCamera, eye: THREE.Vector3, look: THREE.Vector3): void {
  camera.position.copy(eye);
  camera.lookAt(look);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** The company on the title screen, in front of its gate. Also takes the stills of empty lands. */
export class Scene {
  private place: Place;
  private crowd!: Crowd;
  private studio: Studio;
  private title: boolean;
  private half = 1;
  private top = 2;

  private constructor(studio: Studio, place: Place, title: boolean) {
    this.studio = studio;
    this.title = title;
    this.place = place;
  }

  static async create(studio: Studio, land: LandId, cast: Standing[], title = false): Promise<Scene> {
    const made = new Scene(studio, await Place.create(studio, land, title), title);
    try {
      const crowd = (made.crowd = await Crowd.load(studio, cast, made.place.world.scene));
      made.half = Math.max(...cast.map((c, i) => Math.abs(c.x) + 0.42 * crowd.actors[i]!.info.height!));
      made.top = Math.max(...crowd.actors.map((a) => (a.info.tall as number | undefined) ?? a.info.height!));
      await studio.prepare(made.place.world);
    } catch (error) {
      made.dispose();
      throw error;
    }
    return made;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, seconds: number, fit = { half: this.half, top: this.top }): void {
    const { studio, place } = this;
    const { world } = place;
    world.scene.add(studio.fx.group);
    world.resize(w, h);
    studio.fx.begin(seconds);
    place.animate(seconds);
    this.crowd.pose(studio, seconds);
    studio.fx.end();
    const aspect = w / h;
    const lens = Math.tan((world.camera.fov * Math.PI) / 360);
    const drift = Math.sin(seconds * 0.23);
    if (this.title) {
      // On wide screens the company stands to the right, leaving room for the menu.
      const wide = clamp((aspect - 1) / 0.6);
      const back = Math.max(lerp(2.5, 2.35, wide) / lens, (fit.half * lerp(1.02, 1.42, wide)) / (lens * aspect));
      const x = -lerp(0, 0.29, wide) * back * lens * aspect;
      aim(world.camera, new THREE.Vector3(x + drift * 0.18, 1.7, back), new THREE.Vector3(x, 1.95, 0));
    } else {
      const back = Math.max((fit.top * 0.56) / lens, fit.half / (lens * aspect)) + 0.4;
      const high = fit.top * 0.53;
      aim(world.camera, new THREE.Vector3(drift * 0.12, high + 0.25, back), new THREE.Vector3(0, high, 0));
    }
    world.render(seconds, CALM, ctx, w, h);
  }

  dispose(): void {
    this.crowd?.dispose();
    this.place.dispose();
  }
}

/** One Unit against smoke in its class's color. */
export class Portrait {
  private world: World;
  private crowd!: Crowd;
  private studio: Studio;
  private smoke: THREE.ShaderMaterial;
  private started: number | null = null;
  /** Turned by hand, in radians. */
  turn = 0;

  private constructor(studio: Studio, who: string, loan: Loan) {
    this.studio = studio;
    this.world = new World(studio, 'decay', false, loan);
    for (const name of ['sky', 'ground']) this.world.scene.getObjectByName(name)!.visible = false;
    // Shaders depend on whether there is fog, so it stays, too thin to see.
    (this.world.scene.fog as THREE.FogExp2).density = 0;
    const tint = new THREE.Color(CREST[who.split('/').pop()!] ?? '#8a7a6a');
    this.world.back.color.copy(tint).lerp(new THREE.Color('#ffffff'), 0.25);
    this.world.back.position.set(-2.5, 3.2, -4);
    this.world.back.intensity = 6;
    this.world.key.intensity = 14;
    this.world.riftLight.intensity = 0;
    this.smoke = smokeMaterial(tint);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.smoke);
    this.world.own.push(sheet.geometry);
    sheet.frustumCulled = false;
    sheet.renderOrder = -10;
    this.world.scene.add(sheet);
  }

  static async create(studio: Studio, who: string): Promise<Portrait> {
    const made = new Portrait(studio, who, await studio.borrow('decay', false));
    try {
      made.crowd = await Crowd.load(studio, [{ who, x: 0, z: 0, yaw: 0 }], made.world.scene);
      await studio.prepare(made.world);
    } catch (error) {
      made.dispose();
      throw error;
    }
    return made;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, seconds: number): void {
    const { studio, world } = this;
    this.started ??= seconds;
    world.scene.add(studio.fx.group);
    world.resize(w, h);
    studio.fx.begin(seconds);
    const [actor] = this.crowd.actors as [Actor];
    const beast = actor.info.weapon === 'wolf' || actor.info.weapon === 'bear';
    actor.mesh.rotation.y = (beast ? 0.75 : 0.42) + this.turn + Math.sin((seconds - this.started) * 0.5) * 0.25;
    this.crowd.pose(studio, seconds);
    studio.fx.end();
    this.smoke.uniforms.time!.value = seconds;
    const height = actor.info.height!;
    const tall = Math.max(height, (actor.info.tall as number | undefined) ?? 0);
    const lens = Math.tan((world.camera.fov * Math.PI) / 360);
    const [top, bottom] = [tall * 1.06, -0.05 * height];
    const back = Math.max((top - bottom) / 2 / lens, (0.44 * height) / (lens * (w / h)));
    const y = (top + bottom) / 2;
    aim(world.camera, new THREE.Vector3(0, y + 0.08 * height, back), new THREE.Vector3(0, y, 0));
    world.render(seconds, CALM, ctx, w, h);
  }

  dispose(): void {
    this.crowd?.dispose();
    this.smoke.dispose();
    this.world.dispose();
  }
}

/** Units standing side by side with nothing behind them, so that they stand on the page itself. */
export class Lineup {
  private world: World;
  private crowd!: Crowd;
  private studio: Studio;
  /** What must fit: half the width, and the height. */
  private half = 0;
  private top = 0;

  private constructor(studio: Studio, loan: Loan) {
    this.studio = studio;
    const world = (this.world = new World(studio, 'decay', false, loan));
    for (const name of ['sky', 'ground']) world.scene.getObjectByName(name)!.visible = false;
    (world.scene.fog as THREE.FogExp2).density = 0;
    world.back.color.set('#ffb98a');
    world.back.position.set(-2.5, 3.2, -4);
    world.back.intensity = 5;
    world.key.intensity = 14;
    world.riftLight.intensity = 0;
  }

  static async create(studio: Studio, who: string[]): Promise<Lineup> {
    const made = new Lineup(studio, await studio.borrow('decay', false));
    try {
      made.crowd = await Crowd.load(studio, who.map((name) => ({ who: name, x: 0, z: 0, yaw: name === 'wolf' || name === 'bear' ? 0.75 : 0.42 })), made.world.scene);
      made.crowd.pose(studio, 0);
      let x = 0;
      const boxes = made.crowd.actors.map((a) => {
        const box = a.reach();
        // As wide as it looks once turned.
        const turned = box.applyMatrix4(new THREE.Matrix4().makeRotationY(a.mesh.rotation.y * 0.5));
        return { left: Math.min(-0.3, turned.min.x), right: Math.max(0.3, turned.max.x), top: turned.max.y };
      });
      made.crowd.actors.forEach((a, i) => {
        const box = boxes[i]!;
        // Weapons may cross in front of a neighbour a little.
        if (i) x += (boxes[i - 1]!.right - box.left) * 0.82;
        a.mesh.position.x = x;
      });
      const [first, last] = [boxes[0]!.left, x + boxes[boxes.length - 1]!.right];
      for (const a of made.crowd.actors) a.mesh.position.x -= (first + last) / 2;
      made.half = (last - first) / 2 + 0.06;
      // The small look small, but not lost.
      const top = Math.max(...boxes.map((b) => b.top)) * 1.03 + 0.03;
      made.top = Math.max(top, lerp(top, 3.1, 0.12));
      await studio.prepare(made.world);
    } catch (error) {
      made.dispose();
      throw error;
    }
    return made;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, seconds: number): void {
    const { studio, world } = this;
    world.scene.add(studio.fx.group);
    world.resize(w, h);
    studio.fx.begin(seconds);
    this.crowd.pose(studio, seconds);
    studio.fx.end();
    const lens = Math.tan((world.camera.fov * Math.PI) / 360);
    const under = 0.12 * this.top;
    const back = Math.max((this.top + under) / 2 / lens, this.half / (lens * (w / h)));
    // Feet stay near the bottom edge, however wide the picture is.
    const y = back * lens - under;
    aim(world.camera, new THREE.Vector3(0, y + 0.1 * this.top, back), new THREE.Vector3(0, y, 0));
    world.render(seconds, CUT, ctx, w, h);
  }

  dispose(): void {
    this.crowd?.dispose();
    this.world.dispose();
  }
}
