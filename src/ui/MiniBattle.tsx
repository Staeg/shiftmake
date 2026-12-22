/** A small, fast battle playing inside its Rift on the main screen. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { replay as runReplay } from '../engine/battle.ts';
import type { BattleRecord } from '../engine/match.ts';
import { drawFrame, mirror, stageBattle } from '../art/stage.ts';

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
  const canvas = useRef<HTMLCanvasElement>(null);
  const staging = useMemo(() => {
    const s = stageBattle(runReplay(record.input));
    return record.players[1] === me ? mirror(s) : s;
  }, [record, me]);
  const [over, setOver] = useState(finished);
  const live = useRef({ finished, more, onDone });
  live.current = { finished, more, onDone };

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let time = positions.get(record.id) ?? 0;
    let told = false;
    let odd = false;
    const loop = (now: number) => {
      // A last frame can arrive after the canvas has left the page.
      const el = canvas.current;
      if (!el) return;
      const { finished: skip, more: next, onDone: done } = live.current;
      time = skip ? staging.total : time + Math.min(250, now - last) * SPEED;
      last = now;
      positions.set(record.id, time);
      if (time >= staging.total) setOver(true);
      if (!skip && !told && time >= staging.total + (next ? HOLD * SPEED : 0)) {
        told = true;
        positions.delete(record.id);
        done();
      }
      const ratio = Math.min(2, devicePixelRatio || 1);
      const w = el.clientWidth;
      const h = el.clientHeight;
      // Only the winners' cheer is left once it is over, so half the frames will do.
      odd = !odd;
      if (w && h && (odd || time < staging.total)) {
        if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
          el.width = Math.round(w * ratio);
          el.height = Math.round(h * ratio);
        }
        const ctx = el.getContext('2d')!;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        drawFrame(ctx, { w, h }, staging, Math.min(time, staging.total), {
          mutator: record.input.mutator, seed: record.input.seed, seconds: now / 1000, selected: null, labels: false, zoom: 1.7,
        });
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
      <canvas ref={canvas} class="rift-scene fighting" aria-hidden="true" />
      {over && (
        <span class={`mini-verdict${mine ? (winner === 0 ? ' won' : ' lost') : ''}`} role="status">
          {winner === null ? 'Nobody wins' : !mine ? (winner === 0 ? 'Rival wins' : 'Guardians win') : winner === 0 ? (record.vp ? `Won, +${record.vp} VP` : 'Won') : 'Lost'}
        </span>
      )}
    </>
  );
}
