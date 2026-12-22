/** Small building blocks shared by every screen. */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { CLASSES, MUTATORS, RACES, baseStats, unitName, type MutatorId, type StatKey, type UnitSpec } from '../engine/content.ts';
import { POWERS, appliesTo, powerScope, type Power, type PowerId } from '../engine/powers.ts';
import { drawPuppet, puppetHeight } from '../art/puppet.ts';
import { idle } from '../art/poses.ts';
import { drawBackdrop } from '../art/stage.ts';

const dpr = () => Math.min(3, window.devicePixelRatio || 1);

function prepare(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  canvas.width = Math.round(w * dpr());
  canvas.height = Math.round(h * dpr());
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
  return ctx;
}

export function Puppet({ unit, size = 84, dim = false }: { unit: UnitSpec; size?: number; dim?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = prepare(ref.current!, size, size);
    // Trolls have to fit and goblins have to be readable, but size differences should show.
    const scale = size / (60 + puppetHeight(unit) * 0.95);
    drawPuppet(ctx, unit, idle(unit, 0, 0), size * 0.46, size * 0.94, { scale });
  }, [unit.race, unit.cls, size]);
  return <canvas ref={ref} class={dim ? 'puppet dim' : 'puppet'} style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true" />;
}

/** The Guardians waiting inside a Rift, on its own backdrop. */
export function RiftScene({ units, mutator, seed }: { units: UnitSpec[]; mutator: MutatorId; seed: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = units.map((u) => u.race + u.cls).join();
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const paint = () => {
      const w = canvas.clientWidth || 280;
      const h = canvas.clientHeight || 150;
      const ctx = prepare(canvas, w, h);
      drawBackdrop(ctx, { w, h }, mutator, seed);
      const scale = (h / 165) * (units.length > 3 ? 0.8 : 1);
      units.forEach((u, i) => {
        const x = w * ((i + 0.5) / units.length) * 0.88 + w * 0.07;
        drawPuppet(ctx, u, idle(u, 0, i), x, h * (i % 2 ? 0.86 : 0.95), { flip: true, scale });
      });
    };
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [key, mutator, seed]);
  return <canvas ref={ref} class="rift-scene" aria-hidden="true" />;
}

const STAT_LABELS: Record<StatKey, string> = { health: 'Health', damage: 'Damage', rate: 'Rate', armor: 'Armor', size: 'Size' };
const STAT_HELP: Record<StatKey, string> = {
  health: 'Dies at 0.',
  damage: 'Health removed by each attack, before armor.',
  rate: 'Readiness gained each beat. Acts at 100.',
  armor: 'Subtracted from each attack. Negative armor adds damage.',
  size: 'Chance of being targeted. Size 6 is hit three times as often as Size 2.',
};

export function Stats({ values }: { values: Record<StatKey, number | string> }) {
  return (
    <dl class="stats">
      {(Object.keys(STAT_LABELS) as StatKey[]).map((key) => (
        <div key={key} class={`stat stat-${key}`} title={STAT_HELP[key]}>
          <dt>{STAT_LABELS[key]}</dt>
          <dd>{values[key]}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PowerCard({ id, onPick, muted }: { id: PowerId; onPick?: () => void; muted?: boolean }) {
  const power = POWERS[id];
  if (!power) return null;
  const inner = (
    <>
      <span class="power-scope">{power.kind === 'synergy' ? 'Synergy' : `${power.kind === 'race' ? 'Race' : 'Class'}: ${powerScope(power)}`}</span>
      <strong>{power.name}</strong>
      <span class="power-text">{power.text}</span>
    </>
  );
  const cls = `power power-${power.kind}${muted ? ' muted' : ''}`;
  return onPick ? <button type="button" class={cls} onClick={onPick}>{inner}</button> : <div class={cls}>{inner}</div>;
}

/** Full details for one Unit, with the powerups that shape it. */
export function UnitDetails({ unit, powers }: { unit: UnitSpec; powers: PowerId[] }) {
  const race = RACES[unit.race];
  const cls = CLASSES[unit.cls];
  const relevant = powers.map((id) => POWERS[id]).filter((p): p is Power => !!p && appliesTo(p, unit));
  return (
    <div class="details">
      <header>
        <Puppet unit={unit} size={104} />
        <div>
          <h3>{unitName(unit)}</h3>
          <p class="quiet">{cls.style === 'melee' ? 'Melee' : cls.style === 'ranged' ? 'Ranged' : 'Caster'}</p>
        </div>
      </header>
      <Stats values={baseStats(unit)} />
      <ul class="traits">
        <li><strong>{cls.trait.name}</strong> {cls.trait.text}</li>
        {race.trait && <li><strong>{race.trait.name}</strong> {race.trait.text}</li>}
        {relevant.map((p) => <li key={p.id} class={`trait-${p.kind}`}><strong>{p.name}</strong> {p.text}</li>)}
      </ul>
    </div>
  );
}

export function Mutator({ id }: { id: MutatorId }) {
  return <p class="mutator"><strong>{MUTATORS[id].name}</strong> {MUTATORS[id].text}</p>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose?: () => void; children: ComponentChildren; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      class={wide ? 'modal wide' : 'modal'}
      onCancel={(e) => { e.preventDefault(); onClose?.(); }}
      onClick={(e) => { if (e.target === ref.current) onClose?.(); }}
    >
      <div class="modal-body">
        <div class="modal-head">
          <h2>{title}</h2>
          {onClose && <button type="button" class="ghost" onClick={onClose}>Close</button>}
        </div>
        {children}
      </div>
    </dialog>
  );
}
