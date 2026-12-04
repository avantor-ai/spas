import { beats, canBeatAll, fullDeck, isValidLead, sumPoints } from '../src/engine';

const top = (card: any, asShaqa = false) => ({ card, asShaqa });

describe('карты', () => {
  it('в колоде 36 карт и 120 очков', () => {
    expect(fullDeck()).toHaveLength(36);
    expect(sumPoints(fullDeck())).toBe(120);
  });

  it('десятка старше короля, туз старше десятки', () => {
    expect(beats('10S', top('KS'), 'H', null)).toBe(true);
    expect(beats('KS', top('10S'), 'H', null)).toBe(false);
    expect(beats('AS', top('10S'), 'H', null)).toBe(true);
  });

  it('другая некозырная масть не бьёт, козырь бьёт', () => {
    expect(beats('AD', top('7S'), 'H', null)).toBe(false);
    expect(beats('6H', top('AS'), 'H', null)).toBe(true);
    expect(beats('7H', top('8H'), 'H', null)).toBe(false);
    expect(beats('9H', top('8H'), 'H', null)).toBe(true);
  });

  it('Шақа бьёт даже козырного туза, при любом козыре', () => {
    expect(beats('6C', top('AH'), 'H', '6C')).toBe(true);
    expect(beats('6S', top('AD'), 'D', '6S')).toBe(true);
  });

  it('без Шақи шестёрка крестей — обычная карта', () => {
    expect(beats('6C', top('AH'), 'H', null)).toBe(false);
  });

  it('Шақа, с которой зашли, — обычная шестёрка; Шақу, которой побили, не перебить', () => {
    expect(beats('7C', top('6C'), 'H', '6C')).toBe(true);
    expect(beats('7H', top('6C'), 'H', '6C')).toBe(true);
    expect(beats('AH', top('6C', true), 'H', '6C')).toBe(false);
  });

  it('«всё или ничего»: каждая карта бьёт свою', () => {
    const targets = [top('7S'), top('AH')];
    expect(canBeatAll(['8S', '6C'], targets, 'H', '6C')).toBe(true);
    expect(canBeatAll(['6C', '8S'], targets, 'H', '6C')).toBe(true);
    expect(canBeatAll(['8S', 'KH'], targets, 'H', '6C')).toBe(false);
    expect(canBeatAll(['8S'], targets, 'H', '6C')).toBe(false);
  });

  it('поиск пары не жадный', () => {
    // 7H может побить обе, 9S — только 8S: 7H должна уйти на 8D.
    expect(canBeatAll(['7H', '9S'], [top('8S'), top('8D')], 'H', null)).toBe(true);
  });

  it('правило захода', () => {
    expect(isValidLead(['7D'])).toBe(true);
    expect(isValidLead(['AS', 'AH'])).toBe(true);
    expect(isValidLead(['7D', '7C', '7S'])).toBe(true);
    expect(isValidLead(['AS', '10S'])).toBe(true);
    expect(isValidLead(['9D', '8D', '6D'])).toBe(true);
    expect(isValidLead(['AS', '10H'])).toBe(false);
    expect(isValidLead([])).toBe(false);
  });
});
