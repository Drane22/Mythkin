// Share links and recent history round-trip (bundled with esbuild, browser globals stubbed).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'v5-links-'));
const out = join(dir, 'links.mjs');
await build({ stdin: { contents: "export * from './src/app/links.ts'; export * from './src/app/recent.ts';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent' });

const store = new Map();
let href = 'https://example.test/mythkin/?debug=1#x';
globalThis.window = {
  get location() { return { href, search: new URL(href).search }; },
  history: { replaceState: (_s, _t, url) => { href = url; } },
};
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const { shareUrl, readShareUrl, setShareUrl, loadRecent, pushRecent } = await import(pathToFileURL(out).href);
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
