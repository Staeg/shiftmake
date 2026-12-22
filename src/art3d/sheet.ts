/**
 * Contact sheets for checking the art (development only). Added to a ?3d address:
 *   &sheet=4:.3,4:.5,7:.6   those moments: scene number, then how far through it
 *   &sheet=attack           the attacks, three moments each. Also death, summon, stat, or a powerup's name
 * &cols=3 sets the columns and &from=2 skips the first matches.
 */
import type { Staging } from '../art/stage.ts';
import type { Stage3D } from './stage3d.ts';

export function sheet(stage: Stage3D, staging: Staging, asked: string): void {
  const query = new URLSearchParams(location.search);
  const { scenes } = staging.replay;
  const cols = Number(query.get('cols') ?? 3);
  let moments: [number, number][];
  if (asked.includes(':')) moments = asked.split(',').map((m) => m.split(':').map(Number) as [number, number]);
  else {
    const seen = new Set<string>();
    const hits = scenes.flatMap((s, i) => {
      const e = s.events.find((x) => x.k === asked || ('via' in x && x.via === asked));
      if (!e) return [];
      const key = e.k === 'attack' || e.k === 'death' || e.k === 'summon' ? `${e.k}${e.u}` : String(i);
      if (seen.has(key)) return [];
      seen.add(key);
      return [i];
    });
    const at = asked === 'attack' ? [0.3, 0.46, 0.6] : [0.5, 0.65, 0.85];
    moments = hits.slice(Number(query.get('from') ?? 0)).slice(0, 4).flatMap((i) => at.map((p) => [i, p] as [number, number]));
  }
  const rows = Math.ceil(moments.length / cols);
  const w = Math.floor(innerWidth / cols);
  const h = Math.min(Math.floor(innerHeight / rows), Math.round(w * 0.72));
  const big = document.createElement('canvas');
  const each = document.createElement('canvas');
  each.width = w;
  each.height = h;
  big.width = w * cols;
  big.height = h * rows;
  big.style.cssText = 'position:fixed;inset:0;z-index:99;background:#000';
  const g = big.getContext('2d')!;
  moments.forEach(([i, p], k) => {
    stage.draw(each.getContext('2d')!, w, h, staging.starts[i]! + staging.durations[i]! * p, { seconds: 3 + k * 0.3, selected: null, calm: false });
    const x = (k % cols) * w;
    const y = Math.floor(k / cols) * h;
    g.drawImage(stage.world.renderer.domElement, x, y, w, h);
    g.drawImage(each, x, y);
    g.fillStyle = '#fff';
    g.font = '12px sans-serif';
    g.fillText(`${i}:${p}  ${scenes[i]!.events.slice(0, 6).map((e) => e.k + ('u' in e ? e.u : '') + ('via' in e && e.via ? ` ${e.via}` : '')).join(', ')}`.slice(0, 80), x + 5, y + 14);
  });
  document.body.append(big);
}
