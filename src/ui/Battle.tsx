import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { replay as runReplay } from '../engine/battle.ts';
import { CLASSES, MUTATORS, RACES, SUMMONS, type ClassId, type SummonId } from '../engine/content.ts';
import type { BattleRecord, Match } from '../engine/match.ts';
import { POWERS } from '../engine/powers.ts';
import { drawFrame, fighterAt, mirror, sceneAt, stageBattle, type View } from '../art/stage.ts';
import { SCULPTED } from '../art3d/cast.ts';
import type { Stage3D } from '../art3d/stage3d.ts';
import { Modal, PowerCard, StatText, Stats } from './parts.tsx';
import { buildLog, type LogLine } from './log.ts';

const SPEEDS = [0.5, 1, 2, 4];

export function sideName(match: Match, record: BattleRecord, side: 0 | 1, me: number): string {
  const who = record.players[side];
  if (who === null) return 'Guardians';
  return who === me ? 'You' : match.players[who]!.name;
}

export function Battle({ record, match, me, onExit }: { record: BattleRecord; match: Match; me: 0 | 1; onExit: () => void }) {
  // Always show the player on the left, even when they were defending.
  const mirrored = record.players[1] === me;
  const replay = useMemo(() => runReplay(record.input), [record]);
  const sculpted = SCULPTED;
  const staging = useMemo(() => {
    const made = stageBattle(replay, sculpted);
    return mirrored ? mirror(made) : made;
  }, [replay, mirrored, sculpted]);
  const lines = useMemo(() => buildLog(replay), [replay]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage3D | null>(null);
  // 'paper' is the drawn stage: the default, and the fallback when 3D cannot start.
  const [look, setLook] = useState<'paper' | 'loading' | 'sculpted'>(sculpted ? 'loading' : 'paper');
  const time = useRef(0);
  const [shown, setShown] = useState({ time: 0, index: 0 });
  // The log and timeline never give away what has not been watched yet.
  const reached = useRef(0);
  reached.current = Math.max(reached.current, shown.time >= staging.total ? replay.scenes.length : shown.index);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [logOpen, setLogOpen] = useState(() => matchMedia('(min-width: 1000px)').matches);
  const [selected, setSelected] = useState<number | null>(null);
  const [showPowers, setShowPowers] = useState(false);
  const live = useRef({ playing, speed, selected, look });
  live.current = { playing, speed, selected, look };
  const view = useRef<View>({ w: 1000, h: 560 });

  const seek = (to: number) => {
    time.current = Math.max(0, Math.min(staging.total, to));
    setShown({ time: time.current, index: sceneAt(staging, time.current).index });
  };
  const seekScene = (index: number) => seek((staging.starts[Math.max(0, Math.min(staging.starts.length - 1, index))] ?? 0) + 1);

  /** Next or previous scene in which something happens, skipping quiet beats. */
  const step = (dir: 1 | -1) => {
    setPlaying(false);
    let i = sceneAt(staging, time.current).index + dir;
    while (i > 0 && i < replay.scenes.length - 1 && replay.scenes[i]!.events.length === 1 && replay.scenes[i]!.events[0]!.k !== 'attack') i += dir;
    seekScene(i);
  };

  useEffect(() => {
    if (!sculpted) return;
    let left = false;
    const canvas3d = field.current!;
    // Phones may take the graphics context away. Carry on with the drawn stage from the same moment.
    const lost = () => {
      if (left) return;
      stage.current?.dispose();
      stage.current = null;
      setLook('paper');
    };
    canvas3d.addEventListener('webglcontextlost', lost);
    import('../art3d/stage3d.ts')
      .then((m) => m.Stage3D.create(canvas3d, staging, record.input.seed, record.input.mutator))
      .then((made) => {
        if (left) return made.dispose();
        stage.current = made;
        // For timing frames from the console during development.
        if (import.meta.env.DEV) {
          Object.assign(window, { stage: made, staging });
          const asked = new URLSearchParams(location.search).get('sheet');
          if (asked) return import('../art3d/sheet.ts').then((m) => m.sheet(made, staging, asked));
        }
        setLook('sculpted');
      })
      .catch((error: unknown) => {
        console.warn('Falling back to the drawn stage:', error);
        if (!left) setLook('paper');
      });
    return () => {
      left = true;
      canvas3d.removeEventListener('webglcontextlost', lost);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [staging, record, sculpted]);

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = performance.now();
    let lastShown = 0;
    const loop = (now: number) => {
      const { playing: go, speed: rate, selected: sel, look: shownAs } = live.current;
      const delta = Math.min(100, now - last);
      const before = last;
      last = now;
      if (go && shownAs !== 'loading') {
        time.current = Math.min(staging.total, time.current + delta * rate);
        if (time.current >= staging.total) setPlaying(false);
      }
      if (now - lastShown > 90) {
        lastShown = now;
        setShown((old) => (old.time === time.current ? old : { time: time.current, index: sceneAt(staging, time.current).index }));
      }
      const el = canvas.current;
      if (el && shownAs !== 'loading') {
        const ratio = Math.min(2, devicePixelRatio || 1);
        const cw = el.clientWidth;
        const ch = el.clientHeight;
        if (el.width !== Math.round(cw * ratio) || el.height !== Math.round(ch * ratio)) {
          el.width = Math.round(cw * ratio);
          el.height = Math.round(ch * ratio);
        }
        if (stage.current) {
          const ctx = el.getContext('2d')!;
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
          stage.current.pace(now - before);
          stage.current.draw(ctx, cw, ch, time.current, { seconds: now / 1000, selected: sel, calm: still.matches || (go && rate >= 4) });
          frame = requestAnimationFrame(loop);
          return;
        }
        // A fixed logical height keeps puppets the same size relative to the stage,
        // and narrow screens get a taller stage so parties do not overlap.
        const h = Math.max(560, 760 * (ch / Math.max(1, cw)));
        view.current = { w: Math.round((h * cw) / Math.max(1, ch)), h: Math.round(h) };
        const ctx = el.getContext('2d')!;
        const k = el.height / view.current.h;
        ctx.setTransform(k, 0, 0, k, 0, 0);
        drawFrame(ctx, view.current, staging, time.current, { mutator: record.input.mutator, seed: record.input.seed, seconds: now / 1000, selected: sel, labels: true });
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [staging, record]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|DIALOG/.test(e.target.tagName) && e.key !== 'Escape') return;
      if (e.key === ' ') { e.preventDefault(); toggle(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const toggle = () => {
    if (time.current >= staging.total) seek(0);
    setPlaying((p) => !p);
  };

  const done = shown.time >= staging.total;
  const scene = replay.scenes[shown.index]!;
  const snaps = done ? replay.final : scene.before;
  const snap = selected === null ? null : snaps.find((s) => s.id === selected);
  const fighter = selected === null ? null : replay.fighters[selected]!;
  const mySide = mirrored ? 1 : 0;
  const winnerName = replay.winner === null ? null : sideName(match, record, replay.winner, me);
  const winner = winnerName === null ? 'Nobody wins' : `${winnerName} ${winnerName === 'You' || winnerName === 'Guardians' ? 'win' : 'wins'}`;
  const deaths = useMemo(() => replay.scenes.flatMap((s, i) => s.events.flatMap((e) => (e.k === 'death' && !replay.fighters[e.u]!.summoned ? [{ scene: i, at: staging.starts[i]! / staging.total, side: staging.replay.fighters[e.u]!.side }] : []))), [replay, staging]);

  return (
    <main class={`battle${logOpen ? ' with-log' : ''}${look === 'paper' ? '' : ' grim'}`}>
      <header class="battle-head">
        <button type="button" class="ghost" onClick={onExit}>Back</button>
        <h1>
          <span class="side-a">{sideName(match, record, mySide, me)}</span> against <span class="side-b">{sideName(match, record, (1 - mySide) as 0 | 1, me)}</span>
        </h1>
        {record.input.mutator && <p><strong>{MUTATORS[record.input.mutator].name}</strong> <StatText text={MUTATORS[record.input.mutator].text} /></p>}
        <button type="button" class="ghost" onClick={() => setShowPowers(true)}>Powerups</button>
      </header>

      <div class={look === 'paper' ? 'stage' : 'stage sculpted'}>
        {look !== 'paper' && <canvas ref={field} class="field" aria-hidden="true" />}
        {look === 'loading' && <p class="stage-loading" role="status">Opening the gate</p>}
        <canvas
          ref={canvas}
          aria-label="Battle"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            if (stage.current) return setSelected(stage.current.pick(e.clientX - box.left, e.clientY - box.top, time.current));
            const k = view.current.h / box.height;
            setSelected(fighterAt(staging, view.current, time.current, (e.clientX - box.left) * k, (e.clientY - box.top) * k));
          }}
        />
        {done && <p class={replay.winner === mySide ? 'verdict won' : 'verdict'} role="status">{winner}</p>}
        {fighter && snap && (
          <aside class="inspect">
            <div class="modal-head">
              <h2>{fighter.name}</h2>
              <button type="button" class="ghost" onClick={() => setSelected(null)}>Close</button>
            </div>
            <Stats values={{ health: `${snap.hp}/${snap.maxHp}`, damage: snap.damage, rate: snap.rate, armor: snap.armor, size: snap.size }} />
            <ul class="traits">
              {fighter.race ? (
                <>
                  <li><strong>{CLASSES[fighter.cls as ClassId].trait.name}</strong> <StatText text={CLASSES[fighter.cls as ClassId].trait.text} /></li>
                  {RACES[fighter.race].trait && <li><strong>{RACES[fighter.race].trait!.name}</strong> <StatText text={RACES[fighter.race].trait!.text} /></li>}
                </>
              ) : <li><StatText text={SUMMONS[fighter.cls as SummonId].text} /></li>}
              {record.input.sides[fighter.side].powers.map((id) => POWERS[id]!).filter((p) => p && (p.for === fighter.race || p.for === fighter.cls)).map((p) => <li key={p.id} class={`trait-${p.kind}`}><strong>{p.name}</strong> <StatText text={p.text} /></li>)}
            </ul>
          </aside>
        )}
      </div>

      <div class="controls">
        <button type="button" onClick={() => step(-1)} title="Previous action (left arrow)">Back a step</button>
        <button type="button" class="primary play" onClick={toggle} title="Space">{playing ? 'Pause' : done ? 'Replay' : 'Play'}</button>
        <button type="button" onClick={() => step(1)} title="Next action (right arrow)">Next step</button>
        <div class="timeline">
          <input
            type="range" min={0} max={staging.total} step={1} value={shown.time} aria-label="Position in the battle"
            aria-valuetext={`Beat ${scene.beat}`}
            onInput={(e) => { setPlaying(false); seek(Number(e.currentTarget.value)); }}
          />
          {deaths.filter((d) => d.scene <= reached.current).map((d, i) => <i key={i} class={d.side === 0 ? 'death side-a' : 'death side-b'} style={{ left: `${d.at * 100}%` }} title="A Unit dies here" />)}
        </div>
        <span class="beat">Beat {scene.beat}</span>
        <div class="speeds" role="group" aria-label="Speed">
          {SPEEDS.map((s) => <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}x</button>)}
        </div>
        <button type="button" aria-expanded={logOpen} onClick={() => setLogOpen(!logOpen)}>{logOpen ? 'Hide log' : 'Show log'}</button>
      </div>

      {logOpen && <Log lines={lines.filter((l) => l.scene <= reached.current)} current={done ? replay.scenes.length : shown.index} names={staging.replay.fighters} follow={playing} onJump={(i) => { setPlaying(false); seekScene(i); }} />}

      {showPowers && (
        <Modal title="Powerups in this battle" onClose={() => setShowPowers(false)} wide>
          {([mySide, 1 - mySide] as (0 | 1)[]).map((side) => (
            <section key={side}>
              <h3>{sideName(match, record, side, me)}</h3>
              {record.input.sides[side].powers.length ? <div class="power-grid">{record.input.sides[side].powers.map((id) => <PowerCard key={id} id={id} />)}</div> : <p class="quiet">None.</p>}
            </section>
          ))}
        </Modal>
      )}
    </main>
  );
}

function Log({ lines, current, names, follow, onJump }: { lines: LogLine[]; current: number; names: { name: string; side: number }[]; follow: boolean; onJump: (scene: number) => void }) {
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = box.current;
    const row = list?.querySelector<HTMLElement>('.now');
    if (!list || !row) return;
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop + 40 || top > list.scrollTop + list.clientHeight - 80) list.scrollTo({ top: top - list.clientHeight / 2, behavior: follow ? 'smooth' : 'auto' });
  }, [current, follow]);
  // The latest scene that has anything to say.
  const active = lines.reduce((best, l) => (l.scene <= current && l.scene > best ? l.scene : best), -1);
  return (
    <ol class="log" ref={box} aria-label="Battle log">
      {lines.map((line, i) => (
        <li key={i} class={`tone-${line.tone}${line.nested ? ' nested' : ''}${line.scene === active ? ' now' : ''}${line.scene > current ? ' future' : ''}`}>
          <button type="button" onClick={() => onJump(line.scene)}>
            <span class="log-beat">{line.nested ? '' : line.beat}</span>
            <span>
              {line.text.split(/(\{\d+\})/).map((part, j) => {
                const id = /^\{(\d+)\}$/.exec(part)?.[1];
                return id === undefined ? <StatText key={j} text={part} /> : <b key={j} class={names[Number(id)]!.side === 0 ? 'side-a' : 'side-b'}>{names[Number(id)]!.name}</b>;
              })}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
