import { useEffect, useState } from 'preact/hooks';
import { RACES, specKey, unitName, type RaceId, type UnitSpec } from '../engine/content.ts';
import {
  FINAL_CYCLE, assignProblem, blocker, canDraft, closingRift, defenderSide, guardianBoost, isContest, isGarrison,
  type BattleRecord, type Match, type Player, type Rift, type Unit,
} from '../engine/match.ts';
import { POWERS, type PowerId } from '../engine/powers.ts';
import { inviteLink } from '../net/online.ts';
import { sideName } from './Battle.tsx';
import { Campfire } from './Campfire.tsx';
import { DragGhost, useDrag, type Drag } from './drag.tsx';
import { Help } from './Help.tsx';
import { stillOf } from '../art3d/cast.ts';
import { prepareRifts } from './live.tsx';
import { Modal, Mutator, Lineup, PowerCard, Troop, StatText, UnitDetails, nameOf } from './parts.tsx';
import { RiftStage, type Presence } from './RiftStage.tsx';
import { dismissResults, doAction, endCycle, markSeen, toMenu, toast, watch, type AppState } from './store.ts';

/** Whoever the side panel is about. */
interface Picked {
  /** Tells the same class of the same race apart on both sides. */
  key: string;
  unit: UnitSpec;
  powers: PowerId[];
  /** Guardians and rivals. */
  foe: boolean;
  /** Extra health, damage and rate, in percent. */
  boost: number;
}

/** `hidden` while a battle fills the screen: the board stays as it is, ready to come back to. */
export function Game({ app, hidden }: { app: AppState; hidden: boolean }) {
  const { me, online, results } = app;
  // While battles play, the board stays as it was when the cycle ended.
  const match = results?.before ?? app.match;
  const [selected, setSelected] = useState<Picked | null>(null);
  const [panel, setPanel] = useState<'archive' | 'rival' | 'help' | null>(null);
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

  // While these battles play, get the next Rifts ready.
  const coming = results ? app.match : null;
  useEffect(() => {
    if (coming) void prepareRifts(coming.rifts.map((r) => ({ mutator: r.mutator, who: defenderSide(coming, r).units.map(nameOf) })));
  }, [coming]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  if (!match) return <Lobby app={app} />;
  const player = match.players[me]!;
  const rival = match.players[1 - me];
  const idleUnits = player.roster.filter((u) => !u.rift).length;
  // Until there are powerups to list, the side panel introduces the first Unit.
  const first = player.powers.length ? null : player.roster[0];
  const shown: Picked | null = selected ?? (first ? { key: '', unit: first, powers: [], foe: false, boost: 0 } : null);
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
  const inspect = (p: Picked) => { if (!wasDrag()) setSelected(selected?.key === p.key ? null : p); };
  const inspectOwn = (u: UnitSpec) => inspect({ key: `own:${nameOf(u)}`, unit: u, powers: player.powers, foe: false, boost: 0 });

  const finish = () => {
    if (stop) return;
    if (!confirming && idleUnits > 0) return setConfirming(true);
    setConfirming(false);
    setSelected(null);
    endCycle();
  };

  return (
    <main class={drag ? 'game dragging' : 'game'} hidden={hidden}>
      <header class="topbar">
        <button type="button" class="ghost" onClick={toMenu}>Menu</button>
        <p class="cycle"><strong>Cycle {match.cycle}</strong> of {FINAL_CYCLE}</p>
        <p class="score"><strong>{scores[me]!.vp}</strong> VP{rival && <span class="rival-score"> against {rival.name}'s <strong>{scores[1 - me]!.vp}</strong></span>}</p>
        {draftOpen && (
          <div class="views" role="group" aria-label="View">
            <button type="button" aria-pressed={!showDraft} onClick={() => setView({ cycle: match.cycle, name: 'rifts' })}>Rifts</button>
            <button type="button" aria-pressed={showDraft} onClick={openDraft}>{player.raceOffer ? 'Races' : 'Draft'}</button>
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
        <div class={`board${showDraft && player.raceOffer ? ' choosing' : ''}`}>
          {showDraft && (player.raceOffer ? <RaceChoice match={match} player={player} /> : <DraftView player={player} picked={selected?.key ?? null} onPick={inspectOwn} />)}
          {/* Always there, so that the Rifts are ready by the time they are looked at. */}
          <section class={results ? 'rifts battling' : 'rifts'} aria-label="Rifts" hidden={showDraft}>
            {match.rifts.map((rift, i) => (
              <RiftCard
                key={`${match.seed}${rift.id}`} rift={rift} at={i} match={match} me={me} drag={drag} locked={locked}
                battles={results?.records.filter((r) => r.riftId === rift.id) ?? null} seen={app.seen}
                picked={selected?.key ?? null} onGrab={start} onOwn={inspectOwn} onFoe={inspect}
              />
            ))}
            {player.roster.length > 0 && (
              <Campfire
                key={match.seed} units={player.roster} drag={drag} movable={(u) => !locked && !isGarrison(match, me, u)}
                picked={selected?.key ?? null} onGrab={start} onPick={inspectOwn}
              />
            )}
          </section>

          {!(showDraft && player.raceOffer) && <aside class="side">
            {shown ? (
              <section class={`panel unit-panel${selected ? '' : ' default'}`} aria-label={unitName(shown.unit)}>
                {selected && <button type="button" class="ghost close" aria-label="Close" onClick={() => setSelected(null)}>{'\u00d7'}</button>}
                <UnitDetails unit={shown.unit} powers={shown.powers} />
                {shown.boost > 0 && <p class="boost"><StatText text={`+${shown.boost}% health damage rate`} /></p>}
                {shown.foe && <PowerList powers={shown.powers.filter((id) => POWERS[id]?.kind === 'synergy')} />}
              </section>
            ) : player.powers.length > 0 && <section class="panel" aria-label="Your powerups"><PowerList powers={player.powers} /></section>}
          </aside>}
        </div>
      )}

      {drag && <DragGhost drag={drag} />}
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

function PowerList({ powers }: { powers: PowerId[] }) {
  if (!powers.length) return null;
  return (
    <ul class="owned">
      {powers.map((id) => POWERS[id]).map((p) => p && (
        <li key={p.id} class={`owned-${p.kind}`}><details name="powers"><summary><img class="emblem" src={stillOf(`power-${p.id}`)} alt="" width="34" height="34" />{p.name}</summary><p><StatText text={p.text} /></p></details></li>
      ))}
    </ul>
  );
}

function RiftCard({ rift, at, match, me, drag, locked, battles, seen, picked, onGrab, onOwn, onFoe }: {
  rift: Rift; match: Match; me: 0 | 1; drag: Drag | null; locked: boolean;
  /** Place on the board: 0 and 1 on top, 2 and 3 below. */
  at: number;
  /** This Rift's battles from the cycle that just ended, or null while planning. */
  battles: BattleRecord[] | null; seen: Set<string>;
  picked: string | null;
  onGrab: (e: PointerEvent, unit: Unit) => void; onOwn: (unit: UnitSpec) => void; onFoe: (p: Picked) => void;
}) {
  const mine = rift.holder === me;
  const theirs = rift.holder !== null && !mine;
  const defenders = defenderSide(match, rift);
  const moving = drag && drag.unit.rift !== rift.id ? drag.unit : null;
  const problem = moving ? assignProblem(match, me, moving, rift.id) : null;
  const hovered = !!moving && !problem && drag!.over === rift.id;
  const state = !moving ? '' : problem ? ' blocked' : hovered ? ' open over' : ' open';
  const boost = rift.holder === null ? guardianBoost(match, rift) : 0;
  // Battles in the same Rift play one after another; the last one stays up.
  const record = battles?.find((r) => !seen.has(r.id)) ?? battles?.[battles.length - 1] ?? null;

  // The player's own side is always on the left. A Unit held over the Rift already takes its place there.
  const party: Presence[] = match.players[me]!.roster
    .filter((u) => u.rift === rift.id || (hovered && u.id === moving!.id))
    .map((u) => ({ unit: u, own: u, side: 0, ghost: u.id === drag?.unit.id && (hovered || drag.over !== rift.id) }));
  const present = mine ? party : [...party, ...defenders.units.map((unit): Presence => ({ unit, side: 1 }))];
  const foe = (unit: UnitSpec) => `${rift.id}:${nameOf(unit)}`;
  const chosen = present.find((p) => picked === (p.own ? `own:${nameOf(p.unit)}` : foe(p.unit)));
  const keeper = mine ? 'Held by you' : theirs ? `Held by ${match.players[rift.holder!]!.name}` : rift.origin === 'veteran' ? 'Held by your veterans' : null;
  const [low, right] = [at > 1, at % 2 === 1];
  const closes = !battles && closingRift(match)?.id === rift.id;
  return (
    <article data-rift={rift.id} class={`rift tier-${rift.tier}${state}${mine ? ' mine' : theirs ? ' theirs' : ''}${battles && !record ? ' idle' : ''} ${low ? 'low' : 'high'} ${right ? 'right' : 'left'}`}>
      <div class="rift-inside">
      <div class="rift-view">
        <RiftStage
          rift={rift} present={present} record={record} me={me} locked={locked || mine} corner={{ left: right, top: low }} picked={chosen ? `${chosen.side}:${nameOf(chosen.unit)}` : null}
          finished={!!record && seen.has(record.id)} more={!!record && record !== battles![battles!.length - 1]} onDone={() => record && markSeen([record.id])}
          onGrab={onGrab} onPick={(p) => (p.own ? onOwn(p.unit) : onFoe({ key: foe(p.unit), unit: p.unit, powers: defenders.powers, foe: true, boost }))}
        />
        {record && <button type="button" class="rift-open" aria-label="Open the full battle" data-tip="Open the full battle" onClick={() => watch(record)} />}
        <div class="rift-marks">
          <span class="rift-tier">{rift.tier} VP{isContest(match) ? ' per cycle' : ''}</span>
          {!record && (keeper || boost > 0) && <span class="rift-note">{keeper}{boost > 0 && <StatText text={`+${boost}% health damage rate`} />}</span>}
          {closes && <span class="rift-note closing" data-tip="A stronger Rift takes its place next cycle. It still pays this cycle, then everyone in it goes home.">Closes after this cycle</span>}
          {problem && <span class="rift-problem">{problem}</span>}
        </div>
      </div>
      <Mutator id={rift.mutator} />
      </div>
    </article>
  );
}

// ---- Choices ------------------------------------------------------------------------

function RaceChoice({ match, player }: { match: Match; player: Player }) {
  // Nothing is final until enough races are chosen, so a first pick can still be taken back.
  const [chosen, setChosen] = useState<RaceId[]>([]);
  const choose = (race: RaceId) => {
    const next = chosen.includes(race) ? chosen.filter((r) => r !== race) : [...chosen, race];
    if (next.length < player.racePicks) return setChosen(next);
    setChosen([]);
    for (const r of next) if (!doAction({ a: 'race', race: r })) return;
  };
  return (
    <section class="choice race-grid" aria-label={match.cycle === 1 ? 'Choose two races' : 'Choose a race'}>
      {player.raceOffer!.map((option) => {
        const race = RACES[option.race];
        const picked = chosen.includes(option.race) || player.races.includes(option.race);
        const later = [...race.native.map((cls) => ({ race: option.race, cls })), ...player.discovered.filter((u) => u.race === option.race)]
          .filter((u) => !option.units.some((o) => o.cls === u.cls));
        const mods = [
          ...(['health', 'damage', 'rate'] as const).filter((k) => race.pct[k]).map((k) => `${race.pct[k]! > 0 ? '+' : ''}${race.pct[k]}% ${k}`),
          ...(['armor', 'size'] as const).filter((k) => race.flat[k]).map((k) => `${race.flat[k]! > 0 ? '+' : ''}${race.flat[k]} ${k}`),
        ];
        return (
          <button key={option.race} type="button" class="panel race" aria-pressed={picked} disabled={player.races.includes(option.race)} onClick={() => choose(option.race)}>
            <strong class="race-name">{race.name}</strong>
            <span class="race-units" data-tip={option.units.map(unitName).join(', ')}><Lineup units={option.units} /></span>
            {mods.length > 0 && <span class="mods"><StatText text={mods.join(', ')} /></span>}
            {race.trait && <span><strong>{race.trait.name}</strong> <StatText text={race.trait.text} /></span>}
            {option.powers.map((id) => <PowerCard key={id} id={id} />)}
            <span class="later">{later.map((u) => <span key={u.cls} data-tip={`${unitName(u)}, can be drafted later`}><Troop unit={u} /></span>)}</span>
          </button>
        );
      })}
    </section>
  );
}

function DraftView({ player, picked, onPick }: { player: Player; picked: string | null; onPick: (u: UnitSpec) => void }) {
  const draft = player.draft!;
  return (
    <section class="draft" aria-label="Draft">
      {!draft.unitTaken && (
        <div class="offers">
          {draft.units.map((u, index) => (
            <button key={specKey(u)} type="button" class="panel pick" onClick={() => doAction({ a: 'takeUnit', index })}><UnitDetails unit={u} powers={player.powers} standing /></button>
          ))}
          {!draft.rerolled && <button type="button" class="reroll" aria-label="Reroll Units" data-tip="See 3 other Units. You can reroll one row, once." onClick={() => doAction({ a: 'reroll', side: 'units' })}>Reroll</button>}
        </div>
      )}
      {!draft.powerTaken && (
        <div class="offers powers">
          {draft.powers.map((id, index) => <PowerCard key={id} id={id} onPick={() => doAction({ a: 'takePower', index })} />)}
          {!draft.rerolled && <button type="button" class="reroll" aria-label="Reroll powerups" data-tip="See 3 other powerups. You can reroll one row, once." onClick={() => doAction({ a: 'reroll', side: 'powers' })}>Reroll</button>}
        </div>
      )}
      <div class="company" role="group" aria-label="Your Units">
        {player.roster.map((u) => (
          <button key={u.id} type="button" aria-label={unitName(u)} data-tip={unitName(u)} aria-pressed={picked === `own:${nameOf(u)}`} onClick={() => onPick(u)}><Troop unit={u} /></button>
        ))}
      </div>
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
  const cycles = [...new Set(records.map((r) => r.cycle))].sort((a, b) => a - b);
  const [cycle, setCycle] = useState(cycles[cycles.length - 1]);
  return (
    <>
    {cycles.length > 1 && (
      <div class="views" role="group" aria-label="Cycle">
        {cycles.map((c) => <button key={c} type="button" aria-pressed={c === cycle} aria-label={`Cycle ${c}`} onClick={() => setCycle(c)}>{c}</button>)}
      </div>
    )}
    <ul class="battle-list">
      {records.filter((r) => r.cycle === cycle).map((r) => {
        const outcome = outcomeText(r, match, me);
        return (
          <li key={r.id} class={outcome.won ? 'won' : 'lost'}>
            {([0, 1] as const).map((side) => (
              <div key={side} class={`lineup lineup-${side}`}>
                <span>{sideName(match, r, side, me)}</span>
                <div>{r.input.sides[side].units.map((u) => <Troop key={specKey(u)} unit={u} size={64} />)}</div>
              </div>
            ))}
            <p><strong>{r.tier} VP</strong><br />{outcome.text}</p>
            <button type="button" onClick={() => watch(r)}>Watch again</button>
          </li>
        );
      })}
    </ul>
    </>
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
      <div class="curtain">{mine.roster.map((u) => <Troop key={u.id} unit={u} size={104} />)}</div>
      <button type="button" class="primary" onClick={toMenu}>Back to menu</button>
    </section>
  );
}

// ---- Rival and online ------------------------------------------------------------------------

function RivalModal({ rival, onClose }: { rival: Player; onClose: () => void }) {
  return (
    <Modal title={rival.name} onClose={onClose} wide>
      <h3>Units</h3>
      {rival.roster.length ? <div class="curtain">{rival.roster.map((u) => <figure key={u.id}><Troop unit={u} size={84} /><figcaption>{unitName(u)}</figcaption></figure>)}</div> : <p class="quiet">None yet.</p>}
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
