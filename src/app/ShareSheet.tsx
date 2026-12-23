import { POSES, type Pose } from '../v5/pose';
import type { Stage } from '../v5/stage';
import { printUrl, type Print } from './print';
import { FoilCard } from './FoilCard';
import { useEffect, useRef, useState } from 'react';
import { CARD_FORMATS, renderCard, type CardFormat } from './card';
import { canvasToBlob, copyText, downloadCanvas, shareCardFile } from './share';
import { useModalFocus } from './useModalFocus';
import type { Genome } from '../v5/types';

interface Props { genome: Genome; stage: Stage; initial: Print; url: string; onClose: () => void; toast: (m: string) => void }

/** Trading card preview with share, download and link (the QR is printed on the card itself). */
export function ShareSheet({ genome, stage, initial, url, onClose, toast }: Props) {
  const [format, setFormat] = useState<CardFormat>(initial.format);
  const [pose, setPose] = useState<Pose>(initial.pose);
  const [angle, setAngle] = useState(initial.angle);
  const foilUrl = printUrl(url, {format, pose, angle});
  const [printedFormat, setPrintedFormat] = useState(initial.format);
  const [ready, setReady] = useState('');
  const [preview, setPreview] = useState('');
  const card = useRef<HTMLCanvasElement | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useModalFocus(dialog, onClose);

  useEffect(() => {
    let alive = true;
    // Coalesce rapid pose changes. Keep the last print visible while its replacement is drawn.
    const timer = window.setTimeout(async () => {
      try {
        const art = stage.photograph(pose, angle);
        const canvas = await renderCard({genome, art, url: foilUrl}, format);
        if (!alive) return;
        card.current = canvas;
        setPreview(canvas.toDataURL('image/png'));
        setPrintedFormat(format);
        setReady(foilUrl);
      } catch {
        if (alive) toast('The card could not be drawn');
      }
    }, 55);
    return () => { alive = false; clearTimeout(timer); };
  }, [genome, stage, pose, angle, foilUrl, format, toast]);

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
        <div className="sheet-card" aria-busy={ready !== foilUrl}>
          {preview ? <FoilCard key={ready} genome={genome} src={preview} format={printedFormat} /> : <div className="sheet-wait">DRAWING CARD…</div>}
        </div>
        <div className="photo-tools">
          <select aria-label="Card pose" value={pose} onChange={e => setPose(e.target.value as Pose)}>
            {POSES.map(p => <option key={p}>{p}</option>)}
          </select>
          <button aria-label="Turn left" disabled={angle <= -65} onClick={() => setAngle(a => Math.max(-65,a-15))}>‹</button>
          <button aria-label="Face forward" onClick={() => setAngle(0)}>{angle}°</button>
          <button aria-label="Turn right" disabled={angle >= 65} onClick={() => setAngle(a => Math.min(65,a+15))}>›</button>
        </div>
        <div className="seg" role="radiogroup" aria-label="Card format">
          {CARD_FORMATS.map((f) => (
            <button key={f.id} role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)}>{f.label.toUpperCase()}</button>
          ))}
        </div>
        <div className="sheet-actions">
          <button className="px-btn hot" disabled={ready !== foilUrl} onClick={share}>SHARE CARD</button>
          <button className="px-btn" disabled={ready !== foilUrl} onClick={() => { downloadCanvas(card.current!, `${slug}.png`); toast('Card saved'); }}>DOWNLOAD</button>
          <button className="px-btn" onClick={async () => toast((await copyText(foilUrl)) ? 'Link copied' : 'Could not copy')}>COPY LINK</button>
        </div>
        <p className="sheet-note">Copy the link or scan the QR to tilt the foil card. Share and download save a still PNG.</p>
      </div>
    </div>
  );
}
