// Что видит конкретный игрок. Сервер будет отправлять каждому только его вид:
// чужие руки, прикуп, закрытые карты, взятки и зерно генератора скрыты.

import type { CardId, Suit, TopCard } from './cards';
import type { GameConfig, GameState, Phase, Play, RoundResult } from './game';

export interface PlayView {
  player: number;
  circle: number;
  kind: Play['kind'];
  /** null — закрытые чужие карты (видно только их количество). */
  cards: CardId[] | null;
  count: number;
}

export interface PlayerView {
  me: number;
  config: GameConfig;
  phase: Phase;
  stage: 1 | 2;
  active: number[];
  penalties: number[];
  drawStreak: number;
  results: RoundResult[];
  eliminated: number | null;
  losers: number[];
  round: {
    number: number;
    dealer: number;
    turn: number;
    hand: CardId[];
    handCounts: number[];
    talonLeft: number;
    /** Открытая карта, пока её не забрали из прикупа. */
    faceUp: CardId | null;
    /** Сколько карт ещё возьмут до открытой (0 — следующая). */
    faceUpIn: number | null;
    trump: Suit;
    trumpReveal: { player: number; card: CardId } | null;
    doubled: boolean;
    multiplier: number;
    tricksTaken: number[];
    trick: {
      initiator: number;
      n: number;
      circle: number;
      inTheme: number[];
      plays: PlayView[];
      topPlayer: number;
      /** Верхние карты, которые сейчас нужно бить. */
      top: TopCard[];
    } | null;
    lastTrick: { winner: number; plays: PlayView[] } | null;
    /**
     * Добор после последней взятки по порядку. card — только открытая карта, карта смены козыря
     * и мои собственные карты; остальное скрыто. reveal — эта карта открыла новый козырь.
     */
    lastDraw: { player: number; card: CardId | null; open: boolean; reveal: boolean }[];
    /** Карт на руке при раздаче. */
    handSize: number;
  };
}

function hidePlay(p: Play, me: number): PlayView {
  const hidden = p.kind === 'cover' && p.player !== me;
  return { player: p.player, circle: p.circle, kind: p.kind, cards: hidden ? null : [...p.cards], count: p.cards.length };
}

export function viewFor(state: GameState, me: number): PlayerView {
  const r = state.round;
  const faceUpLeft = r.faceUp.index >= r.drawn;
  return {
    me,
    config: state.config,
    phase: state.phase,
    stage: state.stage,
    active: [...state.active],
    penalties: [...state.penalties],
    drawStreak: state.drawStreak,
    results: structuredClone(state.results),
    eliminated: state.eliminated,
    losers: [...state.losers],
    round: {
      number: r.number,
      dealer: r.dealer,
      turn: r.turn,
      hand: [...r.hands[me]],
      handCounts: r.hands.map((h) => h.length),
      talonLeft: r.talon.length - r.drawn,
      faceUp: faceUpLeft ? r.faceUp.card : null,
      faceUpIn: faceUpLeft ? r.faceUp.index - r.drawn : null,
      trump: r.trump,
      trumpReveal: r.trumpReveal,
      doubled: r.doubled,
      multiplier: r.multiplier,
      tricksTaken: [...r.tricksTaken],
      trick: r.trick && {
        initiator: r.trick.initiator,
        n: r.trick.n,
        circle: r.trick.circle,
        inTheme: [...r.trick.inTheme],
        plays: r.trick.plays.map((p) => hidePlay(p, me)),
        topPlayer: r.trick.top.player,
        top: r.trick.top.cards.map((c) => ({ ...c })),
      },
      lastTrick: r.lastTrick && { winner: r.lastTrick.winner, plays: r.lastTrick.plays.map((p) => hidePlay(p, me)) },
      lastDraw: r.lastDraw.map((d) => {
        const open = d.index === r.faceUp.index || d.index === r.trumpChangeAt;
        return { player: d.player, card: open || d.player === me ? d.card : null, open, reveal: d.index === r.trumpChangeAt };
      }),
      handSize: state.spec.handSize,
    },
  };
}
