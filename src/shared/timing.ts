// Длительности анимаций. Стол и боты пользуются одними числами, чтобы боты ждали конца анимации.

/** Карты взятки лежат, потом уезжают к забравшему (совпадает с CSS-анимацией collect). */
export const COLLECT_MS = 1600;
/** Между картами добора. */
export const DRAW_STEP = 300;
/** Полёт одной карты. */
export const FLY_MS = 450;
/** Пауза на «открыл новый козырь». */
export const REVEAL_HOLD = 1800;
/** Между картами раздачи. */
export const DEAL_STEP = 80;

/** Когда стартует i-я карта добора (после открытия козыря — пауза). */
export function drawDelay(i: number, revealIndex: number): number {
  return COLLECT_MS + i * DRAW_STEP + (revealIndex >= 0 && i > revealIndex ? REVEAL_HOLD : 0);
}

/** Сколько длится вся анимация после взятки. */
export function afterTrickMs(draws: { reveal: boolean }[]): number {
  if (draws.length === 0) return COLLECT_MS;
  const rev = draws.findIndex((d) => d.reveal);
  return drawDelay(draws.length - 1, rev) + FLY_MS + (rev === draws.length - 1 ? REVEAL_HOLD : 0);
}

/** Сколько длится раздача. */
export function dealMs(cards: number): number {
  return cards * DEAL_STEP + FLY_MS;
}

/** Последняя взятка раздачи лежит на столе дольше, чтобы было видно, кто бил и кто закрыл. */
export const FINAL_COLLECT_MS = 3200;
/** Итоги раздачи показываем, когда последняя взятка уже уехала. */
export const RESULTS_DELAY = FINAL_COLLECT_MS + 400;
