// Аккаунты (логин + пароль), сессии, статистика и рейтинг по режимам.

import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { RuleError } from '../engine';
import type { Mode } from '../engine';
import type { Db } from './db';
import type { LeaderRow, ModeStats, Profile, PublicUser } from '../shared/accounts';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const START_RATING = 1000;
const K = 32;
const MODES: Mode[] = ['1v1', '2v2', '3v3', 'three'];

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 32);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function checkPassword(pw: string, stored: string): Promise<boolean> {
  const [saltHex, keyHex] = stored.split(':');
  const key = await scrypt(pw, Buffer.from(saltHex, 'hex'), 32);
  const want = Buffer.from(keyHex, 'hex');
  return key.length === want.length && timingSafeEqual(key, want);
}

export function cleanUsername(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (s.length < 3 || s.length > 16) throw new RuleError('Ник — от 3 до 16 символов');
  if (!/^[\p{L}\p{N}_.-]+$/u.test(s)) throw new RuleError('В нике можно буквы, цифры, «_», «.» и «-»');
  return s;
}

function cleanPassword(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  if (s.length < 6) throw new RuleError('Пароль — не короче 6 символов');
  if (s.length > 100) throw new RuleError('Слишком длинный пароль');
  return s;
}

export class Accounts {
  constructor(private db: Db) {}

  private async newSession(userId: number): Promise<string> {
    const token = randomBytes(24).toString('base64url');
    await this.db.query('insert into sessions (token_hash, user_id) values ($1, $2)', [sha(token), userId]);
    return token;
  }

  async register(username: unknown, password: unknown): Promise<{ token: string; user: PublicUser }> {
    const name = cleanUsername(username);
    const pw = cleanPassword(password);
    const taken = await this.db.query('select 1 from users where username_lc = $1', [name.toLowerCase()]);
    if (taken.length) throw new RuleError('Такой ник уже занят');
    const [row] = await this.db.query<{ id: string }>(
      'insert into users (username, username_lc, pass_hash) values ($1, $2, $3) returning id',
      [name, name.toLowerCase(), await hashPassword(pw)],
    );
    const id = Number(row.id);
    return { token: await this.newSession(id), user: { id, username: name } };
  }

  async login(username: unknown, password: unknown): Promise<{ token: string; user: PublicUser }> {
    const name = typeof username === 'string' ? username.trim().toLowerCase() : '';
    const pw = typeof password === 'string' ? password : '';
    const [u] = await this.db.query<{ id: string; username: string; pass_hash: string }>(
      'select id, username, pass_hash from users where username_lc = $1',
      [name],
    );
    if (!u || !(await checkPassword(pw, u.pass_hash))) throw new RuleError('Неверный ник или пароль');
    const id = Number(u.id);
    return { token: await this.newSession(id), user: { id, username: u.username } };
  }

  async logout(token: string): Promise<void> {
    await this.db.query('delete from sessions where token_hash = $1', [sha(token)]);
  }

  async userByToken(token: unknown): Promise<PublicUser | null> {
    if (typeof token !== 'string' || !token) return null;
    const [u] = await this.db.query<{ id: string; username: string }>(
      'select u.id, u.username from sessions s join users u on u.id = s.user_id where s.token_hash = $1',
      [sha(token)],
    );
    return u ? { id: Number(u.id), username: u.username } : null;
  }

  async profile(userId: number): Promise<Profile> {
    const [u] = await this.db.query<{ username: string; created_at: string }>('select username, created_at from users where id = $1', [userId]);
    if (!u) throw new RuleError('Игрок не найден');
    const rows = await this.db.query<{ mode: string; played: string; won: string; goat: string }>(
      `select mode, count(*) as played, count(*) filter (where won) as won, count(*) filter (where goat) as goat
       from game_players where user_id = $1 group by mode`,
      [userId],
    );
    const ratings = await this.db.query<{ mode: string; rating: number }>('select mode, rating from ratings where user_id = $1', [userId]);
    const byMode = {} as Record<Mode, ModeStats>;
    for (const m of MODES) {
      const r = rows.find((x) => x.mode === m);
      byMode[m] = {
        played: Number(r?.played ?? 0),
        won: Number(r?.won ?? 0),
        goat: Number(r?.goat ?? 0),
        rating: ratings.find((x) => x.mode === m)?.rating ?? START_RATING,
      };
    }
    const total = MODES.reduce(
      (a, m) => ({ played: a.played + byMode[m].played, won: a.won + byMode[m].won, goat: a.goat + byMode[m].goat }),
      { played: 0, won: 0, goat: 0 },
    );
    return { id: userId, username: u.username, since: new Date(u.created_at).toISOString(), total, byMode };
  }

  async leaderboard(mode: unknown): Promise<LeaderRow[]> {
    if (!MODES.includes(mode as Mode)) throw new RuleError('Неизвестный режим');
    const rows = await this.db.query<{ username: string; rating: number; played: string; won: string }>(
      `select u.username, r.rating,
              (select count(*) from game_players g where g.user_id = u.id and g.mode = $1) as played,
              (select count(*) from game_players g where g.user_id = u.id and g.mode = $1 and g.won) as won
       from ratings r join users u on u.id = r.user_id
       where r.mode = $1
       order by r.rating desc, u.username_lc
       limit 50`,
      [mode],
    );
    return rows.map((r) => ({ username: r.username, rating: r.rating, played: Number(r.played), won: Number(r.won) }));
  }

  /**
   * Запись законченной онлайн-партии. Рейтинг меняется, только если против тебя играл хотя бы один
   * человек с аккаунтом (против одних ботов — только статистика).
   */
  async recordGame(
    mode: Mode,
    players: { userId: number; side: number; won: boolean; goat: boolean; penalties: number }[],
  ): Promise<Map<number, number>> {
    const changes = new Map<number, number>();
    if (players.length === 0) return changes;
    const ratingOf = new Map<number, number>();
    for (const p of players) {
      const [r] = await this.db.query<{ rating: number }>('select rating from ratings where user_id = $1 and mode = $2', [p.userId, mode]);
      ratingOf.set(p.userId, r?.rating ?? START_RATING);
    }
    const sides = new Set(players.map((p) => p.side));
    const rated = sides.size >= 2;
    const avg = (list: typeof players) => list.reduce((a, p) => a + ratingOf.get(p.userId)!, 0) / list.length;
    for (const p of players) {
      if (!rated) {
        changes.set(p.userId, 0);
        continue;
      }
      const mine = players.filter((q) => q.side === p.side);
      const opp = players.filter((q) => q.side !== p.side);
      const expected = 1 / (1 + 10 ** ((avg(opp) - avg(mine)) / 400));
      changes.set(p.userId, Math.round(K * ((p.won ? 1 : 0) - expected)));
    }
    const [g] = await this.db.query<{ id: string }>('insert into games (mode, rated) values ($1, $2) returning id', [mode, rated]);
    for (const p of players) {
      const delta = changes.get(p.userId)!;
      await this.db.query(
        'insert into game_players (game_id, user_id, mode, won, goat, penalties, rating_change) values ($1, $2, $3, $4, $5, $6, $7)',
        [g.id, p.userId, mode, p.won, p.goat, p.penalties, delta],
      );
      await this.db.query(
        `insert into ratings (user_id, mode, rating) values ($1, $2, $3)
         on conflict (user_id, mode) do update set rating = ratings.rating + $4`,
        [p.userId, mode, START_RATING + delta, delta],
      );
    }
    return changes;
  }
}
