import { type ServerMsg } from '../src/shared/protocol';
import { Room, type Timers } from '../src/server/room';
import { legalActions } from '../src/engine';

/** Ручные таймеры: ход ботов выполняем, когда сами скажем. */
function manualTimers() {
  let queue: { fn: () => void; id: number }[] = [];
  let next = 1;
  const timers: Timers = {
    set: (fn) => {
      const id = next++;
      queue.push({ fn, id });
      return id;
    },
    clear: (h) => {
      queue = queue.filter((q) => q.id !== h);
    },
  };
  const runOne = () => {
    const q = queue.shift();
    q?.fn();
    return !!q;
  };
  return { timers, runOne, pending: () => queue.length };
}

function client() {
  const inbox: ServerMsg[] = [];
  return {
    inbox,
    send: (m: ServerMsg) => inbox.push(m),
    last<T extends ServerMsg['t']>(t: T) {
      return [...inbox].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
    },
  };
}

describe('комната', () => {
  it('двое людей и два бота: каждый видит только свои карты, боты ходят сами', () => {
    const { timers, runOne } = manualTimers();
    const room = new Room('1234', { mode: '2v2', shaqa: 'C' }, timers);
    const a = client();
    const b = client();
    const ma = room.join('Шокан', undefined, a.send);
    const mb = room.join('Друг', undefined, b.send);
    expect(ma.seat).toBe(0);
    expect(mb.seat).toBe(1);
    expect(a.last('room')!.you.host).toBe(true);
    expect(b.last('room')!.you.host).toBe(false);

    expect(() => room.start(ma.id)).toThrow('Не все места');
    expect(() => room.setBot(mb.id, 2, true)).toThrow('хозяин');
    room.setBot(ma.id, 2, true);
    room.setBot(ma.id, 3, true);
    room.start(ma.id);

    const va = a.last('state')!.view;
    const vb = b.last('state')!.view;
    expect(va.me).toBe(0);
    expect(vb.me).toBe(1);
    expect(va.round.hand).toHaveLength(6);
    expect(va.round.hand.some((c) => vb.round.hand.includes(c))).toBe(false);
    expect(JSON.stringify(a.inbox)).not.toContain('"talon"');
    expect(a.last('state')!.names).toEqual(['Шокан', 'Друг', 'Айдос', 'Ержан']);

    // доигрываем раздачу: люди ходят первым разрешённым ходом, боты — по таймерам
    for (let i = 0; i < 500 && room.game!.phase !== 'roundOver'; i++) {
      const g = room.game!;
      const turn = g.round.turn;
      if (turn === 0 || turn === 1) {
        const act = legalActions(g).find((x) => x.type !== 'endTrick') ?? legalActions(g)[0];
        if (act.type === 'nextRound') break;
        const { player: _p, ...move } = act as never as { player: number };
        if (!runOne()) room.move(turn === 0 ? ma.id : mb.id, move as never);
      } else {
        expect(runOne()).toBe(true);
      }
    }
    expect(room.game!.phase).toBe('roundOver');

    // следующая раздача — когда оба нажали «Готов»
    room.markReady(ma.id);
    expect(runOne()).toBe(false);
    room.markReady(mb.id);
    expect(runOne()).toBe(true);
    expect(room.game!.round.number).toBe(2);
  });

  it('чужой ход отклоняется', () => {
    const { timers } = manualTimers();
    const room = new Room('1', { mode: '1v1', shaqa: null }, timers);
    const a = client();
    const b = client();
    const ma = room.join('A', undefined, a.send);
    const mb = room.join('B', undefined, b.send);
    room.start(ma.id);
    const turn = room.game!.round.turn;
    const notMe = turn === 0 ? mb : ma;
    const card = room.game!.round.hands[notMe.seat!][0];
    expect(() => room.move(notMe.id, { type: 'lead', cards: [card] })).toThrow('не ваш ход');
  });

  it('обрыв связи: за игрока ходит бот, по токену он возвращается на своё место', () => {
    const { timers, runOne } = manualTimers();
    const room = new Room('2', { mode: '1v1', shaqa: null }, timers);
    const a = client();
    const b = client();
    const ma = room.join('A', undefined, a.send);
    const mb = room.join('B', undefined, b.send);
    room.start(ma.id);
    const turnSeat = room.game!.round.turn;
    const who = turnSeat === ma.seat ? ma : mb;
    room.disconnect(who.id);
    expect(room.info().seats[turnSeat].connected).toBe(false);
    expect(runOne()).toBe(true); // бот сходил за него
    expect(room.game!.round.trick).not.toBeNull();

    const c = client();
    const back = room.join('', who.token, c.send);
    expect(back.id).toBe(who.id);
    expect(back.seat).toBe(turnSeat);
    expect(c.last('state')!.view.me).toBe(turnSeat);
  });
});

describe('комната и аккаунты', () => {
  it('в конце партии записывает результат всех игроков с аккаунтами, даже ушедших', async () => {
    const { timers } = manualTimers();
    const room = new Room('7', { mode: '2v2', shaqa: 'C' }, timers);
    const calls: unknown[] = [];
    room.onGameOver = async (mode, players) => {
      calls.push({ mode, players });
      return new Map(players.map((p) => [p.userId, p.won ? 10 : -10]));
    };
    const a = client();
    const b = client();
    const g = client();
    const ma = room.join('A', undefined, a.send, 11);
    room.join('B', undefined, b.send, 22);
    room.join('Гость', undefined, g.send);
    expect(() => room.join('A2', undefined, client().send, 11)).toThrow('другого устройства');
    room.setBot(ma.id, 3, true);
    room.start(ma.id);
    expect(a.last('room')!.room.registered).toEqual([true, true, false, false]);

    room.leave(ma.id); // ушёл — за него бот, но результат всё равно его
    const game = room.game!;
    game.phase = 'gameOver';
    game.losers = [0];
    game.penalties = [24, 6];
    (room as unknown as { record(): void }).record();
    await new Promise((r) => setTimeout(r, 0));

    expect(calls).toEqual([
      {
        mode: '2v2',
        players: [
          { userId: 11, side: 0, won: false, goat: true, penalties: 24 },
          { userId: 22, side: 1, won: true, goat: false, penalties: 6 },
        ],
      },
    ]);
    expect(b.last('room')!.room.ratings).toEqual([-10, 10, null, null]);
  });
});

describe('готовность', () => {
  it('повторное «Готов» не откладывает следующую раздачу', () => {
    const { timers, runOne, pending } = manualTimers();
    const room = new Room('8', { mode: '1v1', shaqa: null }, timers);
    const ma = room.join('A', undefined, client().send);
    const mb = room.join('B', undefined, client().send);
    room.start(ma.id);
    room.game!.phase = 'roundOver';
    room.markReady(ma.id);
    room.markReady(mb.id);
    expect(pending()).toBe(1);
    room.markReady(mb.id);
    room.markReady(ma.id);
    expect(pending()).toBe(1);
    expect(runOne()).toBe(true);
  });
});
