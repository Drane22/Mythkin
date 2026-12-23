import * as THREE from 'three';
import type { Rig } from './rig';
import type { Genome, SkinKind } from './types';

export interface ReliefHandle { dispose(): void }

/*
 * Surface relief: the skin type as real geometry.
 *
 * Every skin mesh (the meshes painted in the palette's skin / skinShade / belly colours) is welded, re-tessellated
 * to a target edge length and displaced along its normals by a skin-specific field evaluated in the monster's own
 * rest space (root space / monster height), so patterns run continuously across head, body and limbs and stay the
 * same size whatever the monster's scale. Units below are fractions of monster height: the monster renders ~112
 * low-res pixels tall, so 0.009 ≈ 1 pixel. Features are kept ≥ 3 px so they read as deliberate pixel shapes.
 *
 * Each vertex also gets a `cavity` attribute (-1 = deep groove, +1 = proud ridge) that effects.ts uses to darken
 * crevices and lighten ridges, so colour follows the relief instead of being stamped on top of it.
 *
 * The face is protected: displacement fades to zero around eyes, mouth decals, teeth and other small features on the
 * head, so they are never swallowed. dispose() restores every original geometry.
 */

// ───────────────────────── noise ─────────────────────────

function hash(x: number, y: number, z: number, s: number): number {
  let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791) ^ Math.imul(s | 0, 2654435761)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade5 = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise in [0, 1]. */
function vnoise(x: number, y: number, z: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade5(x - ix), fy = fade5(y - iy), fz = fade5(z - iz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash(ix, iy, iz, s), hash(ix + 1, iy, iz, s), fx), l(hash(ix, iy + 1, iz, s), hash(ix + 1, iy + 1, iz, s), fx), fy),
    l(l(hash(ix, iy, iz + 1, s), hash(ix + 1, iy, iz + 1, s), fx), l(hash(ix, iy + 1, iz + 1, s), hash(ix + 1, iy + 1, iz + 1, s), fx), fy),
    fz,
  );
}

interface Cell { f1: number; f2: number; id: number; key: number; cx: number; cy: number; cz: number }
const cell: Cell = { f1: 0, f2: 0, id: 0, key: 0, cx: 0, cy: 0, cz: 0 };

/** Cellular noise (in cell units): nearest / second-nearest feature distance, the nearest cell's id and feature point. */
function worley(x: number, y: number, z: number, s: number, jitter = 1): Cell {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let f1 = 9, f2 = 9, id = 0, key = 0, cx = 0, cy = 0, cz = 0;
  // A cell's feature point lies within ±jitter/2 of its centre: skip cells whose box is already farther than f2
  // (strictly-less updates below mean a skipped cell could never have changed the result).
  const h = 0.5 * jitter;
  const gap = (lo: number, v: number) => { const l = lo + 0.5 - h, u = lo + 0.5 + h; return v < l ? l - v : v > u ? v - u : 0; };
  for (let k = -1; k <= 1; k++) {
    const gz = gap(iz + k, z), gz2 = gz * gz;
    if (gz2 >= f2) continue;
    for (let j = -1; j <= 1; j++) {
      const gy = gap(iy + j, y), gyz2 = gy * gy + gz2;
      if (gyz2 >= f2) continue;
      for (let i = -1; i <= 1; i++) {
        const gx = gap(ix + i, x);
        if (gx * gx + gyz2 >= f2) continue;
        const a = ix + i, b = iy + j, c = iz + k;
        const px = a + 0.5 + (hash(a, b, c, s) - 0.5) * jitter;
        const py = b + 0.5 + (hash(a, b, c, s + 1) - 0.5) * jitter;
        const pz = c + 0.5 + (hash(a, b, c, s + 2) - 0.5) * jitter;
        const dx = px - x, dy = py - y, dz = pz - z;
        const q = dx * dx + dy * dy + dz * dz;
        if (q < f1) { f2 = f1; f1 = q; id = hash(a, b, c, s + 3); key = ((a & 1023) << 20) | ((b & 1023) << 10) | (c & 1023); cx = px; cy = py; cz = pz; }
        else if (q < f2) f2 = q;
      }
    }
  }
  cell.f1 = Math.sqrt(f1); cell.f2 = Math.sqrt(f2); cell.id = id; cell.key = key; cell.cx = cx; cell.cy = cy; cell.cz = cz;
  return cell;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ───────────────────────── surfaces ─────────────────────────

/** A welded triangle surface in normalised root space. */
interface Surf {
  pos: number[];   // xyz
  nrm: number[];   // xyz
  tri: number[];   // indices
}

function weld(geo: THREE.BufferGeometry, M: THREE.Matrix4, flip: boolean): Surf {
  const src = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const map = new Map<string, number>();
  const remap = new Int32Array(src.count);
  const pos: number[] = [];
  for (let i = 0; i < src.count; i++) {
    v.fromBufferAttribute(src, i).applyMatrix4(M);
    const k = `${Math.round(v.x * 2e4)},${Math.round(v.y * 2e4)},${Math.round(v.z * 2e4)}`;
    let n = map.get(k);
    if (n === undefined) { n = pos.length / 3; map.set(k, n); pos.push(v.x, v.y, v.z); }
    remap[i] = n;
  }
  const tri: number[] = [];
  const idx = geo.index;
  const count = idx ? idx.count : src.count;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = remap[idx ? idx.getX(i) : i], b = remap[idx ? idx.getX(i + 1) : i + 1], c = remap[idx ? idx.getX(i + 2) : i + 2];
    if (a === b || b === c || a === c) continue;
    if (flip) tri.push(a, c, b); else tri.push(a, b, c);
  }
  const s: Surf = { pos, nrm: [], tri };
  normals(s);
  return s;
}

function normals(s: Surf): void {
  const { pos, tri } = s;
  const n = new Float64Array(pos.length);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz; }
  }
  const out: number[] = new Array(pos.length);
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    out[i] = n[i] / l; out[i + 1] = n[i + 1] / l; out[i + 2] = n[i + 2] / l;
  }
  s.nrm = out;
}

function area(s: Surf): number {
  const { pos, tri } = s;
  let A = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    A += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return A;
}

const EMPTY = -2;

/** Open-addressing hash of undirected edges (lo, hi) → midpoint index (-1: edge short enough, not split). */
class EdgeTable {
  lo: Int32Array; hi: Int32Array; val: Int32Array; mask: number;
  constructor(edges: number) {
    let cap = 16;
    while (cap < edges * 2) cap <<= 1;
    this.lo = new Int32Array(cap); this.hi = new Int32Array(cap); this.val = new Int32Array(cap).fill(EMPTY); this.mask = cap - 1;
  }
  /** The slot holding (lo, hi), or the empty slot where it belongs. */
  slot(lo: number, hi: number): number {
    let i = (Math.imul(lo, 0x9e3779b1) ^ Math.imul(hi, 0x85ebca6b)) & this.mask;
    while (this.val[i] !== EMPTY && (this.lo[i] !== lo || this.hi[i] !== hi)) i = (i + 1) & this.mask;
    return i;
  }
}

/**
 * Split every edge longer than `target` until none is (or the pass limit is hit). New points sit on a curved
 * (PN-triangle style) edge, so coarse ellipsoids round out instead of staying faceted.
 */
function subdivide(s: Surf, target: number, passes = 6): void {
  const t2 = target * target;
  for (let pass = 0; pass < passes; pass++) {
    const { pos, nrm, tri } = s;
    const mids = new EdgeTable(tri.length);
    const mid = (a: number, b: number): number => {
      const lo = a < b ? a : b, hi = a < b ? b : a;
      const slot = mids.slot(lo, hi);
      const hit = mids.val[slot];
      if (hit !== EMPTY) return hit;
      const set = (v: number) => { mids.lo[slot] = lo; mids.hi[slot] = hi; mids.val[slot] = v; };
      const A = a * 3, B = b * 3;
      const dx = pos[B] - pos[A], dy = pos[B + 1] - pos[A + 1], dz = pos[B + 2] - pos[A + 2];
      if (dx * dx + dy * dy + dz * dz <= t2) { set(-1); return -1; }
      const w0 = dx * nrm[A] + dy * nrm[A + 1] + dz * nrm[A + 2];
      const w1 = -(dx * nrm[B] + dy * nrm[B + 1] + dz * nrm[B + 2]);
      let cx = -(w0 * nrm[A] + w1 * nrm[B]) / 8, cy = -(w0 * nrm[A + 1] + w1 * nrm[B + 1]) / 8, cz = -(w0 * nrm[A + 2] + w1 * nrm[B + 2]) / 8;
      const cl = Math.hypot(cx, cy, cz), lim = 0.2 * Math.hypot(dx, dy, dz);
      if (cl > lim) { cx *= lim / cl; cy *= lim / cl; cz *= lim / cl; }
      const n = pos.length / 3;
      pos.push((pos[A] + pos[B]) / 2 + cx, (pos[A + 1] + pos[B + 1]) / 2 + cy, (pos[A + 2] + pos[B + 2]) / 2 + cz);
      let nx = nrm[A] + nrm[B], ny = nrm[A + 1] + nrm[B + 1], nz = nrm[A + 2] + nrm[B + 2];
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      nrm.push(nx, ny, nz);
      set(n);
      return n;
    };
    const out: number[] = [];
    let split = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const v = [tri[t], tri[t + 1], tri[t + 2]];
      const m = [mid(v[0], v[1]), mid(v[1], v[2]), mid(v[2], v[0])];
      const k = (m[0] >= 0 ? 1 : 0) + (m[1] >= 0 ? 1 : 0) + (m[2] >= 0 ? 1 : 0);
      if (k === 0) { out.push(v[0], v[1], v[2]); continue; }
      split++;
      if (k === 3) {
        out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
        continue;
      }
      // Rotate so the pattern is canonical: edge 0 (v0→v1) is split, and for k = 2 also edge 1 (v1→v2).
      let r = 0;
      if (k === 1) r = m[0] >= 0 ? 0 : m[1] >= 0 ? 1 : 2;
      else r = m[0] >= 0 && m[1] >= 0 ? 0 : m[1] >= 0 && m[2] >= 0 ? 1 : 2;
      const a = v[r], b = v[(r + 1) % 3], c = v[(r + 2) % 3];
      const mab = m[r], mbc = m[(r + 1) % 3];
      if (k === 1) out.push(a, mab, c, mab, b, c);
      else out.push(mab, b, mbc, a, mab, mbc, a, mbc, c);
    }
    s.tri = out;
    if (!split) break;
  }
  normals(s);
}

// ───────────────────────── per-mesh frame ─────────────────────────

interface Frame {
  axis: THREE.Vector3;   // long axis (vertical when the part is roundish)
  radius: number;        // rough thickness of the part
  amp: number;           // amplitude scale: thin parts get gentler relief
}

/** Area-weighted principal axes of the surface: long axis and a thickness estimate from the thinnest spread. */
function frame(s: Surf): Frame {
  const { pos, tri } = s;
  let W = 0, mx = 0, my = 0, mz = 0;
  const cs: number[] = [];
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const w = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const x = (pos[a] + pos[b] + pos[c]) / 3, y = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
    cs.push(x, y, z, w);
    W += w; mx += x * w; my += y * w; mz += z * w;
  }
  W = W || 1; mx /= W; my /= W; mz /= W;
  const C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < cs.length; i += 4) {
    const d = [cs[i] - mx, cs[i + 1] - my, cs[i + 2] - mz], w = cs[i + 3] / W;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] += d[r] * d[c] * w;
  }
  const { values, vectors } = jacobi(C);
  const order = [0, 1, 2].sort((a, b) => values[b] - values[a]);
  const big = values[order[0]], mid = values[order[1]], small = Math.max(0, values[order[2]]);
  let axis = new THREE.Vector3(vectors[0 * 3 + order[0]], vectors[1 * 3 + order[0]], vectors[2 * 3 + order[0]]).normalize();
  if (big < mid * 1.6) axis = new THREE.Vector3(0, 1, 0);
  if (axis.y < 0) axis.negate();
  // A cylinder's cross-section spread is r/√2, a sphere's r/√3: ~1.6σ is a fair radius for either.
  const radius = 1.6 * Math.sqrt(Math.max(small, mid * 0.15));
  return { axis, radius, amp: clamp((radius - 0.012) / 0.08, 0.3, 1) };
}

/** Eigen-decomposition of a symmetric 3×3 (row-major). Columns of `vectors` are the eigenvectors. */
function jacobi(A: number[]): { values: number[]; vectors: number[] } {
  const a = A.slice();
  const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 24; sweep++) {
    let off = 0;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) off += Math.abs(a[p * 3 + q]);
    if (off < 1e-14) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      const apq = a[p * 3 + q];
      if (Math.abs(apq) < 1e-16) continue;
      const theta = (a[q * 3 + q] - a[p * 3 + p]) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k * 3 + p], akq = a[k * 3 + q];
        a[k * 3 + p] = c * akp - s * akq; a[k * 3 + q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p * 3 + k], aqk = a[q * 3 + k];
        a[p * 3 + k] = c * apk - s * aqk; a[q * 3 + k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k * 3 + p], vkq = v[k * 3 + q];
        v[k * 3 + p] = c * vkp - s * vkq; v[k * 3 + q] = s * vkp + c * vkq;
      }
    }
  }
  return { values: [a[0], a[4], a[8]], vectors: v };
}

// ───────────────────────── face protection ─────────────────────────

interface Anchor { x: number; y: number; z: number; r: number }
/** How far past a face feature the relief takes to fade back in (proud lips above an eye would hood it). */
const FACE_FADE = 0.075;

/** Relief scale near face features: 0 on them, back to 1 at FACE_FADE beyond. `hood` is the same for outward
 *  pushes, which fade back in over twice the distance so proud ridges never overhang an eye or the mouth. */
const prot = { f: 1, hood: 1 };
function protect(anchors: Anchor[], x: number, y: number, z: number): typeof prot {
  let f = 1, hood = 1;
  for (const a of anchors) {
    const dx = x - a.x, dy = y - a.y, dz = z - a.z, reach = a.r + FACE_FADE * 2;
    if (dx * dx + dy * dy + dz * dz > reach * reach * 1.000001) continue;
    const d = Math.hypot(dx, dy, dz);
    f = Math.min(f, smooth(a.r + 0.012, a.r + FACE_FADE, d));
    hood = Math.min(hood, smooth(a.r + 0.012, reach, d));
  }
  prot.f = f; prot.hood = hood;
  return prot;
}

/** The anchors whose protection radius reaches the box around these points (the others never affect them). */
function nearAnchors(anchors: Anchor[], pos: number[]): Anchor[] {
  if (!anchors.length) return anchors;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return anchors.filter((a) => {
    const reach = a.r + FACE_FADE * 2 + 1e-6;
    return a.x > x0 - reach && a.x < x1 + reach && a.y > y0 - reach && a.y < y1 + reach && a.z > z0 - reach && a.z < z1 + reach;
  });
}

// ───────────────────────── skins ─────────────────────────

// Edge length (fraction of monster height) the relief re-tessellates to. The monster is ~112 render pixels tall,
// so ~0.02 is a bit over two pixels: finer meshes cost build time (the pause on every summon) without showing.
const TARGET: Record<SkinKind, number> = {
  smooth: 0.034, scales: 0.019, fur: 0.016, bark: 0.019, stone: 0.02, slime: 0.021, feathers: 0.02, patched: 0.022,
};
// Fur keeps a finer mesh and a larger budget: its fuzzy silhouette is where the extra detail actually shows.
const BUDGET = 45_000, FUR_BUDGET = 75_000;

interface Ctx { skin: SkinKind; wear: number; seed: number; ox: number; oy: number; oz: number }

/** Per-vertex displacement along the normal (d) and cavity in [-1, 1]. */
interface Out { d: number; cav: number; dy: number }

function field(c: Ctx, fr: Frame, x: number, y: number, z: number, ny: number, o: Out): void {
  const S = c.seed;
  const px = x + c.ox, py = y + c.oy, pz = z + c.oz;
  let d = 0, cav = 0, dy = 0;
  switch (c.skin) {
    case 'smooth': {
      const n = vnoise(px / 0.13, py / 0.13, pz / 0.13, S) * 0.7 + vnoise(px / 0.06, py / 0.06, pz / 0.06, S + 5) * 0.3;
      d = (n - 0.5) * 0.024;
      cav = (n - 0.5) * 1.6;
      break;
    }
    case 'scales': {
      // Overlapping rows of round scales: each scale's lower lip stands proud of the top of the one below.
      const R = 0.058;
      const w = worley(px / R, (py / R) * 1.15, pz / R, S, 0.4);
      const vy = (py / R) * 1.15 - w.cy;
      const lip = clamp(0.5 - vy * 0.8, 0, 1);
      const edge = smooth(0, 0.16, w.f2 - w.f1);
      const h = edge * (0.2 + 0.8 * lip);
      d = 0.024 * h - 0.008 + (w.id - 0.5) * 0.004;
      cav = h * 2 - 1;
      break;
    }
    case 'feathers': {
      // Shingled plates hanging downward: a ramp that rises to a proud lower edge, then drops to the next row.
      const R = 0.07;
      const w = worley(px / R, (py / R) * 0.78, pz / R, S, 0.6);
      const vy = (py / R) * 0.78 - w.cy;
      const lip = clamp(0.55 - vy * 0.85, 0, 1);
      const edge = smooth(0, 0.12, w.f2 - w.f1);
      const h = edge * (0.12 + 0.88 * Math.pow(lip, 1.3));
      d = 0.028 * h - 0.008;
      cav = h * 2 - 1;
      break;
    }
    case 'fur': {
      // Shaggy clumps: irregular, vertically stretched locks whose lower ends hang proud, plus strand streaks.
      const ax = fr.axis;
      const along = px * ax.x + py * ax.y + pz * ax.z;
      const R = 0.05;
      const w = worley(px / R, (py / R) * 0.62, pz / R, S, 1);
      const vy = (py / R) * 0.62 - w.cy;
      const lip = clamp(0.5 - vy, 0, 1);
      const edge = smooth(0, 0.2, w.f2 - w.f1);
      const k = 0.85; // compress along the part's axis so streaks run with it
      const qx = px + ax.x * along * (k - 1), qy = py + ax.y * along * (k - 1), qz = pz + ax.z * along * (k - 1);
      const strand = vnoise((qx / 0.03) * 1.0, (qy / 0.03) * 0.3, (qz / 0.03) * 1.0, S + 7);
      const h = edge * Math.pow(lip, 1.4);
      d = 0.024 * h + (strand - 0.5) * 0.01 - 0.004;
      cav = clamp(h * 1.6 - 0.6 + (strand - 0.5) * 0.6, -1, 1);
      break;
    }
    case 'bark': {
      // Deep fissures running along the part, flat plates between them, the odd knot.
      const ax = fr.axis;
      const along = px * ax.x + py * ax.y + pz * ax.z;
      const k = 0.2;
      const qx = px + ax.x * along * (k - 1), qy = py + ax.y * along * (k - 1), qz = pz + ax.z * along * (k - 1);
      const n = vnoise(qx / 0.05, qy / 0.05, qz / 0.05, S) * 0.85 + vnoise(qx / 0.03, qy / 0.03, qz / 0.03, S + 3) * 0.15;
      // Flat-topped ridges between V fissures; the fissures are a couple of mesh edges wide so they never alias.
      const groove = 1 - smooth(0.03, 0.17, Math.abs(n - 0.5));
      const plate = vnoise(qx / 0.09, qy / 0.09, qz / 0.09, S + 9);
      d = 0.008 + (plate - 0.5) * 0.008 - 0.03 * groove;
      cav = clamp(0.35 - groove * 1.4 + (plate - 0.5) * 0.5, -1, 1);
      const R = 0.16;
      const w = worley(px / R, py / R, pz / R, S + 11, 0.8);
      if (w.id < 0.3) {
        const r = w.f1 * R;
        const ring = smooth(0.012, 0.022, r) * (1 - smooth(0.03, 0.045, r));
        const hole = 1 - smooth(0.004, 0.014, r);
        d += 0.02 * ring - 0.016 * hole;
        cav = clamp(cav + ring * 0.8 - hole * 1.5, -1, 1);
      }
      break;
    }
    case 'patched': {
      const R = 0.15;
      const w = worley(px / R, py / R, pz / R, S, 1);
      const seam = 1 - smooth(0.02, 0.1, w.f2 - w.f1);
      const lift = (w.id - 0.5) * 0.02 + 0.004;
      // Stitches: small bumps crossing the seam.
      const stitch = seam > 0.3 ? (Math.sin((px + py + pz) * 220) > 0.2 ? 1 : 0) : 0;
      d = lift * (1 - seam) - 0.012 * seam + 0.006 * stitch * seam;
      cav = clamp((w.id - 0.5) * 0.9 - seam * 1.3 + stitch * seam * 0.6, -1, 1);
      break;
    }
    case 'slime': {
      // Soft blobs, and drips hanging from every downward-facing surface.
      const n = vnoise(px / 0.08, py / 0.08, pz / 0.08, S) * 0.75 + vnoise(px / 0.035, py / 0.035, pz / 0.035, S + 2) * 0.25;
      d = (n - 0.42) * 0.03;
      cav = (n - 0.5) * 1.4;
      const R = 0.05;
      const w = worley(px / R, 0.37, pz / R, S + 5, 1);
      const down = smooth(-0.05, -0.55, ny) * smooth(0.04, 0.16, y);
      if (down > 0 && w.id > 0.3) {
        const r = w.f1 / 0.55;
        const len = (0.04 + 0.08 * hash(w.key, 1, 2, S)) * Math.max(0, 1 - r * r);
        dy = -len * down;
        cav += dy * 8;
      }
      break;
    }
    case 'stone':
      break; // handled per mesh (needs cell planes)
  }
  o.d = d; o.cav = cav; o.dy = dy;
}

/** Wear as geometry: dents everywhere, cracks as real grooves on stone. */
function wearAt(c: Ctx, x: number, y: number, z: number, o: Out): void {
  if (c.wear <= 0.01) return;
  const S = c.seed + 101;
  const px = x + c.ox, py = y + c.oy, pz = z + c.oz;
  const R = 0.065;
  const w = worley(px / R, py / R, pz / R, S, 1);
  if (w.id < c.wear * 0.32) {
    const dent = 1 - smooth(0.0, 0.5, w.f1);
    o.d -= 0.014 * c.wear * dent;
    o.cav -= dent * 0.9 * c.wear;
  }
  const crackK = c.skin === 'stone' ? 1 : c.skin === 'bark' || c.skin === 'scales' || c.skin === 'patched' ? 0.6 : 0.4;
  const n = vnoise(px / 0.09, py / 0.09, pz / 0.09, S + 4);
  const mask = smooth(0.45, 0.6, vnoise(px / 0.3, py / 0.3, pz / 0.3, S + 8));
  const crack = (1 - smooth(0.0, 0.035, Math.abs(n - 0.5))) * mask * c.wear * crackK;
  o.d -= 0.02 * crack;
  o.cav -= crack * 1.6;
}

// ───────────────────────── stone: faceted plates ─────────────────────────

const STONE_R = 0.085;

function stoneMesh(c: Ctx, s: Surf, fr: Frame, disp: Float64Array, cav: Float64Array): void {
  const { pos, nrm } = s;
  const n = pos.length / 3;
  const S = c.seed;
  const keys = new Int32Array(n), ids = new Float64Array(n), edge = new Float64Array(n);
  const acc = new Map<number, number[]>(); // key → [sx, sy, sz, snx, sny, snz, count, maxH placeholder]
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3] + c.ox, y = pos[i * 3 + 1] + c.oy, z = pos[i * 3 + 2] + c.oz;
    const w = worley(x / STONE_R, y / STONE_R, z / STONE_R, S, 0.9);
    keys[i] = w.key; ids[i] = w.id; edge[i] = (w.f2 - w.f1) * STONE_R * 0.5;
    let a = acc.get(w.key);
    if (!a) { a = [0, 0, 0, 0, 0, 0, 0]; acc.set(w.key, a); }
    a[0] += pos[i * 3]; a[1] += pos[i * 3 + 1]; a[2] += pos[i * 3 + 2];
    a[3] += nrm[i * 3]; a[4] += nrm[i * 3 + 1]; a[5] += nrm[i * 3 + 2]; a[6]++;
  }
  // Each plate: a plane through its centroid, tilted a little at random.
  const planes = new Map<number, number[]>();
  for (const [k, a] of acc) {
    const cx = a[0] / a[6], cy = a[1] / a[6], cz = a[2] / a[6];
    let nx = a[3] / a[6], ny = a[4] / a[6], nz = a[5] / a[6];
    const coh = Math.hypot(nx, ny, nz);
    const tx = hash(k, 7, 0, S) - 0.5, ty = hash(k, 8, 0, S) - 0.5, tz = hash(k, 9, 0, S) - 0.5;
    nx = nx / (coh || 1) + tx * 0.5; ny = ny / (coh || 1) + ty * 0.5; nz = nz / (coh || 1) + tz * 0.5;
    const l = Math.hypot(nx, ny, nz) || 1;
    planes.set(k, [cx, cy, cz, nx / l, ny / l, nz / l, smooth(0.35, 0.8, coh)]);
  }
  const lim = 0.034 * fr.amp;
  for (let i = 0; i < n; i++) {
    const pl = planes.get(keys[i])!;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const Nx = nrm[i * 3], Ny = nrm[i * 3 + 1], Nz = nrm[i * 3 + 2];
    const dn = Math.max(0.35, Nx * pl[3] + Ny * pl[4] + Nz * pl[5]);
    const toPlane = ((pl[0] - x) * pl[3] + (pl[1] - y) * pl[4] + (pl[2] - z) * pl[5]) / dn;
    const raise = 0.01 + (ids[i] - 0.5) * 0.022;
    const flat = clamp(toPlane, -lim, lim) * pl[6];
    const groove = 1 - smooth(0.004, 0.014, edge[i]);
    disp[i] = flat + raise - 0.026 * groove;
    cav[i] = clamp((ids[i] - 0.5) * 0.8 + 0.25 - groove * 1.6 + flat * 12, -1, 1);
  }
}

// ───────────────────────── fur tufts ─────────────────────────

/** Small blade-shaped locks standing out of the surface, hanging down on the sides and spiking up on top. */
function tufts(c: Ctx, s: Surf, fr: Frame, cav: number[], anchors: Anchor[], salt: number): void {
  const { pos, nrm, tri } = s;
  const S = c.seed + 300 + salt;
  const density = 420;
  const add: number[] = [];
  const nTri = tri.length;
  const P = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const N = (i: number) => new THREE.Vector3(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
  const down = new THREE.Vector3(0, -1, 0);
  for (let t = 0; t < nTri; t += 3) {
    const a = P(tri[t]), b = P(tri[t + 1]), cc = P(tri[t + 2]);
    const ar = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(cc, a)).length() * 0.5;
    const nAvg = N(tri[t]).add(N(tri[t + 1])).add(N(tri[t + 2])).normalize();
    const up = Math.max(0, nAvg.y);
    const want = ar * density * (0.55 + 1.1 * up);
    if (hash(t, salt, 1, S) >= want) continue;
    let u = hash(t, 2, 3, S), v = hash(t, 4, 5, S);
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const base = a.clone().multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(cc, v);
    if (protect(anchors, base.x, base.y, base.z).hood < 0.95) continue;
    if (base.y < 0.05) continue;
    const jit = new THREE.Vector3(hash(t, 6, 0, S) - 0.5, hash(t, 7, 0, S) - 0.5, hash(t, 8, 0, S) - 0.5);
    const D = nAvg.clone().addScaledVector(down, 0.95 * (1 - up)).addScaledVector(jit, 0.45).normalize();
    const L = (0.03 + 0.04 * hash(t, 9, 0, S)) * (0.5 + 0.5 * fr.amp);
    const W = (0.018 + 0.01 * hash(t, 10, 0, S)) * (0.6 + 0.4 * fr.amp);
    const T = new THREE.Vector3().crossVectors(D, nAvg);
    if (T.lengthSq() < 1e-6) T.set(1, 0, 0).cross(D);
    T.normalize();
    const B = new THREE.Vector3().crossVectors(T, D).normalize();
    base.addScaledVector(nAvg, -0.006);
    const tip = base.clone().addScaledVector(D, L);
    const ring = [
      base.clone().addScaledVector(T, W / 2), base.clone().addScaledVector(B, W * 0.28),
      base.clone().addScaledVector(T, -W / 2), base.clone().addScaledVector(B, -W * 0.28),
    ];
    const i0 = pos.length / 3;
    for (const r of ring) { pos.push(r.x, r.y, r.z); nrm.push(nAvg.x, nAvg.y, nAvg.z); cav.push(-0.7); }
    pos.push(tip.x, tip.y, tip.z); nrm.push(D.x, D.y, D.z); cav.push(0.9);
    for (let k = 0; k < 4; k++) {
      const p0 = i0 + k, p1 = i0 + ((k + 1) % 4), pt = i0 + 4;
      // Wind outward from the blade's axis.
      const A = P(p0), Bv = P(p1), C = P(pt);
      const fn = new THREE.Vector3().subVectors(Bv, A).cross(new THREE.Vector3().subVectors(C, A));
      const mid = A.add(Bv).multiplyScalar(0.5).sub(base);
      if (fn.dot(mid) >= 0) add.push(p0, p1, pt); else add.push(p1, p0, pt);
    }
  }
  for (const i of add) tri.push(i);
}

// ───────────────────────── apply ─────────────────────────

export function applyRelief(rig: Rig, g: Genome, skin: SkinKind, wear: number): ReliefHandle {
  const { targets, input } = collectRelief(rig, g, skin, wear);
  return installRelief(targets, sculpt(input));
}

export function collectRelief(rig: Rig, g: Genome, skin: SkinKind, wear: number) {
  const H = Math.max(0.4, rig.height);
  const skinHex = new Set([g.palette.skin, g.palette.skinShade, g.palette.belly].map((h) => new THREE.Color(h).getHexString()));
  const teethHex = new THREE.Color(g.palette.teeth).getHexString();
  const skipped = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.fxSkip) return true; return false; };

  // Rest-pose matrices (root space / height), cached the first time so re-applying mid-animation is stable.
  const rootInv = new THREE.Matrix4();
  const needRest = (o: THREE.Object3D) => !o.userData.reliefRest;
  let primed = false;
  const restOf = (o: THREE.Object3D): THREE.Matrix4 => {
    if (needRest(o)) {
      if (!primed) { rig.root.updateMatrixWorld(true); rootInv.copy(rig.root.matrixWorld).invert(); primed = true; }
      o.userData.reliefRest = new THREE.Matrix4().makeScale(1 / H, 1 / H, 1 / H).multiply(rootInv).multiply(o.matrixWorld);
    }
    return o.userData.reliefRest as THREE.Matrix4;
  };

  const targets: THREE.Mesh[] = [];
  const anchors: Anchor[] = [];
  const fa = rig.head.userData.faceAnchors as { x: number; y: number; z: number; r: number }[] | undefined;
  if (Array.isArray(fa) && fa.length) for (const a of fa) anchors.push({ x: a.x / H, y: a.y / H, z: a.z / H, r: a.r / H });

  const headSet = new Set<THREE.Object3D>();
  rig.head.traverse((o) => headSet.add(o));
  const sphere = new THREE.Sphere();
  const anchorOf = (m: THREE.Mesh): Anchor | null => {
    const geo = m.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    sphere.copy(geo.boundingSphere!).applyMatrix4(restOf(m));
    if (!Number.isFinite(sphere.radius)) return null;
    return { x: sphere.center.x, y: sphere.center.y, z: sphere.center.z, r: sphere.radius };
  };

  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || o.userData.fxShell || o === rig.shadow || o.userData.reliefAdded) return;
    const material = (m.userData.baseMat ?? m.material) as THREE.Material & { color?: THREE.Color };
    const isSkin = !skipped(o) && !Array.isArray(material) && !!material.color && skinHex.has(material.color.getHexString());
    const onHead = headSet.has(o);
    if (isSkin) {
      const a = anchorOf(m);
      if (a && a.r > 0.022) { targets.push(m); return; }
      if (onHead && a) anchors.push(a); // tiny spots on the face: keep them clear
      return;
    }
    if (!onHead) return;
    // Face features: eyes (fxSkip), mouth decals (polygon offset), teeth, nostrils and other small bits.
    const a = anchorOf(m);
    if (!a) return;
    const decal = !Array.isArray(m.material) && (material as THREE.Material).polygonOffset;
    const tooth = !!material.color && material.color.getHexString() === teethHex;
    // Jewellery and other large fxSkip parts are not face features; with authored faceAnchors only decals/eyes add to them.
    if (decal || (skipped(o) && a.r < 0.12)) anchors.push(a);
    else if (!fa?.length && (tooth || a.r < 0.05)) anchors.push(a);
  });

  // Merge overlapping small anchors is unnecessary: protect() takes the minimum.
  const seedNum = Math.floor(hash(...strHash(g.seed)) * 1e6);
  const c: Ctx = {
    skin, wear: clamp(wear, 0, 1), seed: seedNum,
    ox: hash(seedNum, 1, 0, 9) * 50, oy: hash(seedNum, 2, 0, 9) * 50, oz: hash(seedNum, 3, 0, 9) * 50,
  };

  // Weld everything first so the edge target can respect the triangle budget.
  const work = targets.map((m) => {
    const M = restOf(m);
    const flip = M.determinant() < 0;
    return { matrix: M.elements, flip, s: weld(m.geometry, M, flip) };
  });
  return { targets, input: { work, anchors, c } };
}

export type ReliefInput = ReturnType<typeof collectRelief>['input'];
export function sculpt({ work, anchors, c }: ReliefInput) {
  const { skin } = c;
  const totalArea = work.reduce((A, w) => A + area(w.s), 0);
  let target = TARGET[skin];
  const est = totalArea / (0.22 * target * target);
  const budget = skin === 'fur' ? FUR_BUDGET : BUDGET;
  if (est > budget) target *= Math.sqrt(est / budget);

  const results = [];
  const o: Out = { d: 0, cav: 0, dy: 0 };
  const inv = new THREE.Matrix4();
  const v = new THREE.Vector3();

  for (const [wi, w] of work.entries()) {
    const s = w.s;
    subdivide(s, target);
    const fr = frame(s);
    const n = s.pos.length / 3;
    const disp = new Float64Array(n), cavA = new Float64Array(n), dyA = new Float64Array(n);
    const near = nearAnchors(anchors, s.pos);
    if (skin === 'stone') stoneMesh(c, s, fr, disp, cavA);
    for (let i = 0; i < n; i++) {
      const x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2];
      if (skin === 'stone') { o.d = disp[i]; o.cav = cavA[i]; o.dy = 0; }
      else field(c, fr, x, y, z, s.nrm[i * 3 + 1], o);
      wearAt(c, x, y, z, o);
      const pr = near.length ? protect(near, x, y, z) : null;
      const guard = pr ? pr.f : 1;
      let d = o.d * fr.amp * guard;
      if (pr && d > 0) d *= pr.hood;
      // Inward pushes never cut more than a third of the way through a thin part.
      d = Math.max(d, -fr.radius * 0.35);
      disp[i] = d; cavA[i] = clamp(o.cav, -1, 1) * (0.35 + 0.65 * guard); dyA[i] = o.dy * fr.amp * guard;
    }
    for (let i = 0; i < n; i++) {
      s.pos[i * 3] += s.nrm[i * 3] * disp[i];
      s.pos[i * 3 + 1] += s.nrm[i * 3 + 1] * disp[i] + dyA[i];
      s.pos[i * 3 + 2] += s.nrm[i * 3 + 2] * disp[i];
    }
    const cav = Array.from(cavA);
    if (skin === 'fur') { normals(s); tufts(c, s, fr, cav, anchors, wi); }

    // Back to the mesh's local space.
    inv.fromArray(w.matrix).invert();
    const out = new Float32Array(s.pos.length);
    for (let i = 0; i < s.pos.length; i += 3) {
      v.set(s.pos[i], s.pos[i + 1], s.pos[i + 2]).applyMatrix4(inv);
      out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z;
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
    geo.setAttribute('cavity', new THREE.BufferAttribute(new Float32Array(cav), 1));
    const idx = w.flip ? s.tri.map((_, i) => s.tri[i - (i % 3) + [0, 2, 1][i % 3]]) : s.tri;
    geo.setIndex(idx);
    if (skin === 'stone' || skin === 'bark') { const flat = geo.toNonIndexed(); geo.dispose(); geo = flat; }
    geo.computeVertexNormals();
    results.push({
      position: geo.attributes.position.array as Float32Array,
      cavity: geo.attributes.cavity.array as Float32Array,
      normal: geo.attributes.normal.array as Float32Array,
      index: geo.index?.array as Uint16Array | Uint32Array | undefined,
    });
  }
  return results;
}

export type ReliefData = ReturnType<typeof sculpt>;
export function installRelief(targets: THREE.Mesh[], data: ReliefData): ReliefHandle {
  const originals: { m: THREE.Mesh; geo: THREE.BufferGeometry }[] = [];
  const created: THREE.BufferGeometry[] = [];
  data.forEach(({ position, normal, cavity, index }, i) => {
    const m = targets[i], geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geo.setAttribute('cavity', new THREE.BufferAttribute(cavity, 1));
    if (index) geo.setIndex(new THREE.BufferAttribute(index, 1));
    originals.push({ m, geo: m.geometry });
    created.push(geo);
    m.geometry = geo;
  });
  return {
    dispose() {
      for (const { m, geo } of originals) m.geometry = geo;
      for (const geo of created) geo.dispose();
      originals.length = 0; created.length = 0;
    },
  };
}

function strHash(s: string): [number, number, number, number] {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return [h, h >>> 7, h >>> 13, 17];
}
