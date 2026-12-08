// База данных: аккаунты, сессии, сыгранные партии и рейтинг.
// В интернете — Postgres из Supabase (переменная окружения DATABASE_URL).
// Без DATABASE_URL (на своём компьютере, в тестах) — встроенная PGlite, данные живут только в памяти.

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

const SCHEMA = `
create table if not exists users (
  id bigserial primary key,
  username text not null,
  username_lc text not null unique,
  pass_hash text not null,
  created_at timestamptz not null default now()
);
create table if not exists sessions (
  token_hash text primary key,
  user_id bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists games (
  id bigserial primary key,
  mode text not null,
  rated boolean not null,
  finished_at timestamptz not null default now()
);
create table if not exists game_players (
  game_id bigint not null references games(id) on delete cascade,
  user_id bigint not null references users(id) on delete cascade,
  mode text not null,
  won boolean not null,
  goat boolean not null,
  penalties int not null,
  rating_change int not null default 0,
  primary key (game_id, user_id)
);
create index if not exists game_players_user on game_players(user_id, mode);
create table if not exists ratings (
  user_id bigint not null references users(id) on delete cascade,
  mode text not null,
  rating int not null default 1000,
  primary key (user_id, mode)
);
`;

export async function openDb(url = process.env.DATABASE_URL): Promise<Db> {
  let db: Db;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({
      connectionString: url,
      max: 5,
      // Supabase требует шифрованное соединение
      ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    db = {
      query: async (sql, params) => (await pool.query(sql, params as unknown[])).rows,
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const lite = new PGlite();
    db = {
      query: async <T,>(sql: string, params?: unknown[]) => (await lite.query<T>(sql, params)).rows,
      close: () => lite.close(),
    };
  }
  for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) await db.query(stmt);
  return db;
}
