import * as THREE from 'three';
import { stream } from './rng';
import { dangle, type ArmRig, type Dangle, type LegRig, type Tentacle } from './rig';
import { at, ellipsoid, limb, mat, taperedTube, v3 } from './toon';
import type { Rng } from './rng';
import { mergeStatic, skip } from './detail';
import { buildChest, buildNecklace, buildPapers, buildShoulderPad, buildSpine, buildTailTip, buildWrist, fingerDetail, footDetail, trimPattern } from './anatomy';
import type { Genome, WingStyle } from './types';

/** Torso profile: radius at height fraction t (0 bottom → 1 top). */
export function torsoRadius(g: Genome, t: number): number {
  const s = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t)))), 0.5);
  const w = g.body.w;
  switch (g.body.shape) {
    case 'egg': return w * s * (1.12 - 0.28 * t);
    case 'pear': return w * s * (1.28 - 0.56 * t);
    case 'bean': return w * 1.08 * Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.42);
    case 'round': return w * 1.15 * s;
  }
}

export interface BodyBuild {
  torso: THREE.Group;
  bodyHeight: number;
  arms: ArmRig[];
  legs: LegRig[];
  legsGroup: THREE.Group;
  tail: THREE.Object3D[];
  wings: THREE.Object3D[];
  tentacles: Tentacle[];
  dangles: Dangle[];
  charmAnchors: THREE.Object3D[];
  hipY: number;
  neckTop: number;
}

export function buildBody(g: Genome, r: Rng): BodyBuild {
  const P = g.palette;
  const skin = mat(P.skin);
  const bh = g.body.h;
  const torso = new THREE.Group();
  const dangles: Dangle[] = [];
  const charmAnchors: THREE.Object3D[] = [];

  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 32; i++) { const t = i / 32; prof.push(new THREE.Vector2(Math.max(0.001, torsoRadius(g, t)), t * bh)); }
  torso.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 36), skin));
  if (g.belly && g.anatomy.chest !== 'plates' && g.anatomy.chest !== 'scutes') {
    const belly = ellipsoid(torsoRadius(g, 0.42) * 0.7, bh * 0.3, 0.06, mat(P.belly));
    belly.position.set(0, bh * 0.42, torsoRadius(g, 0.42) * 0.86);
    torso.add(belly);
  }

  // Neck
  let neckTop = bh * 0.94;
  if (g.body.neck > 0) {
    const nr = g.head.size * 0.16;
    torso.add(limb(v3(0, bh * 0.85, 0), v3(0, bh + g.body.neck, 0.02), nr, skin));
    neckTop = bh + g.body.neck;
  }

  const tentacles: Tentacle[] = [];
  const armBuild = buildArms(g, torso, bh, tentacles);
  const { legs, legsGroup, hipY } = buildLegs(g, dangles, tentacles);
  const tail = buildTail(g, torso, bh, dangles);
  const wings = [...buildWings(g, torso, bh), ...armBuild.wings];
  buildBodywear(g, r, torso, bh, dangles, charmAnchors);

  // Sculpted anatomy and jewellery: static bits gather in one group and merge per material.
  const R = (t: number) => torsoRadius(g, t);
  const deco = skip(new THREE.Group());
  torso.add(deco);
  buildChest(g, deco, R, bh);
  buildSpine(g, deco, R, bh);
  buildNecklace(g, torso, deco, R, bh, r, dangles);
  if (g.adorn.papers) buildPapers(g, torso, R, bh, ['belt', 'loincloth'].includes(g.bodywear) ? 0.22 : 0.5, dangles);
  mergeStatic(deco);

  return { torso, bodyHeight: bh, arms: armBuild.arms, legs, legsGroup, tail, wings, tentacles, dangles, charmAnchors, hipY, neckTop };
}

/** A bendy chain of capsules (tentacle arms and octopus legs), waved procedurally by the animator. */
function chain(parent: THREE.Object3D, n: number, total: number, r0: number, r1: number, material: THREE.Material, first: number, curl: number, out: Tentacle[], phase: number, amp = 0.16): void {
  const seg = total / n;
  let p: THREE.Object3D = parent;
  const joints: THREE.Object3D[] = [];
  for (let i = 0; i < n; i++) {
    const j = new THREE.Group();
    j.position.y = i === 0 ? 0 : seg;
    j.rotation.z = i === 0 ? first : curl;
    p.add(j);
    const rr = r0 + (r1 - r0) * (i / (n - 1));
    j.add(limb(v3(), v3(0, seg, 0), rr, material));
    joints.push(j);
    p = j;
  }
  out.push({ joints, rest: joints.map((j) => j.rotation.clone()), phase, amp });
}

// ───────────────────────── arms ─────────────────────────

function hipHeight(g: Genome): number {
  switch (g.legs.style) {
    case 'float': return 0.42;
    case 'serpent': return 0.26;
    case 'tentacles': return 0.2;
    case 'spider': return 0.3;
    default: return g.legs.length;
  }
}

function buildArms(g: Genome, torso: THREE.Group, bh: number, tentacles: Tentacle[]): { arms: ArmRig[]; wings: THREE.Object3D[] } {
  const P = g.palette;
  const out: ArmRig[] = [];
  const wings: THREE.Object3D[] = [];
  const style = g.arms.style;
  if (style === 'none' || g.arms.count === 0) return { arms: out, wings };
  const heights = g.arms.count === 6 ? [0.78, 0.6, 0.42] : g.arms.count === 4 ? [0.74, 0.5] : [0.74];
  const m = mat(P.skin);
  for (const [pi, t] of heights.entries()) {
    const k = 1 - pi * 0.15;
    for (const side of [-1, 1] as const) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * torsoRadius(g, t) * 0.9, bh * t, 0);
      torso.add(shoulder);
      if (style === 'wing') {
        const w = makeWing(g, g.wings.style === 'none' ? 'bat' : g.wings.style, side, 0.95);
        w.rotation.z = -side * 0.5;
        shoulder.add(w);
        wings.push(w);
        continue;
      }
      if (style === 'tentacle') {
        chain(shoulder, 8, (hipHeight(g) + bh * t) * 0.75 * k, g.arms.thick * 1.3, g.arms.thick * 0.45, m, side * -2.3, side * -0.12, tentacles, pi * 1.3 + (side > 0 ? 0 : 2), 0.22);
        continue;
      }
      // Hands should land around the hips/thighs (gangly ones near the knees), never drag on the ground.
      const reach = style === 'gangly' ? 0.5 : 0.36;
      const L = style === 'stub' ? 0.05 : Math.min(g.arms.length * 0.5, (hipHeight(g) + bh * t) * reach) * k;
      const th = g.arms.thick * k;
      shoulder.add(limb(v3(), v3(0, -L, 0), th, m));
      if (pi === 0 && g.anatomy.shoulders !== 'none') buildShoulderPad(g, shoulder, side, th);
      const elbow = new THREE.Group();
      elbow.position.y = -L;
      shoulder.add(elbow);
      if (style !== 'stub') {
        elbow.add(limb(v3(), v3(0, -L, 0), th * 0.9, m));
        const wrist = new THREE.Group();
        wrist.position.y = -L;
        elbow.add(wrist);
        buildHand(g, wrist, side, k);
        if (g.adorn.wrists !== 'none') buildWrist(g, wrist, th * 0.9, k);
        mergeStatic(wrist);
      }
      const rest: [number, number, number] = style === 'stub' ? [0, 0, side * 1.0] : [0.1 + pi * 0.2, 0, side * (0.55 + pi * 0.25)];
      shoulder.rotation.set(...rest);
      const restElbow = style === 'stub' ? 0 : style === 'gangly' ? -0.35 : -0.7 - pi * 0.2;
      elbow.rotation.x = restElbow;
      out.push({ shoulder, elbow, side, rest, restElbow });
    }
  }
  return { arms: out, wings };
}

function buildHand(g: Genome, wrist: THREE.Group, side: number, k: number): void {
  const P = g.palette;
  const m = mat(P.skin);
  const th = g.arms.thick * k;
  switch (g.arms.hand) {
    case 'mitten': {
      const mitt = ellipsoid(th * 2, th * 2.4, th * 1.5, m, 10);
      mitt.position.y = -th * 1.6;
      wrist.add(mitt);
      if (g.anatomy.claws) for (const x of [-0.6, 0, 0.6]) fingerDetail(g, wrist, v3(x * th * 1.4, -th * 3, th * 0.6), v3(x * th * 1.5, -th * 3.9, th * 0.9), th * 0.7);
      return;
    }
    case 'pincer': {
      const shell = mat(P.accent);
      const palm = ellipsoid(th * 2.2, th * 2.6, th * 1.8, shell, 10);
      palm.position.y = -th * 1.8;
      wrist.add(palm);
      const base = v3(0, -th * 3, 0);
      wrist.add(taperedTube([base, base.clone().add(v3(side * 0.035, -0.05, 0.03)), base.clone().add(v3(side * 0.005, -0.11, 0.05))], th * 1.1, 0.004, shell, 8, 6));
      wrist.add(taperedTube([base, base.clone().add(v3(-side * 0.03, -0.04, 0.03)), base.clone().add(v3(-side * 0.005, -0.08, 0.05))], th * 0.8, 0.004, shell, 8, 6));
      return;
    }
    case 'blade': {
      const blade = taperedTube([v3(), v3(0, -0.08, 0.04), v3(0, -0.17, 0.12), v3(0, -0.2, 0.22)], 0.035, 0.002, mat(P.horn), 12, 6);
      blade.scale.x = 0.35;
      wrist.add(blade);
      return;
    }
  }
  wrist.add(ellipsoid(th * 1.5, th * 1.3, th * 1.2, m, 8));
  const n = g.arms.fingers;
  const L = (g.arms.hand === 'long' ? 0.17 : 0.1) * k;
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - 0.5) * 1.3;
    const dir = v3(Math.sin(a) * side * 0.6, -Math.cos(a), 0.25);
    const mid = dir.clone().multiplyScalar(L * 0.55).add(v3(0, 0, L * 0.08));
    const tip = dir.clone().multiplyScalar(L).add(v3(side * 0.01, 0, L * 0.35));
    wrist.add(taperedTube([v3(), mid, tip], th * 0.55, 0.003, m, 8, 5));
    fingerDetail(g, wrist, mid, tip, th * 0.55);
  }
}

// ───────────────────────── legs ─────────────────────────

function buildLegs(g: Genome, dangles: Dangle[], tentacles: Tentacle[]): { legs: LegRig[]; legsGroup: THREE.Group; hipY: number } {
  const P = g.palette;
  const legsGroup = new THREE.Group();
  const legs: LegRig[] = [];
  const m = mat(P.skin);
  const L = g.legs.length;
  const th = g.legs.thick;
  const hipY = hipHeight(g);
  switch (g.legs.style) {
    case 'float': {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        const pivot = new THREE.Group();
        pivot.position.set(Math.sin(a) * g.body.w * 0.6, hipY + 0.06, Math.cos(a) * g.body.w * 0.6);
        legsGroup.add(pivot);
        const wisp = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 6), mat(P.skin));
        wisp.rotation.x = Math.PI; wisp.position.y = -0.11;
        pivot.add(wisp);
        dangles.push(dangle(pivot, 'hang', 25, 3, 1.4, 0.9));
      }
      return { legs, legsGroup, hipY };
    }
    case 'serpent': {
      const pts: THREE.Vector3[] = [];
      const turns = Math.PI * 2.3;
      for (let i = 0; i <= 18; i++) {
        const t = i / 18, a = t * turns + Math.PI;
        const R = 0.34 - t * 0.1;
        pts.push(v3(Math.sin(a) * R, hipY * (1 - t) * 0.6 + 0.06 + Math.sin(t * Math.PI) * 0.05, Math.cos(a) * R * 0.8 - 0.05));
      }
      pts[0] = v3(0, hipY + 0.05, 0);
      legsGroup.add(taperedTube(pts, g.body.w * 0.6, 0.02, m, 48, 10, 1.3));
      return { legs, legsGroup, hipY };
    }
    case 'tentacles': {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.25;
        const root = new THREE.Group();
        root.position.set(Math.sin(a) * g.body.w * 0.55, hipY * 0.9, Math.cos(a) * g.body.w * 0.55);
        root.rotation.y = a - Math.PI / 2;
        legsGroup.add(root);
        chain(root, 8, 0.5 + (i % 2) * 0.08, g.body.w * 0.22, 0.012, m, -2.75, 0.24, tentacles, i * 1.1, 0.1);
      }
      return { legs, legsGroup, hipY };
    }
    case 'spider': {
      for (const a of [0.6, 1.57, 2.5, -0.6, -1.57, -2.5]) {
        const hip = new THREE.Group();
        hip.position.set(Math.sin(a) * g.body.w * 0.5, hipY + 0.04, Math.cos(a) * g.body.w * 0.5);
        hip.rotation.y = a - Math.PI / 2;
        legsGroup.add(hip);
        const knee = v3(0.2, 0.16, 0), foot = v3(0.44, -hipY - 0.04, 0);
        hip.add(limb(v3(), knee, th * 0.8, m));
        hip.add(limb(knee, foot, th * 0.6, m));
        hip.add(at(ellipsoid(th * 0.9, th * 0.9, th * 0.9, m, 6), knee.x, knee.y, knee.z));
        legs.push({ hip, knee: null, side: a > 0 ? 1 : -1 });
      }
      return { legs, legsGroup, hipY };
    }
  }
  const spots: [number, number, 1 | -1][] =
    g.legs.style === 'quad' ? [[-g.legs.stance, 0.12, -1], [g.legs.stance, 0.12, 1], [-g.legs.stance, -0.12, -1], [g.legs.stance, -0.12, 1]]
    : g.legs.style === 'tripod' ? [[-g.legs.stance, 0.08, -1], [g.legs.stance, 0.08, 1], [0, -0.14, 1]]
    : g.legs.style === 'pogo' ? [[0, 0, 1]]
    : [[-g.legs.stance, 0, -1], [g.legs.stance, 0, 1]];
  for (const [x, z, side] of spots) legs.push(makeLeg(g, legsGroup, x, z, side, L, g.legs.style === 'pogo' ? th * 2 : th));
  return { legs, legsGroup, hipY };
}

function makeLeg(g: Genome, group: THREE.Group, x: number, z: number, side: 1 | -1, L: number, th: number): LegRig {
  const P = g.palette;
  const m = mat(P.skin);
  const hip = new THREE.Group();
  hip.position.set(x, L + 0.04, z);
  group.add(hip);
  const knee = new THREE.Group();
  const upper = L * 0.5;
  if (g.legs.style === 'bird') {
    hip.add(limb(v3(), v3(0, -upper * 0.8, 0.08), th, m));
    knee.position.set(0, -upper * 0.8, 0.08);
    hip.add(knee);
    knee.add(limb(v3(), v3(0, -(L - upper * 0.8) + 0.02, -0.08), th * 0.7, m));
    const ankle = v3(0, -(L - upper * 0.8) + 0.02, -0.08);
    for (const a of [-0.5, 0, 0.5]) knee.add(taperedTube([ankle, ankle.clone().add(v3(Math.sin(a) * 0.05, -0.015, Math.cos(a) * 0.07)), ankle.clone().add(v3(Math.sin(a) * 0.09, -0.02, Math.cos(a) * 0.13))], th * 0.45, 0.004, mat(P.horn), 6, 5));
    knee.add(taperedTube([ankle, ankle.clone().add(v3(0, -0.02, -0.07))], th * 0.4, 0.004, mat(P.horn), 4, 5));
    if (g.adorn.ankles !== 'none') footDetail(g, knee, ankle, th * 0.75, 0, false);
    mergeStatic(knee);
    return { hip, knee, side };
  }
  const thick = g.legs.style === 'stubby' ? th * 2.2 : g.legs.style === 'hoof' ? th * 1.25 : th;
  hip.add(limb(v3(), v3(0, -upper, 0.02), thick, m));
  knee.position.set(0, -upper, 0.02);
  hip.add(knee);
  const shinEnd = v3(0, -(L - upper) + 0.03, -0.02);
  knee.add(limb(v3(), shinEnd, thick * (g.legs.style === 'hoof' ? 1.15 : 0.9), m));
  if (g.legs.style === 'hoof') {
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(thick * 1.2, thick * 1.5, 0.06, 8), mat(P.horn));
    hoof.position.copy(shinEnd).add(v3(0, -0.01, 0));
    knee.add(hoof);
    footDetail(g, knee, shinEnd.clone().add(v3(0, 0.03, 0)), thick * 1.15, 0, false);
  } else {
    const footLen = g.legs.style === 'stubby' ? 0.08 : g.legs.style === 'pogo' ? 0.13 : 0.1;
    const foot = ellipsoid(thick * 1.6 + 0.02, 0.028, footLen, m, 10);
    foot.position.copy(shinEnd).add(v3(0, -0.01, footLen * 0.55));
    knee.add(foot);
    if (g.legs.style !== 'stubby') for (const a of [-0.45, 0, 0.45]) {
      const toe = ellipsoid(0.014, 0.014, 0.03, m, 6);
      toe.position.copy(shinEnd).add(v3(Math.sin(a) * 0.04, -0.012, footLen * 1.25 + Math.cos(a) * 0.01));
      knee.add(toe);
    }
    footDetail(g, knee, shinEnd, thick, footLen, g.legs.style !== 'stubby');
  }
  mergeStatic(knee);
  return { hip, knee, side };
}

// ───────────────────────── tail & wings ─────────────────────────

function buildTail(g: Genome, torso: THREE.Group, bh: number, _dangles: Dangle[]): THREE.Object3D[] {
  if (g.tail.style === 'none') return [];
  const P = g.palette;
  const serpent = g.tail.style === 'serpent';
  const n = serpent ? 12 : 8;
  const total = g.tail.length * (serpent ? 1.0 : 0.6);
  const seg = total / n;
  const color = serpent && g.palette.accent ? P.accent : P.skin;
  const m = mat(color);
  const root = new THREE.Group();
  root.position.set(0, bh * 0.2, -torsoRadius(g, 0.2) * 0.85);
  torso.add(root);
  const joints: THREE.Object3D[] = [];
  let parent: THREE.Object3D = root;
  const r0 = serpent ? 0.05 : 0.03;
  for (let i = 0; i < n; i++) {
    const j = new THREE.Group();
    j.position.y = i === 0 ? 0 : seg;
    // Rest pose: out the back and down, then curling up and to one side.
    if (i === 0) j.rotation.set(-2.2, 0.0, 0.55);
    else j.rotation.set(0.28, 0, 0.06);
    parent.add(j);
    const rr = r0 * (1 - (i / n) * 0.7);
    j.add(limb(v3(), v3(0, seg, 0), rr, m));
    joints.push(j);
    parent = j;
  }
  const tip = new THREE.Group();
  tip.position.y = seg;
  parent.add(tip);
  switch (g.tail.style) {
    case 'tuft': { const tuft = at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), mat(P.accent2)), 0, 0.06, 0); tuft.scale.set(0.8, 1.3, 0.8); tip.add(tuft); } break;
    case 'spade': { const s = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 4), mat(P.accent)); s.position.y = 0.06; s.scale.z = 0.3; tip.add(s); break; }
    case 'leaf': { const l = ellipsoid(0.06, 0.12, 0.025, mat(P.metal)); l.position.y = 0.1; tip.add(l); break; }
    case 'serpent': case 'thin': buildTailTip(g, tip, r0 * 0.3); break;
  }
  return joints;
}

function buildWings(g: Genome, torso: THREE.Group, bh: number): THREE.Object3D[] {
  if (g.wings.style === 'none') return [];
  const out: THREE.Object3D[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = makeWing(g, g.wings.style, side, g.wings.size);
    pivot.position.set(side * 0.06, bh * 0.72, -torsoRadius(g, 0.72) * 0.85);
    torso.add(pivot);
    out.push(pivot);
  }
  return out;
}

function makeWing(g: Genome, style: Exclude<WingStyle, 'none'>, side: 1 | -1, size: number): THREE.Group {
  const P = g.palette;
  const S = size * 0.6;
  const pivot = new THREE.Group();
  pivot.rotation.y = side * -0.6;
  pivot.userData.side = side;
  const wing = new THREE.Group();
  wing.scale.x = side;
  pivot.add(wing);
  switch (style) {
    case 'bat': {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0); sh.lineTo(0.12 * S, 0.3 * S); sh.lineTo(0.5 * S, 0.44 * S); sh.lineTo(0.62 * S, 0.22 * S);
      sh.quadraticCurveTo(0.5 * S, 0.18 * S, 0.46 * S, 0.06 * S); sh.quadraticCurveTo(0.36 * S, 0.06 * S, 0.3 * S, -0.06 * S);
      sh.quadraticCurveTo(0.18 * S, -0.02 * S, 0.12 * S, -0.12 * S); sh.lineTo(0, 0);
      wing.add(new THREE.Mesh(new THREE.ShapeGeometry(sh, 6), mat(P.accent2, { double: true })));
      for (const tip of [v3(0.5, 0.44, 0), v3(0.62, 0.22, 0), v3(0.46, 0.06, 0)]) wing.add(taperedTube([v3(0.12 * S, 0.3 * S, 0.004), tip.multiplyScalar(S).add(v3(0, 0, 0.004))], 0.012, 0.004, mat(P.skinShade), 4, 4));
      wing.add(taperedTube([v3(), v3(0.12 * S, 0.3 * S, 0.004)], 0.016, 0.012, mat(P.skinShade), 4, 4));
      break;
    }
    case 'feather':
      for (let i = 0; i < 5; i++) {
        const a = 0.25 + i * 0.28;
        const L = (0.42 - i * 0.05) * S;
        const f = ellipsoid(L * 0.5, 0.045, 0.012, mat(i % 2 ? P.belly : P.accent, { double: true }), 10);
        f.position.set(Math.cos(a) * L * 0.5, Math.sin(a) * L * 0.5 + 0.05 * S, i * 0.004);
        f.rotation.z = a;
        wing.add(f);
      }
      break;
    case 'insect':
      for (const [a, L] of [[0.55, 0.42], [-0.05, 0.3]] as const) {
        const f = ellipsoid(L * S * 0.5, 0.07 * S, 0.006, mat(P.iris, { opacity: 0.55, double: true }), 12);
        f.position.set(Math.cos(a) * L * S * 0.5, Math.sin(a) * L * S * 0.5, 0);
        f.rotation.z = a;
        wing.add(f);
      }
      break;
  }
  return pivot;
}

// ───────────────────────── clothing ─────────────────────────

function ring(g: Genome, bh: number, t: number, tube: number, color: THREE.Material): THREE.Mesh {
  const R = torsoRadius(g, t) * 1.02 + tube * 0.4;
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 6, 28), color);
  m.rotation.x = Math.PI / 2;
  m.position.y = bh * t;
  return m;
}

/** Cloth panel with a torn hem; tatter (0…1) deepens and roughens the tears. */
function raggedPanel(w: number, h: number, teeth: number, material: THREE.Material, tatter = 0, r?: Rng): THREE.Mesh {
  const sh = new THREE.Shape();
  teeth += Math.round(tatter * 4);
  sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w * 0.42, -h * 0.85);
  for (let i = teeth; i >= 0; i--) {
    const x = w * 0.42 - ((w * 0.84) * (teeth - i)) / teeth;
    const jag = r ? r.range(-0.08, 0.08) * tatter : 0;
    sh.lineTo(x, (i % 2 ? -h : -h * (0.8 - tatter * 0.18)) + jag * h);
  }
  sh.lineTo(-w / 2, 0);
  return new THREE.Mesh(new THREE.ShapeGeometry(sh, 2), material);
}

function buildBodywear(g: Genome, r: Rng, torso: THREE.Group, bh: number, dangles: Dangle[], anchors: THREE.Object3D[]): void {
  const P = g.palette;
  const cloth = mat(P.accent, { double: true });
  const cloth2 = mat(P.accent2, { double: true });
  const metal = mat(P.metal);
  const addAnchor = (x: number, y: number, z: number) => { const a = new THREE.Object3D(); a.position.set(x, y, z); torso.add(a); anchors.push(a); };
  const A = g.adorn;
  const trimColor = r.pick([P.accent2, P.metal, P.paper]);
  const tr = stream(g.seed, 'build-trim');
  switch (g.bodywear) {
    case 'belt':
    case 'loincloth': {
      const t = 0.24;
      torso.add(ring(g, bh, t, 0.022, mat(g.bodywear === 'belt' ? P.accent2 : P.metal)));
      const R = torsoRadius(g, t);
      if (g.bodywear === 'loincloth') {
        for (const [z, rot] of [[1, 0], [-1, Math.PI]] as const) {
          const pivot = new THREE.Group();
          pivot.position.set(0, bh * t, z * R * 1.02);
          pivot.rotation.y = rot;
          torso.add(pivot);
          const ph = bh * 0.42 + 0.06;
          const panel = raggedPanel(R * 1.1, ph, 5, cloth, A.tatters, tr);
          pivot.add(panel);
          if (A.trim !== 'none') { const tg = skip(new THREE.Group()); pivot.add(tg); trimPattern(A.trim, tg, R * 0.8, ph * 0.8, -0.01, trimColor); mergeStatic(tg); }
          dangles.push(dangle(pivot, 'spring', 40, 4, 0.8, 0.6));
        }
      } else {
        const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.02), metal);
        buckle.position.set(0, bh * t, R * 1.04);
        torso.add(buckle);
        const inset = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.028, 0.024), mat(P.accent2));
        inset.position.set(0, bh * t, R * 1.045);
        torso.add(inset);
        // Studs around the belt.
        if (A.trim !== 'none') for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
          torso.add(at(ellipsoid(0.012, 0.012, 0.012, metal, 6), Math.sin(a) * R * 1.06, bh * t, Math.cos(a) * R * 1.06));
        }
      }
      addAnchor(R * 0.75, bh * t, R * 0.7);
      addAnchor(-R * 0.75, bh * t, R * 0.7);
      break;
    }
    case 'sash': {
      const R = torsoRadius(g, 0.55) * 1.05;
      const s = new THREE.Mesh(new THREE.TorusGeometry(R, 0.03, 4, 28), cloth);
      s.scale.set(1, 1, 0.5);
      s.rotation.set(Math.PI / 2, 0.55 * (r.chance(0.5) ? 1 : -1), 0);
      s.position.y = bh * 0.52;
      torso.add(s);
      // Knot and hanging tails at the hip.
      const knotA = s.rotation.y > 0 ? -1 : 1;
      const kp = v3(knotA * R * 0.72, bh * 0.52 - 0.02, R * 0.72);
      torso.add(at(ellipsoid(0.04, 0.035, 0.03, cloth), kp.x, kp.y, kp.z));
      const piv = new THREE.Group(); piv.position.copy(kp); piv.rotation.y = knotA * 0.7; torso.add(piv);
      const tail = raggedPanel(0.07, 0.16, 2, cloth, A.tatters, tr); piv.add(tail);
      if (A.trim !== 'none') trimPattern(A.trim, piv, 0.06, 0.14, -0.01, trimColor);
      dangles.push(dangle(piv, 'spring', 40, 4, 0.8, 0.5));
      break;
    }
    case 'collar': {
      const t = 0.9;
      const R = torsoRadius(g, t);
      const n = 12;
      for (let i = 0; i < n; i++) {
        const prof = [new THREE.Vector2(R * 0.95, 0.02), new THREE.Vector2(R * 1.5 + 0.05, -0.07), new THREE.Vector2(R * 1.5 + 0.05, -0.095), new THREE.Vector2(R * 0.95, -0.02)];
        const seg = new THREE.Mesh(new THREE.LatheGeometry(prof, 3, (i / n) * Math.PI * 2, (Math.PI * 2) / n), i % 2 ? metal : mat(P.accent2));
        seg.position.y = bh * t;
        torso.add(seg);
      }
      const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 1.5 + 0.05, 0.014, 4, 32), metal);
      rim.rotation.x = Math.PI / 2; rim.position.y = bh * t - 0.085; torso.add(rim);
      if (A.trim !== 'none') for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * Math.PI * 2;
        const gem = ellipsoid(0.014, 0.014, 0.01, mat(i % 2 ? P.accent : P.paper), 6);
        gem.position.set(Math.sin(a) * (R * 1.25 + 0.03), bh * t - 0.045, Math.cos(a) * (R * 1.25 + 0.03));
        torso.add(skip(gem));
      }
      const pendant = new THREE.Group();
      pendant.position.set(0, bh * t - 0.08, R * 1.35);
      torso.add(pendant);
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.015), mat(P.accent2));
      tab.position.y = -0.08; pendant.add(tab);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.02), metal);
      frame.position.y = -0.16; pendant.add(frame);
      dangles.push(dangle(pendant, 'hang', 50, 5, 0.5, 0.4));
      break;
    }
    case 'scarf': {
      const t = 0.88;
      torso.add(ring(g, bh, t, 0.05, cloth));
      const R = torsoRadius(g, t);
      for (const [x, len] of [[0.35, 0.32], [0.55, 0.24]]) {
        const pivot = new THREE.Group();
        pivot.position.set(R * x, bh * t - 0.02, R * 0.95);
        torso.add(pivot);
        const strip = raggedPanel(0.09, len, 3, cloth, A.tatters, tr);
        strip.position.z = 0.03;
        pivot.add(strip);
        if (A.trim !== 'none') trimPattern(A.trim === 'stripes' ? 'diamonds' : A.trim, pivot, 0.07, len * 0.8, 0, trimColor, 0.036);
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.006), cloth2);
        band.position.set(0, -len * 0.55, 0.034);
        pivot.add(band);
        dangles.push(dangle(pivot, 'hang', 30, 3.5, 1, 0.8));
      }
      break;
    }
    case 'cloak': {
      const top = 0.92, bottom = 0.1;
      const geo = new THREE.CylinderGeometry(torsoRadius(g, top) * 1.1, Math.max(torsoRadius(g, 0.45), torsoRadius(g, 0.3)) * 1.4, bh * (top - bottom), 24, 3, true);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const half = (bh * (top - bottom)) / 2;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < -half + 0.001) {
          const a = Math.atan2(pos.getX(i), pos.getZ(i));
          pos.setY(i, y + (Math.round((a / Math.PI) * 12) % 2 ? 0.05 : -0.01) + r.range(-0.02, 0.02));
        }
      }
      geo.computeVertexNormals();
      const cloak = new THREE.Mesh(geo, cloth2);
      cloak.position.y = bh * (top + bottom) / 2;
      torso.add(cloak);
      torso.add(ring(g, bh, top, 0.035, cloth));
      // Clasp, plus a patterned band above the hem.
      const cr = torsoRadius(g, top) * 1.12;
      torso.add(at(ellipsoid(0.035, 0.035, 0.02, metal, 10), 0, bh * top - 0.02, cr));
      if (A.trim !== 'none') {
        const rb = Math.max(torsoRadius(g, 0.45), torsoRadius(g, 0.3)) * 1.34;
        const yb = bh * (bottom + 0.1);
        const tm = mat(trimColor);
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          const mk = A.trim === 'dots' ? ellipsoid(0.014, 0.014, 0.01, tm, 6) : new THREE.Mesh(new THREE.BoxGeometry(A.trim === 'stripes' ? 0.06 : 0.028, A.trim === 'stripes' ? 0.016 : 0.028, 0.01), tm);
          mk.position.set(Math.sin(a) * rb, yb + (A.trim === 'zigzag' ? (i % 2) * 0.02 : 0), Math.cos(a) * rb);
          mk.rotation.set(0, a, A.trim === 'diamonds' ? Math.PI / 4 : A.trim === 'zigzag' ? (i % 2 ? 0.6 : -0.6) : 0);
          torso.add(skip(mk));
        }
      }
      break;
    }
  }
}
