// Share links and recent history round-trip (bundled with esbuild, browser globals stubbed).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'v5-links-'));
const out = join(dir, 'links.mjs');
await build({ stdin: { contents: "export * from './src/app/links.ts'; export * from './src/app/recent.ts'; export * from './src/app/album.ts'; export * from './src/app/lore.ts'; export * from './src/app/print.ts'; export * from './src/app/stamps.ts'; export * from './src/app/fuse.ts';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent' });

const store = new Map();
let href = 'https://example.test/mythkin/?debug=1#x';
globalThis.window = {
  get location() { return { href, search: new URL(href).search }; },
  history: { replaceState: (_s, _t, url) => { href = url; } },
};
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const { shareUrl, readShareUrl, setShareUrl, loadRecent, pushRecent, dayKey, pack, idOf, collect, saveAlbum, loadAlbum, lore, printUrl, readPrint, stamps, summonGenome } = await import(pathToFileURL(out).href);
rmSync(dir, { recursive: true, force: true });

// Links carry the normalised name and salt only, and read back exactly.
for (const [name, salt] of [['Amihan', 0], ['Ñandú', 3], ['李小龍', 12], ['o\'Brien-Smith', 1]]) {
  setShareUrl({ name, salt });
  assert.ok(href.startsWith('https://example.test/mythkin/?v=5&n='), href);
  assert.ok(!href.includes('debug') && !href.includes('#'), 'old params and hash dropped');
  const back = readShareUrl();
  assert.equal(back.salt, salt);
  assert.ok(back.name.length > 0);
}
assert.equal(new URL(shareUrl({ name: 'Kai', salt: 0 })).searchParams.has('r'), false, 'salt 0 omitted');

// Bad links fail closed.
href = 'https://example.test/?n=%%%';
assert.equal(readShareUrl(), null);
href = 'https://example.test/';
assert.equal(readShareUrl(), null);
// Legacy v1–v4 links still open their name in v5.
href = `https://example.test/?v=3&s=ABCDEF12&n=${Buffer.from('mira').toString('base64url')}`;
assert.deepEqual(readShareUrl(), { name: 'mira', salt: 0 });

// Recent list: newest first, de-duplicated by name+salt (case-insensitive), capped.
pushRecent({ name: 'Kai', salt: 0 });
pushRecent({ name: 'Mira', salt: 0 });
pushRecent({ name: 'kai', salt: 0 });
pushRecent({ name: 'Kai', salt: 1 });
assert.deepEqual(loadRecent().map((r) => `${r.name}:${r.salt}`), ['Kai:1', 'kai:0', 'Mira:0']);
for (let i = 0; i < 50; i++) pushRecent({ name: `n${i}`, salt: 0 });
assert.equal(loadRecent().length, 30);
store.set('mythkin:v5:recent', '{broken');
assert.deepEqual(loadRecent(), []);
console.log('v5 links ok');

const today = dayKey(new Date(2026,11,24,23,59));
assert.equal(today, '2026-12-24');
assert.notEqual(today, dayKey(new Date(2026,11,25,0,0)));
assert.deepEqual(pack(today), pack(today));
assert.notDeepEqual(pack(today), pack('2026-12-25'));
for (let i=0; i<365; i++) {
  const cards = pack(dayKey(new Date(2026,0,i+1)));
  assert.equal(new Set(cards.map(s => s.name)).size, 3);
  for (const s of cards) {
    setShareUrl(s);
    assert.equal(idOf(readShareUrl()), idOf(s));
  }
}
const sample = {name:'Mira',salt:0,rarity:'RARE',shiny:false,mythology:'greek',seed:'mira',temperament:'lazy'};
assert.equal(lore(sample),lore({...sample}));
const found = collect([],sample);
found[0].favorite = true;
found[0].best = 6;
const repeated = collect(found, {...sample, name:'MIRA'});
assert.equal(repeated.length,1);
assert.equal(repeated[0].best,6);
assert.ok(repeated[0].favorite);
const more = collect(repeated,{...sample,salt:1});
assert.equal(more.length,2);
assert.equal(more[0].best,0);
assert.ok(saveAlbum(more));
assert.deepEqual(JSON.parse(JSON.stringify(more)),loadAlbum());
store.set('mythkin:v5:album','[null,{},false]');
assert.deepEqual(loadAlbum(),[]);
console.log('Daily packs, field notes and album persistence ok');

for (const pose of ['Candid','Wink','Cheer','Sleepy','Glare']) {
  for (const angle of [-65,-22,0,65]) {
    const print = {pose,angle,format:'square'};
    const link = new URL(printUrl(shareUrl(sample),print));
    assert.deepEqual(readPrint(link.search), print);
    assert.equal(link.searchParams.get('card'),'1');
  }
}
assert.deepEqual(readPrint('?pose=invalid&a=-9000&shape=wide'), {pose:'Candid',angle:-22,format:'portrait'});
console.log('Card pose links ok');

assert.ok(stamps([]).every(a => a.score === 0));
const five = Array.from({length:5},(_,salt) => ({...sample,salt, best:8, shiny:true}));
assert.deepEqual(stamps(five).filter(a=>a.score >= a.goal).map(a=>a.title),
  ['First steps','Many faces','Stargazer']);
console.log('Album stamps ok');

assert.deepEqual(stamps(five.map(f => ({ ...f, favorite:true }))).find(a => a.title === 'Inner circle').score, 5);
assert.equal(stamps(Array(25).fill(sample)).find(a => a.title === 'Curator').score, 25);
const original = {name:'mira',salt:2};
const donor = {name:'kai',salt:4};
const recipe = {...original, donor};
const hybrid = summonGenome(recipe);
assert.deepEqual(hybrid.palette, summonGenome(donor).palette);
assert.deepEqual(hybrid.head, summonGenome(original).head);
assert.notEqual(hybrid.seed, summonGenome(original).seed);
setShareUrl(recipe);
assert.deepEqual(readShareUrl(), recipe);
assert.deepEqual(summonGenome(readShareUrl()), hybrid);
const mixed = collect(collect([],summonGenome(original)), hybrid);
mixed[0].favorite = true;
assert.ok(saveAlbum(mixed));
assert.equal(loadAlbum().length,2);
assert.deepEqual(summonGenome(loadAlbum()[0]), hybrid);
assert.ok(loadAlbum()[0].favorite && !loadAlbum()[1].favorite);
pushRecent(original);
pushRecent(recipe);
assert.deepEqual(loadRecent().slice(0,2), [recipe, original]);
for (const frame of ['bloom','ember','astral']) {
  const print = {pose:'Cheer', angle:30, format:'portrait', frame};
  href = printUrl(shareUrl(recipe), print);
  assert.deepEqual(readPrint(new URL(href).search), print);
  assert.deepEqual(readShareUrl(), recipe);
}
assert.equal(readPrint('?frame=bogus').frame,undefined);
href = shareUrl(recipe).replace('mr=4','mr=-4');
assert.equal(readShareUrl(), null);
console.log('Fusions and card frames round-trip');
