/**
 * Development page that takes every still picture the game uses and hands them to
 * `scripts/stills.ts`, which saves them: /stills.html, or ?only=portraits|lands|camp|title|emblems.
 * Without that script running, they are only shown.
 */
import { CLASS_IDS, MUTATORS, RACE_IDS } from '../engine/content.ts';
import { POWERS } from '../engine/powers.ts';
import { COMPANY } from './cast.ts';
import { emblem } from './emblems.ts';
import { Hearth } from './hearth.ts';
import type { LandId } from './lands.ts';
import { Studio } from './studio.ts';
import { Lineup, Scene } from './vista.ts';

const query = new URLSearchParams(location.search);
const only = query.get('only');
const save = query.has('save');
const studio = new Studio(document.createElement('canvas'), false);
studio.library.sharp = true;
let count = 0;

async function keep(name: string, canvas: HTMLCanvasElement, quality: number): Promise<void> {
  if (!save || count < 80) document.body.style.background = '#4a3a3a', document.body.append(Object.assign(new Image(), { src: canvas.toDataURL('image/webp', quality), width: Math.min(canvas.width, 240), title: name }));
  if (save) {
    const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), 'image/webp', quality));
    await fetch(`http://localhost:5198/${name}`, { method: 'POST', body: await blob.arrayBuffer() });
  }
  document.title = `${++count} ${name}`;
}

function blank(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  // Drawn at twice the size and shrunk, for clean edges.
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  return [canvas, canvas.getContext('2d')!];
}

async function main() {
  if (!only || only === 'portraits') {
    const asked = query.get('who')?.split(',');
    const names = asked ?? [...RACE_IDS.flatMap((r) => [...CLASS_IDS, 'recruit'].map((c) => `${r}/${c}`)), 'wolf', 'skeleton', 'elemental', 'bear'];
    for (const who of names) {
      const [canvas, ctx] = blank(256, 320);
      const p = await Lineup.create(studio, [who]);
      p.draw(ctx, 256, 320, 0);
      p.dispose();
      await keep(who.replace('/', '-'), canvas, 0.8);
    }
  }
  if (!only || only === 'lands') for (const land of [...Object.keys(MUTATORS), 'wilds'] as LandId[]) {
    const [canvas, ctx] = blank(640, 320);
    const s = await Scene.create(studio, land, [{ who: 'human/knight', x: 99, z: 0, yaw: 0 }]);
    s.draw(ctx, 640, 320, 4, { half: 1, top: 2.3 });
    s.dispose();
    await keep(`land-${land}`, canvas, 0.72);
  }
  if (!only || only === 'camp') {
    // The fire and the empty seats. Whoever is home is put on top.
    const made = await Hearth.create(studio);
    const [canvas, ctx] = blank(640, 640);
    await made.plan(COMPANY.map(({ who }) => ({ who, away: true })));
    // Once to send everyone away, once without them.
    for (let i = 0; i < 2; i++) made.draw(ctx, 640, 640, 4000 + i, true);
    made.dispose();
    await keep('camp', canvas, 0.72);
  }
  if (!only || only === 'title') {
    const s = await Scene.create(studio, 'decay', COMPANY, true);
    for (const [name, w, h] of [['title', 1920, 1080], ['title-tall', 860, 760]] as const) {
      const [canvas, ctx] = blank(w, h);
      s.draw(ctx, w, h, 4);
      await keep(name, canvas, 0.74);
    }
    s.dispose();
  }
  if (!only || only === 'emblems') for (const id of Object.keys(POWERS)) await keep(`power-${id}`, await emblem(studio, id, 112), 0.82);
  document.title = `done ${count}`;
}
void main();
