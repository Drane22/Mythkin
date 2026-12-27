export const V5 = 5 as const;

export type MythologyId =
  | 'greek' | 'norse' | 'egyptian' | 'japanese' | 'chinese' | 'filipino' | 'celtic'
  | 'slavic' | 'hindu' | 'mesopotamian' | 'persian' | 'mesoamerican' | 'african' | 'malay';

export type Rarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC' | 'FORBIDDEN';
export const RARITIES: Rarity[] = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC', 'FORBIDDEN'];

export type HeadShape = 'round' | 'egg' | 'pear' | 'bean' | 'skull' | 'onion' | 'box' | 'wedge' | 'flat' | 'long' | 'muzzle' | 'mask';
export type EyeLayout = 'pair' | 'cyclops' | 'triad' | 'brow' | 'quad' | 'five' | 'stack';
export type EyeStyle = 'round' | 'slit' | 'almond' | 'hollow' | 'beady';
export type MouthStyle = 'grin' | 'fangs' | 'crooked' | 'maw' | 'beak' | 'skull' | 'tiny' | 'line' | 'smirk' | 'stitched' | 'tusks' | 'pout';
export type EarStyle = 'none' | 'pointed' | 'droop' | 'fins' | 'gills' | 'round';
export type HornStyle = 'none' | 'curved' | 'spikes' | 'antlers' | 'ram' | 'single' | 'nubs';
export type BodyShape = 'egg' | 'bean' | 'pear' | 'round';
export type ArmStyle = 'twig' | 'gangly' | 'tentacle' | 'stub' | 'wing' | 'none';
export type HandStyle = 'claw' | 'mitten' | 'long' | 'pincer' | 'blade';
export type LegStyle = 'twig' | 'hoof' | 'bird' | 'stubby' | 'serpent' | 'float' | 'quad' | 'spider' | 'tentacles' | 'pogo' | 'tripod';
export type Terrain = 'disc' | 'plinth' | 'rocky' | 'pond' | 'stump' | 'crystal' | 'tiers';
export type SkyKind = 'night' | 'dusk' | 'aurora' | 'nebula' | 'mist' | 'storm' | 'cosmic' | 'void';
export type MoonKind = 'full' | 'crescent' | 'half' | 'gibbous' | 'blood' | 'blue' | 'ringed' | 'twin' | 'eclipse';
export type Skyline = 'none' | 'hills' | 'mountains' | 'forest' | 'ruins' | 'spires';
export type Aura = 'none' | 'sparkle' | 'gold' | 'prism' | 'void';
/** Rarity films: surface sheens that slide across the body as it turns. */
export type FilmKind = 'bubble' | 'patina' | 'veins' | 'flip' | 'ribbon' | 'crackle' | 'oil' | 'chrome' | 'gem' | 'prism' | 'glass' | 'dust';
/** Extras stack on top of films. */
export type ExtraKind = 'glow' | 'glitch' | 'shadow';
export type EffectKind = FilmKind | ExtraKind;
/** Painted surface the skin is made of. */
export type SkinKind = 'smooth' | 'scales' | 'fur' | 'bark' | 'stone' | 'slime' | 'feathers' | 'patched';
export type TailStyle = 'none' | 'thin' | 'tuft' | 'spade' | 'serpent' | 'leaf';
export type WingStyle = 'none' | 'bat' | 'feather' | 'insect';
export type HeadwearStyle = 'none' | 'crown' | 'halo' | 'crescent' | 'spire' | 'wreath' | 'circlet';
export type BodywearStyle = 'none' | 'loincloth' | 'sash' | 'collar' | 'scarf' | 'cloak' | 'belt';
export type CharmStyle = 'none' | 'talisman' | 'bell' | 'beads';
export type Temperament = 'jittery' | 'lazy' | 'curious' | 'grumpy' | 'playful';
export type ParticleKind = 'fireflies' | 'embers' | 'snow' | 'sand' | 'petals' | 'motes' | 'spores';
export type MetalKind = 'gold' | 'silver' | 'bronze' | 'jade' | 'bone';

// ── v5.1 sculpt & costume detail (rolled from their own seeded streams) ──
export type BrowStyle = 'none' | 'ridge' | 'heavy' | 'tufted' | 'bony' | 'furrowed';
export type CheekStyle = 'none' | 'bones' | 'pouches' | 'jowls' | 'tufts' | 'hollow';
export type NoseStyle = 'none' | 'button' | 'hook' | 'pig' | 'skull' | 'trunk' | 'bulb' | 'slits' | 'long';
export type LidStyle = 'none' | 'heavy' | 'sleepy' | 'lower' | 'both';
export type ChinStyle = 'none' | 'jut' | 'beard' | 'goatee' | 'tentacles' | 'wattle' | 'double';
export type CrestStyle = 'none' | 'mohawk' | 'spines' | 'frill' | 'plates' | 'bumps' | 'tuft' | 'ridge';
export type WhiskerStyle = 'none' | 'cat' | 'feelers' | 'barbels';
export type ForeheadStyle = 'none' | 'gem' | 'socket' | 'nubs' | 'scar' | 'wrinkles';
export type PupilShape = 'round' | 'slit' | 'goat' | 'cross' | 'star' | 'ring' | 'double' | 'dot';
export type ToothKind = 'cone' | 'needle' | 'molar' | 'snaggle' | 'broken' | 'peg';
export type TuskStyle = 'none' | 'boar' | 'sabre' | 'nubs';
export type EarDeco = 'none' | 'hoops' | 'studs' | 'drops' | 'tufts' | 'cuff';
export type HornDeco = 'none' | 'rings' | 'caps' | 'ribbon' | 'ridged' | 'broken';
export type NoseRing = 'none' | 'septum' | 'side';
export type NecklaceStyle = 'none' | 'beads' | 'fangs' | 'torc' | 'chain' | 'rings' | 'mala';
export type WristStyle = 'none' | 'bands' | 'beads' | 'cuffs';
export type AnkleStyle = 'none' | 'rings' | 'bells';
export type TrimPattern = 'none' | 'stripes' | 'diamonds' | 'dots' | 'zigzag';
export type ChestStyle = 'none' | 'plates' | 'ribs' | 'fur' | 'scutes' | 'sternum';
export type SpineStyle = 'none' | 'spikes' | 'plates' | 'ridge' | 'fin';
export type ShoulderStyle = 'none' | 'bone' | 'spikes' | 'fur' | 'pads';
export type TailTip = 'none' | 'club' | 'rattle' | 'flame' | 'stinger' | 'fluke' | 'bell';

export interface Palette {
  skin: string;
  skinShade: string;   // sockets, inner ears, pads
  belly: string;
  accent: string;      // fins, horns, cloth
  accent2: string;     // secondary cloth / trims
  metal: string;
  horn: string;
  eyeWhite: string;
  iris: string;
  pupil: string;
  mouth: string;
  gum: string;
  tongue: string;
  teeth: string;
  paper: string;
  ink: string;
}

export interface Genome {
  donor?: { name: string; salt: number };
  version: typeof V5;
  name: string;
  salt: number;
  seed: string;
  mythology: MythologyId;
  rarity: Rarity;
  temperament: Temperament;
  mutations: string[];
  palette: Palette;
  glowEyes: boolean;
  head: { shape: HeadShape; size: number; w: number; h: number; d: number; jaw: number; top: number; snout: number; tilt: number; square: number; taper: number };
  eyes: { layout: EyeLayout; style: EyeStyle; size: number; spread: number; height: number; giant: boolean };
  mouth: { style: MouthStyle; width: number; height: number; drop: number; teeth: number; crooked: number; tongue: number; smile: number; skew: number; rest: number };
  ears: { style: EarStyle; size: number; angle: number };
  horns: { style: HornStyle; size: number; spread: number; curl: number; asym: number };
  body: { shape: BodyShape; w: number; h: number; neck: number };
  arms: { style: ArmStyle; count: 0 | 2 | 4 | 6; length: number; thick: number; hand: HandStyle; fingers: 3 | 4 };
  legs: { style: LegStyle; length: number; thick: number; stance: number };
  tail: { style: TailStyle; length: number };
  wings: { style: WingStyle; size: number };
  marks: 'none' | 'spots' | 'rune' | 'cheeks' | 'stripes';
  belly: boolean;
  headwear: HeadwearStyle;
  bodywear: BodywearStyle;
  charms: { style: CharmStyle; count: number };
  voice: { base: number; wave: OscillatorType; rasp: number };
  aura: Aura;
  shiny: boolean;
  /** Up to two films (blended by fxMix) plus extras. */
  effects: EffectKind[];
  fxMix: number;
  fxTint: string;
  skin: SkinKind;
  /** 0 fresh … 1 ancient: grime, chips and cracks. */
  wear: number;
  /** Sculpted face detail. Amounts are 0…1. */
  face: {
    brow: BrowStyle; browTilt: number; cheeks: CheekStyle; nose: NoseStyle; lids: LidStyle; lidAmount: number;
    bags: boolean; chin: ChinStyle; crest: CrestStyle; whiskers: WhiskerStyle; forehead: ForeheadStyle;
    warts: number; lips: number; sockets: number; lashes: boolean; stalks: boolean;
  };
  iris: { pupil: PupilShape; ring: boolean; shine: 1 | 2 };
  dental: { kind: ToothKind; tusks: TuskStyle; drool: boolean };
  /** Ear and horn variants layered on the base styles. */
  extras: { earShape: 'base' | 'long' | 'bat'; earDeco: EarDeco; hornDeco: HornDeco; hornRings: number };
  anatomy: { chest: ChestStyle; spine: SpineStyle; shoulders: ShoulderStyle; navel: boolean; claws: boolean; knuckles: boolean; tailTip: TailTip };
  adorn: { necklace: NecklaceStyle; wrists: WristStyle; ankles: AnkleStyle; noseRing: NoseRing; trim: TrimPattern; tatters: number; papers: number };
  scene: { terrain: Terrain; sky: SkyKind; moon: MoonKind; skyline: Skyline; clouds: boolean; decor: string[] };
}
