import { type GameConfig, RuleError, legalActions } from '../src/engine';
import { beat, cover, endTrick, game, lead, makeDeck, play } from './helpers';

const cfg2x2: GameConfig = { mode: '2v2', shaqa: 'C' };

// Места: 0 — Я, 1 — соперник А, 2 — мой напарник, 3 — соперник Б. Сдаёт 3, первым ходит 0. Козырь — черви.
describe('Пример 1 из правил — три круга', () => {
  const deck = makeDeck(
    [
      ['10H', '6C', '7S', '8D', '9D', '7C'], // Я: козырная 10, Шақа, мелочь
      ['8S', '9S', '10S', 'KS', '7D', '8C'], // А
      ['QS', 'JS', 'AS', '9C', '10C', 'JC'], // напарник
      ['JH', 'AH', 'QC', 'KC', 'AC', '10D'], // Б
    ],
    '7H',
  );

  it('взятку со всех трёх кругов забираю я', () => {
    let s = game(cfg2x2, 3, deck);
    expect(s.round.trump).toBe('H');
    expect(s.round.turn).toBe(0);

    // Круг 1
    s = play(s, lead(0, '7S'), beat(1, '8S'), cover(2, '9C'), beat(3, 'JH'));
    expect(s.phase).toBe('decide');
    expect(s.round.trick!.inTheme).toEqual([1, 3]);

    // Круг 2: бью валета козырной десяткой
    s = play(s, beat(0, '10H'), cover(1, '7D'), cover(2, '10C'), beat(3, 'AH'));
    expect(s.phase).toBe('decide');

    // Круг 3: бью туза Шақой, её никто не перебьёт; напарник «маслит» тузом
    s = play(s, beat(0, '6C'));
    expect(() => play(s, beat(1, '10S'))).toThrow(RuleError);
    s = play(s, cover(1, '10S'), cover(2, 'AS'), cover(3, 'AC'));

    expect(s.round.lastTrick!.winner).toBe(0);
    expect(s.round.taken[0]).toHaveLength(12);
    expect(s.round.taken[0]).toContain('AS');
    expect(s.round.tricksTaken[0]).toBe(1);
    // добор до 6 у всех, ходит забравший
    expect(s.round.hands.map((h) => h.length)).toEqual([6, 6, 6, 6]);
    expect(s.phase).toBe('lead');
    expect(s.round.turn).toBe(0);
  });
});

describe('Пример 2 из правил — заходящий не может продолжить', () => {
  const deck = makeDeck(
    [
      ['9D', '7S', '8S', '7C', '8C', '9C'], // Я: козырей нет
      ['10S', 'JS', 'QS', 'KS', 'AS', '6D'], // А
      ['6C', 'QH', '7D', '8D', 'JD', 'QD'], // напарник: Шақа и козырная дама
      ['KH', '10D', 'KD', 'AD', '9S', '6S'], // Б
    ],
    '7H',
  );

  it('взятку забирает Б', () => {
    let s = game(cfg2x2, 3, deck);
    s = play(s, lead(0, '9D'), cover(1, '6D'), beat(2, 'QH'), beat(3, 'KH'));
    expect(s.phase).toBe('decide');
    // мне нечем бить короля — остаётся только отдать взятку
    expect(legalActions(s)).toEqual([{ type: 'endTrick', player: 0 }]);
    s = play(s, endTrick(0));
    expect(s.round.lastTrick!.winner).toBe(3);
    expect(s.round.turn).toBe(3);
  });

  it('напарник не может добить Шақой на втором круге: он «в теме», но новый круг начинает только заходящий', () => {
    let s = game(cfg2x2, 3, deck);
    s = play(s, lead(0, '9D'), cover(1, '6D'), beat(2, 'QH'), beat(3, 'KH'));
    expect(() => play(s, beat(2, '6C'))).toThrow('не ваш ход');
  });
});

describe('ход и розыгрыш', () => {
  const deck = makeDeck(
    [
      ['7S', '8S', 'AH', 'AD', '7D', '6C'],
      ['9S', '10S', 'KH', 'QH', '8D', '7C'],
      ['JS', 'QS', '9D', '10D', 'JD', 'QD'],
      ['KS', 'AS', '8C', '9C', '10C', 'JC'],
    ],
    '7H',
  );

  it('ходить можно только в свою очередь', () => {
    const s = game(cfg2x2, 3, deck);
    expect(() => play(s, lead(1, '9S'))).toThrow('не ваш ход');
  });

  it('заход: одно достоинство или одна масть', () => {
    const s = game(cfg2x2, 3, deck);
    expect(() => play(s, lead(0, '7S', '7D'))).not.toThrow();
    expect(() => play(s, lead(0, '7S', '8S'))).not.toThrow();
    expect(() => play(s, lead(0, '7S', 'AH'))).toThrow(RuleError);
    expect(() => play(s, lead(0, 'KS'))).toThrow('нет на руке');
  });

  it('кладут ровно столько карт, сколько в заходе', () => {
    const s = play(game(cfg2x2, 3, deck), lead(0, '7S', '8S'));
    expect(() => play(s, cover(1, '9S'))).toThrow('ровно 2');
  });

  it('«всё или ничего»: если одну карту побить нечем — только закрыть', () => {
    const s = play(game(cfg2x2, 3, deck), lead(0, '7S', '8S'));
    // у 1-го: 9S и 10S бьют обе пики
    expect(() => play(s, beat(1, '9S', '10S'))).not.toThrow();
    // KH (козырь) + 8D: бубна пику не бьёт
    expect(() => play(s, beat(1, 'KH', '8D'))).toThrow('нельзя побить');
  });

  it('после побития бьют уже верхние карты побившего', () => {
    let s = play(game(cfg2x2, 3, deck), lead(0, '7S'), beat(1, '9S'));
    expect(() => play(s, beat(2, 'JS'))).not.toThrow();
    s = play(s, beat(2, 'JS'));
    expect(() => play(s, beat(3, '8C'))).toThrow('нельзя побить');
    expect(() => play(s, beat(3, 'KS'))).not.toThrow();
  });

  it('бить не обязательно: можно закрыть, даже если есть чем бить', () => {
    const s = play(game(cfg2x2, 3, deck), lead(0, '7S'), cover(1, '10S'), cover(2, 'JS'), cover(3, 'AS'));
    // все закрыли — сверху карта заходящего, взятка его
    expect(s.round.lastTrick!.winner).toBe(0);
    expect(s.round.taken[0]).toEqual(expect.arrayContaining(['7S', '10S', 'JS', 'AS']));
  });

  it('на следующих кругах бьют только те, кто «в теме»', () => {
    let s = play(game(cfg2x2, 3, deck), lead(0, '7S'), beat(1, '9S'), cover(2, '9D'), cover(3, '8C'));
    // заходящий начинает новый круг: бьёт девятку пик козырным тузом
    s = play(s, beat(0, 'AH'));
    // 1-й «в теме», но бить козырного туза нечем — закрывает
    s = play(s, cover(1, '7C'));
    // 3-й закрыл на первом круге — не «в теме», бить нельзя даже старшей картой
    s = play(s, cover(2, '10D'));
    expect(() => play(s, beat(3, 'KS'))).toThrow('«в теме»');
  });

  it('заходящий может не начинать новый круг — взятку забирает тот, чьи карты сверху', () => {
    let s = play(game(cfg2x2, 3, deck), lead(0, '7S'), beat(1, '9S'), cover(2, '9D'), cover(3, '8C'));
    s = play(s, endTrick(0));
    expect(s.round.lastTrick!.winner).toBe(1);
  });

  it('кругов не больше, чем позволяет рука', () => {
    // 1 на 1, заход четырьмя картами из шести: на второй круг карт не хватает,
    // взятку сразу забирает тот, чьи карты сверху.
    const d = makeDeck(
      [
        ['7S', '8S', '9S', 'JS', 'AH', 'KH'],
        ['10S', 'QS', 'KS', 'AS', '6H', '7H'],
      ],
      '8D',
    );
    let s = game({ mode: '1v1', shaqa: null }, 1, d);
    expect(s.round.trump).toBe('D');
    s = play(s, lead(0, '7S', '8S', '9S', 'JS'), beat(1, '10S', 'QS', 'KS', 'AS'));
    expect(s.round.lastTrick!.winner).toBe(1);
    expect(s.phase).toBe('lead');
    expect(s.round.turn).toBe(1);
  });
});
