// Простой бот: играет честно (видит только свои карты и стол) и без хитростей.
// Нужен, чтобы можно было сыграть одному. Потом можно сделать умнее.

import { type CardId, beatingSets, combinations, pointsOf, rankOf, strength, suitOf, sumPoints } from './cards';
import { type Action, type GameState, shaqaCard } from './game';
import { sideOf } from './modes';

/** «Цена» карты: насколько жалко её отдавать. */
function cost(c: CardId, state: GameState): number {
  if (c === shaqaCard(state.config)) return 500;
  const trump = suitOf(c) === state.round.trump ? 100 : 0;
  return trump + pointsOf(c) * 6 + strength(c);
}

const setCost = (cards: CardId[], s: GameState) => cards.reduce((n, c) => n + cost(c, s), 0);

function cheapest(sets: CardId[][], s: GameState): CardId[] {
  return sets.reduce((best, x) => (setCost(x, s) < setCost(best, s) ? x : best));
}

/**
 * Заход:
 * 1) старшие карты одной некозырной масти вместе (Т+10, Т+10+К…) — соперникам нужно побить все сразу;
 * 2) мелочь одного достоинства вместе (7+7, 9+9+9) — избавляемся от пустых карт за один ход;
 * 3) мелочь одной некозырной масти, если таких карт три и больше;
 * 4) иначе — самая дешёвая одиночная карта.
 */
function chooseLead(state: GameState, hand: CardId[]): CardId[] {
  const trump = state.round.trump;
  const shaqa = shaqaCard(state.config);
  const plain = hand.filter((c) => c !== shaqa && suitOf(c) !== trump);
  const bySuit = new Map<string, CardId[]>();
  const byRank = new Map<string, CardId[]>();
  for (const c of plain) {
    bySuit.set(suitOf(c), [...(bySuit.get(suitOf(c)) ?? []), c]);
    if (pointsOf(c) === 0) byRank.set(rankOf(c), [...(byRank.get(rankOf(c)) ?? []), c]);
  }

  // 1. туз и десятка одной масти (+ король, если он тоже есть)
  let best: CardId[] = [];
  for (const cards of bySuit.values()) {
    const ranks = cards.map(rankOf);
    if (ranks.includes('A') && ranks.includes('10')) {
      const set = cards.filter((c) => ['A', '10', 'K'].includes(rankOf(c)));
      if (sumPoints(set) > sumPoints(best)) best = set;
    }
  }
  if (best.length) return best;

  // 2. пары/тройки пустых карт одного достоинства
  const groups = [...byRank.values()].filter((g) => g.length >= 2).sort((a, b) => b.length - a.length);
  if (groups.length) return groups[0];

  // 3. три и больше пустых карт одной масти
  for (const cards of bySuit.values()) {
    const junk = cards.filter((c) => pointsOf(c) === 0);
    if (junk.length >= 3) return junk;
  }

  return cheapest(hand.map((c) => [c]), state);
}

export function botAction(state: GameState): Action {
  const r = state.round;
  const me = r.turn;
  const hand = r.hands[me];
  const mode = state.config.mode;
  const shaqa = shaqaCard(state.config);

  if (state.phase === 'lead') return { type: 'lead', player: me, cards: chooseLead(state, hand) };

  const t = r.trick!;
  const pile = sumPoints(t.plays.flatMap((p) => p.cards));
  const mySide = sideOf(mode, me);
  const topIsOurs = sideOf(mode, t.top.player) === mySide;
  const beats = beatingSets(hand, t.top.cards, r.trump, shaqa);
  const bestBeat = beats.length ? cheapest(beats, state) : null;
  const worthBeating = bestBeat !== null && (pile >= 10 || setCost(bestBeat, state) < 100);

  if (state.phase === 'decide') {
    if (!topIsOurs && worthBeating) return { type: 'beat', player: me, cards: bestBeat! };
    return { type: 'endTrick', player: me };
  }

  // respond
  const mayBeat = t.circle === 1 || t.inTheme.includes(me);
  if (mayBeat && !topIsOurs && worthBeating) return { type: 'beat', player: me, cards: bestBeat! };

  const covers = combinations(hand, t.n);
  // «маслим», если взятка почти наверняка наша: сверху наш и заходил наш
  const safe = topIsOurs && sideOf(mode, t.initiator) === mySide && t.pending.length === 1;
  if (safe) {
    const noTrump = covers.filter((c) => c.every((x) => x !== shaqa && suitOf(x) !== r.trump));
    const pool = noTrump.length ? noTrump : covers;
    return { type: 'cover', player: me, cards: pool.reduce((a, b) => (sumPoints(b) > sumPoints(a) ? b : a)) };
  }
  return { type: 'cover', player: me, cards: cheapest(covers, state) };
}
