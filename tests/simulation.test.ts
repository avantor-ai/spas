// Тысячи случайных партий: движок не должен падать, карты не теряются, очков всегда 120.

import { type GameState, type Mode, applyAction, createGame, legalActions, sumPoints } from '../src/engine';
import { nextRandom } from '../src/engine/rng';

function cardsInPlay(s: GameState): number {
  const r = s.round;
  const inTrick = r.trick ? r.trick.plays.reduce((n, p) => n + p.cards.length, 0) : 0;
  return r.hands.flat().length + r.taken.flat().length + (r.talon.length - r.drawn) + inTrick;
}

function playRandomGame(mode: Mode, seed: number): GameState {
  let s = createGame({ mode, shaqa: (['C', 'S', null] as const)[seed % 3] }, { seed });
  let rnd = seed * 7919;
  for (let step = 0; step < 100_000 && s.phase !== 'gameOver'; step++) {
    const actions = legalActions(s);
    expect(actions.length).toBeGreaterThan(0);
    let x: number;
    [x, rnd] = nextRandom(rnd);
    s = applyAction(s, actions[Math.floor(x * actions.length)]);
    if (s.phase === 'roundOver' || s.phase === 'gameOver') {
      expect(sumPoints(s.round.taken.flat())).toBe(120);
    }
    expect(cardsInPlay(s)).toBe(36);
    const handSizes = new Set(s.active.map((seat) => s.round.hands[seat].length));
    if (s.phase === 'lead') expect(handSizes.size).toBe(1); // руки у всех равны
  }
  expect(s.phase).toBe('gameOver');
  return s;
}

describe('случайные партии', () => {
  for (const mode of ['1v1', '2v2', '3v3', 'three'] as const) {
    it(`${mode}: 150 партий до конца`, () => {
      for (let seed = 1; seed <= 150; seed++) {
        const s = playRandomGame(mode, seed);
        expect(s.losers.length).toBeGreaterThan(0);
      }
    }, 120_000);
  }
});
