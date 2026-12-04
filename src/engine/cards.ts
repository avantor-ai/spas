// Карты, старшинство, очки и правило «чем можно побить».

export const SUITS = ['S', 'C', 'D', 'H'] as const; // ♠ пики, ♣ крести, ♦ бубны, ♥ черви
export type Suit = (typeof SUITS)[number];

/** От младшей к старшей: 6 7 8 9 В Д К 10 Т. */
export const RANKS = ['6', '7', '8', '9', 'J', 'Q', 'K', '10', 'A'] as const;
export type Rank = (typeof RANKS)[number];

/** Карта — строка вида «AS», «10H», «6C». */
export type CardId = `${Rank}${Suit}`;

export const POINTS: Record<Rank, number> = {
  '6': 0, '7': 0, '8': 0, '9': 0, J: 2, Q: 3, K: 4, '10': 10, A: 11,
};

export function card(rank: Rank, suit: Suit): CardId {
  return `${rank}${suit}`;
}

export function suitOf(c: CardId): Suit {
  return c[c.length - 1] as Suit;
}

export function rankOf(c: CardId): Rank {
  return c.slice(0, -1) as Rank;
}

export function strength(c: CardId): number {
  return RANKS.indexOf(rankOf(c));
}

export function pointsOf(c: CardId): number {
  return POINTS[rankOf(c)];
}

export function sumPoints(cards: readonly CardId[]): number {
  return cards.reduce((s, c) => s + pointsOf(c), 0);
}

export function fullDeck(): CardId[] {
  const deck: CardId[] = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(card(r, s));
  return deck;
}

/** Карта, лежащая сверху во взятке. asShaqa — Шақа, которой били (её уже никто не перебьёт). */
export interface TopCard {
  card: CardId;
  asShaqa: boolean;
}

/** Бьёт ли карта `beater` верхнюю карту `target`. */
export function beats(beater: CardId, target: TopCard, trump: Suit, shaqa: CardId | null): boolean {
  if (target.asShaqa) return false;
  if (shaqa !== null && beater === shaqa) return true;
  const bs = suitOf(beater);
  const ts = suitOf(target.card);
  if (bs === ts) return strength(beater) > strength(target.card);
  return bs === trump;
}

/**
 * «Всё или ничего»: можно ли разложить карты `beaters` так, чтобы каждая
 * побила свою (разную) верхнюю карту. Поиск паросочетания (карт не больше 6).
 */
export function canBeatAll(
  beaters: readonly CardId[],
  targets: readonly TopCard[],
  trump: Suit,
  shaqa: CardId | null,
): boolean {
  if (beaters.length !== targets.length) return false;
  const matchOfTarget: number[] = new Array(targets.length).fill(-1);
  const tryAssign = (b: number, seen: boolean[]): boolean => {
    for (let t = 0; t < targets.length; t++) {
      if (seen[t] || !beats(beaters[b], targets[t], trump, shaqa)) continue;
      seen[t] = true;
      if (matchOfTarget[t] === -1 || tryAssign(matchOfTarget[t], seen)) {
        matchOfTarget[t] = b;
        return true;
      }
    }
    return false;
  };
  for (let b = 0; b < beaters.length; b++) {
    if (!tryAssign(b, new Array(targets.length).fill(false))) return false;
  }
  return true;
}

/** Правило захода: одна карта, или несколько одного достоинства, или несколько одной масти. */
export function isValidLead(cards: readonly CardId[]): boolean {
  if (cards.length === 0) return false;
  if (cards.length === 1) return true;
  const sameRank = cards.every((c) => rankOf(c) === rankOf(cards[0]));
  const sameSuit = cards.every((c) => suitOf(c) === suitOf(cards[0]));
  return sameRank || sameSuit;
}

/** Все сочетания по k элементов (руки маленькие, перебор дешёвый). */
export function combinations<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const pick: T[] = [];
  const go = (start: number) => {
    if (pick.length === k) {
      out.push([...pick]);
      return;
    }
    for (let i = start; i <= items.length - (k - pick.length); i++) {
      pick.push(items[i]);
      go(i + 1);
      pick.pop();
    }
  };
  go(0);
  return out;
}

/** Все наборы из руки, которыми можно побить верхние карты. */
export function beatingSets(
  hand: readonly CardId[],
  targets: readonly TopCard[],
  trump: Suit,
  shaqa: CardId | null,
): CardId[][] {
  if (targets.length > hand.length) return [];
  return combinations(hand, targets.length).filter((set) => canBeatAll(set, targets, trump, shaqa));
}
