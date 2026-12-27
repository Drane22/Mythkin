import * as THREE from 'three';
import type { Mythos } from './mythos';
import type { Rng } from './rng';
import type { Genome, MoonKind, SkyKind, Skyline } from './types';

export interface Sky {
  /** World-space layers (skyline silhouettes). */
  group: THREE.Group;
  /** Camera-locked backdrop (sky, stars, moon, clouds): the stage copies the camera transform onto it. */
  screen: THREE.Group;
  /** Place the moon inside the frame for this aspect ratio. */
  layout(aspect: number): void;
  update(dt: number, t: number): void;
  /** 0..1 lightning flash, read by the stage to brighten the scene. */
  flash(): number;
  moonLight: string;
  keyLight: string;
  hemiSky: string;
}

const lin = (hex: string) => new THREE.Color(hex); // Color() already converts sRGB hex to linear working space.
const KINDS: SkyKind[] = ['night', 'dusk', 'aurora', 'nebula', 'mist', 'storm', 'cosmic', 'void'];

const NOISE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }`;

const SKY_FRAG = /* glsl */ `
uniform vec3 top; uniform vec3 bottom; uniform vec3 glow; uniform vec3 tintA; uniform vec3 tintB;
uniform float time; uniform int kind; uniform float flash; uniform float seed;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 uv = vUv;
  float y = uv.y;
  vec3 c = mix(bottom, top, smoothstep(0.3, 0.85, y));
  if (kind == 1) { // dusk: warm horizon band
    float cloud = fbm(uv * vec2(9., 19.) + vec2(seed + time * 0.009,0.));
    float band = y + cloud * .05;
    c = mix(c, tintA, exp(-pow(abs(band - .63) * 6., 2.)));
    c = mix(c, glow, exp(-pow(abs(band - .52) * 9., 2.)));
    c += smoothstep(.53,.57,cloud) * vec3(.10,.026,.08) * (1. - smoothstep(.52,.85,y));
  } else if (kind == 2) { // aurora curtains
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float centre = 0.64 + 0.07 * fi + 0.05 * sin(uv.x * 7.0 + time * 0.25 + fi * 2.1) + 0.02 * sin(uv.x * 21.0 - time * 0.4);
      float d = y - centre;
      float curtain = exp(-d * d * 700.0) + smoothstep(0.0, 0.12, d) * exp(-d * 18.0) * 0.6;
      float rays = 0.55 + 0.45 * sin(uv.x * 90.0 + time * 0.8 + fi * 4.0);
      c += mix(tintA, tintB, fi / 2.0) * curtain * rays * 0.55;
    }
  } else if (kind == 3) { // nebula clouds
    float n = fbm(uv * vec2(3.0, 2.0) + vec2(seed, time * 0.008));
    float m = fbm(uv * 6.0 - vec2(time * 0.01, seed));
    c += mix(tintA, tintB, m) * smoothstep(0.42, 0.85, n) * 0.75;
  } else if (kind == 4) { // mist rising from below
    float f = fbm(uv * vec2(5.0, 1.5) + vec2(time * 0.03, 0.0));
    c = mix(c, glow, smoothstep(0.62, 0.05, y) * (0.45 + 0.4 * f));
  } else if (kind == 5) { // storm clouds + lightning
    float f = fbm(uv * vec2(4.0, 2.5) + vec2(time * 0.025, seed));
    c = mix(c, glow, smoothstep(0.38, 0.78, f) * 0.75);
    c += flash * vec3(0.45, 0.5, 0.7) * (0.4 + f) * smoothstep(0.15, 0.9, y);
  } else if (kind == 6) { // cosmic spiral
    vec2 p = (uv - vec2(0.68, 0.74)) * vec2(2.6, 1.6);
    float r = length(p), a = atan(p.y, p.x);
    float arms = 0.5 + 0.5 * sin(a * 2.0 - log(r + 0.001) * 5.0 + time * 0.05);
    c += mix(tintA, tintB, r * 2.0) * pow(arms, 3.0) * exp(-r * 3.5) * 1.3 + tintB * exp(-r * 28.0) * 0.8;
    c += tintA * smoothstep(0.55, 0.9, fbm(uv * 4.0 + seed)) * 0.25;
  } else if (kind == 7) { // void: bleeding red horizon and dark veins
    c = mix(c, glow, smoothstep(0.55, 0.0, y) * 0.9);
    c *= 0.55 + 0.45 * smoothstep(0.35, 0.6, fbm(uv * vec2(6.0, 3.0) + vec2(0.0, time * 0.05)));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const MOON_FRAG = /* glsl */ `
uniform vec3 color; uniform vec3 glowColor; uniform vec3 ringColor;
uniform float time; uniform int kind; uniform float seed;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 p = (vUv - 0.5) * 3.0;
  float R = 0.6, r = length(p);
  float pulse = 0.85 + 0.15 * sin(time * 0.9);
  float halo = exp(-max(r - R, 0.0) * 3.2) * 0.42 * pulse;
  vec4 outc = vec4(glowColor, halo);
  bool eclipse = kind == 8;
  if (eclipse) {
    float rays = 1.0 + 0.6 * sin(atan(p.y, p.x) * 11.0 + time * 0.6) * sin(atan(p.y, p.x) * 5.0 - time * 0.3);
    outc = vec4(glowColor, clamp(exp(-max(r - R, 0.0) * 4.5) * 0.95 * rays * pulse, 0.0, 1.0));
  }
  // Ring (kind 6): tilted ellipse, back half hidden by the disc.
  vec2 q = mat2(0.95, 0.31, -0.31, 0.95) * p;
  float e = length(vec2(q.x, q.y / 0.26));
  bool onRing = kind == 6 && e > R * 1.35 && e < R * 1.95 && fract(e * 6.0) > 0.18;
  if (onRing && r > R) outc = vec4(ringColor * (0.75 + 0.25 * sin(e * 20.0)), 1.0);
  if (r < R) {
    float cr = fbm(p * 3.5 + seed);
    float pits = smoothstep(0.6, 0.72, fbm(p * 7.0 - seed));
    vec3 col = color * (0.8 + 0.3 * cr) * (1.0 - pits * 0.25);
    float term = sqrt(max(0.0, 1.0 - (p.y / R) * (p.y / R))) * R;
    bool lit = true;
    if (kind == 1) lit = p.x > term * 0.45 && length(p - vec2(-0.25, 0.05)) > R * 0.92;
    if (kind == 2) lit = p.x > 0.0;
    if (kind == 3) lit = p.x > -term * 0.5;
    if (!lit) col *= 0.1;
    if (eclipse) col = vec3(0.01, 0.008, 0.012);
    outc = vec4(col, 1.0);
    if (onRing && q.y < 0.0) outc = vec4(ringColor, 1.0);
  }
  if (outc.a < 0.02) discard;
  gl_FragColor = outc;
}`;

const MOON_KIND: Record<MoonKind, number> = { full: 0, crescent: 1, half: 2, gibbous: 3, blood: 0, blue: 0, ringed: 6, twin: 0, eclipse: 8 };

export function buildSky(scene: Genome['scene'], myth: Mythos, r: Rng): Sky {
  const group = new THREE.Group();
  const screen = new THREE.Group();
  const updaters: ((dt: number, t: number) => void)[] = [];
  const kind = scene.sky;
  // Screen space: at distance D the camera (fov 26°) sees ±D·tan(13°) vertically.
  const vis = (d: number) => d * Math.tan(THREE.MathUtils.degToRad(13));
  const palettes: Record<SkyKind, { top: string; bottom: string; glow: string; a: string; b: string }> = {
    night: { top: myth.sky.top, bottom: myth.sky.bottom, glow: myth.sky.bottom, a: '#000000', b: '#000000' },
    dusk: { top: '#151344', bottom: '#392d69', glow: '#ff925e', a: '#7141bc', b: '#000000' },
    aurora: { top: '#03070d', bottom: '#0d1a24', glow: '#0d1a24', a: '#3dffa8', b: '#8a5cff' },
    nebula: { top: '#06040e', bottom: '#150f28', glow: '#150f28', a: '#c0408f', b: '#3f6dd8' },
    mist: { top: '#0d1119', bottom: '#2a3140', glow: '#5c6678', a: '#000000', b: '#000000' },
    storm: { top: '#07090e', bottom: '#1b1f28', glow: '#2b313d', a: '#000000', b: '#000000' },
    cosmic: { top: '#030209', bottom: '#120a26', glow: '#120a26', a: '#e48cff', b: '#7ad8ff' },
    void: { top: '#000000', bottom: '#050002', glow: '#5a0a0c', a: '#000000', b: '#000000' },
  };
  const P = palettes[kind];
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: SKY_FRAG,
    uniforms: {
      top: { value: lin(P.top) }, bottom: { value: lin(P.bottom) }, glow: { value: lin(P.glow) },
      tintA: { value: lin(P.a) }, tintB: { value: lin(P.b) },
      time: { value: 0 }, kind: { value: KINDS.indexOf(kind) }, flash: { value: 0 }, seed: { value: r.range(0, 50) },
    },
  });
  const dome = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMat);
  dome.position.set(0, 0, -40);
  dome.scale.set(vis(40) * 3.2, vis(40) * 1.02, 1);
  screen.add(dome);
  updaters.push((_, t) => { skyMat.uniforms.time.value = t; });

  // Lightning for storms.
  let flash = 0, nextBolt = 3;
  if (kind === 'storm') updaters.push((dt, t) => {
    if (t > nextBolt) { flash = 1; nextBolt = t + 3 + Math.random() * 6; }
    flash = Math.max(0, flash - dt * (flash > 0.5 ? 6 : 2.5));
    skyMat.uniforms.flash.value = flash * (0.6 + 0.4 * Math.sin(t * 60));
  });

  // Stars that twinkle; clouded skies show fewer.
  const starCount = kind === 'storm' || kind === 'mist' ? 30 : kind === 'cosmic' || kind === 'nebula' ? 170 : 110;
  const sp = new Float32Array(starCount * 3), sc = new Float32Array(starCount * 3), base = new Float32Array(starCount), ph = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    sp.set([r.range(-1.6, 1.6) * vis(38), r.range(-0.35, 1) * vis(38), -38], i * 3);
    base[i] = r.range(0.4, 1); ph[i] = r.range(0, 20);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  screen.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
    size: 1, sizeAttenuation: false, vertexColors: true, transparent:true,
    blending: THREE.AdditiveBlending, depthWrite:false,
  })));
  const tint = new THREE.Color(kind === 'void' ? '#ff8080' : '#d8dcff');
  updaters.push((_, t) => {
    for (let i = 0; i < starCount; i++) {
      const k = base[i] * (0.55 + 0.45 * Math.sin(t * (1.5 + (i % 5)) + ph[i]));
      sc[i * 3] = tint.r * k; sc[i * 3 + 1] = tint.g * k; sc[i * 3 + 2] = tint.b * k;
    }
    starGeo.attributes.color.needsUpdate = true;
  });

  // Occasional shooting star.
  if (kind !== 'storm' && kind !== 'mist') {
    const streak = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.01), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    streak.visible = false;
    screen.add(streak);
    let at = 4 + r.range(0, 6), life = -1;
    const dir = new THREE.Vector3(-1, -0.45, 0).normalize();
    updaters.push((dt, t) => {
      if (life < 0 && t > at) { life = 0; streak.position.set(r.range(-0.6, 1.2) * vis(36), r.range(0.45, 0.9) * vis(36), -36); streak.rotation.z = Math.atan2(dir.y, dir.x); streak.visible = true; }
      if (life >= 0) {
        life += dt;
        streak.position.addScaledVector(dir, dt * 14);
        streak.scale.x = Math.max(0.05, 1 - life * 1.6);
        if (life > 0.6) { life = -1; streak.visible = false; at = t + 5 + Math.random() * 9; }
      }
    });
  }

  // Moon(s).
  const moonPalette: Record<MoonKind, [string, string]> = {
    full: [myth.sky.moon, myth.sky.moon], crescent: [myth.sky.moon, myth.sky.moon], half: [myth.sky.moon, myth.sky.moon],
    gibbous: [myth.sky.moon, myth.sky.moon], blood: ['#d9533e', '#ff5a3a'], blue: ['#a8d4ff', '#7fb8ff'],
    ringed: ['#e8d6b8', '#f2dcb4'], twin: [myth.sky.moon, myth.sky.moon], eclipse: ['#000000', kind === 'void' ? '#ff2a1a' : '#ffe6a8'],
  };
  const [mc, gc] = moonPalette[scene.moon];
  const left = r.chance(0.5);
  const makeMoon = (color: string, glow: string, kindId: number, size: number, x: number, y: number) => {
    const m = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: MOON_FRAG, transparent: true, depthWrite: false,
      uniforms: { color: { value: lin(color) }, glowColor: { value: lin(glow) }, ringColor: { value: lin('#c9b0ff') }, time: { value: 0 }, kind: { value: kindId }, seed: { value: r.range(0, 30) } },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3 * size, 3 * size), m);
    mesh.position.set(x, y, -30);
    mesh.userData.fx = x;
    screen.add(mesh);
    moons.push(mesh);
    const drift = r.range(0, 6);
    updaters.push((_, t) => { m.uniforms.time.value = t; mesh.position.y = y + Math.sin(t * 0.07 + drift) * 0.15; });
  };
  const moons: THREE.Mesh[] = [];
  // Moon x is a fraction of the half-width, resolved per aspect in layout().
  const mx = (left ? -1 : 1) * r.range(0.70, 0.82), my = vis(30) * r.range(0.50, 0.59);
  makeMoon(mc, gc, MOON_KIND[scene.moon], scene.moon === 'eclipse' ? 1.25 : 1.15, mx, my);
  if (scene.moon === 'twin') makeMoon('#ffb7a6', '#ff9a8a', 1, 0.55, mx + (left ? 0.22 : -0.22), my + 1.3);

  // Drifting clouds pass in front of the moon.
  if (scene.clouds) {
    const cloudCol = new THREE.Color(P.bottom).lerp(new THREE.Color(mc === '#000000' ? '#40384a' : mc), 0.1).multiplyScalar(1.15);
    const shadeCol = new THREE.Color(P.bottom).lerp(new THREE.Color(P.top), 0.5);
    for (let i = 0; i < (kind === 'storm' ? 6 : 4); i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 5; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshBasicMaterial({ color: j < 2 ? shadeCol : cloudCol }));
        puff.scale.set(r.range(0.9, 1.6), r.range(0.45, 0.75), 0.1);
        puff.position.set((j - 2) * r.range(0.7, 1.0), j < 2 ? -0.2 : r.range(0, 0.35), j < 2 ? 0.05 : 0);
        cloud.add(puff);
      }
      const W = vis(28) * 2.2;
      cloud.position.set(r.range(-W, W), vis(28) * r.range(0.2, 0.75), -28);
      const speed = r.range(0.15, 0.35);
      screen.add(cloud);
      updaters.push((dt) => { cloud.position.x += speed * dt; if (cloud.position.x > W + 3) cloud.position.x = -W - 3; });
    }
  }

  // Skyline silhouettes: two layers, the far one hazier.
  if (scene.skyline !== 'none') {
    const far = new THREE.Color(P.bottom).lerp(new THREE.Color(P.top), 0.15).multiplyScalar(1.25);
    const near = new THREE.Color(P.bottom).multiplyScalar(0.45);
    group.add(silhouette(scene.skyline, r, -14, scene.skyline === 'forest' ? .83 : 1.1, far));
    group.add(silhouette(scene.skyline, r, -11, scene.skyline === 'forest' ? .60 : .75, near));
  }

  const light: Record<SkyKind, [string, string, string]> = {
    night: ['#fff1dc', mc, '#a9b4ff'], dusk: ['#fff1e2', '#ffae76', '#bbadff'], aurora: ['#e6fff4', '#7dffc4', '#8ad6c8'],
    nebula: ['#ffe8f6', '#d68aff', '#a89cff'], mist: ['#e8eef8', '#c0ccdc', '#9aa6b8'], storm: ['#d8e2ff', '#8aa0d8', '#7a86a8'],
    cosmic: ['#f6e8ff', '#c09cff', '#b09cff'], void: ['#ffb0a8', '#ff3a2a', '#6a2a3a'],
  };
  const [key, rim, hemi] = light[kind];
  return {
    group,
    screen,
    layout: (aspect) => {
      dome.scale.x = vis(40) * Math.max(3.2, aspect * 1.02);
      for (const m of moons) {
        m.position.x = m.userData.fx * vis(30) * aspect;
        m.scale.setScalar(Math.min(1, aspect * 1.35));
      }
    },
    update: (dt, t) => updaters.forEach((u) => u(dt, t)),
    flash: () => flash,
    keyLight: key,
    moonLight: scene.moon === 'blood' || scene.moon === 'blue' ? gc : rim,
    hemiSky: hemi,
  };
}

function silhouette(kind: Exclude<Skyline, 'none'>, r: Rng, z: number, scale: number, color: THREE.Color): THREE.Mesh {
  const pts: [number, number][] = [];
  const X0 = -26, X1 = 26, base = 0.3 * scale;
  let x = X0;
  const push = (px: number, py: number) => pts.push([px, py]);
  const ph = r.range(0, 10);
  switch (kind) {
    case 'hills':
      for (; x <= X1; x += 0.5) push(x, base + (0.9 + 0.7 * Math.sin(x * 0.35 + ph) + 0.35 * Math.sin(x * 0.9 + ph * 2)) * scale);
      break;
    case 'mountains': {
      let y = 1.5;
      for (; x <= X1; x += r.range(0.9, 2.2)) { y = Math.max(0.6, Math.min(4.2, y + r.range(-1.6, 1.6))); push(x, base + y * scale); if (r.chance(0.3)) push(x + 0.25, base + (y - 0.4) * scale); }
      break;
    }
    case 'forest':
      for (; x <= X1; x += r.range(0.35, 0.7)) {
        const g = base + (0.5 + 0.3 * Math.sin(x * 0.3 + ph)) * scale;
        const h = r.range(0.6, 1.5) * scale;
        push(x - .26, g);
        push(x - .1, g + .4*h); push(x - .2, g + .36*h);
        push(x - .07, g + .68*h); push(x - .14, g + .64*h);
        push(x, g + h);
        push(x + .14, g + .64*h); push(x + .07, g + .68*h);
        push(x + .2, g + .36*h); push(x + .1, g + .4*h);
        push(x + .26, g);
      }
      break;
    case 'ruins':
      for (; x <= X1; x += r.range(0.8, 2)) {
        const g = base + 0.4 * scale;
        push(x, g);
        if (r.chance(0.6)) { const h = r.range(0.6, 2) * scale, w = r.range(0.2, 0.5); push(x, g + h); push(x + w * 0.5, g + h - (r.chance(0.5) ? 0.2 : 0)); push(x + w, g + h); push(x + w, g); }
        else if (r.chance(0.5)) { const h = r.range(1, 1.6) * scale; push(x, g + h); for (let a = 0; a <= 6; a++) push(x + 0.6 + Math.cos(Math.PI - (a / 6) * Math.PI) * 0.6, g + h + Math.sin((a / 6) * Math.PI) * 0.5); push(x + 1.2, g); }
      }
      break;
    case 'spires':
      for (; x <= X1; x += r.range(0.9, 2.4)) {
        const g = base + 0.35 * scale;
        push(x, g);
        const h = r.range(1, 3.4) * scale, w = r.range(0.15, 0.35);
        push(x, g + h); push(x + w / 2, g + h + r.range(0.4, 1.1) * scale); push(x + w, g + h); push(x + w, g);
      }
      break;
  }
  const shape = new THREE.Shape();
  shape.moveTo(X0, -8);
  for (const [px, py] of pts) shape.lineTo(px, py);
  shape.lineTo(X1 + 1, pts[pts.length - 1]?.[1] ?? base);
  shape.lineTo(X1 + 1, -8);
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color }));
  m.position.set(0, -1.6, z);
  return m;
}
