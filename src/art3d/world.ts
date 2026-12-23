/** One place to draw: its light, sky and ground, and the camera looking at it. */
import * as THREE from 'three';
import { LOOKS, type LandId } from './lands.ts';
import { NOISE } from './material.ts';
import type { Safe } from '../art/carve.ts';
import type { Loan, Shot, Studio } from './studio.ts';

export type { Shot };

export class World {
  readonly studio: Studio;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.5, 220);
  readonly key: THREE.DirectionalLight;
  readonly back: THREE.DirectionalLight;
  readonly riftLight: THREE.PointLight;
  /** One lamp for all magic. It is always there, because shaders depend on the number of lights. */
  readonly spell = new THREE.PointLight('#ffffff', 0, 9, 1.8);
  /** How brightly the ground is lit from below. */
  readonly fissures = { value: 0 };
  /** Whatever must be thrown away along with this world. */
  readonly own: { dispose: () => void }[] = [];
  private width = 2;
  private height = 2;

  /** `big` worlds fill the screen; the others are windows on a page. */
  constructor(studio: Studio, land: LandId, big: boolean, { maps, release }: Loan) {
    this.studio = studio;
    const look = LOOKS[land];
    const c = (s: string) => new THREE.Color(s);
    this.key = new THREE.DirectionalLight(look.key, look.keyPower);
    this.key.position.set(-3, 8.2, 8.5);
    this.key.castShadow = true;
    // Some light gets everywhere: a face in the shade of a hat must still be readable.
    this.key.shadow.intensity = 0.8;
    this.key.shadow.mapSize.setScalar(!big ? 768 : studio.low ? 1024 : 2048);
    Object.assign(this.key.shadow.camera, { left: -8.5, right: 8.5, top: 6.5, bottom: -5.5, near: 1, far: 30 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.022;
    this.back = new THREE.DirectionalLight(c(look.rift).lerp(c('#ffd9b8'), 0.35), 3.4);
    this.back.position.set(0.5, 1.9, -8);
    this.riftLight = new THREE.PointLight(look.rift, 30, 24, 1.7);
    this.riftLight.position.set(0, 2.9, -7.2);
    this.scene.add(this.key, this.key.target, this.back, this.riftLight, this.spell);

    this.scene.fog = new THREE.FogExp2(c(look.fog), look.density);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 24), new THREE.MeshBasicMaterial({ map: maps.sky, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.name = 'sky';
    dome.rotation.y = -Math.PI / 2;
    this.scene.add(dome);
    this.scene.environment = maps.light;
    this.scene.environmentIntensity = 2.3;
    this.fissures.value = look.floor.lit;

    const geometry = new THREE.PlaneGeometry(90, 60, big ? 180 : 90, big ? 120 : 60).rotateX(-Math.PI / 2);
    const p = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)));
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ map: maps.ground, roughness: 0.95, metalness: 0, envMapIntensity: 0.55 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { relief: { value: maps.relief }, wet: { value: look.floor.water }, lit: this.fissures, litTint: { value: c(look.floor.glow) } });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 worldAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nworldAt = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 worldAt; uniform sampler2D relief; uniform float wet, lit; uniform vec3 litTint; ${NOISE}`)
        .replace('#include <map_fragment>', `
          vec2 g = worldAt.xz / 7.5 + .47; vec2 g2 = mat2(.8, .6, -.6, .8) * worldAt.xz / 17.;
          vec4 ground = texture2D(map, g);
          vec3 ink = ground.rgb;
          // Noise read from the ground's own texture at a larger scale costs far less than computing it.
          float broad = texture2D(relief, worldAt.xz * .021 + .37).z * 1.03;
          diffuseColor.rgb = ink * (.42 + .72 * broad);
          float puddle = min(1., wet) * smoothstep(.65 - .035 * wet, .74 - .035 * wet, texture2D(relief, worldAt.xz * .034 + .71).z * 1.03) * smoothstep(.55 + .1 * wet, .35 + .1 * wet, ground.a);
          // Light from below: in the pools where there is water, in the cracks where there is none.
          vec3 below = litTint * lit * (wet > .5 ? puddle * (.25 + .75 * smoothstep(.55, .75, broad)) : smoothstep(.52, .34, ground.a) * smoothstep(.36, .56, broad) * 4.);`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += below;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.92 - .15 * ground.a, .30, puddle); diffuseColor.rgb *= 1. - .55 * puddle;')
        .replace('#include <normal_fragment_maps>', `
          vec4 r1 = texture2D(relief, g), r2 = texture2D(relief, g2);
          vec2 slope = ((r1.xy - .5) * 2.5 + (r2.xy - .5) * 1.25) * (1. - puddle);
          normal = normalize(mat3(viewMatrix) * normalize(vec3(slope.x, 1., slope.y)));`)
        // Low light rakes the ground at an angle that would drown it in orange.
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          vec3 lit = reflectedLight.directDiffuse; float warm = max(0., lit.r - lit.b);
          reflectedLight.directDiffuse = lit - vec3(.62, .30, 0.) * warm; reflectedLight.directSpecular *= .15 * (1. - puddle); reflectedLight.indirectSpecular *= .2 * (1. - puddle);`);
    };
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = 'ground';
    this.scene.add(mesh);
    this.own.push(geometry, material, dome.geometry, dome.material, this.key, { dispose: release });
  }

  /** Call before drawing, with the size in CSS pixels. The camera fills `safe` with what matters, and the rest of the picture shows what lies beyond. */
  resize(w: number, h: number, safe?: Safe): void {
    const { width, height } = this.studio.measure(w, h);
    this.width = width;
    this.height = height;
    this.camera.aspect = safe ? safe.w / safe.h : w / h;
    if (safe) this.camera.setViewOffset(safe.w, safe.h, -safe.x, -safe.y, w, h);
  }

  /** Draws, and copies the picture to `onto` unless the canvas itself is on the page. */
  render(seconds: number, shot: Shot, onto: CanvasRenderingContext2D | null, w: number, h: number): void {
    this.studio.render(this.scene, this.camera, this.width, this.height, seconds, shot, !onto);
    if (onto) this.studio.copy(onto, this.width, this.height, w, h);
  }

  dispose(): void {
    // Effects belong to the studio and move on to the next picture.
    this.studio.fx.group.removeFromParent();
    this.own.forEach((o) => o.dispose());
  }
}

/** Flat where people fight, rolling further out. */
export function groundHeight(x: number, z: number): number {
  const out = Math.max(0, Math.hypot(x / 9, (z + 0.5) / 4.6) - 1);
  const waves = Math.sin(x * 0.31 + 1.3) * Math.cos(z * 0.37) + 0.5 * Math.sin(x * 0.83 + z * 0.59);
  return Math.min(1, out) * waves * 0.42 + Math.min(3.2, Math.max(0, -z - 12) * 0.07) * (0.6 + 0.4 * Math.sin(x * 0.17 + 2));
}
