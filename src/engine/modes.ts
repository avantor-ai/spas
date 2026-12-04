// Режимы игры и их параметры (раздел 2 правил).

export type Mode = '1v1' | '2v2' | '3v3' | 'three';

export interface ModeSpec {
  seats: number;
  handSize: number;
  /** Лимит штрафных: кто набрал — проиграл. */
  limit: number;
  /** Досрочный проигрыш «всухую»: столько штрафных против 0. null — нет. */
  dryLimit: number | null;
  /** Порог «Спаса». */
  spas: number;
  teams: boolean;
}

export const MODES: Record<Mode, ModeSpec> = {
  '1v1': { seats: 2, handSize: 6, limit: 24, dryLimit: 12, spas: 41, teams: false },
  '2v2': { seats: 4, handSize: 6, limit: 24, dryLimit: 12, spas: 41, teams: true },
  '3v3': { seats: 6, handSize: 4, limit: 36, dryLimit: 18, spas: 41, teams: true },
  three: { seats: 3, handSize: 6, limit: 24, dryLimit: null, spas: 31, teams: false },
};

/** Финал режима «на троих» играется по правилам «1 на 1». */
export const THREE_FINAL: ModeSpec = MODES['1v1'];

/** Сторона, за которую играет место. В командных режимах напарники сидят через одного. */
export function sideOf(mode: Mode, seat: number): number {
  return MODES[mode].teams ? seat % 2 : seat;
}

export function sideCount(mode: Mode): number {
  return MODES[mode].teams ? 2 : MODES[mode].seats;
}
