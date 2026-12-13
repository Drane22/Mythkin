import * as THREE from 'three';
import type { Mythos } from './mythos';
import type { Rng } from './rng';
import { ellipsoid, limb, mat, taperedTube, v3 } from './toon';
import type { Genome, ParticleKind, Terrain } from './types';

export interface Diorama { group: THREE.Group; update(dt: number, t: number): void }

const R = 1.75;

export function buildDiorama(myth: Mythos, scene: Genome['scene'], r: Rng): Diorama {
  const group = new THREE.Group();
  const updaters: ((dt: number, t: number) => void)[] = [];
  const T = buildTerrain(scene.terrain, myth, r, updaters);
  group.add(T.group);

  // Props sit in slots behind and beside the monster, never in front of it.
  const slots: [number, number][] = [[-1.05, -0.75], [1.1, -0.65], [-0.35, -1.3], [0.6, -1.25], [1.4, 0.25], [-1.4, 0.15]];
  const props = [...myth.props];
  while (props.length < 5) props.push(r.chance(0.5) ? 'rock' : 'tuft');
  props.forEach((name, i) => {
    const [x, z] = slots[i];
    const px = x + r.range(-0.1, 0.1), pz = z + r.range(-0.1, 0.1);
    if (!T.solid(px, pz)) return;
    const p = makeProp(name, myth, r, updaters);
    p.position.set(px, T.height(px, pz), pz);
    p.rotation.y = r.range(-0.5, 0.5);
    group.add(p);
  });

  // Small decorations scattered around the monster's feet.
  for (const d of scene.decor) {
    for (let tries = 0; tries < 12; tries++) {
      const a = r.range(-Math.PI, Math.PI), dist = r.range(0.65, 1.45);
      const x = Math.sin(a) * dist, z = Math.cos(a) * dist;
      if (!T.solid(x, z)) continue;
      const item = makeDecor(d, myth, r, updaters);
      item.position.set(x, T.height(x, z), z);
      item.rotation.y = r.range(0, Math.PI * 2);
      group.add(item);
      break;
    }
  }

  // Grass that sways in a shared wind.
  if (T.grass > 0) {
    const grassCount = T.grass;
    const grassMat = (mat(myth.ground.grass[0]) as THREE.MeshToonMaterial).clone();
    grassMat.color.set('#ffffff');
    const uTime = { value: 0 };
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float h = clamp((position.y + 0.07) / 0.14, 0.0, 1.0);
        vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
        transformed.x += sin(uTime * 2.1 + ip.x * 2.7 + ip.z * 1.9) * 0.05 * h * h;
        transformed.z += cos(uTime * 1.7 + ip.x * 1.3) * 0.02 * h * h;`);
    };
    // Drawn last without writing depth, so blades never spawn outline speckle.
    grassMat.depthWrite = false;
    const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.024, 0.14, 3), grassMat, grassCount);
    grass.renderOrder = 10;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let placed = 0;
    for (let i = 0; i < grassCount * 3 && placed < grassCount; i++) {
      const a = r.range(0, Math.PI * 2), d = Math.sqrt(r.float()) * (R - 0.08);
      const x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (Math.hypot(x, z) < 0.5 || !T.grassy(x, z)) continue;
      const h = r.range(0.6, 1.4);
      q.setFromEuler(new THREE.Euler(r.range(-0.2, 0.2), r.range(0, 3), r.range(-0.2, 0.2)));
      m4.compose(v3(x, T.height(x, z) + 0.07 * h, z), q, sc.set(1, h, 1));
      grass.setMatrixAt(placed, m4);
      grass.setColorAt(placed, new THREE.Color(r.pick(myth.ground.grass)));
      placed++;
    }
    grass.count = placed;
    group.add(grass);
    updaters.push((_, t) => { uTime.value = t; });
    for (let i = 0; i < 12; i++) {
      const a = r.range(0, Math.PI * 2), d = r.range(0.55, R - 0.15);
      const x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (!T.grassy(x, z)) continue;
      const f = ellipsoid(0.025, 0.02, 0.025, mat(r.pick(myth.ground.flowers)), 6);
      f.position.set(x, T.height(x, z) + 0.09, z);
      group.add(f);
    }
  }

  updaters.push(makeParticles(scene.sky === 'storm' ? 'rain' : scene.sky === 'void' ? 'embers' : myth.particles, group, r));
  return { group, update: (dt, t) => updaters.forEach((u) => u(dt, t)) };
}

// ───────────────────────── terrains ─────────────────────────

interface TerrainBuild { group: THREE.Group; height(x: number, z: number): number; solid(x: number, z: number): boolean; grassy(x: number, z: number): boolean; grass: number }

function islandDisc(top: string, side: string, r: Rng, radius = R): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(radius, radius * 0.86, 0.3, 30, 2);
  const tp = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i), y = tp.getY(i);
    if (Math.hypot(x, z) > 0.5 && y < 0.14) { const k = 1 + Math.sin(x * 7.1 + z * 3.3) * 0.04; tp.setX(i, x * k); tp.setZ(i, z * k); }
  }
  geo.computeVertexNormals();
  const island = new THREE.Mesh(geo, [mat(side), mat(top), mat(side)]);
  island.position.y = -0.15;
  g.add(island);
  const under = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.86, 1.1, 9), mat(shade(side, 0.75)));
  under.rotation.x = Math.PI; under.position.y = -0.85;
  g.add(under);
  for (let i = 0; i < 4; i++) {
    const a = r.range(0, Math.PI * 2);
    const chunk = new THREE.Mesh(new THREE.IcosahedronGeometry(r.range(0.06, 0.14), 0), mat(shade(side, 0.85)));
    chunk.position.set(Math.sin(a) * r.range(1.3, 2.2), r.range(-1.6, -0.6), Math.cos(a) * r.range(1.0, 2.0) - 0.5);
    g.add(chunk);
  }
  return g;
}

function buildTerrain(kind: Terrain, myth: Mythos, r: Rng, updaters: ((dt: number, t: number) => void)[]): TerrainBuild {
  const flat = () => 0;
  const inside = (x: number, z: number) => Math.hypot(x, z) < R - 0.12;
  const G = myth.ground;
  switch (kind) {
    case 'plinth': {
      const g = new THREE.Group();
      const stone = '#9a948a', dark = '#5e5a54';
      const slab = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.3, 3.1), [mat(dark), mat(dark), mat(stone), mat(dark), mat(dark), mat(dark)]);
      slab.position.y = -0.15; g.add(slab);
      for (let i = -2; i <= 2; i++) {
        const lx = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.004, 0.018), mat(dark)); lx.position.set(0, 0.002, i * 0.62); g.add(lx);
        const lz = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.004, 3.1), mat(dark)); lz.position.set(i * 0.62, 0.002, 0); g.add(lz);
      }
      for (const [x, z] of [[-1.42, -1.42], [1.42, -1.42], [-1.42, 1.42], [1.42, 1.42]]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.2), mat(stone)); post.position.set(x, 0.11, z); g.add(post);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.12, 4), mat(myth.metal === 'gold' ? '#d9a63a' : stone)); cap.position.set(x, 0.28, z); cap.rotation.y = Math.PI / 4; g.add(cap);
      }
      const under = new THREE.Mesh(new THREE.ConeGeometry(2.19, 1.4, 4), mat(shade(dark, 0.8)));
      under.rotation.set(Math.PI, Math.PI / 4, 0); under.position.y = -1.0; g.add(under);
      const sq = (x: number, z: number) => Math.abs(x) < 1.42 && Math.abs(z) < 1.42;
      return { group: g, height: flat, solid: sq, grassy: (x, z) => sq(x, z) && (Math.abs(x) > 1.15 || Math.abs(z) > 1.15), grass: 60 };
    }
    case 'rocky': {
      const g = islandDisc(G.top, G.side, r);
      for (let i = 0; i < 7; i++) {
        const a = Math.PI + r.range(-1.3, 1.3), d = r.range(1.2, 1.65);
        const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(r.range(0.2, 0.42), 0), mat(r.pick(['#7a7680', '#8c8892', '#6a6670'])));
        rock.position.set(Math.sin(a) * d, r.range(-0.05, 0.12), Math.cos(a) * d);
        rock.rotation.set(r.range(0, 3), r.range(0, 3), 0);
        g.add(rock);
      }
      return { group: g, height: flat, solid: (x, z) => inside(x, z) && Math.hypot(x, z) < 1.15, grassy: inside, grass: 150 };
    }
    case 'pond': {
      const g = islandDisc(G.top, G.side, r);
      const px = -0.95, pz = 0.5, pr = 0.5;
      const water = new THREE.Mesh(new THREE.CircleGeometry(pr, 24), mat('#2f5f8c', { decal: 2 }));
      water.rotation.x = -Math.PI / 2; water.position.set(px, 0.004, pz); g.add(water);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(pr, 0.03, 4, 24), mat('#6a6a6a')); rim.rotation.x = Math.PI / 2; rim.position.set(px, 0.01, pz); g.add(rim);
      const ripple = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 3, 20), mat('#9fd0ff', { unlit: true }));
      ripple.rotation.x = Math.PI / 2; ripple.position.set(px + 0.1, 0.012, pz - 0.05); g.add(ripple);
      updaters.push((_, t) => { const k = (t * 0.5) % 1; ripple.scale.setScalar(0.6 + k * 3); ripple.visible = k < 0.85; });
      for (let i = 0; i < 3; i++) {
        const pad = new THREE.Mesh(new THREE.CircleGeometry(0.08, 10, 0.4, Math.PI * 1.8), mat('#4f9a4a', { decal: 3, double: true }));
        pad.rotation.x = -Math.PI / 2; pad.position.set(px + r.range(-0.3, 0.3), 0.012, pz + r.range(-0.3, 0.3)); g.add(pad);
      }
      for (let i = 0; i < 4; i++) {
        const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.35, 4), mat('#5f7a3a'));
        reed.position.set(px - pr * 0.8 + r.range(-0.05, 0.05), 0.17, pz - pr * 0.6 + i * 0.07); g.add(reed);
        const cat = ellipsoid(0.02, 0.05, 0.02, mat('#6b4a32'), 6); cat.position.set(reed.position.x, 0.33, reed.position.z); g.add(cat);
      }
      const dry = (x: number, z: number) => inside(x, z) && Math.hypot(x - px, z - pz) > pr + 0.08;
      return { group: g, height: flat, solid: dry, grassy: dry, grass: 140 };
    }
    case 'stump': {
      const g = new THREE.Group();
      const bark = '#5a3e2a', wood = '#c49a6c';
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.95, R * 1.05, 0.55, 28), [mat(bark), mat(wood), mat(bark)]);
      trunk.position.y = -0.275; g.add(trunk);
      for (const rr of [0.35, 0.75, 1.15, 1.5]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.012, 3, 40), mat('#9c7650')); ring.rotation.x = Math.PI / 2; ring.position.y = 0.003; g.add(ring);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + r.range(-0.3, 0.3);
        const s0 = v3(Math.sin(a) * R * 0.95, -0.2, Math.cos(a) * R * 0.95);
        const s1 = v3(Math.sin(a) * R * 1.35, -0.45, Math.cos(a) * R * 1.35);
        const s2 = v3(Math.sin(a) * R * 1.45, -0.9, Math.cos(a) * R * 1.45);
        g.add(taperedTube([s0, s1, s2], 0.16, 0.03, mat(bark), 8, 6));
      }
      const under = new THREE.Mesh(new THREE.ConeGeometry(R, 1.0, 10), mat('#3a2a1e')); under.rotation.x = Math.PI; under.position.y = -1.05; g.add(under);
      for (let i = 0; i < 6; i++) {
        const a = r.range(0, Math.PI * 2), d = r.range(0.7, 1.5);
        const moss = ellipsoid(r.range(0.12, 0.25), 0.02, r.range(0.1, 0.2), mat(G.grass[0]), 8);
        moss.position.set(Math.sin(a) * d, 0.005, Math.cos(a) * d); g.add(moss);
      }
      return { group: g, height: flat, solid: inside, grassy: () => false, grass: 0 };
    }
    case 'crystal': {
      const g = islandDisc(shade(G.top, 0.7), shade(G.side, 0.8), r);
      const hue = r.pick(['#8fd8ff', '#d49cff', '#ff9cc8', '#9cffd0']);
      const crystal = (x: number, y: number, z: number, h: number, tilt: number, down = false) => {
        const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), mat(hue, { unlit: true }));
        c.scale.set(1, h, 1); c.position.set(x, y, z); c.rotation.set(down ? Math.PI : 0, r.range(0, 3), tilt);
        g.add(c);
        return c;
      };
      const glowing: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const a = Math.PI + r.range(-1.4, 1.4), d = r.range(1.0, 1.55);
        glowing.push(crystal(Math.sin(a) * d, 0.15, Math.cos(a) * d, r.range(2.5, 5.5), r.range(-0.35, 0.35)));
      }
      for (let i = 0; i < 5; i++) crystal(r.range(-1, 1), -1.0 - r.range(0, 0.5), r.range(-0.8, 0.8), r.range(2, 4), r.range(-0.3, 0.3), true);
      updaters.push((_, t) => glowing.forEach((c, i) => { c.position.y = 0.15 + Math.sin(t * 1.2 + i) * 0.02; }));
      return { group: g, height: flat, solid: (x, z) => inside(x, z) && Math.hypot(x, z) < 1.0, grassy: inside, grass: 70 };
    }
    case 'tiers': {
      const g = islandDisc(G.top, G.side, r);
      const step = (rad: number, y: number) => {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.25, 30, 1, false, Math.PI / 2, Math.PI), [mat(G.side), mat(G.top), mat(G.side)]);
        t.position.set(0, y - 0.125, -0.15);
        g.add(t);
        const face = new THREE.Mesh(new THREE.PlaneGeometry(rad * 2, 0.25), mat(G.side, { double: true }));
        face.position.set(0, y - 0.125, -0.15);
        g.add(face);
      };
      step(1.5, 0.25);
      step(1.05, 0.5);
      const height = (x: number, z: number) => {
        const zz = z + 0.15;
        if (zz < 0 && Math.hypot(x, zz) < 1.05) return 0.5;
        if (zz < 0 && Math.hypot(x, zz) < 1.5) return 0.25;
        return 0;
      };
      return { group: g, height, solid: inside, grassy: inside, grass: 170 };
    }
    default: {
      const g = islandDisc(G.top, G.side, r);
      return { group: g, height: flat, solid: inside, grassy: inside, grass: 170 };
    }
  }
}

function makeDecor(kind: string, myth: Mythos, r: Rng, updaters: ((dt: number, t: number) => void)[]): THREE.Group {
  const g = new THREE.Group();
  const bone = mat('#e8dcc0');
  switch (kind) {
    case 'candles':
      for (let i = 0; i < 3; i++) {
        const h = r.range(0.06, 0.14), x = (i - 1) * 0.06, z = r.range(-0.03, 0.03);
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, h, 6), mat('#efe4c8')); c.position.set(x, h / 2, z); g.add(c);
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.04, 4), mat('#ffc04a', { unlit: true })); f.position.set(x, h + 0.025, z); g.add(f);
        const ph = r.range(0, 6);
        updaters.push((_, t) => { f.scale.y = 1 + Math.sin(t * 15 + ph) * 0.25; });
      }
      break;
    case 'bones':
      for (const a of [0.6, -0.6]) { const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.14, 2, 5), bone); b.rotation.set(Math.PI / 2, 0, a); b.position.y = 0.015; g.add(b); }
      break;
    case 'skull': {
      const s = ellipsoid(0.07, 0.06, 0.07, bone, 10); s.position.y = 0.05; g.add(s);
      for (const x of [-0.025, 0.025]) { const e = ellipsoid(0.016, 0.016, 0.01, mat('#1a1418'), 6); e.position.set(x, 0.055, 0.064); g.add(e); }
      break;
    }
    case 'pebbles':
      for (let i = 0; i < 5; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.025, 7), mat('#8a8690')); p.position.set(i * 0.15 - 0.3, 0.012, r.range(-0.04, 0.04)); g.add(p); }
      break;
    case 'mushrooms':
      for (let i = 0; i < 3; i++) {
        const k = r.range(0.5, 1);
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.01 * k, 0.014 * k, 0.07 * k, 5), mat('#efe6d0')); st.position.set(i * 0.05, 0.035 * k, 0); g.add(st);
        const cap = ellipsoid(0.04 * k, 0.025 * k, 0.04 * k, mat(r.pick(['#7fe8ff', '#c08aff', '#ffd27a']), { unlit: true }), 8); cap.position.set(i * 0.05, 0.07 * k, 0); g.add(cap);
      }
      break;
    case 'crystals':
      for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.04, 0), mat('#a8e6ff', { unlit: true })); c.scale.y = r.range(2, 3.5); c.position.set(i * 0.05 - 0.05, 0.08, 0); c.rotation.z = (i - 1) * 0.35; g.add(c); }
      break;
    case 'grave': {
      const stone = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.05), mat('#7e7a84')); stone.position.y = 0.1; stone.rotation.z = r.range(-0.15, 0.15); g.add(stone);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10, 1, false, 0, Math.PI), mat('#7e7a84')); top.rotation.set(Math.PI / 2, 0, Math.PI / 2); top.position.y = 0.2; g.add(top);
      break;
    }
    case 'totem': {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.4, 6), mat('#7a5232')); pole.position.y = 0.2; g.add(pole);
      for (const y of [0.12, 0.27]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.03, 6), mat(r.pick(['#c8402e', '#3fa3a0', '#e2c15a']))); band.position.y = y; g.add(band);
        for (const x of [-0.02, 0.02]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.01), mat('#1a1418')); e.position.set(x, y + 0.04, 0.055); g.add(e); }
      }
      break;
    }
  }
  void myth;
  return g;
}

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex).multiplyScalar(k);
  return '#' + c.getHexString();
}

// ───────────────────────── particles ─────────────────────────

function makeParticles(kind: ParticleKind | 'rain', group: THREE.Group, r: Rng): (dt: number, t: number) => void {
  const cfg: Record<ParticleKind | 'rain', { n: number; color: string[] }> = {
    rain: { n: 90, color: ['#8fb4e8', '#b0c8f0'] },
    fireflies: { n: 22, color: ['#e8ff8a', '#fff3a0'] },
    embers: { n: 26, color: ['#ffb347', '#ff7a2f'] },
    snow: { n: 70, color: ['#ffffff', '#dfe8ff'] },
    sand: { n: 45, color: ['#e9cf98', '#cfae74'] },
    petals: { n: 30, color: ['#ffc4d6', '#fff0f4'] },
    motes: { n: 30, color: ['#b8fff0', '#e0fff8'] },
    spores: { n: 30, color: ['#d8ffb0', '#b0f0a0'] },
  };
  const { n, color } = cfg[kind];
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), base = new Float32Array(n * 3);
  const phase = new Float32Array(n);
  const spawn = (i: number, anywhere: boolean) => {
    const a = r.range(0, Math.PI * 2), d = r.range(0.2, 2.2);
    const y = kind === 'snow' || kind === 'petals' || kind === 'rain' ? (anywhere ? r.range(0, 3.2) : 3.2) : kind === 'embers' || kind === 'spores' ? (anywhere ? r.range(0, 2.5) : 0.05) : r.range(0.15, 2.2);
    base[i * 3] = Math.sin(a) * d; base[i * 3 + 1] = y; base[i * 3 + 2] = Math.cos(a) * d * 0.8;
    pos.set([base[i * 3], y, base[i * 3 + 2]], i * 3);
  };
  for (let i = 0; i < n; i++) {
    spawn(i, true);
    phase[i] = r.range(0, 10);
    const c = new THREE.Color(r.pick(color));
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: kind === 'snow' || kind === 'sand' || kind === 'rain' ? 1 : 2, sizeAttenuation: false, vertexColors: true }));
  group.add(points);
  const baseCol = col.slice();
  return (dt, t) => {
    for (let i = 0; i < n; i++) {
      const o = i * 3, ph = phase[i];
      switch (kind) {
        case 'fireflies': case 'motes': {
          pos[o] = base[o] + Math.sin(t * 0.5 + ph) * 0.3;
          pos[o + 1] = base[o + 1] + Math.sin(t * 0.7 + ph * 2) * 0.2;
          pos[o + 2] = base[o + 2] + Math.cos(t * 0.4 + ph) * 0.3;
          const glow = kind === 'fireflies' ? Math.max(0.15, Math.sin(t * 2 + ph * 3)) : 0.8;
          col[o] = baseCol[o] * glow; col[o + 1] = baseCol[o + 1] * glow; col[o + 2] = baseCol[o + 2] * glow;
          break;
        }
        case 'embers': case 'spores':
          pos[o + 1] += dt * (kind === 'embers' ? 0.45 : 0.15);
          pos[o] += Math.sin(t * 2 + ph) * dt * 0.15;
          if (pos[o + 1] > 2.8) spawn(i, false);
          break;
        case 'snow': case 'petals':
          pos[o + 1] -= dt * (kind === 'snow' ? 0.35 : 0.25);
          pos[o] += Math.sin(t * 1.3 + ph) * dt * (kind === 'petals' ? 0.35 : 0.12);
          if (pos[o + 1] < 0.02) spawn(i, false);
          break;
        case 'rain':
          pos[o + 1] -= dt * 4.5;
          pos[o] -= dt * 0.6;
          if (pos[o + 1] < 0.02) spawn(i, false);
          break;
        case 'sand':
          pos[o] += dt * 0.5;
          pos[o + 1] = base[o + 1] + Math.sin(t * 1.5 + ph) * 0.05;
          if (pos[o] > 2.4) pos[o] = -2.4;
          break;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  };
}

// ───────────────────────── props ─────────────────────────

function makeProp(name: string, myth: Mythos, r: Rng, updaters: ((dt: number, t: number) => void)[]): THREE.Group {
  const g = new THREE.Group();
  const stone = mat('#8c8a92'), stoneLight = mat('#c9c3b2'), sandstone = mat('#d2b07a');
  const wood = mat('#6b4a32'), leaf = mat(myth.ground.grass[myth.ground.grass.length - 1]), leafLight = mat(myth.ground.grass[0]);
  const glow = (c: string) => mat(c, { unlit: true });
  const add = (m: THREE.Object3D, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); g.add(m); return m; };
  const box = (w: number, h: number, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt: number, rb: number, h: number, m: THREE.Material, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const rock = (s: number, m = stone) => { const k = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), m); k.scale.y = 0.7; return k; };
  const flame = (x: number, y: number, z: number, s = 1) => {
    const f = add(new THREE.Mesh(new THREE.ConeGeometry(0.06 * s, 0.18 * s, 5), glow('#ffb03a')), x, y, z);
    const inner = add(new THREE.Mesh(new THREE.ConeGeometry(0.03 * s, 0.1 * s, 5), glow('#fff0a0')), x, y - 0.02 * s, z + 0.01);
    const ph = r.range(0, 6);
    updaters.push((_, t) => { const k = 1 + Math.sin(t * 13 + ph) * 0.15 + Math.sin(t * 7.3) * 0.1; f.scale.set(1, k, 1); inner.scale.set(1, k * 1.1, 1); });
  };
  switch (name) {
    case 'column': {
      const h = r.chance(0.5) ? 1.1 : 0.6;
      add(box(0.32, 0.08, 0.32, stoneLight), 0, 0.04);
      add(cyl(0.11, 0.12, h, stoneLight, 10), 0, 0.08 + h / 2);
      if (h > 1) add(box(0.3, 0.08, 0.3, stoneLight), 0, 0.12 + h);
      break;
    }
    case 'olive': case 'oak': {
      add(taperedTube([v3(0, 0, 0), v3(0.05, 0.35, 0), v3(-0.03, 0.7, 0.02)], 0.07, 0.035, wood, 8, 6));
      for (let i = 0; i < 4; i++) add(new THREE.Mesh(new THREE.IcosahedronGeometry(r.range(0.2, 0.3), 0), i % 2 ? leaf : leafLight), r.range(-0.2, 0.2), 0.8 + r.range(-0.08, 0.15), r.range(-0.15, 0.15));
      break;
    }
    case 'rock': add(rock(r.range(0.12, 0.22)), 0, 0.05); if (r.chance(0.5)) add(rock(0.08), 0.18, 0.03, 0.05); break;
    case 'tuft': for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.3, 3), leafLight), (i - 1) * 0.05, 0.15, 0); break;
    case 'runestone': {
      const s = add(box(0.34, 0.85, 0.12, stone), 0, 0.42);
      s.scale.set(1, 1, 1); s.rotation.z = 0.05;
      for (let i = 0; i < 3; i++) add(box(0.025, 0.12, 0.01, glow('#7fe3ff')), -0.07 + i * 0.07, 0.4 + (i % 2) * 0.15, 0.065);
      break;
    }
    case 'pine': {
      add(cyl(0.04, 0.06, 0.3, wood), 0, 0.15);
      for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.ConeGeometry(0.34 - i * 0.08, 0.42, 7), leaf), 0, 0.42 + i * 0.25);
      add(new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.16, 7), mat('#f2f6ff')), 0, 1.06);
      break;
    }
    case 'obelisk': add(cyl(0.08, 0.14, 1.2, sandstone, 4), 0, 0.6); add(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 4), mat('#d9a63a')), 0, 1.27); break;
    case 'pyramid': add(new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.6, 4), sandstone), 0, 0.3); break;
    case 'palm': {
      const top = v3(0.18, 1.05, 0);
      add(taperedTube([v3(), v3(0.02, 0.4, 0), v3(0.1, 0.8, 0), top], 0.06, 0.04, wood, 10, 6));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const tip = top.clone().add(v3(Math.sin(a) * 0.42, -0.22, Math.cos(a) * 0.42));
        add(taperedTube([top, top.clone().lerp(tip, 0.5).add(v3(0, 0.12, 0)), tip], 0.05, 0.01, leaf, 8, 4));
      }
      break;
    }
    case 'torii': {
      const red = mat('#c8362e');
      add(cyl(0.04, 0.045, 0.95, red), -0.32, 0.47); add(cyl(0.04, 0.045, 0.95, red), 0.32, 0.47);
      add(box(0.9, 0.06, 0.08, red), 0, 0.98); add(box(0.75, 0.04, 0.06, red), 0, 0.82);
      add(box(0.96, 0.03, 0.1, mat('#2a2226')), 0, 1.02);
      break;
    }
    case 'lantern': {
      add(cyl(0.025, 0.03, 0.9, wood), 0, 0.45);
      add(box(0.25, 0.025, 0.025, wood), 0.1, 0.88);
      const pivot = add(new THREE.Group(), 0.2, 0.87);
      const lamp = ellipsoid(0.08, 0.1, 0.08, glow('#ff5a3c'), 10); lamp.position.y = -0.14; pivot.add(lamp);
      const ph = r.range(0, 6);
      updaters.push((_, t) => { pivot.rotation.z = Math.sin(t * 1.3 + ph) * 0.12; });
      break;
    }
    case 'bamboo':
      for (let i = 0; i < 3; i++) {
        const h = r.range(0.7, 1.2), x = (i - 1) * 0.09;
        add(cyl(0.025, 0.025, h, leafLight, 6), x, h / 2);
        for (let y = 0.25; y < h; y += 0.25) add(cyl(0.03, 0.03, 0.02, leaf, 6), x, y);
      }
      break;
    case 'pagoda':
      for (let i = 0; i < 3; i++) {
        const w = 0.42 - i * 0.1;
        add(box(w * 0.7, 0.16, w * 0.7, mat('#b8483a')), 0, 0.08 + i * 0.26);
        add(new THREE.Mesh(new THREE.ConeGeometry(w * 0.75, 0.1, 4), mat('#2f3a3a')), 0, 0.2 + i * 0.26).rotation.y = Math.PI / 4;
      }
      add(cyl(0.01, 0.01, 0.16, mat('#d9a63a')), 0, 0.82);
      break;
    case 'balete': {
      add(taperedTube([v3(), v3(0.05, 0.45, 0), v3(-0.05, 0.9, 0)], 0.16, 0.08, wood, 10, 8));
      for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), leaf), (i - 1) * 0.28, 1.05 + (i % 2) * 0.12, 0);
      for (let i = 0; i < 4; i++) add(taperedTube([v3((i - 1.5) * 0.15, 0.9, 0.05), v3((i - 1.5) * 0.17, 0.4, 0.1)], 0.012, 0.006, wood, 4, 4));
      break;
    }
    case 'fern': for (let i = 0; i < 5; i++) { const l = ellipsoid(0.04, 0.2, 0.01, leafLight, 8); l.position.y = 0.12; l.rotation.set(0.3, (i / 5) * Math.PI * 2, 0.7); g.add(l); } break;
    case 'standingstone': { const s = add(box(0.26, r.range(0.7, 1.05), 0.18, stone), 0, 0.45); s.rotation.z = r.range(-0.1, 0.1); break; }
    case 'mushroom': {
      for (const [x, k] of [[0, 1], [0.15, 0.6]] as const) {
        add(cyl(0.035 * k, 0.045 * k, 0.22 * k, mat('#efe6d0')), x, 0.11 * k);
        const cap = ellipsoid(0.15 * k, 0.09 * k, 0.15 * k, mat('#c8402e'), 12); add(cap, x, 0.22 * k);
        for (let i = 0; i < 3; i++) add(ellipsoid(0.02 * k, 0.012 * k, 0.02 * k, mat('#ffffff'), 6), x + (i - 1) * 0.06 * k, 0.29 * k, 0.05 * k);
      }
      break;
    }
    case 'birch': {
      const h = r.range(1.1, 1.4);
      add(cyl(0.045, 0.055, h, mat('#e8e4da')), 0, h / 2);
      for (let y = 0.15; y < h; y += 0.18) add(box(0.05, 0.02, 0.1, mat('#2a2622')), 0.02, y, 0);
      add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), mat('#a6a447')), 0, h + 0.1);
      break;
    }
    case 'stump': add(cyl(0.16, 0.19, 0.2, wood, 10), 0, 0.1); add(cyl(0.155, 0.155, 0.01, mat('#c49a6c'), 10), 0, 0.205); break;
    case 'shrine': {
      add(box(0.36, 0.2, 0.3, stoneLight), 0, 0.1);
      add(box(0.24, 0.26, 0.2, mat('#b8483a')), 0, 0.33);
      add(new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.16, 4), mat('#d9a63a')), 0, 0.54).rotation.y = Math.PI / 4;
      flame(0, 0.28, 0.13, 0.6);
      break;
    }
    case 'lotus': {
      add(cyl(0.3, 0.3, 0.02, mat('#2c4f6a'), 16), 0, 0.01);
      add(cyl(0.13, 0.13, 0.015, leaf, 12), 0.05, 0.025);
      for (let i = 0; i < 6; i++) { const p = ellipsoid(0.025, 0.06, 0.015, mat('#f08aa8'), 6); p.position.set(0.05, 0.07, 0); p.rotation.set(0, (i / 6) * Math.PI * 2, 0.5); g.add(p); }
      break;
    }
    case 'ziggurat': for (let i = 0; i < 3; i++) add(box(0.6 - i * 0.17, 0.16, 0.6 - i * 0.17, sandstone), 0, 0.08 + i * 0.16); break;
    case 'tablet': { const t = add(box(0.22, 0.3, 0.05, mat('#a27a52')), 0, 0.14); t.rotation.x = -0.2; break; }
    case 'firealtar': add(cyl(0.12, 0.16, 0.36, stoneLight, 8), 0, 0.18); add(cyl(0.17, 0.12, 0.08, mat('#d9a63a'), 8), 0, 0.4); flame(0, 0.52, 0, 1.4); break;
    case 'arch': {
      add(box(0.12, 0.8, 0.12, sandstone), -0.3, 0.4); add(box(0.12, 0.8, 0.12, sandstone), 0.3, 0.4);
      const a = add(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 4, 12, Math.PI), mat('#3aa0a8')), 0, 0.8);
      a.scale.z = 1.6;
      break;
    }
    case 'cypress': add(cyl(0.03, 0.04, 0.2, wood), 0, 0.1); add(ellipsoid(0.16, 0.6, 0.16, leaf, 10), 0, 0.75); break;
    case 'steppyramid': {
      for (let i = 0; i < 4; i++) add(box(0.72 - i * 0.16, 0.14, 0.72 - i * 0.16, mat('#8e9a7a')), 0, 0.07 + i * 0.14);
      add(box(0.16, 0.14, 0.16, mat('#a8463a')), 0, 0.63);
      break;
    }
    case 'stonehead': {
      add(ellipsoid(0.22, 0.28, 0.22, stone, 10), 0, 0.26);
      add(box(0.08, 0.03, 0.02, mat('#4a4850')), -0.08, 0.3, 0.2); add(box(0.08, 0.03, 0.02, mat('#4a4850')), 0.08, 0.3, 0.2);
      add(box(0.14, 0.03, 0.02, mat('#4a4850')), 0, 0.16, 0.2);
      break;
    }
    case 'baobab': {
      add(cyl(0.16, 0.24, 0.9, mat('#8a6a50'), 10), 0, 0.45);
      for (const a of [-0.6, 0, 0.6]) add(limb(v3(0, 0.88, 0), v3(Math.sin(a) * 0.3, 1.15, Math.cos(a) * 0.1), 0.035, mat('#8a6a50')));
      add(ellipsoid(0.42, 0.12, 0.3, leaf, 10), 0, 1.2);
      break;
    }
    case 'drum': add(cyl(0.12, 0.09, 0.26, mat('#8a4a2a'), 10), 0, 0.13); add(cyl(0.125, 0.125, 0.015, mat('#e8d8b0'), 10), 0, 0.265); break;
    case 'stilthouse': {
      for (const [x, z] of [[-0.18, -0.14], [0.18, -0.14], [-0.18, 0.14], [0.18, 0.14]]) add(cyl(0.02, 0.02, 0.35, wood, 5), x, 0.17, z);
      add(box(0.44, 0.26, 0.34, mat('#b08a5a')), 0, 0.48);
      const roof = add(new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.26, 4), mat('#7a6a3a')), 0, 0.74);
      roof.rotation.y = Math.PI / 4; roof.scale.set(1.2, 1, 1);
      add(box(0.08, 0.1, 0.01, glow('#ffd27a')), 0, 0.48, 0.175);
      break;
    }
  }
  return g;
}
