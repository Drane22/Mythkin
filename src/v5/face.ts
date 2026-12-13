import * as THREE from 'three';
import { dyn, lightness, mergeStatic, shade, skip } from './detail';
import type { HeadSurface } from './head';
import { dangle, type Dangle } from './rig';
import type { Rng } from './rng';
import { at, ellipsoid, mat, taperedTube, v3 } from './toon';
import type { Genome } from './types';

/** Face-protection marker: a node in head space plus a radius (world units) relief should keep smooth. */
export interface FaceMark { node: THREE.Object3D; r: number }

export interface EyeSpot { yaw: number; pitch: number; k: number; s: number; ang: number }

export function eyeSlots(g: Genome): [number, number, number][] {
  const { spread: s, height: y } = g.eyes;
  switch (g.eyes.layout) {
    case 'pair': return [[-s, y, 1], [s, y, 1]];
    case 'cyclops': return [[0, y + 0.08, 1]];
    case 'triad': return [[-s * 0.85, y - 0.04, 0.85], [s * 0.85, y - 0.04, 0.85], [0, y + 0.3, 1.1]];
    case 'brow': return [[-s, y, 1], [s, y, 1], [0, y + 0.34, 0.7]];
    case 'quad': return [[-0.28, y + 0.2, 0.85], [0.28, y + 0.2, 0.85], [-0.52, y - 0.08, 0.8], [0.52, y - 0.08, 0.8]];
    case 'five': return [[0, y + 0.34, 0.95], [-0.32, y + 0.14, 0.8], [0.32, y + 0.14, 0.8], [-0.6, y - 0.08, 0.65], [0.6, y - 0.08, 0.65]];
    case 'stack': return [[0, y + 0.3, 0.75], [0, y - 0.02, 1]];
  }
}

/** Where the face features sit, in head yaw/pitch radians. */
export interface FaceLayout {
  eyes: EyeSpot[];
  eyeTop: number;
  eyeBottom: number;
  mouthTop: number;
  mouthBottom: number;
  mouthHalf: number;
  nosePitch: number;
  noseRoom: number;
  /** Head size relative to an average head (0.5). */
  S: number;
}

export function faceLayout(g: Genome, hs: HeadSurface): FaceLayout {
  const eyes = eyeSlots(g).map(([yaw, pitch, k]) => {
    const s = g.eyes.size * g.head.size * k;
    return { yaw, pitch, k, s, ang: hs.ang(s * 1.25, yaw, pitch) };
  });
  const M = g.mouth;
  const hp = M.height * 0.6;
  const open = M.tongue > 0 ? Math.max(1.15, M.rest) : M.rest;
  const upper = 0.35 + 0.65 * Math.min(open, 1);
  const mouthTop = M.style === 'beak' ? M.drop + 0.2 : M.drop + hp * upper + Math.max(0, M.smile * hp * 0.63) + Math.abs(M.skew) * hp;
  const mouthBottom = M.drop - hp * Math.max(open, 0.3) - Math.max(0, -M.smile * hp * 0.3);
  const lowEye = g.face.stalks ? 0.9 : Math.min(...eyes.map((e) => e.pitch - e.ang));
  const topEye = g.face.stalks ? 0.9 : Math.max(...eyes.map((e) => e.pitch + e.ang));
  // The nose sits in the gap between the lowest eye and the top lip; snouts carry it on the muzzle.
  const room = lowEye - mouthTop;
  const nosePitch = g.head.snout > 0.5 ? M.drop + 0.2 : mouthTop + Math.max(0.02, room) * 0.42;
  return { eyes, eyeTop: topEye, eyeBottom: lowEye, mouthTop, mouthBottom, mouthHalf: M.width * 0.62, nosePitch, noseRoom: room, S: g.head.size / 0.5 };
}

/** Which eyes get a brow: those with no other eye sitting in the brow zone above them. */
function browEyes(L: FaceLayout): EyeSpot[] {
  return L.eyes.filter((e) => !L.eyes.some((o) => o !== e && o.pitch > e.pitch && o.pitch - o.ang < e.pitch + e.ang * 2.2 && Math.abs(o.yaw - e.yaw) < e.ang * 1.6 + o.ang));
}

const BROW_AMP = { none: 0, ridge: 0.1, heavy: 0.1, tufted: 0.05, bony: 0.12, furrowed: 0.1 } as const;

/** Sculpt bumps and dents into the head surface: sockets, brows, cheeks, chin, nose bulbs, crests. */
export function sculptHead(g: Genome, hs: HeadSurface, L: FaceLayout, fr: Rng): void {
  const F = g.face;
  if (!F.stalks) for (const e of L.eyes) {
    hs.bump(e.yaw, e.pitch, e.ang * 1.05, e.ang * 1.0, -(0.03 + 0.05 * F.sockets));
    if (F.bags) hs.bump(e.yaw, e.pitch - e.ang * 1.1, e.ang * 0.85, e.ang * 0.26, 0.055);
  }
  const ba = BROW_AMP[F.brow];
  if (ba && !F.stalks) for (const e of browEyes(L)) {
    const p = e.pitch + e.ang * 1.2;
    if (Math.abs(e.yaw) < 0.05) {
      // A centred eye gets a two-part brow so it can still scowl.
      for (const sd of [-1, 1]) hs.bump(sd * e.ang * 0.62, p, e.ang * 0.75, e.ang * 0.38, ba, -sd * F.browTilt * 0.55);
    } else {
      const sd = Math.sign(e.yaw);
      hs.bump(e.yaw, p, e.ang * 1.3, e.ang * 0.4, ba, -sd * F.browTilt * 0.55);
    }
    if (F.brow === 'furrowed' && Math.abs(e.yaw) > 0.05) hs.bump(0, p - 0.02, 0.05, 0.12, -0.03);
  }
  const outerEye = Math.max(0.3, ...L.eyes.map((e) => Math.abs(e.yaw) + e.ang));
  const cheekYaw = Math.min(1.05, outerEye + 0.12);
  switch (F.cheeks) {
    case 'bones': hs.bumpPair(cheekYaw, L.eyeBottom - 0.1, 0.22, 0.09, 0.1, -0.35); break;
    case 'hollow':
      hs.bumpPair(cheekYaw, L.eyeBottom - 0.08, 0.2, 0.08, 0.08, -0.35);
      hs.bumpPair(cheekYaw - 0.08, Math.min(L.mouthTop, L.eyeBottom - 0.22), 0.16, 0.12, -0.08);
      break;
    case 'pouches': hs.bumpPair(L.mouthHalf + 0.24, g.mouth.drop + 0.03, 0.2, 0.16, 0.14); break;
    case 'jowls': hs.bumpPair(L.mouthHalf + 0.12, L.mouthBottom - 0.12, 0.26, 0.15, 0.14, 0.3); break;
  }
  switch (F.chin) {
    case 'jut': hs.bump(0, L.mouthBottom - 0.17, 0.2, 0.1, 0.12); break;
    case 'double':
      hs.bump(0, L.mouthBottom - 0.16, 0.32, 0.09, 0.08);
      hs.bump(0, L.mouthBottom - 0.36, 0.28, 0.09, 0.07);
      break;
  }
  if (F.nose === 'bulb') hs.bump(0, L.nosePitch, 0.13, 0.1, 0.16 + Math.min(0.08, Math.max(0, L.noseRoom) * 0.3));
  if (g.head.shape === 'skull') hs.bumpPair(1.3, 0.35, 0.22, 0.2, -0.07);
  switch (F.crest) {
    case 'bumps': {
      const n = fr.int(3, 5);
      for (let i = 0; i < n; i++) hs.bump(fr.range(-0.7, 0.7), fr.range(0.85, 1.3), 0.11, 0.11, fr.range(0.06, 0.1));
      break;
    }
    case 'ridge':
      for (const [yaw, p] of [[0, 0.95], [0, 1.25], [0, 1.5], [Math.PI, 1.25], [Math.PI, 0.9], [Math.PI, 0.55]] as const) hs.bump(yaw, p, 0.075, 0.22, 0.07);
      break;
  }
}

/** Face-protection marks for the mouth: centre and both corners. */
export function mouthMarks(g: Genome, hs: HeadSurface, head: THREE.Group, L: FaceLayout): FaceMark[] {
  const out: FaceMark[] = [];
  const mid = (L.mouthTop + L.mouthBottom) / 2;
  const R = hs.radius(hs.dir(0, mid));
  const add = (yaw: number, pitch: number, r: number) => {
    const n = hs.place(new THREE.Object3D(), yaw, pitch, 0);
    head.add(n);
    out.push({ node: n, r });
  };
  const halfH = ((L.mouthTop - L.mouthBottom) / 2) * R;
  add(0, mid, Math.max(halfH * 1.6, 0.05));
  if (g.mouth.style !== 'beak') for (const s of [-1, 1]) add(s * L.mouthHalf * 0.75, g.mouth.drop, Math.max(halfH * 1.3, 0.04));
  return out;
}

/** A point on the head's midline: phi 0 = front centre, π/2 = crown, π = back. */
function midline(hs: HeadSurface, phi: number): { p: THREE.Vector3; n: THREE.Vector3; t: THREE.Vector3 } {
  const at = (f: number) => (f <= Math.PI / 2 ? hs.point(0, f) : hs.point(Math.PI, Math.PI - f));
  const nAt = (f: number) => (f <= Math.PI / 2 ? hs.normal(0, f) : hs.normal(Math.PI, Math.PI - f));
  const p = at(phi);
  const t = at(phi + 0.01).sub(at(phi - 0.01)).normalize();
  return { p, n: nAt(Math.min(Math.PI - 0.01, Math.max(0.01, phi))), t };
}

function orient(o: THREE.Object3D, dir: THREE.Vector3): void {
  o.quaternion.setFromUnitVectors(v3(0, 1, 0), dir.clone().normalize());
}

/** Everything sculpted on top of the head: brows, nose, cheeks, chin, crest, whiskers, forehead, warts. */
export function buildFace(g: Genome, hs: HeadSurface, head: THREE.Group, detail: THREE.Group, jaw: THREE.Object3D, L: FaceLayout, fr: Rng, marks: FaceMark[]): Dangle[] {
  const P = g.palette;
  const F = g.face;
  const S = L.S;
  const out: Dangle[] = [];
  const hair = fr.pick([P.accent, P.accent2, shade(P.skinShade, 0.75)]);
  const hairM = mat(hair);
  const skinM = mat(P.skin);
  const hornM = mat(P.horn);
  const crease = mat(shade(P.skinShade, 0.72));
  const darkInk = lightness(P.skin) > 0.45 ? shade(P.skinShade, 0.45) : P.paper;

  // ── brows
  if (!F.stalks && ['heavy', 'tufted', 'bony', 'furrowed'].includes(F.brow)) for (const e of browEyes(L)) {
    const centred = Math.abs(e.yaw) < 0.05;
    const parts = centred ? [-1, 1].map((sd) => ({ yaw: sd * e.ang * 0.62, sd, w: 0.62 })) : [{ yaw: e.yaw, sd: Math.sign(e.yaw), w: 1 }];
    for (const { yaw, sd, w } of parts) {
      const grp = hs.place(new THREE.Group(), yaw, e.pitch + e.ang * 1.25, 0.004);
      grp.rotateZ(-sd * F.browTilt * 0.5);
      detail.add(grp);
      const bw = e.s * 1.25 * w;
      switch (F.brow) {
        case 'heavy':
        case 'furrowed':
          grp.add(ellipsoid(bw, e.s * (F.brow === 'heavy' ? 0.3 : 0.24), e.s * 0.28, mat(shade(hair, 0.85)), 10));
          break;
        case 'tufted':
          for (let i = 0; i < 4; i++) {
            const c = new THREE.Mesh(new THREE.ConeGeometry(e.s * 0.2, e.s * 0.6, 4), hairM);
            const x = (i / 3 - 0.5) * bw * 1.6;
            c.position.set(x, e.s * 0.15, e.s * 0.1);
            c.rotation.z = -Math.sign(x || sd) * 0.5 - (x * 2);
            grp.add(c);
          }
          break;
        case 'bony':
          for (let i = 0; i < 3; i++) grp.add(at(ellipsoid(e.s * 0.26, e.s * 0.2, e.s * 0.22, hornM, 8), (i - 1) * bw * 0.6, 0, 0));
          break;
      }
    }
    if (F.brow === 'furrowed' && !centred && e.yaw > 0) {
      for (const sd of [-1, 1]) {
        const pts = [0, 1, 2].map((k) => { const p = e.pitch + e.ang * (0.6 + k * 0.35); return hs.point(sd * 0.035, p).addScaledVector(hs.normal(sd * 0.035, p), 0.003); });
        detail.add(taperedTube(pts, 0.007, 0.004, crease, 6, 4));
      }
    }
  }

  // ── nose
  const room = Math.max(0, L.noseRoom);
  const R = hs.radius(hs.dir(0, L.nosePitch));
  const n = Math.min(0.055, Math.max(0.026, room * R * 0.42)) * (g.head.snout > 0.5 ? 1.25 : 1);
  const np = L.nosePitch;
  const nb = hs.basis(0, np);
  const NX = v3().setFromMatrixColumn(nb, 0), NY = v3().setFromMatrixColumn(nb, 1), NZ = v3().setFromMatrixColumn(nb, 2);
  const nose0 = hs.point(0, np);
  let tip = nose0.clone();
  const nostrils = (y: number, z: number, sx = n * 0.42, w = n * 0.2, h = n * 0.14) => {
    for (const sd of [-1, 1]) {
      const d = ellipsoid(w, h, n * 0.12, mat(P.pupil), 6);
      d.position.copy(nose0).addScaledVector(NX, sd * sx).addScaledVector(NY, y).addScaledVector(NZ, z);
      d.quaternion.setFromRotationMatrix(nb);
      detail.add(d);
    }
  };
  const roomy = room > 0.05 || g.head.snout > 0.5;
  switch (roomy ? F.nose : 'none') {
    case 'button': {
      const b = ellipsoid(n * 0.85, n * 0.7, n * 0.75, skinM, 10);
      b.position.copy(nose0).addScaledVector(NZ, n * 0.35);
      b.quaternion.setFromRotationMatrix(nb);
      detail.add(b);
      tip = nose0.clone().addScaledVector(NZ, n * 1.05);
      nostrils(-n * 0.45, n * 0.55, n * 0.36, n * 0.16, n * 0.12);
      break;
    }
    case 'bulb': {
      const b = ellipsoid(n * 1.25, n * 1.05, n * 0.9, mat(fr.chance(0.5) ? shade(P.gum, 1.05) : P.skin), 12);
      b.position.copy(nose0).addScaledVector(NZ, n * 0.25);
      b.quaternion.setFromRotationMatrix(nb);
      detail.add(b);
      tip = nose0.clone().addScaledVector(NZ, n * 1.15);
      nostrils(-n * 0.7, n * 0.55, n * 0.5);
      break;
    }
    case 'hook': {
      const top = hs.point(0, np + n / R * 1.6);
      const pts = [top.clone().addScaledVector(NZ, -n * 0.2), top.clone().addScaledVector(NZ, n * 0.9), nose0.clone().addScaledVector(NZ, n * 1.9).addScaledVector(NY, -n * 0.1), nose0.clone().addScaledVector(NZ, n * 1.5).addScaledVector(NY, -n * 1.0)];
      detail.add(taperedTube(pts, n * 0.55, n * 0.18, skinM, 12, 8, 0.8));
      tip = pts[3].clone();
      nostrils(-n * 0.55, n * 0.55, n * 0.4);
      break;
    }
    case 'long': {
      const len = n * (3 + fr.range(0, 1.5));
      const c = new THREE.Mesh(new THREE.ConeGeometry(n * 0.55, len, 8), skinM);
      const dir = NZ.clone().addScaledVector(NY, -0.25).normalize();
      orient(c, dir);
      c.position.copy(nose0).addScaledVector(dir, len / 2 - n * 0.2);
      detail.add(c);
      tip = nose0.clone().addScaledVector(dir, len * 0.75);
      break;
    }
    case 'trunk': {
      const side = fr.chance(0.5) ? 1 : -1;
      const pts = [nose0.clone().addScaledVector(NZ, -n * 0.2), nose0.clone().addScaledVector(NZ, n * 1.4), nose0.clone().addScaledVector(NZ, n * 2.2).addScaledVector(NY, -n * 1.6), nose0.clone().addScaledVector(NZ, n * 2.4).addScaledVector(NY, -n * 3.0).addScaledVector(NX, side * n * 0.8), nose0.clone().addScaledVector(NZ, n * 3.0).addScaledVector(NY, -n * 3.2).addScaledVector(NX, side * n * 1.8)];
      detail.add(taperedTube(pts, n * 0.6, n * 0.32, skinM, 16, 8));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(n * 0.34, n * 0.1, 5, 10), mat(shade(P.skinShade, 0.8)));
      ring.position.copy(pts[4]);
      ring.quaternion.setFromUnitVectors(v3(0, 0, 1), pts[4].clone().sub(pts[3]).normalize());
      detail.add(ring);
      tip = nose0.clone().addScaledVector(NZ, n * 1.4);
      break;
    }
    case 'pig': {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(n * 1.0, n * 1.1, n * 0.7, 14), mat(shade(P.belly, 0.95)));
      orient(disc, NZ);
      disc.position.copy(nose0).addScaledVector(NZ, n * 0.2);
      detail.add(disc);
      tip = nose0.clone().addScaledVector(NZ, n * 0.6);
      nostrils(0, n * 0.58, n * 0.4, n * 0.2, n * 0.34);
      break;
    }
    case 'skull': {
      for (const sd of [-1, 1]) {
        const hole = ellipsoid(n * 0.38, n * 0.7, n * 0.18, mat(P.pupil), 8);
        hole.position.copy(nose0).addScaledVector(NX, sd * n * 0.36).addScaledVector(NZ, n * 0.01);
        hole.quaternion.setFromRotationMatrix(nb);
        hole.rotateZ(sd * 0.45);
        detail.add(hole);
      }
      tip = nose0.clone().addScaledVector(NZ, n * 0.2);
      break;
    }
    case 'slits':
      if (g.head.snout <= 0.5) for (const sd of [-1, 1]) {
        const sl = ellipsoid(n * 0.13, n * 0.5, n * 0.12, mat(P.pupil), 6);
        sl.position.copy(nose0).addScaledVector(NX, sd * n * 0.4);
        sl.quaternion.setFromRotationMatrix(nb);
        sl.rotateZ(-sd * 0.35);
        detail.add(sl);
      }
      tip = nose0.clone().addScaledVector(NZ, n * 0.2);
      break;
  }
  if (roomy && F.nose !== 'none') {
    const mk = new THREE.Object3D(); mk.position.copy(tip); head.add(mk);
    marks.push({ node: mk, r: n * 1.6 });
  }

  // ── nose ring
  if (g.adorn.noseRing !== 'none' && roomy) {
    const metal = mat(P.metal);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(n * 0.42, Math.max(0.005, n * 0.1), 5, 14), metal);
    ring.quaternion.setFromRotationMatrix(nb);
    if (g.adorn.noseRing === 'septum') ring.position.copy(tip).addScaledVector(NY, -n * 0.55).addScaledVector(NZ, -n * 0.15);
    else ring.position.copy(tip).addScaledVector(NX, n * 0.6).addScaledVector(NY, -n * 0.2).addScaledVector(NZ, -n * 0.3);
    if (g.adorn.noseRing === 'side') ring.rotateY(Math.PI / 2);
    detail.add(ring);
  }

  // ── cheek tufts: fans of fur at the sides of the face
  if (F.cheeks === 'tufts') for (const sd of [-1, 1]) {
    const yaw = sd * Math.min(1.35, L.mouthHalf + 0.75);
    const p = Math.min(L.eyeBottom - 0.05, g.mouth.drop + 0.05);
    const base = hs.point(yaw, p);
    const nn = hs.normal(yaw, p);
    for (let i = 0; i < 4; i++) {
      const len = (0.09 + 0.03 * (i % 2)) * S;
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.026 * S, len, 4), mat(i % 2 ? P.skin : shade(P.skin, 0.88)));
      const dir = nn.clone().add(v3(0, -0.25 + i * 0.22, -0.2)).normalize();
      orient(c, dir);
      c.position.copy(base).addScaledVector(dir, len * 0.4).add(v3(0, (i - 1.5) * 0.02 * S, 0));
      detail.add(c);
    }
  }

  // ── chin features hang off the jaw marker, so they move with the mouth
  const chinG = skip(new THREE.Group());
  jaw.add(chinG);
  chinG.position.y = -0.012;
  const mw = Math.min(0.16, L.mouthHalf * hs.rx * 0.75);
  switch (F.chin) {
    case 'beard': {
      const k = fr.int(5, 7);
      for (let i = 0; i < k; i++) {
        const t = i / (k - 1) - 0.5;
        const len = (0.16 - Math.abs(t) * 0.1) * S * fr.range(0.85, 1.15);
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.03 * S, len, 5), mat(i % 2 ? hair : shade(hair, 0.85)));
        c.rotation.x = Math.PI - 0.25;
        c.rotation.z = t * 0.5;
        c.position.set(t * mw * 1.8, -len * 0.42, 0.01);
        chinG.add(c);
      }
      mergeStatic(chinG);
      break;
    }
    case 'goatee': {
      const len = 0.16 * S;
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.032 * S, len, 6), hairM);
      c.rotation.x = Math.PI - 0.3;
      c.position.set(0, -len * 0.45, 0.012);
      chinG.add(c);
      if (fr.chance(0.5)) { const b = ellipsoid(0.02 * S, 0.016 * S, 0.02 * S, mat(P.metal), 8); b.position.set(0, -len * 0.55, 0.03); chinG.add(b); }
      break;
    }
    case 'tentacles': {
      const k = fr.int(3, 5);
      for (let i = 0; i < k; i++) {
        const t = k === 1 ? 0 : i / (k - 1) - 0.5;
        let parent: THREE.Object3D = chinG;
        const segs = 4;
        const total = (0.14 + (1 - Math.abs(t) * 2) * 0.06) * S;
        for (let j = 0; j < segs; j++) {
          const jn = dyn(new THREE.Group());
          if (j === 0) jn.position.set(t * mw * 1.7, 0, 0.0);
          else jn.position.y = -total / segs;
          parent.add(jn);
          const r0 = 0.018 * S * (1 - j / segs * 0.6);
          const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r0, total / segs * 0.6, 2, 6), skinM);
          seg.position.y = -total / segs / 2;
          jn.add(seg);
          out.push(dangle(jn, j === 0 ? 'hang' : 'spring', 30 + j * 10, 3 + j, 1.2, 0.7));
          parent = jn;
        }
        const tipBall = ellipsoid(0.012 * S, 0.012 * S, 0.012 * S, mat(P.skinShade), 6); tipBall.position.y = -total / segs; parent.add(tipBall);
      }
      break;
    }
    case 'wattle': {
      const piv = dyn(new THREE.Group());
      chinG.add(piv);
      const a = ellipsoid(0.04 * S, 0.06 * S, 0.025 * S, mat(shade(P.gum, 0.95)), 10); a.position.y = -0.05 * S; piv.add(a);
      const b = ellipsoid(0.03 * S, 0.045 * S, 0.02 * S, mat(P.gum), 10); b.position.set(0.02 * S, -0.1 * S, 0.004); piv.add(b);
      out.push(dangle(piv, 'hang', 30, 2.8, 1.5, 1.0));
      break;
    }
  }

  // ── crest along the midline of the skull
  const crestStart = g.horns.style === 'single' || g.face.forehead !== 'none' ? 1.3 : 1.05;
  switch (F.crest) {
    case 'mohawk': {
      const k = 7;
      for (let i = 0; i < k; i++) {
        const t = i / (k - 1);
        const { p, n: nn, t: tan } = midline(hs, crestStart + t * (2.65 - crestStart));
        const len = (0.08 + 0.12 * Math.sin(Math.PI * (0.2 + t * 0.7))) * S;
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.05 * S, len, 4), mat(i % 2 ? hair : shade(hair, 0.85)));
        c.scale.set(0.4, 1, 1);
        const dir = nn.clone().addScaledVector(tan, 0.55).normalize();
        orient(c, dir);
        c.position.copy(p).addScaledVector(dir, len * 0.38);
        detail.add(c);
      }
      break;
    }
    case 'spines': {
      const k = 5;
      for (let i = 0; i < k; i++) {
        const t = i / (k - 1);
        const { p, n: nn, t: tan } = midline(hs, 1.45 + t * 1.25);
        const len = (0.1 - t * 0.04) * S;
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.03 * S, len, 6), hornM);
        const dir = nn.clone().addScaledVector(tan, 0.6).normalize();
        orient(c, dir);
        c.position.copy(p).addScaledVector(dir, len * 0.4);
        detail.add(c);
      }
      break;
    }
    case 'plates': {
      const k = 4;
      const pm = mat(fr.chance(0.5) ? P.accent : P.horn);
      for (let i = 0; i < k; i++) {
        const t = i / (k - 1);
        const { p, n: nn, t: tan } = midline(hs, 1.25 + t * 1.3);
        const h = (0.075 - t * 0.02) * S;
        const plate = ellipsoid(0.014 * S, h, 0.06 * S, pm, 10);
        const Z = tan.clone().addScaledVector(nn, -tan.dot(nn)).normalize();
        plate.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(nn.clone().cross(Z).normalize(), nn, Z));
        plate.position.copy(p).addScaledVector(nn, h * 0.55);
        detail.add(plate);
      }
      break;
    }
    case 'tuft': {
      const k = 6;
      const top = hs.point(0, Math.PI / 2 - 0.001);
      for (let i = 0; i < k; i++) {
        const a = (i / k) * Math.PI * 2 + 0.3;
        const len = fr.range(0.1, 0.16) * S;
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.03 * S, len, 4), mat(i % 2 ? hair : shade(hair, 0.85)));
        const dir = v3(Math.sin(a) * 0.55, 1, Math.cos(a) * 0.4 - 0.15).normalize();
        orient(c, dir);
        c.position.copy(top).addScaledVector(dir, len * 0.4).add(v3(0, -0.01, -0.03 * S));
        detail.add(c);
      }
      break;
    }
    case 'frill': {
      // A fan of rays behind the head with a scalloped membrane.
      const big = Math.max(hs.rx, hs.ry) * 1.32;
      const z = -hs.rz * 0.35;
      const yc = hs.ry * 0.05;
      const sh = new THREE.Shape();
      const a0 = -0.35, a1 = Math.PI + 0.35, k = 7;
      sh.moveTo(0, 0);
      for (let i = 0; i <= k; i++) {
        const a = a0 + ((a1 - a0) * i) / k;
        sh.lineTo(Math.cos(a) * big, Math.sin(a) * big);
        if (i < k) { const am = a + (a1 - a0) / k / 2; sh.lineTo(Math.cos(am) * big * 0.84, Math.sin(am) * big * 0.84); }
      }
      sh.lineTo(0, 0);
      const mem = new THREE.Mesh(new THREE.ShapeGeometry(sh, 2), mat(P.accent2, { double: true }));
      mem.position.set(0, yc, z);
      detail.add(mem);
      for (let i = 0; i <= k; i++) {
        const a = a0 + ((a1 - a0) * i) / k;
        const ray = taperedTube([v3(Math.cos(a) * big * 0.5, yc + Math.sin(a) * big * 0.5, z + 0.006), v3(Math.cos(a) * big * 1.04, yc + Math.sin(a) * big * 1.04, z + 0.006)], 0.016 * S, 0.004, mat(P.accent), 4, 5);
        detail.add(ray);
      }
      break;
    }
  }

  // ── whiskers and feelers
  switch (F.whiskers) {
    case 'cat': {
      const wm = mat(darkInk);
      const p = Math.max(L.mouthTop + 0.03, Math.min(np, L.eyeBottom - 0.04));
      for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
        const yaw = sd * (0.16 + i * 0.015);
        const base = hs.point(yaw, p - i * 0.035).addScaledVector(hs.normal(yaw, p), -0.003);
        const out1 = base.clone().add(v3(sd * 0.12 * S, (1 - i) * 0.02 * S, 0.03 * S));
        const out2 = base.clone().add(v3(sd * 0.24 * S, (1 - i) * 0.05 * S - 0.02 * S, 0.0));
        detail.add(taperedTube([base, out1, out2], 0.007, 0.003, wm, 8, 4));
      }
      break;
    }
    case 'feelers': {
      const p = Math.min(1.2, L.eyeTop + 0.3);
      for (const sd of [-1, 1]) {
        const piv = dyn(skip(new THREE.Group()));
        piv.position.copy(hs.point(sd * 0.3, p)).multiplyScalar(0.98);
        head.add(piv);
        const len = 0.24 * S;
        const pts = [v3(), v3(sd * 0.04 * S, len * 0.5, 0.02), v3(sd * 0.1 * S, len, -0.01)];
        piv.add(taperedTube(pts, 0.012 * S, 0.006 * S, mat(shade(P.skinShade, 0.85)), 10, 5));
        piv.add(at(ellipsoid(0.026 * S, 0.026 * S, 0.026 * S, mat(P.accent, { emissive: 0.2 }), 8), pts[2].x, pts[2].y, pts[2].z));
        out.push(dangle(piv, 'spring', 40, 3, 1.1, 0.6));
      }
      break;
    }
    case 'barbels': {
      for (const sd of [-1, 1]) {
        const piv = dyn(skip(new THREE.Group()));
        const yaw = sd * Math.min(1.2, L.mouthHalf + 0.06);
        piv.position.copy(hs.point(yaw, g.mouth.drop + 0.04)).addScaledVector(hs.normal(yaw, g.mouth.drop + 0.04), 0.005);
        head.add(piv);
        const len = 0.24 * S;
        piv.add(taperedTube([v3(), v3(sd * 0.06 * S, -len * 0.3, 0.02), v3(sd * 0.08 * S, -len * 0.7, 0.01), v3(sd * 0.05 * S, -len, 0)], 0.013 * S, 0.004, mat(shade(hair, 0.9)), 12, 5));
        out.push(dangle(piv, 'hang', 20, 2.2, 1.6, 0.9));
      }
      break;
    }
  }

  // ── forehead
  const fp = Math.max(L.eyeTop + 0.16, 0.5);
  if (!F.stalks && fp < 1.05) switch (F.forehead) {
    case 'gem': {
      const gm = ellipsoid(0.026 * S, 0.032 * S, 0.016 * S, mat(P.accent, { emissive: 0.3 }), 10);
      hs.place(gm, 0, fp, 0.008);
      detail.add(gm);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.032 * S, 0.007 * S, 4, 12), mat(P.metal));
      hs.place(rim, 0, fp, 0.006);
      rim.scale.y = 1.2;
      detail.add(rim);
      break;
    }
    case 'socket': {
      const grp = hs.place(new THREE.Group(), 0, fp + 0.02, 0.002);
      grp.add(ellipsoid(0.03 * S, 0.065 * S, 0.012, mat(P.skinShade), 10));
      grp.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.008 * S, 0.11 * S, 0.012), mat(shade(P.skinShade, 0.5))), 0, 0, 0.006));
      for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) {
        const lash = new THREE.Mesh(new THREE.BoxGeometry(0.005 * S, 0.024 * S, 0.008), mat(shade(P.skinShade, 0.5)));
        lash.position.set(sd * 0.016 * S, (i - 0.5) * 0.04 * S, 0.006); lash.rotation.z = sd * 1.2; grp.add(lash);
      }
      detail.add(grp);
      break;
    }
    case 'nubs':
      for (const sd of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.024 * S, 0.05 * S, 6), hornM);
        hs.place(c, sd * 0.2, fp, 0.012);
        c.rotateX(Math.PI / 2);
        c.rotateZ(-sd * 0.3);
        detail.add(c);
      }
      break;
    case 'wrinkles':
      for (let i = 0; i < 3; i++) {
        const p = fp + i * 0.065;
        if (p > 1.15) break;
        const w = 0.34 - i * 0.06;
        const pts = [-1, -0.5, 0, 0.5, 1].map((u) => { const pp = p + Math.abs(u) * 0.03 * (i % 2 ? -1 : 1); return hs.point(u * w, pp).addScaledVector(hs.normal(u * w, pp), 0.002); });
        detail.add(taperedTube(pts, 0.007 * S, 0.004 * S, crease, 10, 4));
      }
      break;
  }
  if (F.forehead === 'scar' && !F.stalks) {
    // A stitched scar cutting down across one side of the face.
    const sd = fr.chance(0.5) ? 1 : -1;
    const e = L.eyes.reduce((a, b) => (sd * b.yaw > sd * a.yaw ? b : a));
    const y0 = Math.min(1.1, e.pitch + e.ang * 2.2), y1 = Math.max(L.mouthTop + 0.02, e.pitch - e.ang * 1.8);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const yaw = e.yaw + sd * (-0.12 + t * 0.26), p = y0 + (y1 - y0) * t;
      pts.push(hs.point(yaw, p).addScaledVector(hs.normal(yaw, p), 0.003));
    }
    detail.add(taperedTube(pts, 0.011 * S, 0.008 * S, mat(shade(P.skinShade, 0.85)), 12, 4));
    for (const t of [0.15, 0.4, 0.65, 0.88]) {
      const yaw = e.yaw + sd * (-0.12 + t * 0.26), p = y0 + (y1 - y0) * t;
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.04 * S, 0.008 * S, 0.008), mat(shade(P.skinShade, 0.45)));
      hs.place(st, yaw, p, 0.006);
      st.rotateZ(sd * 0.5);
      detail.add(st);
    }
  }

  // ── warts and boils, kept off the eyes, nose and mouth
  const wartM = mat(shade(P.skinShade, 1.05));
  const wartM2 = mat(shade(P.skin, 1.12));
  let placed = 0;
  for (let tries = 0; tries < 40 && placed < F.warts; tries++) {
    const yaw = fr.range(-1.5, 1.5), p = fr.range(-0.55, 1.05);
    if (L.eyes.some((e) => Math.hypot((yaw - e.yaw) * Math.cos(p), p - e.pitch) < e.ang * 1.9)) continue;
    if (Math.abs(yaw) < L.mouthHalf + 0.15 && p < L.mouthTop + 0.08 && p > L.mouthBottom - 0.1) continue;
    if (Math.abs(yaw) < 0.25 && Math.abs(p - np) < 0.15) continue;
    const r0 = fr.range(0.012, 0.024) * S;
    const w = ellipsoid(r0, r0, r0 * 0.7, placed % 2 ? wartM : wartM2, 8);
    hs.place(w, yaw, p, -r0 * 0.15);
    detail.add(w);
    if (r0 > 0.019 * S) { const dot = ellipsoid(r0 * 0.35, r0 * 0.35, r0 * 0.3, mat(shade(P.skinShade, 0.7)), 6); hs.place(dot, yaw, p, r0 * 0.55); detail.add(dot); }
    placed++;
  }
  return out;
}
