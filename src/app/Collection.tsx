import { stamps } from './stamps';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { dayKey, idOf, pack, type Find } from './album';
import { RARITY_INK } from './card';
import type { Summon } from './links';
import { useModalFocus } from './useModalFocus';
import { MYTHOS, MYTHOLOGY_IDS } from '../v5/mythos';
import { RARITIES } from '../v5/types';

type Props = {
  initial: 'album' | 'daily';
  album: Find[];
  close: () => void;
  choose: (s: Summon, fresh: boolean) => void;
  toggle: (f: Find) => void;
};

function Seal({ index }: { index: number }) {
  const symbol = [
    'M10 1h4v4h-4zM10 19h4v4h-4zM1 10h4v4H1zM19 10h4v4h-4zM7 7h10v10H7zM4 4h3v3H4zM17 4h3v3h-3zM4 17h3v3H4zM17 17h3v3h-3z',
    'M8 2h6v3h-3v3H8v6h3v3h7v-3h3v4h-3v3H8v-2H5v-3H3V8h2V5h3zM17 3h2v3h3v2h-3v3h-2V8h-3V6h3z',
    'M11 1h2v4h2v3h2v2h5v3h-5v2h-2v3h-2v5h-2v-5H9v-3H7v-2H2v-3h5V8h2V5h2z',
  ][index];
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d={symbol}/></svg>;
}

export function Collection({initial, album, close, choose, toggle}: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  useModalFocus(dialog, close);
  const [tab, setTab] = useState<'daily' | 'album' | 'stamps'>(initial);
  const [day, setDay] = useState(() => dayKey());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [limit, setLimit] = useState(24);
  useEffect(() => {
    const tick = window.setInterval(() => setDay(dayKey()), 15000);
    return () => clearInterval(tick);
  }, []);
  const awards = stamps(album);
  const draws = pack(day);
  const opened = draws.map(s => album.find(f => idOf(f) === idOf(s)));
  const myths = new Set(album.map(f => f.mythology));
  const tiers = new Set(album.map(f => f.rarity));
  const visible = album.filter(f => (filter === 'All' || (filter === 'Favorites' && f.favorite) ||
    (filter === 'Shiny' && f.shiny) || f.rarity === filter) &&
    [f.name, MYTHOS[f.mythology].label].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="sheet-backdrop" onClick={close}>
    <div className="sheet library" role="dialog" aria-modal="true" aria-label="Monster collection"
      ref={dialog} tabIndex={-1} onClick={e => e.stopPropagation()}>
      <div className="sheet-head">
        <div className="book-tabs">
          <button aria-pressed={tab === 'daily'} onClick={() => setTab('daily')}>Daily pack</button>
          <button aria-pressed={tab === 'album'} onClick={() => setTab('album')}>Album · {album.length}</button>
          <button aria-pressed={tab === 'stamps'} onClick={() => setTab('stamps')}>Stamps</button>
        </div>
        <button className="px-icon" aria-label="Close" onClick={close}>✕</button>
      </div>
      {tab === 'stamps' ? <section className="stamps">
        <h2>{awards.filter(a => a.score >= a.goal).length} / {awards.length} stamps</h2>
        <div className="stamp-grid">{awards.map(a =>
          <article key={a.title} data-earned={a.score >= a.goal}>
            <b aria-hidden="true">{a.mark}</b>
            <strong>{a.title}</strong>
            <span>{a.task}</span>
            <small>{a.score >= a.goal ? 'Collected' : a.score + ' / ' + a.goal}</small>
          </article>)}
        </div>
      </section> : tab === 'daily' ? <section className="daily">
        <h2>{opened.every(Boolean) ? 'Pack complete!' : 'Break a seal'}</h2>
        <p>{opened.every(Boolean) ? 'Revisit any of today’s three. A fresh pack arrives at local midnight.' :
          'Pick a card to summon its monster. All three are yours to open today.'}</p>
        <div className="draws">{draws.map((s, i) => {
          const f = opened[i];
          const seal = ['Sun', 'Moon', 'Star'][i];
          return <button key={idOf(s)} className="draw" data-open={!!f} aria-label={f ? 'Revisit '+f.name : 'Open '+seal+' seal'}
            onClick={() => choose(s, !f)}>
            {f ? <><img hidden={!f.portrait} src={f.portrait} alt=""/><b>{f.name}</b><small style={{color:RARITY_INK[f.rarity]}}>{f.rarity}</small></> :
              <><span>✦</span><Seal index={i}/><b>{seal}</b><span>✦</span></>}
          </button>;
        })}</div>
        <small>{opened.filter(Boolean).length} / 3 revealed · {day}</small>
      </section> : <>
        <div className="book-stats">
          <span>{myths.size} / {MYTHOLOGY_IDS.length} myths</span>
          <span>{tiers.size} / {RARITIES.length} tiers</span>
          <span>✦ {album.filter(f => f.shiny).length} shiny</span>
        </div>
        <div className="book-search">
          <input aria-label="Search collection" placeholder="Name or myth" value={query}
            onChange={e => {setQuery(e.target.value); setLimit(24);}}/>
          <select aria-label="Filter collection" value={filter} onChange={e => {setFilter(e.target.value); setLimit(24);}}>
            {['All','Favorites','Shiny',...RARITIES].map(v => <option key={v}>{v}</option>)}
          </select>
        </div>
        <div className="entries">{visible.slice(0,limit).map(f =>
          <article key={idOf(f)} style={{'--foil-ink':RARITY_INK[f.rarity]} as CSSProperties}>
            <button className="recall" onClick={() => choose(f, false)}>
              {f.portrait ? <img loading="lazy" alt="" src={f.portrait}/> : <Seal index={2}/>}
              <b>{f.name}{f.salt ? ' #'+(f.salt+1) : ''}</b>
              <small>{f.shiny && '✦ '}{f.rarity}</small>
              <small>{MYTHOS[f.mythology].label}{f.best > 0 ? ' · ♫ '+f.best : ''}</small>
            </button>
            <button className="star" aria-pressed={f.favorite} aria-label={'Favorite '+f.name} onClick={() => toggle(f)}>{f.favorite?'★':'☆'}</button>
          </article>)}</div>
        {!visible.length && <p>{album.length ? 'No matches. Try another name or filter.' : 'Summon a name or open today’s pack to start your album.'}</p>}
        {visible.length > limit && <button className="px-btn" onClick={() => setLimit(limit+24)}>Show more</button>}
        <p className="sheet-note">Your album and favorites are saved in this browser.</p>
      </>}
    </div>
  </div>;
}
