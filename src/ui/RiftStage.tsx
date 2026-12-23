/** What is happening inside a Rift: first who stands there, then the battle between them, in one unbroken picture. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { replay as runReplay } from '../engine/battle.ts';
import { CLASSES, unitName, type UnitSpec } from '../engine/content.ts';
import type { BattleRecord, Rift, Unit } from '../engine/match.ts';
import { safeArea, type Corner } from '../art/carve.ts';
import { mirror, stageBattle, unitPlaces } from '../art/staging.ts';
import type { Camp, Muster } from '../art3d/camp.ts';
import { drawCards, landStill } from './cards.ts';
import { Live, calm } from './live.tsx';
import { Still, nameOf } from './parts.tsx';

const SPEED = 4;
/** How long a result stays up before the Rift's next battle, in real milliseconds. */
const HOLD = 1200;
/** Playback positions, kept so that opening the full battle doesn't restart the others. */
const positions = new Map<string, number>();
const slot = (r: BattleRecord) => `${r.id}:${r.input.seed}`;

export interface Presence {
  unit: UnitSpec;
  side: 0 | 1;
  ghost?: boolean;
  /** Set for the player's own Units. */
  own?: Unit;
}
const keyOf = (p: Presence) => `${p.side}:${nameOf(p.unit)}`;

export function RiftStage({ rift, present, record, me, finished, more, onDone, picked, locked, corner, onGrab, onPick }: {
  rift: Rift; present: Presence[];
  record: BattleRecord | null; me: 0 | 1;
  /** Already seen: show how it ended. */
  finished: boolean;
  /** Another battle follows in the same Rift. */
  more: boolean;
  onDone: () => void;
  /** The Unit shown in the side panel. */
  picked: string | null; locked: boolean;
  /** The corner given up to the campfire. */
  corner: Corner;
  onGrab: (e: PointerEvent, unit: Unit) => void; onPick: (p: Presence) => void;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const cards = useRef<HTMLCanvasElement>(null);
  const camp = useRef<Camp | null>(null);
  const spots = useRef(new Map<string, HTMLElement>());
  const [state, setState] = useState<'loading' | 'live' | 'still'>('loading');
  /** The battle that the picture is ready to play. */
  const [staged, setStaged] = useState<string | null>(null);
  const staging = useMemo(() => {
    if (!record) return null;
    const s = stageBattle(runReplay(record.input));
    return record.players[1] === me ? mirror(s) : s;
  }, [record, me]);
  const [over, setOver] = useState<string | null>(null);
  /** How much of the two edges the campfire takes. The style sheet decides, by the shape of the screen. */
  const [cut, setCut] = useState({ x: 0.36, y: 0.66 });
  const safe = useRef((w: number, h: number) => ({ x: 0, y: 0, w, h }));
  safe.current = (w, h) => safeArea(w, h, corner, cut.x, cut.y);
  /** Stills stand lower in their part of the picture than the 3D figures do. */
  const flat = (w: number, h: number) => {
    const s = safe.current(w, h);
    return corner.top ? s : { ...s, h: s.h * 0.88 };
  };
  useEffect(() => {
    const el = box.current!;
    const watch = new ResizeObserver(() => {
      const style = getComputedStyle(el);
      const [x, y] = [Number(style.getPropertyValue('--cut-x')), Number(style.getPropertyValue('--cut-y'))];
      if (x && y) setCut((old) => (old.x === x && old.y === y ? old : { x, y }));
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const muster: Muster[] = present.map((p) => ({ who: nameOf(p.unit), side: p.side, ghost: p.ghost }));
  const plan = JSON.stringify(muster);
  const live = useRef({ finished, more, onDone, state, staged, muster });
  live.current = { finished, more, onDone, state, staged, muster };

  useEffect(() => void camp.current?.plan(live.current.muster).catch((e: unknown) => console.warn('Some Units could not be shown:', e)), [plan]);

  // Hand the land over to the battle, and take it back afterwards.
  useEffect(() => {
    let left = false;
    const c = camp.current;
    if (!record || !staging) {
      c?.rest();
      return setStaged(null);
    }
    if (state === 'live' && c) {
      c.fight(staging, () => Math.min(positions.get(slot(record)) ?? (live.current.finished ? staging.total : 0), staging.total))
        .then(() => { if (!left) setStaged(record.id); }, (e: unknown) => { console.warn('This battle could not be shown:', e); if (!left) setState('still'); });
    }
    return () => { left = true; };
  }, [record, staging, state]);

  useEffect(() => {
    if (!record || !staging) return;
    let frame = 0;
    let last = performance.now();
    let told = false;
    const loop = (now: number) => {
      const { finished: skip, more: next, onDone: done, state: shown, staged: ready } = live.current;
      const el = cards.current;
      // Nothing happens before there is something to see it with, or while the board is out of sight.
      const watching = (shown === 'still' || ready === record.id) && !!box.current?.clientWidth;
      const before = positions.get(slot(record)) ?? 0;
      // They size each other up at normal speed.
      const step = watching ? Math.min(250, now - last) * (before < staging.starts[1]! ? 1 : SPEED) : 0;
      const time = skip ? staging.total : before + step;
      last = now;
      positions.set(slot(record), time);
      if (time >= staging.total) setOver(record.id);
      if (!skip && !told && time >= staging.total + (next ? HOLD * SPEED : 0)) {
        told = true;
        done();
      }
      if (el) {
        const ratio = Math.min(2, devicePixelRatio || 1);
        const [w, h] = [el.clientWidth, el.clientHeight];
        if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
          el.width = Math.round(w * ratio);
          el.height = Math.round(h * ratio);
        }
        const ctx = el.getContext('2d')!;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        if (w && h) drawCards(ctx, w, h, staging, Math.min(time, staging.total), record.input.mutator, null, true, flat(w, h));
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [staging, record]);

  /** Where portraits stand until the picture says better. */
  const guess = new Map<string, { x: number; y: number }>();
  const area = flat(1, 1);
  for (const side of [0, 1] as const) {
    const party = present.filter((p) => p.side === side);
    const places = unitPlaces(party.map((p) => CLASSES[p.unit.cls].style === 'melee'));
    party.forEach((p, i) => guess.set(keyOf(p), { x: area.x + (side ? 1 - places[i]!.x : places[i]!.x) * area.w, y: area.y + places[i]!.y * area.h }));
  }

  return (
    <span ref={box} class={`rift-scene ${state}`}>
      <Live
        id={rift.mutator} onState={setState}
        make={async (studio) => {
          const { Camp } = await import('../art3d/camp.ts');
          const made = await Camp.create(studio, rift.mutator, live.current.muster);
          camp.current = made;
          void made.plan(live.current.muster);
          return {
            busy: () => made.busy(),
            draw: (ctx, w, h, now) => {
              made.draw(ctx, w, h, now, calm(), safe.current(w, h));
              for (const [key, el] of spots.current) {
                const b = made.boxes.get(key);
                if (b) el.style.cssText = `left:${b.x.toFixed()}px;top:${b.y.toFixed()}px;width:${b.w.toFixed()}px;height:${b.h.toFixed()}px`;
              }
            },
            dispose: () => { if (camp.current === made) camp.current = null; made.dispose(); },
          };
        }}
      >
        <img src={landStill(rift.mutator)} alt="" draggable={false} />
      </Live>
      {record && state === 'still' && <canvas ref={cards} aria-hidden="true" />}
      {!(record && (state === 'still' || staged)) && present.map((p) => {
        const key = keyOf(p);
        const at = guess.get(key)!;
        const movable = !!p.own && !locked;
        return (
          <button
            key={key} type="button" aria-label={unitName(p.unit)} data-tip={unitName(p.unit)} aria-pressed={picked === key}
            class={`standee${movable ? ' movable' : ''}${p.ghost ? ' ghost' : ''}`}
            ref={(el) => {
              if (!el) return void spots.current.delete(key);
              if (spots.current.get(key) === el) return;
              spots.current.set(key, el);
              el.style.cssText = `left:${at.x * 100 - 6}%;top:${at.y * 88 - 34}%;width:12%;height:46%`;
            }}
            onPointerDown={(e) => { if (movable) onGrab(e, p.own!); }}
            onClick={() => onPick(p)}
          >
            {state !== 'live' && <Still who={nameOf(p.unit)} />}
          </button>
        );
      })}
      {record && over === record.id && <Verdict record={record} winner={staging!.replay.winner} me={me} />}
    </span>
  );
}

function Verdict({ record, winner, me }: { record: BattleRecord; winner: 0 | 1 | null; me: 0 | 1 }) {
  const mine = record.players.includes(me);
  return (
    <span class={`mini-verdict${mine ? (winner === 0 ? ' won' : ' lost') : ''}`} role="status">
      {winner === null ? 'Nobody wins' : !mine ? (winner === 0 ? 'Rival wins' : 'Guardians win') : winner === 0 ? (record.vp ? `Won, +${record.vp} VP` : 'Won') : 'Lost'}
    </span>
  );
}
