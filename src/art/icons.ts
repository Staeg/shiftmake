/** Stat icons, as paths on a 24x24 grid so the page and the battle canvas share them. */
import type { StatKey } from '../engine/content.ts';
import { INK } from './puppet.ts';

export type StatIconId = StatKey | 'readiness';

export const STAT_ICONS: Record<StatIconId, { tip: string; parts: { d: string; fill: string }[] }> = {
  health: {
    tip: 'Health: dies at 0.',
    parts: [{ d: 'M12 21C5 15.5 2.5 12 2.5 8.2 2.5 5 4.8 3 7.4 3 9.4 3 11 4 12 5.8 13 4 14.6 3 16.6 3 19.2 3 21.5 5 21.5 8.2 21.5 12 19 15.5 12 21Z', fill: '#dc4336' }],
  },
  damage: {
    tip: 'Damage: health removed per attack.',
    parts: [
      { d: 'M21.5 2.5 20.5 8 10.5 17 7 13.5 16 3.5Z', fill: '#dfe5ee' },
      { d: 'M4.2 12.2 6.4 10.6 13.4 17.6 11.8 19.8 9.2 18 5.2 22 2 18.8 6 14.8Z', fill: '#a5672f' },
    ],
  },
  rate: {
    tip: 'Rate: readiness gained each beat.',
    parts: [{ d: 'M14.5 1.8 4.5 13.6 10.6 13.6 8.6 22.2 19.5 9.6 13 9.6Z', fill: '#f5bd3a' }],
  },
  armor: {
    tip: 'Armor: reduces each hit taken.',
    parts: [
      { d: 'M12 2 20.8 5C20.8 13 18.6 18.6 12 22 5.4 18.6 3.2 13 3.2 5Z', fill: '#5b93c7' },
      { d: 'M12 5.6 17.6 7.5C17.4 12.6 15.8 16 12 18.4Z', fill: '#a9cdec' },
    ],
  },
  size: {
    tip: 'Size: bigger is hit more often.',
    parts: [{ d: 'M21.5 2.5 21.5 11 18.6 8.1 8.1 18.6 11 21.5 2.5 21.5 2.5 13 5.4 15.9 15.9 5.4 13 2.5Z', fill: '#6fb56a' }],
  },
  readiness: {
    tip: 'Readiness: acts at 100.',
    parts: [
      { d: 'M6 4.5 18 4.5C18 9 15.5 10.5 13.8 12 15.5 13.5 18 15 18 19.5L6 19.5C6 15 8.5 13.5 10.2 12 8.5 10.5 6 9 6 4.5Z', fill: '#8fd3f3' },
      { d: 'M4 2 20 2 20 5 4 5ZM4 19 20 19 20 22 4 22Z', fill: '#a5672f' },
    ],
  },
};

const paths = new Map<string, Path2D>();

/** Draw an icon with its left edge at x, centred vertically on y. */
export function drawStatIcon(ctx: CanvasRenderingContext2D, id: StatIconId, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.lineJoin = 'round';
  const parts = STAT_ICONS[id].parts.map(({ d, fill }) => {
    let path = paths.get(d);
    if (!path) paths.set(d, (path = new Path2D(d)));
    return { path, fill };
  });
  // A paper edge first, like everything else on the stage.
  ctx.strokeStyle = '#fbf8ec';
  ctx.lineWidth = 7;
  for (const { path } of parts) ctx.stroke(path);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  for (const { path, fill } of parts) {
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.stroke(path);
  }
  ctx.restore();
}
