import { useState } from 'preact/hooks';
import type { Match, Mode } from '../engine/match.ts';
import { FINAL_CYCLE } from '../engine/match.ts';
import { COMPANY, stillOf } from '../art3d/cast.ts';
import { GraphicsSetting, Help } from './Help.tsx';
import { Live, quality, useRound } from './live.tsx';
import { Modal } from './parts.tsx';
import { SLOTS, continueMatch, deleteSlot, forgetOnline, hostOnline, joinOnline, loadSlot, resumeOnline, savedName, savedRoom, startMatch } from './store.ts';

const MODES: Record<Exclude<Mode, 'online'>, { name: string; text: string }> = {
  campaign: { name: 'Campaign', text: 'Ten cycles of fresh Rifts. Chase the highest score.' },
  ladder: { name: 'Ladder', text: 'Like Campaign, but your own past winners come back as Guardians.' },
  contest: { name: 'Contest vs AI', text: 'Seize Rifts and hold them against a rival.' },
};

function TitleScene() {
  useRound();
  const still = (
    <picture>
      <source media="(max-aspect-ratio: 1/1)" srcset={stillOf('title-tall')} />
      <img src={stillOf('title')} alt="" />
    </picture>
  );
  // It is only worth its download where the big models are wanted anyway, and never before the menu works.
  if (quality() !== 'high') return <span class="live">{still}</span>;
  return (
    <Live
      id="title" wait={600} silent
      make={async (studio) => {
        const { Scene } = await import('../art3d/vista.ts');
        const made = await Scene.create(studio, 'decay', COMPANY, true);
        return { draw: (ctx, w, h, now) => made.draw(ctx, w, h, now / 1000), dispose: () => made.dispose() };
      }}
    >
      {still}
    </Live>
  );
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
      <div class="menu-hero"><TitleScene /></div>
      <div class="menu-panels">
        <h1>Shiftmake</h1>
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
          <form class="join" onSubmit={(e) => { e.preventDefault(); if (code.trim()) { clearInvite(); joinOnline(code, player); } }}>
            <label>
              Your name
              <input value={name} maxLength={18} placeholder="Player" onInput={(e) => setName(e.currentTarget.value)} />
            </label>
            <label>
              Room code
              <input value={code} maxLength={12} autoCapitalize="characters" spellcheck={false} onInput={(e) => setCode(e.currentTarget.value)} />
            </label>
            <button type="submit" class={invited ? 'primary' : ''} disabled={!code.trim()}>Join room</button>
          </form>
          {!invited && <button type="button" class="primary" onClick={() => hostOnline(player)}>Create a room</button>}
          <p class="quiet">You connect directly to each other. Keep this page open while you play.</p>
        </section>
        <GraphicsSetting />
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
