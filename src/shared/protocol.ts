// Сообщения между браузером и сервером (JSON по WebSocket).

import type { CardId, GameConfig, PlayerView } from '../engine';

/** Ход игрока; место сервер подставляет сам. */
export type ClientMove =
  | { type: 'lead' | 'beat' | 'cover'; cards: CardId[] }
  | { type: 'endTrick' };

export type ClientMsg =
  | { t: 'create'; name: string; config: GameConfig; auth?: string }
  | { t: 'join'; code: string; name: string; token?: string; auth?: string }
  | { t: 'sit'; seat: number }
  | { t: 'bot'; seat: number; on: boolean }
  | { t: 'start' }
  | { t: 'move'; move: ClientMove }
  | { t: 'ready' }
  | { t: 'leave' };

export interface SeatInfo {
  kind: 'empty' | 'human' | 'bot';
  name: string;
  connected: boolean;
}

export interface RoomInfo {
  code: string;
  config: GameConfig;
  seats: SeatInfo[];
  /** Место хозяина комнаты (или null, если он ещё не сел). */
  hostId: string;
  started: boolean;
  /** Кто нажал «Готов» после раздачи (по местам). */
  ready: boolean[];
  /** Изменение рейтинга по местам после партии (null — гость или бот). */
  ratings: (number | null)[];
  /** Кто на каком месте играет со своим аккаунтом. */
  registered: boolean[];
}

export type ServerMsg =
  | { t: 'room'; room: RoomInfo; you: { id: string; token: string; seat: number | null; host: boolean } }
  | { t: 'state'; view: PlayerView; names: string[] }
  | { t: 'error'; message: string };

/** Стол в списке открытых столов на главном экране. */
export interface TableListItem {
  code: string;
  config: GameConfig;
  started: boolean;
  seats: { kind: SeatInfo['kind']; name: string }[];
}

export const BOT_NAMES = ['Айдос', 'Ержан', 'Марат', 'Дана', 'Асель'];
