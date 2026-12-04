// Детерминированный генератор случайных чисел (mulberry32): одинаковое зерно — одинаковая раздача.

export function nextRandom(state: number): [value: number, nextState: number] {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

export function shuffle<T>(items: readonly T[], state: number): [T[], number] {
  const a = [...items];
  let s = state;
  for (let i = a.length - 1; i > 0; i--) {
    let r: number;
    [r, s] = nextRandom(s);
    const j = Math.floor(r * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return [a, s];
}

export function randomInt(max: number, state: number): [number, number] {
  const [r, s] = nextRandom(state);
  return [Math.floor(r * max), s];
}
