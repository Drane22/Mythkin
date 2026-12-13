import type {
  Terrain, Skyline,
  BodywearStyle, CharmStyle, HeadwearStyle, HornStyle, MetalKind, MythologyId, ParticleKind, TailStyle, WingStyle, EarStyle,
} from './types';

/** A mythology flavours costume, trim, horns and the diorama, never the base anatomy. */
export interface Mythos {
  id: MythologyId;
  label: string;
  metal: MetalKind;
  /** Hue hints (degrees) the accent colour leans toward. */
  accentHues: number[];
  headwear: Partial<Record<HeadwearStyle, number>>;
  bodywear: Partial<Record<BodywearStyle, number>>;
  charms: Partial<Record<CharmStyle, number>>;
  horns: Partial<Record<HornStyle, number>>;
  ears: Partial<Record<EarStyle, number>>;
  tails: Partial<Record<TailStyle, number>>;
  wings: Partial<Record<WingStyle, number>>;
  ground: { top: string; side: string; grass: string[]; flowers: string[] };
  sky: { top: string; bottom: string; moon: string };
  particles: ParticleKind;
  props: string[];
  /** Extra weight for terrains and skylines that suit the mythology. */
  terrain: Terrain[];
  skyline: Skyline[];
  /** Detail traits (face, jewellery, trims) this mythology leans toward; matched by trait value. */
  flair: string[];
}

const NIGHT = { top: '#07070f', bottom: '#151428' };

export const MYTHOS: Record<MythologyId, Mythos> = {
  greek: {
    id: 'greek', label: 'GREEK', metal: 'gold', accentHues: [210, 0, 40],
    headwear: { wreath: 4, circlet: 2, crown: 1, none: 3 },
    bodywear: { sash: 4, belt: 2, loincloth: 2, none: 2 },
    charms: { none: 5, beads: 2, bell: 1 },
    horns: { none: 3, curved: 3, ram: 3, nubs: 1 }, ears: { pointed: 3, round: 2, none: 2, droop: 1 },
    tails: { none: 3, tuft: 3, serpent: 1, thin: 2 }, wings: { none: 6, feather: 3 },
    ground: { top: '#4f7a3a', side: '#5a4634', grass: ['#5f8f43', '#77a650', '#3f6a33'], flowers: ['#f2efe2', '#d9b44a'] },
    sky: { ...NIGHT, moon: '#e9e2c6' }, particles: 'fireflies', props: ['column', 'column', 'olive', 'rock'],
    terrain: ['plinth', 'tiers'], skyline: ['ruins', 'hills'],
    flair: ['chain', 'cuffs', 'beard', 'zigzag', 'ridge', 'hoops', 'bones'],
  },
  norse: {
    id: 'norse', label: 'NORSE', metal: 'silver', accentHues: [210, 0, 190],
    headwear: { none: 4, circlet: 2, crown: 1 },
    bodywear: { cloak: 3, scarf: 3, belt: 2, loincloth: 1 },
    charms: { beads: 3, none: 3, bell: 1 },
    horns: { curved: 3, antlers: 3, spikes: 2, none: 2 }, ears: { pointed: 3, none: 2, round: 1 },
    tails: { none: 3, tuft: 2, thin: 2 }, wings: { none: 8, feather: 1 },
    ground: { top: '#dfe6ee', side: '#4b4a55', grass: ['#9fb0a0', '#c7d3d6', '#7d8f86'], flowers: ['#ffffff', '#a9c6e8'] },
    sky: { top: '#060912', bottom: '#14223a', moon: '#dce8f4' }, particles: 'snow', props: ['runestone', 'pine', 'pine', 'rock'],
    terrain: ['rocky', 'stump'], skyline: ['mountains', 'forest'],
    flair: ['beard', 'torc', 'bands', 'stripes', 'tufted', 'heavy', 'studs', 'fur'],
  },
  egyptian: {
    id: 'egyptian', label: 'EGYPTIAN', metal: 'gold', accentHues: [175, 210, 30],
    headwear: { crescent: 4, crown: 2, circlet: 2, spire: 1 },
    bodywear: { collar: 6, belt: 2, loincloth: 2 },
    charms: { beads: 3, none: 3, bell: 1 },
    horns: { none: 4, curved: 2, ram: 2 }, ears: { pointed: 4, none: 2, round: 1 },
    tails: { leaf: 3, thin: 2, tuft: 2, none: 2 }, wings: { none: 6, feather: 2, insect: 1 },
    ground: { top: '#c9a467', side: '#7a5838', grass: ['#9c8a4c', '#6f8a46'], flowers: ['#3fa3a0', '#e2c15a'] },
    sky: { top: '#0b0812', bottom: '#2a1d2c', moon: '#f1dca0' }, particles: 'sand', props: ['obelisk', 'pyramid', 'palm', 'rock'],
    terrain: ['plinth', 'tiers'], skyline: ['hills', 'spires'],
    flair: ['chain', 'cuffs', 'stripes', 'goat', 'gem', 'bands', 'slit', 'drops', 'caps'],
  },
  japanese: {
    id: 'japanese', label: 'JAPANESE', metal: 'bronze', accentHues: [355, 10, 220],
    headwear: { none: 4, circlet: 1, halo: 1 },
    bodywear: { sash: 3, scarf: 2, loincloth: 3, belt: 2 },
    charms: { talisman: 6, bell: 3, beads: 1 },
    horns: { spikes: 3, single: 3, curved: 2, nubs: 2, none: 2 }, ears: { fins: 2, pointed: 3, none: 2, gills: 1 },
    tails: { thin: 2, tuft: 2, none: 2, serpent: 1 }, wings: { none: 7, insect: 1, feather: 1 },
    ground: { top: '#3f6b3c', side: '#4b3a2f', grass: ['#4f8040', '#6c9a4c', '#2f5a33'], flowers: ['#f3b9c8', '#ffffff'] },
    sky: { ...NIGHT, moon: '#f1e8d0' }, particles: 'petals', props: ['torii', 'lantern', 'bamboo', 'rock'],
    terrain: ['pond', 'tiers'], skyline: ['mountains', 'forest'],
    flair: ['papers', 'mala', 'zigzag', 'long', 'heavy', 'tufts', 'bells', 'ribbon'],
  },
  chinese: {
    id: 'chinese', label: 'CHINESE', metal: 'gold', accentHues: [355, 140, 45],
    headwear: { crown: 2, spire: 2, circlet: 2, none: 3 },
    bodywear: { sash: 3, collar: 2, belt: 3, scarf: 1 },
    charms: { talisman: 4, bell: 2, beads: 2, none: 1 },
    horns: { antlers: 3, curved: 2, nubs: 2, none: 2 }, ears: { fins: 3, gills: 2, pointed: 2, none: 1 },
    tails: { serpent: 3, tuft: 2, leaf: 1, none: 1 }, wings: { none: 8, feather: 1 },
    ground: { top: '#406a48', side: '#4a3a30', grass: ['#4f8a52', '#6aa060'], flowers: ['#e8504a', '#f2d35a'] },
    sky: { ...NIGHT, moon: '#f6e3b0' }, particles: 'fireflies', props: ['lantern', 'pagoda', 'bamboo', 'rock'],
    terrain: ['pond', 'tiers'], skyline: ['mountains', 'spires'],
    flair: ['papers', 'barbels', 'chain', 'dots', 'mala', 'cuffs', 'whiskers', 'bulb'],
  },
  filipino: {
    id: 'filipino', label: 'FILIPINO', metal: 'gold', accentHues: [200, 350, 45],
    headwear: { none: 4, circlet: 2, wreath: 2, crown: 1 },
    bodywear: { loincloth: 4, sash: 2, belt: 2, scarf: 1 },
    charms: { beads: 3, talisman: 1, bell: 1, none: 3 },
    horns: { none: 4, curved: 2, spikes: 1, nubs: 1 }, ears: { fins: 3, pointed: 2, droop: 2, gills: 1 },
    tails: { serpent: 2, thin: 2, none: 3, leaf: 1 }, wings: { none: 5, bat: 3, feather: 1 },
    ground: { top: '#2f6a44', side: '#3e3226', grass: ['#3f8a4e', '#5aa25a', '#2a5c3a'], flowers: ['#ffffff', '#f5e7a0'] },
    sky: { top: '#050a10', bottom: '#10253a', moon: '#e6f0dc' }, particles: 'fireflies', props: ['balete', 'bamboo', 'rock', 'fern'],
    terrain: ['stump', 'pond'], skyline: ['forest', 'hills'],
    flair: ['beads', 'fangs', 'tufts', 'zigzag', 'rings', 'hoops', 'boar'],
  },
  celtic: {
    id: 'celtic', label: 'CELTIC', metal: 'bronze', accentHues: [130, 30, 200],
    headwear: { wreath: 3, circlet: 3, none: 3 },
    bodywear: { cloak: 4, scarf: 2, belt: 2 },
    charms: { bell: 2, beads: 2, none: 3 },
    horns: { antlers: 4, curved: 2, none: 2 }, ears: { pointed: 4, droop: 2, none: 1 },
    tails: { tuft: 2, thin: 2, none: 3 }, wings: { none: 5, insect: 3 },
    ground: { top: '#3f7a46', side: '#4a3b2c', grass: ['#4f9050', '#6cad5e', '#336b3c'], flowers: ['#f6f2d0', '#c9a4e8'] },
    sky: { top: '#060a0c', bottom: '#12261f', moon: '#e4f2e6' }, particles: 'motes', props: ['standingstone', 'standingstone', 'oak', 'mushroom'],
    terrain: ['disc', 'rocky'], skyline: ['hills', 'ruins'],
    flair: ['torc', 'stripes', 'tufted', 'spines', 'beard', 'hoops', 'ribbon', 'rings'],
  },
  slavic: {
    id: 'slavic', label: 'SLAVIC', metal: 'silver', accentHues: [355, 100, 30],
    headwear: { wreath: 3, none: 3, crown: 1 },
    bodywear: { cloak: 4, scarf: 4, sash: 1 },
    charms: { bell: 4, beads: 2, none: 2 },
    horns: { antlers: 5, curved: 2, nubs: 1, none: 1 }, ears: { pointed: 2, droop: 2, none: 2 },
    tails: { none: 4, tuft: 2, thin: 1 }, wings: { none: 8, feather: 1 },
    ground: { top: '#4b6b3a', side: '#3a2e25', grass: ['#5a7f42', '#74964f', '#3d5a30'], flowers: ['#e86b5f', '#f2efe2'] },
    sky: { top: '#06070a', bottom: '#191b22', moon: '#e9e6dc' }, particles: 'spores', props: ['birch', 'birch', 'mushroom', 'stump'],
    terrain: ['stump', 'disc'], skyline: ['forest', 'hills'],
    flair: ['diamonds', 'beads', 'beard', 'fur', 'bells', 'hook', 'warts', 'ribbon'],
  },
  hindu: {
    id: 'hindu', label: 'HINDU', metal: 'gold', accentHues: [350, 190, 30],
    headwear: { halo: 4, spire: 3, crown: 2 },
    bodywear: { belt: 3, sash: 3, collar: 2 },
    charms: { beads: 4, bell: 2, none: 1 },
    horns: { none: 5, nubs: 1, curved: 1 }, ears: { droop: 2, round: 2, pointed: 2, none: 1 },
    tails: { serpent: 3, thin: 2, none: 2 }, wings: { none: 7, feather: 1 },
    ground: { top: '#5d7a3c', side: '#6a4a33', grass: ['#6f8f42', '#88a84d'], flowers: ['#f08aa8', '#f5c542'] },
    sky: { top: '#0a0710', bottom: '#2a1630', moon: '#f6dcae' }, particles: 'petals', props: ['shrine', 'lotus', 'lotus', 'rock'],
    terrain: ['pond', 'plinth'], skyline: ['spires', 'hills'],
    flair: ['gem', 'septum', 'side', 'beads', 'mala', 'bells', 'bands', 'cuffs', 'drops'],
  },
  mesopotamian: {
    id: 'mesopotamian', label: 'MESOPOTAMIAN', metal: 'bronze', accentHues: [215, 30, 0],
    headwear: { spire: 3, crown: 3, circlet: 2, none: 1 },
    bodywear: { loincloth: 3, belt: 3, collar: 2, sash: 1 },
    charms: { beads: 3, none: 3 },
    horns: { curved: 3, ram: 3, nubs: 1, none: 1 }, ears: { pointed: 3, round: 2, none: 2 },
    tails: { tuft: 3, serpent: 1, none: 2, spade: 1 }, wings: { feather: 4, none: 4 },
    ground: { top: '#a98a5a', side: '#6e5034', grass: ['#8a8a48', '#6f7a3c'], flowers: ['#3a6fc0', '#e8d090'] },
    sky: { top: '#090810', bottom: '#2a2026', moon: '#efe0b4' }, particles: 'sand', props: ['ziggurat', 'palm', 'rock', 'tablet'],
    terrain: ['tiers', 'plinth'], skyline: ['ruins', 'hills'],
    flair: ['beard', 'cuffs', 'rings', 'zigzag', 'dots', 'goat', 'bony', 'caps'],
  },
  persian: {
    id: 'persian', label: 'PERSIAN', metal: 'gold', accentHues: [185, 215, 350],
    headwear: { crown: 3, crescent: 2, spire: 2, circlet: 2 },
    bodywear: { sash: 3, collar: 3, cloak: 2, belt: 2 },
    charms: { beads: 3, bell: 1, none: 3 },
    horns: { curved: 3, single: 2, none: 3 }, ears: { pointed: 4, none: 2 },
    tails: { leaf: 2, tuft: 2, spade: 2, none: 2 }, wings: { feather: 4, none: 4 },
    ground: { top: '#b89a68', side: '#6b5038', grass: ['#7d9248', '#a3a85a'], flowers: ['#d04a6a', '#38b0b0'] },
    sky: { top: '#080812', bottom: '#1e1838', moon: '#f2e6c4' }, particles: 'embers', props: ['firealtar', 'arch', 'cypress', 'rock'],
    terrain: ['plinth', 'crystal'], skyline: ['spires', 'mountains'],
    flair: ['chain', 'gem', 'hoops', 'diamonds', 'cuffs', 'drops', 'goatee'],
  },
  mesoamerican: {
    id: 'mesoamerican', label: 'MESOAMERICAN', metal: 'jade', accentHues: [160, 0, 45],
    headwear: { crown: 3, spire: 2, circlet: 2, none: 1 },
    bodywear: { collar: 4, loincloth: 4, belt: 2 },
    charms: { beads: 4, none: 2 },
    horns: { none: 4, spikes: 2, curved: 1 }, ears: { fins: 3, round: 2, pointed: 2 },
    tails: { serpent: 4, leaf: 2, none: 2 }, wings: { feather: 3, none: 5 },
    ground: { top: '#3d7044', side: '#5a4030', grass: ['#3f8a4a', '#62a856'], flowers: ['#e8a030', '#d03a5a'] },
    sky: { top: '#050a0a', bottom: '#122a26', moon: '#e8f0c8' }, particles: 'fireflies', props: ['steppyramid', 'stonehead', 'palm', 'rock'],
    terrain: ['tiers', 'pond'], skyline: ['forest', 'ruins'],
    flair: ['studs', 'septum', 'beads', 'fangs', 'zigzag', 'plates', 'frill', 'cuff'],
  },
  african: {
    id: 'african', label: 'AFRICAN', metal: 'bronze', accentHues: [25, 45, 0, 140],
    headwear: { circlet: 3, crown: 2, none: 3, spire: 1 },
    bodywear: { collar: 3, loincloth: 3, sash: 2, belt: 2 },
    charms: { beads: 5, bell: 1, none: 2 },
    horns: { curved: 3, spikes: 2, ram: 2, none: 2 }, ears: { round: 3, pointed: 2, droop: 1 },
    tails: { tuft: 4, thin: 2, none: 2 }, wings: { none: 7, feather: 1 },
    ground: { top: '#a68a4a', side: '#6a4630', grass: ['#a59a4a', '#7f8a3e', '#c2ad5c'], flowers: ['#e06a2a', '#f2d060'] },
    sky: { top: '#0a0710', bottom: '#2c1c26', moon: '#f4dcb0' }, particles: 'embers', props: ['baobab', 'rock', 'rock', 'drum'],
    terrain: ['rocky', 'disc'], skyline: ['hills', 'forest'],
    flair: ['rings', 'beads', 'hoops', 'dots', 'side', 'bands', 'cuff', 'tufts'],
  },
  malay: {
    id: 'malay', label: 'MALAY', metal: 'gold', accentHues: [45, 350, 160],
    headwear: { none: 3, circlet: 2, crown: 2, wreath: 1 },
    bodywear: { sash: 3, scarf: 2, loincloth: 2, belt: 2 },
    charms: { beads: 2, bell: 2, talisman: 1, none: 3 },
    horns: { none: 3, curved: 2, spikes: 2, nubs: 1 }, ears: { fins: 2, pointed: 3, droop: 2 },
    tails: { serpent: 2, thin: 2, none: 3 }, wings: { none: 5, bat: 3 },
    ground: { top: '#2f6640', side: '#3e3024', grass: ['#3a8048', '#58a052', '#2a5a36'], flowers: ['#f8f2e0', '#e05a6a'] },
    sky: { top: '#060a0c', bottom: '#11242a', moon: '#eef2dc' }, particles: 'fireflies', props: ['palm', 'bamboo', 'stilthouse', 'rock'],
    terrain: ['pond', 'stump'], skyline: ['forest', 'hills'],
    flair: ['papers', 'beads', 'hoops', 'fangs', 'zigzag', 'boar', 'sabre'],
  },
};

export const MYTHOLOGY_IDS = Object.keys(MYTHOS) as MythologyId[];

export const METALS: Record<MetalKind, string> = {
  gold: '#d9a63a', silver: '#c9ccd4', bronze: '#b8743a', jade: '#4fae8a', bone: '#e6dcc4',
};
