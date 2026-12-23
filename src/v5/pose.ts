import type { Object3D } from 'three';
import type { Rig } from './rig';

export const POSES = ['Candid', 'Wink', 'Cheer', 'Sleepy', 'Glare'] as const;
export type Pose = typeof POSES[number];

// Temporarily reposition the actual joints, preserving the live animation between exposures.
export function withPose<T>(rig: Rig, pose: Pose, angle: number, capture: () => T): T {
  const saved = new Map<Object3D, () => void>();
  function move(node: Object3D) {
    if (!saved.has(node)) {
      const rotation = node.rotation.clone(), scale = node.scale.clone();
      saved.set(node, () => { node.rotation.copy(rotation); node.scale.copy(scale); });
    }
    return node;
  }
  try {
    move(rig.root).rotation.y = angle * Math.PI / 180;
    if (pose !== 'Candid') {
      const neck = move(rig.neck);
      const lean = pose === 'Sleepy' ? .33 : pose === 'Wink' ? -.28 : 0;
      neck.rotation.set(pose === 'Glare' ? .23 : pose === 'Cheer' ? -.2 : .06, 0, lean);
      rig.eyes.forEach(({blink}, i) => {
        const shut = pose === 'Sleepy' || (pose === 'Wink' && i === 0);
        move(blink).scale.set(1, shut ? .08 : pose === 'Glare' ? .48 : 1, 1);
      });
      if (pose === 'Wink' || pose === 'Cheer') {
        for (const a of rig.arms) {
          if (pose === 'Wink' && a.side < 0) continue;
          move(a.shoulder).rotation.z = a.rest[2] + a.side * 2.1;
          move(a.elbow).rotation.x = a.restElbow - .45;
        }
      }
      if (pose === 'Cheer') move(rig.torso).rotation.z = .13;
      if (pose === 'Glare') move(rig.torso).rotation.x = .16;
    }
    return capture();
  } finally {
    saved.forEach(restore => restore());
    rig.root.updateMatrixWorld(true);
  }
}
