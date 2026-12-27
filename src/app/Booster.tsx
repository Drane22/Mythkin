import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { generateGenome } from '../v5/genome';
import { MYTHOS, MYTHOLOGY_IDS } from '../v5/mythos';
import { Stage } from '../v5/stage';
import { RARITIES, type Genome, type MythologyId } from '../v5/types';
import type { Voice } from '../v5/voice';
import { idOf, pack, portrait, type Find } from './album';
import { RARITY_INK } from './card';
import type { Summon } from './links';
import './booster.css';
import { Seal } from './Seal';

type Pull = { genome: Genome; image?: string; sprite?: string };
export type PackProps = {
  day: string;
  voice: Voice;
  sound: boolean;
  toggleSound: () => void;
  claim: (cards: Pull[]) => void;
  savePortrait: (g: Genome, image: string) => void;
  choose: (s: Summon, fresh: boolean) => void;
  album: Find[];
};

function Beast() {
  return <svg viewBox="0 0 100 78" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#58fffa" d="M0 2l24 18-6-1 15 22L1 14l12 4zm100 0L76 20l6-1-15 22 32-27-12 4zM0 58l32-16-9 16 4-1-22 19 10-17zM100 58L68 42l9 16-4-1 22 19-10-17z"/>
    {[false,true].map(flip=><g key={String(flip)} transform={flip?'translate(100 0) scale(-1 1)':undefined}>
      <path fill="#170f35" d="M51 14H35v6h-7v-5h-6V8h-5V2h-7v24h5v9h7v5H11v6h6v5h8v10h6v6h8v6h12z"/>
      <path fill="#ffba42" d="M13 9h3v4h4v6h5v5h9v8H22v-5h-5v-5h-4z"/>
      <path fill="#fffab0" d="M13 9h3v5h4v6h5v4h-6v-4h-3v-4h-3z"/>
      <path fill="#994afa" d="M50 16H37v6h-5v6h-5v8h-3v5h-6v3h8v5h5v9h5v6h6v5h8z"/>
      <path fill="#e383ff" d="M38 19h12v6H40v4h-7v-5h5zM26 36h4v4h-4z"/>
      <path fill="#250d43" d="M50 39h-8v-4h-8v-4h-6v10h4v7h6v6h-4v6h6v5h10z"/>
      <path fill="#56ffed" d="M31 37h5v3h8v3h4v6H38v-4h-4v-4h-3z"/>
      <path fill="#fff" d="M37 41h5v3h3v3h-5v-3h-3zm3 15h4v6h-4z"/>
      <path fill="#ff688b" d="M46 62h4v3h-4z"/>
    </g>)}
    <path fill="#ffcf59" d="M36 4h4v4h5V5h3V0h4v5h3v3h5V4h4v12H36zM48 23h4v4h3v4h-3v4h-4v-4h-3v-4h3z"/>
  </svg>;
}

// Search real rolls so a themed card still reproduces from its name and number.
function drawPack(edition: string, myth: MythologyId | '') {
  return pack(edition).map(({name, salt}) => {
    let g = generateGenome(name, salt);
    if (myth) {
      for (let step = 1; g.mythology !== myth && step < 10000; step++) {
        g = generateGenome(name, (salt + step) % 10000);
      }
    }
    return g;
  }).sort((a,b) => RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity));
}

function Burst({power}: {power:number}) {
  return <span className="rip-burst" aria-hidden="true">{Array.from({length:16+power*6},(_,i) =>
    <i key={i} style={{transform:'rotate('+i*137.5+'deg)'}}><b style={{animationDelay:(i%5)*18+'ms', '--reach':(106+i*17%68)+'%'} as CSSProperties}/></i>)}</span>;
}

function Face({pull}: {pull:Pull}) {
  const {genome:g,image} = pull;
  return <span className="rip-face" data-full={!!pull.sprite} data-rank={g.rarity} style={{'--tier':RARITY_INK[g.rarity]} as CSSProperties}>
    <strong>{g.name}</strong>
    {pull.sprite ? <><i className="card-sun"/><img draggable={false} alt="" src={pull.sprite}/></> : image ? <img draggable={false} alt="" src={image}/> : <Beast/>}
    <small>{MYTHOS[g.mythology].label} · {g.temperament}</small>
    <b>{g.shiny && 'Shiny '}{g.rarity}</b>
  </span>;
}

export function Booster({day, album, voice, sound, toggleSound, claim, choose, savePortrait}: PackProps) {
  const [edition,setEdition] = useState(day);
  const [theme,setTheme]=useState(0);
  const [myth,setMyth] = useState<MythologyId | ''>('');
  const [nextMyth,setNextMyth] = useState<MythologyId | ''>('');
  const cards = useMemo(() => drawPack(edition, myth), [edition, myth]);
  const [index,setIndex] = useState(()=>cards.every(g=>album.some(f=>idOf(f)===idOf(g))) ? 3 : -1);
  const [art,setArt] = useState<Record<string,string>>({});
  const [sprites,setSprites] = useState<Record<string,string>>({});
  const [scratched,setScratched]=useState(false);
  const covered=index===2&&!scratched;
  const [failed,setFailed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const pipeline = useRef(Promise.resolve());
  const opened = useRef(index !== -1);
  const surface = useRef<HTMLButtonElement>(null);
  const flap = useRef<HTMLSpanElement>(null);
  const drag = useRef<{id:number; x:number; time:number; width:number; tick:number} | null>(null);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pulls = cards.map(genome=>({genome,sprite:sprites[genome.seed],image:art[genome.seed] ?? album.find(f=>idOf(f)===idOf(genome))?.portrait}));
  const sealed = index === -1;
  const current = pulls[index];
  const showing = current && (current.image || failed);
  const power = current ? RARITIES.indexOf(current.genome.rarity) + Number(current.genome.shiny) : 0;

  // Prepare just three stills, sequentially, while the main stage is paused.
  useEffect(()=>{
    return () => { stage.current?.dispose(); stage.current = null; };
  },[]);
  useEffect(()=>{
    let cancelled = false;
    async function prepare() {
      try {
        for (const g of cards) {
          if (cancelled) return;
          const st = stage.current ??= new Stage(host.current!, {interactive:false,reducedMotion:true});
          await st.present(g,0,0);
          if (cancelled) return;
          st.snapshot(.25);
          const image = portrait(st.capture(false));
          const sprite=st.cutout();
          setSprites(old=>({...old,[g.seed]:sprite}));
          setArt(old=>({...old,[g.seed]:image}));
          if (opened.current && !album.some(f=>idOf(f)===idOf(g) && f.portrait)) savePortrait(g,image);
        }
      } catch { if (!cancelled) setFailed(true); }
    }
    const frame = requestAnimationFrame(()=>{ pipeline.current = pipeline.current.then(prepare); });
    return ()=>{ cancelled=true; cancelAnimationFrame(frame); };
  },[cards]);

  function anotherPack() {
    opened.current = false;
    setTheme((theme+1)%3);
    setMyth(nextMyth);
    setArt({});
    setSprites({});
    setScratched(false);
    setFailed(false);
    setIndex(-1);
    setEdition(day+'-'+crypto.getRandomValues(new Uint32Array(1))[0]);
  }

  function open(all=false) {
    if (opened.current) return;
    opened.current = true;
    claim(pulls);
    voice.foil('rip');
    setIndex(all?3:0);
  }
  useEffect(()=>{
    if (!showing || covered) return;
    const id=window.setTimeout(()=>voice.fanfare(cards[index].rarity,cards[index].shiny),index===0?160:30);
    return ()=>clearTimeout(id);
  },[index,!!showing,covered,voice,cards]);

  function next() {
    voice.foil('flick');
    setIndex(index+1);
  }
  function reset() {
    drag.current=null;
    if (flap.current) flap.current.style.transform='';
    if (surface.current) surface.current.style.transform='';
  }
  function advance(dx:number) {
    const el = surface.current;
    if (showing && el && !reduced) {
      const ghost = el.querySelector('.rip-face')!.cloneNode(true) as HTMLElement;
      ghost.setAttribute('aria-hidden','true');
      el.parentElement!.appendChild(ghost);
      const sign=dx<0?-1:1;
      ghost.animate([{transform:el.style.transform || 'none'}, {transform:'translate('+sign*140+'%,-24%) rotate('+sign*27+'deg)',opacity:0}],
        {duration:245,easing:'cubic-bezier(.25,1,.5,1)'}).finished.then(()=>ghost.remove());
    }
    if (sealed && flap.current && !reduced) {
      const strip=flap.current;
      strip.animate([{transform:strip.style.transform || 'none'}, {
        transform:'translate('+(dx<0?-95:95)+'%,-160%) rotate('+(dx<0?-33:33)+'deg)', opacity:0,
      }],{duration:360,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
    }
    reset();
    if (sealed) open(); else next();
  }
  return <section className="booster" data-theme={theme} data-phase={sealed?'pack':index===3?'all':'card'}
    style={{'--glow':current && !covered ? RARITY_INK[current.genome.rarity] : '#93dbcf'} as CSSProperties}>
    <div ref={host} className="rip-studio" aria-hidden="true"/>
    <div className="rip-heading">
      <span>{edition===day?'Daily pack':myth ? MYTHOS[myth].label+' pack' : 'Free pack'}</span>
      <button onClick={toggleSound} aria-pressed={sound} aria-label="Pack sound">{sound?'♪ On':'♪ Off'}</button>
    </div>
    {index===3 ? <>
      <h2>Added to your album</h2>
      <div className="draws">{pulls.map(p=><button key={p.genome.seed} className="draw" data-open="true"
        onClick={()=>choose(p.genome,false)}><Face pull={p}/></button>)}</div>
      <p>Pick a card to summon its monster.</p>
      <div className="next-pack">
        <label htmlFor="theme-pick">Choose your next pack</label>
        <select id="theme-pick" aria-label="Next pack mythology" value={nextMyth}
          onChange={e => setNextMyth(e.target.value as MythologyId | '')}>
          <option value="">Surprise me</option>
          {MYTHOLOGY_IDS.map(id => <option key={id} value={id}>
            {id[0].toUpperCase()+id.slice(1)}{album.some(f=>f.mythology===id) ? '' : ' · New'}
          </option>)}
        </select>
        <button className="px-btn hot more-pack" onClick={anotherPack}>Free pack</button>
      </div>
    </> : <>
      <div className="rip-stack" data-count={3-index} data-rank={showing && !covered ? current.genome.rarity : undefined}>
        {showing && !covered && power>=2 && <span className="pull-aura" key={'aura'+index} aria-hidden="true">
          {Array.from({length:12},(_,i)=><i key={i} style={{
            left:(i%2===0?-1-i*7%17:101+i*11%16)+'%', top:(6+i*41%90)+'%', animationDelay:-i*.29+'s'
          }}>✦</i>)}
        </span>}
        {showing && !covered && !reduced && <Burst key={'burst'+index} power={power}/>}
        {covered && <Seal voice={voice} reveal={()=>{voice.foil('rip');setScratched(true);}}/>}
        <button ref={surface} disabled={covered || (!sealed && !showing)} className="rip-surface" aria-label={sealed?'Rip pack':index===2?'Finish pack':'Next card'}
          onPointerDown={e=>{
            if (drag.current || e.button!==0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current={id:e.pointerId,x:e.clientX,time:e.timeStamp,width:e.currentTarget.offsetWidth,tick:0};
          }}
          onPointerMove={e=>{
            const d=drag.current;
            if (!d || d.id!==e.pointerId) return;
            const dx=e.clientX-d.x, amount=Math.min(1,Math.abs(dx)/d.width);
            if (sealed && Math.floor(amount*14)>d.tick) { d.tick=Math.floor(amount*14); voice.foil('pull'); }
            if (reduced) return;
            if (sealed && flap.current) {
              flap.current.style.transform='translate('+dx*.46+'px,'+(-amount*72)+'%) rotate('+(-Math.sign(dx)*amount*22)+'deg)';
            } else e.currentTarget.style.transform='translateX('+dx+'px) rotate('+dx*.055+'deg)';
          }}
          onPointerCancel={reset}
          onPointerUp={e=>{
            const d=drag.current;
            if (!d || d.id!==e.pointerId) return;
            const dx=e.clientX-d.x, distance=Math.abs(dx);
            if (distance<7 || distance>d.width*(sealed?.32:.22) || (distance>22 && distance/(e.timeStamp-d.time)>.45)) advance(dx);
            else reset();
          }}
          onClick={e=>{if (e.detail===0) advance(0);}}>
          {sealed || index===0 ? <span className="wrapper" aria-hidden="true">
            <span ref={flap} className="rip-tab">◀ ┄ ┄ ┄ ✦ ┄ ┄ ┄ ▶</span>
            <span className="rip-body"><strong>MYTHKIN</strong><small>✦ {myth ? MYTHOS[myth].label : ['Nightfall','Aurora','Solar flare'][theme]} ✦</small>
              <span className="pack-mascot"><Beast/></span><b>3 monster cards</b></span>
          </span> : null}
          {current && !showing && <span className="rip-back"><Beast/><b>✦ ✦ ✦</b></span>}
          {showing && <span key={covered?'hidden':index} className={covered?'under-seal':'rip-arrive'} data-power={power>=3?'big':'small'}><Face pull={current}/></span>}
        </button>
      </div>
      <div className="rip-caption" aria-live="polite">
        {sealed?'Swipe or tap to rip':covered?'Rub the silver foil · 3/3':!showing?'Unwrapping…':current.genome.name+' · '+current.genome.rarity+' · '+(index+1)+'/3'}
      </div>
      <div className="rip-controls">
        <button className="px-btn hot" disabled={!sealed && !covered && !showing} onClick={()=>covered?setScratched(true):advance(1)}>{sealed?'Rip pack':covered?'Reveal':index===2?'See pulls':'Next card'}</button>
        {sealed ? <button className="px-btn" onClick={()=>open(true)}>Open all</button> :
          covered ? <button className="px-btn" onClick={()=>setIndex(3)}>See pulls</button> : <button className="px-btn" onClick={()=>choose(current.genome,false)}>Summon</button>}
      </div>
    </>}
    {failed && <p role="status">Some previews failed to load. Summon a card to see the monster.</p>}
  </section>;
}
