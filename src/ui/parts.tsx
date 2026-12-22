/** Small building blocks shared by every screen. */
import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { CLASSES, MUTATORS, RACES, baseStats, unitName, type MutatorId, type StatKey, type UnitSpec } from '../engine/content.ts';
import { POWERS, appliesTo, powerScope, type Power, type PowerId } from '../engine/powers.ts';
import { STAT_ICONS, type StatIconId } from '../art/icons.ts';
import { CREST, stillOf } from '../art3d/cast.ts';
import { landStill } from './cards.ts';
import { Live } from './live.tsx';

const nameOf = (unit: UnitSpec) => `${unit.race}/${unit.cls}`;

/** A Unit's portrait, edged in its class's color. */
export function Face({ unit, size = 84 }: { unit: UnitSpec; size?: number }) {
  return (
    <span class="face" style={{ '--crest': CREST[unit.cls], width: `${size}px`, height: `${Math.round(size * 1.18)}px` }}>
      <img src={stillOf(nameOf(unit))} alt="" loading="lazy" decoding="async" draggable={false} />
    </span>
  );
}

/** The Unit itself, standing in smoke. It turns when dragged. */
function Figure({ unit }: { unit: UnitSpec }) {
  const turn = useRef(0);
  const name = nameOf(unit);
  return (
    <span
      class="figure"
      style={{ '--crest': CREST[unit.cls] }}
      onPointerDown={(e) => {
        const el = e.currentTarget;
        let x = e.clientX;
        el.setPointerCapture(e.pointerId);
        const move = (m: PointerEvent) => { turn.current += (m.clientX - x) * 0.012; x = m.clientX; };
        const stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', stop);
        el.addEventListener('pointercancel', stop);
      }}
    >
      <Live
        id={name}
        make={async (studio) => {
          const { Portrait } = await import('../art3d/vista.ts');
          const made = await Portrait.create(studio, name);
          return { draw: (ctx, w, h, now) => { made.turn = turn.current; made.draw(ctx, w, h, now / 1000); }, dispose: () => made.dispose() };
        }}
      >
        <img src={stillOf(name)} alt="" draggable={false} />
      </Live>
    </span>
  );
}

/** The Guardians waiting inside a Rift, in its own land. */
export function RiftScene({ units, mutator }: { units: UnitSpec[]; mutator: MutatorId }) {
  const names = units.map(nameOf);
  return (
    <span class="rift-scene">
      <Live
        id={`${mutator}:${names.join()}`}
        make={async (studio) => {
          const { Scene, lineUp } = await import('../art3d/vista.ts');
          const made = await Scene.create(studio, mutator, lineUp(names));
          return { draw: (ctx, w, h, now) => made.draw(ctx, w, h, now / 1000), dispose: () => made.dispose() };
        }}
      >
        <img src={landStill(mutator)} alt="" draggable={false} />
        <span class="waiting">{names.map((n) => <img key={n} src={stillOf(n)} alt="" draggable={false} />)}</span>
      </Live>
    </span>
  );
}

const STATS: StatKey[] = ['health', 'damage', 'rate', 'armor', 'size'];

export function StatIcon({ id }: { id: StatIconId }) {
  const { tip, parts } = STAT_ICONS[id];
  return (
    <span class="stat-icon" role="img" aria-label={id} data-tip={tip}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{parts.map((p) => <path key={p.d} d={p.d} fill={p.fill} />)}</svg>
    </span>
  );
}

const STAT_WORD = /\b([Hh]ealth|[Dd]amage|[Rr]ate|[Aa]rmor|[Ss]ize|[Rr]eadiness)\b/;

/** Rules text with every stat name shown as its icon. Numbers stay on the same line as theirs. */
export function StatText({ text }: { text: string }) {
  // Splitting on a capture group puts the stat names at the odd places.
  return <>{text.split(STAT_WORD).map((part, i) => (i % 2 ? <StatIcon key={i} id={part.toLowerCase() as StatIconId} /> : part.replace(/([\d%]) $/, '$1\u00a0')))}</>;
}

export function Stats({ values }: { values: Record<StatKey, number | string> }) {
  return (
    <dl class="stats">
      {STATS.map((key) => (
        <div key={key}>
          <dt><StatIcon id={key} /></dt>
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
      <img class="emblem" src={stillOf(`power-${id}`)} alt="" width="56" height="56" loading="lazy" draggable={false} />
      <span class="power-scope">{power.kind === 'synergy' ? 'Synergy' : `${power.kind === 'race' ? 'Race' : 'Class'}: ${powerScope(power)}`}</span>
      <strong>{power.name}</strong>
      <span class="power-text"><StatText text={power.text} /></span>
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
        <Figure key={nameOf(unit)} unit={unit} />
        <h3>{unitName(unit)}</h3>
        <p>{cls.style === 'melee' ? 'Melee' : cls.style === 'ranged' ? 'Ranged' : 'Caster'}</p>
      </header>
      <Stats values={baseStats(unit)} />
      <ul class="traits">
        <li><strong>{cls.trait.name}</strong> <StatText text={cls.trait.text} /></li>
        {race.trait && <li><strong>{race.trait.name}</strong> <StatText text={race.trait.text} /></li>}
        {relevant.map((p) => <li key={p.id} class={`trait-${p.kind}`}><strong>{p.name}</strong> <StatText text={p.text} /></li>)}
      </ul>
    </div>
  );
}

export function Mutator({ id }: { id: MutatorId }) {
  return <p class="mutator"><strong>{MUTATORS[id].name}</strong> <StatText text={MUTATORS[id].text} /></p>;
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
