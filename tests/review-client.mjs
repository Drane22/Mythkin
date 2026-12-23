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

async function waitFor(condition) {
  for (let i = 0; i < 240; i++) {
    if (await evaluate(condition).catch(() => false)) return;
    await delay(100);
  }
  throw new Error('Timed out ' + condition + JSON.stringify(errors));
}

export {send, evaluate, delay, shot, click, clickText, type, state, waitFor, APP, errors, socket};
