// Какие ходы сейчас разрешены — для интерфейса и ботов.

import { type CardId, beatingSets, combinations, isValidLead } from './cards';
import { type Action, type GameState, shaqaCard } from './game';

/** Все допустимые заходы с руки. */
export function legalLeads(hand: readonly CardId[]): CardId[][] {
  const out: CardId[][] = [];
  for (let k = 1; k <= hand.length; k++) {
    for (const set of combinations(hand, k)) if (isValidLead(set)) out.push(set);
  }
  return out;
}

/** Все допустимые ходы игрока, чей сейчас ход. */
export function legalActions(state: GameState): Action[] {
  const r = state.round;
  const player = r.turn;
  const hand = r.hands[player];
  const t = r.trick;
  const shaqa = shaqaCard(state.config);

  switch (state.phase) {
    case 'lead':
      return legalLeads(hand).map((cards) => ({ type: 'lead', player, cards }));
    case 'respond': {
      const mayBeat = t!.circle === 1 || t!.inTheme.includes(player);
      const beats = mayBeat ? beatingSets(hand, t!.top.cards, r.trump, shaqa) : [];
      return [
        ...beats.map((cards): Action => ({ type: 'beat', player, cards })),
        ...combinations(hand, t!.n).map((cards): Action => ({ type: 'cover', player, cards })),
      ];
    }
    case 'decide':
      return [
        { type: 'endTrick', player },
        ...beatingSets(hand, t!.top.cards, r.trump, shaqa).map((cards): Action => ({ type: 'beat', player, cards })),
      ];
    case 'roundOver':
      return [{ type: 'nextRound' }];
    case 'gameOver':
      return [];
  }
}
