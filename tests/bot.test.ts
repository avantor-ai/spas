import { type Mode, applyAction, botAction, createGame } from '../src/engine';

describe('бот', () => {
  for (const mode of ['1v1', '2v2', '3v3', 'three'] as const satisfies readonly Mode[]) {
    it(`${mode}: боты доигрывают 30 партий без ошибок`, () => {
      for (let seed = 1; seed <= 30; seed++) {
        let s = createGame({ mode, shaqa: 'C' }, { seed });
        for (let i = 0; i < 50_000 && s.phase !== 'gameOver'; i++) {
          s = applyAction(s, s.phase === 'roundOver' ? { type: 'nextRound' } : botAction(s));
        }
        expect(s.phase).toBe('gameOver');
      }
    }, 60_000);
  }
});
