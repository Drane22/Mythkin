// Run with the Vite dev server and an isolated Chrome review instance (same settings as v5-app-review).
const PORT = process.env.CDP_PORT ?? '9351';
const APP = process.env.APP_URL ?? 'http://127.0.0.1:5199/';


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

try {
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate', {url:APP});
  for (let i=0; i<240; i++) {
    if (await evaluate('!!window.__stage?.live && document.querySelector(".shrine")?.dataset.busy === "false"').catch(()=>false)) break;
    await delay(150);
  }
  const results = await evaluate(`(async () => {
    const stage = window.__stage;
    const { generateGenome } = await import('/src/v5/genome.ts');
    const rows = [];
    const samples = ['Basil','Amara','Drane','Mira'];
    for (let i = 0; i < 100; i++) {
      const name = i % 10 < 8 ? samples[i % 10 % 4] : 'name-' + i;
      const g = generateGenome(name);
      const cached = stage.cache.has(g.seed);
      const start = performance.now();
      let ready;
      await stage.present(g, .32, 0, i % 2 ? -1 : 1, () => ready = performance.now());
      if (stage.live.genome.seed !== g.seed || stage.cache.size > 4 || stage.trans || stage.live.rig.root.parent !== stage.live.group)
        throw new Error('Invalid stage after switch ' + i);
      rows.push({cached, prepare: Math.round(ready-start), total: Math.round(performance.now()-start),
        geometries: stage.renderer.info.memory.geometries, programs:stage.renderer.info.programs.length});
    }
    return rows;
  })()`);
  for (const cached of [false,true]) {
    const rows = results.filter(r => r.cached === cached);
    const values = rows.map(r => r.prepare).sort((a,b)=>a-b);
    console.log({cached, count:rows.length, medianMs:values[Math.floor(values.length/2)], p95Ms:values[Math.floor(values.length*.95)]});
  }
  console.log('Every tenth switch', results.filter((_,i)=>i%10===9));
  if (!results.some(r=>r.cached) || errors.length) throw new Error(JSON.stringify(errors));
} finally {
  socket.close();
}
