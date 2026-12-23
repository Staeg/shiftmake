/** The fire between the Rifts, and everyone in the company who has not been sent anywhere. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { unitName } from '../engine/content.ts';
import type { Unit } from '../engine/match.ts';
import { seats } from '../art/seats.ts';
import { stillOf } from '../art3d/cast.ts';
import type { Hearth, Sitter } from '../art3d/hearth.ts';
import type { Drag } from './drag.tsx';
import { Live, Opening, calm } from './live.tsx';
import { Still, nameOf } from './parts.tsx';

export function Campfire({ units, drag, movable, picked, onGrab, onPick }: {
  units: Unit[]; drag: Drag | null; movable: (u: Unit) => boolean;
  picked: string | null;
  onGrab: (e: PointerEvent, unit: Unit) => void; onPick: (u: Unit) => void;
}) {
  const hearth = useRef<Hearth | null>(null);
  const spots = useRef(new Map<string, HTMLElement>());
  const [state, setState] = useState<'loading' | 'live' | 'still'>('loading');
  /** The fire burns, but some are still on their way to it. */
  const [coming, setComing] = useState(false);
  /** Dropping anywhere but on a Rift brings a Unit back here. */
  const homeward = !!drag?.unit.rift && !drag.over;
  const sitters: Sitter[] = units.map((u) => {
    const carried = drag?.unit.id === u.id;
    return { who: nameOf(u), away: !!u.rift, ghost: carried && (!u.rift || homeward) };
  });
  const plan = JSON.stringify(sitters);
  const latest = useRef(sitters);
  latest.current = sitters;
  const gather = async (made: Hearth) => {
    const mine = JSON.stringify(latest.current);
    const slow = setTimeout(() => setComing(true), 150);
    await made.plan(latest.current).catch((e: unknown) => console.warn('Some Units could not be shown:', e));
    clearTimeout(slow);
    if (mine === JSON.stringify(latest.current) || hearth.current !== made) setComing(false);
  };
  useEffect(() => { if (hearth.current) void gather(hearth.current); }, [plan]);

  // Where everyone goes until the picture says better.
  const places = seats(units.length, 0.7);
  const [left, right, near, far] = [Math.min(...places.map((p) => p.x), -1), Math.max(...places.map((p) => p.x), 1), Math.max(...places.map((p) => p.z), 1), Math.min(...places.map((p) => p.z), -1)];

  return (
    <section class={`campfire ${state}${homeward ? ' receiving' : ''}`} aria-label="Your Units at the campfire">
      <Live
        id="campfire" onState={setState}
        make={async (studio) => {
          const { Hearth } = await import('../art3d/hearth.ts');
          const made = await Hearth.create(studio);
          hearth.current = made;
          void gather(made);
          return {
            busy: () => made.busy(),
            draw: (ctx, w, h, now) => {
              made.draw(ctx, w, h, now, calm());
              for (const [who, el] of spots.current) {
                const b = made.boxes.get(who);
                if (b) el.style.cssText = `left:${b.x.toFixed()}px;top:${b.y.toFixed()}px;width:${b.w.toFixed()}px;height:${b.h.toFixed()}px`;
              }
            },
            dispose: () => { if (hearth.current === made) hearth.current = null; made.dispose(); },
          };
        }}
      >
        <img src={stillOf('camp')} alt="" draggable={false} />
      </Live>
      {coming && state === 'live' && <Opening />}
      {units.map((u, i) => {
        if (u.rift) return null;
        const who = nameOf(u);
        const p = places[i]!;
        const free = movable(u);
        return (
          <button
            key={u.id} type="button" aria-label={unitName(u)} data-tip={unitName(u)} aria-pressed={picked === `own:${who}`}
            class={`standee${free ? ' movable' : ''}${drag?.unit.id === u.id ? ' ghost' : ''}`}
            ref={(el) => {
              if (!el) return void spots.current.delete(who);
              if (spots.current.get(who) === el) return;
              spots.current.set(who, el);
              el.style.cssText = `left:${(((p.x - left) / (right - left)) * 74 + 13).toFixed(1)}%;top:${(((p.z - far) / (near - far)) * 60 + 14).toFixed(1)}%;width:26%;height:24%;translate:-50% 0;z-index:${10 + Math.round(p.z)}`;
            }}
            onPointerDown={(e) => { if (free) onGrab(e, u); }}
            onClick={() => onPick(u)}
          >
            {state === 'still' && <Still who={who} />}
          </button>
        );
      })}
    </section>
  );
}
