import * as THREE from 'three';
import { dangle, type Dangle, type EyeRig, type MouthRig } from './rig';
import { at, ellipsoid, mat, taperedTube, v3 } from './toon';
import type { Genome } from './types';
import { stream, type Rng } from './rng';
import { mergeStatic, shade, skip, dyn } from './detail';
import { buildFace, eyeSlots, faceLayout, mouthMarks, sculptHead, type FaceLayout, type FaceMark } from './face';

const UP = new THREE.Vector3(0, 1, 0);

/** A sculpt term: a soft gaussian swelling (amp > 0) or dent (amp < 0) in yaw/pitch space, sx/sp in surface radians. */
export interface Bump { yaw: number; pitch: number; sx: number; sp: number; amp: number; rot: number }

const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Analytic head shape: an ellipsoid bent by jaw, crown and snout terms, plus sculpted bumps. Features are placed with point/normal/basis. */
export class HeadSurface {
  readonly bumps: Bump[] = [];
  constructor(readonly rx: number, readonly ry: number, readonly rz: number, readonly jaw: number, readonly top: number, readonly snout: number, readonly square = 2, readonly taper = 0) {}

  bump(yaw: number, pitch: number, sx: number, sp: number, amp: number, rot = 0): void {
    if (amp !== 0) this.bumps.push({ yaw, pitch, sx: Math.max(0.01, sx), sp: Math.max(0.01, sp), amp, rot });
  }

  /** Mirrored pair of bumps; rot is mirrored too, so tilts stay symmetric. */
  bumpPair(yaw: number, pitch: number, sx: number, sp: number, amp: number, rot = 0): void {
    this.bump(yaw, pitch, sx, sp, amp, rot);
    this.bump(-yaw, pitch, sx, sp, amp, -rot);
  }

  private sculpt(d: THREE.Vector3): number {
    if (this.bumps.length === 0) return 1;
    const pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    const yaw = Math.atan2(d.x, d.z);
    const cp = Math.max(0.05, Math.cos(pitch));
    let sum = 0;
    for (const b of this.bumps) {
      const dp = pitch - b.pitch;
      if (Math.abs(dp) > b.sp * 3.5 + b.sx * 3.5) continue;
      const dx = wrapPi(yaw - b.yaw) * cp;
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const u = (dx * c + dp * s) / b.sx, v = (-dx * s + dp * c) / b.sp;
      const q = u * u + v * v;
      if (q < 12) sum += b.amp * Math.exp(-q);
    }
    return 1 + sum;
  }

  radius(d: THREE.Vector3): number {
    return this.base(d) * this.sculpt(d);
  }

  /** Approximate surface radians spanned by a world length at (yaw, pitch). */
  ang(len: number, yaw: number, pitch: number): number {
    return len / Math.max(0.05, this.radius(this.dir(yaw, pitch)));
  }

  private base(d: THREE.Vector3): number {
    let a = this.rx, b = this.ry, c = this.rz;
    if (d.y < 0) { a *= 1 + this.jaw * -d.y * 1.2; c *= 1 + this.jaw * 0.4 * -d.y; }
    if (d.y > 0) { const k = d.y * d.y; a *= 1 - this.top * k * 0.55; c *= 1 - this.top * k * 0.55; b *= 1 + this.top * 0.35 * k * k; }
    if (d.z > 0 && this.snout > 0) c *= 1 + this.snout * Math.pow(d.z, 4) * Math.exp(-(((d.y + 0.25) / 0.35) ** 2));
    if (this.taper) { a *= 1 + this.taper * d.y; c *= 1 + this.taper * 0.3 * d.y; }
    // Superellipse: square > 2 flattens the sides into a rounded box.
    const p = this.square;
    return 1 / Math.pow(Math.abs(d.x / a) ** p + Math.abs(d.y / b) ** p + Math.abs(d.z / c) ** p, 1 / p);
  }

  dir(yaw: number, pitch: number): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  }

  point(yaw: number, pitch: number): THREE.Vector3 {
    const d = this.dir(yaw, pitch);
    return d.multiplyScalar(this.radius(d));
  }

  normal(yaw: number, pitch: number): THREE.Vector3 {
    const e = 0.01;
    const dy = this.point(yaw + e, pitch).sub(this.point(yaw - e, pitch));
    const dp = this.point(yaw, pitch + e).sub(this.point(yaw, pitch - e));
    return dy.cross(dp).normalize();
  }

  /** Upright frame on the surface: z out of the skin, y up the face, x across it. */
  basis(yaw: number, pitch: number): THREE.Matrix4 {
    const z = this.normal(yaw, pitch);
    const x = new THREE.Vector3().crossVectors(UP, z).normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    return new THREE.Matrix4().makeBasis(x, y, z);
  }

  place(obj: THREE.Object3D, yaw: number, pitch: number, lift = 0): THREE.Object3D {
    obj.position.copy(this.point(yaw, pitch)).addScaledVector(this.normal(yaw, pitch), lift);
    obj.quaternion.setFromRotationMatrix(this.basis(yaw, pitch));
    return obj;
  }

  geometry(): THREE.BufferGeometry {
    const geo = new THREE.SphereGeometry(1, 72, 52);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).normalize();
      const r = this.radius(d);
      p.setXYZ(i, d.x * r, d.y * r, d.z * r);
    }
    geo.computeVertexNormals();
    return geo;
  }
}

export interface HeadBuild {
  group: THREE.Group;
  surface: HeadSurface;
  eyes: EyeRig[];
  mouth: MouthRig;
  tongue: THREE.Object3D[];
  dangles: Dangle[];
  charmAnchors: THREE.Object3D[];
  /** Face features relief must keep clear of: marker nodes (head space) with a radius. */
  faceMarks: FaceMark[];
  topY: number;
}

export function buildHead(g: Genome, r: Rng): HeadBuild {
  const P = g.palette;
  const h = g.head;
  const hs = new HeadSurface(h.size * h.w, h.size * h.h, h.size * h.d, h.jaw, h.top, h.snout, h.square, h.taper);
  const fr = stream(g.seed, 'build-face');
  const L = faceLayout(g, hs);
  sculptHead(g, hs, L, fr);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(hs.geometry(), mat(P.skin)));
  // Static detail (horns, brows, crests, warts…) collects here and is merged per material at the end.
  const detail = skip(new THREE.Group());
  group.add(detail);
  const dangles: Dangle[] = [];
  const charmAnchors: THREE.Object3D[] = [];
  const faceMarks: FaceMark[] = [];

  const eyes = buildEyes(g, hs, group, L, faceMarks);
  const { mouth, tongue, tongueDangles, jaw } = buildMouth(g, hs, group, r, L, fr);
  faceMarks.push(...mouthMarks(g, hs, group, L));
  dangles.push(...tongueDangles);
  dangles.push(...buildEars(g, hs, group, charmAnchors));
  buildHorns(g, hs, detail, charmAnchors, dangles, fr);
  buildMarks(g, hs, detail, r);
  if (h.snout > 0.5 && g.face.nose === 'slits') for (const s of [-1, 1]) {
    const nostril = ellipsoid(0.022, 0.014, 0.012, mat(P.pupil), 8);
    hs.place(nostril, s * 0.09, g.mouth.drop + 0.2, -0.002);
    detail.add(nostril);
  }
  dangles.push(...buildFace(g, hs, group, detail, jaw, L, fr, faceMarks));
  const topY = hs.point(0, Math.PI / 2 - 0.001).y;
  dangles.push(...buildHeadwear(g, hs, group, charmAnchors, topY));
  mergeStatic(detail);
  return { group, surface: hs, eyes, mouth, tongue, dangles, charmAnchors, faceMarks, topY };
}

// ───────────────────────── eyes ─────────────────────────

function addPupil(g: Genome, look: THREE.Object3D, s: number): void {
  const P = g.palette;
  const dark = mat(P.pupil);
  const z = s * 0.62;
  const bar = (w: number, h: number, rot = 0, x = 0) => {
    const m = ellipsoid(w, h, s * 0.1, dark, 10);
    m.position.set(x, 0, z); m.rotation.z = rot; look.add(m);
  };
  switch (g.iris.pupil) {
    case 'round': bar(s * 0.28, s * 0.28); break;
    case 'slit': bar(s * 0.12, s * 0.52); break;
    case 'goat': bar(s * 0.5, s * 0.15); break;
    case 'cross': bar(s * 0.11, s * 0.48); bar(s * 0.48, s * 0.11); break;
    case 'star': for (const a of [0, Math.PI / 3, -Math.PI / 3]) bar(s * 0.09, s * 0.46, a); break;
    case 'double': bar(s * 0.16, s * 0.2, 0, -s * 0.2); bar(s * 0.16, s * 0.2, 0, s * 0.2); break;
    case 'dot': bar(s * 0.15, s * 0.15); break;
    case 'ring': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(s * 0.24, s * 0.08, 6, 16), dark);
      ring.position.z = z; look.add(ring);
      break;
    }
  }
}

/** A spherical cap (unit sphere) covering the top (upper) or bottom of the eye, by height fraction. */
function lidCap(frac: number, upper: boolean): THREE.BufferGeometry {
  const th = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * frac)));
  return upper ? new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, th) : new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI - th, th);
}

function buildEyes(g: Genome, hs: HeadSurface, head: THREE.Group, L: FaceLayout, marks: FaceMark[]): EyeRig[] {
  const P = g.palette;
  const F = g.face;
  const rigs: EyeRig[] = [];
  const almond = g.eyes.style === 'almond';
  const voidEye = g.eyes.style === 'hollow' || g.eyes.style === 'beady';
  const skinM = mat(P.skin);
  const rim = mat(shade(P.skinShade, 0.6));
  for (const e of L.eyes) {
    const { yaw, pitch, s } = e;
    let root: THREE.Object3D;
    if (F.stalks) {
      // Snail stalks: the eye rides on a bendy stalk above the brow.
      const side = Math.sign(yaw) || 1;
      const base = hs.point(yaw * 0.8, Math.min(1.1, pitch + 0.55)).multiplyScalar(0.97);
      const tip = base.clone().add(v3(side * 0.07, 0.2 + s, 0.05));
      head.add(skip(taperedTube([base, base.clone().lerp(tip, 0.5).add(v3(side * 0.03, 0, 0.02)), tip], s * 0.32, s * 0.22, skinM, 10, 8)));
      root = new THREE.Group();
      root.position.copy(tip).add(v3(0, s * 0.4, s * 0.2));
    } else {
      root = hs.place(new THREE.Group(), yaw, pitch, -s * 0.3);
    }
    root.userData.fxSkip = true;
    head.add(root);
    marks.push({ node: root, r: s * 1.45 });
    const sy = almond ? 0.62 : 1;
    // Dark socket ring reads as a shaded brow in pixel art.
    root.add(ellipsoid(s * 1.28, s * 1.22 * (almond ? 0.8 : 1), s * 0.42, mat(P.skinShade)));
    if (F.stalks) root.add(at(ellipsoid(s * 1.12, s * 1.12, s * 0.9, skinM), 0, 0, -s * 0.2));
    const blink = new THREE.Group();
    blink.position.z = s * 0.12;
    root.add(blink);
    blink.add(ellipsoid(s, s * sy, s * 0.62, mat(voidEye ? P.pupil : P.eyeWhite)));
    const look = new THREE.Group();
    blink.add(look);
    const glow = g.glowEyes;
    if (g.eyes.style === 'hollow') {
      look.add(at(ellipsoid(s * 0.26, s * 0.26, s * 0.1, mat(P.iris, { unlit: true })), 0, 0, s * 0.58));
    } else if (g.eyes.style === 'beady') {
      look.add(at(ellipsoid(s * 0.18, s * 0.18, s * 0.08, mat('#ffffff', { unlit: true })), -s * 0.3, s * 0.3, s * 0.58));
    } else {
      const irisMat = mat(P.iris, glow ? { unlit: true } : {});
      const ir = s * (g.eyes.style === 'slit' ? 0.7 : 0.6);
      const iw = almond ? ir * 0.6 : ir;
      if (g.iris.ring) look.add(at(ellipsoid(iw * 1.16, ir * 1.14, s * 0.18, mat(shade(P.iris, 0.45))), 0, 0, s * 0.47));
      look.add(at(ellipsoid(iw, ir * (almond ? 0.95 : 1), s * 0.2, irisMat), 0, 0, s * 0.5));
      // Inner iris tone: a lighter core gives the iris depth.
      look.add(at(ellipsoid(iw * 0.62, ir * 0.62, s * 0.12, mat(shade(P.iris, 1.25), glow ? { unlit: true } : {})), 0, -ir * 0.18, s * 0.56));
      addPupil(g, look, s);
      look.add(at(ellipsoid(s * 0.14, s * 0.14, s * 0.05, mat('#ffffff', { unlit: true })), -s * 0.27, s * 0.26, s * 0.68));
      if (g.iris.shine === 2) look.add(at(ellipsoid(s * 0.07, s * 0.07, s * 0.04, mat('#ffffff', { unlit: true })), s * 0.22, -s * 0.22, s * 0.67));
    }
    // Lids give the face its mood: heavy (scowl/weary), sleepy, lower (smug) or both.
    if (F.lids !== 'none' && !voidEye) {
      const side = Math.abs(yaw) < 0.05 ? 0 : Math.sign(yaw);
      const tilt = -side * F.browTilt * 0.45;
      const lids = new THREE.Group();
      lids.position.z = s * 0.12;
      lids.rotation.z = tilt;
      root.add(lids);
      const lidS = [s * 1.1, s * sy * 1.1, s * 0.7] as const;
      const up = F.lids === 'heavy' || F.lids === 'sleepy' || F.lids === 'both';
      const low = F.lids === 'lower' || F.lids === 'both';
      const fracUp = F.lids === 'both' ? F.lidAmount * 0.8 : F.lidAmount;
      const fracLow = F.lids === 'both' ? 0.22 : F.lidAmount * 0.85;
      for (const [on, frac, upper] of [[up, fracUp, true], [low, fracLow, false]] as const) {
        if (!on) continue;
        const cap = new THREE.Mesh(lidCap(frac, upper), skinM);
        cap.scale.set(...lidS);
        lids.add(cap);
        // Lash line along the lid edge.
        const y = (upper ? 1 - 2 * frac : -(1 - 2 * frac));
        const rr = Math.sqrt(Math.max(0, 1 - y * y));
        const edge = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.09, 4, 14, Math.PI), rim);
        edge.rotation.x = Math.PI / 2;
        edge.position.y = y * lidS[1];
        edge.scale.set(lidS[0], lidS[2], lidS[1] * 0.8);
        lids.add(edge);
        if (upper && F.lashes) for (let i = 0; i < 3; i++) {
          const a = 0.5 + i * 0.35;
          const lash = new THREE.Mesh(new THREE.ConeGeometry(s * 0.07, s * 0.36, 4), mat(P.ink));
          const ex = (side >= 0 ? 1 : -1) * Math.cos(a) * rr * lidS[0];
          lash.position.set(ex, y * lidS[1] + s * 0.1, Math.sin(a) * rr * lidS[2]);
          lash.rotation.z = -(side >= 0 ? 1 : -1) * (0.9 - i * 0.25);
          lids.add(lash);
        }
      }
    } else if (F.lashes && !voidEye) {
      for (let i = 0; i < 3; i++) {
        const side = yaw >= 0 ? 1 : -1;
        const a = 0.5 + i * 0.35;
        const lash = new THREE.Mesh(new THREE.ConeGeometry(s * 0.07, s * 0.36, 4), mat(P.ink));
        lash.position.set(side * Math.cos(a) * s * 1.05, Math.sin(a) * s * sy * 1.0 + s * 0.12, s * 0.45);
        lash.rotation.z = -side * (0.9 - i * 0.25);
        root.add(lash);
      }
    }
    rigs.push({ blink, look, size: s });
  }
  return rigs;
}

// ───────────────────────── mouth ─────────────────────────

interface Tooth { mesh: THREE.Mesh; u: number; upper: boolean; len: number; lean: number; stitch?: boolean }

interface MouthBuild { mouth: MouthRig; tongue: THREE.Object3D[]; tongueDangles: Dangle[]; jaw: THREE.Object3D }

function buildMouth(g: Genome, hs: HeadSurface, head: THREE.Group, r: Rng, _L: FaceLayout, fr: Rng): MouthBuild {
  const P = g.palette;
  const M = g.mouth;
  if (M.style === 'beak') return buildBeak(g, hs, head);
  const D = g.dental;

  const hy = M.width * 0.62;
  const hp = M.height * 0.6;
  const p0 = M.drop;
  const K = 5, S = 28;

  // rim > 0 makes an annulus (lips) from the mouth edge out to pad, bulging by rim.
  const makeDecal = (sy: number, sp: number, pad: number, lift: number, color: string, rim = 0) => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array((K + 1) * S * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const idx: number[] = [];
    for (let k = 0; k < K; k++) for (let j = 0; j < S; j++) {
      const a = k * S + j, b = k * S + ((j + 1) % S), c = a + S, d = b + S;
      idx.push(a, c, b, b, c, d);
    }
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mat(color, { decal: lift > 0.012 ? 4 : 2 }));
    if (rim) m.userData.fxSkip = true;
    head.add(m);
    return { geo, pos, sy, sp, pad, lift, rim };
  };

  // Map mouth-space (u,v in the unit disc) onto the head, with the jaw scaling the lower half.
  const lipAt = (u: number, v: number, open: number, pad = 0) => {
    const upper = 0.35 + 0.65 * Math.min(open, 1) + 0.1 * Math.max(0, open - 1);
    const vv = v > 0 ? v * upper : v * open;
    const yaw = u * (hy + pad);
    const pitch = p0 + vv * (hp + pad) + M.smile * hp * (u * u - 0.3) * 0.9 + M.skew * u * hp;
    return { yaw, pitch };
  };

  const lipless = ['skull', 'tiny', 'line', 'smirk', 'stitched', 'tusks'].includes(M.style);
  const layers = lipless
    ? [makeDecal(1, 1, 0, 0.012, P.mouth)]
    : [makeDecal(1, 1, 0.035, 0.006, P.gum), makeDecal(1, 1, 0, 0.014, P.mouth)];
  // Lips: a raised rim around the mouth, pink-gummy or a darker skin tone.
  const lips = g.face.lips;
  if (lips > 0) layers.push(makeDecal(1, 1, 0.03 + lips * 0.04, 0.008, lips > 0.7 ? shade(P.gum, 0.9) : shade(P.skinShade, 0.9), 0.008 + lips * 0.014));

  const teeth: Tooth[] = [];
  const scaleWorld = hp * hs.ry;
  const toothMat = mat(P.teeth);
  const teethGroup = skip(new THREE.Group());
  head.add(teethGroup);
  const addTooth = (u: number, upper: boolean, len: number, lean = 0, block = false, geo?: THREE.BufferGeometry) => {
    const w = Math.max(0.012, len * (block ? 0.5 : 0.42));
    geo ??= block ? new THREE.BoxGeometry(w, len, w * 0.7) : new THREE.ConeGeometry(w * 0.6, len, 4);
    const m = new THREE.Mesh(geo, toothMat);
    teethGroup.add(m);
    teeth.push({ mesh: m, u, upper, len, lean });
  };
  // Row teeth take the monster's tooth kind; fangs and tusks keep their own shapes.
  const kindTooth = (u: number, upper: boolean, len: number, lean: number) => {
    const w = Math.max(0.012, len * 0.42);
    switch (D.kind) {
      case 'needle': return addTooth(u, upper, len * 1.25, lean, false, new THREE.ConeGeometry(w * 0.32, len * 1.25, 4));
      case 'molar': return addTooth(u, upper, len * 0.8, lean * 0.3, true);
      case 'peg': return addTooth(u, upper, len * 0.75, lean, false, new THREE.CapsuleGeometry(w * 0.42, len * 0.4, 2, 6));
      case 'broken':
        if (fr.chance(0.45)) return addTooth(u, upper, len * 0.6, lean, false, new THREE.CylinderGeometry(w * 0.3, w * 0.6, len * 0.6, 4));
        return addTooth(u, upper, len, lean);
      default: return addTooth(u, upper, len, lean);
    }
  };
  const row = (n: number, upper: boolean, lenK: number, span = 0.82, jitter = 0) => {
    if (D.kind === 'needle') n = Math.round(n * 1.4);
    if (D.kind === 'snaggle') jitter = Math.max(jitter, 0.55);
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : -span + (2 * span * i) / (n - 1);
      const du = r.range(-jitter, jitter) * 0.1, dl = r.range(-jitter, jitter), dlean = r.range(-jitter, jitter) * 0.5;
      // Snaggle mouths lose a tooth here and there.
      if (D.kind === 'snaggle' && n > 2 && fr.chance(0.25)) continue;
      kindTooth(u + du, upper, scaleWorld * lenK * (1 + dl), dlean);
    }
  };
  const curvedTooth = (side: number, len: number, rise: number, out: number, r0: number) => {
    const pts = [v3(0, -len / 2, 0), v3(side * len * 0.08, 0, out * 0.4), v3(side * len * 0.22, len / 2, out)];
    void rise;
    return taperedTube(pts, r0, 0.003, toothMat, 8, 6).geometry;
  };
  switch (M.style) {
    case 'grin': row(M.teeth, true, 0.42); row(Math.max(2, M.teeth - 1), false, 0.36); break;
    case 'fangs': addTooth(-0.42, true, scaleWorld * 0.95); addTooth(0.42, true, scaleWorld * 0.95); row(3, true, 0.3, 0.2); row(2, false, 0.4, 0.62); break;
    case 'crooked': row(M.teeth, true, 0.5, 0.85, M.crooked); row(Math.max(2, M.teeth - 2), false, 0.45, 0.75, M.crooked); break;
    case 'maw': row(4, true, 0.55, 0.7, 0.2); row(3, false, 0.45, 0.55, 0.2); break;
    case 'skull': for (const upper of [true, false]) for (let i = 0; i < M.teeth + 2; i++) addTooth(-0.85 + (1.7 * i) / (M.teeth + 1), upper, scaleWorld * 0.42, 0, true); break;
    case 'tiny': if (r.chance(0.5)) addTooth(0.25, true, scaleWorld * 0.7); break;
    case 'tusks': addTooth(-0.6, false, scaleWorld * 1.5, -0.15); addTooth(0.6, false, scaleWorld * 1.5, 0.15); break;
    case 'smirk': if (r.chance(0.45)) addTooth(Math.sign(M.skew) * 0.5, true, scaleWorld * 0.9); break;
    case 'stitched':
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.014, scaleWorld * 2.4, 0.012), mat(P.pupil));
        head.add(m);
        teeth.push({ mesh: m, u: -0.7 + i * 0.35, upper: true, len: scaleWorld * 2.4, lean: r.range(-0.25, 0.25), stitch: true });
      }
      break;
  }

  // Extra tusks layered on any toothy mouth.
  switch (D.tusks) {
    case 'boar': for (const sd of [-1, 1]) addTooth(sd * 0.78, false, scaleWorld * 1.7, 0, false, curvedTooth(sd, scaleWorld * 1.7, 1, scaleWorld * 0.6, scaleWorld * 0.36)); break;
    case 'sabre': for (const sd of [-1, 1]) addTooth(sd * 0.45, true, scaleWorld * 2.3, 0, false, curvedTooth(sd * 0.3, scaleWorld * 2.3, 1, -scaleWorld * 0.35, scaleWorld * 0.3)); break;
    case 'nubs': for (const sd of [-1, 1]) addTooth(sd * 0.72, false, scaleWorld * 0.75, sd * 0.2, false, new THREE.ConeGeometry(scaleWorld * 0.3, scaleWorld * 0.75, 5)); break;
  }

  // Drool: a glistening string from one corner of the mouth.
  let droolRoot: THREE.Group | null = null;
  const droolSide = fr.chance(0.5) ? 1 : -1;
  const tongueDangles: Dangle[] = [];
  if (D.drool) {
    droolRoot = skip(new THREE.Group());
    head.add(droolRoot);
    const pivot = dyn(new THREE.Group());
    droolRoot.add(pivot);
    const dm = mat(shade(P.eyeWhite, 1.15), { emissive: 0.15 });
    const len = 0.05 + fr.range(0, 0.05);
    const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.009, len, 5), dm);
    strand.position.y = -len / 2; pivot.add(strand);
    const drop = ellipsoid(0.014, 0.02, 0.014, dm, 8); drop.position.y = -len - 0.01; pivot.add(drop);
    tongueDangles.push(dangle(pivot, 'hang', 35, 3, 1.4, 1.1));
  }
  // The jaw marker follows the lower lip so chin beards and tentacles move with the mouth.
  const jaw = new THREE.Group();
  head.add(jaw);

  // Tongue: a chain hanging from the lower lip.
  const tongue: THREE.Object3D[] = [];
  let tongueRoot: THREE.Group | null = null;
  if (M.tongue > 0) {
    tongueRoot = skip(new THREE.Group());
    head.add(tongueRoot);
    const n = Math.round(4 + M.tongue * 4);
    const total = M.tongue * 0.42;
    const seg = total / n;
    const w = Math.min(hy * hs.rx * 0.45, 0.075);
    let parent: THREE.Object3D = tongueRoot;
    for (let i = 0; i < n; i++) {
      const j = new THREE.Group();
      j.position.y = i === 0 ? 0 : -seg;
      if (i === 0) j.rotation.x = -1.1;
      parent.add(j);
      const taper = i === n - 1 ? 0.8 : 1 - i * 0.03;
      const piece = ellipsoid(w * taper, seg * 0.9, 0.022, mat(P.tongue));
      piece.position.y = -seg * 0.5;
      j.add(piece);
      tongue.push(j);
      tongueDangles.push(i === 0 ? dangle(j, 'spring', 90, 9, 0.4, 0.5) : dangle(j, 'hang', 30 + i * 4, 4.5, 1.2, 1.4));
      parent = j;
    }
  }

  let current = -1;
  const setOpen = (open: number) => {
    open = Math.max(0, Math.min(2.2, open));
    if (Math.abs(open - current) < 0.005) return;
    current = open;
    for (const L of layers) {
      let o = 0;
      for (let k = 0; k <= K; k++) for (let j = 0; j < S; j++) {
        const t = (j / S) * Math.PI * 2;
        const rad = k / K;
        const { yaw, pitch } = L.rim ? lipAt(Math.cos(t), Math.sin(t), open, L.pad * rad) : lipAt(Math.cos(t) * rad, Math.sin(t) * rad, open, L.pad);
        const lift = L.rim ? L.lift + L.rim * Math.sin(Math.PI * Math.min(1, rad * 1.15)) : L.lift;
        const p = hs.point(yaw, pitch).addScaledVector(hs.normal(yaw, pitch), lift);
        L.pos[o++] = p.x; L.pos[o++] = p.y; L.pos[o++] = p.z;
      }
      L.geo.attributes.position.needsUpdate = true;
      L.geo.computeVertexNormals();
      L.geo.computeBoundingSphere();
    }
    for (const t of teeth) {
      if (t.stitch) {
        const { yaw, pitch } = lipAt(t.u, 0, open);
        hs.place(t.mesh, yaw, pitch, 0.012);
        t.mesh.rotateZ(t.lean);
        continue;
      }
      const v = Math.sqrt(Math.max(0, 1 - t.u * t.u)) * (t.upper ? 1 : -1) * 0.97;
      const { yaw, pitch } = lipAt(t.u, v, open);
      const B = hs.basis(yaw, pitch);
      const x = v3().setFromMatrixColumn(B, 0), y = v3().setFromMatrixColumn(B, 1), z = v3().setFromMatrixColumn(B, 2);
      const base = hs.point(yaw, pitch).addScaledVector(z, 0.02);
      // Shut mouths hide most of the tooth inside the lip.
      const len = t.len * Math.min(1, 0.45 + open * 0.55);
      t.mesh.scale.y = len / t.len;
      const dir = t.upper ? -1 : 1;
      t.mesh.position.copy(base).addScaledVector(y, (dir * len) / 2);
      const basis = t.upper ? new THREE.Matrix4().makeBasis(x, y.clone().negate(), z.clone().negate()) : new THREE.Matrix4().makeBasis(x, y, z);
      t.mesh.quaternion.setFromRotationMatrix(basis).multiply(new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), t.lean));
    }
    if (droolRoot) {
      const { yaw, pitch } = lipAt(droolSide * 0.86, -0.15, open);
      droolRoot.position.copy(hs.point(yaw, pitch)).addScaledVector(hs.normal(yaw, pitch), 0.012);
    }
    {
      const { yaw, pitch } = lipAt(0, -1, open);
      hs.place(jaw, yaw, pitch, 0);
    }
    if (tongueRoot) {
      const { yaw, pitch } = lipAt(0, -0.75, open);
      tongueRoot.position.copy(hs.point(yaw, pitch)).addScaledVector(hs.normal(yaw, pitch), 0.02);
    }
  };
  const rest = M.tongue > 0 ? Math.max(1.15, M.rest) : M.rest;
  setOpen(rest);
  return { mouth: { setOpen, rest, bite: hs.point(0, p0) }, tongue, tongueDangles, jaw };
}

function buildBeak(g: Genome, hs: HeadSurface, head: THREE.Group): MouthBuild {
  const P = g.palette;
  const len = 0.16 + g.mouth.width * 0.16;
  const root = hs.place(new THREE.Group(), 0, g.mouth.drop + 0.12, -0.02);
  head.add(root);
  const upper = new THREE.Mesh(new THREE.ConeGeometry(0.085, len, 8), mat(P.horn));
  upper.rotation.x = Math.PI / 2 + 0.35;
  upper.position.set(0, -0.01, len / 2);
  upper.scale.set(1.25, 1, 0.75);
  root.add(upper);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.04, 0);
  root.add(jaw);
  const lower = new THREE.Mesh(new THREE.ConeGeometry(0.06, len * 0.7, 8), mat(P.horn));
  lower.rotation.x = Math.PI / 2 + 0.2;
  lower.position.set(0, -0.01, len * 0.32);
  lower.scale.set(1.2, 1, 0.6);
  jaw.add(lower);
  const inside = ellipsoid(0.06, 0.02, len * 0.3, mat(P.mouth));
  inside.position.set(0, -0.03, len * 0.25);
  root.add(inside);
  const chin = new THREE.Group();
  chin.position.set(0, -0.05, len * 0.12);
  jaw.add(chin);
  // Nostril dots on the upper beak.
  for (const sd of [-1, 1]) { const n = ellipsoid(0.012, 0.008, 0.01, mat(P.pupil), 6); n.position.set(sd * 0.03, 0.03, len * 0.3); root.add(n); }
  const bite = new THREE.Vector3(0, -0.05, len * 0.75).applyQuaternion(root.quaternion).add(root.position);
  return { mouth: { bite, setOpen: (o) => { jaw.rotation.x = Math.max(0, o - 0.6) * 0.35; }, rest: 1 }, tongue: [], tongueDangles: [], jaw: chin };
}

// ───────────────────────── ears, horns ─────────────────────────

function buildEars(g: Genome, hs: HeadSurface, head: THREE.Group, anchors: THREE.Object3D[]): Dangle[] {
  const P = g.palette;
  const E = g.ears.size * g.head.size * 2;
  const out: Dangle[] = [];
  if (g.ears.style === 'none') return out;
  const X = g.extras;
  const metal = mat(P.metal);
  for (const s of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.position.copy(hs.point(s * 1.32, 0.16 + g.ears.angle * 0.12)).multiplyScalar(0.96);
    head.add(pivot);
    const axis = (a: number, back = -0.15) => pivot.rotation.set(back, 0, -s * a);
    // Ear length and edge radius at height y, for placing piercings along it.
    let len = 0.3 * E;
    let edge = (y: number) => 0.085 * E * Math.max(0.2, 1 - y / (0.3 * E));
    switch (g.ears.style) {
      case 'pointed': {
        const long = X.earShape === 'long';
        len = (long ? 0.5 : 0.3) * E;
        const w = (long ? 0.075 : 0.085) * E;
        edge = (y) => w * Math.max(0.15, 1 - y / len);
        axis(long ? 1.3 - g.ears.angle * 0.4 : 1.05 - g.ears.angle * 0.6, long ? -0.45 : -0.15);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(w, len, 6), mat(P.skin));
        cone.position.y = len / 2; cone.scale.z = 0.38; pivot.add(cone);
        const inner = new THREE.Mesh(new THREE.ConeGeometry(w * 0.6, len * 0.68, 6), mat(P.skinShade));
        inner.position.set(0, len * 0.37, 0.016 * E); inner.scale.z = 0.3; pivot.add(inner);
        out.push(dangle(pivot, 'spring', 120, 8, 0.25, 0.3));
        const tip = new THREE.Object3D(); tip.position.y = len * 0.8; pivot.add(tip); anchors.push(tip);
        break;
      }
      case 'droop': {
        axis(2.1);
        len = 0.38 * E;
        edge = () => 0.07 * E;
        const lobe = ellipsoid(0.075 * E, 0.21 * E, 0.035 * E, mat(P.skin));
        lobe.position.y = 0.17 * E; pivot.add(lobe);
        const inner = ellipsoid(0.045 * E, 0.15 * E, 0.02 * E, mat(P.skinShade));
        inner.position.set(0, 0.17 * E, 0.022 * E); pivot.add(inner);
        out.push(dangle(pivot, 'spring', 45, 4, 1.2, 0.8));
        break;
      }
      case 'round': {
        const bat = X.earShape === 'bat';
        axis(bat ? 0.55 : 0.75);
        const rw = (bat ? 0.13 : 0.1) * E, rh = (bat ? 0.2 : 0.1) * E;
        len = rh * 2;
        edge = () => rw * 0.9;
        const disc = ellipsoid(rw, rh, 0.035 * E, mat(P.skin));
        disc.position.y = rh * 0.85; pivot.add(disc);
        const inner = ellipsoid(rw * 0.6, rh * 0.62, 0.02 * E, mat(P.skinShade));
        inner.position.set(0, rh * 0.85, 0.022 * E); pivot.add(inner);
        if (bat) {
          // Inner ridges like a bat's ear.
          for (const k of [-0.3, 0.3]) { const ridge = ellipsoid(rw * 0.08, rh * 0.45, 0.012 * E, mat(P.skin)); ridge.position.set(k * rw, rh * 0.8, 0.03 * E); pivot.add(ridge); }
        }
        out.push(dangle(pivot, 'spring', 110, 7, 0.3, 0.3));
        break;
      }
      case 'fins':
      case 'gills': {
        axis(1.45);
        for (const [i, a] of [-0.5, 0, 0.5].entries()) {
          const spoke = new THREE.Group();
          spoke.rotation.z = a;
          pivot.add(spoke);
          const L = (i === 1 ? 0.3 : 0.22) * E;
          if (g.ears.style === 'fins') {
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.06 * E, L, 4), mat(P.accent));
            cone.position.y = L / 2; cone.scale.z = 0.3; spoke.add(cone);
            // Fin rays: thin darker spines.
            const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.006 * E, 0.01 * E, L * 0.85, 4), mat(shade(P.accent, 0.6)));
            ray.position.set(0, L * 0.42, 0.012 * E); spoke.add(ray);
          } else {
            spoke.add(taperedTube([v3(), v3(0, L * 0.5, 0.01), v3(-s * 0.02, L, 0.03)], 0.022 * E, 0.012 * E, mat(P.accent), 8, 6));
            for (let b = 0; b < 3; b++) {
              const bud = ellipsoid(0.02 * E, 0.02 * E, 0.02 * E, mat(P.accent), 8);
              bud.position.set(s * 0.02 * E * (b % 2 ? 1 : -1), L * (0.4 + b * 0.25), 0.01);
              spoke.add(bud);
            }
          }
          out.push(dangle(spoke, 'spring', 70 + i * 10, 5, 0.6, 0.5));
        }
        len = 0.3 * E;
        edge = () => 0.03 * E;
        break;
      }
    }
    // Ear jewellery and tufts ride on the ear pivot so they wobble with it.
    const deco = skip(new THREE.Group());
    pivot.add(deco);
    switch (X.earDeco) {
      case 'hoops': {
        const n = g.ears.style === 'fins' || g.ears.style === 'gills' ? 1 : 2;
        for (let i = 0; i < n; i++) {
          const y = len * (0.3 + i * 0.22);
          const ringR = 0.028 * E;
          const hoop = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.006 * E + 0.003, 5, 12), metal);
          hoop.rotation.x = Math.PI / 2;
          hoop.position.set(s * (edge(y) + ringR * 0.4), y, 0);
          deco.add(hoop);
        }
        break;
      }
      case 'studs':
        for (let i = 0; i < 3; i++) {
          const y = len * (0.2 + i * 0.18);
          deco.add(at(ellipsoid(0.014 * E + 0.004, 0.014 * E + 0.004, 0.014 * E + 0.004, metal, 6), s * edge(y) * 0.85, y, 0.012 * E));
        }
        break;
      case 'cuff': {
        const y = len * 0.45;
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(edge(y) * 1.15, edge(y) * 1.2, 0.035 * E, 10, 1, true), mat(P.metal, { double: true }));
        cuff.position.y = y; cuff.scale.z = 0.5; deco.add(cuff);
        break;
      }
      case 'tufts':
        for (let i = 0; i < 3; i++) {
          const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.018 * E, 0.11 * E, 4), mat(shade(P.skinShade, 0.85)));
          tuft.position.set((i - 1) * 0.012 * E, len * 0.96 + 0.03 * E, 0);
          tuft.rotation.z = (i - 1) * 0.45;
          deco.add(tuft);
        }
        break;
      case 'drops': {
        const hang = dyn(new THREE.Group());
        hang.position.set(s * edge(len * 0.12), len * 0.12, 0.01);
        pivot.add(hang);
        const loop = new THREE.Mesh(new THREE.TorusGeometry(0.016 * E + 0.004, 0.004, 4, 10), metal);
        loop.position.y = -0.02; hang.add(skip(loop));
        const bead = ellipsoid(0.014, 0.014, 0.014, mat(P.accent), 8); bead.position.y = -0.05; hang.add(bead);
        const drop = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.05, 5), metal); drop.rotation.x = Math.PI; drop.position.y = -0.085; hang.add(drop);
        skip(hang);
        out.push(dangle(hang, 'hang', 26, 2.4, 1.6, 1.3));
        break;
      }
    }
  }
  return out;
}

interface HornTube { pts: THREE.Vector3[]; r0: number; r1: number; power: number; side: number }

function buildHorns(g: Genome, hs: HeadSurface, head: THREE.Group, anchors: THREE.Object3D[], dangles: Dangle[], fr: Rng): void {
  const style = g.horns.style;
  if (style === 'none') return;
  const P = g.palette;
  const H0 = g.head.size * g.horns.size;
  const m = mat(P.horn);
  const tubes: HornTube[] = [];
  if (style === 'single') {
    const base = hs.point(0, 0.72);
    const H = H0 * 1.1;
    tubes.push({ pts: [base, base.clone().add(v3(0, 0.2 * H, 0.08 * H)), base.clone().add(v3(0, 0.42 * H, 0.2 * H))], r0: 0.075 * H, r1: 0.004, power: 1, side: 0 });
  } else for (const s of [-1, 1] as const) {
    const H = H0 * (s === 1 ? 1 - g.horns.asym : 1);
    const yaw = style === 'ram' ? 1.05 : g.horns.spread * 0.95;
    const base = hs.point(s * yaw, style === 'ram' ? 0.5 : 0.66).multiplyScalar(0.97);
    const at = (x: number, y: number, z: number) => base.clone().add(v3(s * x * H, y * H, z * H));
    let pts: THREE.Vector3[];
    let r0 = 0.085 * H;
    switch (style) {
      case 'curved': {
        const c = g.horns.curl;
        pts = [at(0, 0, 0), at(0.2, 0.16, -0.02), at(0.34, 0.38, -0.05), at(0.3 - c * 0.12, 0.62, 0), at(0.16 - c * 0.14, 0.78, 0.04)];
        break;
      }
      case 'spikes': pts = [at(0, 0, 0), at(0.05, 0.2, -0.03), at(0.08, 0.4, -0.06)]; r0 = 0.07 * H; break;
      case 'nubs': pts = [at(0, 0, 0), at(0.03, 0.1, 0), at(0.05, 0.17, 0)]; r0 = 0.06 * H; break;
      case 'ram': {
        pts = [];
        const turns = Math.PI * (1.2 + g.horns.curl * 0.8);
        for (let i = 0; i <= 10; i++) {
          const th = (i / 10) * turns;
          const R = 0.3 * (1 - (0.35 * th) / turns);
          pts.push(at(0.05 + (0.3 * th) / turns, Math.sin(th + Math.PI / 2) * R - 0.3 + 0.18, -Math.sin(th) * R));
        }
        r0 = 0.1 * H;
        break;
      }
      case 'antlers': {
        pts = [at(0, 0, 0), at(0.16, 0.28, -0.04), at(0.34, 0.6, -0.08), at(0.4, 0.95, -0.06)];
        const tines: [number, number, number, number][] = [[0.14, 0.26, -0.18, 0.28], [0.3, 0.55, 0.22, 0.25], [0.36, 0.78, -0.1, 0.22]];
        for (const [x, y, dx, L] of tines) {
          const a = at(x, y, -0.05);
          const tipPos = at(x + dx * 0.4, y + L, -0.05 + 0.03);
          head.add(taperedTube([a, a.clone().lerp(tipPos, 0.5).add(v3(s * dx * 0.15 * H, 0, 0)), tipPos], 0.04 * H, 0.008, m, 8, 6));
        }
        const tip = new THREE.Object3D(); tip.position.copy(at(0.3, 0.55, -0.07)); head.add(dyn(tip)); anchors.push(tip);
        r0 = 0.06 * H;
        break;
      }
    }
    tubes.push({ pts, r0, r1: 0.006, power: style === 'ram' ? 1.4 : 1, side: s });
    if (style === 'curved' || style === 'ram') {
      const tip = new THREE.Object3D();
      tip.position.copy(pts[Math.max(1, pts.length - (style === 'ram' ? 4 : 2))]);
      head.add(dyn(tip)); anchors.push(tip);
    }
  }

  const deco = g.extras.hornDeco;
  const brokenSide = fr.chance(0.5) ? 1 : -1;
  const dark = mat(shade(P.horn, 0.62));
  const metal = mat(P.metal);
  const rAt = (t: HornTube, u: number) => t.r0 + (t.r1 - t.r0) * Math.pow(u, t.power);
  for (const t of tubes) {
    const curve = new THREE.CatmullRomCurve3(t.pts);
    const ring = (u: number, k: number, tube: number, material: THREE.Material) => {
      const R = rAt(t, u) * k;
      const torus = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 5, 14), material);
      torus.position.copy(curve.getPointAt(u));
      torus.quaternion.setFromUnitVectors(v3(0, 0, 1), curve.getTangentAt(u));
      head.add(torus);
    };
    const broken = deco === 'broken' && (t.side === brokenSide || t.side === 0);
    const end = broken ? 0.55 : 1;
    if (broken) {
      // Snapped horn: cut short with a jagged, darker stump.
      const n = 8;
      const pts = Array.from({ length: n + 1 }, (_, i) => curve.getPointAt((i / n) * end));
      head.add(taperedTube(pts, t.r0, rAt(t, end), m, 10, 8, t.power));
      const stump = ellipsoid(rAt(t, end) * 1.05, rAt(t, end) * 1.05, rAt(t, end) * 0.35, dark, 8);
      stump.position.copy(curve.getPointAt(end));
      stump.quaternion.setFromUnitVectors(v3(0, 0, 1), curve.getTangentAt(end));
      head.add(stump);
      const chip = new THREE.Mesh(new THREE.ConeGeometry(rAt(t, end) * 0.6, rAt(t, end) * 1.6, 4), m);
      chip.position.copy(curve.getPointAt(end)).addScaledVector(curve.getTangentAt(end), rAt(t, end) * 0.5);
      chip.quaternion.setFromUnitVectors(v3(0, 1, 0), curve.getTangentAt(end));
      chip.translateX(rAt(t, end) * 0.4);
      head.add(chip);
    } else {
      head.add(taperedTube(t.pts, t.r0, t.r1, m, style === 'ram' ? 28 : 14, 8, t.power));
    }
    switch (deco) {
      case 'ridged': case 'broken': {
        const n = style === 'nubs' ? 2 : g.extras.hornRings;
        for (let i = 0; i < n; i++) {
          const u = 0.08 + (i / n) * 0.72 * end;
          if (u < end) ring(u, 1.0, Math.max(0.004, rAt(t, u) * 0.16), dark);
        }
        break;
      }
      case 'rings':
        ring(0.18, 1.02, Math.max(0.006, t.r0 * 0.22), metal);
        ring(0.46, 1.04, Math.max(0.005, t.r0 * 0.18), metal);
        break;
      case 'caps': {
        const u = 0.78;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(rAt(t, u) * 1.35, curve.getLength() * (1 - u) * 1.1, 8), metal);
        cap.position.copy(curve.getPointAt(Math.min(1, u + (1 - u) * 0.45)));
        cap.quaternion.setFromUnitVectors(v3(0, 1, 0), curve.getTangentAt(0.9));
        head.add(cap);
        ring(u, 1.25, Math.max(0.005, rAt(t, u) * 0.28), metal);
        break;
      }
      case 'ribbon': {
        if (t.side === 0) break;
        const u = 0.3;
        ring(u, 1.05, Math.max(0.008, rAt(t, u) * 0.3), mat(P.accent));
        const hang = dyn(skip(new THREE.Group()));
        hang.position.copy(curve.getPointAt(u));
        head.add(hang);
        for (const [dx, L] of [[-0.012, 0.13], [0.012, 0.1]] as const) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.022, L, 0.006), mat(P.accent, { double: true }));
          strip.position.set(dx, -L / 2, 0); strip.rotation.z = dx * 6; hang.add(strip);
        }
        dangles.push(dangle(hang, 'hang', 22, 2.2, 1.6, 1.2));
        break;
      }
    }
  }
}

// ───────────────────────── markings ─────────────────────────

function buildMarks(g: Genome, hs: HeadSurface, head: THREE.Group, r: Rng): void {
  const P = g.palette;
  const topEye = Math.max(...eyeSlots(g).map((e) => e[1])) + g.eyes.size * 1.2;
  switch (g.marks) {
    case 'spots':
      for (let i = 0; i < r.int(3, 6); i++) {
        const spot = ellipsoid(r.range(0.03, 0.06), r.range(0.03, 0.05), 0.02, mat(P.skinShade));
        hs.place(spot, r.pick([-1, 1]) * r.range(0.9, 2.2), r.range(0.1, 1.1), -0.004);
        head.add(spot);
      }
      break;
    case 'cheeks':
      for (const s of [-1, 1]) {
        const blush = ellipsoid(0.065, 0.04, 0.02, mat(P.gum));
        hs.place(blush, s * (g.eyes.spread + 0.32), Math.min(-0.05, g.eyes.height - 0.25), -0.006);
        head.add(blush);
      }
      break;
    case 'rune': {
      const pitch = topEye + 0.16;
      if (pitch > 1.15) break;
      const rune = hs.place(new THREE.Group(), 0, pitch, 0.004);
      const ink = mat(r.chance(0.5) ? P.ink : P.accent);
      const bar = (x: number, y: number, rot: number, len: number) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.022, len, 0.01), ink);
        b.position.set(x, y, 0); b.rotation.z = rot; rune.add(b);
      };
      bar(0, 0, 0, 0.16);
      bar(-0.03, 0.03, 0.7, 0.07); bar(0.03, 0.03, -0.7, 0.07);
      if (r.chance(0.5)) { bar(-0.03, -0.03, 0.7, 0.07); bar(0.03, -0.03, -0.7, 0.07); }
      head.add(rune);
      break;
    }
    case 'stripes':
      for (const yaw of [-0.32, 0, 0.32]) {
        const pts = [];
        for (let p = 1.35; p >= Math.max(topEye + 0.1, 0.75); p -= 0.1) pts.push(hs.point(yaw, p).addScaledVector(hs.normal(yaw, p), 0.002));
        if (pts.length >= 3) head.add(taperedTube(pts, 0.022, 0.01, mat(P.accent2), 10, 6));
      }
      break;
  }
}

// ───────────────────────── headwear ─────────────────────────

function ringAt(hs: HeadSurface, pitch: number) {
  return { y: hs.point(0, pitch).y, rx: hs.point(Math.PI / 2, pitch).x, rz: hs.point(0, pitch).z };
}

function buildHeadwear(g: Genome, hs: HeadSurface, head: THREE.Group, anchors: THREE.Object3D[], topY: number): Dangle[] {
  const P = g.palette;
  const metal = mat(P.metal);
  const out: Dangle[] = [];
  const gem = (color: string, r = 0.03) => ellipsoid(r, r * 1.2, r * 0.7, mat(color, { emissive: 0.25 }), 10);
  switch (g.headwear) {
    case 'crown': {
      const ring = ringAt(hs, 1.0);
      const grp = new THREE.Group(); grp.position.y = ring.y; head.add(grp);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 1.0, 0.09, 20, 1, true), mat(P.metal, { double: true }));
      band.scale.set(ring.rx, 1, ring.rz); grp.add(band);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 4), metal);
        spike.position.set(Math.sin(a) * ring.rx * 1.02, 0.09, Math.cos(a) * ring.rz * 1.02);
        grp.add(spike);
      }
      const front = gem(P.accent); front.position.set(0, 0, ring.rz * 1.05); grp.add(front);
      for (const s of [-1, 1]) { const a = new THREE.Object3D(); a.position.set(s * ring.rx, 0, 0.02); grp.add(a); anchors.push(a); }
      break;
    }
    case 'circlet': {
      const ring = ringAt(hs, 0.82);
      const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.022, 6, 28), metal);
      band.rotation.x = Math.PI / 2; band.scale.set(ring.rx * 1.02, ring.rz * 1.02, 1); band.position.y = ring.y;
      head.add(band);
      const front = gem(P.accent, 0.035); front.position.set(0, ring.y - 0.01, ring.rz * 1.05); head.add(front);
      for (const s of [-1, 1]) { const a = new THREE.Object3D(); a.position.set(s * ring.rx, ring.y, 0); head.add(a); anchors.push(a); }
      break;
    }
    case 'wreath': {
      const ring = ringAt(hs, 0.95);
      const grp = new THREE.Group(); grp.position.y = ring.y; grp.rotation.x = -0.12; head.add(grp);
      const leafMat = mat(P.accent2);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const leaf = ellipsoid(0.03, 0.055, 0.015, leafMat, 8);
        leaf.position.set(Math.sin(a) * ring.rx * 1.05, 0, Math.cos(a) * ring.rz * 1.05);
        leaf.rotation.set(0, a, (i % 2 ? 0.7 : -0.7));
        grp.add(leaf);
      }
      for (let i = 0; i < 3; i++) {
        const berry = ellipsoid(0.02, 0.02, 0.02, mat(P.accent), 8);
        const a = (i - 1) * 0.35;
        berry.position.set(Math.sin(a) * ring.rx * 1.06, 0.02, Math.cos(a) * ring.rz * 1.08);
        grp.add(berry);
      }
      break;
    }
    case 'halo': {
      const pivot = new THREE.Group(); pivot.position.y = topY + 0.12; head.add(pivot);
      pivot.rotation.x = 0.25;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(hs.rx * 0.95, 0.02, 6, 32), mat(P.metal, { emissive: 0.35 }));
      halo.rotation.x = Math.PI / 2; pivot.add(halo);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        const a3 = new THREE.Object3D(); a3.position.set(Math.sin(a) * hs.rx * 0.95, 0, Math.cos(a) * hs.rx * 0.95); pivot.add(a3);
        if (i % 2 === 0) anchors.push(a3);
      }
      out.push(dangle(pivot, 'spring', 35, 3.5, 0.8, 0.5));
      break;
    }
    case 'crescent': {
      const grp = new THREE.Group(); grp.position.y = topY - 0.02; head.add(grp);
      const base = ellipsoid(hs.rx * 0.45, 0.04, hs.rz * 0.45, metal); grp.add(base);
      const moon = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 6, 24, Math.PI * 1.15), metal);
      moon.rotation.z = -Math.PI * 0.075; moon.position.y = 0.22; grp.add(moon);
      const orb = ellipsoid(0.09, 0.09, 0.09, mat(P.metal, { emissive: 0.15 }), 14); orb.position.y = 0.22; grp.add(orb);
      for (const s of [-1, 1]) {
        const tip = new THREE.Object3D(); tip.position.set(s * 0.24, 0.22, 0); grp.add(tip);
        const side = new THREE.Object3D(); side.position.set(s * hs.rx * 0.42, 0, 0); grp.add(side); anchors.push(side);
      }
      break;
    }
    case 'spire': {
      const grp = new THREE.Group(); grp.position.y = topY - 0.06; head.add(grp);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(hs.rx * 0.5, hs.rx * 0.55, 0.08, 16), metal); grp.add(band);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(hs.rx * 0.42, 0.36, 12), metal); cone.position.y = 0.22; grp.add(cone);
      const tipBall = ellipsoid(0.025, 0.05, 0.025, metal, 8); tipBall.position.y = 0.43; grp.add(tipBall);
      const front = gem(P.accent, 0.035); front.position.set(0, 0.12, hs.rx * 0.34); grp.add(front);
      for (const s of [-1, 1]) { const a = new THREE.Object3D(); a.position.set(s * hs.rx * 0.52, 0, 0); grp.add(a); anchors.push(a); }
      break;
    }
  }
  return out;
}
