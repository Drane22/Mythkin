// Run with the Vite dev server and an isolated Chrome review instance (same settings as v5-app-review).
import {send, evaluate, delay, APP, errors, socket} from './review-client.mjs';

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
