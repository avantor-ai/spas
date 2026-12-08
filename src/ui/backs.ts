// Три рубашки, нарисованные с нуля в SVG: чёрная с золотом, бело-синяя, красная с золотом.

export type BackKind = 'black' | 'blue' | 'red';
/** Бело-синюю убрали из выбора (не понравилась); рисунок остаётся для старых настроек. */
export const BACKS: BackKind[] = ['black', 'red'];

const STYLE: Record<BackKind, { bg: string; fg: string; fg2: string }> = {
  black: { bg: '#1c2230', fg: '#d4a72c', fg2: '#8a6a12' },
  blue: { bg: '#fbfaf6', fg: '#1d3f8f', fg2: '#d1a73a' },
  red: { bg: '#e8452c', fg: '#c9a03c', fg2: '#3a1a10' },
};

function rosette(x: number, y: number, r: number, c: string, c2: string): string {
  let s = `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${c}" stroke-width="1.4"/>`
    + `<circle cx="${x}" cy="${y}" r="${r * 0.78}" fill="none" stroke="${c}" stroke-width=".6" stroke-dasharray="1.2 1.2"/>`;
  for (let k = 0; k < 12; k++) {
    s += `<ellipse cx="${x}" cy="${y - r * 0.42}" rx="${r * 0.12}" ry="${r * 0.3}" fill="${k % 2 ? c : c2}" transform="rotate(${k * 30} ${x} ${y})"/>`;
  }
  return s + `<circle cx="${x}" cy="${y}" r="${r * 0.18}" fill="${c}"/>`;
}

function curl(x: number, y: number, s: number, c: string, fx: number, fy: number): string {
  return `<path transform="translate(${x} ${y}) scale(${s * fx} ${s * fy})" d="M0 0 C3 -7 12 -8 14 -2 C15 2 11 5 8 3 C6 1.5 7 -1 9 -1 M0 0 C-2 5 2 10 7 9" fill="none" stroke="${c}" stroke-width="1.3" stroke-linecap="round"/>`;
}

function corners(c: string, s: number): string {
  const pts: [number, number, number, number][] = [[1, 1, 12, 12], [-1, 1, 88, 12], [1, -1, 12, 128], [-1, -1, 88, 128]];
  return pts.map(([fx, fy, x, y]) => curl(x, y, s, c, fx, fy) + curl(x, y, s * 0.7, c, fx, fy)).join('');
}

let uid = 0;

export function backSvg(kind: BackKind): string {
  const t = STYLE[kind];
  const id = `bp${uid++}`;
  let p = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140" width="100%" height="100%" preserveAspectRatio="none" style="display:block">`
    + `<defs><pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M1 5 C3 1 7 1 7 4 C7 6 5 6.5 4.5 5.5 M9 5 C7 9 3 9 3 6" fill="none" stroke="${t.fg}" stroke-width=".9"/></pattern></defs>`
    + `<rect width="100" height="140" rx="8" fill="#fff"/><rect x="5" y="5" width="90" height="130" rx="4" fill="${t.bg}"/>`;

  if (kind === 'black') {
    p += `<rect x="7" y="7" width="86" height="126" rx="3" fill="url(#${id})"/>`
      + `<rect x="17" y="17" width="66" height="106" fill="${t.bg}" stroke="${t.fg}" stroke-width="1.2"/>`
      + `<rect x="7.5" y="7.5" width="85" height="125" rx="3" fill="none" stroke="${t.fg}" stroke-width="1"/>`
      + `<rect x="20" y="20" width="60" height="100" fill="none" stroke="${t.fg2}" stroke-width=".6"/>`
      + rosette(50, 46, 13, t.fg, t.fg2) + rosette(50, 70, 13, t.fg, t.fg2) + rosette(50, 94, 13, t.fg, t.fg2)
      + corners(t.fg, 0.9);
  } else if (kind === 'blue') {
    p += `<rect x="9" y="9" width="82" height="122" rx="3" fill="none" stroke="${t.fg}" stroke-width="1.6"/>`
      + `<rect x="13" y="13" width="74" height="114" rx="10" fill="none" stroke="${t.fg}" stroke-width=".7" stroke-dasharray="1.5 1.6"/>`;
    for (const [fx, fy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const cx = 50, cy = 70;
      p += curl(cx + fx * 3, cy + fy * 4, 1.6, t.fg, fx, fy)
        + curl(cx + fx * 6, cy + fy * 22, 1.3, t.fg, fx, fy)
        + curl(cx + fx * 4, cy + fy * 40, 1.1, t.fg, fx, -fy)
        + `<circle cx="${cx + fx * 26}" cy="${cy + fy * 14}" r="2.2" fill="${t.fg}"/>`
        + `<path d="M${cx + fx * 20} ${cy + fy * 34} l${fx * 4} ${fy * -4} l${fx * 4} ${fy * 4} l${fx * -4} ${fy * 4}z" fill="${t.fg2}"/>`;
    }
    p += `<path d="M43 64 Q50 54 57 64 Q50 70 43 64Z M43 76 Q50 86 57 76 Q50 70 43 76Z" fill="${t.fg2}" stroke="${t.fg}" stroke-width=".8"/>`
      + corners(t.fg2, 1.1);
  } else {
    p += `<rect x="9" y="9" width="82" height="122" fill="none" stroke="${t.fg2}" stroke-width="1.2"/>`;
    for (let i = 0; i < 4; i++) {
      for (const [x, y] of [[14 + i * 24, 14], [14 + i * 24, 126]]) {
        p += `<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" fill="${t.fg2}"/><circle cx="${x}" cy="${y}" r="2.2" fill="${t.bg}"/>`;
      }
    }
    for (const [o, fy] of [[0, 1], [140, -1]]) {
      const y = o + fy * 45;
      p += `<path d="M50 ${y + fy * 22} C30 ${y + fy * 6} 26 ${y - fy * 14} 40 ${y - fy * 18} C46 ${y - fy * 19} 50 ${y - fy * 12} 50 ${y - fy * 10} C50 ${y - fy * 12} 54 ${y - fy * 19} 60 ${y - fy * 18} C74 ${y - fy * 14} 70 ${y + fy * 6} 50 ${y + fy * 22}Z" fill="${t.bg}" stroke="${t.fg}" stroke-width="2.2"/>`
        + rosette(50, y - fy * 2, 7, t.fg, t.fg2)
        + curl(50, y + fy * 24, 1, t.fg, 1, fy) + curl(50, y + fy * 24, 1, t.fg, -1, fy);
    }
    p += corners(t.fg, 1);
  }
  return p + `</svg>`;
}

/** Кэш готовых картинок рубашек (data URL), чтобы не перерисовывать SVG для каждой карты. */
const cache = new Map<BackKind, string>();
export function backUrl(kind: BackKind): string {
  let u = cache.get(kind);
  if (!u) {
    u = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(backSvg(kind))}`;
    cache.set(kind, u);
  }
  return u;
}
