// Pixel sprites for the rarity reveals. Each sprite is rows of palette keys: '.' is transparent, '1'..'4' index the
// colours passed when it is drawn, so one sprite can be recoloured per tier.

export const SPRITES = {
  spark: [
    '..1..',
    '..2..',
    '12321',
    '..2..',
    '..1..',
  ],
  star: [
    '.1.',
    '121',
    '.1.',
  ],
  puff: [
    '..11..',
    '.1221.',
    '122221',
    '122231',
    '.1231.',
    '..11..',
  ],
  leaf: [
    '...11',
    '..121',
    '.1231',
    '.121.',
    '1....',
  ],
  coin: [
    '.111.',
    '12221',
    '12321',
    '12221',
    '.111.',
  ],
  coinEdge: [
    '.1.',
    '121',
    '131',
    '121',
    '.1.',
  ],
  coinThin: [
    '1',
    '2',
    '3',
    '2',
    '1',
  ],
  crown: [
    '1...1...1',
    '21.121.12',
    '232232232',
    '222424222',
    '233333332',
    '111111111',
  ],
  feather: [
    '...1',
    '..12',
    '.123',
    '.122',
    '123.',
    '122.',
    '12..',
    '1...',
  ],
  gem: [
    '..1..',
    '.123.',
    '12341',
    '12221',
    '.121.',
    '..1..',
  ],
  ember: [
    '1',
    '2',
  ],
  runeA: [
    '1.1.1',
    '1.1.1',
    '.111.',
    '..1..',
    '..1..',
  ],
  runeB: [
    '111..',
    '1..1.',
    '111..',
    '1.1..',
    '1..1.',
  ],
  runeC: [
    '.111.',
    '1...1',
    '1.1.1',
    '1...1',
    '.111.',
  ],
  runeD: [
    '1...1',
    '.1.1.',
    '..1..',
    '.1.1.',
    '1...1',
  ],
  runeE: [
    '11111',
    '..1..',
    '.111.',
    '..1..',
    '11111',
  ],
} as const;

export type SpriteName = keyof typeof SPRITES;
export const RUNES: SpriteName[] = ['runeA', 'runeB', 'runeC', 'runeD', 'runeE'];

const cache = new Map<string, HTMLCanvasElement>();

/** The sprite rendered once per palette into a tiny canvas (drawn later with drawImage at integer positions). */
export function sprite(name: SpriteName, colors: string[]): HTMLCanvasElement {
  const key = name + colors.join();
  const hit = cache.get(key);
  if (hit) return hit;
  const rows = SPRITES[name];
  const c = document.createElement('canvas');
  c.width = rows[0].length; c.height = rows.length;
  const x = c.getContext('2d')!;
  rows.forEach((row, y) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    x.fillStyle = colors[Math.min(colors.length, Number(ch)) - 1];
    x.fillRect(i, y, 1, 1);
  }));
  cache.set(key, c);
  return c;
}
