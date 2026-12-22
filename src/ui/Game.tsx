import { useState } from 'preact/hooks';
import { RACES, specKey, unitName } from '../engine/content.ts';
import {
  DRAFT_COST, FINAL_CYCLE, assignProblem, blocker, defenderSide, guardianBoost, isContest, isGarrison, partyOf,
  type BattleRecord, type Match, type Player, type Rift, type Unit,
} from '../engine/match.ts';
import { POWERS } from '../engine/powers.ts';
import { hashString } from '../engine/rng.ts';
import { inviteLink } from '../net/online.ts';
import { sideName } from './Battle.tsx';
import { Help } from './Help.tsx';
import { Modal, Mutator, PowerCard, Puppet, RiftScene, UnitDetails } from './parts.tsx';
import { doAction, endCycle, markSeen, set, toMenu, toast, watch, type AppState } from './store.ts';

export function Game({ app }: { app: AppState }) {
  const { match, me, online } = app;
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<'archive' | 'rival' | 'help' | null>(null);
  const [inspect, setInspect] = useState<Rift | null>(null);
  const [confirming, setConfirming] = useState(false);

  if (!match) return <Lobby app={app} />;
  const player = match.players[me]!;
  const rival = match.players[1 - me];
  const waiting = !!online?.session.submitted;
  const unit = player.roster.find((u) => u.id === selected) ?? null;
  const idleUnits = player.roster.filter((u) => !u.rift).length;
  const contest = isContest(match);

  // Results first, then anything the player must choose, then the board.
  if (app.results?.length) return <Results app={app} match={match} />;

  const place = (rift: Rift, id = selected) => {
    const mover = player.roster.find((u) => u.id === id);
    if (!mover || waiting) return;
    const problem = assignProblem(match, me, mover, rift.id);
    if (problem) toast(problem);
    else if (doAction({ a: 'assign', unit: mover.id, rift: rift.id })) setSelected(null);
  };

  const finish = () => {
    const stop = blocker(match, me);
    if (stop) return toast(stop);
    if (!confirming && (player.essence >= DRAFT_COST || idleUnits > 0) && !waiting) return setConfirming(true);
    setConfirming(false);
    setSelected(null);
    endCycle();
  };

  return (
    <main class="game">
      <header class="topbar">
        <button type="button" class="ghost" onClick={toMenu}>Menu</button>
        <p class="cycle"><strong>Cycle {match.cycle}</strong> of {FINAL_CYCLE}</p>
        <p class="score"><strong>{player.vp}</strong> VP{rival && <span class="rival-score"> against {rival.name}'s <strong>{rival.vp}</strong></span>}</p>
        <p class="essence"><strong>{player.essence}</strong> Essence</p>
        <span class="spacer" />
        {rival && <button type="button" class="ghost" onClick={() => setPanel('rival')}>Rival</button>}
        <button type="button" class="ghost" onClick={() => setPanel('archive')} disabled={!match.archive.length}>Past battles</button>
        <button type="button" class="ghost" onClick={() => setPanel('help')}>Help</button>
        {!match.finished && (
          <button type="button" class="primary" onClick={finish} disabled={app.busy || waiting}>
            {app.busy ? 'Fighting...' : waiting ? `Waiting for ${rival?.name ?? 'your rival'}` : 'End cycle'}
          </button>
        )}
      </header>
      {online && <LinkStatus app={app} />}

      {match.finished ? <Finale match={match} me={me} /> : player.raceOffer ? <RaceChoice match={match} player={player} locked={waiting} /> : (
        <div class="board">
          <section class="rifts" aria-label="Rifts">
            {match.rifts.map((rift) => (
              <RiftCard
                key={rift.id} rift={rift} match={match} me={me} unit={unit} locked={waiting}
                onPlace={(id) => place(rift, id)} onInspect={() => setInspect(rift)}
                onRemove={(id) => { if (!waiting) doAction({ a: 'assign', unit: id, rift: null }); }}
              />
            ))}
          </section>

          <aside class="side">
            {unit && (
              <section class="panel unit-panel" aria-label="Selected Unit">
                <UnitDetails unit={unit} powers={player.powers} />
              </section>
            )}
            <section class="panel draft-panel">
              <h2>Powerups</h2>
              {player.powers.length === 0 && <p class="quiet">Draft to gain your first powerup.</p>}
              <ul class="owned">
                {player.powers.map((id) => POWERS[id]).map((p) => p && (
                  <li key={p.id} class={`owned-${p.kind}`}><details><summary>{p.name}</summary><p>{p.text}</p></details></li>
                ))}
              </ul>
              <button type="button" class="primary" disabled={player.essence < DRAFT_COST || waiting} onClick={() => doAction({ a: 'draft' })}>Draft for {DRAFT_COST} Essence</button>
            </section>
          </aside>

          <section class="roster" aria-label="Your Units">
            <ul>
              {player.roster.map((u) => {
                const garrison = isGarrison(match, me, u);
                const where = u.rift ? match.rifts.findIndex((r) => r.id === u.rift) + 1 : 0;
                return (
                  <li key={u.id}>
                    <button
                      type="button" class={`unit-card${u.rift ? ' away' : ''}`} aria-pressed={selected === u.id}
                      draggable={!garrison && !waiting}
                      onDragStart={(e) => { e.dataTransfer?.setData('text/plain', u.id); setSelected(u.id); }}
                      onClick={() => setSelected(selected === u.id ? null : u.id)}
                    >
                      <Puppet unit={u} size={78} />
                      <span>{unitName(u)}</span>
                      <small>{garrison ? `Holding Rift ${where}` : where ? `Going to Rift ${where}` : 'Free'}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      {player.draft && !match.finished && <DraftModal player={player} />}
      {inspect && <RiftModal rift={inspect} match={match} me={me} onClose={() => setInspect(null)} />}
      {panel === 'help' && <Help onClose={() => setPanel(null)} />}
      {panel === 'archive' && (
        <Modal title="Past battles" onClose={() => setPanel(null)} wide>
          <BattleList records={match.archive.filter((r) => !contest || r.players[1] === null || r.players.includes(me))} match={match} me={me} seen={new Set(match.archive.map((r) => r.id))} />
        </Modal>
      )}
      {panel === 'rival' && rival && <RivalModal rival={rival} onClose={() => setPanel(null)} />}
      {confirming && (
        <Modal title="End the cycle now?" onClose={() => setConfirming(false)}>
          <ul class="reminders">
            {player.essence >= DRAFT_COST && <li>You can still draft with {player.essence} Essence. Unspent Essence carries over.</li>}
            {idleUnits > 0 && <li>{idleUnits === 1 ? '1 Unit is' : `${idleUnits} Units are`} staying home.</li>}
          </ul>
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

function RiftCard({ rift, match, me, unit, locked, onPlace, onInspect, onRemove }: {
  rift: Rift; match: Match; me: number; unit: Unit | null; locked: boolean;
  onPlace: (id?: string) => void; onInspect: () => void; onRemove: (id: string) => void;
}) {
  const [over, setOver] = useState(false);
  const player = match.players[me]!;
  const party = partyOf(player, rift.id);
  const mine = rift.holder === me;
  const theirs = rift.holder !== null && !mine;
  const defenders = defenderSide(match, rift);
  const problem = unit ? assignProblem(match, me, unit, rift.id) : null;
  const state = !unit || locked ? '' : unit.rift === rift.id ? '' : problem ? ' blocked' : ' open';
  const number = match.rifts.indexOf(rift) + 1;
  const boost = guardianBoost(match, rift);
  return (
    <article
      class={`rift tier-${rift.tier}${state}${over && !problem ? ' over' : ''}${mine ? ' mine' : theirs ? ' theirs' : ''}`}
      onDragOver={(e) => { if (!problem) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onPlace(e.dataTransfer?.getData('text/plain')); }}
    >
      <button type="button" class="rift-view" onClick={onInspect} aria-label={`Inspect Rift ${number}`}>
        <RiftScene units={defenders.units} mutator={rift.mutator} seed={hashString(rift.id + match.seed)} />
        <span class="rift-tier">{rift.tier} VP{isContest(match) ? ' per cycle' : ''}</span>
      </button>
      <div class="rift-info">
        <h2>Rift {number}{mine ? ', held by you' : theirs ? `, held by ${match.players[rift.holder!]!.name}` : rift.origin === 'veteran' ? ', held by your veterans' : ''}</h2>
        <p class="guardians">{defenders.units.map(unitName).join(', ')}{rift.holder === null && boost > 0 ? ` (+${boost}% stats)` : ''}</p>
        <Mutator id={rift.mutator} />
      </div>
      <div class="party">
        {!mine && party.map((u) => (
          <button key={u.id} type="button" class="party-unit" disabled={locked} onClick={() => onRemove(u.id)} title={`Take ${unitName(u)} out of this party`}>
            <Puppet unit={u} size={52} /><span class="sr">Remove {unitName(u)}</span>
          </button>
        ))}
        {mine ? <p class="quiet">Your party earns {rift.tier} VP each cycle.</p>
          : unit && unit.rift !== rift.id ? <button type="button" class="send" disabled={!!problem || locked} onClick={() => onPlace()}>{problem ?? `Send ${unitName(unit)}`}</button>
          : !party.length && <p class="quiet">Select a Unit, then send it here.</p>}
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
      {boost > 0 && <p>These Guardians have +{boost}% health, damage and rate on top of the numbers below.</p>}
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

function RaceChoice({ match, player, locked }: { match: Match; player: Player; locked: boolean }) {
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
              <div class="race-units">{option.units.map((u) => <figure key={u.cls}><Puppet unit={u} size={option.units.length > 1 ? 92 : 128} /><figcaption>{unitName(u)}</figcaption></figure>)}</div>
              <p class="mods">{mods.join(', ')}</p>
              {race.trait && <p><strong>{race.trait.name}</strong> {race.trait.text}</p>}
              {option.powers.map((id) => <PowerCard key={id} id={id} />)}
              <p class="quiet">Can draft later:</p>
              <div class="later">{later.map((u) => <span key={u.cls} title={unitName(u)}><Puppet unit={u} size={46} /></span>)}</div>
              <button type="button" class="primary" disabled={taken || locked} onClick={() => doAction({ a: 'race', race: option.race })}>{taken ? 'Chosen' : `Choose ${race.name}`}</button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function DraftModal({ player }: { player: Player }) {
  const draft = player.draft!;
  return (
    <Modal title={draft.unitTaken ? 'Choose a powerup' : draft.powerTaken ? 'Choose a Unit' : 'Choose a Unit and a powerup'} wide>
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
      <p class="quiet">{draft.rerolled ? 'You have used this draft\'s reroll.' : 'You can reroll one side, once.'} Your Units: {player.roster.map(unitName).join(', ')}.</p>
    </Modal>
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

function BattleList({ records, match, me, seen }: { records: BattleRecord[]; match: Match; me: number; seen: Set<string> }) {
  return (
    <ul class="battle-list">
      {records.map((r) => {
        const known = seen.has(r.id);
        const outcome = outcomeText(r, match, me);
        return (
          <li key={r.id} class={known ? (outcome.won ? 'won' : 'lost') : 'sealed'}>
            {([0, 1] as const).map((side) => (
              <div key={side} class={`lineup lineup-${side}`}>
                <span>{sideName(match, r, side, me)}</span>
                <div>{r.input.sides[side].units.map((u) => <Puppet key={specKey(u)} unit={u} size={68} />)}</div>
              </div>
            ))}
            <p><strong>Cycle {r.cycle}, tier {r.tier}</strong><br />{known ? outcome.text : 'Not watched yet'}</p>
            <button type="button" class={known ? '' : 'primary'} onClick={() => watch(r)}>{known ? 'Watch again' : 'Watch'}</button>
          </li>
        );
      })}
    </ul>
  );
}

function Results({ app, match }: { app: AppState; match: Match }) {
  const { me, seen } = app;
  // A rival's fight with the Guardians is worth seeing, but only yours are hidden until watched.
  const records = app.results!;
  const sealed = records.filter((r) => !seen.has(r.id));
  const earned = records.filter((r) => r.players[0] === me).reduce((sum, r) => sum + r.vp, 0);
  return (
    <main class="results">
      <section class="panel">
        <h1>Cycle {records[0]!.cycle} battles</h1>
        <BattleList records={records} match={match} me={me} seen={seen} />
        <div class="row">
          {sealed.length > 0 && <button type="button" onClick={() => markSeen(sealed.map((r) => r.id))}>Reveal all outcomes</button>}
          <button type="button" class="primary" onClick={() => { markSeen(records.map((r) => r.id)); set({ results: null }); }}>Continue</button>
          {!sealed.length && !isContest(match) && <p><strong>{earned}</strong> VP earned</p>}
        </div>
      </section>
    </main>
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
      <div class="curtain">{mine.roster.map((u) => <Puppet key={u.id} unit={u} size={104} />)}</div>
      <button type="button" class="primary" onClick={toMenu}>Back to menu</button>
    </section>
  );
}

// ---- Rival and online ------------------------------------------------------------------------

function RivalModal({ rival, onClose }: { rival: Player; onClose: () => void }) {
  return (
    <Modal title={rival.name} onClose={onClose} wide>
      <h3>Units</h3>
      {rival.roster.length ? <div class="curtain">{rival.roster.map((u) => <figure key={u.id}><Puppet unit={u} size={84} /><figcaption>{unitName(u)}</figcaption></figure>)}</div> : <p class="quiet">None yet.</p>}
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
