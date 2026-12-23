/** Small building blocks shared by every screen. */
import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { CLASSES, MUTATORS, RACES, baseStats, unitName, type MutatorId, type StatKey, type UnitSpec } from '../engine/content.ts';
import { POWERS, appliesTo, powerScope, type Power, type PowerId } from '../engine/powers.ts';
import { STAT_ICONS, type StatIconId } from '../art/icons.ts';
import { CREST, stillOf } from '../art3d/cast.ts';
import { Live, calm } from './live.tsx';

export const nameOf = (unit: UnitSpec) => `${unit.race}/${unit.cls}`;

/** A still picture that glimmers until it has arrived. */
export function Still({ who }: { who: string }) {
  return <img class="arriving" onLoad={(e) => e.currentTarget.classList.remove('arriving')} src={stillOf(who)} alt="" decoding="async" draggable={false} />;
}

/** A Unit from head to toe, standing right on the page. */
export function Troop({ unit, size }: { unit: UnitSpec; size?: number }) {
  return <span class="troop" style={size ? { width: `${size}px` } : {}}><Still who={nameOf(unit)} /></span>;
}

/** Units standing side by side, alive. */
export function Lineup({ units }: { units: UnitSpec[] }) {
  const who = units.map(nameOf);
  return (
    <span class="line">
      <Live
        id={who.join()} silent
        make={async (studio) => {
          const { Lineup: Picture } = await import('../art3d/vista.ts');
          const made = await Picture.create(studio, who);
          return { draw: (ctx, w, h, now) => made.draw(ctx, w, h, calm() ? 0 : now / 1000), dispose: () => made.dispose() };
        }}
      >
        <span class="line-stills">{units.map((u) => <Troop key={u.cls} unit={u} />)}</span>
      </Live>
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
        <Still who={name} />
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
export function UnitDetails({ unit, powers, standing }: { unit: UnitSpec; powers: PowerId[]; standing?: boolean }) {
  const race = RACES[unit.race];
  const cls = CLASSES[unit.cls];
  const relevant = powers.map((id) => POWERS[id]).filter((p): p is Power => !!p && appliesTo(p, unit));
  return (
    <div class="details">
      <header>
        {standing ? <Lineup units={[unit]} /> : <Figure key={nameOf(unit)} unit={unit} />}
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
