import type { Rarity } from '../v5/types';
import { RARITY_INK } from './card';

const RUNES = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';

/** The short summon ritual: two rune rings spin up around the name, then burst into the transition. */
export function Ritual({ name, rarity }: { name: string; rarity: Rarity }) {
  const outer = Array.from({ length: 24 }, (_, i) => RUNES[(i * 7 + name.length) % RUNES.length]);
  const inner = Array.from({ length: 14 }, (_, i) => RUNES[(i * 5 + name.charCodeAt(0)) % RUNES.length]);
  return (
    <div className="ritual" style={{color: RARITY_INK[rarity]}} aria-hidden="true">
      <svg viewBox="-100 -100 200 200" className="ritual-rings">
        <g className="ring ring-outer">
          <circle r="86" />
          {outer.map((r, i) => (
            <text key={i} transform={`rotate(${(i / outer.length) * 360}) translate(0 -74)`}>{r}</text>
          ))}
        </g>
        <g className="ring ring-inner">
          <circle r="56" />
          {inner.map((r, i) => (
            <text key={i} transform={`rotate(${(i / inner.length) * 360}) translate(0 -46)`}>{r}</text>
          ))}
        </g>
      </svg>
      <div className="ritual-name">{name.toUpperCase()}</div>
    </div>
  );
}
