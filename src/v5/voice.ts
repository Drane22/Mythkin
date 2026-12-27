import type { SoundCue } from './animate';
import type { Genome, Rarity, Temperament } from './types';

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
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private dirt: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private p: Profile | null = null;
  private busyUntil = 0;
  muted = true;

  constructor(g: Genome | null) { if (g) this.setGenome(g); }

  setGenome(g: Genome): void { this.p = voiceProfile(g); }

  enable(on: boolean): void {
    this.muted = !on;
    if (on && !this.ctx) this.init();
    if (this.master) this.master.gain.value = on ? 0.8 : 0;
    if (on) void this.ctx?.resume();
  }

  dispose() { void this.ctx?.close(); }

  foil(action: 'pull' | 'rip' | 'flick') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (action === 'pull') return this.noise(t, .05, .12, 'bandpass', 4100, 'hit', 1200);
    if (action === 'flick') return this.noise(t, .14, .13, 'bandpass', 600, 'swell', 4600);
    for (let i = 0; i < 10; i++)
      this.noise(t + i * .014, .065, .11, 'bandpass', 1100 + i * 420, 'hit', 700);
    this.mallet(t + .15, 120, .2);
  }

  summon(g: Genome, quick: boolean) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime, seed = hash(g.seed);
    if (!quick) this.noise(t, 0.62, 0.035, 'bandpass', 340, 'swell', 1800);
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    for (let i = 0; i < (quick ? 1 : 4); i++) {
      const note = scale[(seed >>> (i * 3)) & 7];
      this.pluck(t + i * 0.115, (g.rarity === 'FORBIDDEN' ? 110 : 220) * 2 ** (note / 12), 0.045);
    }
  }

  private init(): void {
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    const master = this.master = c.createGain();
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
    this.noiseBuf = c.createBuffer(1, nl, nl);
    const nd = this.noiseBuf.getChannelData(0);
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

  // ───────────────────────── reveal fanfares ─────────────────────────

  /**
   * The reveal sound, one composition per rarity, so the tier is audible before the banner is read:
   * Common a wooden pop, Uncommon a marimba fifth on a breeze, Rare a crystal arpeggio, Epic a magic riser into a
   * swelling chord, Legendary a brass fanfare with timpani and cymbal, Mythic a harp glissando into a choir and
   * bells, Forbidden a reversed swell, sub drone, dissonant cluster, heartbeat and glitch. Shiny adds a glitter run.
   */
  fanfare(rarity: Rarity, shiny = false): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + 0.03;
    const N = (semi: number, root = 261.63) => root * 2 ** (semi / 12);
    switch (rarity) {
      case 'COMMON':
        this.boom(t, 180, 90, 0.18, 0.12);
        this.tone(t, N(7, 392), 0.18, 'triangle', 0.08, { attack: 0.004 });
        break;
      case 'UNCOMMON':
        this.noise(t, 0.6, 0.05, 'bandpass', 900, 'swell', 2600);
        for (const [i, semi] of [0, 7].entries()) this.mallet(t + 0.06 + i * 0.13, N(semi, 392), 0.12);
        break;
      case 'RARE': {
        [0, 4, 7, 12, 16].forEach((semi, i) => this.bell(t + i * 0.07, N(semi, 523.25), 0.09, 1.1));
        for (let i = 0; i < 7; i++) this.tone(t + 0.25 + i * 0.045, N(24 + ((i * 5) % 12), 523.25), 0.05, 'sine', 0.03);
        break;
      }
      case 'EPIC': {
        this.noise(t, 0.55, 0.12, 'bandpass', 400, 'swell', 5000);
        this.tone(t, 110, 0.55, 'sawtooth', 0.04, { glideTo: 220, filter: [300, 1400] });
        const hit = t + 0.55;
        this.voices(hit, [N(-12, 293.66), N(0, 293.66), N(3, 293.66), N(7, 293.66), N(10, 293.66)], 1.6, 'sawtooth', 0.05, [600, 2600, 900]);
        [0, 3, 7, 12, 15, 19].forEach((semi, i) => this.bell(hit + 0.05 + i * 0.06, N(semi, 587.33), 0.05, 0.9));
        break;
      }
      case 'LEGENDARY': {
        // Dotted fanfare G–C–E–G, then a held major chord over a timpani roll and a cymbal.
        const steps: [number, number, number][] = [[0, 0.16, -5], [0.2, 0.1, 0], [0.32, 0.12, 4], [0.48, 1.6, 7]];
        for (const [at, dur, semi] of steps) this.brass(t + at, N(semi, 392), dur);
        this.brass(t + 0.48, N(0, 392), 1.6, 0.6); this.brass(t + 0.48, N(4, 392), 1.6, 0.6);
        for (let i = 0; i < 4; i++) this.boom(t + i * 0.12, 98, 60, 0.5, 0.12 + i * 0.03);
        this.boom(t + 0.48, 82, 45, 1.2, 0.3);
        this.noise(t + 0.48, 1.8, 0.07, 'highpass', 6000, 'hit');
        break;
      }
      case 'MYTHIC': {
        // Lydian harp glissando over two octaves, landing on a choir "aah" and a bell chord with a long shimmer.
        const lyd = [0, 2, 4, 6, 7, 9, 11];
        for (let i = 0; i < 15; i++) this.pluck(t + i * 0.035, N(lyd[i % 7] + 12 * Math.floor(i / 7), 349.23), 0.06);
        const land = t + 0.56;
        this.choir(land, [N(0, 174.61), N(7, 174.61), N(16, 174.61), N(23, 174.61)], 2.2);
        [0, 7, 16, 19, 23].forEach((semi, i) => this.bell(land + i * 0.02, N(semi + 12, 349.23), 0.06, 2.4));
        this.noise(land, 2.4, 0.045, 'highpass', 8000, 'hit');
        break;
      }
      case 'FORBIDDEN': {
        // A reversed swell that cuts off into a sub drop, a detuned tritone cluster through the growl bus,
        // two heartbeats and a stutter of digital noise.
        this.noise(t, 0.7, 0.16, 'lowpass', 1800, 'swell', 300);
        const hit = t + 0.7;
        this.boom(hit, 70, 28, 2.4, 0.5);
        this.voices(hit, [N(-24, 155.56), N(-18, 155.56), N(-17, 155.56), N(-12, 155.56) * 1.01, N(-6, 155.56)], 2.2, 'sawtooth', 0.05, [200, 900, 160], true);
        for (const at of [0.9, 1.12, 1.8, 2.02]) this.boom(hit + at, 60, 38, 0.22, 0.32);
        for (let i = 0; i < 6; i++) this.noise(hit + 0.15 + i * 0.07 + (i % 2) * 0.02, 0.03, 0.09, 'bandpass', 2400 + i * 900, 'hit');
        break;
      }
    }
    if (shiny) for (let i = 0; i < 9; i++) this.tone(t + 0.55 + i * 0.03, N(36 + ((i * 7) % 12), 261.63), 0.07, 'sine', 0.025);
  }

  private out(dirty = false): AudioNode { return dirty ? this.dirt! : this.bus!; }

  /** One oscillator with an attack/decay envelope; optional pitch glide and a low-pass sweep [from, to]. */
  private tone(at: number, f: number, dur: number, type: OscillatorType, gain: number,
    o: { attack?: number; glideTo?: number; filter?: [number, number]; dirty?: boolean; detune?: number } = {}): void {
    const c = this.ctx!, osc = c.createOscillator(), g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, at);
    if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(o.glideTo, at + dur);
    if (o.detune) osc.detune.value = o.detune;
    const a = o.attack ?? 0.006;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(a + 0.02, dur));
    let node: AudioNode = osc;
    if (o.filter) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = 2;
      lp.frequency.setValueAtTime(o.filter[0], at);
      lp.frequency.exponentialRampToValueAtTime(o.filter[1], at + dur * 0.6);
      node = node.connect(lp);
    }
    node.connect(g).connect(this.out(o.dirty));
    osc.start(at); osc.stop(at + dur + 0.05);
  }

  /** A detuned, filtered chord: low-pass opens from f[0] to f[1] and settles at f[2]. */
  private voices(at: number, freqs: number[], dur: number, type: OscillatorType, gain: number, f: [number, number, number], dirty = false): void {
    const c = this.ctx!, lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.Q.value = 3;
    lp.frequency.setValueAtTime(f[0], at);
    lp.frequency.exponentialRampToValueAtTime(f[1], at + 0.25);
    lp.frequency.exponentialRampToValueAtTime(f[2], at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(1, at + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    lp.connect(g).connect(this.out(dirty));
    for (const fr of freqs) for (const det of [-9, 9]) {
      const osc = c.createOscillator(), og = c.createGain();
      osc.type = type; osc.frequency.value = fr; osc.detune.value = det;
      og.gain.value = gain;
      osc.connect(og).connect(lp);
      osc.start(at); osc.stop(at + dur + 0.05);
    }
  }

  /** Bell: sine partials at inharmonic ratios with a long, partial-dependent decay. */
  private bell(at: number, f: number, gain: number, dur: number): void {
    for (const [mult, k] of [[1, 1], [2.76, 0.35], [5.4, 0.16], [8.93, 0.08]] as const) this.tone(at, f * mult, dur / Math.sqrt(mult), 'sine', gain * k, { attack: 0.003 });
  }

  /** Marimba-like mallet: a sine with a quick fourth-partial knock. */
  private mallet(at: number, f: number, gain: number): void {
    this.tone(at, f, 0.5, 'sine', gain, { attack: 0.003 });
    this.tone(at, f * 4, 0.08, 'sine', gain * 0.3, { attack: 0.002 });
  }

  /** Harp pluck: a triangle that opens bright and darkens fast. */
  private pluck(at: number, f: number, gain: number): void {
    this.tone(at, f, 0.9, 'triangle', gain, { attack: 0.002, filter: [f * 8, f * 2] });
  }

  /** Brass: a sawtooth whose low-pass opens on the attack like a lip buzz, with slight vibrato-free detune. */
  private brass(at: number, f: number, dur: number, level = 1): void {
    for (const det of [-6, 6]) this.tone(at, f, dur, 'sawtooth', 0.05 * level, { attack: 0.03, filter: [f * 1.5, f * 6], detune: det });
  }

  /** Choir "aah": sawtooth chord through the formants of the vowel a. */
  private choir(at: number, freqs: number[], dur: number): void {
    const c = this.ctx!, g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.5, at + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(this.bus!);
    const bands = FORMANTS.a.map((fr, i) => {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fr; bp.Q.value = 6;
      const bg = c.createGain(); bg.gain.value = FORMANT_GAIN[i];
      bp.connect(bg).connect(g);
      return bp;
    });
    for (const fr of freqs) for (const det of [-12, 0, 12]) {
      const osc = c.createOscillator(), og = c.createGain();
      osc.type = 'sawtooth'; osc.frequency.value = fr; osc.detune.value = det;
      og.gain.value = 0.05;
      osc.connect(og);
      for (const b of bands) og.connect(b);
      osc.start(at); osc.stop(at + dur + 0.05);
    }
  }

  /** Drum: a sine whose pitch drops from f to f2 (timpani, thumps, the sub drop). */
  private boom(at: number, f: number, f2: number, dur: number, gain: number): void {
    this.tone(at, f, dur, 'sine', gain, { attack: 0.003, glideTo: f2 });
  }

  /** Filtered noise: 'hit' strikes and decays, 'swell' rises and cuts off; a sweep moves the filter to `to`. */
  private noise(at: number, dur: number, gain: number, type: BiquadFilterType, freq: number, shape: 'hit' | 'swell', to?: number): void {
    const c = this.ctx!, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf!; src.loop = true;
    f.type = type; f.frequency.setValueAtTime(freq, at); f.Q.value = type === 'bandpass' ? 2 : 0.7;
    if (to) f.frequency.exponentialRampToValueAtTime(to, at + dur);
    if (shape === 'hit') {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(gain, at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    } else {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(gain, at + dur * 0.97);
      g.gain.linearRampToValueAtTime(0, at + dur);
    }
    src.connect(f).connect(g).connect(this.bus!);
    src.start(at); src.stop(at + dur + 0.02);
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
      n.buffer = this.noiseBuf;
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
      n.buffer = this.noiseBuf;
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
    n.buffer = this.noiseBuf;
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
