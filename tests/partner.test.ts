import { applyAction, beatingSets, viewFor } from '../src/engine';
import { beat, cover, game, lead, makeDeck, play } from './helpers';

it('если сверху карты напарника заходящего — взятку сразу забирает напарник, нового круга нет', () => {
  const deck = makeDeck(
    [
      ['JC', '6S', '8H', '9H', '10H', '7D'],
      ['QC', '7S', '8S', '9S', '10S', 'JS'],
      ['KC', 'QS', 'KS', 'AS', '8D', '9D'],
      ['7H', 'JH', 'QH', 'KH', 'AH', '10D'],
    ],
    '8C',
  );
  let s = game({ mode: '2v2', shaqa: 'S' }, 3, deck);
  // Айдос побил, напарник Ержан перебил, Марат закрыл — сверху Ержан
  s = play(s, lead(0, '7D'), beat(1, 'QC'), beat(2, 'KC'), cover(3, '7H'));
  expect(s.phase).toBe('lead');
  expect(s.round.lastTrick!.winner).toBe(2);
  expect(s.round.turn).toBe(2);
});

it('если сверху соперник — заходящий может начать новый круг', () => {
  const deck = makeDeck(
    [
      ['JC', '6S', '8H', '9H', '10H', '7D'], // я: валет, Шақа 6♠
      ['QC', '7S', '8S', '9S', '10S', 'JS'], // Айдос
      ['KC', 'QS', 'KS', 'AS', '8D', '9D'], // Ержан — напарник
      ['7H', 'JH', 'QH', 'KH', 'AH', '10D'], // Марат
    ],
    '8C',
  );
  let s = game({ mode: '2v2', shaqa: 'S' }, 3, deck);
  expect(s.round.trump).toBe('C');
  // Айдос побил, Ержан и Марат закрыли — сверху соперник Айдос
  s = play(s, lead(0, '7D'), beat(1, 'QC'), cover(2, '8D'), cover(3, '7H'));
  expect(s.phase).toBe('decide');
  expect(s.round.trick!.top.player).toBe(1);
  const v = viewFor(s, 0);
  expect(beatingSets(v.round.hand, v.round.trick!.top, v.round.trump, '6S')).toContainEqual(['6S']);
  s = applyAction(s, beat(0, '6S'));
  expect(s.round.trick!.circle).toBe(2);
});
