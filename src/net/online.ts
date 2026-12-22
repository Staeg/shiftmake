/**
 * Connects two browsers directly over WebRTC.
 *
 * PeerJS's free public broker introduces the players by room code. After that
 * the match data goes straight between them, so there is no server to run.
 */
import type { DataConnection, Peer as PeerType } from 'peerjs';
import type { Message, SessionData } from './session.ts';
import { Session } from './session.ts';
import type { BattleRecord } from '../engine/match.ts';

export type LinkState = 'connecting' | 'waiting' | 'connected' | 'reconnecting' | 'failed';

const PREFIX = 'shiftmake-1v1-';
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const RETRY_MS = 3000;

function randomText(length: number): string {
  return [...crypto.getRandomValues(new Uint8Array(length))].map((n) => LETTERS[n % LETTERS.length]).join('');
}

export function newRoom(name: string): SessionData {
  return { role: 0, code: randomText(6), name, base: null, actions: [], nonce: null };
}

export function joinRoom(code: string, name: string): SessionData {
  return { role: 1, code: code.trim().toUpperCase(), name, base: null, actions: [], nonce: null };
}

export function inviteLink(code: string): string {
  return `${location.origin}${location.pathname}#join=${code}`;
}

export class Online {
  readonly session: Session;
  state: LinkState = 'connecting';
  detail = '';
  private peer: PeerType | null = null;
  private link: DataConnection | null = null;
  private timer = 0;
  private closed = false;
  private readonly update: (records: BattleRecord[] | null) => void;

  constructor(data: SessionData, update: (records: BattleRecord[] | null) => void) {
    this.update = update;
    this.session = new Session(data, (m) => { if (this.link?.open) void this.link.send(m); }, update, () => randomText(24));
    void this.open();
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.peer?.destroy();
  }

  private set(state: LinkState, detail = ''): void {
    if (this.closed) return;
    this.state = state;
    this.detail = detail;
    this.update(null);
  }

  private retry(detail: string): void {
    if (this.closed) return;
    this.set(this.session.data.base ? 'reconnecting' : 'connecting', detail);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.open(), RETRY_MS);
  }

  private async open(): Promise<void> {
    // Loaded on demand: solo players never download the networking code.
    const { Peer } = await import('peerjs');
    if (this.closed) return;
    this.peer?.destroy();
    const { role, code } = this.session.data;
    const peer = role === 0 ? new Peer(PREFIX + code) : new Peer();
    this.peer = peer;
    peer.on('open', () => {
      if (role === 0) this.set(this.session.data.base ? 'reconnecting' : 'waiting');
      else this.use(peer.connect(PREFIX + code, { reliable: true }));
    });
    peer.on('connection', (link) => {
      if (this.link?.open) link.close();
      else this.use(link);
    });
    peer.on('disconnected', () => {
      // Lost the broker while still waiting: open the room again.
      if (peer === this.peer && !this.link?.open) this.retry('Reconnecting to the matchmaking service.');
    });
    peer.on('error', (error) => {
      if (peer !== this.peer) return;
      // The game itself no longer needs the broker once the players are linked.
      if (this.link?.open) return;
      if (error.type === 'browser-incompatible') return this.set('failed', 'This browser cannot make direct connections.');
      if (error.type === 'peer-unavailable') return this.retry('Room not found yet. Still trying.');
      if (error.type === 'unavailable-id') return this.retry('Reopening your room.');
      this.retry('Could not reach the matchmaking service. Still trying.');
    });
  }

  private use(link: DataConnection): void {
    this.link = link;
    // If the direct route never opens, a strict firewall is the likely cause.
    const giveUp = window.setTimeout(() => { if (!link.open && link === this.link) this.retry('No direct route to your rival yet. A strict network or VPN can block this.'); }, 15000);
    link.on('open', () => {
      clearTimeout(giveUp);
      this.set('connected');
      this.session.connected();
    });
    link.on('data', (data) => this.session.receive(data as Message));
    link.on('close', () => {
      if (link !== this.link) return;
      this.link = null;
      if (this.session.data.role === 0 && this.peer && !this.peer.disconnected) this.set('reconnecting', 'Your rival disconnected. Waiting for them to come back.');
      else this.retry('Lost the connection to your rival.');
    });
  }
}
