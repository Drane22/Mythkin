import { withPose, type Pose } from './pose';
import { meadow } from './meadow';
import { Sculptor } from './sculptor';
import * as THREE from 'three';
import { Life } from './animate';
import { buildAura, type AuraBuild } from './aura';
import { buildMonster } from './build';
import { buildDiorama, type Diorama } from './diorama';
import { applyEffects, type FxHandle, type LookOptions } from './effects';
import { applyRelief, type ReliefHandle } from './relief';
import { MYTHOS } from './mythos';
import type { Rig } from './rig';
import { stream } from './rng';
import { buildSky, type Sky } from './sky';
import type { EffectKind, Genome } from './types';
import { Voice } from './voice';
import { Treat } from './treat';

export type TransitionKind = 'dissolve' | 'poof' | 'ground' | 'portal' | 'whip' | 'mosaic' | 'arrival';
export const TRANSITIONS: TransitionKind[] = ['dissolve', 'poof', 'ground', 'portal', 'whip', 'mosaic'];
const T_MODE: Record<TransitionKind, number> = { dissolve: 1, poof: 2, ground: 3, portal: 4, whip: 5, mosaic: 6, arrival: 7 };
const T_DUR: Record<TransitionKind, number> = { dissolve: 0.8, poof: 0.75, ground: 0.95, portal: 0.9, whip: 0.55, mosaic: 0.65, arrival: 0.6 };

const POST_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const POST_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform sampler2D tPrev; uniform sampler2D tPrevDepth;
uniform sampler2D tMask; uniform sampler2D tPrevMask; uniform vec3 haze; uniform vec3 hazePrev;
uniform vec2 res; uniform float cNear; uniform float cFar; uniform float cFarPrev;
uniform float levels;
uniform int tMode; uniform float tP; uniform vec2 tCenter; uniform vec3 tEdge;
varying vec2 vUv;

float bayer(vec2 p) {
  int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0));
  float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  return m[x + y * 4] / 16.0;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

// One frame's colour with its 1px depth outline: a pixel just behind a nearer surface turns dark and hue-tinted.
// The monster mask adds a dark 1px rim around the creature and pushes everything behind it back with haze.
vec3 shade(sampler2D C, sampler2D D, sampler2D M, vec3 hz, float far, vec2 uv) {
  vec2 px = 1.0 / res;
  float d0 = -perspectiveDepthToViewZ(texture2D(D, uv).x, cNear, far);
  vec2 off[4];
  off[0] = vec2(-px.x, 0.0); off[1] = vec2(px.x, 0.0); off[2] = vec2(0.0, px.y); off[3] = vec2(0.0, -px.y);
  float sum = 0.0, dmin = 1e9; vec2 nearest = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float d = -perspectiveDepthToViewZ(texture2D(D, uv + off[i]).x, cNear, far);
    sum += d;
    if (d < dmin) { dmin = d; nearest = off[i]; }
  }
  vec3 col = texture2D(C, uv).rgb;
  float thresh = 0.09 + d0 * 0.012;
  if (sum - 4.0 * d0 < -thresh && d0 - dmin > thresh) col = texture2D(C, uv + nearest).rgb * 0.16 + vec3(0.004, 0.003, 0.008);
  float m0 = texture2D(M, uv).r;
  if (m0 < 0.5) {
    float mm = 0.0;
    for (int i = 0; i < 4; i++) mm = max(mm, texture2D(M, uv + off[i]).r);
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(mix(col, vec3(lum), 0.22), hz, 0.12) * 0.8;
    if (mm > 0.5) col = col * 0.12 + vec3(0.006, 0.004, 0.012);
  }
  return col;
}
vec3 NEWc(vec2 uv) { return shade(tColor, tDepth, tMask, haze, cFar, uv); }
vec3 OLDc(vec2 uv) { return shade(tPrev, tPrevDepth, tPrevMask, hazePrev, cFarPrev, uv); }

void main() {
  vec2 uv = vUv;
  vec3 col;
  float p = tP;
  vec2 pix = floor(uv * res);
  float b = bayer(gl_FragCoord.xy);
  if (tMode == 0) col = NEWc(uv);
  else if (tMode == 7) {
    // Preserve the actors while the landscape behind them changes.
    float keep = texture2D(tMask, uv).r;
    col = mix(OLDc(uv), NEWc(uv), max(keep, smoothstep(0.0, 0.78, p)));
  }
  else if (tMode == 1) { // pixel dissolve with a bright crackle edge
    float r = length((uv - tCenter) * vec2(res.x / res.y, 1.0));
    float h = hash(floor(pix / 2.0)) * 0.55 + clamp(r * 0.6, 0.0, 0.45);
    float q = p * 1.08;
    col = h < q ? NEWc(uv) : OLDc(uv);
    if (h < q && h > q - 0.03) col = mix(NEWc(uv), tEdge * 1.5, 0.75);
  } else if (tMode == 2) { // poof: hard cut hidden behind smoke
    col = p < 0.5 ? OLDc(uv) : NEWc(uv);
  } else if (tMode == 3 || tMode == 4) { // iris wipe outward from the monster
    float d = length((uv - tCenter) * vec2(res.x / res.y, 1.0)) + (b - 0.5) * 0.06;
    float r = tMode == 3 ? max(0.0, p - 0.35) * 3.0 : smoothstep(0.35, 1.0, p) * 1.8;
    col = d < r ? NEWc(uv) : OLDc(uv);
    if (abs(d - r) < 0.012 && r > 0.0) col = tEdge * 1.3;
  } else if (tMode == 5) { // whip pan with a smeared motion trail
    float e = p * p * (3.0 - 2.0 * p);
    float speed = sin(3.14159 * p);
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float o = (float(i) - 2.0) * 0.012 * speed;
      vec2 q = vec2(uv.x + e + o, uv.y);
      acc += q.x < 1.0 ? OLDc(q) : NEWc(vec2(q.x - 1.0, uv.y));
    }
    col = acc / 5.0;
  } else { // pixel mosaic: blocks grow, swap, shrink
    float block = 1.0 + floor(sin(3.14159 * p) * 16.0);
    vec2 q = (floor(pix / block) * block + block * 0.5) / res;
    col = p < 0.5 ? OLDc(q) : NEWc(q);
  }
  col = toSRGB(clamp(col, 0.0, 1.0));
  col = floor(col * levels + 0.5 + (b - 0.5) * 0.85) / levels;
  gl_FragColor = vec4(col, 1.0);
}`;

export interface StageOptions { reducedMotion?: boolean; pixelTarget?: number; interactive?: boolean }

interface Live {
  genome: Genome; rig: Rig; life: Life; diorama: Diorama; sky: Sky; aura: AuraBuild; fx: FxHandle; relief: ReliefHandle; group: THREE.Group;
  cam: { pos: THREE.Vector3; quat: THREE.Quaternion; far: number };
}

interface Transition { direction?: number; done?: () => void; snapshot?: boolean; kind: TransitionKind; t: number; dur: number; old: Live; props: THREE.Group; swapped: boolean }

const ease = (x: number) => x * x * (3 - 2 * x);
const backOut = (x: number) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
const bump = (x: number) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x));

export class Stage {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 1, 0.5, 60);
  private rt: THREE.WebGLRenderTarget;
  private rtPrev: THREE.WebGLRenderTarget;
  private rtMask: THREE.WebGLRenderTarget;
  private rtPrevMask: THREE.WebGLRenderTarget;
  private maskMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  private pointerNdc = new THREE.Vector2();
  private post: THREE.ShaderMaterial;
  private postScene = new THREE.Scene();
  private postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private live: Live | null = null;
  private trans: Transition | null = null;
  private yaw = REST_YAW; private yawV = 0;
  private dragging = false; private downX = 0; private downY = 0; private lastX = 0; private lastT = 0; private moved = false;
  private pointer: THREE.Vector3 | null = null; private pointerSeen = -1e9;
  private raf = 0; private clock = new THREE.Clock(); private time = 0;
  private resizeObs: ResizeObserver;
  private low = new THREE.Vector2(1, 1);
  private pixel = 3;
  /** CSS pixels at the bottom of the stage covered by UI; the monster is framed in the area above. */
  private inset = { top: 0, bottom: 0 };
  private centre = new THREE.Vector3();
  /** One material per compiled effect shader, never disposed, so later monsters reuse the program instead of relinking it. */
  private pinned = new Map<string, THREE.Material>();
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  readonly voice: Voice;
  readonly reduced: boolean;
  onPoke?: () => void;
  onFeeding?: (active: boolean) => void;
  private treat?: Treat;

  constructor(private container: HTMLElement, private opts: StageOptions = {}) {
    this.reduced = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.canvas = document.createElement('canvas');
    Object.assign(this.canvas.style, { imageRendering: 'pixelated', display: 'block', position: 'absolute', left: '0', top: '0', touchAction: 'none' });
    this.canvas.tabIndex = opts.interactive === false ? -1 : 0;
    this.canvas.setAttribute('aria-label', 'Monster. Drag or use arrow keys to turn it, tap or press space to poke it.');
    // Only position a static container: an app layout that already places it (absolute, fixed) must keep its size.
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    container.style.overflow = 'hidden';
    container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    const target = () => new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) });
    this.rt = target();
    this.rtPrev = target();
    const maskTarget = () => new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtMask = maskTarget();
    this.rtPrevMask = maskTarget();
    this.post = new THREE.ShaderMaterial({
      vertexShader: POST_VERT, fragmentShader: POST_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture },
        tPrev: { value: this.rtPrev.texture }, tPrevDepth: { value: this.rtPrev.depthTexture },
        tMask: { value: this.rtMask.texture }, tPrevMask: { value: this.rtPrevMask.texture },
        haze: { value: new THREE.Color() }, hazePrev: { value: new THREE.Color() },
        res: { value: new THREE.Vector2() }, cNear: { value: this.camera.near }, cFar: { value: 60 }, cFarPrev: { value: 60 },
        levels: { value: 18 }, tMode: { value: 0 }, tP: { value: 0 }, tCenter: { value: new THREE.Vector2(0.5, 0.45) }, tEdge: { value: new THREE.Color('#ffffff') },
      },
    });
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));

    this.hemi = new THREE.HemisphereLight('#a9b4ff', '#3b2c26', 1.15);
    this.keyLight = new THREE.DirectionalLight('#fff1dc', 2.3);
    this.keyLight.position.set(-3, 5, 4.5);
    this.rimLight = new THREE.DirectionalLight('#9fb8ff', 1.4);
    this.rimLight.position.set(3.5, 2.5, -4);
    this.scene.add(this.hemi, this.keyLight, this.rimLight);

    this.field = meadow(this.reduced);
    this.scene.add(this.field.mesh);
    this.voice = new Voice(null);
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    if (opts.interactive !== false) this.bindInput();
  }

  get genome(): Genome | null { return this.live?.genome ?? null; }
  get effects(): EffectKind[] { return this.live?.fx.kinds ?? []; }

  private field: ReturnType<typeof meadow>;
  private sculptor = new Sculptor();
  private cache = new Map<string, Live>();
  private disposed = false;
  private listeners = new AbortController();

  // Keep the synchronous entry point for the standalone model inspector.
  setGenome(g: Genome, transition?: TransitionKind): void {
    const actor = this.makeRig(g);
    const next = this.makeLive(g, actor, applyRelief(actor.rig, g, g.skin, g.wear));
    this.activate(next, transition);
  }

  async present(g: Genome, duration: number, minimum: number, direction = 1, ready?: () => void): Promise<void> {
    const start = performance.now();
    let next = this.cache.get(g.seed);
    if (next) this.cache.delete(g.seed);
    else {
      // Let the press and charge overlay paint before creating Three objects.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (this.disposed) return;
      const actor = this.makeRig(g);
      const relief = await this.sculptor.prepare(actor.rig, g);
      if (!relief) return;
      next = this.makeLive(g, actor, relief);
      // A disposable still preview can close while Three polls its shader programs.
      // Let its single snapshot compile on draw, with no outstanding poll on teardown.
      if (this.opts.interactive !== false && this.renderer.extensions.has('KHR_parallel_shader_compile')) {
        try { await this.renderer.compileAsync(next.group, this.camera, this.scene); }
        catch { /* Render normally when parallel compilation is unavailable. */ }
      }
    }
    const wait = minimum - (performance.now() - start);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    if (this.disposed) { this.disposeLive(next); return; }
    ready?.();
    this.activate(next, duration ? 'arrival' : undefined);
    const tr = this.trans;
    if (!tr) return;
    tr.direction = direction;
    tr.dur = duration;
    this.stepTransition(tr, 0);
    await new Promise<void>(resolve => { tr.done = resolve; });
  }

  private makeRig(g: Genome) {
    const rig = buildMonster(g);
    const aura = buildAura(g, rig);
    rig.root.add(aura.group);
    aura.group.userData.noMask = true;
    // The monster also draws on the mask layer (not its aura, shadow or glow shells).
    rig.root.traverse((o) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.noMask) return;
      if ((o as THREE.Mesh).isMesh && o !== rig.shadow) o.layers.enable(MASK_LAYER);
    });
    return { rig, aura };
  }

  private makeLive(g: Genome, {rig, aura}: {rig: Rig; aura: AuraBuild}, relief: ReliefHandle): Live {
    const myth = MYTHOS[g.mythology];
    const group = new THREE.Group();
    const diorama = buildDiorama(myth, g.scene, stream(g.seed, 'diorama'));
    const sky = buildSky(g.scene, myth, stream(g.seed, 'sky'));
    const fx = applyEffects(rig, g, g.effects);
    group.add(sky.group, sky.screen, diorama.group, rig.root);
    const life = new Life(rig, g, this.reduced, (cue) => this.voice.play(cue));
    const next: Live = { genome: g, rig, life, diorama, sky, aura, fx, relief, group, cam: { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), far: 60 } };
    return next;
  }

  private activate(next: Live, transition?: TransitionKind) {
    this.finishFeeding();
    if (this.trans) this.endTransition();
    this.scene.add(next.group);
    this.voice.setGenome(next.genome);
    this.frame(next);
    const prev = this.live;
    this.live = next;
    this.yaw = REST_YAW; this.yawV = 0;
    if (prev && transition && !this.reduced) {
      const props = new THREE.Group();
      this.scene.add(props);
      this.trans = { kind: transition, t: 0, dur: T_DUR[transition], old: prev, props, swapped: false };
      this.setupTransition(this.trans);
    } else if (prev) this.retire(prev);
  }

  private retire(l: Live) {
    this.scene.remove(l.group);
    if (this.disposed || this.opts.interactive === false || l.genome.seed === this.live?.genome.seed) {
      this.disposeLive(l);
      return;
    }
    const duplicate = this.cache.get(l.genome.seed);
    if (duplicate) this.disposeLive(duplicate);
    this.cache.set(l.genome.seed, l);
    if (this.cache.size > (this.container.clientWidth < 720 ? 2 : 4)) {
      const oldest = this.cache.values().next().value!;
      this.cache.delete(oldest.genome.seed);
      this.disposeLive(oldest);
    }
  }

  /** Replace the monster's rarity effects (the applicator); pass the genome's own list to restore defaults. */
  setEffects(kinds: EffectKind[], opts?: LookOptions): void {
    if (!this.live) return;
    const l = this.live;
    l.fx.dispose(this.pin);
    if (opts?.skin !== undefined || opts?.wear !== undefined) {
      l.relief.dispose();
      l.relief = applyRelief(l.rig, l.genome, opts.skin ?? l.genome.skin, opts.wear ?? l.genome.wear);
    }
    l.fx = applyEffects(l.rig, l.genome, kinds, opts);
  }

  /** Simulate a moment of life so dangles settle, then return the low-res frame as a PNG. */
  snapshot(settle = 1): string {
    if (this.live) {
      for (let i = 0; i < settle * 60; i++) this.live.life.update(1 / 60, null);
      for (const u of [this.live.sky, this.live.diorama, this.live.aura]) u.update(0, 3);
      this.useLive(this.live);
      this.live.fx.update(0, 3, { camera: this.camera, pointer: null });
    }
    this.render();
    return this.canvas.toDataURL('image/png');
  }

  start(): void {
    if (this.raf) return;
    this.clock.start();
    // Capped near 60 fps: high-refresh screens (120/144 Hz) would otherwise render the scene twice as often for
    // no visible gain in chunky pixel art. Skipped frames just let the clock's delta grow, so motion speed is unchanged.
    const step = 1000 / 60;
    let last = -1e9;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      if (now - last < step - 2) return;
      last = Math.max(last + step, now - step); // fixed steps, so 144 Hz still averages ~60 fps
      this.tick();
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void { cancelAnimationFrame(this.raf); this.raf = 0; }

  dispose(): void {
    this.stop();
    this.disposed = true;
    this.listeners.abort();
    this.sculptor.dispose();
    this.field.dispose();
    this.voice.dispose();
    this.treat?.dispose();
    for (const l of this.cache.values()) this.disposeLive(l);
    this.cache.clear();
    this.resizeObs.disconnect();
    if (this.trans) this.endTransition();
    if (this.live) this.disposeLive(this.live);
    for (const m of this.pinned.values()) m.dispose();
    this.pinned.clear();
    this.rt.dispose(); this.rtPrev.dispose(); this.rtMask.dispose(); this.rtPrevMask.dispose(); this.maskMat.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  photograph(pose: Pose, angle: number): HTMLCanvasElement {
    const l = this.live;
    if (!l) throw new Error('Missing monster');
    return withPose(l.rig, pose, angle, () => {
      this.useLive(l);
      l.fx.update(0, this.time, {camera: this.camera, pointer: null});
      return this.capture();
    });
  }

  /** A copy of the current pixel frame at native low resolution (for cards). */
  capture(redraw = true): HTMLCanvasElement {
    if (this.treat?.group.visible) {
      this.treat.group.visible = false;
      try { this.render(); } finally { this.treat.group.visible = true; }
    } else if (redraw) this.render();
    const c = document.createElement('canvas');
    c.dataset.center = String(this.focus()?.y ?? 0.5);
    c.width = this.canvas.width; c.height = this.canvas.height;
    c.getContext('2d')!.drawImage(this.canvas, 0, 0);
    return c;
  }

  /** Crop a transparent pack portrait using the existing low-res silhouette pass. */
  cutout(): string {
    const sprite = this.capture();
    const { width: w, height: h } = sprite;
    const ctx = sprite.getContext('2d')!;
    const pixels = ctx.getImageData(0, 0, w, h);
    const mask = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(this.rtMask, 0, 0, w, h, mask);
    let left = w, right = -1, top = h, bottom = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!mask[((h - 1 - y) * w + x) * 4]) {
        pixels.data[(y * w + x) * 4 + 3] = 0;
        continue;
      }
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    if (right < 0) return sprite.toDataURL();
    sprite.width = right - left + 1; sprite.height = bottom - top + 1;
    ctx.putImageData(pixels, -left, -top);
    return sprite.toDataURL();
  }

  get transitioning(): boolean { return !!this.trans; }

  /** Keep the monster clear of UI overlapping the top and bottom of the stage (CSS pixels). */
  setInsets(top: number, bottom: number): void {
    const t = Math.max(0, Math.round(top)), b = Math.max(0, Math.round(bottom));
    if (t === this.inset.top && b === this.inset.bottom) return;
    this.inset = { top: t, bottom: b };
    for (const l of [this.live, this.trans?.old]) if (l) this.frame(l);
  }

  /**
   * Where the live monster is on screen, as fractions of the stage (0,0 top-left): its middle, the top of its
   * head and its feet, plus its height as a fraction of the stage height. Reveal effects anchor to these.
   */
  focus(): { x: number; y: number; head: number; feet: number; size: number } | null {
    const l = this.live;
    if (!l) return null;
    this.camera.position.copy(l.cam.pos); this.camera.quaternion.copy(l.cam.quat); this.camera.updateMatrixWorld();
    const at = (y: number) => this.centre.set(0, y, 0).project(this.camera);
    const mid = at(l.rig.height * 0.5), x = mid.x * 0.5 + 0.5, y = 0.5 - mid.y * 0.5;
    const head = 0.5 - at(l.rig.height).y * 0.5, feet = 0.5 - at(0).y * 0.5;
    return { x, y, head, feet, size: feet - head };
  }

  /** Review hook: pause the running transition and jump it to progress p (0..1). */
  seekTransition(p: number): boolean {
    const tr = this.trans;
    if (!tr) return false;
    this.hold = true;
    this.stepTransition(tr, Math.max(0, p * tr.dur - tr.t));
    this.render();
    return true;
  }

  hold = false;

  poke(): void { if (!this.trans && !this.treat?.group.visible) { this.live?.life.poke(); this.onPoke?.(); } }

  feed(): boolean {
    if (this.disposed || !this.live || this.trans || this.treat?.group.visible) return false;
    if (!this.treat) {
      this.treat = new Treat(this.reduced, MASK_LAYER);
      this.scene.add(this.treat.group);
    }
    this.treat.start();
    this.onFeeding?.(true);
    return true;
  }

  private finishFeeding() {
    if (!this.treat?.group.visible) return;
    this.treat.group.visible = false;
    this.onFeeding?.(false);
  }

  // ───────────────────────── transitions ─────────────────────────

  private setupTransition(tr: Transition): void {
    const g = this.live!.genome;
    (this.post.uniforms.tEdge.value as THREE.Color).set(g.fxTint);
    const h = this.live!.rig.height;
    if (tr.kind === 'arrival') {
      // Both actors share the incoming stage, so only one colour and mask pass runs per frame.
      this.live!.group.add(tr.old.rig.root);
    }
    if (tr.kind === 'poof' || tr.kind === 'ground') {
      const n = tr.kind === 'poof' ? 11 : 7;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: i % 3 ? '#d8d4e0' : '#a8a2b8' }));
        const y = tr.kind === 'poof' ? h * (0.25 + 0.55 * ((i * 0.618) % 1)) : 0.05;
        const rad = tr.kind === 'poof' ? 0.35 + (i % 3) * 0.12 : 0.45;
        puff.position.set(Math.sin(a) * rad, y, Math.cos(a) * rad * 0.6 + 0.2);
        puff.userData.size = tr.kind === 'poof' ? 0.28 + (i % 4) * 0.06 : 0.14;
        puff.scale.setScalar(0.001);
        tr.props.add(puff);
      }
    }
    if (tr.kind === 'portal') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 6, 36), new THREE.MeshBasicMaterial({ color: g.fxTint }));
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.72, 36), new THREE.MeshBasicMaterial({ color: '#120a24', transparent: true, opacity: 0.85, depthWrite: false }));
      ring.position.set(0, h * 0.5, 0.35); inner.position.copy(ring.position);
      ring.scale.setScalar(0.001); inner.scale.setScalar(0.001);
      tr.props.add(inner, ring);
    }
    if (tr.kind === 'ground') this.live!.rig.root.position.y = -h * 1.3;
    if (tr.kind === 'portal') this.live!.rig.root.scale.setScalar(0.001);
  }

  private stepTransition(tr: Transition, dt: number): void {
    tr.t += dt;
    const p = Math.min(1, tr.t / tr.dur);
    const oldR = tr.old.rig, newR = this.live!.rig;
    switch (tr.kind) {
      case 'arrival': {
        const dir = tr.direction ?? 1;
        const h = newR.height;
        const depart = Math.min(1, p / 0.64);
        const enter = 1 - (1 - p) ** 3;
        const stride = Math.max(h * 1.5, this.camera.aspect * this.live!.cam.pos.z * 0.68);
        oldR.root.scale.setScalar(h / oldR.height * (1 - depart * 0.65));
        oldR.root.position.x = dir * stride * depart ** 2;
        oldR.root.rotation.y = REST_YAW + dir * depart * 2.2;
        oldR.root.visible = depart < 1;
        newR.root.position.x = -dir * stride * (1 - enter);
        newR.root.rotation.y = REST_YAW - dir * (1 - enter) * 1.6;
        const mood = this.live!.genome.temperament;
        const lift = mood === 'playful' ? 0.19 : mood === 'lazy' ? 0.025 : 0.09;
        newR.root.position.y = h * lift * Math.sin(Math.PI * Math.min(1, p / 0.86));
        break;
      }
      case 'poof':
        for (const c of tr.props.children) { c.scale.setScalar(Math.max(0.001, bump(p) * 1.25 * c.userData.size)); c.rotation.y += dt * 2; }
        break;
      case 'ground': {
        oldR.root.position.y = -ease(Math.min(1, p / 0.45)) * oldR.height * 1.3;
        oldR.root.rotation.z = Math.sin(tr.t * 40) * 0.04 * (p < 0.45 ? 1 : 0);
        const q = Math.max(0, (p - 0.5) / 0.5);
        newR.root.position.y = -newR.height * 1.3 * (1 - backOut(q));
        for (const c of tr.props.children) c.scale.setScalar(Math.max(0.001, (bump(p / 0.45) + bump((p - 0.5) / 0.5)) * c.userData.size));
        break;
      }
      case 'portal': {
        const a = Math.min(1, p / 0.5), b = Math.max(0, (p - 0.5) / 0.5);
        oldR.root.scale.setScalar(Math.max(0.001, 1 - ease(a)));
        oldR.root.rotation.y += dt * 18 * a;
        newR.root.scale.setScalar(Math.max(0.001, backOut(b)));
        this.yaw = REST_YAW - (1 - ease(b)) * 9;
        for (const c of tr.props.children) c.scale.setScalar(Math.max(0.001, Math.min(1, bump(p) * 1.6)));
        tr.props.children[1].rotation.z += dt * 6;
        break;
      }
    }
    if (!tr.swapped && p >= (tr.kind === 'arrival' ? 0.86 : 0.5)) { tr.swapped = true; if (tr.dur > 0.4) this.live!.life.pop(); }
    this.post.uniforms.tP.value = p;
    if (p >= 1) this.endTransition();
  }

  private endTransition(): void {
    const tr = this.trans;
    if (!tr) return;
    this.trans = null;
    this.hold = false;
    const root = tr.old.rig.root;
    tr.old.group.add(root);
    root.visible = true;
    root.position.set(0, 0, 0);
    root.rotation.set(0, REST_YAW, 0);
    root.scale.setScalar(1);
    this.retire(tr.old);
    tr.done?.();
    this.scene.remove(tr.props);
    tr.props.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    if (this.live) { this.live.rig.root.position.set(0, 0, 0); this.live.rig.root.scale.setScalar(1); }
    this.post.uniforms.tMode.value = 0;
  }

  /** Claims a material whose compiled program is not pinned yet (three.js deletes a program once no live material uses it). */
  private pin = (m: THREE.Material): boolean => {
    const prog = (this.renderer.properties.get(m) as { currentProgram?: { cacheKey: string } }).currentProgram;
    if (!prog || this.pinned.has(prog.cacheKey)) return false;
    this.pinned.set(prog.cacheKey, m);
    return true;
  };

  private disposeLive(l: Live): void {
    l.fx.dispose(this.pin);
    l.relief.dispose();
    this.scene.remove(l.group);
    l.group.traverse(n => {
      const mesh = n as THREE.Mesh;
      if (mesh.geometry && !n.userData.fxShell) mesh.geometry.dispose();
      if (n instanceof THREE.InstancedMesh) n.dispose();
      if (mesh.material instanceof THREE.ShaderMaterial || mesh.material instanceof THREE.PointsMaterial)
        mesh.material.dispose();
    });
  }

  // ───────────────────────── loop & rendering ─────────────────────────

  private tick(): void {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    if (!this.dragging) {
      this.yawV += (-(this.yaw - REST_YAW) * 14 - this.yawV * 5.5) * dt;
      this.yaw += this.yawV * dt;
    }
    const pointer = this.time - this.pointerSeen < 2.5 ? this.pointer : null;
    const lives = this.trans ? [this.trans.old, this.live!] : this.live ? [this.live] : [];
    for (const l of lives) {
      if (l === this.live) l.rig.root.rotation.y = this.yaw;
      const treat = this.treat?.group.visible && l === this.live ? this.treat : null;
      if (treat) treat.time += dt;
      l.life.update(dt, l === this.live ? pointer : null, treat?.time);
      if (treat?.update(l.rig, dt)) this.finishFeeding();
      for (const u of [l.diorama, l.sky, l.aura]) u.update(dt, this.time);
      this.useLive(l);
      l.fx.update(dt, this.time, { camera: this.camera, pointer: l === this.live && pointer ? this.pointerNdc : null });
    }
    if (this.trans && !this.hold) this.stepTransition(this.trans, dt);
    this.render();
  }

  /** Camera pose that keeps every monster near the same on-screen pixel height. */
  private frame(l: Live): void {
    const h = l.rig.height;
    const targetPx = this.opts.pixelTarget ?? 112;
    // Shares of the view hidden under UI at the top and bottom: shrink the monster to fit the clear band between
    // them, then centre it in that band.
    const H = Math.max(1, this.container.clientHeight);
    let top = this.inset.top / H, bottom = this.inset.bottom / H;
    const over = top + bottom - 0.75;
    if (over > 0) { top -= over * (top / (top + bottom)); bottom -= over * (bottom / (top + bottom)); }
    const clear = 1 - top - bottom;
    const viewH = Math.max(2.3, (h * this.low.y) / targetPx, 3.3 / this.camera.aspect, (h * 1.3) / clear);
    const dist = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    const elev = THREE.MathUtils.degToRad(11);
    const look = new THREE.Vector3(0, h * 0.5 + viewH * (this.opts.interactive === false ? 0.06 : 0.013) - (viewH * (bottom - top)) / 2, 0);
    this.camera.position.set(0, look.y + Math.sin(elev) * dist, Math.cos(elev) * dist);
    this.camera.lookAt(look);
    l.cam.pos.copy(this.camera.position);
    l.cam.quat.copy(this.camera.quaternion);
    l.cam.far = dist + 45;
    // The backdrop rides with the camera so moon and stars are always framed.
    l.sky.screen.position.copy(l.cam.pos);
    l.sky.screen.quaternion.copy(l.cam.quat);
    l.sky.layout(this.camera.aspect);
  }

  private useLive(l: Live): void {
    for (const other of [this.live, this.trans?.old]) if (other) other.group.visible = other === l;
    this.camera.position.copy(l.cam.pos);
    this.camera.quaternion.copy(l.cam.quat);
    this.camera.far = l.cam.far;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.rimLight.color.set(l.aura.rimColor ?? l.sky.moonLight);
    this.rimLight.intensity = l.aura.rimColor ? 2.2 : 1.5;
    this.field.set(MYTHOS[l.genome.mythology], this.time);
    this.keyLight.color.set(l.sky.keyLight);
    this.hemi.color.set(l.sky.hemiSky);
    this.hemi.intensity = 1.15 + l.sky.flash() * 2.5;
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.pixel = Math.max(2, Math.floor(h / 185));
    const lw = Math.ceil(w / this.pixel), lh = Math.ceil(h / this.pixel);
    this.low.set(lw, lh);
    this.renderer.setSize(lw, lh, false);
    this.canvas.style.width = `${lw * this.pixel}px`;
    this.canvas.style.height = `${lh * this.pixel}px`;
    this.rt.setSize(lw, lh);
    if (this.trans) this.trans.snapshot = false;
    this.rtPrev.setSize(lw, lh);
    this.rtMask.setSize(lw, lh);
    this.rtPrevMask.setSize(lw, lh);
    (this.post.uniforms.res.value as THREE.Vector2).set(lw, lh);
    this.camera.aspect = lw / lh;
    for (const l of [this.live, this.trans?.old]) if (l) this.frame(l);
    if (!this.raf) this.render();
  }

  private render(): void {
    this.renderer.setClearColor('#000000', 1);
    const U = this.post.uniforms;
    if (this.trans && this.live) {
      this.useLive(this.trans.old);
      if (!this.trans.snapshot) {
        this.renderPass(this.rtPrev, this.rtPrevMask);
        this.trans.snapshot = this.trans.kind === 'arrival';
      }
      U.cFarPrev.value = this.camera.far;
      (U.hazePrev.value as THREE.Color).set(MYTHOS[this.trans.old.genome.mythology].sky.bottom);
      U.tMode.value = T_MODE[this.trans.kind];
    }
    if (this.live) {
      this.useLive(this.live);
      const c = this.centre.set(0, this.live.rig.height * 0.5, 0).project(this.camera);
      (U.tCenter.value as THREE.Vector2).set(c.x * 0.5 + 0.5, c.y * 0.5 + 0.5);
      U.cFar.value = this.camera.far;
      (U.haze.value as THREE.Color).set(MYTHOS[this.live.genome.mythology].sky.bottom);
    }
    this.renderPass(this.rt, this.rtMask);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCam);
  }

  /** Scene colour + depth, then the monster alone as a white silhouette for the rim and haze. */
  private renderPass(color: THREE.WebGLRenderTarget, mask: THREE.WebGLRenderTarget): void {
    this.renderer.setRenderTarget(color);
    this.renderer.render(this.scene, this.camera);
    this.camera.layers.set(MASK_LAYER);
    this.scene.overrideMaterial = this.maskMat;
    this.renderer.setRenderTarget(mask);
    this.renderer.setClearColor('#000000', 1);
    this.renderer.render(this.scene, this.camera);
    this.scene.overrideMaterial = null;
    this.camera.layers.set(0);
  }

  // ───────────────────────── input ─────────────────────────

  private ndc(e: PointerEvent): THREE.Vector2 {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private bindInput(): void {
    const c = this.canvas;
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.4);
    const track = (e: PointerEvent) => {
      ray.setFromCamera(this.ndc(e), this.camera);
      const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
      if (hit) { this.pointer = hit; this.pointerSeen = this.time; this.pointerNdc.copy(this.ndc(e)); }
    };
    window.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) track(e);
    }, { signal: this.listeners.signal });
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.dragging = true; this.moved = false;
      this.downX = this.lastX = e.clientX; this.downY = e.clientY; this.lastT = performance.now();
      track(e);
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      if (Math.hypot(e.clientX - this.downX, e.clientY - this.downY) > 5) this.moved = true;
      if (this.moved) {
        const now = performance.now();
        const dx = e.clientX - this.lastX;
        this.yaw += dx * 0.012;
        this.yawV = (dx * 0.012) / Math.max(0.008, (now - this.lastT) / 1000);
        this.lastX = e.clientX; this.lastT = now;
      }
    });
    c.addEventListener('pointerup', (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (performance.now() - this.lastT > 80) this.yawV = 0;
      if (!this.moved && this.live) {
        ray.setFromCamera(this.ndc(e), this.camera);
        if (ray.intersectObject(this.live.rig.root, true).length) this.poke();
      }
    });
    c.addEventListener('pointercancel', () => { this.dragging = false; });
    c.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { this.yawV -= 4; e.preventDefault(); }
      if (e.key === 'ArrowRight') { this.yawV += 4; e.preventDefault(); }
      if (e.key === ' ' || e.key === 'Enter') { this.poke(); e.preventDefault(); }
    });
  }
}

const REST_YAW = -0.19;
const MASK_LAYER = 1;

/** Summons use a different transition every time. */
export function randomTransition(not?: TransitionKind): TransitionKind {
  const pool = TRANSITIONS.filter((k) => k !== not);
  return pool[Math.floor(Math.random() * pool.length)];
}
