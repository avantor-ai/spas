// Аккаунт в браузере: токен входа хранится в localStorage, запросы — к /api/… того же сервера.

import type { Mode } from '../engine';
import type { LeaderRow, Profile, PublicUser } from '../shared/accounts';

const KEY = 'spas.auth';

export interface Auth {
  token: string;
  user: PublicUser;
}

export function loadAuth(): Auth | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Auth) : null;
  } catch {
    return null;
  }
}

export function saveAuth(a: Auth | null): void {
  try {
    if (a) localStorage.setItem(KEY, JSON.stringify(a));
    else localStorage.removeItem(KEY);
  } catch {
    /* не страшно */
  }
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, token?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${import.meta.env.BASE_URL}api/${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Нет связи с сервером', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'Что-то пошло не так', res.status);
  return data as T;
}

export const api = {
  register: (username: string, password: string) => call<Auth>('POST', 'register', { username, password }),
  login: (username: string, password: string) => call<Auth>('POST', 'login', { username, password }),
  logout: (token: string) => call<{ ok: true }>('POST', 'logout', {}, token),
  me: (token: string) => call<Profile>('GET', 'me', undefined, token),
  leaderboard: (mode: Mode) => call<LeaderRow[]>('GET', `leaderboard?mode=${mode}`),
};
