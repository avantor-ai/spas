// Связь с сервером: одно WebSocket-соединение, автоматическое переподключение по токену.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameConfig, PlayerView } from '../engine';
import type { ClientMsg, RoomInfo, ServerMsg } from '../shared/protocol';
import { loadAuth } from './auth';

const SESSION_KEY = 'spas.online';

export interface Session {
  code: string;
  token: string;
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function saveSession(s: Session | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* не страшно */
  }
}

export type Intent =
  | { kind: 'create'; name: string; config: GameConfig }
  | { kind: 'join'; name: string; code: string }
  | { kind: 'resume'; name: string; session: Session };

export interface Online {
  connected: boolean;
  room: RoomInfo | null;
  you: Extract<ServerMsg, { t: 'room' }>['you'] | null;
  view: PlayerView | null;
  names: string[];
  error: string | null;
  /** Сервер ответил, что комнаты нет (или войти нельзя) — нужно вернуться на главный экран. */
  failed: boolean;
  send: (m: ClientMsg) => void;
  leave: () => void;
}

function wsUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

export function useOnline(intent: Intent): Online {
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [you, setYou] = useState<Online['you']>(null);
  const [view, setView] = useState<PlayerView | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const ws = useRef<WebSocket | null>(null);
  const session = useRef<Session | null>(intent.kind === 'resume' ? intent.session : null);
  const closedByUs = useRef(false);

  useEffect(() => {
    closedByUs.current = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const connect = () => {
      const sock = new WebSocket(wsUrl());
      ws.current = sock;
      sock.onopen = () => {
        attempts = 0;
        setConnected(true);
        const s = session.current;
        const auth = loadAuth()?.token;
        if (s) sock.send(JSON.stringify({ t: 'join', code: s.code, name: intent.name, token: s.token, auth } satisfies ClientMsg));
        else if (intent.kind === 'create') sock.send(JSON.stringify({ t: 'create', name: intent.name, config: intent.config, auth } satisfies ClientMsg));
        else if (intent.kind === 'join') sock.send(JSON.stringify({ t: 'join', code: intent.code, name: intent.name, auth } satisfies ClientMsg));
      };
      sock.onmessage = (e) => {
        const m = JSON.parse(String(e.data)) as ServerMsg;
        if (m.t === 'room') {
          setRoom(m.room);
          setYou(m.you);
          session.current = { code: m.room.code, token: m.you.token };
          saveSession(session.current);
        } else if (m.t === 'state') {
          setView(m.view);
          setNames(m.names);
        } else if (m.t === 'error') {
          setError(m.message);
          // не смогли войти — комнаты нет
          if (!session.current || /не найдена/.test(m.message)) {
            if (/не найдена/.test(m.message)) {
              session.current = null;
              saveSession(null);
            }
            setFailed(true);
          }
        }
      };
      sock.onclose = () => {
        setConnected(false);
        if (closedByUs.current || ws.current !== sock) return;
        // переподключаемся: 1 с, 2 с, 4 с … не дольше 10 с
        const delay = Math.min(10_000, 1000 * 2 ** attempts++);
        retry = setTimeout(connect, delay);
      };
    };
    connect();

    return () => {
      closedByUs.current = true;
      if (retry) clearTimeout(retry);
      ws.current?.close();
      ws.current = null;
    };
  }, []);

  // ошибки показываем недолго
  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(id);
  }, [error]);

  const send = useCallback((m: ClientMsg) => {
    const sock = ws.current;
    if (sock && sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify(m));
  }, []);

  const leave = useCallback(() => {
    send({ t: 'leave' });
    session.current = null;
    saveSession(null);
    closedByUs.current = true;
    ws.current?.close();
  }, [send]);

  return { connected, room, you, view, names, error, failed, send, leave };
}
