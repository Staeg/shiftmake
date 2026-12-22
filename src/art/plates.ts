/** Names, bars and numbers over a battle, drawn flat on top of it. */
import type { BattleEvent, FighterInfo, Snap } from '../engine/battle.ts';
import { drawStatIcon } from './icons.ts';
import { popups } from './staging.ts';
import { clamp, lerp, span } from './time.ts';

export interface Plate {
  x: number;
  y: number;
  was: Snap;
  now: Snap;
  who: FighterInfo;
  alpha: number;
}

export interface Moment {
  /** How far through the scene, and when its effects land. */
  p: number;
  impact: number;
  timePasses: boolean;
}

/** Bars under everyone. Plates that would cover each other slide down, further the more they overlap, so nothing jumps. */
export function drawPlates(ctx: CanvasRenderingContext2D, plates: Plate[], moment: Moment, k: number, w: number, h: number, names: boolean): void {
  const wide = (a: Plate) => (names ? (a.who.summoned ? 56 : 104) : 50) * k;
  const high = (a: Plate) => (names && !a.who.summoned ? 31 : 17) * k;
  plates.sort((a, b) => a.y - b.y);
  plates.forEach((a, i) => {
    for (const b of plates.slice(0, i)) {
      const shared = (wide(a) + wide(b)) / 2 - Math.abs(a.x - b.x);
      a.y += Math.max(0, b.y + high(b) - a.y) * clamp(shared / (24 * k));
    }
    a.y = Math.min(a.y, h - high(a));
    plate(ctx, a.x, a.y, a.was, a.now, moment.p, moment.impact, moment.timePasses, a.who, a.alpha, k, w, names);
  });
}

/** Damage, healing and stat changes rising from whoever they happened to. `crown` finds the top of a head. */
export function drawPopups(ctx: CanvasRenderingContext2D, events: BattleEvent[], { p, impact }: Moment, k: number, w: number, crown: (id: number) => { x: number; y: number } | null): void {
  if (p < impact) return;
  for (const [id, list] of popups(events)) {
    const top = crown(id);
    if (!top) continue;
    list.forEach((label, i) => {
      const q = clamp((p - impact - i * 0.04) / (1 - impact));
      if (q <= 0) return;
      ctx.save();
      ctx.globalAlpha = clamp(q * 10) * (1 - span(q, 0.7, 1));
      const size = label.size * k * (label.big ? 1.25 : 1.05) * (1 + 0.9 * (1 - span(q, 0, 0.14)));
      ctx.font = `700 ${size}px Grenze, "Alegreya Sans", serif`;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5 * k;
      ctx.strokeStyle = 'rgba(10,7,10,.88)';
      const y = Math.max((24 + i * 20) * k, top.y - 6 * k - q * 22 * k - i * 20 * k);
      const icon = label.icon ? size : 0;
      const x = Math.max(34 * k, Math.min(w - 34 * k, top.x - icon * 0.6));
      ctx.strokeText(label.text, x, y);
      ctx.fillStyle = label.color;
      ctx.fillText(label.text, x, y);
      if (label.icon) drawStatIcon(ctx, label.icon, x + ctx.measureText(label.text).width / 2 + icon * 0.35, y - icon * 0.32, icon);
      ctx.restore();
    });
  }
}

function plate(ctx: CanvasRenderingContext2D, x: number, y: number, was: Snap, now: Snap, p: number, impact: number, timePasses: boolean, f: FighterInfo, alpha: number, k: number, stageWidth: number, names: boolean): void {
  const w = (!names ? 42 : f.summoned ? 46 : 78) * k;
  x = Math.max(w / 2 + 5 * k, Math.min(stageWidth - w / 2 - 5 * k, x));
  const left = x - w / 2;
  const max = Math.max(was.maxHp, now.maxHp, 1);
  const hp = clamp(lerp(was.hp, now.hp, span(p, impact, impact + 0.08)) / max);
  const trail = clamp(lerp(was.hp, now.hp, span(p, impact + 0.18, impact + 0.42)) / max);
  const ready = clamp(lerp(was.ready, now.ready, timePasses ? p : span(p, 0, 0.4)) / 100);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(9,7,10,.86)';
  ctx.fillRect(left - 2 * k, y - 2 * k, w + 4 * k, 14 * k);
  ctx.strokeStyle = f.side === 0 ? '#5f8fb8' : '#b8574a';
  ctx.lineWidth = 1.2 * k;
  ctx.strokeRect(left - 2 * k, y - 2 * k, w + 4 * k, 14 * k);
  ctx.fillStyle = '#f0dcc0';
  ctx.fillRect(left, y, w * trail, 6 * k);
  const tone = hp > 0.5 ? ['#a9d06a', '#4f7d2c'] : hp > 0.25 ? ['#f0b84a', '#a0640f'] : ['#ff6a4d', '#97180f'];
  const fill = ctx.createLinearGradient(0, y, 0, y + 6 * k);
  fill.addColorStop(0, tone[0]!);
  fill.addColorStop(1, tone[1]!);
  ctx.fillStyle = fill;
  ctx.fillRect(left, y, w * hp, 6 * k);
  ctx.fillStyle = ready >= 1 ? '#ffd98a' : '#d9822b';
  ctx.fillRect(left, y + 7.5 * k, w * ready, 2.5 * k);
  const state = p >= impact ? now : was;
  const pips: [string, string][] = [];
  if (state.zeal) pips.push([`${state.zeal}`, '#c86a10']);
  if (state.hex) pips.push([`${state.hex}`, '#7a35a8']);
  if (state.taunt) pips.push(['!', '#b0301f']);
  if (state.charmed) pips.push(['?', '#b04aa2']);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  pips.forEach(([text, tint], i) => {
    const px = left + w + (10 + i * 16) * k;
    ctx.beginPath();
    ctx.arc(px, y + 5 * k, 7.5 * k, 0, 7);
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.strokeStyle = 'rgba(9,7,10,.9)';
    ctx.stroke();
    ctx.fillStyle = '#fff6e4';
    ctx.font = `700 ${11 * k}px "Alegreya Sans", sans-serif`;
    ctx.fillText(text, px, y + 5.6 * k);
  });
  if (names && !f.summoned) {
    ctx.font = `600 ${15 * k}px Grenze, serif`;
    ctx.textBaseline = 'top';
    ctx.lineWidth = 3.5 * k;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(9,7,10,.85)';
    // Names near the edge slide inward rather than being cut off.
    const room = ctx.measureText(f.name).width / 2 + 5 * k;
    const at = Math.max(room, Math.min(stageWidth - room, x));
    ctx.strokeText(f.name, at, y + 13 * k);
    ctx.fillStyle = '#efe4cc';
    ctx.fillText(f.name, at, y + 13 * k);
  }
  ctx.restore();
}
