import { viewFor } from '../src/engine';
import { beat, cover, game, lead, makeDeck, play } from './helpers';

describe('что видит игрок', () => {
  const deck = makeDeck(
    [
      ['7S', '8S', 'AH', 'AD', '7D', '6C'],
      ['9S', '10S', 'KH', 'QH', '8D', '7C'],
      ['JS', 'QS', '9D', '10D', 'JD', 'QD'],
      ['KS', 'AS', '8C', '9C', '10C', 'JC'],
    ],
    '7H',
  );
  const s = play(game({ mode: '2v2', shaqa: 'C' }, 3, deck), lead(0, '7S'), beat(1, '9S'), cover(2, 'QD'));

  it('закрытые карты видит только тот, кто их положил', () => {
    const covered = (me: number) => viewFor(s, me).round.trick!.plays[2];
    expect(covered(2).cards).toEqual(['QD']);
    for (const me of [0, 1, 3]) expect(covered(me)).toMatchObject({ kind: 'cover', cards: null, count: 1 });
    // заход и побитые карты видны всем
    expect(viewFor(s, 3).round.trick!.plays[1].cards).toEqual(['9S']);
  });

  it('закрытые карты скрыты и в прошлой взятке', () => {
    const done = play(s, cover(3, 'AS'));
    expect(done.phase).toBe('decide');
    const after = play(done, { type: 'endTrick', player: 0 });
    expect(viewFor(after, 0).round.lastTrick!.plays.find((p) => p.player === 3)!.cards).toBeNull();
  });

  it('чужие руки, прикуп и зерно генератора не попадают в вид', () => {
    const v = viewFor(s, 0);
    const text = JSON.stringify(v);
    for (const c of s.round.hands[1]) expect(v.round.hand).not.toContain(c);
    expect(text).not.toContain('"rng"');
    expect(text).not.toContain('"talon"');
    expect(text).not.toContain('"taken"');
    expect(v.round.handCounts).toEqual([5, 5, 5, 6]);
    expect(v.round.faceUp).toBe('7H');
    expect(v.round.faceUpIn).toBe(5);
  });
});
