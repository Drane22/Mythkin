// Prototype visual review over Chrome DevTools.
// Start Vite (default port 5199) and a Chrome with --remote-debugging-port (default 9351) first.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const PORT = process.env.CDP_PORT ?? '9351';
const APP = process.env.APP_URL ?? 'http://127.0.0.1:5199/prototype.html';
const OUT = process.env.OUT ?? 'artifacts/v5';
mkdirSync(OUT, { recursive: true });

const tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const tab = tabs.find((t) => t.type === 'page');
const socket = new WebSocket(tab.webSocketDebuggerUrl);
const pending = new Map(); let serial = 0; const errors = [];
socket.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
});
await new Promise((r) => socket.addEventListener('open', r, { once: true }));
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++serial; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name, clip) => { const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64')); return Buffer.from(data, 'base64'); };

await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: APP });
for (let i = 0; i < 120 && !(await evaluate('!!window.__v5').catch(() => false)); i++) await delay(250);
if (!(await evaluate('!!window.__v5'))) { console.error('Prototype did not load', errors); process.exit(1); }
await delay(1500);
await shot('page');

const names = process.argv.slice(2).length ? process.argv.slice(2) : ['Amihan', 'Drane', 'Kenji', 'Ishtar', 'Mira', 'Sora', 'Elio', 'Tomas', 'Gaia', 'Yuki', 'Freya', 'Rhea', 'Ena', 'Ines', 'Xena', 'Hana', 'Jiro', 'Kai', 'Lila', 'Pia'];
const clip = await evaluate('(()=>{const r=document.getElementById("stage").getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()');
const cols = 5, cw = 336, ch = Math.round((cw * clip.height) / clip.width);
const board = createCanvas(cw * cols, ch * Math.ceil(names.length / cols));
const ctx = board.getContext('2d');
ctx.imageSmoothingEnabled = false;
for (const [i, n] of names.entries()) {
  await evaluate(`__v5.show(${JSON.stringify(n)}, 0, null)`);
  await delay(900);
  const png = await loadImage(await shot(`stage-${n.toLowerCase()}`, clip));
  ctx.drawImage(png, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
}
writeFileSync(`${OUT}/board.png`, board.toBuffer('image/png'));

// Films and extras: each alone on one monster (turned a little so the sheen shows), then skins with wear.
const FX = ['bubble', 'patina', 'veins', 'flip', 'ribbon', 'crackle', 'oil', 'chrome', 'gem', 'prism', 'glass', 'dust', 'glow', 'glitch', 'shadow'];
const fxName = process.env.FX_NAME ?? 'Kenji';
await evaluate(`__v5.show(${JSON.stringify(fxName)}, 0, null)`); await delay(700);
// Turn it a little so view-dependent films show their sweep.
await evaluate('__v5.stage.nudge && __v5.stage.nudge(0.9)'); await delay(300);
const board5 = async (file, items, apply) => {
  const rows = Math.ceil(items.length / 5);
  const cv = createCanvas(cw * 5, ch * rows); const c2 = cv.getContext('2d'); c2.imageSmoothingEnabled = false;
  c2.font = '18px monospace'; c2.fillStyle = '#fff';
  for (const [i, k] of items.entries()) {
    await evaluate(apply(k)); await delay(450);
    const png = await loadImage(await shot(`${file}-${k}`, clip));
    c2.drawImage(png, (i % 5) * cw, Math.floor(i / 5) * ch, cw, ch);
    c2.fillText(k.toUpperCase(), (i % 5) * cw + 8, Math.floor(i / 5) * ch + 24);
  }
  writeFileSync(`${OUT}/${file}.png`, cv.toBuffer('image/png'));
};
await board5('effects', FX, (k) => `__v5.stage.setEffects([${JSON.stringify(k)}], { skin: 'smooth', wear: 0 })`);
await board5('skins', ['smooth', 'scales', 'fur', 'bark', 'stone', 'slime', 'feathers', 'patched', 'smooth-worn', 'stone-worn'],
  (k) => `__v5.stage.setEffects([], { skin: ${JSON.stringify(k.replace('-worn', ''))}, wear: ${k.endsWith('-worn') ? 1 : 0.15} })`);

if (process.env.QUICK) { console.log(JSON.stringify({ errors }, null, 1)); process.exit(0); }
// Transitions: each one frozen at five points of progress.
const TR = ['dissolve', 'poof', 'ground', 'portal', 'whip', 'mosaic'], P = [0.15, 0.35, 0.5, 0.7, 0.9];
const tw = 240, th = Math.round((tw * clip.height) / clip.width);
const trBoard = createCanvas(tw * P.length, th * TR.length); const tctx = trBoard.getContext('2d'); tctx.imageSmoothingEnabled = false;
tctx.font = '14px monospace'; tctx.fillStyle = '#fff';
for (const [row, k] of TR.entries()) {
  await evaluate(`__v5.show(${JSON.stringify(names[row % names.length])}, 0, null)`); await delay(500);
  await evaluate(`__v5.show(${JSON.stringify(names[(row + 7) % names.length])}, 0, ${JSON.stringify(k)})`);
  for (const [c, p] of P.entries()) {
    await evaluate(`__v5.stage.seekTransition(${p})`); await delay(120);
    const png = await loadImage(await shot(`tr-${k}-${c}`, clip));
    tctx.drawImage(png, c * tw, row * th, tw, th);
  }
  tctx.fillText(k.toUpperCase(), 6, row * th + 18);
  await evaluate('__v5.stage.seekTransition(1)');
}
writeFileSync(`${OUT}/transitions.png`, trBoard.toBuffer('image/png'));

// Motion check: poke and capture mid-reaction, then spin.
await evaluate(`__v5.show(${JSON.stringify(names[0])}, 0, null)`); await delay(600);
await evaluate('__v5.stage.poke()'); await delay(180); await shot('poke-a', clip); await delay(250); await shot('poke-b', clip);
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await delay(700); await shot('mobile');
const overflow = await evaluate('document.documentElement.scrollWidth > innerWidth');
console.log(JSON.stringify({ errors, overflow }, null, 1));
socket.close();
