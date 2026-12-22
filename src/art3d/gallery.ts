/**
 * Development page for inspecting sculpts: /gallery3d.html?m=human/knight,body_orc
 *   race=all|x,y  cls=all|x,y  every pairing, in rows   shade  plain black silhouettes
 *   yaw=30,120    one figure per angle      do=idle|attack|hurt|dead|cheer|rest
 *   p=0,.3,.46    one figure per moment     zoom=1.6  y=1.7  low
 */
import * as THREE from 'three';
import { CLASS_IDS, RACE_IDS } from '../engine/content.ts';
import { Actor, figure } from './actor.ts';
import { Effects } from './fx.ts';
import { Library } from './model.ts';
import { attack, cheer, fall, flinch, idle, type Style3D } from './moves.ts';
import { LOOKS, type LandId } from './lands.ts';
import { World } from './world.ts';

const query = new URLSearchParams(location.search);
const list = (k: string, d: string) => (query.get(k) ?? d).split(',');
const canvas = document.querySelector('canvas')!;
const world = new World(canvas, query.has('low'));
world.setLook(LOOKS[(query.get('land') ?? 'decay') as LandId], 7);
const library = new Library(world.renderer, query.has('low'));
const fx = new Effects();
world.scene.add(fx.group);
const act = query.get('do') ?? 'idle';

async function main() {
  const pick = (key: string, every: readonly string[]) => (query.get(key) === 'all' ? [...every] : list(key, 'human'));
  const crowd = query.has('race') || query.has('cls');
  const races = pick('race', RACE_IDS);
  const names = crowd ? pick('cls', CLASS_IDS).flatMap((c) => races.map((r) => `${r}/${c}`)) : list('m', 'human/knight');
  const yaws = list('yaw', '35').map(Number);
  const moments = list('p', '0').map(Number);
  const cast = names.flatMap((m) => yaws.flatMap((yaw) => moments.map((p) => ({ m, yaw, p }))));
  const actors = await Promise.all(cast.map(async ({ m }) => new Actor(await figure(library, m))));
  const gap = Number(query.get('gap') ?? (crowd ? 2 : 1.6));
  actors.forEach((a, i) => {
    const across = crowd ? Math.max(races.length * yaws.length * moments.length, Number(query.get('across') ?? 0)) : actors.length;
    const rows = Math.ceil(actors.length / across);
    a.mesh.position.set(((i % across) - (across - 1) / 2) * gap, crowd ? (rows - 1 - Math.floor(i / across)) * Number(query.get('rise') ?? 3) : 0, 0);
    a.mesh.rotation.y = (cast[i]!.yaw * Math.PI) / 180;
    world.scene.add(a.mesh);
  });
  const wide = Math.max(...actors.map((a) => Math.abs(a.mesh.position.x))) + 1.3;
  const high = Math.max(...actors.map((a) => a.mesh.position.y)) + 3;
  // Grids are framed whole; single figures are framed by hand.
  const fit = crowd ? Math.max(wide / (Math.tan(0.244) * (innerWidth / innerHeight)), high / 2 / Math.tan(0.244)) : 8;
  const zoom = Number(query.get('zoom') ?? 1) * (8 / fit);
  const y = Number(query.get('y') ?? (crowd ? high / 2 - 0.1 : 1));
  // Nobody stands on air, so grids hide the ground.
  if (crowd) world.scene.getObjectByName('ground')!.visible = false;
  const draw = (now: number) => {
    const seconds = query.has('still') ? 1 : now / 1000;
    world.resize(innerWidth, innerHeight, Math.min(2, devicePixelRatio));
    world.camera.position.set(0, y + 0.5 / zoom, 8 / zoom);
    world.camera.lookAt(0, y, 0);
    world.camera.updateProjectionMatrix();
    fx.begin(seconds);
    actors.forEach((a, i) => {
      const { p } = cast[i]!;
      const style = (a.info.weapon ?? 'sword') as Style3D;
      const pose = act === 'attack' ? attack(style, p, seconds, 0, 0, Number(query.get('v') ?? 0)) : act === 'hurt' ? flinch(style, p, seconds, 0, 1) : act === 'dead' ? fall(style, p, seconds, 0, Number(query.get('v') ?? 0)) : act === 'cheer' ? cheer(style, seconds, 0) : idle(style, seconds, i);
      a.pose(pose, new THREE.Vector3(0, 0, 0), Math.sin(seconds * 1.3 + i));
      a.look.rim.value.set(0.12, 0.13, 0.15);
      a.look.wound.value = Number(query.get('wound') ?? 0);
      a.mesh.updateMatrixWorld();
      for (const f of a.info.flames ?? []) fx.add({ shape: 'flame', at: a.wear('head', f), size: 0.09, color: new THREE.Color(1, 0.55, 0.18), power: 5, add: 1, seed: f[0] * 50, along: new THREE.Vector3(0, 1, 0), stretch: 1.7 });
    });
    fx.end();
    if (query.has('shade')) {
      world.scene.background = new THREE.Color('#9a9a9a');
      for (const o of world.scene.children) if (o.name === 'sky' || o.name === 'ground') o.visible = false;
      for (const a of actors) for (const m of a.materials) { m.color.setScalar(0); m.envMapIntensity = 0; m.metalness = 0; m.fx.glow.value = 0; }
      world.scene.fog = null;
    }
    world.render(seconds, { jolt: 0, hush: 0 });
    document.title = `ready ${world.renderer.info.render.calls} calls ${world.renderer.info.render.triangles} triangles`;
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
Object.assign(window, { world });
void main();
