// App review over Chrome DevTools: intro, summon ritual, reveal, reroll, share sheet, browse, mobile.
// Needs the Vite dev server (APP_URL, default http://127.0.0.1:5199/) and Chrome with --remote-debugging-port (CDP_PORT, default 9351).
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = process.env.CDP_PORT ?? '9351';
const APP = process.env.APP_URL ?? 'http://127.0.0.1:5199/';
const OUT = process.env.OUT ?? 'artifacts/v5-app';
mkdirSync(OUT, { recursive: true });

const tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const tab = tabs.find((t) => t.type === 'page');
const socket = new WebSocket(tab.webSocketDebuggerUrl);
const pending = new Map(); let serial = 0; const errors = [];
socket.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
});
await new Promise((r) => socket.addEventListener('open', r, { once: true }));
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++serial; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { const { data } = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64')); };
const click = (sel) => evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})][0]; if (!b) throw new Error('missing ${sel}'); b.click(); return true; })()`);
const clickText = (text) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(${JSON.stringify(text)})); if (!b) throw new Error('missing ${text}'); b.click(); return true; })()`);
const type = async (text) => {
  await evaluate(`document.querySelector('.summon input').focus()`);
  await send('Input.insertText', { text });
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
};
const state = () => evaluate(`({ name: document.querySelector('.plate-name')?.textContent ?? null, banner: document.querySelector('.banner')?.textContent ?? null, url: location.search, overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight || [...document.querySelectorAll('.dock button, .dock input, .top button')].some((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 0.5; }), stageH: document.querySelector('.shrine-stage').getBoundingClientRect().height })`);

await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
const report = {};
for (const [label, w, h, mobile] of [['desktop', 1440, 900, false], ['mobile', 390, 844, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await evaluate(`localStorage.clear()`).catch(() => {});
  await send('Page.navigate', { url: APP });
  for (let i = 0; i < 120 && !(await evaluate('!!document.querySelector(".shrine canvas")').catch(() => false)); i++) await delay(250);
  await delay(1800);
  await shot(`${label}-1-intro`);
  await type('Drane');
  await delay(450); await shot(`${label}-2-ritual`);
  await delay(2600); await shot(`${label}-3-reveal`);
  const afterSummon = await state();
  await clickText('REROLL'); await delay(2200); await shot(`${label}-4-reroll`);
  const afterReroll = await state();
  await clickText('SHARE'); await delay(2500); await shot(`${label}-5-share`);
  const sheet = await evaluate(`!!document.querySelector('.sheet-card img')`);
  await click('.sheet .px-icon'); await delay(300);
  await click('.plate .nav:last-of-type'); await delay(2200); await shot(`${label}-6-browse`);
  const afterBrowse = await state();
  report[label] = { afterSummon, afterReroll, sheet, afterBrowse };
}
// A shared link opens straight into its monster.
await send('Page.navigate', { url: `${APP}?v=5&n=${Buffer.from('mira').toString('base64url')}&r=2` });
await delay(4500); await shot('shared-link');
report.shared = await state();
console.log(JSON.stringify({ report, errors }, null, 1));
const bad = Object.values(report).flatMap((r) => ('name' in r ? [r] : [r.afterSummon, r.afterReroll, r.afterBrowse])).filter((x) => x.overflow || !x.stageH);
if (errors.length || bad.length) { console.error('v5 app review FAILED'); process.exitCode = 1; }
socket.close();
