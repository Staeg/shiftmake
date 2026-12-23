/** The simple battle for devices without 3D: figures that lunge, shudder and fall. */
import { modelName, stillOf } from '../art3d/cast.ts';
import { drawPlates, drawPopups, type Plate } from '../art/plates.ts';
import { afterScene, impactOf, sceneAt, type Staging } from '../art/staging.ts';
import type { Safe } from '../art/carve.ts';
import { clamp, lerp, span } from '../art/time.ts';
import type { MutatorId } from '../engine/content.ts';

const images = new Map<string, HTMLImageElement>();
function picture(url: string): HTMLImageElement | null {
  let image = images.get(url);
  if (!image) images.set(url, (image = Object.assign(new Image(), { src: url })));
  return image.complete && image.naturalWidth ? image : null;
}

export const landStill = (mutator: MutatorId | null) => stillOf(`land-${mutator ?? 'wilds'}`);

/** Draws one moment. Returns where everyone is, for clicks. */
export function drawCards(ctx: CanvasRenderingContext2D, w: number, h: number, staging: Staging, time: number, mutator: MutatorId | null, selected: number | null, mini: boolean, safe: Safe = { x: 0, y: 0, w, h }): Map<number, { x: number; y: number; w: number; h: number }> {
  const { replay, spots, cleared } = staging;
  const { index, p } = sceneAt(staging, time);
  const scene = replay.scenes[index]!;
  const impact = impactOf(scene);
  const landed = p >= impact;
  const q = clamp((p - impact) / (1 - impact));
  ctx.clearRect(0, 0, w, h);
  const land = picture(landStill(mutator));
  if (land) {
    const k = Math.max(w / land.naturalWidth, h / land.naturalHeight);
    ctx.drawImage(land, (w - land.naturalWidth * k) / 2, (h - land.naturalHeight * k) / 2, land.naturalWidth * k, land.naturalHeight * k);
  }
  ctx.fillStyle = 'rgba(12,9,13,.45)';
  ctx.fillRect(0, 0, w, h);

  const strike = scene.events.find((e) => e.k === 'attack');
  const hurt = new Set(scene.events.flatMap((e) => (e.k === 'attack' && e.dmg ? [e.t] : e.k === 'hurt' ? [e.u] : [])));
  const crowd = Math.max(...[0, 1].map((side) => replay.fighters.filter((f) => f.side === side).length));
  const tall = clamp(safe.h * (crowd > 5 ? 0.3 : 0.42), 54, 260);
  const wide = tall * 0.8;
  const place = (id: number) => ({ x: safe.x + lerp(0.5, spots[id]!.x, 0.92) * safe.w, y: safe.y + lerp(0.5, spots[id]!.y - 0.12, 0.95) * safe.h });
  const boxes = new Map<number, { x: number; y: number; w: number; h: number }>();
  const plates: Plate[] = [];
  const shown = afterScene(replay, index)
    .filter((now) => {
      const was = scene.before[now.id];
      const gone = cleared[now.id];
      return !now.hidden && !((!was || was.hidden) && !landed) && !(gone !== undefined && index >= gone && !now.alive) && !(was && !was.alive && replay.fighters[now.id]!.summoned);
    })
    .sort((a, b) => spots[a.id]!.y - spots[b.id]!.y);
  // Whoever is striking passes over everyone else.
  if (strike?.k === 'attack') shown.sort((a, b) => Number(a.id === strike.u) - Number(b.id === strike.u));
  for (const now of shown) {
    const f = replay.fighters[now.id]!;
    const was = scene.before[now.id];
    let { x, y } = place(f.id);
    let alpha = 1;
    let tilt = 0;
    if (strike?.k === 'attack' && strike.u === f.id) {
      const to = place(strike.t);
      const reach = (span(p, 0.2, impact) - 0.25 * span(p, 0, 0.2)) * (1 - span(p, 0.55, 0.95)) * (strike.style === 'melee' ? 0.7 : 0.12);
      x = lerp(x, to.x, reach);
      y = lerp(y, to.y, reach);
    }
    if (hurt.has(f.id) && landed) x += Math.sin(q * 40) * 7 * (1 - q) ** 3;
    if (!was || was.hidden) alpha = q;
    if (!now.alive) {
      const fallen = was?.alive ? (landed ? span(q, 0.1, 0.8) : 0) : 1;
      tilt = (f.side ? 1 : -1) * 0.35 * fallen;
      alpha = f.summoned ? 1 - fallen : 1 - 0.65 * fallen;
      y += fallen * tall * 0.12;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(tilt);
    if (selected === f.id) {
      ctx.strokeStyle = '#ffcf8f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, tall * 0.42, wide * 0.42, tall * 0.07, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const face = picture(stillOf((landed ? now : was ?? now).bear ? 'bear' : modelName(f, replay.fighters)));
    // The right side looks left.
    if (f.side === 1) ctx.scale(-1, 1);
    if (face) {
      if (hurt.has(f.id) && landed) ctx.filter = `sepia(${(1 - q).toFixed(2)}) hue-rotate(-50deg) saturate(${(1 + 4 * (1 - q)).toFixed(2)})`;
      ctx.drawImage(face, -wide / 2, -tall / 2, wide, tall);
    }
    ctx.restore();
    boxes.set(f.id, { x: x - wide / 2, y: y - tall / 2, w: wide, h: tall });
    const seen = now.alive ? alpha : was?.alive ? 1 - q : 0;
    if (seen > 0) {
      const at = place(f.id);
      plates.push({ x: at.x, y: at.y + tall / 2 + 6, was: was ?? now, now, who: f, alpha: seen });
    }
  }
  const moment = { p, impact, timePasses: scene.events[0]!.k === 'time' };
  const k = mini ? clamp(h / 190, 0.7, 1.2) : clamp(Math.min(w / 760, h / 480), 0.82, 1.45);
  drawPlates(ctx, plates, moment, k, w, h, !mini);
  drawPopups(ctx, scene.events, moment, k, w, (id) => {
    const box = boxes.get(id);
    return box ? { x: box.x + box.w / 2, y: box.y + 12 * k } : null;
  });
  return boxes;
}
