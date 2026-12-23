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

// Sculpt, anatomy and jewellery genes: each varies, nothing dominates among the monsters it can apply to.
const detail = {};
const tally = (k, v) => { detail[k] ??= {}; detail[k][v] = (detail[k][v] ?? 0) + 1; };
let dressed = 0;
for (let i = 0; i < N; i++) {
  const g = generateGenome(`name-${i}`);
  const F = g.face, A = g.anatomy, J = g.adorn;
  for (const k of ['brow', 'cheeks', 'chin', 'crest']) tally(k, F[k]);
  if (g.marks !== 'rune' && ['pair', 'cyclops', 'quad'].includes(g.eyes.layout)) tally('forehead', F.forehead);
  if (g.head.snout <= 0.5 && g.mouth.style !== 'beak') tally('nose', F.nose);
  if (g.eyes.style !== 'hollow' && g.eyes.style !== 'beady') tally('lids', F.lids);
  if (g.eyes.style === 'round') tally('pupil', g.iris.pupil);
  tally('teeth', g.dental.kind);
  if (g.horns.style !== 'none' && g.horns.style !== 'nubs') tally('hornDeco', g.extras.hornDeco);
  if (['pointed', 'droop', 'round'].includes(g.ears.style)) tally('earDeco', g.extras.earDeco);
  if (g.bodywear !== 'cloak') tally('chest', A.chest);
  tally('spine', A.spine);
  if (['twig', 'gangly', 'stub'].includes(g.arms.style) && g.arms.count) tally('shoulders', A.shoulders);
  if (['thin', 'serpent'].includes(g.tail.style)) tally('tailTip', A.tailTip);
  if (g.bodywear !== 'collar' && g.bodywear !== 'scarf') tally('necklace', J.necklace);
  if (['twig', 'gangly'].includes(g.arms.style) && g.arms.count) tally('wrists', J.wrists);
  if (['twig', 'hoof', 'bird', 'stubby', 'pogo', 'quad', 'tripod'].includes(g.legs.style)) tally('ankles', J.ankles);
  if (!['none', 'skull', 'slits'].includes(F.nose)) tally('noseRing', J.noseRing);
  tally('trim', J.trim);
  tally('papers', J.papers > 0 ? 'some' : 'none');
  tally('claws', A.claws); tally('knuckles', A.knuckles); tally('navel', A.navel);
  const extras = [A.chest, A.spine, A.shoulders, A.tailTip, J.necklace, J.wrists, J.ankles, J.noseRing, F.crest, F.chin, F.brow, F.cheeks].filter((v) => v !== 'none').length;
  if (extras >= 5) dressed++;
}
const minKinds = { brow: 6, cheeks: 6, chin: 7, crest: 8, forehead: 6, nose: 9, lids: 5, pupil: 8, teeth: 6, hornDeco: 6, earDeco: 6, chest: 6, spine: 5, shoulders: 5, tailTip: 7, necklace: 7, wrists: 4, ankles: 3, noseRing: 3, trim: 5 };
for (const [k, need] of Object.entries(minKinds)) {
  const vals = detail[k], total = Object.values(vals).reduce((a, b) => a + b, 0);
  assert.ok(Object.keys(vals).length >= need, `${k} varies (${Object.keys(vals).join(',')})`);
  for (const [v, c] of Object.entries(vals)) assert.ok(c / total <= 0.52, `${k}=${v} dominates (${c}/${total})`);
}
for (const k of ['claws', 'knuckles', 'navel', 'papers']) assert.ok(Object.keys(detail[k]).length === 2, `${k} toggles`);
assert.ok(dressed / N > 0.6, `most monsters carry plenty of detail (${dressed}/${N})`);
console.log(JSON.stringify(detail));
console.log(JSON.stringify({ closed, roundish, arms: seen.arms, legs: seen.legs, firsts }));
console.log('v5 genome ok:', looks.size, 'unique part combinations of', N);
