import { generateGenome } from '../v5/genome';
import type { Genome } from '../v5/types';

// The logo's little horned bat waits at the shrine before the first summon.
// A separate seed keeps the preview out of the cache for named creatures.
export function mascot(): Genome {
  const g = generateGenome('Pip');
  return {
    ...g, seed: 'shrine:mascot', mythology: 'celtic', temperament: 'playful',
    palette: {
      ...g.palette, skin: '#b08aff', skinShade: '#6f459d', belly: '#ffedcb',
      pupil: '#231335', horn: '#ffba40', accent: '#fd7898', accent2: '#ffca65',
      mouth: '#421635', tongue: '#fa7c90', metal: '#ffcf57',
    },
    head: { shape:'bean', size:.59, w:1.13, h:.93, d:.95, jaw:.12, top:0, square:2.35, taper:0, snout:0, tilt:0 },
    eyes: { layout:'pair', style:'beady', size:.245, height:.06, spread:.49, giant:false },
    glowEyes:false, marks:'cheeks',
    mouth: { style:'fangs', width:.44, height:.23, drop:-.28, teeth:2, crooked:0, tongue:0, smile:.45, skew:0, rest:.85 },
    face: { brow:'none', browTilt:0, cheeks:'none', nose:'none', lids:'none', lidAmount:0, bags:false,
      chin:'none', crest:'tuft', whiskers:'none', forehead:'none', warts:0, lips:0, sockets:0, lashes:false, stalks:false },
    dental: { kind:'cone', tusks:'none', drool:false },
    ears: { style:'pointed', size:.95, angle:.2 },
    horns: { style:'curved', size:1.15, spread:.82, curl:.45, asym:0 },
    extras: { earShape:'base', earDeco:'none', hornDeco:'none', hornRings:0 },
    body: { shape:'round', w:.42, h:.53, neck:0 }, belly:true,
    arms: { style:'stub', count:2, length:.48, thick:.095, hand:'mitten', fingers:3 },
    legs: { style:'stubby', length:.22, thick:.06, stance:.19 },
    wings: { style:'bat', size:1.18 }, tail: { style:'spade', length:.95 },
    anatomy: { chest:'none', spine:'none', shoulders:'none', navel:false, claws:false, knuckles:false, tailTip:'none' },
    adorn: { necklace:'none', wrists:'none', ankles:'none', noseRing:'none', trim:'none', tatters:0, papers:0 },
    headwear:'none', bodywear:'scarf', charms:{ style:'bell', count:1 },
    mutations:[], effects:[], shiny:false, skin:'smooth', wear:0, aura:'none',
    scene: { terrain:'disc', sky:'dusk', moon:'crescent', skyline:'forest', clouds:false, decor:['mushrooms','crystals'] },
  };
}
