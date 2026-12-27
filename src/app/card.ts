import QRCode from 'qrcode';
import { MYTHOS } from '../v5/mythos';
import type { Genome, Rarity } from '../v5/types';
import type { Frame } from './print';
import { displayName } from './links';

export type CardFormat = 'portrait' | 'square';
export const CARD_FORMATS: { id: CardFormat; label: string; w: number; h: number }[] = [
  { id: 'portrait', label: 'Portrait', w: 1080, h: 1350 },
  { id: 'square', label: 'Square', w: 1080, h: 1080 },
];

export const RARITY_INK: Record<Rarity, string> = {
  COMMON: '#c9c3d6', UNCOMMON: '#9be59b', RARE: '#7fd0ff', EPIC: '#c08aff',
  LEGENDARY: '#ffc94a', MYTHIC: '#ffffff', FORBIDDEN: '#ff5a4a',
};

const FONT = '"Silkscreen", ui-monospace, monospace';
const BG = '#07060a';

export interface CardInput { genome: Genome; art: HTMLCanvasElement; url: string; frame?: Frame; subjectHeight?: number }

// The same tiny block prints serve as studio swatches and ornaments on the export.
export const FRAMES = {
  classic: {
    label: 'Classic', base: '#141422', colors: ['#fff9dc', '#ffc96d', '#bc813e', '#f9e19e'],
    stamp: [
      '.....1.....', '....112....', '...11.22...', '..11...22..', '.11..1..22.',
      '11..112..22', '.42..2..23.', '..42...23..', '...42.23...', '....423....', '.....3.....',
    ],
  },
  bloom: {
    label: 'Bloom', base: '#103835', colors: ['#ffecac', '#ff9fbe', '#ea5789', '#70f2af'],
    stamp: [
      '....222....', '.22.122.22.', '.122222222.', '..2211123..', '..2211123..',
      '.222111223.', '.23.223.33.', '....233..44', '44...4..44.', '.44..4.44..', '...4444....',
    ],
  },
  ember: {
    label: 'Ember', base: '#45172a', colors: ['#fff9af', '#ffad3a', '#ff583e', '#ff7e70'],
    stamp: [
      '....4......', '....34.....', '....334..4.', '..433234.3.', '..33223333.',
      '.3322232334', '.3322122233', '.3222112233', '.322111223.', '..3211123..', '...32223...',
    ],
  },
  astral: {
    label: 'Astral', base: '#231952', colors: ['#fff4be', '#e9acff', '#9d77ff', '#71f5ff'],
    stamp: [
      '.....4.....', '.....4.....', '..3.414.3..', '....414....', '..4411144..',
      '44111111144', '..2211122..', '....212....', '..4.212.4..', '.....2.....', '.....3.....',
    ],
  },
};

function decorate(ctx: CanvasRenderingContext2D, frame: Frame, x: number, y: number, w: number, h: number) {
  const { colors, stamp, base } = FRAMES[frame];
  const seal = (cx: number, cy: number, scale: number) => {
    const px = (col: number, row: number) => ctx.fillRect(cx + scale * (col - 5), cy + scale * (row - 5), scale, scale);
    // Dark keyline keeps the sprite legible even on bright skies.
    ctx.fillStyle = base;
    stamp.forEach((line, j) => [...line].forEach((c, i) => {
      if (c !== '.') { px(i, j - 1); px(i, j + 1); px(i - 1, j); px(i + 1, j); }
    }));
    stamp.forEach((line, j) => [...line].forEach((c, i) => {
      if (c !== '.') { ctx.fillStyle = colors[Number(c) - 1]; px(i, j); }
    }));
  };
  // Insets follow the art window for both formats. Keep the centre clear for the creature.
  for (const sx of [-1, 1]) {
    const edge = sx === 1 ? x : x + w;
    for (const sy of [-1, 1]) {
      const rim = sy === 1 ? y : y + h;
      for (let i = 0; i < 5; i++) {
        const distance = 78 + i * 24, size = 17 - 2 * i;
        ctx.fillStyle = colors[i % 4];
        ctx.fillRect(edge + sx * distance - size / 2, rim - size / 2, size, size);
        ctx.fillRect(edge - size / 2, rim + sy * distance - size / 2, size, size);
      }
      seal(edge + sx * 9 - 5, rim + sy * 9 - 5, 10);
      seal(edge + sx * 105 - 2, rim + sy * 60 - 2, 4);
      seal(edge + sx * 45 - 1, rim + sy * 135 - 1, 2);
    }
    seal(edge - 3, y + h / 2 - 3, 6);
  }
}

/** Stepped pixel border: a thick frame with notched corners, like a sprite window. */
function pixelFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, px: number, fill: string | CanvasGradient) {
  ctx.fillStyle = fill;
  ctx.fillRect(x + px, y, w - 2 * px, px);
  ctx.fillRect(x + px, y + h - px, w - 2 * px, px);
  ctx.fillRect(x, y + px, px, h - 2 * px);
  ctx.fillRect(x + w - px, y + px, px, h - 2 * px);
}

function inkFor(g: Genome, ctx: CanvasRenderingContext2D, x: number, w: number): string | CanvasGradient {
  if (g.rarity !== 'MYTHIC') return RARITY_INK[g.rarity];
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  ['#ff9ad5', '#ffd76a', '#9affc0', '#9ad5ff', '#c69aff'].forEach((c, i, a) => grad.addColorStop(i / (a.length - 1), c));
  return grad;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number, size: number, weight = 700): number {
  for (; size > 10; size -= 2) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= max) break;
  }
  return size;
}

export function traitLine(g: Genome): string {
  const film = g.effects.filter((e) => !['glow', 'glitch', 'shadow'].includes(e));
  const bits = [`${g.skin} skin`, film.length ? `${film.join(' + ')} film` : null, g.temperament, g.shiny ? 'shiny' : null];
  return bits.filter(Boolean).join(' · ').toUpperCase();
}

export async function renderCard({ genome: g, art, url, frame = 'classic', subjectHeight }: CardInput, format: CardFormat): Promise<HTMLCanvasElement> {
  try { await document.fonts.load(`700 40px ${FONT}`); } catch { /* falls back to monospace */ }
  const { w, h } = CARD_FORMATS.find((f) => f.id === format)!;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, h);

  const P = 12, M = 36;
  const ink = inkFor(g, ctx, M, w - 2 * M);
  // A metallic bevel remains visible on the still PNG as well as in the tilt viewer.
  const metal = ctx.createLinearGradient(0, 0, w, h);
  const tone = RARITY_INK[g.rarity];
  const { base, colors } = FRAMES[frame];
  const [light, bright, shade, accent] = colors;
  const bands = frame !== 'classic'
    ? [light, bright, shade, accent, light, bright, shade, accent]
    : g.rarity === 'MYTHIC' || g.shiny
    ? ['#ea87ca', '#fff4ac', '#7efaff', '#b790ff', '#fff', '#a5ffbc', '#ff8cda']
    : [tone, '#ffffff', tone, '#342c43', tone, '#fff', tone];
  bands.forEach((c, i) => metal.addColorStop(i / (bands.length - 1), c));
  ctx.fillStyle = metal;
  ctx.fillRect(0, 0, w, h);
  const stock = ctx.createLinearGradient(0, h * .6, w, h);
  stock.addColorStop(0, BG);
  stock.addColorStop(.52, base);
  stock.addColorStop(1, BG);
  ctx.fillStyle = stock;
  ctx.fillRect(14, 14, w-28, h-28);
  pixelFrame(ctx, M, M, w - 2 * M, h - 2 * M, P, metal);
  pixelFrame(ctx, M + P * 2, M + P * 2, w - 2 * M - P * 4, h - 2 * M - P * 4, P / 2, '#ffffff18');

  // Crop to the art window with nearest-neighbor sampling.
  const footer = format === 'square' ? 292 : 326;
  const ax = M + P * 3, ay = M + P * 3, aw = w - 2 * ax, ah = h - ay - footer;
  const desired = subjectHeight ? ah * .65 / (subjectHeight * art.height) : aw / art.width;
  const k = Math.max(ah / art.height, aw * .78 / art.width, desired);
  const dw = Math.round(art.width * k), dh = Math.round(art.height * k);
  ctx.save();
  ctx.beginPath(); ctx.rect(ax, ay, aw, ah); ctx.clip();
  const center = Number(art.dataset.center ?? 0.5);
  const offset = Math.min(0, Math.max(ah - dh, ah * 0.48 - dh * center));
  const left = Math.round(ax + (aw - dw) / 2), top = Math.round(ay + offset);
  ctx.drawImage(art, left, top, dw, dh);
  // A narrow phone can have less scenery than the square print needs. Reflect only the
  // outermost backdrop on each side, keeping the monster intact and at the same scale.
  if (dw < aw) {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(art, -left, top, dw, dh);
    ctx.drawImage(art, -left - 2 * dw, top, dw, dh);
    ctx.restore();
  }
  const gloss = ctx.createLinearGradient(ax, ay, ax + aw, ay + ah);
  gloss.addColorStop(0, frame === 'classic' ? tone + '36' : accent + 'a0');
  gloss.addColorStop(.28, '#ffffff00');
  gloss.addColorStop(.7, '#ffffff00');
  gloss.addColorStop(1, frame === 'classic' ? tone + '30' : shade + 'a0');
  ctx.fillStyle = gloss;
  ctx.fillRect(ax, ay, aw, ah);
  ctx.restore();
  pixelFrame(ctx, ax - P / 2, ay - P / 2, aw + P, ah + P, P / 2, frame === 'classic' ? ink : metal);
  if (frame !== 'classic') decorate(ctx, frame, ax, ay, aw, ah);

  // Rarity banner across the bottom of the art.
  const label = `${g.rarity}${g.shiny ? ' ✦' : ''}`;
  ctx.font = `700 30px ${FONT}`;
  const bw = ctx.measureText(label).width + 64, bh = 52;
  const bx = Math.round(w / 2 - bw / 2), by = ay + ah - bh / 2;
  ctx.fillStyle = BG; ctx.fillRect(bx - 6, by - 6, bw + 12, bh + 12);
  ctx.fillStyle = ink; ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = BG; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, by + bh / 2 + 2);

  // Name, mythology, traits, QR.
  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, url, { margin: 4, scale: 4, color: { dark: '#07060aff', light: '#e8e2d4ff' } });
  const qs = footer - 144;
  const qx = w - ax - qs - 20, qy = h - footer + 36;
  ctx.drawImage(qr, qx, qy, qs, qs);

  const tx = ax + 22, tw = qx - tx - 32;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#efe8da';
  const size = format === 'square' ? 58 : 78;
  const title = displayName(g).toUpperCase();
  fitText(ctx, title, tw, size);
  ctx.fillText(title, tx, ay + ah + 56 + size * 0.75, tw);
  ctx.font = `400 30px ${FONT}`;
  ctx.fillStyle = typeof ink === 'string' ? ink : '#ffd76a';
  ctx.fillText(`${MYTHOS[g.mythology].label} MYTH`, tx, h - 139);
  ctx.fillStyle = '#d4cfdf';
  fitText(ctx, traitLine(g), tw, 24, 400);
  ctx.fillText(traitLine(g), tx, h - 96);
  ctx.font = `400 18px ${FONT}`;
  ctx.fillStyle = '#ccc3d6';
  ctx.textAlign = 'center';
  ctx.fillText('MYTHKIN', qx + qs / 2, qy + qs + 26);
  return canvas;
}
