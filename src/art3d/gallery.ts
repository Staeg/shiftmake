/**
 * Development page for inspecting sculpts: /gallery3d.html?m=human_knight
 *   yaw=30,120    one figure per angle      do=idle|attack|hurt|dead|cheer|rest
 *   p=0,.3,.46    one figure per moment     zoom=1.6  y=1.7  low
 */
import * as THREE from 'three';
import { Actor } from './actor.ts';
import { Effects } from './fx.ts';
import { Library } from './model.ts';
import { attack, cheer, fall, flinch, idle, type Style3D } from './moves.ts';
import { DECAY, World } from './world.ts';

const query = new URLSearchParams(location.search);
const list = (k: string, d: string) => (query.get(k) ?? d).split(',');
const canvas = document.querySelector('canvas')!;
const world = new World(canvas, query.has('low'));
world.setLook(DECAY, 7);
const library = new Library(world.renderer, query.has('low'));
const fx = new Effects();
world.scene.add(fx.group);
const act = query.get('do') ?? 'idle';

async function main() {
  const names = list('m', 'human_knight');
  const yaws = list('yaw', '35').map(Number);
  const moments = list('p', '0').map(Number);
  const cast = names.flatMap((m) => yaws.flatMap((yaw) => moments.map((p) => ({ m, yaw, p }))));
  const actors = await Promise.all(cast.map(async ({ m }) => new Actor(await library.load(m))));
  const gap = Number(query.get('gap') ?? 1.6);
  actors.forEach((a, i) => {
    a.mesh.position.set((i - (actors.length - 1) / 2) * gap, 0, 0);
    a.mesh.rotation.y = (cast[i]!.yaw * Math.PI) / 180;
    world.scene.add(a.mesh);
  });
  const zoom = Number(query.get('zoom') ?? 1);
  const y = Number(query.get('y') ?? 1);
  const draw = (now: number) => {
    const seconds = query.has('still') ? 1 : now / 1000;
    world.resize(innerWidth, innerHeight, Math.min(2, devicePixelRatio));
    world.camera.position.set(0, y + 0.5 / zoom, 8 / zoom);
    world.camera.lookAt(0, y, 0);
    world.camera.updateProjectionMatrix();
    fx.begin(seconds);
    actors.forEach((a, i) => {
      const { p } = cast[i]!;
      const style = a.model.info.weapon as Style3D;
      const pose = act === 'attack' ? attack(style, p, seconds, 0, 0) : act === 'hurt' ? flinch(style, p, seconds, 0, 1) : act === 'dead' ? fall(style, p, seconds) : act === 'cheer' ? cheer(style, seconds, 0) : idle(style, seconds, i);
      a.pose(pose, new THREE.Vector3(0, 0, 0), Math.sin(seconds * 1.3 + i));
      a.material.fx.wound.value = Number(query.get('wound') ?? 0);
      a.mesh.updateMatrixWorld();
      for (const f of a.model.info.flames ?? []) fx.add({ shape: 'flame', at: a.where('head', f), size: 0.09, color: new THREE.Color(1, 0.55, 0.18), power: 5, add: 1, seed: f[0] * 50, along: new THREE.Vector3(0, 1, 0), stretch: 1.7 });
    });
    fx.end();
    world.render(seconds, { jolt: 0, hush: 0 });
    document.title = `ready ${world.renderer.info.render.calls} calls ${world.renderer.info.render.triangles} triangles`;
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
Object.assign(window, { world });
void main();
