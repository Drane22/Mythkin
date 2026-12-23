import * as THREE from 'three';
import { dyn, mergeStatic, shade, skip } from './detail';
import { dangle, type Dangle } from './rig';
import type { Rng } from './rng';
import { at, ellipsoid, mat, taperedTube, v3 } from './toon';
import type { Genome, TrimPattern } from './types';

type RadiusFn = (t: number) => number;

/** Point on the lathe torso at height fraction t and angle a (0 = front), lifted along the surface normal. */
export function torsoAt(R: RadiusFn, bh: number, t: number, a: number, lift = 0): { p: THREE.Vector3; n: THREE.Vector3 } {
  const e = 0.01;
  const dR = (R(Math.min(1, t + e)) - R(Math.max(0, t - e))) / (2 * e * bh);
  const n = v3(Math.sin(a), -dR, Math.cos(a)).normalize();
  const r = R(t);
  const p = v3(Math.sin(a) * r, t * bh, Math.cos(a) * r).addScaledVector(n, lift);
  return { p, n };
}

function orient(o: THREE.Object3D, dir: THREE.Vector3): void {
  o.quaternion.setFromUnitVectors(v3(0, 1, 0), dir.clone().normalize());
}

/** Lay an object flat on the torso: z out of the skin, y up the body. */
function lay(o: THREE.Object3D, p: THREE.Vector3, n: THREE.Vector3): void {
  const x = v3(0, 1, 0).cross(n).normalize();
  const y = n.clone().cross(x).normalize();
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
  o.position.copy(p);
}

// ───────────────────────── chest, navel, spine ─────────────────────────

export function buildChest(g: Genome, deco: THREE.Group, R: RadiusFn, bh: number): void {
  const P = g.palette;
  const A = g.anatomy;
  const belly = mat(P.belly);
  const W = g.body.w;
  switch (A.chest) {
    case 'plates':
      for (const [i, t] of [0.64, 0.5, 0.36].entries()) {
        const { p, n } = torsoAt(R, bh, t, 0, 0.004);
        const plate = ellipsoid(R(t) * (0.62 - i * 0.04), bh * 0.065, 0.03, mat(i % 2 ? shade(P.belly, 0.88) : P.belly), 14);
        lay(plate, p, n);
        deco.add(plate);
      }
      break;
    case 'scutes':
      for (let i = 0; i < 6; i++) {
        const t = 0.7 - i * 0.085;
        const { p, n } = torsoAt(R, bh, t, 0, 0.002);
        const band = ellipsoid(R(t) * 0.5 * (1 - Math.abs(i - 2.5) * 0.08), bh * 0.032, 0.016, belly, 12);
        lay(band, p, n);
        deco.add(band);
      }
      break;
    case 'ribs': {
      const rm = mat(shade(P.skinShade, 0.8));
      for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
        const t0 = 0.72 - i * 0.1;
        const pts = [0, 1, 2, 3].map((k) => torsoAt(R, bh, t0 - k * 0.03, sd * (0.32 + k * 0.28), 0.002).p);
        deco.add(taperedTube(pts, 0.011, 0.005, rm, 10, 4));
      }
      const { p, n } = torsoAt(R, bh, 0.6, 0, 0.002);
      const st = ellipsoid(0.014, bh * 0.15, 0.01, rm, 6);
      lay(st, p, n);
      deco.add(st);
      break;
    }
    case 'fur': {
      const fm = [mat(shade(P.skin, 0.9)), mat(shade(P.belly, 1.05))];
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 1.5;
        const t = 0.76 - Math.abs(a) * 0.06 - (i % 2) * 0.05;
        const { p, n } = torsoAt(R, bh, t, a, -0.005);
        const len = 0.09 - Math.abs(a) * 0.025;
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.03, len, 4), fm[i % 2]);
        const dir = n.clone().multiplyScalar(0.6).add(v3(0, -1, 0)).normalize();
        orient(c, dir);
        c.position.copy(p).addScaledVector(dir, len * 0.4);
        deco.add(c);
      }
      break;
    }
    case 'sternum': {
      const hm = mat(P.horn);
      for (let i = 0; i < 4; i++) {
        const t = 0.74 - i * 0.11;
        const { p, n } = torsoAt(R, bh, t, 0, 0.004);
        const k = ellipsoid(0.022 + 0.004 * (i % 2), 0.03, 0.018, hm, 8);
        lay(k, p, n);
        deco.add(k);
      }
      break;
    }
  }
  if (g.anatomy.navel && A.chest !== 'plates' && A.chest !== 'scutes') {
    const { p, n } = torsoAt(R, bh, 0.3, 0, -0.002);
    const nav = ellipsoid(Math.min(0.02, W * 0.05), 0.012, 0.008, mat(shade(P.skinShade, 0.65)), 8);
    lay(nav, p, n);
    deco.add(nav);
  }
}

export function buildSpine(g: Genome, deco: THREE.Group, R: RadiusFn, bh: number): void {
  const P = g.palette;
  const lift = g.bodywear === 'cloak' ? R(0.6) * 0.3 : 0;
  const along = (k: number, t0 = 0.86, t1 = 0.3) => Array.from({ length: k }, (_, i) => t0 + ((t1 - t0) * i) / Math.max(1, k - 1));
  switch (g.anatomy.spine) {
    case 'spikes':
      for (const [i, t] of along(5).entries()) {
        const { p, n } = torsoAt(R, bh, t, Math.PI, lift - 0.004);
        const len = 0.14 - i * 0.015;
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.038, len, 6), mat(P.horn));
        const dir = n.clone().add(v3(0, 0.45, 0)).normalize();
        orient(c, dir);
        c.position.copy(p).addScaledVector(dir, len * 0.4);
        deco.add(c);
      }
      break;
    case 'plates':
      for (const [i, t] of along(4, 0.82, 0.32).entries()) {
        const { p, n } = torsoAt(R, bh, t, Math.PI, lift);
        const h = 0.085 - Math.abs(i - 1.5) * 0.015;
        const pl = ellipsoid(0.012, h, 0.06, mat(i % 2 ? P.accent : shade(P.accent, 0.8)), 10);
        const z = v3(0, 1, 0).addScaledVector(n, -n.y).normalize();
        pl.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(n.clone().cross(z).normalize(), n, z));
        pl.position.copy(p).addScaledVector(n, h * 0.5);
        deco.add(pl);
      }
      break;
    case 'ridge':
      for (const t of along(7, 0.86, 0.26)) {
        const { p, n } = torsoAt(R, bh, t, Math.PI, lift - 0.006);
        const b = ellipsoid(0.034, 0.03, 0.034, mat(P.horn), 8);
        b.position.copy(p).addScaledVector(n, 0.014);
        deco.add(b);
      }
      break;
    case 'fin': {
      // A membrane strip along the back, with darker rays.
      const ts = along(9, 0.88, 0.22);
      const pos: number[] = [], idx: number[] = [];
      const rays: [THREE.Vector3, THREE.Vector3][] = [];
      for (const [i, t] of ts.entries()) {
        const { p, n } = torsoAt(R, bh, t, Math.PI, lift - 0.004);
        const h = (0.05 + 0.08 * Math.sin((Math.PI * i) / (ts.length - 1))) * (i % 2 ? 0.8 : 1);
        const top = p.clone().addScaledVector(n, h).add(v3(0, 0.02, 0));
        pos.push(p.x, p.y, p.z, top.x, top.y, top.z);
        if (i % 2 === 0) rays.push([p, top]);
        if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      deco.add(new THREE.Mesh(geo, mat(P.accent2, { double: true })));
      for (const [a, b] of rays) deco.add(taperedTube([a, b], 0.01, 0.004, mat(P.accent), 3, 4));
      break;
    }
  }
}

// ───────────────────────── shoulders, hands, feet ─────────────────────────

export function buildShoulderPad(g: Genome, shoulder: THREE.Object3D, side: number, th: number): void {
  const P = g.palette;
  const grp = skip(new THREE.Group());
  shoulder.add(grp);
  const s = Math.max(0.075, th * 2.3);
  switch (g.anatomy.shoulders) {
    case 'bone': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(P.paper));
      cap.scale.set(s * 1.1, s * 0.8, s);
      cap.position.y = th * 0.2;
      grp.add(cap);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(s * 0.28, s * 0.9, 6), mat(P.horn));
      horn.position.set(side * s * 0.3, th * 0.2 + s * 0.9, 0);
      horn.rotation.z = -side * 0.5;
      grp.add(horn);
      break;
    }
    case 'spikes':
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(s * 0.3, s * (1 - i * 0.2), 6), mat(P.horn));
        c.position.set(side * (i * s * 0.3), th * 0.5 + s * 0.3, (i - 1) * s * 0.35);
        c.rotation.z = -side * (0.3 + i * 0.35);
        grp.add(c);
      }
      break;
    case 'fur':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const c = new THREE.Mesh(new THREE.ConeGeometry(s * 0.35, s * 1.1, 4), mat(i % 2 ? P.accent2 : shade(P.accent2, 0.8)));
        const dir = v3(Math.sin(a) * 0.8, 0.6, Math.cos(a) * 0.8).normalize();
        orient(c, dir);
        c.position.copy(dir).multiplyScalar(s * 0.5).add(v3(0, th * 0.4, 0));
        grp.add(c);
      }
      break;
    case 'pads': {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(P.accent2));
      dome.scale.set(s * 1.15, s * 0.75, s * 1.05);
      dome.position.y = th * 0.1;
      grp.add(dome);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 4, 16), mat(P.metal));
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(s * 1.15, s * 1.05, s);
      rim.position.y = th * 0.1;
      grp.add(rim);
      grp.add(at(ellipsoid(s * 0.2, s * 0.2, s * 0.2, mat(P.metal), 6), 0, th * 0.1 + s * 0.72, 0));
      break;
    }
  }
  mergeStatic(grp);
}

/** Bangles, bead strings or cuffs around a wrist (wrist local +y points back up the forearm). */
export function buildWrist(g: Genome, wrist: THREE.Object3D, th: number, k: number): void {
  const P = g.palette;
  const grp = skip(new THREE.Group());
  wrist.add(grp);
  const r = th * 1.35;
  switch (g.adorn.wrists) {
    case 'bands':
      for (let i = 0; i < 2; i++) {
        const b = new THREE.Mesh(new THREE.TorusGeometry(r, Math.max(0.006, th * 0.28), 5, 14), mat(P.metal));
        b.rotation.x = Math.PI / 2; b.position.y = 0.018 + i * 0.026 * k; grp.add(b);
      }
      break;
    case 'beads':
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        grp.add(at(ellipsoid(th * 0.42, th * 0.42, th * 0.42, mat(i % 2 ? P.accent : P.metal), 6), Math.sin(a) * r, 0.02, Math.cos(a) * r));
      }
      break;
    case 'cuffs': {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.15, 0.05 * k, 12, 1, true), mat(P.metal, { double: true }));
      c.position.y = 0.03; grp.add(c);
      grp.add(at(ellipsoid(th * 0.4, th * 0.5, th * 0.3, mat(P.accent, { emissive: 0.2 }), 8), 0, 0.03, r * 1.12));
      break;
    }
  }
  mergeStatic(grp);
}

/** Claw tips and knuckle bumps for a finger running from the wrist toward `tip`. */
export function fingerDetail(g: Genome, wrist: THREE.Object3D, mid: THREE.Vector3, tip: THREE.Vector3, th: number): void {
  const P = g.palette;
  if (g.anatomy.claws) {
    const dir = tip.clone().sub(mid).normalize();
    const len = Math.max(0.018, th * 0.9);
    const c = skip(new THREE.Mesh(new THREE.ConeGeometry(Math.max(0.006, th * 0.32), len, 5), mat(P.horn)));
    orient(c, dir);
    c.position.copy(tip).addScaledVector(dir, len * 0.3);
    wrist.add(c);
  }
  if (g.anatomy.knuckles) {
    const kn = skip(ellipsoid(th * 0.5, th * 0.45, th * 0.5, mat(shade(P.skin, 0.93)), 6));
    kn.position.copy(mid).multiplyScalar(0.35);
    wrist.add(kn);
  }
}

/** Toe claws, plus ankle rings or bells, placed in the shin's space. */
export function footDetail(g: Genome, knee: THREE.Object3D, shinEnd: THREE.Vector3, thick: number, footLen: number, toes: boolean): void {
  const P = g.palette;
  const grp = skip(new THREE.Group());
  knee.add(grp);
  if (g.anatomy.claws && toes) for (const a of [-0.45, 0, 0.45]) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.028, 4), mat(P.horn));
    c.rotation.x = Math.PI / 2;
    c.position.copy(shinEnd).add(v3(Math.sin(a) * 0.045, -0.012, footLen * 1.25 + Math.cos(a) * 0.01 + 0.03));
    grp.add(c);
  }
  if (g.adorn.ankles !== 'none') {
    const y = shinEnd.y + 0.035;
    for (let i = 0; i < (g.adorn.ankles === 'rings' ? 2 : 1); i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(thick * 1.35, Math.max(0.006, thick * 0.25), 5, 14), mat(P.metal));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(shinEnd.x, y + i * 0.022, shinEnd.z);
      grp.add(ring);
    }
    if (g.adorn.ankles === 'bells') for (const a of [-0.9, 0, 0.9]) {
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.016, 0.024, 6), mat(P.metal));
      bell.position.set(shinEnd.x + Math.sin(a) * thick * 1.5, y - 0.016, shinEnd.z + Math.cos(a) * thick * 1.5);
      grp.add(bell);
    }
  }
  mergeStatic(grp);
}

// ───────────────────────── tail tips ─────────────────────────

export function buildTailTip(g: Genome, tip: THREE.Object3D, r: number): void {
  const P = g.palette;
  const grp = skip(new THREE.Group());
  tip.add(grp);
  const s = Math.max(0.03, r * 2.2);
  switch (g.anatomy.tailTip) {
    case 'club': {
      grp.add(at(ellipsoid(s * 1.3, s * 1.5, s * 1.3, mat(P.horn), 10), 0, s * 1.1, 0));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const c = new THREE.Mesh(new THREE.ConeGeometry(s * 0.35, s * 0.9, 5), mat(shade(P.horn, 0.75)));
        const dir = v3(Math.sin(a), 0.2, Math.cos(a)).normalize();
        orient(c, dir);
        c.position.copy(dir).multiplyScalar(s * 1.3).add(v3(0, s * 1.1, 0));
        grp.add(c);
      }
      break;
    }
    case 'rattle':
      for (let i = 0; i < 4; i++) grp.add(at(ellipsoid(s * (1 - i * 0.15), s * 0.5, s * 0.7 * (1 - i * 0.15), mat(i % 2 ? P.paper : shade(P.paper, 0.85)), 10), 0, s * (0.3 + i * 0.7), 0));
      break;
    case 'flame':
      for (const [i, [x, h, c]] of ([[0, 2.6, P.accent], [-0.5, 1.8, P.accent2], [0.5, 1.9, P.accent2], [0, 1.2, P.metal]] as const).entries()) {
        const f = new THREE.Mesh(new THREE.ConeGeometry(s * (0.8 - i * 0.12), s * h, 6), mat(c, { emissive: 0.4 }));
        f.position.set(x * s, s * h * 0.5, i === 3 ? s * 0.3 : 0);
        f.rotation.z = -x * 0.5;
        grp.add(f);
      }
      break;
    case 'stinger': {
      grp.add(at(ellipsoid(s * 0.9, s * 1.2, s * 0.9, mat(P.accent), 10), 0, s * 0.8, 0));
      grp.add(taperedTube([v3(0, s * 1.6, 0), v3(0, s * 2.4, s * 0.4), v3(0, s * 2.6, s * 1.2)], s * 0.45, 0.003, mat(P.horn), 8, 6));
      break;
    }
    case 'fluke':
      for (const sd of [-1, 1]) {
        const f = ellipsoid(s * 1.6, s * 0.7, s * 0.25, mat(P.accent), 10);
        f.position.set(sd * s * 1.1, s * 1.0, 0);
        f.rotation.z = sd * 0.6;
        grp.add(f);
      }
      break;
    case 'bell': {
      grp.add(at(new THREE.Mesh(new THREE.TorusGeometry(s * 0.6, s * 0.2, 5, 12), mat(P.accent)), 0, s * 0.2, 0));
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.5, s * 1.2, s * 1.6, 10), mat(P.metal));
      bell.position.y = s * 1.4;
      bell.rotation.x = Math.PI;
      grp.add(bell);
      grp.add(at(ellipsoid(s * 0.35, s * 0.35, s * 0.35, mat(P.pupil), 6), 0, s * 2.3, 0));
      break;
    }
  }
  mergeStatic(grp);
}

// ───────────────────────── necklaces ─────────────────────────

/** Necklaces sit just under the head, sagging toward the front like real strings of beads. */
export function buildNecklace(g: Genome, torso: THREE.Group, deco: THREE.Group, R: RadiusFn, bh: number, r: Rng, dangles: Dangle[]): void {
  const P = g.palette;
  const style = g.adorn.necklace;
  if (style === 'none') return;
  // Low enough to show below big chins.
  const t0 = 0.72;
  const ringPt = (a: number, sag: number, lift: number) => {
    const t = t0 - sag * Math.pow((1 + Math.cos(a)) / 2, 2);
    return torsoAt(R, bh, t, a, lift);
  };
  const metal = mat(P.metal);
  switch (style) {
    case 'beads': {
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const { p } = ringPt(a, 0.08, 0.022);
        deco.add(at(ellipsoid(0.027, 0.027, 0.027, i % 2 ? mat(P.accent) : metal, 8), p.x, p.y, p.z));
      }
      if (r.chance(0.6)) {
        // Hanging banner pendant (cloth with a metal emblem).
        const { p, n: nn } = ringPt(0, 0.08, 0.03);
        const piv = dyn(skip(new THREE.Group()));
        lay(piv, p, nn);
        torso.add(piv);
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.008), mat(P.accent2));
        cloth.position.y = -0.075; piv.add(cloth);
        const em = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.05, 0.01), metal);
        em.position.set(0, -0.055, 0.006); piv.add(em);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.01, 0.01), metal);
        bar.position.set(0, -0.045, 0.006); piv.add(bar);
        for (const x of [-0.025, 0, 0.025]) { const tas = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.025, 4), metal); tas.rotation.x = Math.PI; tas.position.set(x, -0.12, 0); piv.add(tas); }
        dangles.push(dangle(piv, 'spring', 40, 4, 0.6, 0.4));
      }
      break;
    }
    case 'fangs': {
      const pts = Array.from({ length: 25 }, (_, i) => ringPt((i / 24) * Math.PI * 2, 0.06, 0.008).p);
      deco.add(taperedTube(pts, 0.008, 0.008, mat(P.accent2), 48, 4));
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 0.32;
        const { p, n } = ringPt(a, 0.06, 0.02);
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.014, i === 2 ? 0.07 : 0.05, 5), mat(P.teeth));
        fang.rotation.x = Math.PI;
        fang.position.copy(p).add(v3(0, -0.03, 0)).addScaledVector(n, 0.004);
        deco.add(fang);
      }
      break;
    }
    case 'torc': {
      const pts = Array.from({ length: 21 }, (_, i) => ringPt(0.45 + (i / 20) * (Math.PI * 2 - 0.9), 0.03, 0.02).p);
      deco.add(taperedTube(pts, 0.018, 0.018, metal, 40, 6));
      for (const a of [0.45, -0.45]) { const { p } = ringPt(a, 0.03, 0.025); deco.add(at(ellipsoid(0.03, 0.03, 0.03, metal, 8), p.x, p.y, p.z)); }
      break;
    }
    case 'chain': {
      const pts = Array.from({ length: 25 }, (_, i) => ringPt((i / 24) * Math.PI * 2, 0.1, 0.01).p);
      deco.add(taperedTube(pts, 0.007, 0.007, metal, 48, 4));
      const { p, n } = ringPt(0, 0.1, 0.012);
      const piv = dyn(skip(new THREE.Group()));
      lay(piv, p, n);
      torso.add(piv);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 12), metal);
      disc.rotation.x = Math.PI / 2; disc.position.y = -0.04; piv.add(disc);
      piv.add(at(ellipsoid(0.016, 0.016, 0.01, mat(P.accent, { emissive: 0.25 }), 8), 0, -0.04, 0.009));
      dangles.push(dangle(piv, 'spring', 45, 4, 0.6, 0.4));
      break;
    }
    case 'rings':
      for (let i = 0; i < 4; i++) {
        const t = 0.9 - i * 0.045;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(R(t) + 0.012, 0.012, 5, 28), metal);
        ring.rotation.x = Math.PI / 2; ring.position.y = bh * t; deco.add(ring);
      }
      break;
    case 'mala': {
      // A long loop of prayer beads down to the belly, with a tassel.
      const n = 22;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const { p } = ringPt(a, 0.32, 0.02);
        deco.add(at(ellipsoid(0.017, 0.017, 0.017, mat(i % 5 === 0 ? P.metal : P.accent2), 6), p.x, p.y, p.z));
      }
      const { p } = ringPt(0, 0.32, 0.024);
      const tas = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.06, 6), mat(P.accent));
      tas.position.copy(p).add(v3(0, -0.04, 0));
      deco.add(tas);
      break;
    }
  }
}

// ───────────────────────── cloth trims, talisman papers ─────────────────────────

/** Paint a trim pattern inside a w×h strip whose top edge is at y0 (local panel space, facing +z). */
export function trimPattern(kind: TrimPattern, grp: THREE.Object3D, w: number, h: number, y0: number, color: string, z = 0.004): void {
  const m = mat(color);
  const box = (x: number, y: number, bw: number, bh: number, rot = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.004), m);
    b.position.set(x, y, z); b.rotation.z = rot; grp.add(b);
  };
  switch (kind) {
    case 'stripes': box(0, y0 - h * 0.2, w * 0.9, h * 0.08); box(0, y0 - h * 0.55, w * 0.9, h * 0.08); break;
    case 'diamonds': for (let i = 0; i < 3; i++) { const s = Math.min(w * 0.35, h * 0.2); box(0, y0 - h * (0.2 + i * 0.27), s, s, Math.PI / 4); } break;
    case 'dots': for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) box((j - 0.5) * w * 0.45, y0 - h * (0.2 + i * 0.25), w * 0.12, w * 0.12); break;
    case 'zigzag': for (let i = 0; i < 4; i++) box((i - 1.5) * w * 0.22, y0 - h * 0.3 + (i % 2) * h * 0.08, w * 0.26, h * 0.06, i % 2 ? 0.6 : -0.6); break;
  }
}

/** Talisman papers tucked into a belt (or stuck to the chest), each fluttering on its own. */
export function buildPapers(g: Genome, torso: THREE.Group, R: RadiusFn, bh: number, t: number, dangles: Dangle[]): void {
  const P = g.palette;
  const n = g.adorn.papers;
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? 0.5 : -0.75 + (1.5 * i) / (n - 1) + 0.1;
    const { p, n: nn } = torsoAt(R, bh, t, a, 0.018);
    const piv = dyn(skip(new THREE.Group()));
    lay(piv, p, nn);
    torso.add(piv);
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.085, 0.005), mat(P.paper));
    paper.position.y = -0.045; piv.add(paper);
    const ink = mat(P.ink);
    for (const [y, w, hh] of [[-0.03, 0.03, 0.008], [-0.048, 0.01, 0.03], [-0.07, 0.024, 0.008]] as const) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, 0.006), ink);
      b.position.set(0, y, 0.002); piv.add(b);
    }
    dangles.push(dangle(piv, 'spring', 35, 3, 0.9, 0.5));
  }
}
