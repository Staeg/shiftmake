/** Paints a land's sky, ground and reflections with shaders, once. Costs a few milliseconds and no download. */
import * as THREE from 'three';
import type { Look } from './lands.ts';
import { NOISE } from './material.ts';
import { Pass } from './pass.ts';

export interface LandMaps {
  sky: THREE.Texture;
  relief: THREE.Texture;
  ground: THREE.Texture;
  light: THREE.Texture;
  dispose: () => void;
}

const c = (s: string) => new THREE.Color(s);

export function paintLand(renderer: THREE.WebGLRenderer, look: Look, big: boolean): LandMaps {
  const made: THREE.WebGLRenderTarget[] = [];
  /** Runs a shader once into a texture. */
  const paint = (w: number, h: number, fragment: string, uniforms: Record<string, THREE.IUniform>, repeat: boolean): THREE.Texture => {
    const target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, type: repeat ? THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: repeat, minFilter: repeat ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, anisotropy: repeat ? (big ? 4 : 2) : 1 });
    if (repeat) target.texture.wrapS = target.texture.wrapT = THREE.MirroredRepeatWrapping;
    const pass = new Pass(renderer, uniforms, fragment);
    pass.to(target);
    pass.dispose();
    renderer.setRenderTarget(null);
    made.push(target);
    return target.texture;
  };

  const seed = { value: 7.5 };
  const sky = paint(big ? 2048 : 1024, big ? 1024 : 512, SKY, {
    zenith: { value: c(look.zenith) }, horizon: { value: c(look.horizon) }, murk: { value: c(look.murk) }, fog: { value: c(look.fog) }, ember: { value: c(look.rift) }, seed,
    sun: { value: ['none', 'dead', 'eye', 'twins', 'shards'].indexOf(look.sky.sun) }, cover: { value: look.sky.cloud }, rush: { value: look.sky.rush },
  }, false);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  const size = big ? 2048 : 1024;
  const relief = paint(size, size, RELIEF, { seed, cracks: { value: look.floor.cracks }, grooves: { value: look.floor.grooves } }, true);
  const ground = paint(size, size, GROUND, { relief: { value: relief }, texel: { value: 1 / size }, dark: { value: c(look.ground[0]) }, mid: { value: c(look.ground[1]) }, pale: { value: c(look.ground[2]) }, seed }, true);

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
  const pmrem = new THREE.PMREMGenerator(renderer);
  const lit = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  for (const m of room.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
    m.geometry.dispose();
    m.material.dispose();
  }
  made.push(lit);
  return { sky, relief, ground, light: lit.texture, dispose: () => made.forEach((t) => t.dispose()) };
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
