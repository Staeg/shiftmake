import { useState } from 'preact/hooks';
import { RACES, specKey, unitName } from '../engine/content.ts';
import {
  FINAL_CYCLE, assignProblem, blocker, canDraft, defenderSide, guardianBoost, isContest, isGarrison, partyOf,
  type BattleRecord, type Match, type Player, type Rift, type Unit,
} from '../engine/match.ts';
import { POWERS } from '../engine/powers.ts';
import { inviteLink } from '../net/online.ts';
import { sideName } from './Battle.tsx';
import { DragGhost, useDrag, type Drag } from './drag.tsx';
import { Help } from './Help.tsx';
import { stillOf } from '../art3d/cast.ts';
import { MiniBattle } from './MiniBattle.tsx';
import { Modal, Mutator, PowerCard, Face, RiftScene, StatText, UnitDetails } from './parts.tsx';
import { dismissResults, doAction, endCycle, markSeen, toMenu, toast, watch, type AppState } from './store.ts';

export function Game({ app }: { app: AppState }) {
  const { me, online, results } = app;
  // While battles play, the board stays as it was when the cycle ended.
  const match = results?.before ?? app.match;
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<'archive' | 'rival' | 'help' | null>(null);
  const [inspect, setInspect] = useState<Rift | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** Which half of planning to show. Only counts for the cycle it was chosen in. */
  const [view, setView] = useState<{ cycle: number; name: 'rifts' | 'draft' } | null>(null);

  const waiting = !!online?.session.submitted;
  const locked = waiting || !!results || app.busy;
  const { drag, start, wasDrag } = useDrag((unit, rift) => {
    if (!match || locked || rift === unit.rift) return;
    if (!rift) {
      doAction({ a: 'assign', unit: unit.id, rift: null });
      return;
    }
    const problem = assignProblem(match, me, unit, rift);
    if (problem) toast(problem);
    else doAction({ a: 'assign', unit: unit.id, rift });
  });

  if (!match) return <Lobby app={app} />;
  const player = match.players[me]!;
  const rival = match.players[1 - me];
  const unit = player.roster.find((u) => u.id === selected) ?? null;
  const idleUnits = player.roster.filter((u) => !u.rift).length;
  const contest = isContest(match);
  const allSeen = !!results && results.records.every((r) => app.seen.has(r.id));
  // Scores catch up once every battle has been seen.
  const scores = (allSeen ? app.match! : match).players;

  const stop = match.finished ? null : blocker(match, me);
  const choosing = !!player.raceOffer || !!player.draft;
  const draftOpen = !match.finished && !locked && (choosing || canDraft(match, me));
  const wanted = view?.cycle === match.cycle ? view.name : player.raceOffer ? 'draft' : 'rifts';
  const showDraft = draftOpen && choosing && wanted === 'draft';

  const openDraft = () => {
    if (choosing || doAction({ a: 'draft' })) setView({ cycle: match.cycle, name: 'draft' });
  };
  const inspectUnit = (id: string) => { if (!wasDrag()) setSelected(selected === id ? null : id); };

  const finish = () => {
    if (stop) return;
    if (!confirming && idleUnits > 0) return setConfirming(true);
    setConfirming(false);
    setSelected(null);
    endCycle();
  };

  return (
    <main class={drag ? 'game dragging' : 'game'}>
      <header class="topbar">
        <button type="button" class="ghost" onClick={toMenu}>Menu</button>
        <p class="cycle"><strong>Cycle {match.cycle}</strong> of {FINAL_CYCLE}</p>
        <p class="score"><strong>{scores[me]!.vp}</strong> VP{rival && <span class="rival-score"> against {rival.name}'s <strong>{scores[1 - me]!.vp}</strong></span>}</p>
        {draftOpen && (
          <div class="views" role="group" aria-label="View">
            <button type="button" aria-pressed={!showDraft} onClick={() => setView({ cycle: match.cycle, name: 'rifts' })}>Rifts</button>
            <button type="button" aria-pressed={showDraft} onClick={openDraft}>{player.raceOffer ? 'Choose race' : 'Draft'}</button>
          </div>
        )}
        <span class="spacer" />
        {rival && <button type="button" class="ghost" onClick={() => setPanel('rival')}>Rival</button>}
        <button type="button" class="ghost" onClick={() => setPanel('archive')} disabled={!match.archive.length}>Past battles</button>
        <button type="button" class="ghost" onClick={() => setPanel('help')}>Help</button>
        {results ? (
          <button type="button" class={allSeen ? 'primary' : ''} onClick={() => { setSelected(null); dismissResults(); }}>
            {!allSeen ? 'Skip battles' : app.match!.finished ? 'See final score' : 'Next cycle'}
          </button>
        ) : !match.finished && (
          <span data-tip={stop}>
            <button type="button" class="primary" onClick={finish} disabled={app.busy || waiting || !!stop} aria-description={stop ?? undefined}>
              {app.busy ? 'Fighting...' : waiting ? `Waiting for ${rival?.name ?? 'your rival'}` : 'End cycle'}
            </button>
          </span>
        )}
      </header>
      {online && <LinkStatus app={app} />}

      {match.finished ? <Finale match={match} me={me} /> : (
        <div class="board">
          {showDraft ? (player.raceOffer ? <RaceChoice match={match} player={player} /> : <DraftView player={player} />) : (
            <section class={results ? 'rifts battling' : 'rifts'} aria-label="Rifts">
              {match.rifts.map((rift) => (
                <RiftCard
                  key={rift.id} rift={rift} match={match} me={me} drag={drag} locked={locked}
                  battles={results?.records.filter((r) => r.riftId === rift.id) ?? null} seen={app.seen}
                  onInspect={() => setInspect(rift)} onGrab={start} onUnit={inspectUnit}
                />
              ))}
            </section>
          )}

          {!(showDraft && player.raceOffer) && <aside class="side">
            {unit && (
              <section class="panel unit-panel" aria-label="Selected Unit">
                <UnitDetails unit={unit} powers={player.powers} />
              </section>
            )}
            <section class="panel draft-panel">
              <h2>Powerups</h2>
              {player.powers.length === 0 && <p class="quiet">None yet. You gain one each time you draft.</p>}
              <ul class="owned">
                {player.powers.map((id) => POWERS[id]).map((p) => p && (
                  <li key={p.id} class={`owned-${p.kind}`}><details><summary><img class="emblem" src={stillOf(`power-${p.id}`)} alt="" width="34" height="34" />{p.name}</summary><p><StatText text={p.text} /></p></details></li>
                ))}
              </ul>
            </section>
          </aside>}

          {player.roster.length > 0 && <section class={drag?.unit.rift && !drag.over ? 'roster receiving' : 'roster'} aria-label="Your Units">
            <ul>
              {player.roster.map((u) => {
                const garrison = isGarrison(match, me, u);
                const where = u.rift ? match.rifts.findIndex((r) => r.id === u.rift) + 1 : 0;
                const movable = !garrison && !locked;
                return (
                  <li key={u.id}>
                    <button
                      type="button" class={`unit-card${u.rift ? ' away' : ''}${movable ? ' movable' : ''}`} aria-pressed={selected === u.id}
                      onPointerDown={(e) => { if (movable) start(e, u); }}
                      onClick={() => inspectUnit(u.id)}
                    >
                      <Face unit={u} size={92} />
                      <span>{unitName(u)}</span>
                      <small>{garrison ? `Holding Rift ${where}` : where ? `Going to Rift ${where}` : 'Free'}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>}
        </div>
      )}

      {drag && <DragGhost drag={drag} />}
      {inspect && <RiftModal rift={inspect} match={match} me={me} onClose={() => setInspect(null)} />}
      {panel === 'help' && <Help onClose={() => setPanel(null)} />}
      {panel === 'archive' && (
        <Modal title="Past battles" onClose={() => setPanel(null)} wide>
          <BattleList records={match.archive.filter((r) => !contest || r.players[1] === null || r.players.includes(me))} match={match} me={me} />
        </Modal>
      )}
      {panel === 'rival' && rival && <RivalModal rival={rival} onClose={() => setPanel(null)} />}
      {confirming && (
        <Modal title="End the cycle now?" onClose={() => setConfirming(false)}>
          <p>{idleUnits === 1 ? '1 Unit is' : `${idleUnits} Units are`} staying home.</p>
          <div class="row">
            <button type="button" class="primary" onClick={finish}>End cycle</button>
            <button type="button" onClick={() => setConfirming(false)}>Keep planning</button>
          </div>
        </Modal>
      )}
    </main>
  );
}

// ---- Rifts ------------------------------------------------------------------------

function RiftCard({ rift, match, me, drag, locked, battles, seen, onInspect, onGrab, onUnit }: {
  rift: Rift; match: Match; me: 0 | 1; drag: Drag | null; locked: boolean;
  /** This Rift's battles from the cycle that just ended, or null while planning. */
  battles: BattleRecord[] | null; seen: Set<string>;
  onInspect: () => void; onGrab: (e: PointerEvent, unit: Unit) => void; onUnit: (id: string) => void;
}) {
  const party = partyOf(match.players[me]!, rift.id);
  const mine = rift.holder === me;
  const theirs = rift.holder !== null && !mine;
  const defenders = defenderSide(match, rift);
  const moving = drag && drag.unit.rift !== rift.id ? drag.unit : null;
  const problem = moving ? assignProblem(match, me, moving, rift.id) : null;
  const state = !moving ? '' : problem ? ' blocked' : drag!.over === rift.id ? ' open over' : ' open';
  const number = match.rifts.indexOf(rift) + 1;
  const boost = rift.holder === null ? guardianBoost(match, rift) : 0;
  // Battles in the same Rift play one after another; the last one stays up.
  const record = battles?.find((r) => !seen.has(r.id)) ?? battles?.[battles.length - 1];
  return (
    <article data-rift={rift.id} class={`rift tier-${rift.tier}${state}${mine ? ' mine' : theirs ? ' theirs' : ''}${battles && !record ? ' idle' : ''}`}>
      <button type="button" class="rift-view" onClick={() => (record ? watch(record) : onInspect())} aria-label={record ? `Open the battle in Rift ${number}` : `Inspect Rift ${number}`} data-tip={record ? 'Open the full battle' : undefined}>
        {record ? (
          <MiniBattle key={record.id} record={record} me={me} finished={seen.has(record.id)} more={record !== battles![battles!.length - 1]} onDone={() => markSeen([record.id])} />
        ) : <RiftScene units={defenders.units} mutator={rift.mutator} />}
        <span class="rift-tier">{rift.tier} VP{isContest(match) ? ' per cycle' : ''}</span>
        {problem && <span class="rift-problem">{problem}</span>}
      </button>
      <div class="rift-info">
        <h2>Rift {number}{mine ? ', held by you' : theirs ? `, held by ${match.players[rift.holder!]!.name}` : rift.origin === 'veteran' ? ', held by your veterans' : ''}</h2>
        {record ? <p class="guardians">{([0, 1] as const).map((side) => sideName(match, record, side, me)).join(' against ')}</p>
          : <p class="guardians">{defenders.units.map(unitName).join(', ')}{boost > 0 && <span class="boost"> (<StatText text={`+${boost}% health damage rate`} />)</span>}</p>}
        <Mutator id={rift.mutator} />
      </div>
      <div class="party">
        {!mine && party.map((u) => (
          <button
            key={u.id} type="button" class={`party-unit${locked ? '' : ' movable'}${drag?.unit.id === u.id ? ' lifted' : ''}`} aria-label={unitName(u)} data-tip={unitName(u)}
            onPointerDown={(e) => { if (!locked) onGrab(e, u); }} onClick={() => onUnit(u.id)}
          >
            <Face unit={u} size={54} />
          </button>
        ))}
        {mine ? <p class="quiet">Your party earns {rift.tier} VP each cycle.</p>
          : !party.length && <p class="quiet">{battles ? 'You sent nobody here.' : 'Drag a Unit here.'}</p>}
      </div>
    </article>
  );
}

function RiftModal({ rift, match, me, onClose }: { rift: Rift; match: Match; me: number; onClose: () => void }) {
  const defenders = defenderSide(match, rift);
  const boost = rift.holder === null ? guardianBoost(match, rift) : 0;
  return (
    <Modal title={`${rift.holder === null ? 'Guardians' : rift.holder === me ? 'Your party' : `${match.players[rift.holder]!.name}'s party`}, tier ${rift.tier}`} onClose={onClose} wide>
      <Mutator id={rift.mutator} />
      {boost > 0 && <p><StatText text={`These Guardians have +${boost}% health, damage and rate on top of the numbers below.`} /></p>}
      <div class="detail-grid">{defenders.units.map((u) => <UnitDetails key={specKey(u)} unit={u} powers={defenders.powers} />)}</div>
      {defenders.powers.some((id) => POWERS[id]?.kind === 'synergy') && (
        <>
          <h3>Their synergies</h3>
          <div class="power-grid">{defenders.powers.filter((id) => POWERS[id]?.kind === 'synergy').map((id) => <PowerCard key={id} id={id} />)}</div>
        </>
      )}
    </Modal>
  );
}

// ---- Choices ------------------------------------------------------------------------

function RaceChoice({ match, player }: { match: Match; player: Player }) {
  const opening = match.cycle === 1;
  return (
    <section class="choice">
      <h2>{opening ? (player.racePicks === 2 ? 'Choose your first race' : 'Choose your second race') : 'A new race offers to join you'}</h2>
      <p>{opening ? 'You will draft from the two races you pick. Each brings one Unit to start with.' : 'It brings the Units and powerups shown, and its other classes join your drafts.'}</p>
      <div class="race-grid">
        {player.raceOffer!.map((option) => {
          const race = RACES[option.race];
          const taken = player.races.includes(option.race);
          const later = [...race.native.map((cls) => ({ race: option.race, cls })), ...player.discovered.filter((u) => u.race === option.race)]
            .filter((u) => !option.units.some((o) => o.cls === u.cls));
          const mods = [
            ...(['health', 'damage', 'rate'] as const).filter((k) => race.pct[k]).map((k) => `${race.pct[k]! > 0 ? '+' : ''}${race.pct[k]}% ${k}`),
            ...(['armor', 'size'] as const).filter((k) => race.flat[k]).map((k) => `${race.flat[k]! > 0 ? '+' : ''}${race.flat[k]} ${k}`),
          ];
          return (
            <article key={option.race} class={taken ? 'panel race taken' : 'panel race'}>
              <h3>{race.name}</h3>
              <div class="race-units">{option.units.map((u) => <figure key={u.cls}><Face unit={u} size={option.units.length > 1 ? 100 : 176} /><figcaption>{unitName(u)}</figcaption></figure>)}</div>
              <p class="mods"><StatText text={mods.join(', ')} /></p>
              {race.trait && <p><strong>{race.trait.name}</strong> <StatText text={race.trait.text} /></p>}
              {option.powers.map((id) => <PowerCard key={id} id={id} />)}
              <p class="quiet">Can draft later:</p>
              <div class="later">{later.map((u) => <span key={u.cls} title={unitName(u)}><Face unit={u} size={46} /></span>)}</div>
              <button type="button" class="primary" disabled={taken} onClick={() => doAction({ a: 'race', race: option.race })}>{taken ? 'Chosen' : `Choose ${race.name}`}</button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function DraftView({ player }: { player: Player }) {
  const draft = player.draft!;
  return (
    <section class="panel draft" aria-label="Draft">
      <h2>{draft.unitTaken ? 'Choose a powerup' : draft.powerTaken ? 'Choose a Unit' : 'Choose a Unit and a powerup'}</h2>
      {!draft.unitTaken && (
        <section>
          <div class="section-head">
            <h3>Units</h3>
            {!draft.rerolled && <button type="button" class="ghost" onClick={() => doAction({ a: 'reroll', side: 'units' })}>Reroll Units</button>}
          </div>
          <div class="detail-grid">
            {draft.units.map((u, index) => (
              <div key={specKey(u)} class="pick">
                <UnitDetails unit={u} powers={player.powers} />
                <button type="button" class="primary" onClick={() => doAction({ a: 'takeUnit', index })}>Recruit</button>
              </div>
            ))}
          </div>
        </section>
      )}
      {!draft.powerTaken && (
        <section>
          <div class="section-head">
            <h3>Powerups</h3>
            {!draft.rerolled && <button type="button" class="ghost" onClick={() => doAction({ a: 'reroll', side: 'powers' })}>Reroll powerups</button>}
          </div>
          <div class="power-grid">{draft.powers.map((id, index) => <PowerCard key={id} id={id} onPick={() => doAction({ a: 'takePower', index })} />)}</div>
        </section>
      )}
      <p class="quiet">{draft.rerolled ? 'You have used this draft\'s reroll.' : 'You can reroll one side, once.'}</p>
    </section>
  );
}

// ---- After the battles ------------------------------------------------------------------

function outcomeText(record: BattleRecord, match: Match, me: number): { won: boolean; text: string } {
  const { winner, survivors } = record.result;
  if (winner === null) return { won: false, text: 'Everyone fell' };
  const name = sideName(match, record, winner, me);
  const total = record.input.sides[winner].units.length;
  return { won: record.players[winner] === me, text: `${name} ${name === 'You' || name === 'Guardians' ? 'win' : 'wins'} with ${survivors[winner]} of ${total} standing` };
}

function BattleList({ records, match, me }: { records: BattleRecord[]; match: Match; me: number }) {
  return (
    <ul class="battle-list">
      {records.map((r) => {
        const outcome = outcomeText(r, match, me);
        return (
          <li key={r.id} class={outcome.won ? 'won' : 'lost'}>
            {([0, 1] as const).map((side) => (
              <div key={side} class={`lineup lineup-${side}`}>
                <span>{sideName(match, r, side, me)}</span>
                <div>{r.input.sides[side].units.map((u) => <Face key={specKey(u)} unit={u} size={68} />)}</div>
              </div>
            ))}
            <p><strong>Cycle {r.cycle}, tier {r.tier}</strong><br />{outcome.text}</p>
            <button type="button" onClick={() => watch(r)}>Watch again</button>
          </li>
        );
      })}
    </ul>
  );
}

function Finale({ match, me }: { match: Match; me: number }) {
  const mine = match.players[me]!;
  const rival = match.players[1 - me];
  const title = !rival ? 'Your campaign is over' : mine.vp > rival.vp ? 'You win the contest' : mine.vp < rival.vp ? `${rival.name} wins the contest` : 'The contest is a tie';
  return (
    <section class="choice finale">
      <h2>{title}</h2>
      <p class="final-score"><strong>{mine.vp}</strong> VP{rival && <> against <strong>{rival.vp}</strong></>}</p>
      <div class="curtain">{mine.roster.map((u) => <Face key={u.id} unit={u} size={104} />)}</div>
      <button type="button" class="primary" onClick={toMenu}>Back to menu</button>
    </section>
  );
}

// ---- Rival and online ------------------------------------------------------------------------

function RivalModal({ rival, onClose }: { rival: Player; onClose: () => void }) {
  return (
    <Modal title={rival.name} onClose={onClose} wide>
      <h3>Units</h3>
      {rival.roster.length ? <div class="curtain">{rival.roster.map((u) => <figure key={u.id}><Face unit={u} size={84} /><figcaption>{unitName(u)}</figcaption></figure>)}</div> : <p class="quiet">None yet.</p>}
      <h3>Powerups</h3>
      {rival.powers.length ? <div class="power-grid">{rival.powers.map((id) => <PowerCard key={id} id={id} />)}</div> : <p class="quiet">None yet.</p>}
      <p class="quiet">Shown as they were at the start of this cycle.</p>
    </Modal>
  );
}

function LinkStatus({ app }: { app: AppState }) {
  const { online } = app;
  if (!online) return null;
  const error = online.session.error;
  if (error) return <p class="link bad" role="alert">{error}</p>;
  if (online.state === 'connected') return online.session.rivalSeal !== null && !online.session.submitted ? <p class="link">Your rival is ready.</p> : null;
  return <p class="link bad" role="status">{online.detail || 'Reconnecting to your rival.'} Your game is saved.</p>;
}

function Lobby({ app }: { app: AppState }) {
  const online = app.online!;
  const { code, role } = online.session.data;
  const link = inviteLink(code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Invite link copied.');
    } catch {
      toast('Copying is blocked here. Select the link and copy it yourself.');
    }
  };
  return (
    <main class="results">
      <section class="panel lobby">
        <h1>Room {code}</h1>
        {role === 0 ? (
          <>
            <p>Send your friend this link. The match starts as soon as they open it and join.</p>
            <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" class="primary" onClick={copy}>Copy invite link</button>
          </>
        ) : <p>Joining your friend's room.</p>}
        <p class="quiet" role="status">{online.session.error ?? (online.detail || (online.state === 'waiting' ? 'Waiting for your friend.' : 'Connecting.'))}</p>
        <button type="button" class="ghost" onClick={toMenu}>Back to menu</button>
      </section>
    </main>
  );
}
