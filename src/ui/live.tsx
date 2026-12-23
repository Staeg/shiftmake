/**
 * Live 3D pictures on ordinary pages. The renderer is only downloaded when the first
 * one appears, one is shared by all, and each has a still picture that shows
 * until it is ready, or for good on devices without 3D.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Studio } from '../art3d/studio.ts';
import type { MutatorId } from '../engine/content.ts';

export type Graphics = 'auto' | 'high' | 'low' | 'still';
const KEY = 'shiftmake2.graphics';

export function graphics(): Graphics {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'high' || saved === 'low' || saved === 'still' ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

const saving = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
/** Phones and small tablets get the light version. */
const small = () => matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600 || saving();
export const quality = (): 'high' | 'low' | 'still' => {
  const chosen = graphics();
  return chosen === 'auto' ? (small() ? 'low' : 'high') : chosen;
};
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let current: Promise<Studio | null> | null = null;
let losses = 0;
/** Goes up whenever the renderer is replaced, so that everything using it starts over. */
let round = 0;
const listeners = new Set<() => void>();

function restart(): void {
  void current?.then((gone) => gone?.canvas.remove());
  current = null;
  round++;
  listeners.forEach((l) => l());
}

export function setGraphics(to: Graphics): void {
  try {
    if (to === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, to);
  } catch { /* It still applies until the page closes, since the choice is read again only then. */ }
  const old = current;
  losses = 0;
  restart();
  void old?.then((s) => s?.dispose());
}

/**
 * The first 3D context can keep whoever asks for it waiting for more than a second while the graphics
 * card starts up. A worker asks first, so that it is not the page.
 */
const wakeUp = () => new Promise<void>((done) => {
  if (typeof OffscreenCanvas === 'undefined') return done();
  const code = `let c; try { c = new OffscreenCanvas(1, 1).getContext('webgl2', { powerPreference: 'high-performance' }); c?.clear(16384); c?.finish(); } catch {} postMessage(0); setTimeout(() => { c?.getExtension('WEBGL_lose_context')?.loseContext(); close(); }, 5000);`;
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  const finish = () => { URL.revokeObjectURL(url); done(); };
  try {
    const worker = new Worker(url);
    worker.onmessage = worker.onerror = finish;
    setTimeout(finish, 6000);
  } catch {
    finish();
  }
});

/** The shared renderer, or null where there will only be stills. */
export function studio(): Promise<Studio | null> {
  if (quality() === 'still' || losses > 2) return Promise.resolve(null);
  return (current ??= Promise.all([import('../art3d/studio.ts'), wakeUp()]).then(([{ Studio }]) => {
    const made = new Studio(document.createElement('canvas'), quality() === 'low');
    made.canvas.className = 'field';
    // Phones take the graphics away from pages in the background. Build it again a few times, then settle for stills.
    const mine = round;
    made.canvas.addEventListener('webglcontextlost', () => {
      if (mine !== round) return;
      losses++;
      restart();
    });
    return made;
  }).catch((error: unknown) => {
    console.warn('No 3D here, so pictures stay still:', error);
    losses = 9;
    return null;
  }));
}

/** Quietly gets Rifts ready before anyone looks at them. */
export async function prepareRifts(rifts: { mutator: MutatorId; who: string[] }[]): Promise<void> {
  const s = await studio();
  if (!s) return;
  const { foresee } = await import('../art3d/camp.ts');
  for (const r of rifts) await foresee(s, r.mutator, r.who).catch(() => {});
}

export function useRound(): number {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return round;
}

// ---- Drawing them all ------------------------------------------------------------

export interface Picture {
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): void;
  /** Something is happening in it right now, so it deserves every frame. */
  busy?(): boolean;
  dispose(): void;
}

interface View {
  canvas: HTMLCanvasElement;
  picture: Picture;
  studio: Studio;
  /** Milliseconds between frames. Infinity draws once per size. */
  every: number;
  last: number;
  size: string;
  visible: boolean;
}

const views = new Set<View>();
let running = false;
let before = 0;

function loop(now: number): void {
  if (!views.size) {
    running = false;
    return;
  }
  requestAnimationFrame(loop);
  const wanted: [number, View][] = [];
  for (const v of views) {
    if (!v.visible) continue;
    const w = v.canvas.clientWidth;
    const h = v.canvas.clientHeight;
    if (!w || !h) continue;
    const late = v.size === `${w}x${h}` ? (now - v.last) / (v.picture.busy?.() ? Math.min(16, v.every) : v.every) : 1e6;
    if (late >= 0.9) wanted.push([late, v]);
  }
  wanted.sort((a, b) => b[0] - a[0]);
  // A few at a time, whoever has waited longest first, so a page full of them never stutters.
  // The first time costs the graphics card far more, so newcomers take turns.
  const fresh = wanted.find(([, v]) => !v.last);
  if (fresh) paint(fresh[1], now);
  else for (const [, v] of wanted.slice(0, perFrame())) paint(v, now);
  if (wanted.length) [...views][0]!.studio.pace(now - before);
  before = now;
}
/** How many small pictures are redrawn per frame. */
const perFrame = () => (quality() === 'low' ? 1 : 3);

function paint(v: View, now: number): void {
  const w = v.canvas.clientWidth;
  const h = v.canvas.clientHeight;
  const ratio = Math.min(2, devicePixelRatio || 1);
  if (v.canvas.width !== Math.round(w * ratio) || v.canvas.height !== Math.round(h * ratio)) {
    v.canvas.width = Math.round(w * ratio);
    v.canvas.height = Math.round(h * ratio);
  }
  const ctx = v.canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  v.picture.draw(ctx, w, h, now);
  v.canvas.dataset.live = '';
  v.last = now;
  v.size = `${w}x${h}`;
}

/** A live picture filling its parent, over `children` as its still. Remade whenever `id` changes. */
export function Live({ id, make, wait = 0, silent, onState, children }: {
  id: string;
  make: (studio: Studio) => Promise<Picture>;
  /** Its still says it all, so nobody needs to know that more is coming. */
  silent?: boolean;
  /** Milliseconds to leave the network alone first. */
  wait?: number;
  onState?: (state: 'live' | 'still') => void;
  children?: ComponentChildren;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const turn = useRound();
  const [ready, setReady] = useState(false);
  const latest = useRef({ make, onState });
  latest.current = { make, onState };
  useEffect(() => {
    let left = false;
    let view: View | null = null;
    const el = canvas.current!;
    delete el.dataset.live;
    setReady(false);
    const tell = (state: 'live' | 'still') => { setReady(true); latest.current.onState?.(state); };
    const watch = new IntersectionObserver(([e]) => { if (view) view.visible = e!.isIntersecting; seen = e!.isIntersecting; });
    let seen = true;
    watch.observe(el);
    const begin = async () => {
      const s = await studio();
      if (left) return;
      if (!s) return tell('still');
      const picture = await latest.current.make(s);
      if (left) return picture.dispose();
      view = { canvas: el, picture, studio: s, every: calm() ? Infinity : quality() === 'low' ? 90 : 33, last: 0, size: '', visible: seen };
      views.add(view);
      if (!running) {
        running = true;
        before = performance.now();
        requestAnimationFrame(loop);
      }
      tell('live');
    };
    const timer = setTimeout(() => begin().catch((error: unknown) => {
      console.warn('Keeping the still picture:', error);
      if (!left) tell('still');
    }), wait);
    return () => {
      left = true;
      clearTimeout(timer);
      watch.disconnect();
      if (view) {
        views.delete(view);
        view.picture.dispose();
      }
    };
  }, [id, turn, wait]);
  return (
    <span class="live">
      {children}
      <canvas ref={canvas} aria-hidden="true" />
      {!ready && !silent && <Opening />}
    </span>
  );
}

/** Shown over anything that is still on its way. */
export function Opening({ children }: { children?: ComponentChildren }) {
  return <span class="opening" role="status"><i aria-hidden="true" />{children ?? <span class="unseen">Loading</span>}</span>;
}
