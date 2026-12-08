// Сервер «Спаса»: отдаёт собранную игру (папка dist) и держит комнаты по WebSocket на /ws.
// Запуск: npm run server (разработка) или npm start (после npm run build).

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { type GameConfig, MODES, RuleError } from '../engine';
import type { ClientMsg, ServerMsg, TableListItem } from '../shared/protocol';
import { Accounts } from './accounts';
import { handleApi } from './api';
import { openDb } from './db';
import { Room } from './room';

const PORT = Number(process.env.PORT ?? 8787);
const DIST = resolve(process.cwd(), 'dist');
/** Пустая комната удаляется через столько времени. */
const ROOM_TTL_MS = 30 * 60 * 1000;
const MAX_ROOMS = 2000;

const rooms = new Map<string, Room>();

// аккаунты: Supabase (DATABASE_URL) или встроенная база в памяти
let accounts: Accounts | null = null;
openDb()
  .then((db) => {
    accounts = new Accounts(db);
    console.log(process.env.DATABASE_URL ? 'Спас: база данных подключена' : 'Спас: DATABASE_URL не задан — аккаунты хранятся только в памяти');
  })
  .catch((e) => console.error('Спас: база данных недоступна', e));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
};

// ───────────── статика ─────────────

const server = createServer((req, res) => {
  if (req.method === 'GET' && (req.url ?? '').split('?')[0] === '/api/rooms') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(openTables()));
    return;
  }
  if ((req.url ?? '').startsWith('/api/')) {
    handleApi(req, res, accounts).catch((e) => {
      console.error('Ошибка API', e);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    return;
  }
  try {
    serveStatic(req.url ?? '/', res);
  } catch (e) {
    // битый адрес (например «/%E0») не должен ронять сервер
    console.error('Ошибка запроса', req.url, e);
    if (!res.headersSent) res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Неверный запрос');
  }
});

function serveStatic(rawUrl: string, res: ServerResponse): void {
  const url = new URL(rawUrl, 'http://x');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' }).end(`ok, комнат: ${rooms.size}`);
    return;
  }
  let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Сначала соберите игру: npm run build');
    return;
  }
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const cache = file.includes(`${join('dist', 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'content-type': type, 'cache-control': cache });
  const stream = createReadStream(file);
  stream.on('error', (e) => {
    console.error('Ошибка чтения файла', file, e);
    res.destroy();
  });
  stream.pipe(res);
}

// ───────────── комнаты ─────────────

/** Столы, где кто-то есть: сначала те, куда можно сесть. */
function openTables(): TableListItem[] {
  const list: TableListItem[] = [];
  for (const r of rooms.values()) {
    if (r.connectedCount === 0) continue;
    const info = r.info();
    list.push({ code: info.code, config: info.config, started: info.started, seats: info.seats.map((s) => ({ kind: s.kind, name: s.name })) });
  }
  const free = (t: TableListItem) => (!t.started && t.seats.some((s) => s.kind === 'empty') ? 0 : 1);
  return list.sort((a, b) => free(a) - free(b)).slice(0, 50);
}

/** Конец онлайн-партии: статистика и рейтинг игроков с аккаунтами. */
async function recordGame(...args: Parameters<Accounts['recordGame']>) {
  if (!accounts) return new Map<number, number>();
  return accounts.recordGame(...args);
}

function newCode(): string {
  for (;;) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
}

function cleanName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  return s.slice(0, 16) || 'Игрок';
}

function validConfig(c: unknown): GameConfig {
  const x = c as Partial<GameConfig> | null;
  if (!x || typeof x !== 'object' || !(String(x.mode) in MODES)) throw new RuleError('Неизвестный режим');
  if (x.shaqa !== 'C' && x.shaqa !== 'S' && x.shaqa !== null) throw new RuleError('Неизвестная Шақа');
  return { mode: x.mode as GameConfig['mode'], shaqa: x.shaqa };
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

wss.on('connection', (ws: WebSocket) => {
  let room: Room | null = null;
  let memberId: string | null = null;
  const send = (m: ServerMsg) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };

  // сообщения одного игрока обрабатываем строго по очереди (вход проверяет аккаунт в базе)
  let queue = Promise.resolve();
  ws.on('message', (data) => {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    queue = queue.then(() => handle(msg));
  });

  const handle = async (msg: ClientMsg) => {
    try {
      switch (msg.t) {
        case 'create': {
          if (rooms.size >= MAX_ROOMS) throw new RuleError('Сервер переполнен, попробуйте позже');
          if (room && memberId) room.leave(memberId);
          const user = await accounts?.userByToken(msg.auth);
          room = new Room(newCode(), validConfig(msg.config));
          room.onGameOver = recordGame;
          rooms.set(room.code, room);
          memberId = room.join(cleanName(user?.username ?? msg.name), undefined, send, user?.id).id;
          break;
        }
        case 'join': {
          const r = rooms.get(String(msg.code).trim());
          if (!r) throw new RuleError('Комната не найдена. Проверьте код.');
          if (room && memberId && room !== r) room.leave(memberId);
          const user = await accounts?.userByToken(msg.auth);
          room = r;
          memberId = r.join(cleanName(user?.username ?? msg.name), typeof msg.token === 'string' ? msg.token : undefined, send, user?.id).id;
          break;
        }
        default: {
          if (!room || !memberId) throw new RuleError('Сначала войдите в комнату');
          if (msg.t === 'sit') room.sit(memberId, Number(msg.seat));
          else if (msg.t === 'bot') room.setBot(memberId, Number(msg.seat), Boolean(msg.on));
          else if (msg.t === 'start') room.start(memberId);
          else if (msg.t === 'move') room.move(memberId, msg.move);
          else if (msg.t === 'ready') room.markReady(memberId);
          else if (msg.t === 'leave') {
            room.leave(memberId);
            room = null;
            memberId = null;
          }
        }
      }
    } catch (e) {
      if (e instanceof RuleError) send({ t: 'error', message: e.message });
      else {
        console.error(e);
        send({ t: 'error', message: 'Что-то пошло не так' });
      }
    }
  };

  ws.on('error', (e) => console.error('Ошибка WebSocket', e));

  ws.on('close', () => {
    if (room && memberId) room.disconnect(memberId);
  });
});

// пинг, чтобы хостинг не закрывал «тихие» соединения, и уборка пустых комнат
setInterval(() => {
  for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.ping();
  const now = Date.now();
  for (const [code, r] of rooms) {
    if (r.connectedCount === 0 && now - r.lastActive > ROOM_TTL_MS) rooms.delete(code);
  }
}, 25_000);

server.listen(PORT, () => console.log(`Спас: сервер на http://localhost:${PORT}`));

// Последняя линия защиты: случайная ошибка пишется в лог, а не закрывает все комнаты.
process.on('uncaughtException', (e) => console.error('Необработанная ошибка', e));
process.on('unhandledRejection', (e) => console.error('Необработанный промис', e));

// pm2 при перезапуске шлёт SIGINT/SIGTERM: аккуратно закрываем соединения.
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    console.log(`Спас: получен ${sig}, останавливаюсь`);
    for (const ws of wss.clients) ws.close(1012, 'Сервер перезапускается');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
