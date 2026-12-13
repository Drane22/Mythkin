import { useEffect, useRef } from 'react';
import type { Stage } from '../v5/stage';
import type { Rarity } from '../v5/types';
import { RUNES, sprite, type SpriteName } from './revealSprites';

/*
 * The rarity reveal: a pixel-sprite animation drawn over the stage at the stage's own pixel size, so it shares the
 * monster's chunky grid. Every tier has its own script, anchored to where the monster stands:
 *   Common     dust puffs kicked up from the feet
 *   Uncommon   leaves spiralling up around the body on a breeze
 *   Rare       a ring and a burst of blue stars
 *   Epic       a rune circle turning at the feet while lightning strikes
 *   Legendary  gold rays turning behind, a crown dropping onto the head and a shower of spinning coins
 *   Mythic     rainbow feathers spiralling up, prism rings and a falling star rain
 *   Forbidden  the night bleeds red, a giant eye opens over the monster, the ground cracks, glitches and ash
 * Shiny monsters get an extra sweep of glitter.
 */

const DURATION: Record<Rarity, number> = {
  COMMON: 1.1, UNCOMMON: 1.7, RARE: 1.6, EPIC: 2.1, LEGENDARY: 2.7, MYTHIC: 2.9, FORBIDDEN: 3.1,
};

interface Focus { x: number; y: number; head: number; feet: number; size: number }
type Rand = () => number;

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3;
/** Fade in over [a, b], hold, fade out over [c, d]. */
const env = (t: number, a: number, b: number, c: number, d: number) => (t < b ? clamp((t - a) / (b - a)) : 1 - clamp((t - c) / (d - c)));

// 4×4 ordered dither: pixels fade by disappearing in a pattern rather than by blending, which keeps the pixel look.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const shows = (x: number, y: number, alpha: number) => alpha > BAYER[(y & 3) * 4 + (x & 3)];

function hsl(h: number, s: number, l: number): string {
  return `hsl(${((h % 360) + 360) % 360} ${s}% ${l}%)`;
}

class Gfx {
  constructor(public c: CanvasRenderingContext2D, public W: number, public H: number) {}
  px(x: number, y: number, color: string, alpha = 1): void {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H || !shows(x, y, alpha)) return;
    this.c.fillStyle = color;
    this.c.fillRect(x, y, 1, 1);
  }
  sprite(name: SpriteName, colors: string[], x: number, y: number, alpha = 1): void {
    if (alpha <= 0.02) return;
    const s = sprite(name, colors);
    const X = Math.round(x - s.width / 2), Y = Math.round(y - s.height / 2);
    if (alpha >= 0.98) { this.c.drawImage(s, X, Y); return; }
    // Dithered fade: draw the sprite's pixels through the dither mask.
    const d = s.getContext('2d')!.getImageData(0, 0, s.width, s.height).data;
    for (let j = 0; j < s.height; j++) for (let i = 0; i < s.width; i++) {
      const k = (j * s.width + i) * 4;
      if (d[k + 3] && shows(X + i, Y + j, alpha)) { this.c.fillStyle = `rgb(${d[k]} ${d[k + 1]} ${d[k + 2]})`; this.c.fillRect(X + i, Y + j, 1, 1); }
    }
  }
  /** Bresenham line. */
  line(x0: number, y0: number, x1: number, y1: number, color: string, alpha = 1): void {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.px(x0, y0, color, alpha);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /** Pixel ellipse outline; colour may vary by angle. */
  ring(cx: number, cy: number, rx: number, ry: number, color: string | ((a: number) => string), alpha = 1, dotted = 0): void {
    const n = Math.max(12, Math.ceil(Math.PI * (rx + ry) * 1.2));
    for (let i = 0; i < n; i++) {
      if (dotted && i % dotted === 0) continue;
      const a = (i / n) * Math.PI * 2;
      this.px(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, typeof color === 'string' ? color : color(a), alpha);
    }
  }
  /** Per-pixel field over a box: f returns [r, g, b, alpha] or null. */
  field(x0: number, y0: number, x1: number, y1: number, f: (x: number, y: number) => [number, number, number, number] | null): void {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(this.W, Math.ceil(x1)); y1 = Math.min(this.H, Math.ceil(y1));
    if (x1 <= x0 || y1 <= y0) return;
    const img = this.c.getImageData(x0, y0, x1 - x0, y1 - y0), d = img.data;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const v = f(x, y);
      if (!v || !shows(x, y, v[3])) continue;
      const k = ((y - y0) * (x1 - x0) + (x - x0)) * 4;
      d[k] = v[0]; d[k + 1] = v[1]; d[k + 2] = v[2]; d[k + 3] = 255;
    }
    this.c.putImageData(img, x0, y0);
  }
}

/** Fixed random parameters per particle, so each frame is a pure function of time. */
function particles<T>(n: number, rand: Rand, make: (i: number, r: Rand) => T): T[] {
  return Array.from({ length: n }, (_, i) => make(i, rand));
}

type Script = (g: Gfx, t: number, f: Focus) => void;

function script(rarity: Rarity, rand: Rand): Script {
  switch (rarity) {
    case 'COMMON': {
      const puffs = particles(10, rand, (i, r) => ({ side: i % 2 ? 1 : -1, sp: 0.3 + r() * 0.5, up: r() * 0.25, d: r() * 0.15 }));
      return (g, t, f) => {
        for (const p of puffs) {
          const k = ease((t - p.d) / 0.8);
          if (t < p.d) continue;
          g.sprite('puff', ['#6e6878', '#a8a2b4', '#d6d0de'], f.x + p.side * (2 + k * p.sp * f.size), f.feet - k * p.up * f.size, 1 - clamp((t - p.d - 0.3) / 0.6));
        }
      };
    }
    case 'UNCOMMON': {
      const leaves = particles(12, rand, (i, r) => ({ a: (i / 12) * Math.PI * 2, d: r() * 0.35, h: r() }));
      const gusts = particles(6, rand, (_, r) => ({ y: r(), d: r() * 0.6, len: 3 + Math.floor(r() * 5) }));
      return (g, t, f) => {
        for (const s of gusts) {
          const k = (t - s.d) / 0.9;
          if (k < 0 || k > 1) continue;
          const x = f.x - f.size + k * f.size * 2, y = f.head + s.y * f.size;
          g.line(x, y, x + s.len, y, '#cfe9b4', 0.7 * (1 - k));
        }
        for (const l of leaves) {
          const k = clamp((t - l.d) / 1.3);
          if (t < l.d) continue;
          const a = l.a + k * 5, r = f.size * (0.35 + 0.15 * k);
          const x = f.x + Math.cos(a) * r, y = f.feet - k * f.size * (0.9 + l.h * 0.3);
          const front = Math.sin(a) > 0;
          g.sprite('leaf', front ? ['#2f6b2a', '#5fae4a', '#b8e27a'] : ['#1f4a1d', '#3f7f35', '#7fb85a'], x, y, 1 - clamp((k - 0.7) / 0.3));
        }
      };
    }
    case 'RARE': {
      const sparks = particles(22, rand, (_, r) => ({ a: r() * Math.PI * 2, sp: 0.55 + r() * 0.6, tw: r() * 10, d: r() * 0.12 }));
      return (g, t, f) => {
        const rk = ease(t / 0.7);
        g.ring(f.x, f.y, rk * f.size * 0.95, rk * f.size * 0.95, '#9fdcff', 1 - clamp((t - 0.3) / 0.5));
        g.ring(f.x, f.y, rk * f.size * 0.8, rk * f.size * 0.8, '#4aa8ff', 0.6 * (1 - clamp((t - 0.25) / 0.45)), 3);
        for (const s of sparks) {
          if (t < s.d) continue;
          const k = ease((t - s.d) / 0.9), r = k * s.sp * f.size;
          const x = f.x + Math.cos(s.a) * r, y = f.y + Math.sin(s.a) * r * 0.9;
          const fade = 1 - clamp((t - 0.8) / 0.7);
          const twinkle = Math.sin(t * 22 + s.tw) > -0.3;
          if (t < 0.6) g.sprite('spark', ['#4aa8ff', '#9fdcff', '#ffffff'], x, y, fade);
          else if (twinkle) g.sprite('star', ['#7fc6ff', '#ffffff'], x, y, fade);
        }
      };
    }
    case 'EPIC': {
      const runes = particles(8, rand, (i, r) => ({ a: (i / 8) * Math.PI * 2, s: RUNES[Math.floor(r() * RUNES.length)] }));
      const bolts = [0.12, 0.42, 0.95].map((at) => ({ at, xs: particles(9, rand, (_, r) => r() - 0.5), off: (rand() - 0.5) * 0.6 }));
      const motes = particles(16, rand, (_, r) => ({ x: r() - 0.5, sp: 0.3 + r() * 0.5, d: 0.4 + r() * 0.8 }));
      return (g, t, f) => {
        const open = ease(t / 0.35), out = 1 - clamp((t - 1.6) / 0.5);
        const cy = f.feet - clamp((t - 0.9) / 1) * f.size * 0.15;
        const rx = f.size * 0.62 * open, ry = rx * 0.32;
        g.ring(f.x, cy, rx, ry, '#c08aff', out);
        g.ring(f.x, cy, rx * 0.8, ry * 0.8, '#7a3fd6', out * 0.8, 4);
        for (const r of runes) {
          const a = r.a + t * 1.4, x = f.x + Math.cos(a) * rx * 0.9, y = cy + Math.sin(a) * ry * 0.9 - 4;
          g.sprite(r.s, [Math.sin(a) > 0 ? '#f0d8ff' : '#9a6ad8'], x, y, out * open);
        }
        for (const b of bolts) {
          const k = t - b.at;
          if (k < 0 || k > 0.16) continue;
          const x0 = f.x + b.off * f.size, steps = b.xs.length;
          let px = x0, py = 0;
          for (let i = 1; i <= steps; i++) {
            const nx = x0 + b.xs[i - 1] * f.size * 0.25 * (1 - i / steps), ny = (f.head - 2) * (i / steps);
            g.line(px, py, nx, ny, k < 0.06 ? '#ffffff' : '#d9b8ff');
            g.line(px + 1, py, nx + 1, ny, '#8a4fe8', 0.7);
            px = nx; py = ny;
          }
          if (k < 0.08) g.sprite('spark', ['#8a4fe8', '#d9b8ff', '#ffffff'], px, py);
        }
        for (const m of motes) {
          const k = (t - m.d) / 1;
          if (k < 0 || k > 1) continue;
          g.sprite('star', ['#b07aff', '#f0d8ff'], f.x + m.x * f.size * 1.1, f.feet - k * m.sp * f.size * 1.4, 1 - k);
        }
      };
    }
    case 'LEGENDARY': {
      const coins = particles(20, rand, (_, r) => ({ x: (r() - 0.5) * 2.2, d: r() * 0.9 + 0.35, vy: 0.2 + r() * 0.3, spin: r() * 6 }));
      return (g, t, f) => {
        const glow = env(t, 0, 0.35, 2.0, 2.7);
        // Turning god-rays behind the monster.
        const R = f.size * 1.5, cx = f.x, cy = f.y;
        g.field(cx - R, cy - R, cx + R, cy + R, (x, y) => {
          const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) / R;
          if (d > 1 || d < 0.18) return null;
          const a = Math.atan2(dy, dx);
          const ray = Math.sin(a * 9 + t * 0.9);
          if (ray < 0.55) return null;
          return [255, 214, 106, glow * (1 - d) * 0.5];
        });
        g.ring(cx, cy, ease((t - 0.85) / 0.5) * f.size * 1.1, ease((t - 0.85) / 0.5) * f.size * 1.1, '#ffd76a', t > 0.85 ? 1 - clamp((t - 1) / 0.5) : 0);
        // The crown drops onto the head with a little bounce, glints, then fades.
        const drop = clamp((t - 0.2) / 0.55), bounce = drop < 1 ? drop * drop : 1 - Math.abs(Math.sin((t - 0.75) * 10)) * 0.08 * (1 - clamp((t - 0.75) / 0.5));
        const crownY = -8 + (f.head + f.size * 0.1 - 4 + 8) * bounce;
        g.sprite('crown', ['#8a5a10', '#ffc94a', '#ffe9a8', '#ff4a6a'], cx, crownY, t < 0.2 ? 0 : 1 - clamp((t - 2.1) / 0.5));
        if (t > 0.8 && t < 1.05) g.sprite('spark', ['#ffc94a', '#fff2c4', '#ffffff'], cx + 4, crownY - 3);
        // Coins rain down, spin and bounce once on the ground line.
        for (const c of coins) {
          const k = t - c.d;
          if (k < 0) continue;
          const fall = k * k * 1.8 * f.size + k * c.vy * f.size;
          let y = -6 + fall;
          const floor = f.feet + 3;
          if (y > floor) { const over = y - floor; y = floor - Math.max(0, f.size * 0.18 - over * 0.6); }
          const frame = Math.floor((k * 12 + c.spin) % 4);
          const name: SpriteName = frame === 0 ? 'coin' : frame === 2 ? 'coinThin' : 'coinEdge';
          g.sprite(name, ['#8a5a10', '#ffc94a', '#fff2c4'], cx + c.x * f.size * 0.6, y, 1 - clamp((k - 1.2) / 0.4));
        }
      };
    }
    case 'MYTHIC': {
      const feathers = particles(12, rand, (i, r) => ({ a: (i / 12) * Math.PI * 2, h: i * 30, d: r() * 0.2 }));
      const stars = particles(28, rand, (_, r) => ({ x: r() * 1.4 - 0.2, d: r() * 1.8, sp: 0.5 + r() * 0.6, h: r() * 360 }));
      return (g, t, f) => {
        for (const [i, at] of [0.45, 0.75, 1.05].entries()) {
          const k = ease((t - at) / 0.7);
          if (t < at) continue;
          const r = k * f.size * (0.9 + i * 0.15);
          g.ring(f.x, f.y, r, r * 0.92, (a) => hsl((a * 180) / Math.PI + t * 240, 95, 68), 1 - clamp((t - at - 0.25) / 0.5));
        }
        for (const p of feathers) {
          const k = clamp((t - p.d) / 2.2);
          if (t < p.d) continue;
          const a = p.a + t * 3.2, rx = f.size * 0.55, ry = f.size * 0.18;
          const x = f.x + Math.cos(a) * rx, y = f.feet - k * f.size * 1.05 + Math.sin(a) * ry;
          const hue = p.h + t * 160;
          const front = Math.sin(a) > 0;
          g.sprite('feather', [hsl(hue, 90, front ? 40 : 28), hsl(hue, 95, front ? 62 : 45), hsl(hue + 40, 100, front ? 85 : 65)], x, y, env(t, p.d, p.d + 0.25, 2.3, 2.8));
        }
        for (const s of stars) {
          const k = (t - s.d) / 0.9;
          if (k < 0 || k > 1) continue;
          const x = (s.x - k * 0.25) * g.W, y = k * s.sp * g.H;
          g.sprite(k < 0.5 ? 'spark' : 'star', [hsl(s.h + t * 200, 100, 55), hsl(s.h + 60, 100, 75), '#ffffff'], x, y, 1 - k);
        }
      };
    }
    case 'FORBIDDEN': {
      const cracks = particles(6, rand, (i, r) => {
        const a = Math.PI * (0.05 + (i / 5) * 0.9) + (r() - 0.5) * 0.3;
        const pts: [number, number][] = [[0, 0]];
        let x = 0, y = 0, dir = a;
        for (let k = 0; k < 9; k++) { dir += (r() - 0.5) * 0.9; x += Math.cos(dir) * 0.12; y += Math.abs(Math.sin(dir)) * 0.035 + 0.01; pts.push([x, y]); }
        return { pts, d: 0.75 + r() * 0.25 };
      });
      const ash = particles(36, rand, (_, r) => ({ x: r(), d: r() * 2.2, sp: 0.15 + r() * 0.25, wob: r() * 10, hot: r() < 0.3 }));
      const glitches = particles(7, rand, (_, r) => ({ at: 0.7 + r() * 1.8, y: r(), h: 1 + Math.floor(r() * 3), w: 0.2 + r() * 0.6, x: r() }));
      return (g, t, f) => {
        const dark = env(t, 0, 0.6, 2.4, 3.1);
        // The night bleeds: a red vignette closing in from the edges.
        g.field(0, 0, g.W, g.H, (x, y) => {
          const dx = (x - f.x) / g.W * 1.4, dy = (y - f.y) / g.H, d = Math.hypot(dx, dy);
          const a = clamp((d - 0.42) / 0.45) * dark;
          if (a <= 0.02) return null;
          return d > 0.75 ? [24, 0, 4, a] : [120, 8, 12, a * 0.8];
        });
        // Cracks race out across the ground from the monster's feet.
        for (const c of cracks) {
          const k = clamp((t - c.d) / 0.45), n = Math.floor(k * (c.pts.length - 1));
          const fade = 1 - clamp((t - 2.5) / 0.6);
          for (let i = 0; i < n; i++) {
            const [ax, ay] = c.pts[i], [bx, by] = c.pts[i + 1];
            const X = (v: number) => f.x + v * f.size * 1.6, Y = (v: number) => f.feet + v * f.size * 1.6;
            g.line(X(ax), Y(ay) + 1, X(bx), Y(by) + 1, '#1a0000', fade);
            g.line(X(ax), Y(ay), X(bx), Y(by), i % 3 ? '#ff3a2a' : '#ffb04a', fade);
          }
        }
        // The eye: opens, blinks once, closes. Its iris tracks slowly; its pupil is a slit.
        const open = t < 0.3 ? 0 : t < 0.7 ? ease((t - 0.3) / 0.4) : t < 1.65 ? 1 : t < 1.75 ? 1 - (t - 1.65) / 0.1 : t < 1.85 ? (t - 1.75) / 0.1 : t < 2.3 ? 1 : 1 - ease((t - 2.3) / 0.45);
        if (open > 0.02) {
          const ex = f.x, ey = Math.max(10, f.head - f.size * 0.38), a = Math.max(14, f.size * 0.55), b = a * 0.42 * open;
          const look = Math.sin(t * 2.3) * a * 0.18;
          g.field(ex - a - 1, ey - b - 2, ex + a + 2, ey + b + 3, (x, y) => {
            const u = (x - ex) / a, lid = b * (1 - u * u);
            if (Math.abs(u) > 1 || lid <= 0) return null;
            const v = y - ey;
            if (Math.abs(v) > lid + 1) return null;
            if (Math.abs(v) > lid) return [255, 90, 74, 1];
            const ir = Math.hypot(x - ex - look, v) / (a * 0.42);
            if (ir < 1) {
              if (Math.abs(x - ex - look) < Math.max(1, a * 0.07)) return [0, 0, 0, 1];
              return ir > 0.8 ? [150, 10, 10, 1] : [255, 42, 42, 1];
            }
            return [42, 4, 6, 1];
          });
        }
        // Glitch slices: brief bars of split colour.
        for (const s of glitches) {
          if (Math.abs(t - s.at) > 0.05) continue;
          const y = Math.floor(s.y * g.H), x0 = s.x * g.W * 0.6, x1 = x0 + s.w * g.W;
          for (let j = 0; j < s.h; j++) { g.line(x0, y + j, x1, y + j, '#ff1a3a', 0.85); g.line(x0 + 2, y + j + s.h, x1 + 2, y + j + s.h, '#1affe0', 0.5); }
        }
        for (const p of ash) {
          const k = (t - p.d) / 1.4;
          if (k < 0 || k > 1) continue;
          g.sprite('ember', p.hot ? ['#ff8a3a', '#a0200a'] : ['#5a4a4e', '#2a2024'], p.x * g.W + Math.sin(t * 2 + p.wob) * 3, g.H * (1 - k * p.sp * 2.2), 1 - k);
        }
      };
    }
  }
}

function shinyScript(rand: Rand): Script {
  const bits = particles(10, rand, (_, r) => ({ o: r(), j: (r() - 0.5) * 0.3 }));
  return (g, t, f) => {
    const k = (t - 0.3) / 0.7;
    if (k < 0 || k > 1.3) return;
    for (const b of bits) {
      const p = k - b.o * 0.3;
      if (p < 0 || p > 1) continue;
      const x = f.x - f.size * 0.6 + p * f.size * 1.2, y = f.head + p * f.size + b.j * f.size;
      g.sprite(p < 0.5 ? 'spark' : 'star', ['#ffd1f5', '#fff6c4', '#ffffff'], x, y, 1 - p);
    }
  };
}

export function RarityReveal({ rarity, shiny, stage, host, onDone }: {
  rarity: Rarity; shiny: boolean; stage: Stage; host: HTMLElement; onDone: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const canvas = ref.current!;
    const c = canvas.getContext('2d')!;
    const g = new Gfx(c, 1, 1);
    let key = '';
    // Match the stage's box and pixel size (it renders ~185 pixels tall), so sprites sit on the monster's grid.
    // Checked every frame, so a resize or rotation mid-reveal keeps them aligned.
    const fit = () => {
      const r = host.getBoundingClientRect(), parent = canvas.parentElement!.getBoundingClientRect();
      const k = `${r.left - parent.left},${r.top - parent.top},${r.width},${r.height}`;
      if (k === key) return;
      key = k;
      const P = Math.max(2, Math.floor(r.height / 185));
      g.W = Math.ceil(r.width / P); g.H = Math.ceil(r.height / P);
      Object.assign(canvas.style, { left: `${r.left - parent.left}px`, top: `${r.top - parent.top}px`, width: `${g.W * P}px`, height: `${g.H * P}px` });
      canvas.width = g.W; canvas.height = g.H;
      c.imageSmoothingEnabled = false;
    };
    let seed = 0x9e3779b9 ^ (Date.now() & 0xffff);
    const rand: Rand = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0; return ((seed >>> 0) % 100000) / 100000; };
    const main = script(rarity, rand), extra = shiny ? shinyScript(rand) : null;
    const dur = DURATION[rarity] + (shiny ? 0.2 : 0);
    // The clock starts on the first drawn frame: if the page stalls right after mounting (a cold shader compile on
    // first load), the reveal still plays from its beginning instead of being skipped.
    let t0 = -1;
    let raf = 0;
    const frame = (now: number) => {
      if (t0 < 0) t0 = now;
      const t = (now - t0) / 1000;
      if (t > dur) { done.current(); return; }
      fit();
      const W = g.W, H = g.H;
      const fo = stage.focus();
      c.clearRect(0, 0, W, H);
      if (fo) {
        const f: Focus = { x: fo.x * W, y: fo.y * H, head: fo.head * H, feet: fo.feet * H, size: Math.max(20, fo.size * H) };
        main(g, t, f);
        extra?.(g, t, f);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [rarity, shiny, stage, host]);

  return <canvas ref={ref} className="reveal-fx" data-rarity={rarity} aria-hidden="true" />;
}
