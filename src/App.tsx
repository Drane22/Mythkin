import { readPrint, type Print } from './app/print';
import { Fusion } from './app/Fusion';
import { summonGenome } from './app/fuse';
import { mascot } from './app/mascot';
import { Icon } from './app/Icon';
import { normalizeName } from './v5/rng';
import { useCallback, useEffect, useRef, useState } from 'react';
import { displayName, readShareUrl, setShareUrl, shareUrl, type Summon } from './app/links';
import { generateRandomName } from './app/names';
import { loadRecent, pushRecent } from './app/recent';
import { RarityReveal } from './app/RarityReveal';
import { Ritual } from './app/Ritual';
import { ShareSheet } from './app/ShareSheet';
import { TIER_ODDS } from './v5/genome';
import { MYTHOS } from './v5/mythos';
import { Stage } from './v5/stage';
import type { Genome, Rarity } from './v5/types';
import { Collection } from './app/Collection';
import { collect, idOf, loadAlbum, portrait, saveAlbum, type Find } from './app/album';
import './app/shrine.css';
import './app/collection.css';

type How = 'ritual' | 'transition' | 'instant' | 'browse';

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  const stage = useRef<Stage | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number>(0);
  const openCard = useRef(new URLSearchParams(location.search).get('card') === '1' && readShareUrl()
    ? readPrint(location.search) : null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(true);
  const [feeding, setFeeding] = useState(false);
  const [fusion, setFusion] = useState(false);
  const [book, setBook] = useState<'daily' | 'album' | null>(null);
  const [album, setAlbum] = useState(loadAlbum);
  const [current, setCurrent] = useState<Summon | null>(null);
  const [genome, setGenome] = useState<Genome | null>(null);
  const [recent, setRecent] = useState<Summon[]>(() => loadRecent());
  const [intro, setIntro] = useState(true);
  const [ritual, setRitual] = useState<{ name: string; key: number; rarity: Rarity } | null>(null);
  const [reveal, setReveal] = useState(0);
  const [fx, setFx] = useState<{ key: number; rarity: Rarity; shiny: boolean } | null>(null);
  const [text, setText] = useState('');
  const [sound, setSound] = useState(() => {
    try { return localStorage.getItem('mythkin.sound') === 'on'; } catch { return false; }
  });
  const [sheet, setSheet] = useState<Print | null>(null);
  const [toast, setToast] = useState('');


  const say = useCallback((m: string) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2200);
  }, []);

  useEffect(() => {
    if (album.length && !saveAlbum(album)) say('Album storage full. New finds are temporary.');
  }, [album, say]);
  const favorite = (entry: Find) => setAlbum(all => all.map(f =>
    idOf(f) === idOf(entry) ? {...f, favorite: !f.favorite} : f));

  // Capture a small portrait only after the frame and layout have settled.
  useEffect(() => {
    if (intro || !genome || busy) return;
    const timer = window.setTimeout(() => {
      const st = stage.current;
      if (!st || st.transitioning) return;
      const image = portrait(st.capture(false));
      setAlbum(all => all.map(f => idOf(f) === idOf(genome) ? {...f, portrait: image} : f));
    }, 360);
    return () => window.clearTimeout(timer);
  }, [intro, genome, busy]);

  const present = useCallback(async (s: Summon, how: How, record = true, direction = 1) => {
    const st = stage.current;
    if (!st || pending.current) return;
    pending.current = true;
    setBusy(true);
    setFx(null);
    const g = how === 'instant' ? mascot() : summonGenome(s);
    const ceremonial = how === 'ritual';
    const browsing = how === 'browse';
    try {
      if (how !== 'instant') {
        if (ceremonial && !st.reduced) setRitual({ name: displayName(s), rarity: g.rarity, key: Date.now() });
        st.voice.summon(g, !ceremonial);
      }
      const duration = how === 'instant' || st.reduced ? 0 : browsing ? 0.32 : ceremonial ? 0.62 : 0.48;
      await st.present(g, duration, ceremonial && !st.reduced ? 650 : 0, direction, () => setRitual(null));
      if (st !== stage.current) return;
      setGenome(g);
      setCurrent(how === 'instant' ? null : s);
      if (record) setRecent(pushRecent(s));
      if (how !== 'instant') setAlbum(all => collect(all, g));
      if (record || browsing) setShareUrl(s);
      setReveal(r => r + 1);
      if (how !== 'instant' && !browsing) {
        st.voice.fanfare(g.rarity, g.shiny);
        if (!st.reduced) setFx({ key: Date.now(), rarity: g.rarity, shiny: g.shiny });
      }
    } catch (error) {
      console.error(error);
      if (st === stage.current) say('Could not summon. Try again.');
    } finally {
      if (st === stage.current) {
        pending.current = false;
        setBusy(false);
        setRitual(null);
      }
    }
  }, [say]);

  // Boot: one stage for the app's lifetime. A shared link summons its monster; otherwise a featured one waits.
  useEffect(() => {
    const st = new Stage(host.current!);
    stage.current = st;
    st.onFeeding = setFeeding;
    if (import.meta.env.DEV) (window as unknown as { __stage: Stage }).__stage = st; // profiling hook
    st.start();
    const shared = readShareUrl();
    if (shared) { setIntro(false); present(shared, 'ritual'); }
    else present({ name: 'Pip', salt: 0 }, 'instant', false);
    return () => { clearTimeout(toastTimer.current); pending.current = false; st.dispose(); stage.current = null; };
  }, [present]);

  const summon = (raw: string) => {
    const name = raw.trim();
    if (!normalizeName(name)) { say('Enter a name with letters or numbers.'); input.current?.focus(); return; }
    if (pending.current) return;
    setIntro(false);
    setText('');
    input.current?.blur();
    present({ name, salt: 0 }, 'ritual');
  };

  // Browsing walks the recent list (newest first): › goes older, ‹ goes newer.
  const at = current ? recent.findIndex((r) => idOf(r) === idOf(current)) : -1;
  const canOlder = at < recent.length - 1 && recent.length > 0;
  const canNewer = at > 0;
  const browse = useCallback((dir: 1 | -1) => {
    if (busy || stage.current?.transitioning) return;
    const i = at + dir;
    if (i < 0 || i >= recent.length) return;
    setIntro(false);
    void present(recent[i], 'browse', false, dir);
  }, [at, recent, busy, present]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (fusion || book || sheet || t.closest('input, textarea, canvas, [role="dialog"]')) return;
      if (e.key === 'ArrowRight') browse(1);
      if (e.key === 'ArrowLeft') browse(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [browse, sheet, book, fusion]);

  // Swipe on the name plate (the stage itself is for spinning and poking).
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  const onDown = (e: React.PointerEvent) => { swipe.current = { x: e.clientX, y: e.clientY, t: performance.now() }; };
  const onUp = (e: React.PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5 && performance.now() - s.t < 600) browse(dx < 0 ? 1 : -1);
  };

  // Frame the monster in the clear band between the UI: the intro heading (or the brand bar) above, and the
  // dock (name plate and controls) below.
  useEffect(() => {
    const d = dock.current, h = host.current;
    if (!d || !h) return;
    const above = () => document.querySelector('.hero, .identity') ?? document.querySelector('.top');
    const fit = () => {
      const r = h.getBoundingClientRect();
      const plate = (d.querySelector('.plate') ?? d).getBoundingClientRect().top;
      const head = above()?.getBoundingClientRect().bottom ?? r.top;
      stage.current?.setInsets(head - r.top + 8, r.bottom - plate + 12);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(d);
    ro.observe(h);
    const a = above();
    if (a) ro.observe(a);
    fit();
    return () => ro.disconnect();
  }, [genome, intro]);

  // The share sheet covers the stage: stop rendering underneath it.
  useEffect(() => {
    const st = stage.current;
    if (!st || (!sheet && !book && !fusion)) return;
    st.stop();
    return () => st.start();
  }, [sheet, book, fusion]);

  useEffect(() => {
    if (!genome || busy || !openCard.current || !stage.current) return;
    setSheet(openCard.current);
    openCard.current = null;
  }, [genome, busy]);

  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    try { localStorage.setItem('mythkin.sound', on ? 'on' : 'off'); } catch { /* private browsing */ }
    stage.current?.voice.enable(on);
    if (on) stage.current?.voice.play('chirp');
  };

  const openShare = () => {
    if (!pending.current && genome) setSheet(readPrint(''));
  };

  const entry = genome && album.find(f => idOf(f) === idOf(genome));
  const myth = genome ? MYTHOS[genome.mythology] : null;
  const title = genome ? displayName(genome).toUpperCase() : '';
  const roll = genome?.salt ? ' #' + (genome.salt + 1) : '';
  const partnerRoll = genome?.donor?.salt ? ' + #' + (genome.donor.salt + 1) : '';
  // Silkscreen characters are roughly 0.8em wide. Reserve space for both roll numbers.
  const titleWidth = title.length + (roll.length + partnerRoll.length) * .6;


  return (
    <div className="shrine" data-intro={intro} data-busy={busy} data-charging={!!ritual}
      onPointerDownCapture={() => { if (sound && stage.current?.voice.muted) stage.current.voice.enable(true); }}
      onKeyDownCapture={() => { if (sound && stage.current?.voice.muted) stage.current.voice.enable(true); }}>

      <div ref={host} className="shrine-stage" />
      {busy && !ritual && <div className="preparing" role="status" aria-label="Preparing monster"><i/><i/><i/></div>}
      <div className="motes" aria-hidden="true">{Array.from({length: 28}, (_,i) =>
        <i key={i} style={{left: (i*37%100)+'%', top: (35+i*17%49)+'%', animationDelay: -i*0.7+'s'}} />)}</div>
      {ritual && <Ritual key={ritual.key} name={ritual.name} rarity={ritual.rarity} />}
      {fx && stage.current && host.current && (
        <RarityReveal key={fx.key} rarity={fx.rarity} shiny={fx.shiny} stage={stage.current} host={host.current} onDone={() => setFx(null)} />
      )}

      <header className="top">
        <button className="brand" disabled={busy} onClick={() => {
          setIntro(true);
          setFx(null);
          setShareUrl(null);
          input.current?.focus();
        }} aria-label="Mythkin, summon a new name">
          <Icon name="monster"/> Mythkin
        </button>
        <div className="tools">
          <button className="book-link gift" disabled={busy} onClick={() => setBook('daily')}>
            <Icon name="pack"/> Daily pack
          </button>
          <button className="book-link album-link" disabled={busy} onClick={() => setBook('album')}>
            <Icon name="album"/> Album
          </button>
          <button className="px-icon" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? 'Sound on' : 'Sound off'} title="Sound">
            <Icon name={sound ? 'sound' : 'muted'}/>
          </button>
        </div>
      </header>

      {intro && (
        <section className="hero">
          <h1>What monster<br/>hides in <em>your name?</em></h1>
          <p>Every name summons a unique creature.</p>
        </section>
      )}

      {genome && !intro && (
        <section className="identity" key={reveal} aria-live="polite">
          <div className="plate-name" title={title} style={{ fontSize: 'clamp(15px, ' + (110 / Math.max(1, titleWidth)) + 'cqw, var(--name-size))' }}>
            {title}<small>{roll || (partnerRoll ? ' #1' : '')}{partnerRoll}</small>
          </div>
          <div className="plate-myth">{myth?.label} {genome.donor ? 'fusion' : 'myth'} <span>✦</span> {genome.temperament}</div>
        </section>
      )}

      <footer ref={dock} className="dock">
        {genome && !intro && (
          <div className="plate" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => (swipe.current = null)}>
            <button className="px-icon nav" onClick={() => browse(-1)} disabled={!canNewer || busy} aria-label="Newer monster">‹</button>
            <div className="plate-text" aria-live="polite">
              <div key={reveal} className="banner" data-rarity={genome.rarity}>
                <strong>✦ {genome.rarity} ✦</strong>
                <small>{TIER_ODDS[genome.rarity]}% DROP CHANCE{genome.shiny && <b> · SHINY 1/40</b>}</small>
              </div>
            </div>
            <button className="px-icon nav" onClick={() => browse(1)} disabled={!canOlder || busy} aria-label="Older monster">›</button>
          </div>
        )}

        {genome && !intro && (
          <div className="actions">
            <button className="px-btn feed" disabled={busy || feeding} onClick={() => stage.current?.feed()}>
              <Icon name="feed"/>Feed
            </button>
            <button className="px-btn" onClick={() => setFusion(true)} disabled={busy}>
              <Icon name="fuse"/>Fuse
            </button>
            <button className="px-btn" onClick={() => current && present({ ...current, salt: (current.salt + 1) % 10000 }, 'transition')} disabled={busy}>
              <Icon name="reroll"/>Reroll
            </button>
            <button className="px-btn" onClick={openShare} disabled={busy}>
              <Icon name="card"/>Share
            </button>
            <button className="px-icon favorite" aria-label="Favorite monster" aria-pressed={!!entry?.favorite}
              disabled={busy || !entry} onClick={() => entry && favorite(entry)}>
              <Icon name="star"/>
            </button>
          </div>
        )}
        <form className="summon" onSubmit={e => { e.preventDefault(); summon(text); }} autoComplete="off">
          <input ref={input} value={text} onChange={e => setText(e.target.value)}
            maxLength={40} spellCheck={false} placeholder="Enter a name…" aria-label="Name to summon" disabled={busy && !intro}/>
          <button className="px-icon dice" type="button" onClick={() => summon(generateRandomName())} disabled={busy} aria-label="Summon a random name" title="Random name">
            <Icon name="dice"/>
          </button>
          <button className="px-btn hot" type="submit" disabled={busy}><Icon name="stars"/>Summon</button>
        </form>
        <p className="hint">Drag to spin <span>✦</span> Tap to poke{!intro && recent.length > 1 && <> <span>✦</span> Swipe rarity to browse</>}</p>
      </footer>

      {fusion && genome && <Fusion album={album} genome={genome} close={() => setFusion(false)}
        fuse={donor => {
          setFusion(false);
          void present({ name: genome.name, salt: genome.salt, donor }, 'ritual');
        }}/>}
      {book && stage.current && <Collection initial={book} album={album} toggle={favorite} close={() => setBook(null)}
        voice={stage.current.voice} sound={sound} toggleSound={toggleSound}
        claim={cards => setAlbum(all => cards.reduce((list, { genome, image }) => collect(list, genome, image), all))}
        savePortrait={(g,image) => setAlbum(all=>all.map(f=>idOf(f)===idOf(g) ? {...f,portrait:image} : f))}
        choose={(s, fresh) => {
          setBook(null);
          setIntro(false);
          setText('');
          void present({name:s.name,salt:s.salt,donor:s.donor}, fresh ? 'ritual' : 'browse');
        }} />}
      {sheet && genome && current && stage.current && (
        <ShareSheet genome={genome} stage={stage.current} initial={sheet} url={shareUrl(current)} onClose={() => setSheet(null)} toast={say} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
