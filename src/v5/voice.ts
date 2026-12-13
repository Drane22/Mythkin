import type { SoundCue } from './animate';
import type { Genome, Temperament } from './types';

/**
 * Creature gibberish. Each sound is built from syllables: a buzzy glottal source run through three formant
 * band-passes (the vowel), with throat rasp (amplitude flutter), vibrato, a breathy noise layer and optional
 * consonant clicks. Everything feeds a soft distortion bus for growls, a small night-air reverb and a compressor.
 * Muted until the user turns sound on, which also satisfies browser autoplay rules.
 */
type Vowel = 'a' | 'e' | 'i' | 'o' | 'u';
const FORMANTS: Record<Vowel, [number, number, number]> = {
  a: [800, 1180, 2900], e: [430, 1950, 2700], i: [300, 2350, 3050], o: [470, 820, 2800], u: [330, 700, 2500],
};
const VOWELS: Vowel[] = ['a', 'e', 'i', 'o', 'u'];
const FORMANT_GAIN = [1, 0.55, 0.22];

interface Profile {
  f0: number;        // speaking pitch
  fs: number;        // formant scale: small creatures have small throats
  rasp: number;      // 0 clean … 1 gravelly
  breath: number;    // noise mix
  tempo: number;     // syllables per second
  wave: OscillatorType;
  vowels: Vowel[];   // the monster's own "accent"
  contour: number;   // pitch drift over a phrase: + rising, − falling
}

interface Syl {
  at: number; dur: number;
  f0: [number, number];
  v: [Vowel, Vowel];
  amp?: number; rasp?: number; breath?: number;
  click?: boolean; dirt?: boolean;
}

const TEMPER: Record<Temperament, { tempo: number; pitch: number; contour: number; breath: number }> = {
  jittery: { tempo: 9, pitch: 1.2, contour: 0.25, breath: 0.1 },
  lazy: { tempo: 3.6, pitch: 0.88, contour: -0.2, breath: 0.35 },
  curious: { tempo: 6, pitch: 1.05, contour: 0.35, breath: 0.12 },
  grumpy: { tempo: 4.5, pitch: 0.78, contour: -0.3, breath: 0.25 },
  playful: { tempo: 7.5, pitch: 1.12, contour: 0.1, breath: 0.12 },
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

export function voiceProfile(g: Genome): Profile {
  const T = TEMPER[g.temperament];
  // Bigger head and body → lower pitch and darker formants.
  const size = g.head.size * 1.4 + g.body.w * 0.8 + (g.legs.style === 'quad' ? 0.15 : 0);
  const sizeK = Math.max(0.55, Math.min(1.5, 1.35 - (size - 0.9) * 0.9));
  const h = hash(g.seed);
  const vowels = [VOWELS[h % 5], VOWELS[(h >>> 3) % 5], VOWELS[(h >>> 7) % 5]];
  const forbidden = g.rarity === 'FORBIDDEN';
  return {
    f0: Math.max(70, Math.min(620, g.voice.base * 0.75 * T.pitch * sizeK * (forbidden ? 0.6 : 1))),
    fs: Math.max(0.85, Math.min(1.9, sizeK * 1.15)),
    rasp: Math.min(1, g.voice.rasp * 0.7 + (g.temperament === 'grumpy' ? 0.25 : 0) + (forbidden ? 0.3 : 0)),
    breath: T.breath,
    tempo: T.tempo,
    wave: g.voice.wave === 'sine' ? 'triangle' : g.voice.wave,
    vowels,
    contour: T.contour,
  };
}

export class Voice {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private dirt: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private p: Profile | null = null;
  private busyUntil = 0;
  muted = true;

  constructor(g: Genome | null) { if (g) this.setGenome(g); }

  setGenome(g: Genome): void { this.p = voiceProfile(g); }

  enable(on: boolean): void {
    this.muted = !on;
    if (on && !this.ctx) this.init();
    if (on) void this.ctx?.resume();
  }

  private init(): void {
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    const master = c.createGain();
    master.gain.value = 0.8;
    comp.connect(master).connect(c.destination);

    // Night-air reverb: a short decaying noise impulse, low-passed so it sounds like open space, not a hall.
    const len = Math.floor(c.sampleRate * 1.4);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.35; d[i] = lp * (1 - i / len) ** 3.2; }
    }
    const verb = c.createConvolver();
    verb.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.32;
    verb.connect(wet).connect(comp);

    this.bus = c.createGain();
    this.bus.connect(comp);
    this.bus.connect(verb);

    // Growl bus: soft-clip waveshaper.
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 4) * 0.8; }
    shaper.curve = curve;
    shaper.oversample = '2x';
    this.dirt = c.createGain();
    this.dirt.connect(shaper).connect(this.bus);

    const nl = c.sampleRate;
    this.noise = c.createBuffer(1, nl, nl);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nl; i++) nd[i] = Math.random() * 2 - 1;
  }

  play(cue: SoundCue): void {
    if (this.muted || !this.ctx || !this.p) return;
    const now = this.ctx.currentTime;
    // Ambient chatter never talks over itself; reactions always cut through.
    const ambient = cue === 'babble' || cue === 'chirp' || cue === 'chitter' || cue === 'hop' || cue === 'slurp';
    if (ambient && now < this.busyUntil) return;
    const syl = this.phrase(cue);
    let end = 0;
    for (const s of syl) { this.syllable(now + 0.01 + s.at, s); end = Math.max(end, s.at + s.dur); }
    if (cue === 'slurp') this.slurp(now + 0.01);
    this.busyUntil = now + end + 0.15;
  }

  /** Reveal sting for rarer monsters: a bell arpeggio that grows with the tier, darker for Forbidden. */
  sting(tier: number, forbidden = false): void {
    if (this.muted || !this.ctx || tier < 2) return;
    const c = this.ctx, t0 = c.currentTime + 0.02;
    const root = forbidden ? 196 : 392;
    const steps = forbidden ? [0, 1, 6, 7, 12, 13] : [0, 4, 7, 12, 16, 19, 24];
    const n = Math.min(steps.length, 2 + tier);
    for (let i = 0; i < n; i++) {
      const at = t0 + i * (forbidden ? 0.11 : 0.075);
      const f = root * 2 ** (steps[i] / 12);
      for (const [mult, gain] of [[1, 0.16], [2.76, 0.05], [5.4, 0.025]] as const) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = forbidden ? 'triangle' : 'sine';
        o.frequency.value = f * mult;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(gain, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9 + tier * 0.1);
        o.connect(g).connect(forbidden ? this.dirt! : this.bus!);
        o.start(at); o.stop(at + 1.2 + tier * 0.1);
      }
    }
  }

  /** Turn a cue into a list of syllables in this monster's voice. */
  private phrase(cue: SoundCue): Syl[] {
    const p = this.p!;
    const f = p.f0, gap = 1 / p.tempo;
    const v = () => pick(p.vowels);
    const out: Syl[] = [];
    switch (cue) {
      case 'babble': {
        const n = 2 + Math.floor(Math.random() * 4);
        let t = 0;
        for (let i = 0; i < n; i++) {
          const k = i / Math.max(1, n - 1);
          const pitch = f * (1 + p.contour * (k - 0.3) + rnd(-0.12, 0.12));
          const dur = gap * rnd(0.6, i === n - 1 ? 1.6 : 1.05);
          out.push({ at: t, dur, f0: [pitch, pitch * (i === n - 1 ? 1 + p.contour * 0.6 : rnd(0.92, 1.08))], v: [v(), v()], click: Math.random() < 0.55, amp: 0.8 });
          t += dur + gap * rnd(0.05, 0.35);
        }
        break;
      }
      case 'chirp':
        out.push({ at: 0, dur: 0.08, f0: [f * 1.7, f * 2.4], v: ['i', 'i'], amp: 0.55 });
        if (Math.random() < 0.6) out.push({ at: 0.11, dur: 0.1, f0: [f * 1.9, f * 2.7], v: ['e', 'i'], amp: 0.5 });
        break;
      case 'squeak':
        out.push({ at: 0, dur: 0.16, f0: [f * 1.5, f * 3.1], v: [v(), 'i'], amp: 1, click: true });
        break;
      case 'giggle': {
        const n = 4 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          const pitch = f * (1.6 - i * 0.07) * rnd(0.97, 1.05);
          out.push({ at: i * 0.085, dur: 0.065, f0: [pitch * 1.05, pitch], v: [pick(['e', 'i', 'a'] as Vowel[]), 'e'], amp: 0.75, breath: 0.5 });
        }
        break;
      }
      case 'chitter': {
        const n = 7 + Math.floor(Math.random() * 6);
        for (let i = 0; i < n; i++) out.push({ at: i * 0.045, dur: 0.028, f0: [f * 2.2, f * 2.5], v: ['i', 'e'], amp: 0.4, click: true, rasp: 0 });
        break;
      }
      case 'growl':
        out.push({ at: 0, dur: 0.75, f0: [f * 0.42, f * 0.34], v: ['o', 'a'], amp: 1.1, rasp: 1, dirt: true, breath: 0.4 });
        break;
      case 'grunt':
        out.push({ at: 0, dur: 0.17, f0: [f * 0.62, f * 0.48], v: ['u', 'o'], amp: 0.95, rasp: Math.max(0.5, p.rasp), dirt: true, breath: 0.5, click: true });
        break;
      case 'yawn':
        out.push({ at: 0, dur: 1.15, f0: [f * 0.95, f * 0.55], v: ['a', 'u'], amp: 0.7, breath: 0.7 });
        break;
      case 'slurp':
        out.push({ at: 0.12, dur: 0.12, f0: [f * 0.9, f * 1.4], v: ['u', 'u'], amp: 0.45 });
        break;
      case 'hop':
        out.push({ at: 0, dur: 0.07, f0: [f * 1.1, f * 1.7], v: ['u', 'o'], amp: 0.45 });
        break;
    }
    return out;
  }

  private syllable(t0: number, s: Syl): void {
    const c = this.ctx!, p = this.p!;
    const dur = s.dur, amp = (s.amp ?? 1) * 0.32;
    const rasp = s.rasp ?? p.rasp;
    const breath = Math.min(1, p.breath + (s.breath ?? 0));

    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(amp, t0 + Math.min(0.025, dur * 0.3));
    env.gain.setValueAtTime(amp, t0 + dur * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    env.connect(s.dirt ? this.dirt! : this.bus!);

    // Throat rasp: fast amplitude flutter on top of the envelope.
    const flutter = c.createGain();
    flutter.gain.value = 1 - rasp * 0.55;
    flutter.connect(env);
    const ampLfo = c.createOscillator();
    ampLfo.frequency.value = 28 + rasp * 45 + Math.random() * 10;
    const ampDepth = c.createGain();
    ampDepth.gain.value = rasp * 0.55;
    ampLfo.connect(ampDepth).connect(flutter.gain);

    // Glottal source: the monster's wave plus a sawtooth for harmonics the formants can shape.
    const src = c.createGain();
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = p.wave;
    o2.detune.value = rnd(-12, 12);
    const g1 = c.createGain(), g2 = c.createGain();
    g1.gain.value = 0.6; g2.gain.value = 0.5;
    o1.connect(g1).connect(src); o2.connect(g2).connect(src);
    for (const o of [o1, o2]) {
      o.frequency.setValueAtTime(s.f0[0], t0);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, s.f0[1]), t0 + dur);
    }
    const vib = c.createOscillator(), vibDepth = c.createGain();
    vib.frequency.value = rnd(4.5, 7);
    vibDepth.gain.value = 18 + rasp * 30;
    vib.connect(vibDepth);
    vibDepth.connect(o1.detune); vibDepth.connect(o2.detune);

    // Vowel: three resonances gliding from the first vowel to the second.
    const [va, vb] = s.v;
    for (let k = 0; k < 3; k++) {
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = k === 0 ? 7 : 10;
      bp.frequency.setValueAtTime(FORMANTS[va][k] * p.fs, t0);
      bp.frequency.linearRampToValueAtTime(FORMANTS[vb][k] * p.fs, t0 + dur * 0.9);
      const fg = c.createGain();
      fg.gain.value = FORMANT_GAIN[k] * 2.2;
      src.connect(bp).connect(fg).connect(flutter);
    }

    // Breath: noise through the second formant, so whispers still sound like the vowel.
    if (breath > 0.02) {
      const n = c.createBufferSource();
      n.buffer = this.noise;
      n.playbackRate.value = rnd(0.8, 1.2);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = 1.5;
      bp.frequency.value = FORMANTS[vb][1] * p.fs;
      const ng = c.createGain();
      ng.gain.value = breath * 0.5;
      n.connect(bp).connect(ng).connect(env);
      n.start(t0, Math.random() * 0.5, dur + 0.05);
    }

    // Consonant: a tiny filtered click in front of the vowel ("k", "t", "p").
    if (s.click) {
      const n = c.createBufferSource();
      n.buffer = this.noise;
      const hp = c.createBiquadFilter();
      hp.type = 'bandpass'; hp.Q.value = 0.9;
      hp.frequency.value = rnd(1800, 4200) * p.fs;
      const cg = c.createGain();
      cg.gain.setValueAtTime(amp * 0.9, t0);
      cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.022);
      n.connect(hp).connect(cg).connect(this.bus!);
      n.start(t0, Math.random() * 0.5, 0.03);
    }

    const stop = t0 + dur + 0.05;
    for (const o of [o1, o2, ampLfo, vib]) { o.start(t0); o.stop(stop); }
  }

  /** Wet slurp: a resonant noise sweep before the little "uup". */
  private slurp(t0: number): void {
    const c = this.ctx!;
    const n = c.createBufferSource();
    n.buffer = this.noise;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 9;
    bp.frequency.setValueAtTime(500 * this.p!.fs, t0);
    bp.frequency.exponentialRampToValueAtTime(2600 * this.p!.fs, t0 + 0.16);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    n.connect(bp).connect(g).connect(this.bus!);
    n.start(t0, 0, 0.2);
  }
}
