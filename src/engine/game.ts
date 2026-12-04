// Движок «Спаса»: состояние партии и применение ходов.
// Все функции чистые: applyAction возвращает новое состояние и не меняет старое.

import {
  type CardId, type Suit, type TopCard,
  canBeatAll, fullDeck, isValidLead, rankOf, suitOf, sumPoints,
} from './cards';
import { type Mode, type ModeSpec, MODES, THREE_FINAL, sideOf } from './modes';
import { randomInt, shuffle } from './rng';

export interface GameConfig {
  mode: Mode;
  /** Масть Шақи (шестёрка крестей или пик) или null — без Шақи. */
  shaqa: 'C' | 'S' | null;
}

export type Phase =
  | 'lead'      // заходящий кладёт карты
  | 'respond'   // остальные по очереди бьют или закрывают
  | 'decide'    // заходящий решает: начать новый круг или отдать взятку
  | 'roundOver' // раздача сыграна, ждём следующую
  | 'gameOver';

export interface Play {
  player: number;
  circle: number;
  kind: 'lead' | 'beat' | 'cover';
  cards: CardId[];
}

export interface Trick {
  initiator: number;
  /** Сколько карт кладёт каждый. */
  n: number;
  circle: number;
  /** Кто побил на первом круге. */
  inTheme: number[];
  plays: Play[];
  top: { player: number; cards: TopCard[] };
  /** Кто ещё должен положить карты в этом круге, по порядку. */
  pending: number[];
}

export interface RoundState {
  number: number;
  dealer: number;
  hands: CardId[][];
  /** Прикуп целиком, верхняя карта — [0]. Взято `drawn` карт. */
  talon: CardId[];
  drawn: number;
  /** Открытая при раздаче карта и её место в прикупе. */
  faceUp: { card: CardId; index: number };
  /** Номер карты прикупа (с 0), которая при доборе откроет новый козырь. */
  trumpChangeAt: number | null;
  trump: Suit;
  /** Кто и какой картой сменил козырь при доборе. */
  trumpReveal: { player: number; card: CardId } | null;
  /** Открылся туз или шестёрка. */
  doubled: boolean;
  multiplier: number;
  taken: CardId[][];
  tricksTaken: number[];
  lastTalonTaker: number | null;
  /** Добор после последней взятки, по порядку: кто взял, какую карту, какую по счёту из прикупа. */
  lastDraw: { player: number; card: CardId; index: number }[];
  trick: Trick | null;
  /** Последняя завершённая взятка (для показа). */
  lastTrick: { winner: number; plays: Play[] } | null;
  turn: number;
}

export interface RoundResult {
  round: number;
  multiplier: number;
  draw: boolean;
  /** По сторонам (индекс стороны). У неактивных сторон — 0. */
  points: number[];
  tricks: number[];
  penalties: number[];
}

export interface GameState {
  config: GameConfig;
  /** Параметры, действующие сейчас (в финале «на троих» — как «1 на 1»). */
  spec: ModeSpec;
  stage: 1 | 2;
  /** Места в игре по часовой стрелке. */
  active: number[];
  /** Штрафные по сторонам. */
  penalties: number[];
  /** Ничьих 60:60 подряд. */
  drawStreak: number;
  rng: number;
  phase: Phase;
  round: RoundState;
  results: RoundResult[];
  /** «На троих»: кто выбыл на первом этапе («козёл»). */
  eliminated: number | null;
  /** Проигравшие стороны, когда партия закончена. */
  losers: number[];
}

export type Action =
  | { type: 'lead'; player: number; cards: CardId[] }
  | { type: 'beat'; player: number; cards: CardId[] }
  | { type: 'cover'; player: number; cards: CardId[] }
  | { type: 'endTrick'; player: number }
  | { type: 'nextRound'; deck?: CardId[] };

export class RuleError extends Error {}

// ───────────────────────── Создание партии и раздача ─────────────────────────

export interface CreateOptions {
  seed?: number;
  /** Сдающий первой раздачи; по умолчанию — случайный. */
  dealer?: number;
  /** Порядок колоды первой раздачи (для тестов и повторов). */
  deck?: CardId[];
}

export function createGame(config: GameConfig, opts: CreateOptions = {}): GameState {
  const spec = MODES[config.mode];
  let rng = (opts.seed ?? Date.now()) >>> 0;
  let dealer = opts.dealer;
  if (dealer === undefined) [dealer, rng] = randomInt(spec.seats, rng);
  const sides = spec.teams ? 2 : spec.seats;
  const base: Omit<GameState, 'round'> = {
    config,
    spec,
    stage: 1,
    active: Array.from({ length: spec.seats }, (_, i) => i),
    penalties: new Array(sides).fill(0),
    drawStreak: 0,
    rng,
    phase: 'lead',
    results: [],
    eliminated: null,
    losers: [],
  };
  return startRound(base as GameState, dealer, 1, opts.deck);
}

export function shaqaCard(config: GameConfig): CardId | null {
  return config.shaqa ? `6${config.shaqa}` : null;
}

/** Следующее место в игре по часовой стрелке. */
export function nextSeat(state: Pick<GameState, 'active' | 'config'>, seat: number): number {
  const total = MODES[state.config.mode].seats;
  let s = seat;
  do s = (s + 1) % total;
  while (!state.active.includes(s));
  return s;
}

/** Места в игре по часовой стрелке, начиная с `from`. */
export function seatsFrom(state: Pick<GameState, 'active' | 'config'>, from: number): number[] {
  const out = [from];
  for (let s = nextSeat(state, from); s !== from; s = nextSeat(state, s)) out.push(s);
  return out;
}

function startRound(state: GameState, dealer: number, number: number, deckOrder?: CardId[]): GameState {
  let deck = deckOrder;
  if (deck) {
    if (deck.length !== 36 || new Set(deck).size !== 36) throw new RuleError('Колода должна состоять из 36 разных карт');
  } else {
    [deck, state.rng] = shuffle(fullDeck(), state.rng);
  }
  const { handSize } = state.spec;
  const hands: CardId[][] = Array.from({ length: MODES[state.config.mode].seats }, () => []);
  const order = seatsFrom(state, nextSeat(state, dealer));
  let i = 0;
  for (let k = 0; k < handSize; k++) for (const seat of order) hands[seat].push(deck[i++]);

  const rest = deck.slice(i);
  const reveal = rest[0];
  const talon = rest.slice(1);
  const rank = rankOf(reveal);
  let index: number;
  let trumpChangeAt: number | null;
  if (rank === 'A') {
    index = 0; // туз — самая верхняя карта прикупа, козырь не меняется
    trumpChangeAt = null;
  } else if (rank === '6') {
    index = rest.length - 2; // шестёрка — предпоследняя, новый козырь откроет последняя карта
    trumpChangeAt = rest.length - 1;
  } else {
    index = 5; // шестая сверху, новый козырь откроет седьмая
    trumpChangeAt = 6;
  }
  talon.splice(index, 0, reveal);
  const doubled = rank === 'A' || rank === '6';

  state.round = {
    number,
    dealer,
    hands,
    talon,
    drawn: 0,
    faceUp: { card: reveal, index },
    trumpChangeAt,
    trump: suitOf(reveal),
    trumpReveal: null,
    doubled,
    multiplier: 1 + (doubled ? 1 : 0) + state.drawStreak,
    taken: hands.map(() => []),
    tricksTaken: hands.map(() => 0),
    lastTalonTaker: null,
    lastDraw: [],
    trick: null,
    lastTrick: null,
    turn: order[0],
  };
  state.phase = 'lead';
  return state;
}

// ───────────────────────────────── Ходы ─────────────────────────────────

export function applyAction(prev: GameState, action: Action): GameState {
  const state: GameState = structuredClone(prev);
  const r = state.round;

  if (action.type === 'nextRound') {
    if (state.phase !== 'roundOver') throw new RuleError('Раздача ещё не закончена');
    let dealer = r.lastTalonTaker ?? r.dealer;
    if (!state.active.includes(dealer)) dealer = nextSeat(state, dealer);
    return startRound(state, dealer, r.number + 1, action.deck);
  }

  if (state.phase === 'roundOver' || state.phase === 'gameOver') throw new RuleError('Сейчас нельзя ходить');
  if (action.player !== r.turn) throw new RuleError('Сейчас не ваш ход');
  const hand = r.hands[action.player];

  switch (state.phase) {
    case 'lead': {
      if (action.type !== 'lead') throw new RuleError('Нужно зайти');
      takeFromHand(hand, action.cards);
      if (!isValidLead(action.cards)) {
        throw new RuleError('Заходить можно одной картой, картами одного достоинства или одной масти');
      }
      const trick: Trick = {
        initiator: action.player,
        n: action.cards.length,
        circle: 1,
        inTheme: [],
        plays: [{ player: action.player, circle: 1, kind: 'lead', cards: action.cards }],
        top: { player: action.player, cards: action.cards.map((c) => ({ card: c, asShaqa: false })) },
        pending: seatsFrom(state, action.player).slice(1),
      };
      removeCards(hand, action.cards);
      r.trick = trick;
      state.phase = 'respond';
      r.turn = trick.pending[0];
      return state;
    }

    case 'respond': {
      const t = r.trick!;
      if (action.type !== 'beat' && action.type !== 'cover') throw new RuleError('Нужно побить или закрыть');
      if (action.cards.length !== t.n) throw new RuleError(`Нужно положить ровно ${t.n} карт(ы)`);
      takeFromHand(hand, action.cards);
      if (action.type === 'beat') {
        if (t.circle > 1 && !t.inTheme.includes(action.player)) {
          throw new RuleError('Бить на этом круге могут только те, кто «в теме»');
        }
        beatTop(state, action.player, action.cards);
        if (t.circle === 1) t.inTheme.push(action.player);
      }
      removeCards(hand, action.cards);
      t.plays.push({ player: action.player, circle: t.circle, kind: action.type, cards: action.cards });
      t.pending.shift();
      if (t.pending.length > 0) r.turn = t.pending[0];
      else endCircle(state);
      return state;
    }

    case 'decide': {
      const t = r.trick!;
      if (action.type === 'endTrick') {
        resolveTrick(state, t.top.player);
        return state;
      }
      if (action.type !== 'beat') throw new RuleError('Можно начать новый круг (побить) или отдать взятку');
      if (action.cards.length !== t.n) throw new RuleError(`Нужно положить ровно ${t.n} карт(ы)`);
      takeFromHand(hand, action.cards);
      beatTop(state, action.player, action.cards);
      removeCards(hand, action.cards);
      t.circle += 1;
      t.plays.push({ player: action.player, circle: t.circle, kind: 'beat', cards: action.cards });
      t.pending = seatsFrom(state, action.player).slice(1);
      state.phase = 'respond';
      r.turn = t.pending[0];
      return state;
    }
  }
  throw new RuleError('Неизвестный ход');
}

function takeFromHand(hand: CardId[], cards: CardId[]): void {
  if (cards.length === 0) throw new RuleError('Не выбраны карты');
  if (new Set(cards).size !== cards.length) throw new RuleError('Одна карта выбрана дважды');
  for (const c of cards) if (!hand.includes(c)) throw new RuleError(`Карты ${c} нет на руке`);
}

function removeCards(hand: CardId[], cards: CardId[]): void {
  for (const c of cards) hand.splice(hand.indexOf(c), 1);
}

function beatTop(state: GameState, player: number, cards: CardId[]): void {
  const t = state.round.trick!;
  const shaqa = shaqaCard(state.config);
  if (!canBeatAll(cards, t.top.cards, state.round.trump, shaqa)) {
    throw new RuleError('Этими картами нельзя побить все верхние карты');
  }
  t.top = { player, cards: cards.map((c) => ({ card: c, asShaqa: c === shaqa })) };
}

function endCircle(state: GameState): void {
  const r = state.round;
  const t = r.trick!;
  if (t.top.player === t.initiator) return resolveTrick(state, t.initiator);
  // сверху карты напарника заходящего — взятка и так наша, новый круг начинать нельзя
  const mode = state.config.mode;
  if (sideOf(mode, t.top.player) === sideOf(mode, t.initiator)) return resolveTrick(state, t.top.player);
  if (r.hands[t.initiator].length < t.n) return resolveTrick(state, t.top.player);
  state.phase = 'decide';
  r.turn = t.initiator;
}

function resolveTrick(state: GameState, winner: number): void {
  const r = state.round;
  const t = r.trick!;
  for (const p of t.plays) r.taken[winner].push(...p.cards);
  r.tricksTaken[winner] += 1;
  r.lastTrick = { winner, plays: t.plays };
  r.trick = null;
  drawCards(state, winner);
  if (state.active.every((s) => r.hands[s].length === 0)) {
    finishRound(state);
  } else {
    state.phase = 'lead';
    r.turn = winner;
  }
}

/** Добор: по одной карте за круг, начиная с забравшего взятку. */
function drawCards(state: GameState, winner: number): void {
  const r = state.round;
  const order = seatsFrom(state, winner);
  r.lastDraw = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (const seat of order) {
      if (r.hands[seat].length >= state.spec.handSize || r.drawn >= r.talon.length) continue;
      const c = r.talon[r.drawn];
      if (r.drawn === r.trumpChangeAt) {
        r.trump = suitOf(c);
        r.trumpReveal = { player: seat, card: c };
      }
      r.lastDraw.push({ player: seat, card: c, index: r.drawn });
      r.drawn += 1;
      r.hands[seat].push(c);
      r.lastTalonTaker = seat;
      progress = true;
    }
  }
}

// ─────────────────────────── Подсчёт и конец партии ───────────────────────────

function finishRound(state: GameState): void {
  const r = state.round;
  const mode = state.config.mode;
  const n = state.penalties.length;
  const points = new Array(n).fill(0);
  const tricks = new Array(n).fill(0);
  for (const seat of state.active) {
    points[sideOf(mode, seat)] += sumPoints(r.taken[seat]);
    tricks[sideOf(mode, seat)] += r.tricksTaken[seat];
  }
  const sides = [...new Set(state.active.map((s) => sideOf(mode, s)))];
  const m = r.multiplier;
  const threeStage1 = mode === 'three' && state.stage === 1;
  const { penalties, draw } = roundPenalties(points, tricks, sides, m, state.spec.spas, threeStage1);
  if (!threeStage1) state.drawStreak = draw ? state.drawStreak + 1 : 0;

  for (const s of sides) state.penalties[s] += penalties[s];
  state.results.push({ round: r.number, multiplier: m, draw, points, tricks, penalties });
  state.phase = 'roundOver';
  checkGameEnd(state, sides);
}

/**
 * Штрафы за раздачу (раздел 6). `sides` — стороны в игре.
 * placeMode — «на троих», этап 1: победитель тот, у кого больше всех очков; ничьей нет.
 */
export function roundPenalties(
  points: readonly number[],
  tricks: readonly number[],
  sides: readonly number[],
  multiplier: number,
  spas: number,
  placeMode: boolean,
): { penalties: number[]; draw: boolean } {
  const penalties = new Array(points.length).fill(0);
  const best = Math.max(...sides.map((s) => points[s]));
  const draw = !placeMode && sides.every((s) => points[s] === 60);
  if (draw) return { penalties, draw };
  for (const s of sides) {
    const won = placeMode ? points[s] === best : points[s] >= 61;
    if (won) penalties[s] = 0;
    else if (tricks[s] === 0) penalties[s] = 6 * multiplier;
    else if (points[s] >= spas) penalties[s] = 2 * multiplier;
    else penalties[s] = 4 * multiplier;
  }
  return { penalties, draw };
}

function checkGameEnd(state: GameState, sides: number[]): void {
  const { limit, dryLimit } = state.spec;
  const over = sides.filter((s) => state.penalties[s] >= limit);

  if (state.config.mode === 'three' && state.stage === 1) {
    if (over.length === 1) {
      // Выбывший — «козёл»; двое оставшихся играют финал «1 на 1» со своими штрафными.
      state.eliminated = over[0];
      state.active = state.active.filter((s) => s !== over[0]);
      state.stage = 2;
      state.spec = THREE_FINAL;
      state.drawStreak = 0;
    } else if (over.length > 1) {
      state.losers = over;
      state.phase = 'gameOver';
    }
    return;
  }

  let losers = over;
  if (losers.length === 0 && dryLimit !== null) {
    losers = sides.filter(
      (s) => state.penalties[s] >= dryLimit && sides.every((o) => o === s || state.penalties[o] === 0),
    );
  }
  if (losers.length > 0) {
    state.losers = state.eliminated !== null ? [state.eliminated, ...losers] : losers;
    state.phase = 'gameOver';
  }
}
