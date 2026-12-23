import QRCode from 'qrcode';
import { MYTHOS } from '../v5/mythos';
import type { Genome, Rarity } from '../v5/types';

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

export interface CardInput { genome: Genome; art: HTMLCanvasElement; url: string }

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

export async function renderCard({ genome: g, art, url }: CardInput, format: CardFormat): Promise<HTMLCanvasElement> {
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
  const bands = g.rarity === 'MYTHIC' || g.shiny
    ? ['#ea87ca', '#fff4ac', '#7efaff', '#b790ff', '#fff', '#a5ffbc', '#ff8cda']
    : [tone, '#ffffff', tone, '#342c43', tone, '#fff', tone];
  bands.forEach((c, i) => metal.addColorStop(i / (bands.length - 1), c));
  ctx.fillStyle = metal;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#110f1c';
  ctx.fillRect(14, 14, w-28, h-28);
  pixelFrame(ctx, M, M, w - 2 * M, h - 2 * M, P, metal);
  pixelFrame(ctx, M + P * 2, M + P * 2, w - 2 * M - P * 4, h - 2 * M - P * 4, P / 2, '#ffffff18');

  // Art window: the live pixel frame scaled by a whole number so pixels stay square.
  const footer = format === 'square' ? 250 : 300;
  const ax = M + P * 3, ay = M + P * 3, aw = w - 2 * ax, ah = h - ay - footer;
  const k = Math.max(1, Math.ceil(Math.max(aw / art.width, ah / art.height)));
  const dw = art.width * k, dh = art.height * k;
  ctx.save();
  ctx.beginPath(); ctx.rect(ax, ay, aw, ah); ctx.clip();
  const center = Number(art.dataset.center ?? 0.5);
  const offset = Math.min(0, Math.max(ah - dh, ah * 0.48 - dh * center));
  ctx.drawImage(art, Math.round(ax + (aw - dw) / 2), Math.round(ay + offset), dw, dh);
  const gloss = ctx.createLinearGradient(ax, ay, ax + aw, ay + ah);
  gloss.addColorStop(0, tone + '36');
  gloss.addColorStop(.28, '#ffffff00');
  gloss.addColorStop(.7, '#ffffff00');
  gloss.addColorStop(1, tone + '30');
  ctx.fillStyle = gloss;
  ctx.fillRect(ax, ay, aw, ah);
  ctx.restore();
  pixelFrame(ctx, ax - P / 2, ay - P / 2, aw + P, ah + P, P / 2, ink);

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
  const qs = footer - 110;
  const qx = w - ax - qs, qy = h - M - P * 3 - qs - 18;
  ctx.drawImage(qr, qx, qy, qs, qs);

  const tx = ax, tw = qx - tx - 32;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#efe8da';
  const size = fitText(ctx, g.name.toUpperCase(), tw, format === 'square' ? 56 : 78);
  ctx.fillText(g.name.toUpperCase(), tx, ay + ah + 54 + size * 0.75);
  ctx.font = `400 30px ${FONT}`;
  ctx.fillStyle = typeof ink === 'string' ? ink : '#ffd76a';
  ctx.fillText(`${MYTHOS[g.mythology].label} MYTH`, tx, ay + ah + 72 + size * 0.75 + 36);
  ctx.fillStyle = '#9a94a8';
  fitText(ctx, traitLine(g), tw, 22, 400);
  ctx.fillText(traitLine(g), tx, ay + ah + 72 + size * 0.75 + 80);
  ctx.font = `400 18px ${FONT}`;
  ctx.fillStyle = '#6c6779';
  ctx.textAlign = 'right';
  ctx.fillText('MYTHKIN', qx + qs, qy + qs + 26);
  return canvas;
}
