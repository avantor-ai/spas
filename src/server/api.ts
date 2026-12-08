// HTTP-запросы аккаунтов: /api/register, /api/login, /api/logout, /api/me, /api/leaderboard.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { RuleError } from '../engine';
import type { Accounts } from './accounts';

const MAX_BODY = 4 * 1024;
/** Не больше стольких попыток входа/регистрации с одного адреса за окно. */
const LIMIT = 20;
const WINDOW_MS = 10 * 60 * 1000;
const attempts = new Map<string, { n: number; until: number }>();

function tooMany(ip: string): boolean {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || a.until < now) {
    attempts.set(ip, { n: 1, until: now + WINDOW_MS });
    return false;
  }
  a.n += 1;
  return a.n > LIMIT;
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, a] of attempts) if (a.until < now) attempts.delete(ip);
}, WINDOW_MS).unref();

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new RuleError('Слишком большой запрос'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new RuleError('Неверный запрос'));
      }
    });
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

const bearer = (req: IncomingMessage) => (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');

/** Обрабатывает запрос, если он к /api/…; возвращает false для остальных адресов. */
export async function handleApi(req: IncomingMessage, res: ServerResponse, accounts: Accounts | null): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith('/api/')) return false;
  if (!accounts) {
    send(res, 503, { error: 'Аккаунты временно недоступны' });
    return true;
  }
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  try {
    const route = `${req.method} ${url.pathname}`;
    if (route === 'POST /api/register' || route === 'POST /api/login') {
      if (tooMany(ip)) return send(res, 429, { error: 'Слишком много попыток, подождите 10 минут' }), true;
      const body = await readJson(req);
      const out = route === 'POST /api/register'
        ? await accounts.register(body.username, body.password)
        : await accounts.login(body.username, body.password);
      send(res, 200, out);
    } else if (route === 'POST /api/logout') {
      await accounts.logout(bearer(req));
      send(res, 200, { ok: true });
    } else if (route === 'GET /api/me') {
      const user = await accounts.userByToken(bearer(req));
      if (!user) return send(res, 401, { error: 'Войдите снова' }), true;
      send(res, 200, await accounts.profile(user.id));
    } else if (route === 'GET /api/leaderboard') {
      send(res, 200, await accounts.leaderboard(url.searchParams.get('mode')));
    } else {
      send(res, 404, { error: 'Нет такого адреса' });
    }
  } catch (e) {
    if (e instanceof RuleError) send(res, 400, { error: e.message });
    else {
      console.error('Ошибка API', url.pathname, e);
      send(res, 500, { error: 'Что-то пошло не так' });
    }
  }
  return true;
}
