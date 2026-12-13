import './review.css';
import { SOUND_CUES } from './animate';
import { EFFECTS, FILMS, FILM_HOME, SKINS } from './effects';
import { generateGenome } from './genome';
import { MYTHOS } from './mythos';
import { Stage, TRANSITIONS, randomTransition, type TransitionKind } from './stage';
import type { EffectKind, FilmKind, Genome, SkinKind } from './types';

const SAMPLES = ['Amihan', 'Drane', 'Kenji', 'Ishtar', 'Mira', 'Sora', 'Elio', 'Tomas', 'Gaia', 'Yuki', 'Freya', 'Rhea', 'Ena', 'Ines', 'Xena', 'Hana', 'Jiro', 'Kai', 'Lila', 'Pia'];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = new Stage($('stage'));
stage.start();

let current = { name: 'Amihan', salt: 0 };

function caption(g: Genome): string {
  return `${g.name.toUpperCase()} · ${MYTHOS[g.mythology].label} · ${g.rarity}${g.shiny ? ' · ✦ SHINY' : ''}`;
}

let transition: TransitionKind | 'random' = 'random';
let firstShow = true;
let lastKind: TransitionKind | undefined;

function show(name: string, salt = 0, kind: TransitionKind | 'random' | null = transition) {
  current = { name, salt };
  const g = generateGenome(name, salt);
  const k = kind === 'random' ? randomTransition(lastKind) : kind ?? undefined;
  if (k) lastKind = k;
  stage.setGenome(g, firstShow ? undefined : k);
  firstShow = false;
  resetLook();
  syncFx();
  $('caption').textContent = caption(g);
  $('caption').dataset.rarity = g.rarity;
  $('traits').textContent = JSON.stringify({ ...g, palette: undefined, seed: undefined }, null, 1).replace(/[{}"]/g, '').replace(/\n\s*\n/g, '\n');
  ($('name') as HTMLInputElement).value = name;
  const url = new URL(location.href);
  url.searchParams.set('n', name);
  if (salt) url.searchParams.set('s', String(salt)); else url.searchParams.delete('s');
  history.replaceState(null, '', url);
}

$('summon').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = ($('name') as HTMLInputElement).value.trim();
  if (v) show(v, 0);
});

// ── Effects applicator: films (max two, blended), extras, skin type and wear on the current monster.
const TIER_SHORT: Record<string, string> = { UNCOMMON: 'UNC', RARE: 'RARE', EPIC: 'EPIC', LEGENDARY: 'LEG', MYTHIC: 'MYTH', FORBIDDEN: 'FORB' };
let look: { kinds: EffectKind[]; skin: SkinKind; wear: number } = { kinds: [], skin: 'smooth', wear: 0 };
const applyLook = () => { stage.setEffects(look.kinds, { skin: look.skin, wear: look.wear }); syncFx(); };
const chip = (box: HTMLElement, label: string, tier: string | null, onClick: () => void) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'chip'; b.textContent = label;
  if (tier) b.dataset.tier = tier;
  b.addEventListener('click', onClick);
  box.appendChild(b);
  return b;
};
const fxChips = EFFECTS.map((k) => chip($('fx'), k, (FILMS as string[]).includes(k) ? TIER_SHORT[FILM_HOME[k as FilmKind]] : 'EXTRA', () => {
  const on = look.kinds.filter((x) => x !== k);
  if (on.length === look.kinds.length) {
    on.push(k);
    // Only two films blend at once: drop the oldest.
    const films = on.filter((x) => (FILMS as string[]).includes(x));
    if (films.length > 2) on.splice(on.indexOf(films[0]), 1);
  }
  look.kinds = on;
  applyLook();
}));
const skinChips = SKINS.map((k) => chip($('skin'), k, null, () => { look.skin = k; applyLook(); }));
const wearInput = $('wear') as HTMLInputElement;
wearInput.addEventListener('input', () => { look.wear = Number(wearInput.value) / 100; applyLook(); });
function resetLook() {
  const g = stage.genome;
  if (!g) return;
  look = { kinds: [...g.effects], skin: g.skin, wear: g.wear };
}
function syncFx() {
  fxChips.forEach((b, i) => b.setAttribute('aria-pressed', String(look.kinds.includes(EFFECTS[i]))));
  skinChips.forEach((b, i) => b.setAttribute('aria-pressed', String(look.skin === SKINS[i])));
  wearInput.value = String(Math.round(look.wear * 100));
  const g = stage.genome;
  $('fx-note').textContent = g ? `${g.rarity} rolled: ${g.effects.length ? g.effects.join(' + ') : 'no film'} · skin ${g.skin} · wear ${Math.round(g.wear * 100)}%${g.shiny ? ' · shiny' : ''}. Drag or move the cursor: films slide as it turns.` : '';
}
$('fx-default').addEventListener('click', () => { resetLook(); applyLook(); });
$('fx-clear').addEventListener('click', () => { look.kinds = []; applyLook(); });

// ── Transition picker. Thumbnails, NEXT and RANDOM all use the chosen one.
const trBox = $('tr');
const TR_OPTIONS: (TransitionKind | 'random')[] = ['random', ...TRANSITIONS];
const trChips = TR_OPTIONS.map((k) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'chip'; b.textContent = k; b.setAttribute('role', 'radio');
  b.addEventListener('click', () => { transition = k; syncTr(); nextSample(); });
  trBox.appendChild(b);
  return b;
});
function syncTr() { trChips.forEach((b, i) => b.setAttribute('aria-checked', String(TR_OPTIONS[i] === transition))); }
syncTr();
let sampleIdx = 0;
function nextSample() { sampleIdx = (SAMPLES.indexOf(current.name) + 1) % SAMPLES.length; show(SAMPLES[sampleIdx]); }
$('tr-next').addEventListener('click', nextSample);
$('tr-random').addEventListener('click', () => { transition = 'random'; syncTr(); nextSample(); });

// ── Voice test: every cue in the current monster's voice.
function setSound(on: boolean) {
  stage.voice.enable(on);
  $('sound').textContent = `SOUND: ${on ? 'ON' : 'OFF'}`;
  $('sound').setAttribute('aria-pressed', String(on));
}
for (const cue of SOUND_CUES) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'chip'; b.textContent = cue;
  b.addEventListener('click', () => { if (stage.voice.muted) setSound(true); stage.voice.play(cue); });
  $('snd').appendChild(b);
}
$('reroll').addEventListener('click', () => show(current.name, current.salt + 1));
$('sound').addEventListener('click', () => setSound(stage.voice.muted));

// Contact sheet: one hidden renderer snapshots each sample at native pixel size.
const thumbHost = document.createElement('div');
Object.assign(thumbHost.style, { position: 'fixed', left: '-10000px', top: '0', width: '300px', height: '400px' });
document.body.appendChild(thumbHost);
const thumbs = new Stage(thumbHost, { interactive: false, reducedMotion: true });
const sheet = $('sheet');
for (const name of SAMPLES) {
  const g = generateGenome(name);
  thumbs.setGenome(g);
  const btn = document.createElement('button');
  btn.className = 'thumb';
  btn.innerHTML = `<img alt="" src="${thumbs.snapshot()}"><span>${name.toUpperCase()}</span><small>${MYTHOS[g.mythology].label} · ${g.rarity}${g.shiny ? ' ✦' : ''}</small>`;
  btn.addEventListener('click', () => { show(name); scrollTo({ top: 0, behavior: 'smooth' }); });
  sheet.appendChild(btn);
}
thumbs.dispose();
thumbHost.remove();

const params = new URLSearchParams(location.search);
show(params.get('n') ?? SAMPLES[0], Number(params.get('s') ?? 0));

// Hook for automated review screenshots.
Object.assign(window, { __v5: { show, stage, generateGenome } });
