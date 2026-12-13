import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Darken (k < 1) or lighten (k > 1) a hex colour; used for rims, lash lines and iris rings. */
export function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  if (k <= 1) c.multiplyScalar(k);
  else c.lerp(new THREE.Color('#ffffff'), Math.min(1, k - 1));
  return `#${c.getHexString()}`;
}

/** Perceived lightness 0…1 of a hex colour (to pick dark-on-light or light-on-dark ink). */
export function lightness(hex: string): number {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Mark a subtree as animated (pivots, dangles) so mergeStatic leaves it alone. */
export function dyn<T extends THREE.Object3D>(o: T): T {
  o.userData.dyn = true;
  return o;
}

/** Mark a subtree that surface relief must not displace (teeth, lids, jewellery, small sculpt bits). */
export function skip<T extends THREE.Object3D>(o: T): T {
  o.userData.fxSkip = true;
  return o;
}

/**
 * Collapse every static mesh below `root` into one mesh per material. Detail parts are many tiny meshes
 * (beads, warts, spikes); merging keeps the draw-call count phone-friendly. Subtrees marked dyn stay as they are.
 */
export function mergeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const victims: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    for (const c of [...o.children]) {
      if (c.userData.dyn) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh && c.children.length === 0 && !Array.isArray(m.material) && m.matrixWorld.determinant() > 0) {
        const geo = m.geometry.clone();
        geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
        for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
        if (!geo.attributes.normal) geo.computeVertexNormals();
        if (!geo.index) {
          const n = geo.attributes.position.count;
          geo.setIndex(Array.from({ length: n }, (_, i) => i));
        }
        const list = buckets.get(m.material) ?? [];
        list.push(geo);
        buckets.set(m.material, list);
        victims.push(m);
      } else visit(c);
    }
  };
  visit(root);
  for (const m of victims) { m.removeFromParent(); m.geometry.dispose(); }
  for (const [material, geos] of buckets) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    root.add(new THREE.Mesh(merged, material));
  }
  // Drop the empty groups the merge left behind.
  const prune = (o: THREE.Object3D) => {
    for (const c of [...o.children]) {
      if (c.userData.dyn) continue;
      prune(c);
      if (!(c as THREE.Mesh).isMesh && c.children.length === 0 && c.type === 'Group') c.removeFromParent();
    }
  };
  prune(root);
}

export function triangles(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  });
  return Math.round(n);
}
