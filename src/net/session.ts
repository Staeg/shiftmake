/**
 * Online 1v1 rules, independent of how messages travel.
 *
 * Both browsers hold the whole match and simulate every battle themselves, so
 * they only exchange each cycle's Actions. Plans are swapped in two steps:
 * first a fingerprint of the plan, then the plan itself once both fingerprints
 * are in. Nobody can see the other plan before locking in their own.
 */
import { act, matchHash, newMatch, resolveCycle, type Action, type BattleRecord, type Match } from '../engine/match.ts';
import { hashString } from '../engine/rng.ts';

/** Goes up whenever two versions would compute different matches. */
export const PROTOCOL = 2;

export type Message =
  | { t: 'hello'; v: number; name: string; base: Match | null }
  | { t: 'start'; base: Match }
  | { t: 'commit'; cycle: number; state: number; seal: number }
  | { t: 'reveal'; cycle: number; nonce: string; actions: Action[] };

export interface SessionData {
  role: 0 | 1;
  code: string;
  name: string;
  /** The match as both players agreed it at the start of this cycle. */
  base: Match | null;
  /** My plan so far this cycle. */
  actions: Action[];
  nonce: string | null;
}

const seal = (nonce: string, actions: Action[]) => hashString(nonce + JSON.stringify(actions));
const progress = (m: Match) => m.cycle * 2 + (m.finished ? 1 : 0);

export class Session {
  data: SessionData;
  /** Set once the rival has locked in this cycle. */
  rivalSeal: number | null = null;
  error: string | null = null;
  private readonly send: (message: Message) => void;
  private readonly changed: (records: BattleRecord[] | null) => void;
  private readonly random: () => string;
  /** The rival's plan can arrive before we notice our own turn to reveal. */
  private rivalPlan: { nonce: string; actions: Action[] } | null = null;

  constructor(data: SessionData, send: (message: Message) => void, changed: (records: BattleRecord[] | null) => void, random: () => string) {
    this.data = data;
    this.send = send;
    this.changed = changed;
    this.random = random;
  }

  get submitted(): boolean {
    return this.data.nonce !== null;
  }

  /** The match with my own unsent plan applied. */
  get view(): Match | null {
    const { base, actions, role } = this.data;
    return base && actions.reduce((m, action) => act(m, role, action), base);
  }

  /** Call whenever a connection opens, including after a drop. */
  connected(): void {
    this.rivalSeal = null;
    this.rivalPlan = null;
    this.send({ t: 'hello', v: PROTOCOL, name: this.data.name, base: this.data.base });
  }

  plan(action: Action): void {
    if (this.submitted || !this.view) return;
    act(this.view, this.data.role, action); // Throws if it is not allowed.
    this.data.actions = [...this.data.actions, action];
    this.changed(null);
  }

  submit(): void {
    if (this.submitted || !this.data.base) return;
    this.data.nonce = this.random();
    this.sendCommit();
    this.maybeReveal();
    this.changed(null);
  }

  receive(message: Message): void {
    switch (message.t) {
      case 'hello': return this.onHello(message);
      case 'start': return this.adopt(message.base);
      case 'commit': {
        if (!this.data.base || message.cycle !== this.data.base.cycle) return;
        if (message.state !== matchHash(this.data.base)) return this.fail('The two games no longer match. Make sure you both have the latest version, then start a new match.');
        this.rivalSeal = message.seal;
        this.maybeReveal();
        this.finish();
        return this.changed(null);
      }
      case 'reveal': {
        if (!this.data.base || message.cycle !== this.data.base.cycle) return;
        this.rivalPlan = { nonce: message.nonce, actions: message.actions };
        return this.finish();
      }
    }
  }

  private onHello(message: Extract<Message, { t: 'hello' }>): void {
    if (message.v !== PROTOCOL) return this.fail('You and your rival are on different versions. Refresh both pages.');
    const mine = this.data.base;
    const theirs = message.base;
    if (mine && theirs && mine.seed !== theirs.seed) {
      // Different matches: the host decides.
      if (this.data.role === 0) this.send({ t: 'start', base: mine });
      return;
    }
    if (theirs && (!mine || progress(theirs) > progress(mine))) return this.adopt(theirs);
    if (mine) {
      // They are behind or level. Being behind, they adopt ours from our hello.
      if (this.submitted) this.sendCommit();
      return this.changed(null);
    }
    if (this.data.role === 0) {
      const base = newMatch('online', hashString(this.random()), [this.data.name, message.name]);
      this.data.base = base;
      this.send({ t: 'start', base });
      this.changed(null);
    }
  }

  private adopt(base: Match): void {
    this.data.base = base;
    this.data.actions = [];
    this.data.nonce = null;
    this.rivalSeal = null;
    this.rivalPlan = null;
    this.changed(null);
  }

  private sendCommit(): void {
    const { base, nonce, actions } = this.data;
    this.send({ t: 'commit', cycle: base!.cycle, state: matchHash(base!), seal: seal(nonce!, actions) });
  }

  private maybeReveal(): void {
    const { base, nonce, actions } = this.data;
    if (base && nonce && this.rivalSeal !== null) this.send({ t: 'reveal', cycle: base.cycle, nonce, actions });
  }

  private finish(): void {
    const { base, nonce, actions, role } = this.data;
    if (!base || !nonce || !this.rivalPlan || this.rivalSeal === null) return;
    if (seal(this.rivalPlan.nonce, this.rivalPlan.actions) !== this.rivalSeal) return this.fail('Your rival sent a different plan from the one they locked in.');
    const plans = role === 0 ? [actions, this.rivalPlan.actions] : [this.rivalPlan.actions, actions];
    try {
      const planned = plans.reduce((match, plan, who) => plan.reduce((m, action) => act(m, who, action), match), base);
      const { match, records } = resolveCycle(planned);
      this.adopt(match);
      this.changed(records);
    } catch {
      this.fail('Your rival sent a plan that breaks the rules.');
    }
  }

  private fail(message: string): void {
    this.error = message;
    this.changed(null);
  }
}
