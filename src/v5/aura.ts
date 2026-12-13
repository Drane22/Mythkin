import * as THREE from 'three';
import type { Rig } from './rig';
import { mat } from './toon';
import type { Genome } from './types';

export interface AuraBuild { group: THREE.Group; update(dt: number, t: number): void; rimColor: string | null }

/** Rarity signatures: Epic sparkles, Legendary gold, Mythic prism shimmer, Forbidden void glitch; shiny adds glints. */
export function buildAura(g: Genome, rig: Rig): AuraBuild {
  const group = new THREE.Group();
  group.userData.fxSkip = true;
  const updaters: ((dt: number, t: number) => void)[] = [];
  const h = rig.height;
  let rimColor: string | null = null;

  const orbiters = (n: number, colors: string[], radius: number, size: number, spin: number) => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), base = new Float32Array(n * 3);
    const ph = Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2);
    const hy = Array.from({ length: n }, (_, i) => 0.25 + ((i * 0.618) % 1) * (h - 0.2));
    colors.forEach(() => 0);
    for (let i = 0; i < n; i++) { const c = new THREE.Color(colors[i % colors.length]); base.set([c.r, c.g, c.b], i * 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    group.add(new THREE.Points(geo, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true })));
    return (t: number, hueShift = false) => {
      for (let i = 0; i < n; i++) {
        const a = ph[i] + t * spin * (i % 2 ? 1 : -0.7);
        const rr = radius * (0.85 + 0.15 * Math.sin(t * 1.3 + i));
        pos[i * 3] = Math.sin(a) * rr; pos[i * 3 + 1] = hy[i] + Math.sin(t * 0.9 + i) * 0.08; pos[i * 3 + 2] = Math.cos(a) * rr * 0.8;
        const tw = Math.max(0, Math.sin(t * 3 + i * 1.7));
        if (hueShift) { const c = new THREE.Color().setHSL((t * 0.15 + i / n) % 1, 0.9, 0.65); col.set([c.r * tw, c.g * tw, c.b * tw], i * 3); }
        else col.set([base[i * 3] * tw, base[i * 3 + 1] * tw, base[i * 3 + 2] * tw], i * 3);
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    };
  };

  const risers = (n: number, color: string, size: number) => {
    const pos = new Float32Array(n * 3);
    const seedPos = () => [(Math.random() - 0.5) * 1.2, Math.random() * h, (Math.random() - 0.5) * 0.9];
    for (let i = 0; i < n; i++) pos.set(seedPos(), i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    group.add(new THREE.Points(geo, new THREE.PointsMaterial({ color, size, sizeAttenuation: false })));
    return (dt: number, t: number) => {
      for (let i = 0; i < n; i++) {
        pos[i * 3 + 1] += dt * 0.35;
        pos[i * 3] += Math.sin(t * 2 + i) * dt * 0.08;
        if (pos[i * 3 + 1] > h + 0.3) { const p = seedPos(); p[1] = 0; pos.set(p, i * 3); }
      }
      geo.attributes.position.needsUpdate = true;
    };
  };

  const groundRing = (color: string) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.5, g.body.w * 1.7), 0.02, 3, 40), mat(color, { unlit: true }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    group.add(ring);
    return (t: number) => { ring.scale.setScalar(1 + Math.sin(t * 1.5) * 0.05); };
  };

  switch (g.aura) {
    case 'sparkle': {
      const o = orbiters(16, [g.palette.accent, '#ffffff', g.palette.metal], 0.75, 2, 0.5);
      updaters.push((_, t) => o(t));
      break;
    }
    case 'gold': {
      rimColor = '#ffd27a';
      const rise = risers(26, '#ffd25a', 2);
      const ring = groundRing('#ffc94a');
      updaters.push((dt, t) => { rise(dt, t); ring(t); });
      break;
    }
    case 'prism': {
      rimColor = '#e6b8ff';
      const o = orbiters(24, ['#ffffff'], 0.85, 2, 0.6);
      // Give the skin its own material so the shimmer never leaks into other monsters.
      const skin = mat(g.palette.skin) as THREE.MeshToonMaterial;
      const own = skin.clone();
      rig.root.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh && m.material === skin) m.material = own; });
      updaters.push((_, t) => { o(t, true); own.emissive.setHSL((t * 0.12) % 1, 0.9, 0.09); });
      break;
    }
    case 'void': {
      rimColor = '#ff3a2a';
      const rise = risers(30, '#a01818', 2);
      const ring = groundRing('#7a0a10');
      let glitchAt = 2, glitch = 0;
      updaters.push((dt, t) => {
        rise(dt, t); ring(t);
        if (t > glitchAt) { glitch = 0.14; glitchAt = t + 2 + Math.random() * 4; }
        glitch = Math.max(0, glitch - dt);
        rig.body.position.x = glitch > 0 ? (Math.random() - 0.5) * 0.08 : 0;
        rig.body.visible = !(glitch > 0 && Math.random() < 0.25);
      });
      break;
    }
  }
  if (g.shiny) {
    const o = orbiters(8, ['#ffffff', '#fff6c0'], 0.55, 1, 0.9);
    updaters.push((_, t) => o(t));
  }
  return { group, update: (dt, t) => updaters.forEach((u) => u(dt, t)), rimColor };
}
