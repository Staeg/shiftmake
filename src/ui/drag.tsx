/** Dragging Units with a mouse, pen or finger. Built on pointer events, because native drag and drop ignores touch. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Unit } from '../engine/match.ts';
import { Troop } from './parts.tsx';

export interface Drag {
  unit: Unit;
  x: number;
  y: number;
  /** Rift under the pointer. */
  over: string | null;
}

const THRESHOLD = 6;

/** `onDrop` gets the Rift the Unit was dropped on, or null for anywhere else. */
export function useDrag(onDrop: (unit: Unit, rift: string | null) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const dropped = useRef(onDrop);
  dropped.current = onDrop;
  const justDragged = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  const start = (e: PointerEvent, unit: Unit) => {
    if (e.button !== 0 || !e.isPrimary) return;
    stop.current?.();
    justDragged.current = false;
    const from = { x: e.clientX, y: e.clientY };
    let current: Drag | null = null;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      if (!current && Math.hypot(m.clientX - from.x, m.clientY - from.y) < THRESHOLD) return;
      const over = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('[data-rift]')?.dataset.rift ?? null;
      current = { unit, x: m.clientX, y: m.clientY, over };
      setDrag(current);
      nudge = m.clientY < 60 ? -9 : m.clientY > innerHeight - 60 ? 9 : 0;
    };
    // Held against the edge of a page too long for the screen, it scrolls.
    let nudge = 0;
    const roll = setInterval(() => { if (nudge) scrollBy(0, nudge); }, 16);
    const end = () => {
      clearInterval(roll);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', end);
      removeEventListener('keydown', key, true);
      stop.current = null;
      if (current) {
        // Releasing over the same button would otherwise count as a click.
        justDragged.current = true;
        setTimeout(() => (justDragged.current = false));
      }
      setDrag(null);
    };
    const up = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      const last = current;
      end();
      if (last) dropped.current(unit, last.over);
    };
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape') end(); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', end);
    addEventListener('keydown', key, true);
    stop.current = end;
  };

  return { drag, start, wasDrag: () => justDragged.current };
}

export function DragGhost({ drag }: { drag: Drag }) {
  return <div class="drag-ghost" style={{ left: `${drag.x}px`, top: `${drag.y}px` }}><Troop unit={drag.unit} size={104} /></div>;
}
