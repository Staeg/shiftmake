/** Loads characters and scenery made by forge/ (see forge/mesh.py for the format). */
import * as THREE from 'three';
import { caughtUp, inTurn } from './turns.ts';

export interface ModelInfo {
  v: number;
  t: number;
  lo: [number, number, number];
  hi: [number, number, number];
  /** [name, parent, x, y, z] of each joint in the rest pose. */
  bones?: [string, number, number, number, number][];
  points?: Record<string, [number, number, number]>;
  height?: number;
  weapon?: string;
  offhand?: string;
  /** Where candle flames, ember eyes and the like burn: [x, y, z] on the head. */
  flames?: [number, number, number][];
  [extra: string]: unknown;
}

export interface Model {
  name: string;
  info: ModelInfo;
  geometry: THREE.BufferGeometry;
  maps: { color: THREE.Texture; normal: THREE.Texture; surface: THREE.Texture };
}

/** Downloads a file, trying again when the connection stumbles. */
async function download(url: string): Promise<Response> {
  for (let left = 2; ; left--) {
    const response = await fetch(url).catch((error: unknown) => { if (!left) throw error; return null; });
    if (response?.ok) return response;
    if (!left || (response && response.status < 500)) throw new Error(`Could not load ${url}`);
    await new Promise((done) => setTimeout(done, 1500 - left * 500));
  }
}

async function inflate(url: string): Promise<ArrayBuffer> {
  const response = await download(url);
  return new Response(response.body!.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
}

function readMesh(buffer: ArrayBuffer): { info: ModelInfo; geometry: THREE.BufferGeometry } {
  const size = new DataView(buffer).getUint32(0, true);
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as ModelInfo;
  const bytes = new Uint8Array(buffer);
  let at = 4 + size;
  const { v, t } = info;
  /** One delta-coded 16-bit stream, written into every `step`th slot. */
  const words = (out: Uint16Array | Uint32Array, count: number, step: number, offset: number) => {
    let value = 0;
    for (let i = 0; i < count; i++) {
      value = (value + (bytes[at]! | (bytes[at + 1]! << 8))) & 0xffff;
      out[i * step + offset] = value;
      at += 2;
    }
  };
  const octets = (out: Uint8Array | Int8Array, step: number, offset: number) => {
    for (let i = 0; i < v; i++) out[i * step + offset] = bytes[at++]!;
  };
  const q = new Uint16Array(v * 3);
  for (let i = 0; i < 3; i++) words(q, v, 3, i);
  const position = new Float32Array(v * 3);
  for (let i = 0; i < v * 3; i++) {
    const axis = i % 3;
    position[i] = info.lo[axis]! + (q[i]! / 65535) * (info.hi[axis]! - info.lo[axis]!);
  }
  const uv = new Uint16Array(v * 2);
  for (let i = 0; i < 2; i++) words(uv, v, 2, i);
  const index = new Uint16Array(t * 3);
  words(index, t * 3, 1, 0);
  const normal = new Int8Array(v * 4);
  for (let i = 0; i < 3; i++) octets(normal, 4, i);
  const bone = new Uint8Array(v * 4);
  for (let i = 0; i < 4; i++) octets(bone, 4, i);
  const weight = new Uint8Array(v * 4);
  for (let i = 0; i < 4; i++) octets(weight, 4, i);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return { info, geometry };
}

async function image(url: string): Promise<THREE.Texture> {
  const response = await download(url);
  const bitmap = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Turns the two files into three textures on the graphics card:
 *   color    base colour, glow in alpha
 *   normal   x, y, occlusion, wound mask
 *   surface  unused, roughness, metalness (the layout three.js expects)
 */
class Unpacker {
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const material = new THREE.ShaderMaterial({
      uniforms: { color: { value: null }, data: { value: null }, mode: { value: 0 } },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D color, data; uniform int mode; varying vec2 at;
        // Stay half a texel inside each area so neighbours never leak in.
        float sheet(vec2 corner, float size) {
          vec2 edge = .5 / vec2(textureSize(data, 0));
          return texture2D(data, clamp(corner + at * size, corner + edge, corner + size - edge)).r;
        }
        void main() {
          if (mode == 0) gl_FragColor = vec4(texture2D(color, at).rgb, sheet(vec2(.5, .75), .25));
          else if (mode == 1) gl_FragColor = vec4(sheet(vec2(0.), .5), sheet(vec2(.5, 0.), .5), sheet(vec2(.75, .5), .25), sheet(vec2(.75), .25));
          else gl_FragColor = vec4(1., sheet(vec2(0., .5), .5), sheet(vec2(.5), .25), 1.);
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  compile(): void {
    this.renderer.compile(this.scene, this.camera);
  }

  /** In small steps, since a large upload or a busy graphics card would hold up the page. */
  async run(color: THREE.Texture, data: THREE.Texture): Promise<Model['maps']> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    for (const t of [color, data]) {
      await caughtUp(gl);
      this.renderer.initTexture(t);
    }
    await caughtUp(gl);
    const size = (color.image as ImageBitmap).width;
    const anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    const before = this.renderer.getRenderTarget();
    const uniforms = this.quad.material.uniforms;
    uniforms.color!.value = color;
    uniforms.data!.value = data;
    const made = [0, 1, 2].map((mode) => {
      const target = new THREE.WebGLRenderTarget(mode === 2 ? size / 2 : size, mode === 2 ? size / 2 : size, {
        depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy,
      });
      uniforms.mode!.value = mode;
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, this.camera);
      return target.texture;
    });
    this.renderer.setRenderTarget(before);
    for (const t of [color, data]) {
      t.dispose();
      (t.image as ImageBitmap).close();
    }
    return { color: made[0]!, normal: made[1]!, surface: made[2]! };
  }
}

export class Library {
  private models = new Map<string, Promise<Model>>();
  private unpacker: Unpacker;
  private small: boolean;

  /** Pictures that will be kept deserve the full models even when they are small. */
  sharp = false;

  /** With `small`, for phones, nothing ever uses the full models. */
  constructor(renderer: THREE.WebGLRenderer, small: boolean) {
    this.unpacker = new Unpacker(renderer);
    this.small = small;
  }

  /** Asks for the one shader this needs. */
  compile(): void {
    this.unpacker.compile();
  }

  /** `close` asks for the full model, which is only worth its download when it fills the screen. */
  load(name: string, close = false): Promise<Model> {
    // Scenery only comes in the small size.
    const key = this.small || !(close || this.sharp) || name === 'gate' || name === 'camp' || name.startsWith('land_') ? `${name}.lo` : name;
    let model = this.models.get(key);
    if (!model) {
      const stem = `${import.meta.env.BASE_URL}models/${key}`;
      model = Promise.all([inflate(`${stem}.bin`), image(`${stem}.color.webp`), image(`${stem}.data.webp`)]).then(async ([mesh, color, data]) => ({
        name, ...await inTurn(() => readMesh(mesh)), maps: await inTurn(() => this.unpacker.run(color, data)),
      }));
      // A failed download may be retried.
      model.catch(() => this.models.delete(key));
      this.models.set(key, model);
    }
    return model;
  }
}
