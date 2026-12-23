import { MYTHOS, MYTHOLOGY_IDS, type Mythos } from './mythos';
import { rollEffects } from './effects';
import { makePalette, oklch, toOklch } from './palette';
import { normalizeName, stream, type Rng } from './rng';
import {
  RARITIES, V5, type AnkleStyle, type BrowStyle, type CheekStyle, type ChestStyle, type ChinStyle, type CrestStyle, type EarDeco,
  type ForeheadStyle, type HornDeco, type LidStyle, type NecklaceStyle, type NoseRing, type NoseStyle, type PupilShape, type ShoulderStyle,
  type SpineStyle, type TailTip, type ToothKind, type TrimPattern, type TuskStyle, type WhiskerStyle, type WristStyle, type ArmStyle, type Aura, type Genome, type HandStyle, type HeadShape, type LegStyle, type MoonKind,
  type MouthStyle, type Palette, type Rarity, type SkinKind, type SkyKind, type Skyline, type Terrain,
} from './types';

// [w, h, d, jaw, top, square, taper, snout]
const HEADS: Record<HeadShape, number[]> = {
  round: [1, 1, 0.95, 0, 0, 2, 0, 0],
  egg: [0.92, 1.16, 0.92, 0.05, 0.1, 2, 0, 0],
  pear: [0.95, 1.04, 0.95, 0.3, 0, 2, 0, 0],
  bean: [1.2, 0.86, 0.95, 0.1, 0, 2.2, 0, 0],
  skull: [1, 1.04, 1, -0.28, 0.05, 2.3, 0, 0],
  onion: [1, 1.08, 0.95, 0.1, 0.55, 2, 0, 0],
  box: [1, 0.95, 0.9, 0, 0, 3.6, 0, 0],
  wedge: [1.15, 1, 0.85, -0.2, 0, 2.6, 0.4, 0],
  flat: [1.35, 0.66, 0.9, 0.08, 0, 2.8, 0, 0],
  long: [0.76, 1.36, 0.85, 0, 0.05, 2.3, 0, 0],
  muzzle: [0.92, 0.95, 0.9, 0, 0, 2.2, 0, 0.9],
  mask: [1.05, 1.12, 0.66, -0.1, 0, 3.2, 0.1, 0],
};

const CLOSED: MouthStyle[] = ['line', 'smirk', 'stitched', 'tusks'];

/** One name (+ optional reroll salt) always produces the same monster. */
export const TIER_ODDS: Record<Rarity, number> = { COMMON: 38, UNCOMMON: 26, RARE: 16, EPIC: 10, LEGENDARY: 6, MYTHIC: 3, FORBIDDEN: 1 };

export function generateGenome(rawName: string, salt = 0): Genome {
  const name = normalizeName(rawName) || 'nameless';
  const seed = `v5:${name}:${salt}`;
  const s = (domain: string) => stream(seed, domain);

  const mythology = s('myth').pick(MYTHOLOGY_IDS);
  const myth = MYTHOS[mythology];
  const rarity = s('rarity').weighted<Rarity>(TIER_ODDS);
  const wild = RARITIES.indexOf(rarity);
  const shiny = s('shiny').chance(1 / 40);

  // Rarer monsters roll more mutations from a shared pool.
  const mr = s('mutations');
  const pool = ['giant_eye', 'many_arms', 'glow_eyes', 'long_tongue', 'halo', 'many_eyes', 'serpent_lower', 'floating', 'gilded', 'spider_legs', 'tentacles'];
  const mutations: string[] = [];
  for (let i = 1; i < wild; i++) if (mr.chance(0.3 + wild * 0.08)) {
    const m = mr.pick(pool);
    if (!mutations.includes(m)) mutations.push(m);
  }
  const has = (m: string) => mutations.includes(m);

  const palette = makePalette(s('palette'), myth, wild);
  if (shiny) {
    // Shiny: pearly inverted skin with a glint of metal.
    palette.skin = oklch(0.9, 0.06, (parseInt(palette.accent.slice(1, 3), 16) * 1.4 + 200) % 360);
    palette.skinShade = oklch(0.7, 0.1, (parseInt(palette.accent.slice(1, 3), 16) * 1.4 + 210) % 360);
    palette.horn = palette.metal;
  }
  if (rarity === 'LEGENDARY' || has('gilded')) palette.horn = palette.metal;
  if (rarity === 'FORBIDDEN') {
    palette.skin = oklch(0.32, 0.04, 300);
    palette.skinShade = oklch(0.2, 0.04, 300);
    palette.belly = oklch(0.3, 0.04, 300);
    palette.iris = oklch(0.65, 0.22, 25);
    palette.eyeWhite = oklch(0.12, 0.02, 300);
    palette.accent = oklch(0.5, 0.2, 25);
    palette.horn = oklch(0.18, 0.02, 300);
  }

  const hr = s('head');
  const shape = hr.weighted<HeadShape>({ round: 7, egg: 7, pear: 8, bean: 7, skull: 9, onion: 6, box: 10, wedge: 10, flat: 9, long: 8, muzzle: 10, mask: 8 });
  const [w, h, d, jaw, top, square, taper, snout] = HEADS[shape];
  const head = {
    shape,
    size: hr.range(0.42, 0.58),
    w: w * hr.range(0.94, 1.08), h: h * hr.range(0.94, 1.08), d: d * hr.range(0.9, 1.02),
    jaw: jaw + hr.range(-0.06, 0.06), top, square, taper,
    snout: snout > 0 ? snout * hr.range(0.8, 1.1) : hr.chance(0.12) ? hr.range(0.15, 0.4) : 0,
    tilt: hr.range(-0.08, 0.12),
  };

  const er = s('eyes');
  let layout = er.weighted({ pair: 40, cyclops: 18, triad: 14, brow: 8, quad: 5, five: 2 + wild * 2, stack: 4 });
  if (has('giant_eye')) layout = 'cyclops';
  if (has('many_eyes')) layout = er.pick(['five', 'quad', 'triad'] as const);
  const giant = layout === 'cyclops' && (has('giant_eye') || er.chance(0.5));
  const eyes = {
    layout,
    style: er.weighted({ round: 30, slit: 20, almond: 20, hollow: 12, beady: 18 }),
    size: giant ? er.range(0.34, 0.42) : layout === 'cyclops' ? er.range(0.25, 0.31) : layout === 'pair' ? er.range(0.16, 0.23) : er.range(0.13, 0.17),
    spread: er.range(0.38, 0.6),
    height: shape === 'muzzle' ? er.range(0.2, 0.3) : er.range(0.05, 0.25),
    giant,
  };

  const mo = s('mouth');
  const mouthStyle = mo.weighted<MouthStyle>({ grin: 9, fangs: 9, crooked: 8, maw: 5, beak: 5, skull: 6, tiny: 4, line: 12, smirk: 10, stitched: 6, tusks: 10, pout: 5 });
  // About half the monsters keep their mouths shut until something happens.
  const closed = CLOSED.includes(mouthStyle) || (['grin', 'fangs', 'crooked', 'skull'].includes(mouthStyle) && mo.chance(0.5));
  const rest = mouthStyle === 'maw' ? 1.2 : mouthStyle === 'pout' ? 1 : closed ? mo.range(0.04, 0.1) : 1;
  const mouth = {
    style: mouthStyle,
    width: mouthStyle === 'tiny' || mouthStyle === 'pout' ? mo.range(0.22, 0.34) : mo.range(0.5, 0.95),
    height: mouthStyle === 'maw' ? mo.range(0.35, 0.55) : mouthStyle === 'pout' ? mo.range(0.2, 0.26) : mo.range(0.16, 0.3),
    drop: shape === 'muzzle' ? mo.range(-0.32, -0.22) : mo.range(-0.48, -0.25),
    teeth: mo.int(4, 9),
    crooked: mouthStyle === 'crooked' ? mo.range(0.5, 1) : mo.range(0, 0.25),
    tongue: rest < 0.9 ? 0 : has('long_tongue') ? mo.range(0.9, 1.3) : mo.chance(mouthStyle === 'maw' ? 0.7 : 0.2) ? mo.range(0.35, 0.9) : 0,
    smile: mouthStyle === 'smirk' ? mo.range(0.1, 0.4) : mo.range(-0.25, 0.5),
    skew: mouthStyle === 'smirk' ? mo.pick([-1, 1]) * mo.range(0.4, 0.7) : 0,
    rest,
  };

  const ar = s('anatomy');
  const ears = { style: ar.weighted(myth.ears), size: ar.range(0.7, 1.25), angle: ar.range(-0.3, 0.5) };
  const horns = { style: ar.weighted(myth.horns), size: ar.range(0.75, 1.3) * (wild >= 4 ? 1.2 : 1), spread: ar.range(0.45, 0.8), curl: ar.range(0.3, 1), asym: wild >= 4 && ar.chance(0.4) ? ar.range(0.2, 0.5) : 0 };
  const body = { shape: ar.weighted({ egg: 35, bean: 20, pear: 25, round: 20 }), w: ar.range(0.3, 0.46), h: ar.range(0.48, 0.72), neck: ar.chance(0.3) ? ar.range(0.08, 0.2) : 0 };

  let legStyle = ar.weighted<LegStyle>({ twig: 24, hoof: 9, bird: 9, stubby: 9, serpent: 5 + wild, float: 5 + wild, quad: 9, spider: 6, tentacles: 7, pogo: 4, tripod: 5 });
  if (has('serpent_lower')) legStyle = 'serpent';
  if (has('floating')) legStyle = 'float';
  if (has('spider_legs')) legStyle = 'spider';
  if (has('tentacles')) legStyle = 'tentacles';
  const legs = {
    style: legStyle,
    length: legStyle === 'stubby' ? ar.range(0.18, 0.26) : legStyle === 'pogo' ? ar.range(0.3, 0.45) : ar.range(0.36, 0.6),
    thick: ar.range(0.035, 0.06),
    stance: ar.range(0.12, 0.22),
  };

  const wings = { style: ar.weighted(myth.wings), size: ar.range(0.7, 1.15) };
  let armStyle = ar.weighted<ArmStyle>({ twig: 48, gangly: 12, tentacle: 12, stub: 10, wing: wings.style === 'none' ? 6 : 0, none: 5 });
  if (has('many_arms') && (armStyle === 'none' || armStyle === 'wing')) armStyle = 'twig';
  const armCount = armStyle === 'none' ? 0
    : armStyle === 'wing' ? 2
    : has('many_arms') ? (ar.chance(0.5) ? 6 : 4)
    : ar.weighted({ two: 78, four: 16 + wild * 2, six: armStyle === 'tentacle' ? 0 : 3 + wild }) === 'two' ? 2 : ar.chance(0.8) ? 4 : 6;
  const arms = {
    style: armStyle,
    count: armCount as 0 | 2 | 4 | 6,
    length: armStyle === 'gangly' ? ar.range(0.9, 1.2) : ar.range(0.5, 0.82),
    thick: armStyle === 'stub' ? ar.range(0.06, 0.08) : armStyle === 'gangly' ? ar.range(0.026, 0.034) : ar.range(0.032, 0.05),
    hand: ar.weighted<HandStyle>({ claw: 35, mitten: 18, long: 18, pincer: 15, blade: 8 }),
    fingers: (ar.chance(0.6) ? 3 : 4) as 3 | 4,
  };
  const tail = { style: legStyle === 'serpent' || legStyle === 'tentacles' ? 'none' as const : ar.weighted(myth.tails), length: ar.range(0.5, 1) };

  const cr = s('costume');
  let headwear = cr.weighted(myth.headwear);
  if (has('halo')) headwear = 'halo';
  if (horns.style === 'antlers' && (headwear === 'crown' || headwear === 'spire' || headwear === 'crescent')) headwear = 'none';
  const bodywear = cr.weighted(myth.bodywear);
  const charmStyle = cr.weighted(myth.charms);
  const charms = { style: charmStyle, count: charmStyle === 'none' ? 0 : cr.int(1, 3) };

  const vr = s('voice');
  const voice = { base: vr.range(170, 520) * (head.size > 0.54 ? 0.8 : 1), wave: vr.pick(['triangle', 'sawtooth', 'square', 'sine'] as OscillatorType[]), rasp: vr.range(0, 1) };

  const aura: Aura = rarity === 'FORBIDDEN' ? 'void' : rarity === 'MYTHIC' ? 'prism' : rarity === 'LEGENDARY' ? 'gold' : rarity === 'EPIC' ? 'sparkle' : 'none';

  const fx = s('effects');
  const { effects, mix: fxMix } = rollEffects(rarity, () => fx.float(), shiny);
  const sk = s('skin');
  const skin = sk.weighted<SkinKind>({ smooth: 20, scales: 13, fur: 14, bark: 8, stone: 9, slime: 8, feathers: 10, patched: 8 });
  const wear = Math.min(1, sk.range(0, 0.75) + (head.shape === 'skull' ? 0.2 : 0) + (rarity === 'FORBIDDEN' ? 0.25 : 0));
  const scene = makeScene(s('scene'), myth.terrain, myth.skyline, wild, rarity);
  separateFromScene(palette, myth, scene.sky);
  const fxTint = rarity === 'FORBIDDEN' ? '#ff3a2a' : rarity === 'MYTHIC' ? '#ffffff' : fx.pick([palette.accent, palette.iris, palette.metal]);

  const base = {
    version: V5, name, salt, seed, mythology, rarity, mutations, palette, shiny, aura, effects, fxMix, fxTint, skin, wear, scene,
    temperament: s('temper').pick(['jittery', 'lazy', 'curious', 'grumpy', 'playful'] as const),
    glowEyes: has('glow_eyes') || wild >= 4 || (wild >= 2 && s('glow').chance(0.3)) || eyes.style === 'hollow',
    marks: s('marks').weighted({ none: 40, spots: 15, rune: 15, cheeks: 15, stripes: 15 }),
    belly: s('belly').chance(0.5),
    head, eyes, mouth, ears, horns, body, arms, legs, tail, wings, headwear, bodywear, charms, voice,
  };
  return { ...base, ...rollDetail(s, base, myth, wild) };
}

type Base = Omit<Genome, 'face' | 'iris' | 'dental' | 'extras' | 'anatomy' | 'adorn'>;

/**
 * Sculpt, jewellery and anatomy detail. Each group rolls from its own stream domain, so these never
 * disturb the older genes; the mythology's flair list boosts the traits it is known for.
 */
function rollDetail(s: (d: string) => Rng, g: Base, myth: Mythos, wild: number): Pick<Genome, 'face' | 'iris' | 'dental' | 'extras' | 'anatomy' | 'adorn'> {
  const fl = <T extends string>(w: Partial<Record<T, number>>): Partial<Record<T, number>> => {
    const out = { ...w };
    for (const k of Object.keys(out) as T[]) if (myth.flair.includes(k)) out[k] = (out[k] ?? 0) * 2 + 3;
    return out;
  };
  const M = g.mouth.style;
  const topWear = ['crown', 'spire', 'crescent', 'wreath'].includes(g.headwear);

  // ── face sculpt
  const fr = s('face');
  const brow = fr.weighted(fl<BrowStyle>({ none: 22, ridge: 22, heavy: 16, tufted: 12, bony: 12, furrowed: 12 }));
  // Negative tilt = angry (inner ends down), positive = worried. Grumpy ones scowl.
  const browTilt = g.temperament === 'grumpy' ? fr.range(-0.9, -0.4) : g.temperament === 'lazy' ? fr.range(-0.1, 0.5) : fr.range(-0.7, 0.7);
  const cheeks = fr.weighted(fl<CheekStyle>({ none: 26, bones: 18, pouches: 16, jowls: 14, tufts: 14, hollow: 10 }));
  let nose = fr.weighted(fl<NoseStyle>({ none: 18, button: 16, hook: 12, pig: 10, skull: 10, trunk: 5, bulb: 12, slits: 10, long: 7 }));
  if (g.head.snout > 0.5) nose = fr.pick(['pig', 'slits', 'bulb'] as const);
  if (M === 'beak') nose = 'none';
  if (g.head.shape === 'skull' && fr.chance(0.6)) nose = 'skull';
  const voidEyes = g.eyes.style === 'hollow' || g.eyes.style === 'beady';
  const lids = voidEyes ? 'none' : fr.weighted(fl<LidStyle>({ none: 34, heavy: 20, sleepy: 14 + (g.temperament === 'lazy' ? 20 : 0), lower: 14, both: 14 }));
  const lidAmount = lids === 'sleepy' ? fr.range(0.42, 0.55) : fr.range(0.22, 0.36);
  let chin = fr.weighted(fl<ChinStyle>({ none: 30, jut: 16, beard: 14, goatee: 12, tentacles: 9 + wild, wattle: 7, double: 10 }));
  if (M === 'beak' && chin === 'tentacles') chin = 'beard';
  let crest = fr.weighted(fl<CrestStyle>({ none: 30, mohawk: 12, spines: 12, frill: 10, plates: 9, bumps: 10, tuft: 10, ridge: 10 }));
  if (topWear && (crest === 'mohawk' || crest === 'tuft')) crest = 'spines';
  if (g.horns.style === 'antlers' && crest === 'frill') crest = 'ridge';
  const whiskers = fr.weighted(fl<WhiskerStyle>({ none: 55, cat: 16, feelers: 12, barbels: 15 }));
  let forehead = fr.weighted(fl<ForeheadStyle>({ none: 32, gem: 14, socket: 12, nubs: 12, scar: 14, wrinkles: 16 }));
  if (g.marks === 'rune' || ['triad', 'brow', 'five', 'stack'].includes(g.eyes.layout)) forehead = forehead === 'scar' ? 'scar' : 'none';
  const face = {
    brow, browTilt, cheeks, nose, lids, lidAmount, chin, crest, whiskers, forehead,
    bags: fr.chance(0.35),
    warts: fr.chance(0.3 + (myth.flair.includes('warts') ? 0.3 : 0)) ? fr.int(2, 6) : 0,
    lips: ['beak', 'skull', 'stitched'].includes(M) ? 0 : fr.chance(0.55) ? fr.range(0.4, 1) : 0,
    sockets: fr.range(0, 1),
    lashes: !voidEyes && fr.chance(0.22),
    stalks: g.eyes.layout === 'pair' && !g.eyes.giant && fr.chance(0.07),
  };

  // ── eyes
  const ir = s('iris');
  const pupil: PupilShape = voidEyes ? 'dot'
    : g.eyes.style === 'slit' ? ir.weighted(fl<PupilShape>({ slit: 55, goat: 25, double: 10, cross: 10 }))
    : ir.weighted(fl<PupilShape>({ round: 34, slit: 14, goat: 12, cross: 9, star: 9, ring: 10, double: 6, dot: 6 }));
  const iris = { pupil, ring: ir.chance(0.55), shine: (ir.chance(0.45) ? 2 : 1) as 1 | 2 };

  // ── teeth
  const dr = s('dental');
  const dental = {
    kind: dr.weighted(fl<ToothKind>({ cone: 26, needle: 18, molar: 14, snaggle: 16, broken: 12, peg: 14 })),
    tusks: M === 'beak' || M === 'tusks' || M === 'tiny' ? 'none' as const : dr.weighted(fl<TuskStyle>({ none: 62, boar: 14, sabre: 12, nubs: 12 })),
    drool: M !== 'beak' && dr.chance(0.2),
  };

  // ── ears & horns
  const xr = s('extras');
  const earShape = g.ears.style === 'pointed' && xr.chance(0.4) ? 'long' as const : g.ears.style === 'round' && xr.chance(0.45) ? 'bat' as const : 'base' as const;
  const earDeco = g.ears.style === 'none' ? 'none' as const
    : ['fins', 'gills'].includes(g.ears.style) ? xr.weighted<EarDeco>({ none: 50, studs: 25, hoops: 25 })
    : xr.weighted(fl<EarDeco>({ none: 30, hoops: 20, studs: 14, drops: 14, tufts: 12, cuff: 10 }));
  const hornDeco = g.horns.style === 'none' ? 'none' as const
    : g.horns.style === 'nubs' ? xr.weighted<HornDeco>({ none: 45, caps: 30, ridged: 25 })
    : xr.weighted(fl<HornDeco>({ none: 26, rings: 18, caps: 14, ribbon: 14, ridged: 18, broken: 10 }));
  const extras = { earShape, earDeco, hornDeco, hornRings: xr.int(3, 6) };

  // ── body anatomy
  const br = s('anatomy2');
  const armed = ['twig', 'gangly', 'stub'].includes(g.arms.style) && g.arms.count > 0;
  const cloaked = g.bodywear === 'cloak';
  const anatomy = {
    chest: cloaked ? 'none' as const : br.weighted(fl<ChestStyle>({ none: 30, plates: 16, ribs: 14, fur: 14, scutes: 14, sternum: 12 })),
    spine: br.weighted(fl<SpineStyle>({ none: 34, spikes: 18, plates: 16, ridge: 18, fin: 14 })),
    shoulders: armed ? br.weighted(fl<ShoulderStyle>({ none: 40, bone: 16, spikes: 14, fur: 15, pads: 15 })) : 'none' as const,
    navel: br.chance(0.4),
    claws: br.chance(0.5),
    knuckles: br.chance(0.45),
    tailTip: ['thin', 'serpent'].includes(g.tail.style) ? br.weighted<TailTip>({ none: 22, club: 14, rattle: 14, flame: 14, stinger: 14, fluke: 12, bell: 10 }) : 'none' as const,
  };

  // ── jewellery & costume trims
  const jr = s('adorn');
  const neckBusy = g.bodywear === 'collar' || g.bodywear === 'scarf';
  const fancy = 1 + wild * 0.12;
  const hasNose = !['none', 'skull', 'slits'].includes(face.nose);
  const adorn = {
    necklace: neckBusy ? (jr.chance(0.35) ? 'mala' as const : 'none' as const) : jr.weighted(fl<NecklaceStyle>({ none: 30 / fancy, beads: 16, fangs: 12, torc: 11, chain: 12, rings: 9, mala: 10 })),
    wrists: armed && g.arms.style !== 'stub' ? jr.weighted(fl<WristStyle>({ none: 40 / fancy, bands: 22, beads: 18, cuffs: 18 })) : 'none' as const,
    ankles: ['twig', 'hoof', 'bird', 'stubby', 'pogo', 'quad', 'tripod'].includes(g.legs.style) ? jr.weighted(fl<AnkleStyle>({ none: 44, rings: 32, bells: 24 })) : 'none' as const,
    noseRing: hasNose || g.head.snout > 0.5 ? jr.weighted(fl<NoseRing>({ none: 50, septum: 28, side: 22 })) : 'none' as const,
    trim: jr.weighted(fl<TrimPattern>({ none: 20, stripes: 20, diamonds: 20, dots: 20, zigzag: 20 })),
    tatters: jr.range(0, 1),
    papers: jr.chance(myth.flair.includes('papers') ? 0.6 : 0.15) ? jr.int(1, 3) : 0,
  };
  return { face, iris, dental, extras, anatomy, adorn };
}

function boost<T extends string>(base: Record<T, number>, favoured: T[], k = 2.2): Record<T, number> {
  const out = { ...base };
  for (const f of favoured) out[f] = (out[f] ?? 0) * k + 4;
  return out;
}

function makeScene(r: Rng, terrains: Terrain[], skylines: Skyline[], wild: number, rarity: Rarity): Genome['scene'] {
  const terrain = r.weighted(boost<Terrain>({ disc: 16, plinth: 10, rocky: 12, pond: 10, stump: 8, crystal: 6 + wild * 2, tiers: 10 }, terrains));
  let sky = r.weighted<SkyKind>({ night: 26, dusk: 14, aurora: 10 + wild * 2, nebula: 10 + wild * 2, mist: 12, storm: 9, cosmic: 3 + wild * 3, void: 0 });
  let moon = r.weighted<MoonKind>({ full: 16, crescent: 18, half: 12, gibbous: 12, blood: 4 + wild, blue: 7, ringed: 6 + wild, twin: 6 + wild, eclipse: 2 + wild * 2 });
  if (rarity === 'FORBIDDEN') { sky = 'void'; moon = 'eclipse'; }
  const skyline = r.weighted(boost<Skyline>({ none: 14, hills: 16, mountains: 16, forest: 16, ruins: 10, spires: 8 }, skylines));
  const decorPool = ['candles', 'bones', 'pebbles', 'mushrooms', 'crystals', 'grave', 'skull', 'totem'];
  const decor: string[] = [];
  for (let i = 0; i < r.int(2, 4); i++) { const d = r.pick(decorPool); if (!decor.includes(d)) decor.push(d); }
  return { terrain, sky, moon, skyline, clouds: r.chance(0.55) || sky === 'storm', decor };
}

/**
 * Readability: the skin must stand apart from the ground it stands on and the sky behind it.
 * Lightness wins first (it survives the pixel quantize); hue is nudged when lightness alone can't separate.
 */
function separateFromScene(p: Palette, myth: Mythos, sky: SkyKind): void {
  const ground = toOklch(myth.ground.top);
  const back = toOklch(sky === 'dusk' ? '#c46a4a' : myth.sky.bottom);
  const [L0, C, h0] = toOklch(p.skin);
  const lab = (L: number, c: number, h: number) => [L, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const G = lab(...ground), B = lab(...back);
  const dist = (L: number, h: number, o: number[]) => { const q = lab(L, C, h); return Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]); };
  let L = L0, h = h0;
  const ok = () => dist(L, h, G) >= 0.2 && dist(L, h, B) >= 0.24;
  // Lighter first, never down into murky values; then rotate hue away from the ground.
  for (let i = 0; i < 12 && !ok(); i++) L = Math.min(0.95, L + 0.03);
  for (let i = 0; i < 6 && !ok(); i++) h = (h + 30) % 360;
  if (L === L0 && h === h0) return;
  const dL = L - L0, dh = h - h0;
  const shift = (hex: string, k = 1) => { const [l, c, hh] = toOklch(hex); return oklch(Math.min(0.97, l + dL * k), c, hh + dh); };
  p.skin = oklch(L, C, h);
  p.skinShade = shift(p.skinShade, 0.8);
  p.belly = shift(p.belly);
}
