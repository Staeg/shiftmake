/** A small, fast battle playing inside its Rift on the main screen. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { replay as runReplay } from '../engine/battle.ts';
import type { BattleRecord } from '../engine/match.ts';
import { mirror, stageBattle } from '../art/staging.ts';
import { drawCards, landStill } from './cards.ts';
import { Live } from './live.tsx';

const SPEED = 4;
/** How long a result stays up before the Rift's next battle, in real milliseconds. */
const HOLD = 1200;
/** Playback positions, kept so that opening the full battle doesn't restart the others. */
const positions = new Map<string, number>();

export function MiniBattle({ record, me, finished, more, onDone }: {
  record: BattleRecord; me: 0 | 1;
  /** Already seen: show how it ended. */
  finished: boolean;
  /** Another battle follows in the same Rift. */
  more: boolean;
  onDone: () => void;
}) {
  const cards = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'loading' | 'live' | 'still'>('loading');
  const staging = useMemo(() => {
    const s = stageBattle(runReplay(record.input));
    return record.players[1] === me ? mirror(s) : s;
  }, [record, me]);
  const [over, setOver] = useState(finished);
  const live = useRef({ finished, more, onDone, state });
  live.current = { finished, more, onDone, state };

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let told = false;
    const loop = (now: number) => {
      const { finished: skip, more: next, onDone: done, state: shown } = live.current;
      // Nothing happens before there is something to see it with.
      const step = shown === 'loading' ? 0 : Math.min(250, now - last) * SPEED;
      const time = skip ? staging.total : (positions.get(record.id) ?? 0) + step;
      last = now;
      positions.set(record.id, time);
      if (time >= staging.total) setOver(true);
      if (!skip && !told && time >= staging.total + (next ? HOLD * SPEED : 0)) {
        told = true;
        positions.delete(record.id);
        done();
      }
      const el = cards.current;
      if (el) {
        const ratio = Math.min(2, devicePixelRatio || 1);
        const [w, h] = [el.clientWidth, el.clientHeight];
        if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
          el.width = Math.round(w * ratio);
          el.height = Math.round(h * ratio);
        }
        const ctx = el.getContext('2d')!;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        if (w && h) drawCards(ctx, w, h, staging, Math.min(time, staging.total), record.input.mutator, null, true);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [staging, record]);

  const winner = staging.replay.winner;
  const mine = record.players.includes(me);
  return (
    <>
      <span class="rift-scene">
        {state === 'still' ? <canvas ref={cards} aria-hidden="true" /> : (
          <Live
            id={record.id} fast={!over} onState={setState}
            make={async (studio) => {
              const { Stage3D } = await import('../art3d/stage3d.ts');
              const made = await Stage3D.create(studio, staging, record.input.mutator, true);
              return {
                draw: (ctx, w, h, now) => made.draw(ctx, w, h, Math.min(positions.get(record.id) ?? staging.total, staging.total), { seconds: now / 1000, selected: null, calm: true }),
                dispose: () => made.dispose(),
              };
            }}
          >
            <img src={landStill(record.input.mutator)} alt="" />
          </Live>
        )}
      </span>
      {over && (
        <span class={`mini-verdict${mine ? (winner === 0 ? ' won' : ' lost') : ''}`} role="status">
          {winner === null ? 'Nobody wins' : !mine ? (winner === 0 ? 'Rival wins' : 'Guardians win') : winner === 0 ? (record.vp ? `Won, +${record.vp} VP` : 'Won') : 'Lost'}
        </span>
      )}
    </>
  );
}
