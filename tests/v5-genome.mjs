// Determinism and variety checks for the v5 genome (bundled on the fly with esbuild).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'v5-genome-'));
const out = join(dir, 'genome.mjs');
await build({ entryPoints: ['src/v5/genome.ts'], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent' });
const { generateGenome } = await import(pathToFileURL(out).href);
rmSync(dir, { recursive: true, force: true });

// Same name → identical monster; normalisation ignores case and punctuation; salt rerolls.
assert.deepEqual(generateGenome('Amihan'), generateGenome('Amihan'));
assert.deepEqual(generateGenome('  AMIHAN!! '), generateGenome('amihan'));
assert.notDeepEqual(generateGenome('Amihan', 1), generateGenome('Amihan', 0));

// Variety across many names.
const N = 2000, seen = {};
const count = (k, v) => { seen[k] ??= {}; seen[k][v] = (seen[k][v] ?? 0) + 1; };
const looks = new Set();
let closed = 0, roundish = 0;
const firsts = {};
for (let i = 0; i < N; i++) {
  const g = generateGenome(`name-${i}`);
  closed += g.mouth.rest < 0.5 ? 1 : 0;
  roundish += ['round', 'egg', 'pear', 'bean', 'onion'].includes(g.head.shape) ? 1 : 0;
  if (!firsts[g.rarity]) firsts[g.rarity] = `name-${i}`;
  for (const [k, v] of Object.entries({ arms: `${g.arms.style}x${g.arms.count}`, terrain: g.scene.terrain, sky: g.scene.sky, moon: g.scene.moon, myth: g.mythology, rarity: g.rarity, head: g.head.shape, eyes: g.eyes.layout, mouth: g.mouth.style, legs: g.legs.style, horns: g.horns.style, headwear: g.headwear, bodywear: g.bodywear })) count(k, v);
  looks.add([g.head.shape, g.eyes.layout, g.mouth.style, g.legs.style, g.horns.style, g.headwear, g.bodywear, g.ears.style].join('|'));
  assert.match(g.palette.skin, /^#[0-9a-f]{6}$/);
}
assert.equal(Object.keys(seen.myth).length, 14, 'all mythologies appear');
assert.equal(Object.keys(seen.rarity).length, 7, 'all rarities appear');
for (const k of ['head', 'eyes', 'mouth', 'legs']) for (const [v, c] of Object.entries(seen[k])) assert.ok(c / N < 0.5, `${k}=${v} dominates (${c})`);
assert.ok(looks.size > N * 0.9, `part combinations are mostly unique (${looks.size}/${N})`);
assert.ok(closed / N > 0.4 && closed / N < 0.7, `about half of mouths rest closed (${closed})`);
assert.ok(roundish / N < 0.45, `bulbous heads are a minority (${roundish})`);
assert.ok(Object.keys(seen.arms).length >= 12, 'arm styles and counts vary');
for (const k of ['terrain', 'sky', 'moon']) assert.ok(Object.keys(seen[k]).length >= 7, `${k} varies`);
console.log(JSON.stringify({ closed, roundish, arms: seen.arms, legs: seen.legs, firsts }));
console.log('v5 genome ok:', looks.size, 'unique part combinations of', N);
