/** The renderer: light, sky, ground, and the finishing passes that make a frame. */
import * as THREE from 'three';
import type { Look } from './lands.ts';
import { NOISE } from './material.ts';

const FULLSCREEN = 'varying vec2 at; void main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

class Pass {
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  readonly uniforms: Record<string, THREE.IUniform>;
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, uniforms: Record<string, THREE.IUniform>, fragmentShader: string, blending: THREE.Blending = THREE.NoBlending) {
    this.renderer = renderer;
    this.uniforms = uniforms;
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: FULLSCREEN, fragmentShader, depthTest: false, depthWrite: false, blending, toneMapped: false }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  to(target: THREE.WebGLRenderTarget | null): void {
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }
}

export interface Shot {
  /** Extra brightness smeared outward from the centre on hard hits, 0 to 1. */
  jolt: number;
  /** Darkens everything but the subject, for killing blows. */
  hush: number;
}

const LEVELS = 5;

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.5, 220);
  readonly key: THREE.DirectionalLight;
  readonly back: THREE.DirectionalLight;
  readonly riftLight: THREE.PointLight;
  readonly low: boolean;
  /** How brightly the ground is lit from below. */
  readonly fissures = { value: 0 };
  private target?: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  private down: Pass;
  private up: Pass;
  private finish: Pass;
  /** Resolution scale, lowered when frames take too long. */
  scale = 1;

  constructor(canvas: HTMLCanvasElement, low: boolean) {
    this.low = low;
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.info.autoReset = false;

    this.key = new THREE.DirectionalLight('#ffffff', 3);
    this.key.position.set(-3, 8.2, 8.5);
    this.key.castShadow = true;
    // Some light gets everywhere: a face in the shade of a hat must still be readable.
    this.key.shadow.intensity = 0.8;
    this.key.shadow.mapSize.setScalar(low ? 1024 : 2048);
    Object.assign(this.key.shadow.camera, { left: -8.5, right: 8.5, top: 6.5, bottom: -5.5, near: 1, far: 30 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.022;
    this.back = new THREE.DirectionalLight('#ff9a50', 3);
    this.back.position.set(0.5, 1.9, -8);
    this.riftLight = new THREE.PointLight('#ff8a35', 30, 24, 1.7);
    this.riftLight.position.set(0, 2.9, -7.2);
    this.scene.add(this.key, this.key.target, this.back, this.riftLight);

    this.down = new Pass(renderer, { map: { value: null }, texel: { value: new THREE.Vector2() }, cut: { value: 0 } }, `
      uniform sampler2D map; uniform vec2 texel; uniform float cut; varying vec2 at;
      vec3 tap(vec2 o) { vec3 c = min(texture2D(map, at + o * texel).rgb, 40.); if (cut > 0.) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(cut, cut * 2.4, l) / (1. + l * .06); } return c; }
      void main() { vec3 c = tap(vec2(0.)) * .25;
        c += (tap(vec2(1., 1.)) + tap(vec2(-1., 1.)) + tap(vec2(1., -1.)) + tap(vec2(-1., -1.))) * .125;
        c += (tap(vec2(2., 0.)) + tap(vec2(-2., 0.)) + tap(vec2(0., 2.)) + tap(vec2(0., -2.))) * .0625; gl_FragColor = vec4(c, 1.); }`);
    this.up = new Pass(renderer, { map: { value: null }, texel: { value: new THREE.Vector2() }, amount: { value: 1 } }, `
      uniform sampler2D map; uniform vec2 texel; uniform float amount; varying vec2 at;
      void main() { vec3 c = texture2D(map, at).rgb * 4.;
        c += (texture2D(map, at + vec2(1., 0.) * texel).rgb + texture2D(map, at - vec2(1., 0.) * texel).rgb + texture2D(map, at + vec2(0., 1.) * texel).rgb + texture2D(map, at - vec2(0., 1.) * texel).rgb) * 2.;
        c += texture2D(map, at + texel).rgb + texture2D(map, at - texel).rgb + texture2D(map, at + vec2(1., -1.) * texel).rgb + texture2D(map, at + vec2(-1., 1.) * texel).rgb;
        gl_FragColor = vec4(c / 16. * amount, 1.); }`, THREE.AdditiveBlending);
    this.finish = new Pass(renderer, { map: { value: null }, bloom: { value: null }, time: { value: 0 }, jolt: { value: 0 }, hush: { value: 0 }, exposure: { value: 1 } }, `
      uniform sampler2D map, bloom; uniform float time, jolt, hush, exposure; varying vec2 at; ${NOISE}
      vec3 film(vec3 x) { x *= .62; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      void main() {
        vec2 off = at - .5; vec3 c;
        if (jolt > .002) { vec2 s = off * jolt * .022; c = vec3(texture2D(map, at - s).r, texture2D(map, at - s * .5).g, texture2D(map, at).b); }
        else c = texture2D(map, at).rgb;
        c += texture2D(bloom, at).rgb * .055;
        float v = dot(off, off);
        c *= exposure * (1. - v * 1.15) * (1. - hush * .5 * smoothstep(.02, .3, v));
        c = film(c);
        // Cold shadows, warm lights, a little less colour in the middle.
        float l = dot(c, vec3(.3, .59, .11));
        c = mix(vec3(l), c, .92);
        c += (vec3(-.012, -.002, .022) * (1. - l) + vec3(.022, .006, -.022) * l) * .9;
        c = pow(max(c, 0.), vec3(1. / 2.2));
        c = mix(c, c * c * (3. - 2. * c), .28);
        c += (hash1(at * 913. + fract(time) * 71.) - .5) * .022;
        gl_FragColor = vec4(c, 1.);
      }`);
  }

  setLook(look: Look, seed: number): void {
    const c = (s: string) => new THREE.Color(s);
    this.key.color = c(look.key);
    this.key.intensity = look.keyPower;
    this.back.color = c(look.rift).lerp(c('#ffd9b8'), 0.35);
    this.back.intensity = 3.4;
    this.riftLight.color = c(look.rift);
    this.scene.fog = new THREE.FogExp2(c(look.fog), look.density);

    const sky = this.paint(this.low ? 1024 : 2048, this.low ? 512 : 1024, SKY, {
      zenith: { value: c(look.zenith) }, horizon: { value: c(look.horizon) }, murk: { value: c(look.murk) }, fog: { value: c(look.fog) }, ember: { value: c(look.rift) }, seed: { value: (seed % 97) + 0.5 },
      sun: { value: ['none', 'dead', 'eye', 'twins', 'shards'].indexOf(look.sky.sun) }, cover: { value: look.sky.cloud }, rush: { value: look.sky.rush },
    }, false);
    sky.mapping = THREE.EquirectangularReflectionMapping;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 24), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.name = 'sky';
    dome.rotation.y = -Math.PI / 2;
    this.scene.add(dome);

    // Reflections come from a simple lit room: enough for metal to look like metal.
    const room = new THREE.Scene();
    const panel = (color: THREE.Color, power: number, w: number, h: number, at: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.set(...at);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    const shell = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { a: { value: c(look.murk).multiplyScalar(1.5) }, b: { value: c(look.horizon).multiplyScalar(0.8) }, g: { value: c(look.ground[0]).multiplyScalar(0.5) } },
      vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 a, b, g; varying vec3 d; void main() { gl_FragColor = vec4(d.y < 0. ? mix(b * .5, g, smoothstep(0., -.25, d.y)) : mix(b, a, smoothstep(0., .55, d.y)), 1.); }',
    }));
    room.add(shell);
    panel(c(look.key), 7, 9, 6, [-13, 15, 13]);
    panel(c(look.key), 2.5, 5, 12, [17, 8, 10]);
    panel(c(look.rift), 9, 7, 9, [0, 4, -17]);
    panel(c('#ffffff'), 1.2, 22, 1.2, [0, 3, 19]);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(room, 0.03).texture;
    this.scene.environmentIntensity = 2.3;
    pmrem.dispose();

    this.fissures.value = look.floor.lit;
    this.makeGround(look, seed);
  }

  /** Runs a shader once into a texture. Costs a few milliseconds and no download. */
  private paint(w: number, h: number, fragment: string, uniforms: Record<string, THREE.IUniform>, repeat: boolean): THREE.Texture {
    const target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, type: repeat ? THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: repeat, minFilter: repeat ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, anisotropy: repeat ? (this.low ? 2 : 4) : 1 });
    if (repeat) target.texture.wrapS = target.texture.wrapT = THREE.MirroredRepeatWrapping;
    new Pass(this.renderer, uniforms, fragment).to(target);
    this.renderer.setRenderTarget(null);
    return target.texture;
  }

  private makeGround(look: Look, seed: number): void {
    const c = (s: string) => new THREE.Color(s);
    const size = this.low ? 1024 : 2048;
    const s = { value: (seed % 53) + 0.5 };
    const relief = this.paint(size, size, RELIEF, { seed: s, cracks: { value: look.floor.cracks }, grooves: { value: look.floor.grooves } }, true);
    const color = this.paint(size, size, `${GROUND}`, { relief: { value: relief }, texel: { value: 1 / size }, dark: { value: c(look.ground[0]) }, mid: { value: c(look.ground[1]) }, pale: { value: c(look.ground[2]) }, seed: s }, true);
    const geometry = new THREE.PlaneGeometry(90, 60, 180, 120).rotateX(-Math.PI / 2);
    const p = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)));
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ map: color, roughness: 0.95, metalness: 0, envMapIntensity: 0.55 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { relief: { value: relief }, wet: { value: look.floor.water }, lit: this.fissures, litTint: { value: c(look.floor.glow) } });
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
  }

  resize(w: number, h: number, ratio: number): void {
    // Dense screens get a pixel budget: past about two million, nobody can tell.
    ratio = Math.min(ratio, Math.sqrt((this.low ? 0.75e6 : 2.1e6) / (w * h)));
    const width = Math.max(2, Math.round(w * ratio * this.scale));
    const height = Math.max(2, Math.round(h * ratio * this.scale));
    if (this.target?.width === width && this.target.height === height) return;
    this.renderer.setSize(width, height, false);
    this.target?.dispose();
    this.chain.forEach((t) => t.dispose());
    this.target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: this.low || ratio * this.scale > 1.3 ? 2 : 4 });
    this.chain = Array.from({ length: LEVELS }, (_, i) => new THREE.WebGLRenderTarget(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1)), { type: THREE.HalfFloatType, depthBuffer: false }));
    this.camera.aspect = w / h;
  }

  render(seconds: number, shot: Shot): void {
    const { renderer, target, chain, down, up, finish } = this;
    if (!target) return;
    renderer.info.reset();
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    let from: THREE.WebGLRenderTarget = target;
    chain.forEach((t, i) => {
      down.uniforms.map!.value = from.texture;
      down.uniforms.texel!.value.set(1 / from.width, 1 / from.height);
      down.uniforms.cut!.value = i ? 0 : 1.1;
      down.to(t);
      from = t;
    });
    renderer.autoClear = false;
    for (let i = LEVELS - 1; i > 0; i--) {
      up.uniforms.map!.value = chain[i]!.texture;
      up.uniforms.texel!.value.set(1 / chain[i]!.width, 1 / chain[i]!.height);
      up.to(chain[i - 1]!);
    }
    renderer.autoClear = true;
    finish.uniforms.map!.value = target.texture;
    finish.uniforms.bloom!.value = chain[0]!.texture;
    finish.uniforms.time!.value = seconds;
    finish.uniforms.jolt!.value = shot.jolt;
    finish.uniforms.hush!.value = shot.hush;
    finish.to(null);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.target?.dispose();
    this.chain.forEach((t) => t.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Flat where people fight, rolling further out. */
export function groundHeight(x: number, z: number): number {
  const out = Math.max(0, Math.hypot(x / 9, (z + 0.5) / 4.6) - 1);
  const waves = Math.sin(x * 0.31 + 1.3) * Math.cos(z * 0.37) + 0.5 * Math.sin(x * 0.83 + z * 0.59);
  return Math.min(1, out) * waves * 0.42 + Math.min(3.2, Math.max(0, -z - 12) * 0.07) * (0.6 + 0.4 * Math.sin(x * 0.17 + 2));
}

const SKY = /* glsl */ `
  uniform vec3 zenith, horizon, murk, fog, ember; uniform float seed, cover, rush; uniform int sun; varying vec2 at; ${NOISE}
  void main() {
    float el = (at.y - .5) * 3.14159, az = (at.x - .5) * 6.28318;
    vec3 d = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
    float up = max(0., d.y);
    vec3 c = mix(horizon, murk, smoothstep(0., .32, up)); c = mix(c, zenith, smoothstep(.2, .8, up));
    // Clouds drawn out toward the horizon, as if pulled at.
    vec2 q = d.xz / (up + .16) * .8 * vec2(1. / rush, sqrt(rush)) + seed;
    vec2 w = vec2(fbm(q * .7), fbm(q * .7 + 5.2));
    float n = fbm(q + w * 2.2), m = fbm(q * 2.6 - w * 1.4 + 3.);
    float cloud = smoothstep(.38, .78, n * .75 + m * .35);
    c = mix(c, mix(murk * .35, horizon * 1.25, smoothstep(.3, .75, m)), cloud * cover * smoothstep(0., .1, up));
    vec2 s = vec2(az - .16, el - .165); float r = length(s), a = atan(s.y, s.x);
    c += ember * (sun == 0 ? .16 : .32) * exp(-r * 4.2);
    if (sun == 1) {
      // The dead sun: a black disc with a ragged burning edge, low behind the gate.
      float rays = fbm(vec2(a * 2.2 + seed, r * 3. - .4));
      float disc = smoothstep(.150, .146, r);
      float corona = exp(-max(0., r - .148) * mix(34., 9., rays)) * (1. - disc);
      c += mix(ember, vec3(1., .82, .6), .45) * corona * 2.3;
      c = mix(c, vec3(.006, .004, .008), disc);
      // Cracks in the sky, running out from it.
      float crack = 0.; for (int i = 0; i < 4; i++) { float f = float(i); float t = a - 1.1 - f * 1.45 + (fbm(vec2(r * 7. + f * 9., seed)) - .5) * 1.1; crack += smoothstep(.022 / (r * 6. + .4), 0., abs(t) * r) * smoothstep(.75, .2, r) * smoothstep(.14, .2, r); }
      c += ember * crack * 1.5;
    } else if (sun == 2) {
      // A moon, or an eye that has not blinked yet.
      vec2 m = vec2(az + .30, el - .20); float R = .115, e = length(m), ma = atan(m.y, m.x);
      float body = smoothstep(R, R - .004, e);
      float iris = fbm(vec2(ma * 5., e * 22. + seed));
      vec3 ball = mix(vec3(.80, .78, .70), horizon * 1.5, .45) * (.55 + .5 * iris) * (1. - .5 * smoothstep(.3, 1., e / R));
      ball = mix(ball, ember * (.35 + iris), smoothstep(.62, .50, e / R));
      ball = mix(ball, vec3(.008), smoothstep(.030, .024, length(m * vec2(2.3, .72))));
      c = mix(c, ball * 1.25, body * (1. - .55 * cloud * cover));
      c += mix(ember, horizon, .5) * exp(-max(0., e - R) * 12.) * (1. - body) * .7;
    } else if (sun == 3) {
      for (int i = 0; i < 2; i++) { vec2 o = i == 0 ? vec2(az + .42, el - .27) : vec2(az + .24, el - .19); float R = i == 0 ? .062 : .030, e = length(o); c += mix(ember, vec3(1.), .55) * (smoothstep(R, R - .006, e) * 1.6 + exp(-max(0., e - R) * 14.) * .55) * (1. - .5 * cloud * cover); }
    } else if (sun == 4) {
      // A sun in pieces, still falling apart.
      vec2 g = s * 15. + vec2(fbm(s * 4.) * .8); vec2 i = floor(g), f = fract(g); float d1 = 9., d2 = 9.; vec2 cell = i;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); float e = length(o + hash2(i + o + seed) - f); if (e < d1) { d2 = d1; d1 = e; cell = i + o; } else d2 = min(d2, e); }
      float where = length((cell + hash2(cell + seed)) / 15.);
      float piece = smoothstep(.04 + where * 1.6, .10 + where * 1.6, d2 - d1) * smoothstep(.27, .21, where) * step(hash1(cell + 2.), 1.25 - where * 3.);
      c += (mix(ember, vec3(1., .85, .6), .5) * 1.9 * piece + ember * .9 * exp(-r * 8.)) * (1. - .3 * cloud * cover);
    }
    c = mix(c, fog, smoothstep(.075, -.01, d.y));
    gl_FragColor = vec4(c, 1.);
  }`;

/** x, y slope and height of a cracked, pebbled surface. */
const RELIEF = /* glsl */ `
  uniform float seed, cracks, grooves; varying vec2 at; ${NOISE}
  float height(vec2 p) {
    float h = fbm(p * 5. + seed) * .9;
    // Cracked mud.
    vec2 q = p * 9. + (vec2(fbm(p * 7.), fbm(p * 7. + 9.)) - .5) * 1.1; vec2 i = floor(q), f = fract(q); float d1 = 9., d2 = 9.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); float d = length(o + hash2(i + o + seed) - f); if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d); }
    float dry = smoothstep(.40 - .12 * (cracks - 1.), .60 - .12 * (cracks - 1.), fbm(p * 2.3 + seed * 1.7));
    h = mix(h, .5 + .28 * sin((p.y + .035 * fbm(p * vec2(3., 9.))) * 6.2832 * 11.) * fbm(p * vec2(2., 7.) + 4.) + .25 * fbm(p * vec2(4., 26.)), grooves);
    h += dry * .22 * min(cracks, 1.5) * smoothstep(0., .13, d2 - d1);
    // Pebbles and bone chips.
    for (int k = 0; k < 2; k++) { float s = k == 0 ? 52. : 118.; vec2 r = p * s; vec2 j = floor(r); vec2 o = hash2(j + seed + float(k) * 7.); vec2 e = fract(r) - .25 - o * .5; float a = o.x * 6.3; e = mat2(cos(a), sin(a), -sin(a), cos(a)) * e; e.x *= 1. + o.y; float b = step(.88, hash1(j + 3.7)); h += b * sqrt(max(0., .055 - dot(e, e))) * (k == 0 ? .75 : .35); }
    return h + fbm(p * 46.) * .10;
  }
  void main() { float e = 1. / 1024.; float h = height(at), x = height(at + vec2(e, 0.)), y = height(at + vec2(0., e)); gl_FragColor = vec4(vec2(x - h, y - h) / e * .035 * .4 + .5, h * .6, 1.); }`;

const GROUND = /* glsl */ `
  uniform sampler2D relief; uniform float seed, texel; uniform vec3 dark, mid, pale; varying vec2 at; ${NOISE}
  void main() {
    float h = texture2D(relief, at).z / .6;
    float around = 0.; for (int i = 0; i < 8; i++) { float a = float(i) * .785; around += texture2D(relief, at + vec2(cos(a), sin(a)) * texel * 7.).z / 4.8; }
    float hollow = clamp((around - h) * 7., 0., 1.), proud = clamp((h - around) * 7., 0., 1.);
    float n = fbm(at * 13. + seed), m = fbm(at * 3.1 + seed * 2.);
    vec3 c = mix(dark, mid, smoothstep(.25, .75, n * .6 + m * .5));
    c = mix(c, pale, smoothstep(.52, .8, m) * .45 + proud * .55);
    c *= 1. - .72 * hollow; c *= .8 + .4 * vnoise(at * 420.);
    gl_FragColor = vec4(c, clamp(h, 0., 1.));
  }`;
