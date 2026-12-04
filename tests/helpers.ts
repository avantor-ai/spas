import { type Action, type CardId, type GameConfig, type GameState, applyAction, createGame, fullDeck } from '../src/engine';

/**
 * Колода под нужную раздачу. hands — руки в порядке раздачи (первая — игрок слева от сдающего),
 * reveal — карта, которая откроется козырем, talonTop — следующие карты прикупа сверху вниз.
 */
export function makeDeck(hands: CardId[][], reveal: CardId, talonTop: CardId[] = []): CardId[] {
  const size = hands[0].length;
  const deck: CardId[] = [];
  for (let k = 0; k < size; k++) for (const h of hands) deck.push(h[k]);
  deck.push(reveal, ...talonTop);
  const used = new Set(deck);
  if (used.size !== deck.length) throw new Error('В тестовой колоде повторяются карты');
  for (const c of fullDeck()) if (!used.has(c)) deck.push(c);
  return deck;
}

export function game(config: GameConfig, dealer: number, deck: CardId[]): GameState {
  return createGame(config, { seed: 1, dealer, deck });
}

export function play(state: GameState, ...actions: Action[]): GameState {
  return actions.reduce(applyAction, state);
}

export const lead = (player: number, ...cards: CardId[]): Action => ({ type: 'lead', player, cards });
export const beat = (player: number, ...cards: CardId[]): Action => ({ type: 'beat', player, cards });
export const cover = (player: number, ...cards: CardId[]): Action => ({ type: 'cover', player, cards });
export const endTrick = (player: number): Action => ({ type: 'endTrick', player });

/**
 * Перематывает раздачу к последней взятке: прикуп пуст, у каждого по одной пустой карте,
 * во взятках — `taken`. Ведущий заходит, остальные закрывают — взятка уходит ведущему.
 */
export function finishWith(
  state: GameState,
  setup: { taken: CardId[][]; tricks: number[]; leader: number },
): GameState {
  const s: GameState = structuredClone(state);
  const r = s.round;
  r.drawn = r.talon.length;
  r.trick = null;
  const blanks: CardId[] = ['7S', '8S', '9S', '7C', '8C', '9C'];
  r.hands = r.hands.map((_, seat) => (s.active.includes(seat) ? [blanks[seat]] : []));
  r.taken = setup.taken.map((t) => [...t]);
  r.tricksTaken = [...setup.tricks];
  r.turn = setup.leader;
  s.phase = 'lead';
  const others = s.active.filter((p) => p !== setup.leader);
  const ordered = [...others.filter((p) => p > setup.leader), ...others.filter((p) => p < setup.leader)];
  return play(s, lead(setup.leader, blanks[setup.leader]), ...ordered.map((p) => cover(p, blanks[p])));
}

/** Набор карт ровно на `points` очков (карты могут повторяться — для подсчёта это неважно). */
export function worth(points: number): CardId[] {
  const values: [CardId, number][] = [['AS', 11], ['10S', 10], ['KS', 4], ['QS', 3], ['JS', 2]];
  const best: (CardId[] | null)[] = [[]];
  for (let p = 1; p <= points; p++) {
    best[p] = null;
    for (const [c, v] of values) {
      const prev = best[p - v];
      if (p >= v && prev && (!best[p] || prev.length + 1 < best[p]!.length)) best[p] = [...prev, c];
    }
  }
  if (!best[points]) throw new Error(`Нельзя набрать ровно ${points}`);
  return best[points]!;
}
