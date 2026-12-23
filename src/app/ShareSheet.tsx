import { FoilCard } from './FoilCard';
import { useEffect, useRef, useState } from 'react';
import { CARD_FORMATS, renderCard, type CardFormat } from './card';
import { canvasToBlob, copyText, downloadCanvas, shareCardFile } from './share';
import { useModalFocus } from './useModalFocus';
import type { Genome } from '../v5/types';

interface Props { genome: Genome; art: HTMLCanvasElement; url: string; onClose: () => void; toast: (m: string) => void }

/** Trading card preview with share, download and link (the QR is printed on the card itself). */
export function ShareSheet({ genome, art, url, onClose, toast }: Props) {
  const foilUrl = url + '&card=1';
  const [format, setFormat] = useState<CardFormat>('portrait');
  const [preview, setPreview] = useState('');
  const card = useRef<HTMLCanvasElement | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useModalFocus(dialog, onClose);

  useEffect(() => {
    let alive = true;
    setPreview('');
    renderCard({ genome, art, url: foilUrl }, format).then((c) => {
      if (!alive) return;
      card.current = c;
      setPreview(c.toDataURL('image/png'));
    }).catch(() => alive && toast('The card could not be drawn'));
    return () => { alive = false; };
  }, [genome, art, foilUrl, format, toast]);

  const slug = `mythkin-${genome.name.replace(/\s+/g, '-')}`;
  const share = async () => {
    if (!card.current) return;
    const file = new File([await canvasToBlob(card.current)], `${slug}.png`, { type: 'image/png' });
    const r = await shareCardFile(file, `${genome.name} · Mythkin`);
    if (r === 'unsupported') { downloadCanvas(card.current, `${slug}.png`); toast('Sharing not supported here: card downloaded'); }
    else if (r === 'failed') toast('Sharing did not finish');
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={dialog} className="sheet" role="dialog" aria-modal="true" aria-label="Share this Mythkin" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>SHARE</h2>
          <button className="px-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="sheet-card">
          {preview ? <FoilCard genome={genome} src={preview} format={format} /> : <div className="sheet-wait">DRAWING CARD…</div>}
        </div>
        <div className="seg" role="radiogroup" aria-label="Card format">
          {CARD_FORMATS.map((f) => (
            <button key={f.id} role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)}>{f.label.toUpperCase()}</button>
          ))}
        </div>
        <div className="sheet-actions">
          <button className="px-btn hot" disabled={!preview} onClick={share}>SHARE CARD</button>
          <button className="px-btn" disabled={!preview} onClick={() => { downloadCanvas(card.current!, `${slug}.png`); toast('Card saved'); }}>DOWNLOAD</button>
          <button className="px-btn" onClick={async () => toast((await copyText(foilUrl)) ? 'Link copied' : 'Could not copy')}>COPY LINK</button>
        </div>
        <p className="sheet-note">Copy the link or scan the QR to tilt the foil card. Share and download save a still PNG.</p>
      </div>
    </div>
  );
}
