import { MYTHOLOGY_IDS } from '../v5/mythos';
import { RARITIES } from '../v5/types';
import type { Find } from './album';

export function stamps(album: Find[]) {
  const myths = new Set(album.map(f => f.mythology));
  const tiers = new Set(album.map(f => f.rarity));
  const rolls = new Map<string,number>();
  let best = 0, most = 0;
  for (const f of album) {
    const count = (rolls.get(f.name) ?? 0) + 1;
    rolls.set(f.name, count);
    most = Math.max(most, count);
    best = Math.max(best, f.best);
  }
  return [
    {mark:'◆', title:'First steps', task:'Collect three monsters', goal:3, score:album.length},
    {mark:'⚄', title:'Many faces', task:'Find five rolls of one name', goal:5, score:most},
    {mark:'♫', title:'In tune', task:'Clear four Echo rounds', goal:4, score:best},
    {mark:'☽', title:'Night walk', task:'Meet seven mythologies', goal:7, score:myths.size},
    {mark:'✦', title:'Stargazer', task:'Discover a shiny', goal:1, score:Number(album.some(f => f.shiny))},
    {mark:'♛', title:'Maestro', task:'Finish Echo', goal:8, score:best},
    {mark:'✧', title:'Spectrum', task:'Collect every rarity', goal:RARITIES.length, score:tiers.size},
    {mark:'☀', title:'World tour', task:'Meet every mythology', goal:MYTHOLOGY_IDS.length, score:myths.size},
  ];
}
