/**
 * The campaign layer: cycles, Rifts, drafts and assignment.
 *
 * One Match type covers every mode. Campaign and Ladder have one player and
 * fresh Rifts each cycle. Contest has two players and Rifts that stay open
 * and pay out every cycle to whoever holds them.
 *
 * All changes go through `act` (one player's planning) and `resolveCycle`.
 * Both are deterministic, so online play only has to exchange Actions.
 */
import { replay, simulate, type BattleInput, type BattleResult, type SideInput, type SideIndex } from './battle.ts';
import { CLASS_IDS, MUTATOR_IDS, RACES, RACE_IDS, specKey, type MutatorId, type RaceId, type UnitSpec } from './content.ts';
import { POWER_LIST, POWERS, type PowerId } from './powers.ts';
import { Rng, hashString, seedFrom } from './rng.ts';

export const FINAL_CYCLE = 10;
export const DRAFT_COST = 2;
export const ESSENCE_PER_CYCLE = 2;
/** Cycles that start with choosing a new race, and what comes with it. */
export const RACE_UNLOCKS: Record<number, { powers: number; units: number }> = {
  3: { powers: 1, units: 2 },
  7: { powers: 2, units: 3 },
};

export type Mode = 'campaign' | 'ladder' | 'contest' | 'online';

export interface Unit extends UnitSpec {
  id: string;
  /** Rift this Unit is assigned to, or is holding. */
  rift: string | null;
}

export interface Rift {
  id: string;
  tier: number;
  mutator: MutatorId;
  guardians: UnitSpec[];
  guardianPowers: PowerId[];
  /** Whose party guards it: past players' in Ladder. */
  origin: 'wild' | 'veteran';
  /** Contest only: the player whose party holds this Rift. */
  holder: SideIndex | null;
}

export interface RaceOption {
  race: RaceId;
  units: UnitSpec[];
  powers: PowerId[];
}

export interface Draft {
  units: UnitSpec[];
  powers: PowerId[];
  unitTaken: boolean;
  powerTaken: boolean;
  rerolled: boolean;
}

export interface Player {
  name: string;
  vp: number;
  essence: number;
  races: RaceId[];
  roster: Unit[];
  powers: PowerId[];
  /** Unusual combinations beaten in Rifts. Draftable once their race is unlocked. */
  discovered: UnitSpec[];
  raceOffer: RaceOption[] | null;
  /** Races still to choose from the current offer. */
  racePicks: number;
  draft: Draft | null;
  rolls: number;
}

export interface BattleRecord {
  id: string;
  cycle: number;
  riftId: string;
  tier: number;
  input: BattleInput;
  result: BattleResult;
  /** Who fought on each side. null is the Rift's Guardians. */
  players: [SideIndex, SideIndex | null];
  vp: number;
}

export interface Match {
  version: 1;
  mode: Mode;
  seed: number;
  cycle: number;
  finished: boolean;
  players: Player[];
  rifts: Rift[];
  archive: BattleRecord[];
}

export type Action =
  | { a: 'race'; race: RaceId }
  | { a: 'draft' }
  | { a: 'reroll'; side: 'units' | 'powers' }
  | { a: 'takeUnit'; index: number }
  | { a: 'takePower'; index: number }
  | { a: 'assign'; unit: string; rift: string | null };

const CAMPAIGN_TIERS = [[2, 1, 1, 1], [2, 2, 1, 1], [3, 2, 1, 1], [3, 2, 2, 1], [3, 3, 2, 1]];
/** What opens in a contest, and when. From cycle 2 on, each new Rift takes the place of the weakest. */
const CONTEST_TIERS: Record<number, number[]> = { 1: [1, 1, 1, 1], 3: [2], 5: [3], 7: [4] };
/** Every mode has exactly this many Rifts, always. */
export const RIFTS = 4;

/** A party of past winners waiting in a Ladder Rift. */
export interface Veteran {
  cycle: number;
  tier: number;
  units: UnitSpec[];
  powers: PowerId[];
}

// ---- Creation -------------------------------------------------------------

export function newMatch(mode: Mode, seed: number, names: string[], veterans: Veteran[] = []): Match {
  const match: Match = {
    version: 1, mode, seed, cycle: 1, finished: false, archive: [],
    players: names.map((name) => ({
      name, vp: 0, essence: ESSENCE_PER_CYCLE, races: [], roster: [], powers: [], discovered: [],
      raceOffer: null, racePicks: 2, draft: null, rolls: 0,
    })),
    rifts: [],
  };
  match.rifts = makeRifts(match, veterans);
  match.players.forEach((player, i) => {
    const rng = new Rng(seedFrom(seed, 'opening', i));
    const races = rng.shuffle(RACE_IDS).slice(0, 4);
    const used = new Set<string>();
    player.raceOffer = races.map((race) => {
      const cls = rng.pick(RACES[race].native.filter((c) => !used.has(c)))!;
      used.add(cls);
      return { race, units: [{ race, cls }], powers: [] };
    });
  });
  return match;
}

export function isContest(match: Match): boolean {
  return match.mode === 'contest' || match.mode === 'online';
}

/** Random Guardians. They obey the same rule as players: no shared race or class. */
export function rollGuardians(rng: Rng, count: number): UnitSpec[] {
  const races = rng.shuffle(RACE_IDS).slice(0, count);
  const classes = rng.shuffle(CLASS_IDS).slice(0, count);
  return races.map((race, i) => ({ race, cls: classes[i]! }));
}

function makeRifts(match: Match, veterans: Veteran[]): Rift[] {
  const tiers = isContest(match) ? CONTEST_TIERS[match.cycle] ?? [] : CAMPAIGN_TIERS[match.cycle - 1] ?? [4, 3, 2, 1];
  const rng = new Rng(seedFrom(match.seed, 'rifts', match.cycle));
  // Deal mutators from a shuffled deck, so Rifts in a cycle rarely share one.
  const deck = rng.shuffle(MUTATOR_IDS);
  const pool = [...veterans];
  return tiers.map((tier, i) => {
    const rift: Rift = {
      id: `c${match.cycle}r${i + 1}`, tier, mutator: deck[i % deck.length]!,
      guardians: rollGuardians(rng, tier), guardianPowers: [], origin: 'wild', holder: null,
    };
    if (match.mode === 'ladder') {
      const fits = pool.filter((v) => v.tier === tier && Math.abs(v.cycle - match.cycle) <= 1);
      const veteran = rng.pick(fits);
      if (veteran) {
        // The same party may have won several times: it still guards one Rift at a time.
        const party = veteran.units.map(specKey).sort().join();
        for (let i = pool.length - 1; i >= 0; i--) if (pool[i]!.units.map(specKey).sort().join() === party) pool.splice(i, 1);
        rift.guardians = veteran.units;
        rift.guardianPowers = veteran.powers.filter((id) => POWERS[id]);
        rift.origin = 'veteran';
      }
    }
    return rift;
  });
}

/** The Rift that gives way when a stronger one opens: the weakest, and of those the first on the board. */
function weakest(rifts: Rift[]): Rift {
  return rifts.reduce((low, r) => (r.tier < low.tier ? r : low));
}

/** Contest: the Rift that closes at the end of this cycle, if any. Known in advance, so that both players can plan for it. */
export function closingRift(match: Match): Rift | null {
  return isContest(match) && !match.finished && CONTEST_TIERS[match.cycle + 1] ? weakest(match.rifts) : null;
}

/** Everyone in this Rift goes home. */
function release(match: Match, rift: Rift): void {
  for (const player of match.players) for (const u of player.roster) if (u.rift === rift.id) u.rift = null;
}

/** Contest: puts a new Rift where the weakest one was. */
function supplant(match: Match, fresh: Rift): Rift {
  const old = weakest(match.rifts);
  release(match, old);
  match.rifts[match.rifts.indexOf(old)] = fresh;
  return old;
}

/** Brings a contest saved under the old rules, with 3 to 6 Rifts, to exactly four. */
export function withFourRifts(match: Match): Match {
  if (match.finished || match.rifts.length === RIFTS) return match;
  const next = structuredClone(match);
  while (next.rifts.length > RIFTS) {
    const old = weakest(next.rifts);
    release(next, old);
    next.rifts.splice(next.rifts.indexOf(old), 1);
  }
  const spare = makeRifts({ ...next, cycle: 1 }, []);
  for (const rift of spare) if (next.rifts.length < RIFTS && !next.rifts.some((r) => r.id === rift.id)) next.rifts.push(rift);
  return next;
}

/** Guardians of high-tier Rifts are stronger, and all wild ones grow a little each cycle. */
export function guardianBoost(match: Pick<Match, 'cycle'>, rift: Rift): number {
  if (rift.origin === 'veteran') return 0;
  return (rift.tier === 4 ? 20 : 0) + GROWTH_PER_CYCLE * (match.cycle - 1);
}
const GROWTH_PER_CYCLE = 3;

// ---- Rules ----------------------------------------------------------------

/** The game's central constraint: a party never repeats a race or a class. */
export function clashes(a: UnitSpec, b: UnitSpec): 'race' | 'class' | null {
  if (a.race === b.race) return 'race';
  return a.cls === b.cls ? 'class' : null;
}

export function partyOf(player: Player, riftId: string): Unit[] {
  return player.roster.filter((u) => u.rift === riftId);
}

/** Contest: this Unit is holding a Rift and cannot leave. */
export function isGarrison(match: Match, who: number, unit: Unit): boolean {
  return !!unit.rift && match.rifts.some((r) => r.id === unit.rift && r.holder === who);
}

/** Why this Unit cannot join this Rift, or null if it can. */
export function assignProblem(match: Match, who: number, unit: Unit, riftId: string): string | null {
  const rift = match.rifts.find((r) => r.id === riftId);
  if (!rift) return 'That Rift has closed.';
  if (isGarrison(match, who, unit)) return 'This Unit is holding a Rift.';
  if (rift.holder === who) return 'You already hold this Rift.';
  for (const ally of partyOf(match.players[who]!, riftId)) {
    if (ally.id === unit.id) continue;
    const clash = clashes(unit, ally);
    if (clash) return `Another ${clash === 'race' ? RACES[unit.race].adjective : 'Unit of this class'} is already in this party.`;
  }
  return null;
}

// ---- Offers ----------------------------------------------------------------

function draftableUnits(match: Match, player: Player): UnitSpec[] {
  const owned = new Set(player.roster.map(specKey));
  const slots = Math.max(1, match.rifts.length);
  const count = (test: (u: UnitSpec) => boolean) => player.roster.filter(test).length;
  const all: UnitSpec[] = [
    ...player.races.flatMap((race) => RACES[race].native.map((cls) => ({ race, cls }))),
    ...player.discovered.filter((u) => player.races.includes(u.race)),
  ];
  const seen = new Set<string>();
  return all.filter((u) => {
    const key = specKey(u);
    if (owned.has(key) || seen.has(key)) return false;
    seen.add(key);
    // A Unit that could never be deployed alongside the rest would be a wasted pick.
    return count((r) => r.race === u.race) < slots && count((r) => r.cls === u.cls) < slots;
  });
}

function draftablePowers(player: Player, kind: 'race' | 'class' | 'synergy', except: PowerId[]): PowerId[] {
  const classes = new Set(player.roster.map((u) => u.cls));
  return POWER_LIST.filter((p) => {
    if (p.kind !== kind || player.powers.includes(p.id) || except.includes(p.id)) return false;
    if (kind === 'race') return player.races.includes(p.for as RaceId);
    return kind === 'class' ? classes.has(p.for as never) : true;
  }).map((p) => p.id);
}

function rollUnits(match: Match, player: Player, rng: Rng, except: UnitSpec[]): UnitSpec[] {
  const pool = draftableUnits(match, player);
  const hidden = new Set(except.map(specKey));
  const fresh = pool.filter((u) => !hidden.has(specKey(u)));
  return rng.shuffle(fresh.length >= 3 || !except.length ? fresh : pool).slice(0, 3);
}

/** One powerup of each kind: race, class and synergy. */
function rollPowers(player: Player, rng: Rng, except: PowerId[]): PowerId[] {
  return (['race', 'class', 'synergy'] as const).flatMap((kind) => {
    const fresh = draftablePowers(player, kind, except);
    const id = rng.pick(fresh.length ? fresh : draftablePowers(player, kind, []));
    return id ? [id] : [];
  });
}

function rollRaceOffer(match: Match, player: Player, who: number): RaceOption[] {
  const { powers, units } = RACE_UNLOCKS[match.cycle]!;
  const rng = new Rng(seedFrom(match.seed, 'race', match.cycle, who));
  return rng.shuffle(RACE_IDS.filter((r) => !player.races.includes(r))).slice(0, 3).map((race) => ({
    race,
    units: rng.shuffle([
      ...RACES[race].native.map((cls) => ({ race, cls })),
      ...player.discovered.filter((u) => u.race === race),
    ]).slice(0, units),
    powers: rng.shuffle(POWER_LIST.filter((p) => p.kind === 'race' && p.for === race)).slice(0, powers).map((p) => p.id),
  }));
}

// ---- Player actions ----------------------------------------------------------

/** Apply one planning action. Returns a new Match; throws if the action is not allowed. */
export function act(match: Match, who: number, action: Action): Match {
  const next = structuredClone(match);
  const player = next.players[who];
  if (!player || next.finished) throw new Error('This match is over.');

  const rng = () => new Rng(seedFrom(next.seed, 'draft', who, player.rolls++));
  const recruit = (spec: UnitSpec) => {
    if (player.roster.some((u) => specKey(u) === specKey(spec))) return;
    player.roster.push({ race: spec.race, cls: spec.cls, id: `${who}-${specKey(spec)}`, rift: null });
  };

  switch (action.a) {
    case 'race': {
      const option = player.raceOffer?.find((o) => o.race === action.race);
      if (!option || player.races.includes(option.race)) throw new Error('That race is not on offer.');
      player.races.push(option.race);
      option.units.forEach(recruit);
      player.powers.push(...option.powers.filter((id) => !player.powers.includes(id)));
      player.racePicks--;
      if (player.racePicks <= 0) player.raceOffer = null;
      break;
    }
    case 'draft': {
      if (player.raceOffer) throw new Error('Choose a race first.');
      if (player.draft) throw new Error('Finish the current draft first.');
      if (player.essence < DRAFT_COST) throw new Error('Not enough Essence.');
      const roll = rng();
      const units = rollUnits(next, player, roll, []);
      const powers = rollPowers(player, roll, []);
      if (!units.length && !powers.length) throw new Error('Nothing left to draft.');
      player.essence -= DRAFT_COST;
      player.draft = { units, powers, unitTaken: !units.length, powerTaken: !powers.length, rerolled: false };
      break;
    }
    case 'reroll': {
      const draft = player.draft;
      if (!draft || draft.rerolled) throw new Error('No reroll available.');
      if (action.side === 'units' ? draft.unitTaken : draft.powerTaken) throw new Error('You already chose from this side.');
      if (action.side === 'units') draft.units = rollUnits(next, player, rng(), draft.units);
      else draft.powers = rollPowers(player, rng(), draft.powers);
      draft.rerolled = true;
      break;
    }
    case 'takeUnit': {
      const spec = player.draft?.units[action.index];
      if (!spec || player.draft!.unitTaken) throw new Error('That Unit is not on offer.');
      recruit(spec);
      player.draft!.unitTaken = true;
      break;
    }
    case 'takePower': {
      const id = player.draft?.powers[action.index];
      if (!id || player.draft!.powerTaken) throw new Error('That powerup is not on offer.');
      player.powers.push(id);
      player.draft!.powerTaken = true;
      break;
    }
    case 'assign': {
      const unit = player.roster.find((u) => u.id === action.unit);
      if (!unit) throw new Error('No such Unit.');
      if (isGarrison(next, who, unit)) throw new Error('This Unit is holding a Rift.');
      if (action.rift) {
        const problem = assignProblem(next, who, unit, action.rift);
        if (problem) throw new Error(problem);
      }
      unit.rift = action.rift;
      break;
    }
  }
  if (player.draft?.unitTaken && player.draft.powerTaken) player.draft = null;
  return next;
}

/** Something that must be settled before this player can end the cycle. */
export function blocker(match: Match, who: number): string | null {
  const player = match.players[who]!;
  if (player.raceOffer) return 'Choose a race first.';
  if (player.draft) return 'Finish your draft first.';
  if (canDraft(match, who)) return 'Draft first.';
  return null;
}

/** Can this player open a draft now? */
export function canDraft(match: Match, who: number): boolean {
  const player = match.players[who]!;
  if (match.finished || player.raceOffer || player.draft || player.essence < DRAFT_COST) return false;
  return draftableUnits(match, player).length > 0 || (['race', 'class', 'synergy'] as const).some((kind) => draftablePowers(player, kind, []).length > 0);
}

// ---- Resolution --------------------------------------------------------------

export function partySide(player: Player, units: UnitSpec[]): SideInput {
  return { units: units.map(({ race, cls }) => ({ race, cls })), powers: player.powers, boost: 0 };
}

export function guardianSide(match: Match, rift: Rift): SideInput {
  return { units: rift.guardians, powers: rift.guardianPowers, boost: guardianBoost(match, rift) };
}

/** Whoever currently defends this Rift against `who`. */
export function defenderSide(match: Match, rift: Rift): SideInput {
  if (rift.holder === null) return guardianSide(match, rift);
  const holder = match.players[rift.holder]!;
  return partySide(holder, partyOf(holder, rift.id));
}

/** Resolve every battle, pay out, and set up the next cycle. `closed` is the contest Rifts that gave way, as they ended. */
export function resolveCycle(match: Match, veterans: Veteran[] = []): { match: Match; records: BattleRecord[]; closed: Rift[] } {
  const next = structuredClone(match);
  const records: BattleRecord[] = [];
  const contest = isContest(next);

  const fight = (rift: Rift, attacker: SideIndex, defender: SideIndex | null, sides: [SideInput, SideInput]): boolean => {
    const input: BattleInput = {
      seed: seedFrom(next.seed, 'battle', next.cycle, rift.id, attacker, defender ?? 'wild'),
      mutator: rift.mutator, sides,
    };
    const result = simulate(input);
    const won = result.winner === 0;
    records.push({
      id: `${rift.id}-${next.cycle}-${attacker}-${defender ?? 'wild'}`, cycle: next.cycle, riftId: rift.id, tier: rift.tier,
      input, result, players: [attacker, defender], vp: won && !contest ? rift.tier : 0,
    });
    return won;
  };

  for (const rift of next.rifts) {
    // Read before anything changes hands.
    const parties = next.players.map((p) => partyOf(p, rift.id));
    const attackers = ([0, 1] as const).filter((who) => parties[who]?.length && rift.holder !== who);
    if (!attackers.length) continue;

    if (rift.holder !== null) {
      const attacker = attackers[0]!;
      const holder = rift.holder;
      const won = fight(rift, attacker, holder, [
        partySide(next.players[attacker]!, parties[attacker]!),
        partySide(next.players[holder]!, parties[holder]!),
      ]);
      if (won) rift.holder = attacker;
      for (const u of won ? parties[holder]! : parties[attacker]!) u.rift = null;
      continue;
    }

    const winners = attackers.filter((who) => {
      const won = fight(rift, who, null, [partySide(next.players[who]!, parties[who]!), guardianSide(next, rift)]);
      if (won) discover(next.players[who]!, rift.guardians);
      return won;
    });
    let owner: SideIndex | null = winners.length === 1 ? winners[0]! : null;
    if (winners.length === 2) {
      // Both beat the Guardians: the parties meet inside the Rift.
      const won = fight(rift, 0, 1, [partySide(next.players[0]!, parties[0]!), partySide(next.players[1]!, parties[1]!)]);
      const drawn = records[records.length - 1]!.result.winner === null;
      owner = drawn ? null : won ? 0 : 1;
    }
    if (contest) {
      rift.holder = owner;
      for (const who of attackers) if (who !== owner) for (const u of parties[who]!) u.rift = null;
    } else {
      if (owner !== null) next.players[owner]!.vp += rift.tier;
      for (const u of parties[0]!) u.rift = null;
    }
  }

  if (contest) for (const rift of next.rifts) if (rift.holder !== null) next.players[rift.holder]!.vp += rift.tier;
  next.archive = [...records, ...next.archive].slice(0, 60);

  if (next.cycle >= FINAL_CYCLE) {
    next.finished = true;
    return { match: next, records, closed: [] };
  }
  next.cycle++;
  const fresh = makeRifts(next, veterans);
  const closed = contest ? fresh.map((rift) => supplant(next, rift)) : [];
  if (!contest) next.rifts = fresh;
  next.players.forEach((player, who) => {
    player.essence += ESSENCE_PER_CYCLE;
    player.draft = null;
    if (RACE_UNLOCKS[next.cycle]) {
      player.raceOffer = rollRaceOffer(next, player, who);
      player.racePicks = 1;
    }
  });
  return { match: next, records, closed };
}

function discover(player: Player, guardians: UnitSpec[]): void {
  const known = new Set(player.discovered.map(specKey));
  for (const spec of guardians) {
    if (RACES[spec.race].native.includes(spec.cls) || known.has(specKey(spec))) continue;
    player.discovered.push({ race: spec.race, cls: spec.cls });
  }
}

/** Winning parties from this cycle, ready to become Ladder Guardians. */
export function veteransFrom(match: Match, records: BattleRecord[]): Veteran[] {
  return records
    .filter((r) => r.result.winner === 0 && r.players[1] === null)
    .map((r) => ({ cycle: r.cycle, tier: r.tier, units: r.input.sides[0].units, powers: match.players[r.players[0]]!.powers }));
}

/** Compact fingerprint, used to check that two online players agree. */
export function matchHash(match: Match): number {
  return hashString(JSON.stringify(match));
}

export { replay };
