import { useEffect, useRef, useState } from 'preact/hooks';
import type { Match, Mode } from '../engine/match.ts';
import { FINAL_CYCLE } from '../engine/match.ts';
import { drawPuppet, type PuppetSpec } from '../art/puppet.ts';
import { attack, idle } from '../art/poses.ts';
import { drawBackdrop } from '../art/stage.ts';
import { Help } from './Help.tsx';
import { Modal } from './parts.tsx';
import { SLOTS, continueMatch, deleteSlot, forgetOnline, hostOnline, joinOnline, loadSlot, resumeOnline, savedName, savedRoom, startMatch } from './store.ts';

const MODES: Record<Exclude<Mode, 'online'>, { name: string; text: string }> = {
  campaign: { name: 'Campaign', text: 'Ten cycles of fresh Rifts. Chase the highest score.' },
  ladder: { name: 'Ladder', text: 'Like Campaign, but your own past winners come back as Guardians.' },
  contest: { name: 'Contest vs AI', text: 'Seize Rifts and hold them against a rival.' },
};

const CAST: { spec: PuppetSpec; x: number; y: number; flip?: boolean }[] = [
  { spec: { race: 'troll', cls: 'priest' }, x: 0.13, y: 0.84 },
  { spec: { race: 'goblin', cls: 'wizard' }, x: 0.24, y: 0.93 },
  { spec: { race: 'human', cls: 'soldier' }, x: 0.31, y: 0.8 },
  { spec: { race: 'orc', cls: 'champion' }, x: 0.7, y: 0.8, flip: true },
  { spec: { race: 'fae', cls: 'necromancer' }, x: 0.78, y: 0.93, flip: true },
  { spec: { race: 'dwarf', cls: 'knight' }, x: 0.89, y: 0.86, flip: true },
];

function Tableau() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    const draw = (now: number) => {
      const ratio = Math.min(2, devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawBackdrop(ctx, { w, h }, 'momentum', 12);
      const seconds = calm ? 0 : now / 1000;
      const cast = w < 620 ? CAST.filter((_, i) => i !== 1 && i !== 4) : CAST;
      const scale = Math.min(h / 330, w / 560);
      cast.forEach(({ spec, x, y, flip }, i) => {
        // Someone practises a swing every few seconds.
        const beat = (seconds + i * 2.3) % 13.8;
        const pose = !calm && beat < 1.2 ? attack(spec, beat / 1.2, seconds, i, 0) : idle(spec, seconds, i);
        drawPuppet(ctx, spec, pose, x * w, y * h, { flip: !!flip, scale });
      });
      if (!calm) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const observer = new ResizeObserver(() => { if (calm) draw(0); });
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);
  return <canvas ref={ref} class="tableau" aria-hidden="true" />;
}

function describe(match: Match): string {
  const mine = match.players[0]!;
  const score = match.players[1] ? `${mine.vp} to ${match.players[1].vp} VP` : `${mine.vp} VP`;
  return `${match.finished ? 'Finished' : `Cycle ${match.cycle} of ${FINAL_CYCLE}`}, ${score}`;
}

export function Menu() {
  const invited = /^#join=([A-Za-z0-9]+)/.exec(location.hash)?.[1] ?? '';
  const [help, setHelp] = useState(false);
  const [starting, setStarting] = useState<1 | 2 | 3 | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [name, setName] = useState(savedName());
  const [code, setCode] = useState(invited);
  const room = savedRoom();
  const player = name.trim() || 'Player';
  const clearInvite = () => history.replaceState(null, '', location.pathname + location.search);

  return (
    <main class="menu">
      <div class="menu-hero">
        <Tableau />
        <h1>Shiftmake</h1>
      </div>
      <div class="menu-panels">
        <section class="panel" aria-labelledby="solo">
          <h2 id="solo">Play alone</h2>
          <ul class="slots">
            {SLOTS.map((slot) => {
              const match = loadSlot(slot);
              return (
                <li key={slot}>
                  {match ? (
                    <>
                      <button type="button" class="slot" onClick={() => continueMatch(slot)}>
                        <strong>{MODES[match.mode as Exclude<Mode, 'online'>].name}</strong>
                        <span>{describe(match)}</span>
                      </button>
                      <button type="button" class="ghost" aria-label={`Delete save ${slot}`} onClick={() => setDeleting(slot)}>Delete</button>
                    </>
                  ) : (
                    <button type="button" class="slot empty" onClick={() => setStarting(slot)}>
                      <strong>New game</strong>
                      <span>Save {slot} is empty</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <button type="button" class="ghost" onClick={() => setHelp(true)}>How to play</button>
        </section>

        <section class={invited ? 'panel invited' : 'panel'} aria-labelledby="duo">
          <h2 id="duo">Play a friend</h2>
          {room && (
            <div class="resume">
              <button type="button" class="slot" onClick={resumeOnline}>
                <strong>Return to room {room.code}</strong>
                <span>{room.base ? `Cycle ${room.base.cycle}, against ${room.base.players[1 - room.role]!.name}` : 'Not started yet'}</span>
              </button>
              <button type="button" class="ghost" onClick={forgetOnline}>Leave room</button>
            </div>
          )}
          <label>
            Your name
            <input value={name} maxLength={18} placeholder="Player" onInput={(e) => setName(e.currentTarget.value)} />
          </label>
          <form class="join" onSubmit={(e) => { e.preventDefault(); if (code.trim()) { clearInvite(); joinOnline(code, player); } }}>
            <label>
              Room code
              <input value={code} maxLength={12} autoCapitalize="characters" spellcheck={false} onInput={(e) => setCode(e.currentTarget.value)} />
            </label>
            <button type="submit" class={invited ? 'primary' : ''} disabled={!code.trim()}>Join room</button>
          </form>
          {!invited && <button type="button" class="primary" onClick={() => hostOnline(player)}>Create a room</button>}
          <p class="quiet">You connect directly to each other. Keep this page open while you play.</p>
        </section>
      </div>

      {help && <Help onClose={() => setHelp(false)} />}
      {starting && (
        <Modal title="Choose a mode" onClose={() => setStarting(null)}>
          <div class="modes">
            {(Object.keys(MODES) as (keyof typeof MODES)[]).map((mode) => (
              <button key={mode} type="button" class="slot" onClick={() => startMatch(mode, starting)}>
                <strong>{MODES[mode].name}</strong>
                <span>{MODES[mode].text}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {deleting && (
        <Modal title={`Delete save ${deleting}?`} onClose={() => setDeleting(null)}>
          <p>This game cannot be recovered.</p>
          <div class="row">
            <button type="button" class="danger" onClick={() => { deleteSlot(deleting); setDeleting(null); }}>Delete save</button>
            <button type="button" onClick={() => setDeleting(null)}>Keep it</button>
          </div>
        </Modal>
      )}
    </main>
  );
}
