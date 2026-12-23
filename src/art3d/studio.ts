/**
 * The one renderer everything is drawn with. Browsers limit how many 3D canvases
 * a page may have, so small pictures are drawn here one after another and copied out,
 * and the battle screen borrows the canvas itself.
 */
import * as THREE from 'three';
import { Effects } from './fx.ts';
import { LOOKS, type LandId } from './lands.ts';
import { NOISE } from './material.ts';
import { Library } from './model.ts';
import { Painter, type LandMaps } from './paint.ts';
import { Pass } from './pass.ts';
import { breathe, caughtUp } from './turns.ts';
import { warmUp } from './warm.ts';

export interface Shot {
  /** Extra brightness smeared outward from the centre on hard hits, 0 to 1. */
  jolt: number;
  /** Darkens everything but the subject, for killing blows. */
  hush: number;
  /** Leaves everything empty see-through, for figures standing right on the page. */
  cut?: boolean;
}

/** A land's textures. They stay for as long as anyone has not released them. */
export interface Loan {
  maps: LandMaps;
  release: () => void;
}

const LEVELS = 5;

interface Targets {
  main: THREE.WebGLRenderTarget;
  chain: THREE.WebGLRenderTarget[];
}

export class Studio {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  /** Phones and weak machines: smaller models, textures and shadows. */
  readonly low: boolean;
  readonly library: Library;
  readonly fx = new Effects();
  /** Resolution scale, lowered when frames take too long. */
  scale = 1;
  private slow = 0;
  private targets = new Map<string, Targets>();
  private lands = new Map<string, { maps: Promise<LandMaps>; users: number }>();
  private painter: Painter;
  /** Lands are painted one at a time. */
  private easel: Promise<unknown> = Promise.resolve();
  private down: Pass;
  private up: Pass;
  private finish: Pass;

  constructor(canvas: HTMLCanvasElement, low: boolean) {
    this.canvas = canvas;
    this.low = low;
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, depth: false, stencil: false, powerPreference: 'high-performance' }));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.info.autoReset = false;
    // Remembered from now on. Asked later, while the graphics card is busy, it would hold up the page.
    renderer.capabilities.getMaxAnisotropy();
    // Asking whether a shader is in order waits for it to compile.
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.library = new Library(renderer, low);
    this.painter = new Painter(renderer);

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
    this.finish = new Pass(renderer, { map: { value: null }, bloom: { value: null }, time: { value: 0 }, jolt: { value: 0 }, hush: { value: 0 }, exposure: { value: 1 }, cut: { value: 0 } }, `
      uniform sampler2D map, bloom; uniform float time, jolt, hush, exposure, cut; varying vec2 at; ${NOISE}
      vec3 film(vec3 x) { x *= .62; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      vec3 grade(vec3 c) {
        // Cold shadows, warm lights, a little less colour in the middle.
        float l = dot(c, vec3(.3, .59, .11));
        c = mix(vec3(l), c, .92);
        c += (vec3(-.012, -.002, .022) * (1. - l) + vec3(.022, .006, -.022) * l) * .9;
        c = pow(max(c, 0.), vec3(1. / 2.2));
        return mix(c, c * c * (3. - 2. * c), .28);
      }
      void main() {
        vec2 off = at - .5; vec3 c;
        if (jolt > .002) { vec2 s = off * jolt * .022; c = vec3(texture2D(map, at - s).r, texture2D(map, at - s * .5).g, texture2D(map, at).b); }
        else c = texture2D(map, at).rgb;
        c += texture2D(bloom, at).rgb * .055;
        float v = dot(off, off);
        c *= exposure * (1. - v * 1.15 * (1. - cut)) * (1. - hush * .5 * smoothstep(.02, .3, v));
        float a = mix(1., clamp(texture2D(map, at).a, 0., 1.), cut);
        c = grade(film(c));
        // Emptiness has no colour of its own, but glows still spill into it.
        c = max(c - grade(vec3(0.)) * (1. - a), 0.);
        c += (hash1(at * 913. + fract(time) * 71.) - .5) * .022 * a;
        gl_FragColor = vec4(c, a);
      }`);
  }

  /** Sky, ground and reflections for a land. Painted once, then shared by everything showing it. */
  async borrow(land: LandId, big: boolean): Promise<Loan> {
    const large = big && !this.low;
    const key = `${land}${large ? '+' : ''}`;
    let entry = this.lands.get(key);
    if (!entry) {
      const spare = [...this.lands].filter(([, e]) => !e.users);
      // Keep a few that nobody is using, since players go back and forth.
      while (spare.length > (this.low ? 2 : 6)) {
        const [old, e] = spare.shift()!;
        void e.maps.then((m) => m.dispose());
        this.lands.delete(old);
      }
      const maps = this.easel.then(() => this.ready()).then(() => this.painter.paint(LOOKS[land], large, () => caughtUp(this.renderer.getContext() as WebGL2RenderingContext)));
      this.easel = maps.catch(() => {});
      entry = { maps, users: 0 };
    } else this.lands.delete(key);
    this.lands.set(key, entry);
    const mine = entry;
    mine.users++;
    let held = true;
    return { maps: await mine.maps, release: () => { if (held) mine.users--; held = false; } };
  }

  private asked?: Promise<void>;
  /** Every shader there is, all asked for at once, since the browser compiles several at a time. */
  private ready(): Promise<void> {
    return (this.asked ??= breathe().then(() => {
      for (const p of [this.down, this.up, this.finish, this.library]) p.compile();
      warmUp(this, this.painter.compile());
      return this.settled();
    }));
  }

  /** Resolves once every shader asked for so far can be used without waiting. */
  async settled(): Promise<void> {
    const waiting = () => (this.renderer.info.programs as unknown as { isReady(): boolean }[]).some((p) => !p.isReady());
    while (waiting()) await new Promise((done) => setTimeout(done, 8));
  }

  /** Compiles anything a picture needs that was not foreseen, without freezing the page. */
  async prepare(world: { scene: THREE.Scene; camera: THREE.Camera }): Promise<void> {
    world.scene.add(this.fx.group);
    this.renderer.compile(world.scene, world.camera);
    await this.settled();
  }

  dispose(): void {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** How many real pixels a picture of this many CSS pixels gets. */
  measure(w: number, h: number): { width: number; height: number; ratio: number } {
    // Dense screens get a pixel budget: past about two million, nobody can tell.
    const ratio = Math.min(this.low ? 1.6 : 2, devicePixelRatio || 1, Math.sqrt((this.low ? 0.75e6 : 2.1e6) / (w * h))) * this.scale;
    return { width: Math.max(2, Math.round(w * ratio)), height: Math.max(2, Math.round(h * ratio)), ratio };
  }

  /**
   * Draws a scene into the bottom left corner of the canvas. `exact` makes the canvas
   * itself that size, for when it is on the page; otherwise it only ever grows.
   */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number, seconds: number, shot: Shot, exact: boolean): void {
    const { renderer, canvas, down, up, finish } = this;
    if (exact ? canvas.width !== width || canvas.height !== height : canvas.width < width || canvas.height < height) {
      renderer.setSize(exact ? width : Math.max(width, canvas.width), exact ? height : Math.max(height, canvas.height), false);
    }
    const { main, chain } = this.targetsFor(width, height);
    renderer.info.reset();
    renderer.setRenderTarget(main);
    renderer.render(scene, camera);
    let from = main;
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
    finish.uniforms.map!.value = main.texture;
    finish.uniforms.bloom!.value = chain[0]!.texture;
    finish.uniforms.time!.value = seconds;
    finish.uniforms.jolt!.value = shot.jolt;
    finish.uniforms.hush!.value = shot.hush;
    finish.uniforms.cut!.value = shot.cut ? 1 : 0;
    renderer.setViewport(0, 0, width, height);
    finish.to(null);
  }

  /** Copies the picture just drawn onto a page canvas that covers w by h of its own units. */
  copy(ctx: CanvasRenderingContext2D, width: number, height: number, w: number, h: number): void {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.canvas, 0, this.canvas.height - height, width, height, 0, 0, w, h);
  }

  /** Drops resolution when frames come too slowly. Call once per displayed frame. */
  pace(delta: number): void {
    this.slow = delta > 24 && delta < 400 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 24 && this.scale > 0.5) {
      this.scale = Math.max(0.5, this.scale * 0.85);
      this.slow = 0;
    }
  }

  private targetsFor(width: number, height: number): Targets {
    const key = `${width}x${height}`;
    let t = this.targets.get(key);
    if (t) this.targets.delete(key);
    else {
      if (this.targets.size >= 5) {
        const [old, gone] = [...this.targets][0]!;
        gone.main.dispose();
        gone.chain.forEach((c) => c.dispose());
        this.targets.delete(old);
      }
      t = {
        main: new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: this.low || width * height > 1.7e6 ? 2 : 4 }),
        chain: Array.from({ length: LEVELS }, (_, i) => new THREE.WebGLRenderTarget(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1)), { type: THREE.HalfFloatType, depthBuffer: false })),
      };
    }
    this.targets.set(key, t);
    return t;
  }
}
