import * as THREE from 'three';

/**
 * A secondary-motion joint. 'hang' joints swing toward world-down like a pendulum (charms, tongue, droopy ears).
 * 'spring' joints wobble around their rest pose (fins, antennae, halo).
 * Both are kicked by the acceleration of their anchor, so motion of the body ripples outward.
 */
export interface Dangle {
  node: THREE.Object3D;
  mode: 'hang' | 'spring';
  rest: THREE.Euler;
  k: number;
  damp: number;
  gain: number;
  limit: number;
  x: number; z: number; vx: number; vz: number;
  p0: THREE.Vector3; p1: THREE.Vector3; primed: boolean;
}

export function dangle(node: THREE.Object3D, mode: Dangle['mode'], k = 60, damp = 6, gain = 1, limit = 1.2): Dangle {
  return { node, mode, rest: node.rotation.clone(), k, damp, gain, limit, x: 0, z: 0, vx: 0, vz: 0, p0: new THREE.Vector3(), p1: new THREE.Vector3(), primed: false };
}

export interface EyeRig { blink: THREE.Object3D; look: THREE.Object3D; size: number }
export interface ArmRig { shoulder: THREE.Object3D; elbow: THREE.Object3D; side: 1 | -1; rest: [number, number, number]; restElbow: number }
export interface Tentacle { joints: THREE.Object3D[]; rest: THREE.Euler[]; phase: number; amp: number }
export interface LegRig { hip: THREE.Object3D; knee: THREE.Object3D | null; side: 1 | -1 }

export interface MouthRig {
  /** Bite point in head-local space. */
  bite: THREE.Vector3;
  /** 1 = resting shape, 0 = shut, 2 = wide open. */
  setOpen(open: number): void;
  rest: number;
}

export interface Rig {
  root: THREE.Group;      // drag-rotated
  body: THREE.Group;      // squash & stretch pivot at the feet
  hips: THREE.Group;      // hop / hover height
  torso: THREE.Group;     // breathing
  neck: THREE.Group;      // head pivot
  head: THREE.Group;
  eyes: EyeRig[];
  mouth: MouthRig;
  tongue: THREE.Object3D[];
  tail: THREE.Object3D[];
  tailRest: THREE.Euler[];
  wings: THREE.Object3D[];
  tentacles: Tentacle[];
  arms: ArmRig[];
  legs: LegRig[];
  dangles: Dangle[];
  shadow: THREE.Mesh;
  hover: number;
  height: number;
}
