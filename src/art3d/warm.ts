/**
 * One of everything that needs a shader. The browser compiles shaders in the background if asked
 * early enough, and freezes the page if they are first asked for while drawing. three.js also throws a
 * shader away with the last thing using it, so these stay for as long as the renderer does.
 */
import * as THREE from 'three';
import { skin } from './material.ts';
import type { Model } from './model.ts';
import { riftMaterial, smokeMaterial } from './place.ts';
import type { Studio } from './studio.ts';
import { World } from './world.ts';

const dot = () => {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};

/** Asks for every shader a picture can need. They are ready once `studio.settled()` is. `light` is an empty reflection. */
export function warmUp(studio: Studio, light: THREE.Texture): void {
  const { renderer, fx } = studio;
  const world = new World(studio, 'decay', false, { maps: { sky: dot(), relief: dot(), ground: dot(), light, dispose: () => {} }, release: () => {} });
  const shape = new THREE.PlaneGeometry(1, 1);
  const count = shape.attributes.position!.count;
  shape.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(count * 4), 4));
  shape.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(count * 4), 4, true));
  const bones = new THREE.Skeleton([new THREE.Bone()]);
  const people = (material: THREE.Material) => {
    const body = new THREE.SkinnedMesh(shape, material);
    body.bind(bones, new THREE.Matrix4());
    return body;
  };
  const material = skin({ maps: { color: dot(), normal: dot(), surface: dot() } } as unknown as Model);
  world.scene.add(people(material), new THREE.Mesh(shape, material), new THREE.Mesh(shape, riftMaterial('decay')), new THREE.Mesh(shape, smokeMaterial(new THREE.Color())), fx.group);
  renderer.compile(world.scene, world.camera);

  // Shadows are drawn with their own shaders, without the land's fog and reflections.
  const dark = new THREE.Scene();
  dark.add(...world.scene.children.filter((o) => (o as THREE.Light).isLight).map((o) => {
    const light = o.clone() as THREE.Light;
    light.castShadow = o.castShadow;
    return light;
  }));
  const depth = new THREE.MeshDepthMaterial({ side: THREE.BackSide, map: dot() });
  const rods = new THREE.InstancedMesh(shape, new THREE.MeshDepthMaterial({ side: THREE.BackSide }), 1);
  rods.setColorAt(0, new THREE.Color());
  dark.add(people(depth), new THREE.Mesh(shape, depth), rods);
  renderer.compile(dark, world.camera);
}
