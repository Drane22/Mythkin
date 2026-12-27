import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { POSES, type Pose } from '../v5/pose';
import type { Stage } from '../v5/stage';
import type { Genome } from '../v5/types';
import { FRAME_IDS, printUrl, type Frame, type Print } from './print';
import { displayName } from './links';
import { FoilCard } from './FoilCard';
import { CARD_FORMATS, FRAMES, renderCard, type CardFormat } from './card';
import { canvasToBlob, copyText, downloadCanvas, shareCardFile } from './share';
import { useModalFocus } from './useModalFocus';
import './studio.css';

interface Props { genome: Genome; stage: Stage; initial: Print; url: string; onClose: () => void; toast: (m: string) => void }

function FrameIcon({ frame }: { frame: Frame }) {
  const { colors, stamp } = FRAMES[frame];
  return <svg viewBox="0 0 11 11" width="22" height="22" shapeRendering="crispEdges" aria-hidden="true">
    {stamp.map((row, y) => [...row].map((cell, x) => cell === '.' ? null :
      <rect key={y*11+x} x={x} y={y} width="1" height="1" fill={colors[Number(cell) - 1]}/>))}
  </svg>;
}

export function ShareSheet({ genome, stage, initial, url, onClose, toast }: Props) {
  const [format, setFormat] = useState<CardFormat>(initial.format);
  const [pose, setPose] = useState<Pose>(initial.pose);
  const [angle, setAngle] = useState(initial.angle);
  const [frame, setFrame] = useState<Frame>(initial.frame ?? 'classic');
  const foilUrl = printUrl(url, {format, pose, angle, frame});
  const [print, setPrint] = useState<{canvas: HTMLCanvasElement; src: string; format: CardFormat; url: string}>();
  const [failed, setFailed] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const ready = print?.url === foilUrl;
  const dialog = useRef<HTMLDivElement>(null);
  useModalFocus(dialog, onClose);

  useEffect(() => {
    let alive = true;
    // Coalesce changes to the camera. The last complete print remains visible until the new one is ready.
    setFailed('');
    const timer = window.setTimeout(async () => {
      try {
        const art = stage.photograph(pose, angle);
        const canvas = await renderCard({genome, art, url: foilUrl, frame, subjectHeight: stage.focus()?.size}, format);
        if (alive) setPrint({canvas, src: canvas.toDataURL('image/png'), format, url: foilUrl});
      } catch {
        if (alive) setFailed(foilUrl);
      }
    }, 55);
    return () => { alive = false; clearTimeout(timer); };
  }, [genome, stage, pose, angle, foilUrl, format, frame, attempt]);

  const title = displayName(genome);
  const filename = `mythkin-${title.replace(/\s+/g, '-')}-${frame}.png`;
  const share = async () => {
    if (!ready || sharing) return;
    setSharing(true);
    try {
      const file = new File([await canvasToBlob(print.canvas)], filename, { type: 'image/png' });
      const r = await shareCardFile(file, `${title} · Mythkin`);
      if (r === 'unsupported') { downloadCanvas(print.canvas, filename); toast('Sharing unavailable. Card downloaded.'); }
      else if (r === 'failed') toast('Sharing did not finish');
    } catch {
      toast('Could not create the file. Try Download.');
    } finally { setSharing(false); }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={dialog} className="sheet studio" role="dialog" aria-modal="true" aria-label="Share this Mythkin" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Card studio</h2>
          <button className="px-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="studio-layout">
          <div className="sheet-card" aria-busy={!ready && failed !== foilUrl} style={{'--glint': FRAMES[frame].colors[1]} as CSSProperties}>
            {failed === foilUrl ? <div role="alert">Couldn’t draw the card. <button className="flip" onClick={() => setAttempt(v => v+1)}>Try again</button></div>
              : print ? <FoilCard key={print.url} genome={genome} src={print.src} format={print.format} />
                : <div className="sheet-wait" role="status">Drawing card…</div>}
          </div>
          <div className="studio-controls">
            <div>
              <h3>Frame</h3>
              <div className="frame-options" role="group" aria-label="Card frame">
                {FRAME_IDS.map(id => <button key={id} data-frame={id} aria-pressed={id === frame}
                  onClick={() => setFrame(id)} style={{'--frame': FRAMES[id].base} as CSSProperties}>
                  <FrameIcon frame={id}/>{FRAMES[id].label}
                </button>)}
              </div>
            </div>
            <div>
              <h3>Pose &amp; angle</h3>
              <div className="photo-tools">
                <select aria-label="Card pose" value={pose} onChange={e => setPose(e.target.value as Pose)}>
                  {POSES.map(p => <option key={p}>{p}</option>)}
                </select>
                <button aria-label="Turn left" disabled={angle <= -65} onClick={() => setAngle(a => Math.max(-65,a-15))}>‹</button>
                <button aria-label="Face forward" title="Face forward" onClick={() => setAngle(0)}>{angle}°</button>
                <button aria-label="Turn right" disabled={angle >= 65} onClick={() => setAngle(a => Math.min(65,a+15))}>›</button>
              </div>
            </div>
            <div>
              <h3>Format</h3>
              <div className="seg" role="radiogroup" aria-label="Card format">
                {CARD_FORMATS.map(f => (
                  <button key={f.id} role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)}>
                    <span aria-hidden="true" style={{aspectRatio: f.w/f.h}}/>{f.label.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="sheet-actions">
                <button className="px-btn hot" disabled={!ready || sharing} onClick={share}>{sharing ? 'Sharing…' : 'Share card'}</button>
                <button className="px-btn" disabled={!ready} onClick={() => { if (ready) downloadCanvas(print.canvas, filename); toast('Card saved'); }}>Download</button>
                <button className="px-btn" onClick={async () => toast((await copyText(foilUrl)) ? 'Link copied' : 'Could not copy')}>Copy link</button>
              </div>
              <p className="sheet-note">Share or save the front as a PNG. The link and QR open the interactive card.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
