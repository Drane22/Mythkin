import { useCallback, useEffect, useRef, useState } from 'react';
import { readShareUrl, setShareUrl, shareUrl, type Summon } from './app/links';
import { generateRandomName } from './app/names';
import { loadRecent, pushRecent } from './app/recent';
import { RarityReveal } from './app/RarityReveal';
import { Ritual } from './app/Ritual';
import { ShareSheet } from './app/ShareSheet';
import { generateGenome } from './v5/genome';
import { MYTHOS } from './v5/mythos';
import { Stage, randomTransition, type TransitionKind } from './v5/stage';
import type { Genome, Rarity } from './v5/types';
import './app/shrine.css';

type How = 'ritual' | 'transition' | 'instant';
const RITUAL_MS = 950;
const REVEAL_MS = 650;

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  const stage = useRef<Stage | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);
  const lastKind = useRef<TransitionKind | undefined>(undefined);
  const [current, setCurrent] = useState<Summon | null>(null);
  const [genome, setGenome] = useState<Genome | null>(null);
  const [recent, setRecent] = useState<Summon[]>(() => loadRecent());
  const [intro, setIntro] = useState(true);
  const [ritual, setRitual] = useState<{ name: string; key: number } | null>(null);
  const [reveal, setReveal] = useState(0);
  const [fx, setFx] = useState<{ key: number; rarity: Rarity; shiny: boolean } | null>(null);
  const [text, setText] = useState('');
  const [sound, setSound] = useState(false);
  const [sheet, setSheet] = useState<{ art: HTMLCanvasElement } | null>(null);
  const [toast, setToast] = useState('');
  const busy = !!ritual;

  const later = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); };
  const say = useCallback((m: string) => {
    setToast(m);
    later(2200, () => setToast((t) => (t === m ? '' : t)));
  }, []);

  /** Show a monster. Summons play the ritual; browsing and rerolls go straight to a random transition. */
  const present = useCallback((s: Summon, how: How, record = true) => {
    const st = stage.current;
    if (!st) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const g = generateGenome(s.name, s.salt);
    const swap = (kind?: TransitionKind) => {
      st.setGenome(g, kind);
      setGenome(g);
      setCurrent(s);
      setFx(null);
      later(kind ? REVEAL_MS : 0, () => {
        setReveal((r) => r + 1);
        st.voice.fanfare(g.rarity, g.shiny);
        // The rarity's sprite reveal plays after a summon, reroll or browse, not for the featured monster on load.
        if (kind && !st.reduced) setFx({ key: Date.now(), rarity: g.rarity, shiny: g.shiny });
      });
    };
    if (record) { setRecent(pushRecent(s)); setShareUrl(s); }
    if (how === 'ritual' && !st.reduced) {
      setRitual({ name: s.name, key: Date.now() });
      st.voice.play('babble');
      later(RITUAL_MS, () => { setRitual(null); swap(nextKind()); });
    } else {
      setRitual(null);
      swap(how === 'instant' ? undefined : nextKind());
    }
    function nextKind() { const k = randomTransition(lastKind.current); lastKind.current = k; return k; }
  }, []);

  // Boot: one stage for the app's lifetime. A shared link summons its monster; otherwise a featured one waits.
  useEffect(() => {
    const st = new Stage(host.current!);
    stage.current = st;
    if (import.meta.env.DEV) (window as unknown as { __stage: Stage }).__stage = st; // profiling hook
    st.start();
    const shared = readShareUrl();
    if (shared) { setIntro(false); present(shared, 'ritual'); }
    else present({ name: generateRandomName(), salt: 0 }, 'instant', false);
    return () => { timers.current.forEach(clearTimeout); st.dispose(); stage.current = null; };
  }, [present]);

  const summon = (raw: string) => {
    const name = raw.trim();
    if (!name) { input.current?.focus(); return; }
    setIntro(false);
    setText('');
    input.current?.blur();
    present({ name, salt: 0 }, 'ritual');
  };

  // Browsing walks the recent list (newest first): › goes older, ‹ goes newer.
  const at = current ? recent.findIndex((r) => r.name.toLowerCase() === current.name.toLowerCase() && r.salt === current.salt) : -1;
  const canOlder = at < recent.length - 1 && recent.length > 0;
  const canNewer = at > 0;
  const browse = useCallback((dir: 1 | -1) => {
    if (busy || stage.current?.transitioning) return;
    const i = at + dir;
    if (i < 0 || i >= recent.length) return;
    setIntro(false);
    present(recent[i], 'transition', false);
    setShareUrl(recent[i]);
  }, [at, recent, busy, present]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (sheet || t.closest('input, textarea, canvas, [role="dialog"]')) return;
      if (e.key === 'ArrowRight') browse(1);
      if (e.key === 'ArrowLeft') browse(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [browse, sheet]);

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
    const above = () => document.querySelector('.hero') ?? document.querySelector('.top');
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
    if (!st || !sheet) return;
    st.stop();
    return () => st.start();
  }, [sheet]);

  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    stage.current?.voice.enable(on);
    if (on) stage.current?.voice.play('chirp');
  };

  // The card art is a frame of the stage, so wait for any running transition to settle first.
  const openShare = () => {
    const st = stage.current;
    if (!st || !genome) return;
    const take = (tries = 0) => {
      if (st !== stage.current) return;
      if (st.transitioning && tries < 60) { later(50, () => take(tries + 1)); return; }
      setSheet({ art: st.capture() });
    };
    take();
  };

  const myth = genome ? MYTHOS[genome.mythology] : null;

  return (
    <div className="shrine" data-intro={intro} data-busy={busy}>
      <div ref={host} className="shrine-stage" />
      {ritual && <Ritual key={ritual.key} name={ritual.name} />}
      {fx && stage.current && host.current && (
        <RarityReveal key={fx.key} rarity={fx.rarity} shiny={fx.shiny} stage={stage.current} host={host.current} onDone={() => setFx(null)} />
      )}

      <header className="top">
        <button className="brand" onClick={() => { setIntro(true); input.current?.focus(); }} aria-label="Mythkin, summon a new name">
          <span aria-hidden="true">◆</span> MYTHKIN
        </button>
        <button className="px-icon" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? 'Sound on' : 'Sound off'} title="Sound">
          {sound ? '♪' : '♪̸'}
        </button>
      </header>

      {intro && (
        <section className="hero">
          <h1>WHAT MONSTER<br />HIDES IN YOUR NAME?</h1>
          <p>Type a name. One creature belongs to it, forever. Names never leave your device.</p>
        </section>
      )}

      <footer ref={dock} className="dock">
        {genome && !intro && (
          <div className="plate" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => (swipe.current = null)}>
            <button className="px-icon nav" onClick={() => browse(-1)} disabled={!canNewer || busy} aria-label="Newer monster">‹</button>
            <div className="plate-text" aria-live="polite">
              <div className="plate-name">{genome.name.toUpperCase()}{current?.salt ? <small> #{current.salt + 1}</small> : null}</div>
              <div className="plate-myth">{myth?.label} MYTH</div>
              <div key={reveal} className="banner" data-rarity={genome.rarity}>
                {genome.rarity}{genome.shiny ? ' ✦ SHINY' : ''}
              </div>
            </div>
            <button className="px-icon nav" onClick={() => browse(1)} disabled={!canOlder || busy} aria-label="Older monster">›</button>
          </div>
        )}

        <form className="summon" onSubmit={(e) => { e.preventDefault(); summon(text); }} autoComplete="off">
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={40}
            spellCheck={false}
            placeholder="TYPE A NAME…"
            aria-label="Name to summon"
            disabled={busy}
          />
          <button className="px-btn hot" type="submit" disabled={busy || !text.trim()}>SUMMON</button>
          <button className="px-icon dice" type="button" onClick={() => summon(generateRandomName())} disabled={busy} aria-label="Summon a random name" title="Random name">⚄</button>
        </form>

        {genome && !intro && (
          <div className="actions">
            <button className="px-btn" onClick={() => current && present({ name: current.name, salt: current.salt + 1 }, 'transition')} disabled={busy}>↻ REROLL</button>
            <button className="px-btn" onClick={openShare} disabled={busy}>⤴ SHARE</button>
          </div>
        )}
        <p className="hint">DRAG TO SPIN · TAP TO POKE{recent.length > 1 ? ' · SWIPE THE NAME TO BROWSE' : ''}</p>
      </footer>

      {sheet && genome && current && (
        <ShareSheet genome={genome} art={sheet.art} url={shareUrl(current)} onClose={() => setSheet(null)} toast={say} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
