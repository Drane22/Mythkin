import * as THREE from 'three';
import type { Rig } from './rig';

const APPLE = [
  '....s..gg.',
  '....sggg..',
  '..rrrsrr..',
  '.rwwrrrrr.',
  'rwrrrrrrrd',
  'rrrrrrrrrd',
  'rrrrrrrrdd',
  '.rrrrrrdd.',
  '.drrrdddd.',
  '..ddd.dd..',
];
const HEART = ['.pp.pp.', 'pwppppp', 'ppppppp', '.ppppd.', '..pdd..', '...d...'];
const PALETTE: Record<string, string> = {
  s: '#873b28', g: '#acfc48', w: '#fffee4', r: '#ff432b', d: '#ba124b', p: '#ff5688',
};

/** A reusable handful of voxel props. All positions are in scene space, outside the cached rigs. */
export class Treat {
  readonly group = new THREE.Group();
  private cube = new THREE.BoxGeometry();
  private material = new THREE.MeshBasicMaterial();
  private apple = this.pixels(APPLE);
  private hearts = [this.pixels(HEART), this.pixels(HEART)];
  private crumbs = new THREE.InstancedMesh(this.cube, this.material, 8);
  private bite = new THREE.Vector3();
  private matrix = new THREE.Matrix4();
  time = 0; // Seconds relative to the bite.

  constructor(private reduced: boolean, maskLayer: number) {
    this.group.visible = false;
    this.group.add(this.apple, ...this.hearts, this.crumbs);
    for (const part of this.group.children) part.layers.enable(maskLayer);
    this.crumbs.frustumCulled = false;
    for (let i = 0; i < this.crumbs.count; i++) {
      this.crumbs.setColorAt(i, new THREE.Color(i % 2 ? '#fff195' : '#ff5935'));
    }
  }

  private pixels(rows: string[]) {
    const count = rows.join('').replace(/\./g, '').length;
    const mesh = new THREE.InstancedMesh(this.cube, this.material, count);
    const m = new THREE.Matrix4();
    let i = 0;
    rows.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === '.') return;
      mesh.setMatrixAt(i, m.makeTranslation(x - (row.length - 1) / 2, (rows.length - 1) / 2 - y, 0));
      mesh.setColorAt(i++, new THREE.Color(PALETTE[c]));
    }));
    return mesh;
  }

  start() {
    this.time = this.reduced ? -0.4 : -0.7;
    this.group.visible = true;
  }

  /** Track the moving mouth until contact, then let the crumbs fall independently. */
  update(rig: Rig, dt: number) {
    const { apple, hearts, crumbs, bite, time: t, reduced } = this;
    const h = rig.height;
    apple.visible = t < 0;
    if (t < dt) rig.head.localToWorld(bite.copy(rig.mouth.bite));
    if (apple.visible) {
      const p = reduced ? 0 : 1 + t / 0.7;
      apple.position.set(-0.36 * h, (reduced ? 0.65 : 0.39) * h, 0.43 * h).lerp(bite, p);
      apple.position.y += h * 1.15 * p * (1 - p);
      apple.rotation.set(-0.19, 0, -0.5 + p * 0.92);
      apple.scale.setScalar(h * 0.019 * Math.min(1, (1 - p) * 5));
    }

    crumbs.visible = !reduced && t >= 0 && t < 0.46;
    if (crumbs.visible) {
      const p = t / 0.46;
      crumbs.position.copy(bite);
      for (let i = 0; i < crumbs.count; i++) {
        const size = h * 0.032 * (1 - p);
        const dx = (i % 2 ? 1 : -1) * (0.13 + i * 0.032);
        const dy = 0.23 + (i % 3) * 0.14 - p * 0.7;
        this.matrix.makeScale(size, size, size).setPosition(h * p * dx, h * p * dy, h * (0.05 + p * 0.14));
        crumbs.setMatrixAt(i, this.matrix);
      }
      crumbs.instanceMatrix.needsUpdate = true;
    }

    hearts.forEach((heart, i) => {
      const p = t - i * 0.18;
      heart.visible = reduced ? t >= 0 && i === 0 : p > 0 && p < 1;
      if (!heart.visible) return;
      const side = i ? -1 : 1;
      const rise = reduced ? 0.5 : p;
      heart.position.set(side * h * (0.31 + rise * 0.05), h * (0.76 + rise * 0.3), h * 0.33);
      heart.rotation.set(-0.19, 0, -side * 0.14);
      const scale = reduced ? 1 : Math.min(1, p * 7, (1 - p) * 4);
      heart.scale.setScalar(h * (i ? 0.017 : 0.024) * scale);
    });
    return t >= (reduced ? 0.7 : 1.18);
  }

  dispose() {
    this.cube.dispose();
    this.material.dispose();
    for (const mesh of [this.apple, ...this.hearts, this.crumbs]) mesh.dispose();
    this.group.removeFromParent();
  }
}
