// Комната: места, игроки, боты и партия. Сервер — единственный, кто знает все карты;
// каждому игроку отправляется только его вид стола (viewFor).

import { randomBytes } from 'node:crypto';
import { type GameConfig, type GameState, type Mode, MODES, RuleError, applyAction, createGame, sideOf, viewFor } from '../engine';
import { autoMove } from '../shared/autoplay';
import { BOT_NAMES, type ClientMove, type RoomInfo, type ServerMsg } from '../shared/protocol';

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as NodeJS.Timeout) };

interface Member {
  id: string;
  token: string;
  name: string;
  seat: number | null;
  send: ((m: ServerMsg) => void) | null; // null — отключился
  /** Аккаунт игрока (если вошёл). */
  userId?: number;
}

export type GameOverHook = (
  mode: Mode,
  players: { userId: number; side: number; won: boolean; goat: boolean; penalties: number }[],
) => Promise<Map<number, number>>;

/** Пауза перед следующей раздачей, когда все нажали «Готов». */
const NEXT_ROUND_PAUSE = 400;

const newId = () => randomBytes(9).toString('base64url');

export class Room {
  readonly members = new Map<string, Member>();
  private bots: boolean[];
  game: GameState | null = null;
  private ready: boolean[];
  hostId = '';
  private timer: unknown = null;
  /** Когда в комнате последний раз кто-то был (для уборки пустых комнат). */
  lastActive = Date.now();
  /** Записать итог партии (статистика, рейтинг). */
  onGameOver: GameOverHook | null = null;
  /** Аккаунты по местам на начало партии: ушедший игрок всё равно получает результат. */
  private participants: (number | null)[] = [];
  private ratingChanges: (number | null)[] = [];
  private recorded = false;

  constructor(
    readonly code: string,
    readonly config: GameConfig,
    private timers: Timers = realTimers,
  ) {
    const n = MODES[config.mode].seats;
    this.bots = new Array(n).fill(false);
    this.ready = new Array(n).fill(false);
  }

  get seatCount(): number {
    return MODES[this.config.mode].seats;
  }

  // ───────────── люди ─────────────

  /** Вход в комнату; с токеном — возвращение на своё место после обрыва связи. */
  join(name: string, token: string | undefined, send: (m: ServerMsg) => void, userId?: number): Member {
    let m = token ? [...this.members.values()].find((x) => x.token === token) : undefined;
    if (m) {
      m.send = send;
      if (name) m.name = name;
      if (userId !== undefined && m.userId === undefined && !this.game) m.userId = userId;
    } else {
      // один аккаунт — одно место в комнате
      if (userId !== undefined && [...this.members.values()].some((x) => x.userId === userId && x.send)) {
        throw new RuleError('Вы уже в этой комнате с другого устройства');
      }
      m = { id: newId(), token: newId(), name, seat: null, send, userId };
      this.members.set(m.id, m);
      if (!this.hostId) this.hostId = m.id;
      // садим на первое свободное место, если партия ещё не началась
      const free = this.freeSeat();
      if (!this.game && free !== null) m.seat = free;
    }
    this.lastActive = Date.now();
    this.broadcast();
    this.schedule();
    return m;
  }

  disconnect(id: string): void {
    const m = this.members.get(id);
    if (!m) return;
    m.send = null;
    this.lastActive = Date.now();
    if (!this.game) {
      // в лобби — освобождаем место
      this.members.delete(id);
      if (this.hostId === id) this.hostId = this.firstConnected()?.id ?? '';
    } else if (this.hostId === id) {
      this.hostId = this.firstConnected()?.id ?? id;
    }
    this.broadcast();
    this.schedule();
  }

  leave(id: string): void {
    const m = this.members.get(id);
    if (!m) return;
    m.send = null;
    if (this.game && m.seat !== null) {
      // ушёл во время партии — за него доиграет бот
      this.bots[m.seat] = true;
    }
    this.members.delete(id);
    if (this.hostId === id) this.hostId = this.firstConnected()?.id ?? '';
    this.broadcast();
    this.schedule();
  }

  get connectedCount(): number {
    return [...this.members.values()].filter((m) => m.send).length;
  }

  // ───────────── лобби ─────────────

  sit(id: string, seat: number): void {
    const m = this.need(id);
    if (this.game) throw new RuleError('Партия уже идёт');
    if (seat < 0 || seat >= this.seatCount) throw new RuleError('Нет такого места');
    if (this.occupant(seat) || this.bots[seat]) throw new RuleError('Место занято');
    m.seat = seat;
    this.broadcast();
  }

  setBot(id: string, seat: number, on: boolean): void {
    this.needHost(id);
    if (this.game) throw new RuleError('Партия уже идёт');
    if (seat < 0 || seat >= this.seatCount) throw new RuleError('Нет такого места');
    if (on && this.occupant(seat)) throw new RuleError('Место занято');
    this.bots[seat] = on;
    this.broadcast();
  }

  start(id: string): void {
    this.needHost(id);
    if (this.game && this.game.phase !== 'gameOver') throw new RuleError('Партия уже идёт');
    for (let s = 0; s < this.seatCount; s++) {
      if (!this.occupant(s) && !this.bots[s]) throw new RuleError('Не все места заняты — посадите бота');
    }
    this.game = createGame(this.config, { seed: Date.now() });
    this.ready.fill(false);
    this.participants = Array.from({ length: this.seatCount }, (_, s) => (this.bots[s] ? null : this.occupant(s)?.userId ?? null));
    this.ratingChanges = new Array(this.seatCount).fill(null);
    this.recorded = false;
    this.broadcast();
    this.schedule();
  }

  // ───────────── игра ─────────────

  move(id: string, move: ClientMove): void {
    const m = this.need(id);
    if (!this.game || m.seat === null) throw new RuleError('Вы не играете за этим столом');
    this.apply({ ...move, player: m.seat } as never);
  }

  markReady(id: string): void {
    const m = this.need(id);
    // повторное «Готов» ничего не меняет (иначе каждый раз откладывало бы следующую раздачу)
    if (!this.game || this.game.phase !== 'roundOver' || m.seat === null || this.ready[m.seat]) return;
    this.ready[m.seat] = true;
    this.broadcast();
    this.schedule();
  }

  private apply(action: Parameters<typeof applyAction>[1]): void {
    this.game = applyAction(this.game!, action);
    if (this.game.phase === 'roundOver') this.ready.fill(false);
    if (this.game.phase === 'gameOver') this.record();
    this.broadcast();
    this.schedule();
  }

  /** Ход ботов, отключившихся игроков и переход к следующей раздаче. */
  private schedule(): void {
    if (this.timer !== null) this.timers.clear(this.timer);
    this.timer = null;
    const g = this.game;
    if (!g) return;

    if (g.phase === 'roundOver') {
      const waiting = this.humanSeats().filter((s) => this.isConnected(s) && !this.ready[s]);
      if (waiting.length === 0) {
        this.timer = this.timers.set(() => this.apply({ type: 'nextRound' }), NEXT_ROUND_PAUSE);
      }
      return;
    }

    const turn = g.round.turn;
    const byBot = this.bots[turn] || !this.isConnected(turn);
    const auto = autoMove(g, byBot);
    if (!auto) return;
    const before = g;
    this.timer = this.timers.set(() => {
      this.timer = null;
      if (this.game === before) this.apply(auto.action);
    }, auto.delay);
  }

  /** Итог партии — в статистику игроков с аккаунтами. */
  private record(): void {
    const g = this.game!;
    if (this.recorded || !this.onGameOver) return;
    this.recorded = true;
    const mode = this.config.mode;
    const players = this.participants.flatMap((userId, seat) => {
      if (userId === null) return [];
      const side = sideOf(mode, seat);
      const goat = g.losers.includes(side);
      return [{ userId, side, won: !goat, goat, penalties: g.penalties[side] }];
    });
    if (players.length === 0) return;
    this.onGameOver(mode, players)
      .then((changes) => {
        this.ratingChanges = this.participants.map((u) => (u === null ? null : changes.get(u) ?? null));
        this.broadcast();
      })
      .catch((e) => console.error('Не удалось записать партию', e));
  }

  // ───────────── рассылка ─────────────

  names(): string[] {
    const botNames = BOT_NAMES.filter((n) => ![...this.members.values()].some((m) => m.name === n));
    let b = 0;
    return Array.from({ length: this.seatCount }, (_, s) => {
      const m = this.occupant(s);
      if (m) return m.name;
      return this.bots[s] ? botNames[b++ % botNames.length] : '';
    });
  }

  info(): RoomInfo {
    const names = this.names();
    return {
      code: this.code,
      config: this.config,
      hostId: this.hostId,
      started: this.game !== null,
      ready: [...this.ready],
      ratings: [...this.ratingChanges],
      registered: Array.from({ length: this.seatCount }, (_, s) => this.occupant(s)?.userId !== undefined),
      seats: Array.from({ length: this.seatCount }, (_, s) => {
        const m = this.occupant(s);
        if (m) return { kind: 'human' as const, name: m.name, connected: m.send !== null };
        if (this.bots[s]) return { kind: 'bot' as const, name: names[s], connected: true };
        return { kind: 'empty' as const, name: '', connected: false };
      }),
    };
  }

  broadcast(): void {
    const room = this.info();
    const names = this.names();
    for (const m of this.members.values()) {
      if (!m.send) continue;
      m.send({ t: 'room', room, you: { id: m.id, token: m.token, seat: m.seat, host: m.id === this.hostId } });
      if (this.game && m.seat !== null) m.send({ t: 'state', view: viewFor(this.game, m.seat), names });
    }
  }

  // ───────────── помощники ─────────────

  private occupant(seat: number): Member | undefined {
    return [...this.members.values()].find((m) => m.seat === seat);
  }

  private isConnected(seat: number): boolean {
    return this.occupant(seat)?.send != null;
  }

  private humanSeats(): number[] {
    return [...this.members.values()].filter((m) => m.seat !== null && !this.bots[m.seat]).map((m) => m.seat!);
  }

  private freeSeat(): number | null {
    for (let s = 0; s < this.seatCount; s++) if (!this.occupant(s) && !this.bots[s]) return s;
    return null;
  }

  private firstConnected(): Member | undefined {
    return [...this.members.values()].find((m) => m.send);
  }

  private need(id: string): Member {
    const m = this.members.get(id);
    if (!m) throw new RuleError('Вы не в этой комнате');
    return m;
  }

  private needHost(id: string): void {
    this.need(id);
    if (id !== this.hostId) throw new RuleError('Это может сделать только хозяин комнаты');
  }
}
