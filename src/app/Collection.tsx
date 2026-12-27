import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { MYTHOLOGY_IDS } from '../v5/mythos';
import { RARITIES, type MythologyId } from '../v5/types';
import { dayKey, idOf, type Find } from './album';
import { Booster, type PackProps } from './Booster';
import { RARITY_INK } from './card';
import { displayName } from './links';
import { stamps } from './stamps';
import { useModalFocus } from './useModalFocus';

type Props = Omit<PackProps, 'day'> & {
  initial: 'album' | 'daily';
  close: () => void;
  toggle: (f: Find) => void;
};

function Gem() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M11 1h2v4h2v3h2v2h5v3h-5v2h-2v3h-2v5h-2v-5H9v-3H7v-2H2v-3h5V8h2V5h2z"/>
  </svg>;
}

function Stamps({album, browse}: {album: Find[]; browse: (id: MythologyId) => void}) {
  const awards = stamps(album);
  const groups = new Map<MythologyId, number>();
  for (const f of album) groups.set(f.mythology, (groups.get(f.mythology) ?? 0) + 1);

  return <section className="stamps">
    <h2>Stamps <span>{awards.filter(a => a.score >= a.goal).length} / {awards.length}</span></h2>
    <div className="stamp-grid">
      {awards.map(a => {
        const earned = a.score >= a.goal;
        return <article key={a.title} data-earned={earned}>
          <b aria-hidden="true">{a.mark}</b>
          <strong>{a.title}</strong>
          <span>{a.task}</span>
          <progress aria-label={a.task} value={Math.min(a.score,a.goal)} max={a.goal}/>
          <small>{earned ? 'Collected' : a.score + ' / ' + a.goal}</small>
        </article>;
      })}
    </div>
    <h2>Mythologies <span>{groups.size} / {MYTHOLOGY_IDS.length}</span></h2>
    <div className="myth-tracker">
      {MYTHOLOGY_IDS.map(id => <button key={id} disabled={!groups.has(id)} onClick={() => browse(id)}>
        {id}<span>{groups.get(id) ?? '–'}</span>
      </button>)}
    </div>
    <p>Open a mythology to see your finds. Pick a new one after opening your daily pack.</p>
  </section>;
}

export function Collection({initial, album, close, choose, toggle, ...packProps}: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  useModalFocus(dialog, close);
  const [tab, setTab] = useState<'daily' | 'album' | 'stamps'>(initial);
  const [day, setDay] = useState(() => dayKey());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [sort, setSort] = useState('Recent');
  const [limit, setLimit] = useState(24);

  useEffect(() => {
    const tick = window.setInterval(() => setDay(dayKey()), 15000);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
  }, [tab]);

  const search = query.trim().toLowerCase();
  const visible = album.filter(f =>
    (filter === 'All' || (filter === 'Favorites' && f.favorite) || (filter === 'Fusions' && f.donor) ||
      (filter === 'Shiny' && f.shiny) || f.rarity === filter || f.mythology === filter) &&
    (!search || [displayName(f), f.mythology, f.rarity].join(' ').toLowerCase().includes(search))
  );
  if (sort === 'Rarest') visible.sort((a,b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity));
  if (sort === 'Name') visible.sort((a,b) => displayName(a).localeCompare(displayName(b)) || a.salt - b.salt);

  const myths = new Set(album.map(f => f.mythology));
  const tiers = new Set(album.map(f => f.rarity));
  function browse(value: string) {
    setTab('album');
    setFilter(value);
    setQuery('');
    setLimit(24);
  }

  return <div className="sheet-backdrop" onClick={close}>
    <div className="sheet library" role="dialog" aria-modal="true" aria-label="Monster collection"
      ref={dialog} tabIndex={-1} onClick={e => e.stopPropagation()}>
      <div className="sheet-head">
        <div className="book-tabs">
          <button aria-pressed={tab === 'daily'} onClick={() => setTab('daily')}>Daily pack</button>
          <button aria-pressed={tab === 'album'} onClick={() => setTab('album')}>Album <span>{album.length}</span></button>
          <button aria-pressed={tab === 'stamps'} onClick={() => setTab('stamps')}>Stamps</button>
        </div>
        <button className="px-icon" aria-label="Close" onClick={close}>✕</button>
      </div>
      {tab === 'stamps' ? <Stamps album={album} browse={browse}/> :
        tab === 'daily' ? <Booster key={day} day={day} album={album} choose={choose} {...packProps}/> :
        !album.length ? <div className="book-empty">
          <div className="book-deck"><Gem/></div>
          <h2>Your first three cards</h2>
          <p>Open a free pack or summon a name to start your album.</p>
          <button className="px-btn hot" onClick={() => setTab('daily')}>Daily pack</button>
        </div> : <>
        <div className="book-stats">
          <span><b>{myths.size} / {MYTHOLOGY_IDS.length}</b> myths</span>
          <span><b>{tiers.size} / {RARITIES.length}</b> tiers</span>
          <span><b>✦ {album.filter(f => f.shiny).length}</b> shiny</span>
        </div>
        <div className="book-search">
          <input type="search" aria-label="Search collection" placeholder="Search name or myth" value={query}
            onChange={e => {setQuery(e.target.value); setLimit(24);}}/>
          <select aria-label="Filter collection" value={filter} onChange={e => {setFilter(e.target.value); setLimit(24);}}>
            {['All','Favorites','Fusions','Shiny'].map(v => <option key={v} value={v}>{v === 'All' ? 'All cards' : v}</option>)}
            <optgroup label="Rarity">
              {RARITIES.map(v => <option key={v} value={v}>{v[0]+v.slice(1).toLowerCase()}</option>)}
            </optgroup>
            <optgroup label="Mythology">
              {MYTHOLOGY_IDS.filter(id=>myths.has(id)).map(id => <option key={id} value={id}>{id[0].toUpperCase()+id.slice(1)}</option>)}
            </optgroup>
          </select>
          <select aria-label="Sort collection" value={sort} onChange={e => {setSort(e.target.value); setLimit(24);}}>
            <option value="Recent">Recent</option>
            <option value="Rarest">Rarest first</option>
            <option value="Name">Name A–Z</option>
          </select>
        </div>
        <div className="entries">
          {visible.slice(0,limit).map(f => {
            const name = displayName(f) + (f.salt ? ' #' + (f.salt + 1) : '') +
              (f.donor?.salt ? ' + #' + (f.donor.salt + 1) : '');
            return <article key={idOf(f)} style={{'--foil-ink':RARITY_INK[f.rarity]} as CSSProperties}>
              <button className="recall" onClick={() => choose(f, false)} title={name}>
                {f.portrait ? <img loading="lazy" alt="" src={f.portrait}/> : <Gem/>}
                <b>{name}</b>
                <small>{f.shiny && '✦ Shiny '}{f.rarity}</small>
                <small>{f.mythology}{f.donor && ' · Fusion'}</small>
              </button>
              <button className="star" aria-pressed={f.favorite} aria-label={'Favorite '+name}
                onClick={() => toggle(f)}>{f.favorite?'★':'☆'}</button>
            </article>;
          })}
        </div>
        {!visible.length && <div className="book-empty">
          <p role="status">No cards match this search.</p>
          <button className="px-btn" onClick={() => browse('All')}>Show all cards</button>
        </div>}
        {visible.length > limit && <button className="px-btn book-more" onClick={() => setLimit(limit+24)}>Show more</button>}
        <p className="sheet-note">Your album and favorites are saved in this browser.</p>
      </>}
    </div>
  </div>;
}
