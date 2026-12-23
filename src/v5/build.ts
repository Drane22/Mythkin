import * as THREE from 'three';
import { buildBody } from './body';
import { buildHead } from './head';
import { dangle, type Dangle, type Rig } from './rig';
import { stream } from './rng';
import { ellipsoid, mat } from './toon';
import type { Genome } from './types';

export function buildMonster(g: Genome): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const hips = new THREE.Group();
  root.add(body);
  body.add(hips);

  const B = buildBody(g, stream(g.seed, 'build-body'));
  const H = buildHead(g, stream(g.seed, 'build-head'));
  hips.add(B.legsGroup);
  B.torso.position.y = ['float', 'serpent', 'tentacles', 'spider'].includes(g.legs.style) ? B.hipY : B.hipY - 0.03;
  hips.add(B.torso);

  const neck = new THREE.Group();
  neck.position.set(0, B.neckTop, 0);
  B.torso.add(neck);
  const head = H.group;
  head.position.set(0, H.surface.ry * 0.82, 0.02);
  head.rotation.z = g.head.tilt * 0.4;
  neck.add(head);

  const dangles: Dangle[] = [...B.dangles, ...H.dangles];
  dangles.push(...buildCharms(g, [...H.charmAnchors, ...B.charmAnchors]));

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.38, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.004;
  shadow.scale.setScalar(Math.max(g.body.w * 1.5, 0.45));
  root.add(shadow);

  root.updateMatrixWorld(true);
  // Face protection for surface relief: eyes, mouth and nose as spheres in rig.root space (root has no parent yet).
  const inv = root.matrixWorld.clone().invert();
  head.userData.faceAnchors = H.faceMarks.map(({ node, r }) => {
    const p = node.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    return { x: p.x, y: p.y, z: p.z, r };
  });
  shadow.visible = false;
  const box = new THREE.Box3().setFromObject(root);
  shadow.visible = true;

  return {
    root, body, hips, torso: B.torso, neck, head,
    eyes: H.eyes, mouth: H.mouth, tongue: H.tongue,
    tail: B.tail, tailRest: B.tail.map((j) => j.rotation.clone()),
    wings: B.wings, tentacles: B.tentacles, arms: B.arms, legs: B.legs,
    dangles, shadow,
    hover: g.legs.style === 'float' ? 1 : 0,
    height: box.max.y,
  };
}

/** Charms hang in symmetric pairs from horn tips, ears, headwear and belts. */
function buildCharms(g: Genome, anchors: THREE.Object3D[]): Dangle[] {
  const out: Dangle[] = [];
  if (g.charms.style === 'none' || anchors.length === 0) return out;
  const P = g.palette;
  const r = stream(g.seed, 'charms');
  const pairs: THREE.Object3D[][] = [];
  for (let i = 0; i + 1 < anchors.length; i += 2) pairs.push([anchors[i], anchors[i + 1]]);
  if (anchors.length % 2) pairs.push([anchors[anchors.length - 1]]);
  const chosen = pairs.filter((_, i) => i % Math.max(1, Math.floor(pairs.length / g.charms.count)) === 0).slice(0, g.charms.count);
  const cord = mat(P.accent2);
  for (const pair of chosen) {
    const len = r.range(0.06, 0.12);
    const variant = r.int(0, 1);
    for (const anchor of pair) {
      const pivot = new THREE.Group();
      anchor.add(pivot);
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 4), cord);
      string.position.y = -len / 2;
      pivot.add(string);
      const item = new THREE.Group();
      item.position.y = -len;
      pivot.add(item);
      switch (g.charms.style) {
        case 'talisman': {
          const tags = variant ? 2 : 1;
          for (let t = 0; t < tags; t++) {
            const paper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.085, 0.006), mat(P.paper));
            paper.position.y = -0.045 - t * 0.095;
            item.add(paper);
            const ink = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.05, 0.008), mat(P.ink));
            ink.position.y = paper.position.y;
            item.add(ink);
          }
          break;
        }
        case 'bell': {
          const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.036, 0.055, 8), mat(P.metal));
          bell.position.y = -0.03;
          item.add(bell);
          const clapper = ellipsoid(0.012, 0.012, 0.012, mat(P.pupil), 6);
          clapper.position.y = -0.06;
          item.add(clapper);
          break;
        }
        case 'beads': {
          for (let b = 0; b < 3; b++) {
            const bead = ellipsoid(0.02, 0.02, 0.02, mat(b % 2 ? P.metal : P.accent), 8);
            bead.position.y = -0.02 - b * 0.04;
            item.add(bead);
          }
          if (variant) { const drop = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.05, 5), mat(P.metal)); drop.rotation.x = Math.PI; drop.position.y = -0.15; item.add(drop); }
          break;
        }
      }
      out.push(dangle(pivot, 'hang', 22, 2.6, 1.6, 1.3));
    }
  }
  return out;
}

