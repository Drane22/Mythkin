import { stream, normalizeName } from '../v5/rng';
import type { Genome, Rarity } from '../v5/types';
import { GIVEN_NAMES } from './names';
import type { Summon } from './links';
import { RARITIES } from '../v5/types';
import { MYTHOS } from '../v5/mythos';

export interface Find extends Summon {
  rarity: Rarity;
  mythology: Genome['mythology'];
  shiny: boolean;
  favorite: boolean;
  best: number;
  portrait?: string;
}

const KEY = 'mythkin:v5:album';
export const idOf = (s: Summon) => normalizeName(s.name) + ':' + s.salt;
export function dayKey(date = new Date()) {
  return [date.getFullYear(), date.getMonth()+1, date.getDate()].join('-');
}

export function pack(day: string): Summon[] {
  const rng = stream(day, 'three-seals');
  const names = [...GIVEN_NAMES];
  return Array.from({ length: 3 }, () => ({
    name: names.splice(rng.int(0, names.length - 1), 1)[0],
    salt: rng.int(1, 9998),
  }));
}

export function loadAlbum(): Find[] {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(data)) return data.filter(f => f && typeof f.name === 'string' &&
      Number.isInteger(f.salt) && f.salt >= 0 && f.salt <= 9999 && RARITIES.includes(f.rarity) &&
      Object.hasOwnProperty.call(MYTHOS, f.mythology) && typeof f.favorite === 'boolean' &&
      Number.isInteger(f.best) && (!f.portrait || /^data:image\/(webp|png);base64,/.test(f.portrait)));
  } catch { /* Storage may be unavailable in a private window. */ }
  return [];
}

export function saveAlbum(album: Find[]) {
  // Only keep the most recent portraits on disk. Every roll remains reproducible.
  try {
    localStorage.setItem(KEY, JSON.stringify(album.map((f,i) => i < 80 ? f : {...f, portrait: undefined})));
    return true;
  } catch {
    try {
      localStorage.setItem(KEY, JSON.stringify(album.map(f => ({...f, portrait: undefined}))));
      return true;
    } catch { return false; }
  }
}

export function collect(album: Find[], g: Genome, portrait?: string) {
  const key = idOf(g);
  const old = album.find(f => idOf(f) === key);
  const { name, salt, rarity, mythology, shiny } = g;
  const entry: Find = { name, salt, rarity, mythology, shiny, favorite: old?.favorite ?? false,
    best: old?.best ?? 0, portrait: portrait ?? old?.portrait };
  return [entry, ...album.filter(f => idOf(f) !== key)];
}

export function portrait(art: HTMLCanvasElement) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 112;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const size = Math.min(art.width, art.height * .69);
  const top = Math.max(0, Math.min(art.height - size, art.height * Number(art.dataset.center ?? .5) - size / 2));
  c.drawImage(art, (art.width - size)/2, top, size, size, 0, 0, 112, 112);
  return canvas.toDataURL('image/webp', .84);
}
