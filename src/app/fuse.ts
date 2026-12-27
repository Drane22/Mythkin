import { generateGenome } from '../v5/genome';
import type { Genome } from '../v5/types';
import type { Summon } from './links';

// Keep the original two rolls as the recipe. A later fusion replaces the donor
// so even a long session needs only two name/roll pairs in a shared link.
export function summonGenome({ name, salt, donor }: Summon): Genome {
  const base = generateGenome(name, salt);
  if (!donor) return base;
  const other = generateGenome(donor.name, donor.salt);
  return {
    ...base,
    donor: { name: other.name, salt: other.salt },
    seed: base.seed + '+' + other.seed,
    palette: other.palette,
    skin: other.skin,
    wear: other.wear,
    wings: other.wings,
    tail: other.tail,
    anatomy: { ...base.anatomy, tailTip: other.anatomy.tailTip },
    voice: other.voice,
    temperament: other.temperament,
  };
}
