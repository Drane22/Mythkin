import { useEffect, useRef, useState } from 'react';
import { useModalFocus } from './useModalFocus';
import { stream } from '../v5/rng';
import type { Genome } from '../v5/types';
import type { Voice } from '../v5/voice';

interface Props {
  genome: Genome;
  image: string;
  best: number;
  record: (score: number) => void;
  voice: Voice;
  sound: boolean;
  toggleSound: () => void;
  close: () => void;
}

const shapes = ['◆', '●', '▲', '✦'];
const names = ['Diamond','Circle','Triangle','Star'];
type Phase = 'ready' | 'listen' | 'play' | 'miss' | 'won';

export function Echo({genome, image, best, record, voice, sound, toggleSound, close}: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  useModalFocus(dialog, close);
  const [phase, setPhase] = useState<Phase>('ready');
  const [notes, setNotes] = useState<number[]>([]);
  const [position, setPosition] = useState(0);
  const [lit, setLit] = useState(-1);
  const [attempt, setAttempt] = useState(0);
  const release = useRef(0);
  const completed = phase === 'won' ? 8 : Math.max(0, notes.length-2);
  const label = {ready:'Repeat the melody',listen:'Watch closely',play:'Your turn',miss:'Almost!',won:'Perfect echo!'}[phase];

  function begin(round: number, run = attempt) {
    const rng = stream(genome.seed, 'echo-' + run);
    setNotes(Array.from({ length:round+1 }, () => rng.int(0,3)));
    setPosition(0);
    setLit(-1);
    setPhase('listen');
  }

  useEffect(() => {
    if (phase !== 'listen') return;
    const timers: number[] = [];
    const beat = 670 - notes.length * 22;
    notes.forEach((key,i) => {
      timers.push(window.setTimeout(() => {
        setLit(key);
        voice.note(key);
      }, 550+i*beat));
      timers.push(window.setTimeout(() => setLit(-1), 550+i*beat+beat*.65));
    });
    timers.push(window.setTimeout(() => setPhase('play'),550+notes.length*beat));
    return () => timers.forEach(clearTimeout);
  }, [phase, notes, voice]);

  useEffect(() => () => clearTimeout(release.current), []);

  function play(key:number) {
    if (phase !== 'play') return;
    clearTimeout(release.current);
    setLit(key);
    voice.note(key);
    release.current = window.setTimeout(() => setLit(-1), 205);
    if (notes[position] !== key) {
      setPhase('miss');
      return;
    }
    if (position+1 < notes.length) { setPosition(position+1); return; }
    const score = notes.length-1;
    if (score > best) record(score);
    if (score === 8) {
      setPhase('won');
      voice.fanfare(genome.rarity, genome.shiny);
    } else begin(score+1);
  }

  return <div className="sheet-backdrop" onClick={close}>
    <div className="sheet echo" ref={dialog} role="dialog" aria-label="Echo game" tabIndex={-1} aria-modal="true"
      onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        if (!e.repeat && /^[1-4]$/.test(e.key)) {
          e.preventDefault();
          play(Number(e.key)-1);
        }
      }}>
      <div className="sheet-head">
        <h2>Echo</h2>
        <button className="book-link" aria-pressed={sound} onClick={toggleSound}>{sound?'♫ Sound on':'Sound off'}</button>
        <button className="px-icon" aria-label="Close" onClick={close}>✕</button>
      </div>
      <div className="echo-score"><span>Round {Math.min(8, completed+1)} / 8</span><span>Best {best} / 8</span></div>
      <img className="echo-art" alt={genome.name} src={image} data-lit={lit >= 0}/>
      <h3 role="status">{label}</h3>
      {phase === 'ready' ? <p>Watch {genome.name} play two notes. Tap the same symbols in order or use keys 1–4. Each round adds a note.</p> :
       phase === 'won' ? <p>You matched all eight melodies with {genome.name}!</p> :
       phase === 'miss' ? <p>Next was {shapes[notes[position]]} {names[notes[position]]}. You cleared {completed} of 8 rounds.</p> :
       <div className="echo-track" aria-label={position+' correct out of '+notes.length}>
          {notes.map((key,i) => <span key={i}>{i<position ? shapes[key] : '·'}</span>)}
       </div>}
      <div className="notes">{shapes.map((symbol,i) =>
        <button key={i} data-lit={lit === i} aria-label={names[i]+' '+(i+1)} aria-disabled={phase !== 'play'}
          onClick={() => play(i)}>{symbol}<small>{i+1}</small></button>)}</div>
      {phase === 'ready' || phase === 'miss' || phase === 'won' ?
        <button className="px-btn hot" onClick={() => {
          const run = phase === 'ready' ? attempt : attempt+1;
          setAttempt(run);
          begin(1,run);
        }}>{phase === 'ready' ? 'Start' : 'Play again'}</button> :
        <button className="px-btn" disabled={phase !== 'play'} onClick={() => {setPosition(0);setPhase('listen');}}>Hear again</button>}
    </div>
  </div>;
}
