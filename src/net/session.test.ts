import { describe, expect, it } from 'vitest';
import { matchHash } from '../engine/match.ts';
import { Session, type Message, type SessionData } from './session.ts';

/** Two sessions joined by queues, so message order can be controlled. */
function pair() {
  let n = 0;
  const queue: [number, string][] = [];
  const cycles = [0, 0];
  const make = (role: 0 | 1, data?: SessionData) =>
    new Session(
      data ?? { role, code: 'TEST', name: `P${role}`, base: null, actions: [], nonce: null },
      (m) => queue.push([1 - role, JSON.stringify(m)]),
      (records) => { if (records) cycles[role]!++; },
      () => `nonce-${n++}`,
    );
  const s = [make(0), make(1)];
  const flush = () => {
    while (queue.length) {
      const [to, text] = queue.shift()!;
      s[to]!.receive(JSON.parse(text) as Message);
    }
  };
  return { s, flush, queue, cycles, make };
}

function open(session: Session): void {
  const who = session.data.role;
  while (session.view!.players[who]!.raceOffer) {
    const player = session.view!.players[who]!;
    session.plan({ a: 'race', race: player.raceOffer!.find((o) => !player.races.includes(o.race))!.race });
  }
  const view = session.view!;
  session.plan({ a: 'assign', unit: view.players[who]!.roster[0]!.id, rift: view.rifts[0]!.id });
}

describe('online session', () => {
  it('starts, plays a full match and stays in agreement', () => {
    const { s, flush, cycles } = pair();
    s.forEach((x) => x.connected());
    flush();
    for (let i = 0; i < 10; i++) {
      for (const x of s) {
        if (x.view!.players[x.data.role]!.raceOffer) try { open(x); } catch { /* the Unit may be holding a Rift */ }
      }
      s[i % 2]!.submit();
      flush();
      expect(s[0]!.data.base!.cycle).toBe(i + 1);
      s[1 - (i % 2)]!.submit();
      flush();
      expect(s.map((x) => x.error)).toEqual([null, null]);
      expect(matchHash(s[0]!.data.base!)).toBe(matchHash(s[1]!.data.base!));
    }
    expect(cycles).toEqual([10, 10]);
    expect(s[0]!.data.base!.finished).toBe(true);
  });

  it('never reveals a plan before the rival has locked in', () => {
    const { s, flush, queue } = pair();
    s.forEach((x) => x.connected());
    flush();
    open(s[0]!);
    s[0]!.submit();
    expect(queue.map(([, m]) => (JSON.parse(m) as Message).t)).toEqual(['commit']);
    expect(queue[0]![1]).not.toContain('assign');
  });

  it('recovers when one player drops after locking in, or misses the result', () => {
    const { s, flush, queue, make } = pair();
    s.forEach((x) => x.connected());
    flush();
    s.forEach(open);
    s[0]!.submit();
    flush();
    // Player 0 reloads the page.
    s[0] = make(0, JSON.parse(JSON.stringify(s[0]!.data)) as SessionData);
    s.forEach((x) => x.connected());
    flush();
    s[1]!.submit();
    flush();
    expect(s.map((x) => x.data.base!.cycle)).toEqual([2, 2]);

    // Player 1 never receives the last reveal, then reconnects.
    s.forEach((x) => x.submit());
    while (queue.length) {
      const [to, text] = queue.shift()!;
      const m = JSON.parse(text) as Message;
      if (to === 1 && m.t === 'reveal') continue;
      s[to]!.receive(m);
    }
    expect(s.map((x) => x.data.base!.cycle)).toEqual([3, 2]);
    s.forEach((x) => x.connected());
    flush();
    expect(s.map((x) => x.data.base!.cycle)).toEqual([3, 3]);
    expect(matchHash(s[0]!.data.base!)).toBe(matchHash(s[1]!.data.base!));
  });

  it('rejects a plan that differs from the locked one', () => {
    const { s, flush, queue } = pair();
    s.forEach((x) => x.connected());
    flush();
    s.forEach(open);
    s.forEach((x) => x.submit());
    while (queue.length) {
      const [to, text] = queue.shift()!;
      const m = JSON.parse(text) as Message;
      if (to === 0 && m.t === 'reveal') m.actions = [];
      s[to]!.receive(m);
    }
    expect(s[0]!.error).toMatch(/different plan/);
  });
});
