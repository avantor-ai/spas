import { createGame, viewFor } from '../src/engine';
import { cover, game, lead, makeDeck, play } from './helpers';

const hands2x2 = [
  ['7S', '8S', '9S', 'JS', 'QS', 'KS'],
  ['7D', '8D', '9D', 'JD', 'QD', 'KD'],
  ['7H', '8H', '9H', 'JH', 'QH', 'KH'],
  ['10S', 'AS', '10D', 'AD', '10H', 'AH'],
] as const;

describe('раздача', () => {
  it('по 6 карт (в 3 на 3 — по 4), остальное в прикуп', () => {
    for (const [mode, hand, talon] of [['1v1', 6, 24], ['2v2', 6, 12], ['3v3', 4, 12], ['three', 6, 18]] as const) {
      const s = createGame({ mode, shaqa: 'C' }, { seed: 7 });
      for (const seat of s.active) expect(s.round.hands[seat]).toHaveLength(hand);
      expect(s.round.talon).toHaveLength(talon);
    }
  });

  it('первым ходит игрок слева от сдающего', () => {
    expect(createGame({ mode: '2v2', shaqa: null }, { seed: 1, dealer: 2 }).round.turn).toBe(3);
    expect(createGame({ mode: '2v2', shaqa: null }, { seed: 1, dealer: 3 }).round.turn).toBe(0);
  });

  it('сдающий первой раздачи выбирается случайно', () => {
    const dealers = new Set(Array.from({ length: 40 }, (_, i) => createGame({ mode: '2v2', shaqa: null }, { seed: i }).round.dealer));
    expect(dealers.size).toBe(4);
  });
});

describe('Вариант 1: открылась 7–10 — смена козыря', () => {
  it('пример из правил: 6-ю карту берёт Б, 7-ю открывает В', () => {
    // talonTop: 5 закрытых, затем 7-я карта — 10S (новый козырь — пики)
    const deck = makeDeck(hands2x2.map((h) => [...h]), '7C', ['8C', '9C', 'JC', 'QC', 'KC', '10C']);
    let s = game({ mode: '2v2', shaqa: null }, 3, deck);
    expect(s.round.trump).toBe('C');
    expect(s.round.faceUp).toEqual({ card: '7C', index: 5 });
    expect(s.round.multiplier).toBe(1);

    // А (место 0) забирает первую взятку: заход двумя пиками, все закрывают
    s = play(s, lead(0, '7S', '8S'), cover(1, '7D', '8D'), cover(2, '7H', '8H'), cover(3, '10S', 'AS'));
    expect(s.round.hands[1]).toContain('7C'); // 6-я карта — Б
    expect(s.round.hands[2]).toContain('10C'); // 7-я — В
    expect(s.round.trumpReveal).toEqual({ player: 2, card: '10C' });
    expect(s.round.trump).toBe('C'); // совпала масть — козырь тот же
  });

  it('новый козырь — масть 7-й карты', () => {
    const deck = makeDeck(hands2x2.map((h) => [...h]), '7C', ['8C', '9C', 'JC', 'QC', 'KC', '6H']);
    let s = game({ mode: '2v2', shaqa: null }, 3, deck);
    s = play(s, lead(0, '7S', '8S'), cover(1, '7D', '8D'), cover(2, '7H', '8H'), cover(3, '10S', 'AS'));
    expect(s.round.trump).toBe('H');
    expect(s.round.doubled).toBe(false); // шестёрка 7-й картой раунд двойным не делает
    expect(s.round.multiplier).toBe(1);
  });

  it('если добор закончился на 6-й карте — следующую взятку играют старым козырем', () => {
    const deck = makeDeck(
      [
        ['7S', '8S', '9S', 'JS', 'QS', 'KS'],
        ['7D', '8D', '9D', 'JD', 'QD', 'KD'],
      ],
      '7C',
      ['8C', '9C', 'JC', 'QC', 'KC', 'AH'],
    );
    let s = game({ mode: '1v1', shaqa: null }, 1, deck);
    s = play(s, lead(0, '7S', '8S', '9S'), cover(1, '7D', '8D', '9D'));
    expect(s.round.drawn).toBe(6);
    expect(s.round.hands[1]).toContain('7C');
    expect(s.round.trump).toBe('C');
    // следующий добор: 7-ю карту берёт и открывает место 0
    s = play(s, lead(0, 'JS'), cover(1, 'JD'));
    expect(s.round.trumpReveal).toEqual({ player: 0, card: 'AH' });
    expect(s.round.trump).toBe('H');
  });
});

describe('Вариант 2: открылся туз', () => {
  it('туз сверху прикупа, раунд двойной, козырь не меняется', () => {
    const deck = makeDeck(hands2x2.map((h) => [...h]), 'AC', ['8C', '9C', 'JC', 'QC', 'KC', '6H', '7C']);
    let s = game({ mode: '2v2', shaqa: null }, 3, deck);
    expect(s.round.faceUp).toEqual({ card: 'AC', index: 0 });
    expect(s.round.doubled).toBe(true);
    expect(s.round.multiplier).toBe(2);
    expect(s.round.trumpChangeAt).toBeNull();
    s = play(s, lead(0, '7S', '8S'), cover(1, '7D', '8D'), cover(2, '7H', '8H'), cover(3, '10S', 'AS'));
    expect(s.round.hands[0]).toContain('AC'); // туза берёт тот, кто начинает добор
    expect(s.round.trump).toBe('C');
    expect(s.round.trumpReveal).toBeNull();
  });
});

describe('Вариант 3: открылась шестёрка', () => {
  it('шестёрка предпоследняя, раунд двойной, козырь меняет последняя карта', () => {
    const deck = makeDeck(hands2x2.map((h) => [...h]), '6C');
    const s = game({ mode: '2v2', shaqa: 'C' }, 3, deck);
    expect(s.round.faceUp).toEqual({ card: '6C', index: 10 });
    expect(s.round.talon).toHaveLength(12);
    expect(s.round.trumpChangeAt).toBe(11);
    expect(s.round.doubled).toBe(true);
    expect(s.round.trump).toBe('C');
  });
});

describe('порядок добора для анимации', () => {
  it('добор идёт от забравшего взятку, открытая карта и смена козыря видны всем', () => {
    const deck = makeDeck(hands2x2.map((h) => [...h]), '7C', ['8C', '9C', 'JC', 'QC', 'KC', '6H']);
    let s = game({ mode: '2v2', shaqa: null }, 3, deck);
    s = play(s, lead(0, '7S', '8S'), cover(1, '7D', '8D'), cover(2, '7H', '8H'), cover(3, '10S', 'AS'));
    expect(s.round.lastDraw.map((d) => d.player)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    const v = viewFor(s, 3);
    expect(v.round.lastDraw[5]).toEqual({ player: 1, card: '7C', open: true, reveal: false });
    expect(v.round.lastDraw[6]).toEqual({ player: 2, card: '6H', open: true, reveal: true });
    expect(v.round.lastDraw[0].card).toBeNull(); // чужая закрытая карта
    expect(v.round.lastDraw[3].card).not.toBeNull(); // моя карта
  });
});
