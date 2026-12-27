import { MYTHOLOGY_IDS } from '../v5/mythos';
import { normalizeName } from '../v5/rng';
import { RARITIES } from '../v5/types';
import type { Find } from './album';

export function stamps(album: Find[]) {
  const myths = new Set(album.map(f => f.mythology));
  const tiers = new Set(album.map(f => f.rarity));
  const rolls = new Map<string,Set<number>>();
  let favorites = 0, most = 0;
  for (const f of album) {
    const key = normalizeName(f.name);
    // Fusing a roll with several partners still counts as one roll.
    const salts = rolls.get(key) ?? new Set<number>();
    salts.add(f.salt);
    rolls.set(key, salts);
    most = Math.max(most, salts.size);
    if (f.favorite) favorites++;
  }
  return [
    {mark:'◆', title:'First steps', task:'Collect three monsters', goal:3, score:album.length},
    {mark:'⚄', title:'Many faces', task:'Find five rolls of one name', goal:5, score:most},
    {mark:'★', title:'Inner circle', task:'Star three favorites', goal:3, score:favorites},
    {mark:'☽', title:'Night walk', task:'Meet seven mythologies', goal:7, score:myths.size},
    {mark:'✦', title:'Stargazer', task:'Discover a shiny', goal:1, score:Number(album.some(f => f.shiny))},
    {mark:'♛', title:'Curator', task:'Collect 25 monsters', goal:25, score:album.length},
    {mark:'✧', title:'Spectrum', task:'Collect every rarity', goal:RARITIES.length, score:tiers.size},
    {mark:'☀', title:'World tour', task:'Meet every mythology', goal:MYTHOLOGY_IDS.length, score:myths.size},
  ];
}
