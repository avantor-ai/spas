import { Accounts } from '../src/server/accounts';
import { openDb, type Db } from '../src/server/db';

describe('аккаунты', () => {
  let db: Db;
  let acc: Accounts;
  beforeAll(async () => {
    db = await openDb('');
    acc = new Accounts(db);
  }, 30_000);
  afterAll(() => db.close());

  it('регистрация, вход, выход', async () => {
    const { token, user } = await acc.register('Шокан', 'secret1');
    expect(user.username).toBe('Шокан');
    expect((await acc.userByToken(token))?.id).toBe(user.id);

    await expect(acc.register('шокан', 'другой1')).rejects.toThrow('занят');
    await expect(acc.register('ab', 'secret1')).rejects.toThrow('от 3 до 16');
    await expect(acc.register('Друг', '123')).rejects.toThrow('не короче 6');

    await expect(acc.login('ШОКАН', 'wrong!!')).rejects.toThrow('Неверный');
    const again = await acc.login('шокан', 'secret1');
    expect(again.user.id).toBe(user.id);

    await acc.logout(token);
    expect(await acc.userByToken(token)).toBeNull();
    expect(await acc.userByToken(again.token)).not.toBeNull();
  });

  it('статистика по режимам и рейтинг', async () => {
    const a = (await acc.register('Айдос', 'secret1')).user.id;
    const b = (await acc.register('Ержан', 'secret1')).user.id;
    const c = (await acc.register('Марат', 'secret1')).user.id;

    // 2 на 2: Айдос и Ержан против Марата (с ботом) — рейтинговая
    const ch = await acc.recordGame('2v2', [
      { userId: a, side: 0, won: true, goat: false, penalties: 6 },
      { userId: b, side: 0, won: true, goat: false, penalties: 6 },
      { userId: c, side: 1, won: false, goat: true, penalties: 24 },
    ]);
    expect(ch.get(a)).toBe(16);
    expect(ch.get(c)).toBe(-16);

    // 1 на 1 только против бота — без рейтинга, но в статистике
    const solo = await acc.recordGame('1v1', [{ userId: a, side: 0, won: false, goat: true, penalties: 24 }]);
    expect(solo.get(a)).toBe(0);

    const p = await acc.profile(a);
    expect(p.byMode['2v2']).toEqual({ played: 1, won: 1, goat: 0, rating: 1016 });
    expect(p.byMode['1v1']).toEqual({ played: 1, won: 0, goat: 1, rating: 1000 });
    expect(p.byMode['3v3'].played).toBe(0);
    expect(p.total).toEqual({ played: 2, won: 1, goat: 1 });

    const top = await acc.leaderboard('2v2');
    expect(top.map((r) => r.username)).toEqual(['Айдос', 'Ержан', 'Марат']);
    expect(top[0]).toMatchObject({ rating: 1016, played: 1, won: 1 });
  });
});
