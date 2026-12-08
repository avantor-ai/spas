// Автоматические ходы: боты, отключившиеся игроки и «побить нечем — отдаём взятку».
// Одна логика для игры на одном устройстве и для сервера.

import { type Action, type GameState, beatingSets, botAction, shaqaCard } from '../engine';
import { afterTrickMs, dealMs } from './timing';

/** Бот «думает» перед ходом. */
export const BOT_DELAY = 1300;
/** Сколько показываем «побить нечем», прежде чем отдать взятку. */
export const AUTO_PASS_DELAY = 1500;
/** Пауза после анимации добора, прежде чем зайти. */
export const AFTER_ANIM_PAUSE = 700;

const PLAYING = ['lead', 'respond', 'decide'];

/** Сколько ждать перед автоматическим ходом, чтобы не перебить анимации. */
function waitFor(g: GameState): number {
  const r = g.round;
  if (g.phase === 'lead' && r.lastTrick !== null) {
    return afterTrickMs(r.lastDraw.map((d) => ({ reveal: d.index === r.trumpChangeAt }))) + AFTER_ANIM_PAUSE;
  }
  if (g.phase === 'lead' && r.lastTrick === null && r.trick === null) {
    return dealMs(g.spec.handSize * g.active.length) + BOT_DELAY;
  }
  return BOT_DELAY;
}

/**
 * Какой ход сделать автоматически и через сколько мс, или null — ждём человека.
 * byBot — за место играет бот (или игрок отключился).
 */
export function autoMove(g: GameState, byBot: boolean): { action: Action; delay: number } | null {
  if (!PLAYING.includes(g.phase)) return null;
  const r = g.round;
  if (byBot) return { action: botAction(g), delay: waitFor(g) };
  // человеку нечем начать новый круг — отдаём взятку без лишней кнопки
  if (g.phase === 'decide' && beatingSets(r.hands[r.turn], r.trick!.top.cards, r.trump, shaqaCard(g.config)).length === 0) {
    return { action: { type: 'endTrick', player: r.turn }, delay: AUTO_PASS_DELAY };
  }
  return null;
}
