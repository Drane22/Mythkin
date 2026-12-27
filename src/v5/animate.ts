import * as THREE from 'three';
import type { Rig } from './rig';
import type { Genome, Temperament } from './types';

type Fidget = 'shiver' | 'lookAround' | 'tailSwish' | 'hop' | 'tongue' | 'scratch' | 'wingFlap' | 'yawn' | 'sway' | 'tilt' | 'wave' | 'huff';
type Reaction = 'shock' | 'giggle' | 'angry' | 'grunt';
export type SoundCue = 'squeak' | 'giggle' | 'growl' | 'grunt' | 'chirp' | 'yawn' | 'hop' | 'babble' | 'chitter' | 'slurp';
export const SOUND_CUES: SoundCue[] = ['babble', 'chirp', 'giggle', 'squeak', 'chitter', 'growl', 'grunt', 'yawn', 'slurp', 'hop'];

const FIDGETS: Record<Temperament, Partial<Record<Fidget, number>>> = {
  jittery: { shiver: 3, lookAround: 3, tailSwish: 2, hop: 2, tongue: 2, scratch: 1, wingFlap: 2 },
  lazy: { yawn: 3, sway: 3, scratch: 2, tongue: 1, lookAround: 1 },
  curious: { lookAround: 4, tilt: 3, hop: 1, tongue: 1, wave: 2, tailSwish: 1 },
  grumpy: { huff: 3, scratch: 2, sway: 1, tailSwish: 2, shiver: 1 },
  playful: { hop: 3, wave: 3, tongue: 3, tailSwish: 2, wingFlap: 2, sway: 1 },
};
const DURATION: Record<Fidget, number> = { shiver: 1.1, lookAround: 2.6, tailSwish: 1.8, hop: 0.9, tongue: 1.2, scratch: 1.6, wingFlap: 1.3, yawn: 2.2, sway: 2.4, tilt: 1.8, wave: 1.8, huff: 1.0 };
const GAP: Record<Temperament, [number, number]> = { jittery: [1.5, 3.5], lazy: [5, 9], curious: [2.5, 5], grumpy: [3.5, 7], playful: [2, 4] };
const REACT: Record<Temperament, Reaction[]> = { jittery: ['shock', 'shock', 'giggle'], lazy: ['grunt', 'grunt', 'giggle'], curious: ['shock', 'giggle'], grumpy: ['angry', 'angry', 'grunt'], playful: ['giggle', 'giggle', 'shock'] };

const bump = (t: number) => (t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) ** 0.7);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

/** Runtime life for one monster. Uses Math.random: motion is alive, not part of identity. */
export class Life {
  private t = 0;
  private squash = { x: 0, v: 0 };
  private hop = { y: 0, v: 0, air: false };
  private headYaw = 0; private headPitch = 0;
  private eyeYaw = 0; private eyePitch = 0;
  private gazeGoal = new THREE.Vector3(0, 1.3, 4);
  private nextGaze = 1;
  private blinkAt = 2; private blinkT = -1; private doubleBlink = false;
  private fidget: { kind: Fidget; t: number } | null = null;
  private nextFidget: number;
  private reaction: { kind: Reaction; t: number } | null = null;
  private mouth = 1;
  private eyeScale = 1;
  private breath: number;
  private tongueExtend = 0;
  private side: 1 | -1 = 1;
  private available: Partial<Record<Fidget, number>>;

  constructor(private rig: Rig, private g: Genome, private reduced: boolean, private onSound: (c: SoundCue) => void) {
    this.breath = (g.temperament === 'lazy' ? 1.4 : g.temperament === 'jittery' ? 2.6 : 2) * (0.9 + Math.random() * 0.2);
    this.nextFidget = 1.5 + Math.random() * 2;
    const a = { ...FIDGETS[g.temperament] };
    if (rig.tail.length === 0 && rig.tentacles.length === 0) delete a.tailSwish;
    if (rig.wings.length === 0) delete a.wingFlap;
    if (rig.arms.length === 0) { delete a.scratch; delete a.wave; }
    if (rig.hover) delete a.hop;
    this.available = a;
  }

  poke(): void {
    this.squash.v += 4.5;
    const opts = REACT[this.g.temperament];
    const kind = Math.random() < 0.7 ? opts[Math.floor(Math.random() * opts.length)] : (['shock', 'giggle', 'angry', 'grunt'] as Reaction[])[Math.floor(Math.random() * 4)];
    this.reaction = { kind, t: 0 };
    this.fidget = null;
    if (kind === 'shock' && !this.reduced && !this.rig.hover) this.jump(1.6);
    for (const d of this.rig.dangles) { d.vx += (Math.random() - 0.5) * 14; d.vz += (Math.random() - 0.5) * 14; }
    this.onSound(kind === 'shock' ? 'squeak' : kind === 'giggle' ? 'giggle' : kind === 'angry' ? 'growl' : 'grunt');
  }

  /** Arrival bounce used when a transition swaps this monster in. */
  pop(): void {
    const mood = this.g.temperament;
    this.squash.v -= mood === 'grumpy' ? 7 : mood === 'lazy' ? 2 : 5;
    if (!this.reduced && !this.rig.hover) this.jump(mood === 'playful' ? 1.65 : mood === 'lazy' ? 0.4 : 1.1);
    for (const d of this.rig.dangles) { d.vx += (Math.random() - 0.5) * 10; d.vz += (Math.random() - 0.5) * 10; }
    this.onSound(this.g.temperament === 'grumpy' ? 'grunt' : 'babble');
  }

  private jump(v: number) { if (!this.hop.air) { this.hop.v = v; this.hop.air = true; this.squash.v -= 2.5; } }

  private pickFidget(): Fidget | null {
    const entries = Object.entries(this.available) as [Fidget, number][];
    if (!entries.length) return null;
    let r = Math.random() * entries.reduce((s, [, w]) => s + w, 0);
    for (const [k, w] of entries) { r -= w; if (r <= 0) return k; }
    return entries[0][0];
  }

  update(dt: number, pointer: THREE.Vector3 | null, bite?: number): void {
    dt = Math.min(dt, 1 / 20);
    this.t += dt;
    const { rig, g } = this;
    const t = this.t;
    const calm = this.reduced ? 0.35 : 1;

    // Follow the toss, snap the jaw shut, then chew and celebrate in character.
    let catchApple = 0, delight = 0, chew = 0;
    if (bite !== undefined) {
      this.fidget = this.reaction = null;
      this.nextFidget = t + 1;
      if (bite >= 0 && bite < dt) {
        this.onSound('slurp');
        if (!this.reduced) this.squash.v += 3.8;
      }
      if (!this.reduced) {
        catchApple = bump((bite + 0.52) / 0.58);
        delight = bump(bite / 1.06);
        chew = Math.sin(bite * 26) * bump(bite / 0.6);
        if (bite >= 0.52 && bite < 0.52 + dt) {
          const eager = g.temperament === 'playful' || g.temperament === 'jittery';
          if (eager && !rig.hover) this.jump(1.55);
          this.onSound(eager ? 'giggle' : g.temperament === 'grumpy' ? 'grunt' : 'chirp');
        }
      }
    }

    // ── schedule fidgets
    if (!this.reduced && !this.fidget && !this.reaction && t > this.nextFidget) {
      const kind = this.pickFidget();
      if (kind) {
        this.fidget = { kind, t: 0 };
        this.side = Math.random() < 0.5 ? 1 : -1;
        if (kind === 'hop') { this.jump(1.9); this.onSound('hop'); }
        if (kind === 'yawn') this.onSound('yawn');
        if (kind === 'huff') this.onSound('grunt');
        if (kind === 'tongue') this.onSound('slurp');
        if (kind === 'wave') this.onSound('babble');
        if (kind === 'shiver') this.onSound('chitter');
        if (kind === 'tilt' || kind === 'wingFlap') this.onSound('chirp');
        if (kind === 'lookAround' && Math.random() < 0.4) this.onSound('babble');
      }
    }
    let F: Fidget | null = null, fe = 0, ft = 0;
    if (this.fidget) {
      this.fidget.t += dt;
      ft = this.fidget.t;
      const d = DURATION[this.fidget.kind];
      if (ft >= d) {
        this.fidget = null;
        const [a, b] = GAP[g.temperament];
        this.nextFidget = t + a + Math.random() * (b - a);
      } else { F = this.fidget.kind; fe = bump(ft / d); }
    }
    let R: Reaction | null = null, re = 0, rt = 0;
    if (this.reaction) {
      this.reaction.t += dt;
      rt = this.reaction.t;
      if (rt > 1.1) this.reaction = null; else { R = this.reaction.kind; re = bump(rt / 1.1); }
    }

    // ── body: squash spring, hop, breathing, sway
    this.squash.v += (-200 * this.squash.x - 11 * this.squash.v) * dt;
    this.squash.x += this.squash.v * dt;
    if (this.hop.air) {
      this.hop.v -= 9.8 * dt;
      this.hop.y += this.hop.v * dt;
      if (this.hop.y <= 0) { this.hop.y = 0; this.hop.air = false; this.squash.v += 2.8 * Math.min(1.5, -this.hop.v / 2); this.hop.v = 0; }
    }
    const sq = clamp(this.squash.x, -0.25, 0.3);
    rig.body.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    const breathe = Math.sin(t * this.breath) * calm;
    rig.torso.scale.set(1 - breathe * 0.012, 1 + breathe * 0.028, 1 - breathe * 0.012);
    let hover = rig.hover ? 0.06 * Math.sin(t * 1.7) * calm + 0.02 : 0;
    rig.hips.position.y = this.hop.y + hover;
    const air = this.hop.y + hover;
    rig.shadow.scale.setScalar(Math.max(g.body.w * 1.5, 0.45) * (1 - clamp(air, 0, 0.8) * 0.5));

    let sway = Math.sin(t * 0.7) * 0.025 * calm;
    if (F === 'sway') sway += Math.sin(ft * 3) * 0.12 * fe;
    let jitter = 0;
    if (F === 'shiver' || R === 'angry') jitter = (Math.random() - 0.5) * 0.03 * (F === 'shiver' ? fe : re);
    rig.torso.rotation.z = sway;
    rig.torso.position.x = jitter;
    rig.torso.rotation.x = (F === 'yawn' ? -0.1 * fe : 0) + (R === 'grunt' ? 0.08 * re : 0);

    // ── gaze target
    if (bite !== undefined && !this.reduced) {
      const p = clamp(1 + bite / 0.7, 0, 1);
      this.gazeGoal.set((p - 1) * rig.height, (0.64 + 0.43 * Math.sin(p * Math.PI)) * rig.height, 1.5);
    }
    else if (pointer) this.gazeGoal.copy(pointer);
    else if (t > this.nextGaze || F === 'lookAround') {
      const fast = F === 'lookAround';
      if (t > this.nextGaze) {
        this.gazeGoal.set((Math.random() - 0.5) * (fast ? 5 : 2.5), 0.6 + Math.random() * 1.6, 3 + Math.random() * 1.5);
        this.nextGaze = t + (fast ? 0.5 + Math.random() * 0.4 : 1.5 + Math.random() * 3);
        if (this.reduced) this.gazeGoal.set(0, 1.3, 4);
      }
    }
    rig.neck.updateWorldMatrix(true, false);
    const neckPos = rig.neck.getWorldPosition(tmpV.set(0, 0, 0)).clone();
    const dir = this.gazeGoal.clone().sub(neckPos).applyQuaternion(rig.root.getWorldQuaternion(tmpQ).invert());
    const yaw = Math.atan2(dir.x, dir.z);
    const pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    const headRate = g.temperament === 'lazy' ? 2.5 : g.temperament === 'jittery' ? 9 : 5;
    let hy = clamp(yaw * 0.55, -0.65, 0.65), hp = clamp(pitch * 0.5, -0.3, 0.35);
    if (F === 'tilt') hp += 0.05 * fe;
    this.headYaw = approach(this.headYaw, hy, headRate, dt);
    this.headPitch = approach(this.headPitch, hp, headRate, dt);
    this.eyeYaw = approach(this.eyeYaw, clamp(yaw - this.headYaw, -0.6, 0.6), 18, dt);
    this.eyePitch = approach(this.eyePitch, clamp(pitch - this.headPitch, -0.4, 0.4), 18, dt);
    let shake = R === 'angry' ? Math.sin(rt * 30) * 0.12 * re : 0;
    if (R === 'giggle') shake = Math.sin(rt * 22) * 0.06 * re;
    rig.neck.rotation.set(-this.headPitch + (F === 'yawn' ? -0.25 * fe : 0), this.headYaw + shake, (F === 'tilt' ? this.side * 0.35 * fe : 0) + Math.sin(t * 0.5) * 0.03 * calm);
    rig.neck.rotation.x += chew * 0.1 - catchApple * 0.12;
    rig.neck.rotation.z += delight * (g.temperament === 'lazy' ? 0.32 : 0.17);

    // ── eyes: look, blink, reaction scale
    if (t > this.blinkAt && this.blinkT < 0) { this.blinkT = 0; this.doubleBlink = Math.random() < 0.2; }
    let lid = 1;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const b = this.blinkT;
      lid = b < 0.06 ? 1 - b / 0.06 : b < 0.15 ? (b - 0.06) / 0.09 : 1;
      if (b > 0.15) {
        if (this.doubleBlink) { this.blinkT = 0; this.doubleBlink = false; }
        else { this.blinkT = -1; this.blinkAt = t + 1.8 + Math.random() * 3.5; }
      }
    }
    let eyeTarget = 1 + catchApple * 0.25, squint = 1 - delight * 0.93;
    if (R === 'shock') eyeTarget = 1 + 0.35 * re;
    if (R === 'giggle' || R === 'angry') squint = 1 - 0.6 * re;
    if (R === 'grunt') squint = 1 - 0.45 * re;
    if (F === 'yawn') squint = 1 - 0.85 * fe;
    if (F === 'huff') squint = 1 - 0.4 * fe;
    this.eyeScale = approach(this.eyeScale, eyeTarget, 14, dt);
    for (const e of rig.eyes) {
      e.blink.scale.set(this.eyeScale, this.eyeScale * Math.max(0.06, lid * squint), this.eyeScale);
      e.look.rotation.set(-this.eyePitch * 0.85, this.eyeYaw * 0.85, 0);
    }

    // ── mouth & tongue
    let open = rig.mouth.rest;
    open += catchApple * 1.4 - 0.6 * delight - 0.64 * chew;
    if (R === 'shock') open += 0.8 * re;
    if (R === 'giggle') open += (0.5 + Math.abs(Math.sin(rt * 20)) * 0.4) * re;
    if (R === 'angry') open += 0.9 * re;
    if (R === 'grunt') open -= 0.6 * re;
    if (F === 'yawn') open += 1.1 * fe;
    if (F === 'huff') open += Math.abs(Math.sin(ft * 14)) * 0.6 * fe;
    if (F === 'tongue' && rig.tongue.length === 0) open += Math.abs(Math.sin(ft * 9)) * 0.7 * fe;
    if (F === 'tongue' && rig.tongue.length) open += 0.35 * fe;
    this.mouth = approach(this.mouth, open, 16, dt);
    rig.mouth.setOpen(this.mouth);
    if (rig.tongue.length) {
      this.tongueExtend = approach(this.tongueExtend, F === 'tongue' ? 0.45 * fe : R === 'giggle' ? 0.25 * re : 0, 12, dt);
      rig.tongue[0].scale.setScalar(1 + this.tongueExtend);
      if (F === 'tongue') rig.tongue[0].rotation.z = Math.sin(ft * 14) * 0.25 * fe;
    }

    // ── arms
    for (const a of rig.arms) {
      const swing = Math.sin(t * this.breath + (a.side > 0 ? 0 : 1)) * 0.04 * calm;
      let [rx, ry, rz] = a.rest;
      let ex = a.restElbow;
      const mine = a.side === this.side && a === rig.arms.find((x) => x.side === this.side);
      if (F === 'scratch' && mine) { rx -= 2.3 * fe; rz *= 1 - 0.6 * fe; ex -= 1.3 * fe + Math.sin(ft * 22) * 0.25 * fe; }
      if (F === 'wave' && mine) { rz += a.side * 2.2 * fe; ex -= 0.6 * fe + Math.sin(ft * 12) * 0.5 * fe; }
      if (R === 'shock' || R === 'giggle') { rz += a.side * 0.9 * re; ex -= 0.5 * re; }
      if (R === 'angry') { rx -= 0.6 * re; ex -= 1.2 * re; }
      if (F === 'yawn') { rz += a.side * 0.5 * fe; rx -= 0.3 * fe; }
      rz += a.side * (catchApple * 0.55 + delight * (g.temperament === 'playful' ? 1.9 : 0.7));
      if (this.hop.air) { rz += a.side * 0.6; }
      a.shoulder.rotation.set(rx, ry, rz + swing * a.side);
      a.elbow.rotation.x = ex;
    }

    // ── legs tuck while airborne
    const tuck = clamp(this.hop.y * 3, 0, 1);
    for (const l of rig.legs) { l.hip.rotation.x = -0.35 * tuck; if (l.knee) l.knee.rotation.x = 0.6 * tuck; }

    // ── tail & wings
    let amp = 0.1 * calm, freq = 2.2;
    if (F === 'tailSwish') { amp += 0.35 * fe; freq = 7; }
    if (R === 'giggle' || R === 'shock') { amp += 0.25 * re; freq = 9; }
    if (delight) { amp += 0.38 * delight; freq = 10; }
    rig.tail.forEach((j, i) => {
      const r0 = rig.tailRest[i];
      j.rotation.set(r0.x + Math.sin(t * freq * 0.7 - i * 0.5) * amp * 0.35, r0.y, r0.z + Math.sin(t * freq - i * 0.55) * amp);
    });
    let tamp = calm;
    if (F === 'tailSwish') tamp += 1.6 * fe;
    if (R) tamp += 1.2 * re;
    for (const tc of rig.tentacles) tc.joints.forEach((j, i) => {
      const r0 = tc.rest[i];
      j.rotation.set(r0.x + Math.sin(t * 1.6 + tc.phase - i * 0.7) * tc.amp * 0.5 * tamp, r0.y, r0.z + Math.sin(t * 2.1 + tc.phase - i * 0.6) * tc.amp * tamp);
    });
    for (const w of rig.wings) {
      const s = w.userData.side as number;
      let flap = Math.sin(t * 2.1) * 0.1 * calm;
      if (F === 'wingFlap') flap += Math.sin(ft * 18) * 0.6 * fe;
      if (R === 'shock') flap += Math.sin(rt * 20) * 0.5 * re;
      flap += Math.sin(t * 20) * 0.5 * delight;
      w.rotation.y = s * (-0.6 + flap);
    }

    // ── secondary motion: dangles react to acceleration and gravity
    rig.root.updateMatrixWorld(true);
    const idt2 = 1 / Math.max(dt * dt, 1e-6);
    for (const d of rig.dangles) {
      const parent = d.node.parent!;
      const p = d.node.getWorldPosition(new THREE.Vector3());
      if (!d.primed) { d.p0.copy(p); d.p1.copy(p); d.primed = true; }
      const acc = p.clone().addScaledVector(d.p0, -2).add(d.p1).multiplyScalar(idt2);
      if (acc.length() > 60) acc.setLength(60);
      d.p1.copy(d.p0); d.p0.copy(p);
      const pq = parent.getWorldQuaternion(tmpQ).invert();
      acc.applyQuaternion(pq);
      const kick = 0.5 * d.gain;
      d.vx += (-d.k * d.x - d.damp * d.vx + acc.z * kick) * dt;
      d.vz += (-d.k * d.z - d.damp * d.vz - acc.x * kick) * dt;
      d.x = clamp(d.x + d.vx * dt, -d.limit, d.limit);
      d.z = clamp(d.z + d.vz * dt, -d.limit, d.limit);
      if (d.mode === 'hang') {
        const gl = DOWN.clone().applyQuaternion(pq);
        d.node.rotation.set(Math.atan2(-gl.z, -gl.y) + d.x, d.rest.y, Math.atan2(gl.x, -gl.y) + d.z);
      } else {
        d.node.rotation.set(d.rest.x + d.x, d.rest.y, d.rest.z + d.z);
      }
      d.node.updateMatrixWorld(true);
    }
  }
}
