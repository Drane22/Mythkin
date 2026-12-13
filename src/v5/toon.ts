import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;

/** Three hard light bands: the stepped shading that pixel art reads as hand-shaded. */
function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

const cache = new Map<string, THREE.Material>();

export interface MatOpts { double?: boolean; opacity?: number; unlit?: boolean; decal?: number; emissive?: number }

export function mat(hex: string, opts: MatOpts = {}): THREE.Material {
  const key = `${hex}|${opts.double ? 1 : 0}|${opts.opacity ?? 1}|${opts.unlit ? 1 : 0}|${opts.decal ?? 0}|${opts.emissive ?? 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const color = new THREE.Color(hex);
  const m = opts.unlit
    ? new THREE.MeshBasicMaterial({ color })
    : new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), emissive: color.clone().multiplyScalar(opts.emissive ?? 0) });
  if (opts.double) m.side = THREE.DoubleSide;
  if (opts.opacity !== undefined && opts.opacity < 1) { m.transparent = true; m.opacity = opts.opacity; m.depthWrite = false; }
  if (opts.decal) { m.polygonOffset = true; m.polygonOffsetFactor = -opts.decal; m.polygonOffsetUnits = -opts.decal * 2; }
  cache.set(key, m);
  return m;
}

export function mesh(geo: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(geo, material);
}

export function ellipsoid(rx: number, ry: number, rz: number, material: THREE.Material, seg = 16): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.max(8, seg * 0.75)), material);
  m.scale.set(rx, ry, rz);
  return m;
}

/** Capsule from a to b. */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, material: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.0001, len), 4, 8), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

/** Tube swept along a smooth curve with a radius that changes along its length (horns, fingers, tails). */
export function taperedTube(points: THREE.Vector3[], r0: number, r1: number, material: THREE.Material, tubular = 16, radial = 8, power = 1): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const p = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * Math.pow(t, power);
    const N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(p.x + r * (c * N.x + s * B.x), p.y + r * (c * N.y + s * B.y), p.z + r * (c * N.z + s * B.z));
    }
  }
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  // Base cap so open ends never show a hole.
  const center = pos.length / 3;
  const p0 = curve.getPointAt(0);
  pos.push(p0.x, p0.y, p0.z);
  for (let j = 0; j < radial; j++) idx.push(center, j + 1, j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function at<T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T {
  o.position.set(x, y, z);
  return o;
}
