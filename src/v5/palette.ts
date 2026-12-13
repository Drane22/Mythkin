import type { Rng } from './rng';
import { METALS, type Mythos } from './mythos';
import type { Palette } from './types';

/** OKLCH → sRGB hex, reducing chroma until the colour fits the gamut. */
export function oklch(L: number, C: number, hDeg: number): string {
  for (let c = C; c >= 0; c -= 0.005) {
    const rgb = oklchToRgb(L, c, hDeg);
    if (rgb.every((v) => v >= -0.001 && v <= 1.001)) return toHex(rgb);
  }
  return toHex(oklchToRgb(L, 0, hDeg));
}

function oklchToRgb(L: number, C: number, hDeg: number): number[] {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055));
}

function toHex(rgb: number[]): string {
  return '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
}

/** sRGB hex → [L, C, h°] in OKLCH. */
export function toOklch(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * lin[0] + 0.5363325363 * lin[1] + 0.0514459929 * lin[2]);
  const m = Math.cbrt(0.2119034982 * lin[0] + 0.6806995451 * lin[1] + 0.1073969566 * lin[2]);
  const s = Math.cbrt(0.0883024619 * lin[0] + 0.2817188376 * lin[1] + 0.6299787005 * lin[2]);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}

const wrap = (h: number) => ((h % 360) + 360) % 360;

/** Harmonious random palette: any skin hue, accents from colour-wheel relationships or the mythology's hints. */
export function makePalette(r: Rng, myth: Mythos, wild: number): Palette {
  const skinHue = r.range(0, 360);
  const mode = r.weighted({ pale: 40 - wild * 4, muted: 35, vivid: 25 + wild * 6 });
  const [sL, sC] = mode === 'pale'
    ? [r.range(0.84, 0.93), r.range(0.012, 0.045)]
    : mode === 'muted'
      ? [r.range(0.6, 0.8), r.range(0.04, 0.1)]
      : [r.range(0.58, 0.76), r.range(0.1, 0.16)];

  const accentHue = r.chance(0.5)
    ? wrap(r.pick(myth.accentHues) + r.range(-12, 12))
    : wrap(skinHue + r.pick([180, 150, 210, 120, -120, 40, -40]) + r.range(-10, 10));
  const accentL = sL > 0.8 ? r.range(0.48, 0.62) : r.range(0.4, 0.55);
  const accent = oklch(accentL, r.range(0.11, 0.17), accentHue);
  const accent2Hue = wrap(accentHue + r.pick([30, -30, 60, 180]));
  const accent2 = oklch(r.range(0.32, 0.48), r.range(0.06, 0.12), accent2Hue);

  const hornMode = r.weighted({ bone: 5, accent: 3, dark: 2 });
  const horn = hornMode === 'bone' ? oklch(0.86, 0.035, 80) : hornMode === 'accent' ? oklch(accentL + 0.05, 0.13, accentHue) : oklch(0.32, 0.03, skinHue);

  const irisHue = wrap(r.pick([85, 30, 190, 140, 300, 20, 60]) + r.range(-8, 8));
  return {
    skin: oklch(sL, sC, skinHue),
    skinShade: oklch(sL - 0.17, sC + 0.025, wrap(skinHue + 8)),
    belly: oklch(Math.min(0.96, sL + 0.06), sC * 0.6, skinHue),
    accent,
    accent2,
    metal: METALS[myth.metal],
    horn,
    eyeWhite: r.chance(0.75) ? oklch(0.95, 0.015, 90) : oklch(0.88, 0.08, 95),
    iris: oklch(r.range(0.6, 0.74), 0.15, irisHue),
    pupil: oklch(0.13, 0.02, skinHue),
    mouth: oklch(0.2, 0.07, wrap(r.range(5, 25))),
    gum: oklch(0.6, 0.12, wrap(r.range(0, 12))),
    tongue: oklch(r.range(0.5, 0.6), 0.14, wrap(r.range(4, 18))),
    teeth: oklch(0.93, 0.03, 88),
    paper: oklch(0.9, 0.025, 85),
    ink: oklch(0.42, 0.14, 25),
  };
}
