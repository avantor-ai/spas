import { type GameState, applyAction, createGame, roundPenalties } from '../src/engine';
import { finishWith, worth } from './helpers';

describe('штрафы за раздачу (1 на 1, 2 на 2, 3 на 3)', () => {
  const pen = (a: number, b: number, tricksA = 1, tricksB = 1, m = 1) =>
    roundPenalties([a, b], [tricksA, tricksB], [0, 1], m, 41, false);

  it('61 и больше — победа, 0', () => expect(pen(61, 59).penalties).toEqual([0, 2]));
  it('41–59 — «Спас», 2', () => expect(pen(79, 41).penalties).toEqual([0, 2]));
  it('меньше 41 — 4', () => expect(pen(80, 40).penalties).toEqual([0, 4]));
  it('ни одной взятки — «сухая», 6', () => expect(pen(120, 0, 5, 0).penalties).toEqual([0, 6]));
  it('взятка без очков спасает от «сухой»', () => expect(pen(120, 0, 5, 1).penalties).toEqual([0, 4]));
  it('60:60 — ничья', () => expect(pen(60, 60)).toEqual({ penalties: [0, 0], draw: true }));
  it('множитель: ×3 — «Спас» стоит 6', () => expect(pen(61, 59, 1, 1, 3).penalties).toEqual([0, 6]));
});

describe('штрафы «на троих», этап 1', () => {
  const pen = (pts: number[], tricks: number[]) => roundPenalties(pts, tricks, [0, 1, 2], 1, 31, true).penalties;

  it('1-е место — 0, от 31 — 2, меньше 31 — 4', () => expect(pen([50, 40, 30], [2, 2, 2])).toEqual([0, 2, 4]));
  it('делят 1-е место — оба 0', () => expect(pen([45, 45, 30], [2, 2, 1])).toEqual([0, 0, 4]));
  it('двое без взяток — оба по 6', () => expect(pen([120, 0, 0], [6, 0, 0])).toEqual([0, 6, 6]));
  it('ничьей 60:60 нет', () => expect(pen([60, 60, 0], [2, 2, 1])).toEqual([0, 0, 4]));
});

/** Сыграть раздачу с заданными очками: стороны 0 и 1 в режиме 1 на 1. */
function round1v1(s: GameState, a: number, b: number): GameState {
  // последняя взятка (0 очков) уходит месту 0, поэтому у 1-го одна взятка, если у него есть очки
  return finishWith(s, { taken: [worth(a), worth(b)], tricks: [0, b > 0 ? 1 : 0], leader: 0 });
}

describe('партия: множитель, ничьи, конец игры', () => {
  const fresh = () => createGame({ mode: '1v1', shaqa: null }, { seed: 3, dealer: 0 });
  const next = (s: GameState) => applyAction(s, { type: 'nextRound' });

  it('ничья добавляет +1 к множителю следующего раунда, ничьи подряд складываются', () => {
    let s = fresh();
    s = next(round1v1(s, 60, 60));
    expect(s.drawStreak).toBe(1);
    expect(s.round.multiplier).toBe(1 + (s.round.doubled ? 1 : 0) + 1);
    s = next(round1v1(s, 60, 60));
    expect(s.round.multiplier).toBe(1 + (s.round.doubled ? 1 : 0) + 2);
    s = round1v1(s, 61, 59);
    expect(s.results.at(-1)!.penalties[1]).toBe(2 * s.results.at(-1)!.multiplier);
    expect(s.drawStreak).toBe(0);
  });

  it('проигрывает тот, кто набрал 24', () => {
    let s = fresh();
    s.penalties = [0, 22];
    s = round1v1(s, 61, 59);
    expect(s.phase).toBe('gameOver');
    expect(s.losers).toEqual([1]);
  });

  it('досрочный проигрыш «всухую»: 12 против 0', () => {
    let s = fresh();
    s.round.multiplier = 1;
    s.penalties = [0, 6];
    s = round1v1(s, 120, 0);
    expect(s.penalties).toEqual([0, 12]);
    expect(s.phase).toBe('gameOver');
    expect(s.losers).toEqual([1]);
  });

  it('12 против 2 — игра продолжается', () => {
    let s = fresh();
    s.round.multiplier = 1;
    s.penalties = [2, 6];
    s = round1v1(s, 120, 0);
    expect(s.phase).toBe('roundOver');
  });

  it('следующим сдаёт тот, кто взял последнюю карту прикупа', () => {
    let s = fresh();
    s = round1v1(s, 61, 59);
    s.round.lastTalonTaker = 1;
    s = next(s);
    expect(s.round.dealer).toBe(1);
    expect(s.round.turn).toBe(0);
  });

  it('3 на 3: лимит 36, «всухую» 18 : 0', () => {
    let s = createGame({ mode: '3v3', shaqa: null }, { seed: 3, dealer: 5 });
    s.round.multiplier = 3;
    // команда 0 (места 0, 2, 4) всё забрала, команда 1 без взяток: 6 × 3 = 18
    s = finishWith(s, { taken: [worth(120), [], [], [], [], []], tricks: [3, 0, 0, 0, 0, 0], leader: 0 });
    expect(s.penalties).toEqual([0, 18]);
    expect(s.phase).toBe('gameOver');
  });
});

describe('«на троих»: выбывание и финал', () => {
  const fresh = () => createGame({ mode: 'three', shaqa: 'S' }, { seed: 3, dealer: 0 });

  it('кто набрал 24 — выбывает, двое играют финал 1 на 1 со своими штрафными', () => {
    let s = fresh();
    s.round.multiplier = 1;
    s.penalties = [10, 4, 22];
    s = finishWith(s, { taken: [worth(60), worth(40), worth(20)], tricks: [1, 1, 1], leader: 0 });
    expect(s.penalties).toEqual([10, 6, 26]);
    expect(s.eliminated).toBe(2);
    expect(s.stage).toBe(2);
    expect(s.active).toEqual([0, 1]);
    expect(s.spec.spas).toBe(41);

    s.round.lastTalonTaker = 2; // последнюю карту брал выбывший — сдаёт следующий за ним
    s = applyAction(s, { type: 'nextRound' });
    expect(s.round.dealer).toBe(0);
    expect(s.round.turn).toBe(1);
    expect(s.round.hands[2]).toHaveLength(0);
    expect(s.round.talon).toHaveLength(24);

    // финал: «Спас» — от 41
    s.round.multiplier = 1;
    s = finishWith(s, { taken: [worth(75), worth(45), []], tricks: [1, 1, 0], leader: 0 });
    expect(s.penalties).toEqual([10, 8, 26]);
  });

  it('в финале действует досрочный проигрыш «всухую»', () => {
    let s = fresh();
    s.round.multiplier = 1;
    s.penalties = [0, 6, 22];
    s = finishWith(s, { taken: [worth(60), worth(40), worth(20)], tricks: [1, 1, 1], leader: 0 });
    expect(s.penalties).toEqual([0, 8, 26]);
    s = applyAction(s, { type: 'nextRound' });
    s.round.multiplier = 1;
    s = finishWith(s, { taken: [worth(120), [], []], tricks: [1, 0, 0], leader: 0 });
    expect(s.penalties).toEqual([0, 14, 26]);
    expect(s.phase).toBe('gameOver');
    expect(s.losers).toEqual([2, 1]);
  });

  it('на первом этапе досрочного проигрыша нет', () => {
    let s = fresh();
    s.round.multiplier = 2;
    s.penalties = [0, 0, 6];
    s = finishWith(s, { taken: [worth(120), [], []], tricks: [1, 0, 0], leader: 0 });
    expect(s.penalties).toEqual([0, 12, 18]);
    expect(s.phase).toBe('roundOver');
  });
});
