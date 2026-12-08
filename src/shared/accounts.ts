// Данные аккаунтов, общие для сервера и браузера.

import type { Mode } from '../engine';

export interface PublicUser {
  id: number;
  username: string;
}

export interface ModeStats {
  played: number;
  won: number;
  /** Сколько раз был «козлом». */
  goat: number;
  rating: number;
}

export interface Profile {
  id: number;
  username: string;
  since: string;
  total: { played: number; won: number; goat: number };
  byMode: Record<Mode, ModeStats>;
}

export interface LeaderRow {
  username: string;
  rating: number;
  played: number;
  won: number;
}
