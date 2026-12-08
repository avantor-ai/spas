import { type GameConfig, type Mode, MODES } from '../engine';
import type { BackKind } from './backs';

export interface Settings {
  mode: Mode;
  shaqa: GameConfig['shaqa'];
  back: BackKind;
  /** true — человек, false — бот. Место 0 — всегда человек. */
  humans: boolean[];
}

const BOT_NAMES = ['Айдос', 'Ержан', 'Марат', 'Дана', 'Асель'];

export const DEFAULT_SETTINGS: Settings = { mode: '2v2', shaqa: 'C', back: 'black', humans: [true, false, false, false, false, false] };

export function seatNames(s: Settings): string[] {
  const n = MODES[s.mode].seats;
  const humanCount = s.humans.slice(0, n).filter(Boolean).length;
  let bot = 0;
  let human = 0;
  return Array.from({ length: n }, (_, i) => {
    if (!s.humans[i]) return BOT_NAMES[bot++];
    human++;
    return humanCount > 1 ? `Игрок ${human}` : 'Вы';
  });
}

const KEY = 'spas.settings';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s: Settings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      if (s.back === 'blue') s.back = 'black';
      return s;
    }
  } catch {
    /* хранилище недоступно — берём настройки по умолчанию */
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* не страшно */
  }
}
