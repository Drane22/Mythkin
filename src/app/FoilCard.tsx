import { useRef, type CSSProperties, type PointerEvent } from 'react';
import type { Genome, Rarity } from '../v5/types';
import { RARITY_INK, type CardFormat } from './card';

const finish: Record<Rarity, [string, string, number]> = {
  COMMON: ['Satin silver', '#8191b4, #fff, #b3c5da', .16],
  UNCOMMON: ['Jade silk', '#18a58c, #d8ffa6, #70facc', .24],
  RARE: ['Glacial foil', '#007aff, #b5ffff, #7060ff', .32],
  EPIC: ['Amethyst foil', '#7147ff, #ffc9ff, #cc38ff', .38],
  LEGENDARY: ['Sun gold', '#e8780c, #fff291, #ffbb29, #fffbd5', .46],
  MYTHIC: ['Prismatic foil', '#ff65b8, #ffe881, #95ffcc, #70cbff, #e879ff', .52],
  FORBIDDEN: ['Obsidian flare', '#550024, #ff2317, #ffce7a, #e3006c, #37014a', .54],
};

export function FoilCard({ genome, src, format }: { genome: Genome; src: string; format: CardFormat }) {
  const face = useRef<HTMLDivElement>(null);
  const [name, spectrum, strength] = finish[genome.rarity];
  const tilt = (x = 0, y = 0, active = false) => {
    const el = face.current!;
    el.dataset.active = String(active);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.style.transform = reduced ? 'none' : 'rotateX(' + (-y*13) + 'deg) rotateY(' + (x*16) + 'deg)';
    el.style.setProperty('--lit-x', (50 + x*48) + '%');
    el.style.setProperty('--lit-y', (50 + y*48) + '%');
    el.style.setProperty('--sweep', (50 - x*36 - y*14) + '%');
  };
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const axis = (v: number) => Math.max(-1, Math.min(1, 2*v-1));
    tilt(axis((e.clientX-box.left)/box.width), axis((e.clientY-box.top)/box.height), true);
  };
  return <>
    <div className="foil-zone" data-format={format} role="group" tabIndex={0}
      aria-label="Tilt trading card with pointer or arrow keys. Press Home to reset."
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); point(e); }}
      onPointerMove={point} onPointerLeave={() => tilt()} onPointerCancel={() => tilt()}
      onPointerUp={() => tilt()} onBlur={() => tilt()}
      onKeyDown={e => {
        if (e.key === 'Home') tilt();
        if (!e.key.startsWith('Arrow')) return;
        e.preventDefault();
        tilt(Number(e.key === 'ArrowRight')-Number(e.key === 'ArrowLeft'),
          Number(e.key === 'ArrowDown')-Number(e.key === 'ArrowUp'), true);
      }}>
      <div className="foil-face" ref={face} data-shiny={genome.shiny}
        style={{'--foil': spectrum, '--power': strength, '--edge': RARITY_INK[genome.rarity]} as CSSProperties}>
        <img draggable={false} src={src} alt={genome.name + ' · ' + genome.rarity + ' trading card'} />
        <i className="foil-film"/><i className="foil-glare"/>
      </div>
    </div>
    <p className="foil-label">{genome.shiny ? 'Shiny · ' : ''}{name} · Drag to tilt</p>
  </>;
}
