import { useRef, useState } from 'react';
import type { Genome } from '../v5/types';
import { normalizeName } from '../v5/rng';
import { idOf, type Find } from './album';
import type { Roll } from './links';
import { generateRandomName } from './names';
import { useModalFocus } from './useModalFocus';
import { Icon } from './Icon';

interface Props {
  album: Find[];
  genome: Genome;
  close: () => void;
  fuse: (donor?: Roll) => void;
}

export function Fusion({ album, genome, close, fuse }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  useModalFocus(dialog, close);
  const [name, setName] = useState('');
  const base = { name: genome.name, salt: genome.salt };
  const partner = { name: normalizeName(name), salt: 0 };
  const choices = album.filter(f => !f.donor && idOf(f) !== idOf(base) &&
    normalizeName(f.name).includes(partner.name));
  const identical = idOf(base) === idOf(partner);
  return <div className="sheet-backdrop" onClick={close}>
    <div className="sheet fusion" ref={dialog} role="dialog" aria-modal="true"
      aria-labelledby="fuse-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
      <div className="sheet-head">
        <h2 id="fuse-title"><Icon name="fuse"/> Fuse monsters</h2>
        <button className="px-icon" aria-label="Close" onClick={close}>×</button>
      </div>
      <p><strong>{base.name}</strong> keeps its face, body and rarity. Pick a partner to borrow its colors, skin, wings, tail and personality.</p>
      <form onSubmit={e => { e.preventDefault(); if (partner.name && !identical) fuse(partner); }}>
        <input maxLength={40} value={name} onChange={e => setName(e.target.value)}
          aria-label="Partner name" placeholder="Enter a second name" autoComplete="off"/>
        <button type="button" className="px-icon" aria-label="Random partner" onClick={() => setName(generateRandomName())}><Icon name="dice"/></button>
        <button className="px-btn hot" disabled={!partner.name || identical}>Fuse</button>
      </form>
      {identical && <p role="status">Pick a different name or roll.</p>}
      {choices.length > 0 && <>
        <h3>Or fuse with a saved roll</h3>
        <div className="partners">{choices.map(f =>
          <button key={idOf(f)} onClick={() => fuse({ name: f.name, salt: f.salt })}>
            {f.portrait ? <img loading="lazy" src={f.portrait} alt=""/> : <Icon name="monster"/>}
            <span>{f.name}</span><small>#{f.salt + 1}</small>
          </button>)}</div>
      </>}
      {genome.donor && <button className="px-btn unfuse" onClick={() => fuse()}>Restore {base.name}</button>}
      <div className="sheet-note">Fusions get their own album entry. Both originals stay unchanged.</div>
    </div>
  </div>;
}
