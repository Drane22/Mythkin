// App review over Chrome DevTools: intro, summon ritual, reveal, reroll, share sheet, browse, mobile.
// Needs the Vite dev server (APP_URL, default http://127.0.0.1:5199/) and Chrome with --remote-debugging-port (CDP_PORT, default 9351).
import {send, evaluate, delay, shot, click, clickText, type, state, waitFor, APP, errors, socket} from './review-client.mjs';

await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
const ready = () => waitFor('document.querySelector(".shrine")?.dataset.busy === "false" && !!document.querySelector(".plate-name")');
const report = {};
for (const [label, w, h, mobile] of [['desktop', 1440, 900, false], ['mobile', 390, 844, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await evaluate(`localStorage.clear()`).catch(() => {});
  await send('Page.navigate', { url: APP });
  for (let i = 0; i < 120 && !(await evaluate('!!document.querySelector(".shrine canvas")').catch(() => false)); i++) await delay(250);
  await waitFor('document.querySelector(".shrine")?.dataset.busy === "false" && !!document.querySelector(".shrine canvas")');
  await delay(900);
  await shot(`${label}-1-intro`);
  await click('.top .px-icon');
  if (!await evaluate('document.querySelector(".top .px-icon").ariaPressed === "true"')) throw new Error('Sound toggle');
  await type('Drane');
  await delay(450); await shot(`${label}-2-ritual`);
  await ready(); await delay(900); await shot(`${label}-3-reveal`);
  const afterSummon = await state();
  await clickText('Reroll'); await ready(); await delay(550); await shot(`${label}-4-reroll`);
  const afterReroll = await state();
  await clickText('Share'); await waitFor('!!document.querySelector(".foil-face img")');
  await evaluate('document.querySelector(".foil-zone").focus()');
  await send('Input.dispatchKeyEvent', {type:'keyDown', key:'ArrowRight', code:'ArrowRight'});
  await delay(350);
  if (!await evaluate('document.querySelector(".foil-face").dataset.active === "true"')) throw new Error('Foil did not tilt');
  await shot(`${label}-5-share`);
  const sheet = await evaluate(`!!document.querySelector('.sheet-card img')`);
  await click('.sheet .px-icon'); await delay(300);
  await click('.plate .nav:last-of-type'); await ready(); await delay(550); await shot(`${label}-6-browse`);
  const afterBrowse = await state();
  report[label] = { afterSummon, afterReroll, sheet, afterBrowse };
}
// A shared link opens straight into its monster.
await send('Page.navigate', { url: `${APP}?v=5&n=${Buffer.from('mira').toString('base64url')}&r=2` });
await ready(); await delay(500); await shot('shared-link');
report.shared = await state();
// Interactive links restore the foil viewer, including on a touch-only viewport.
await send('Page.navigate', {url: APP + '?v=5&n=YW1hcmE&card=1'});
await waitFor('!!document.querySelector(".foil-face img")?.naturalWidth');
const center = await evaluate(`(() => {
  const r = document.querySelector('.foil-zone').getBoundingClientRect();
  return { x:r.x + r.width/2, y:r.y+r.height/2 };
})()`);
await send('Emulation.setTouchEmulationEnabled', { enabled:true });
const touch = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints:points });
await touch('touchStart', [center]);
await touch('touchMove', [{ x:center.x+84, y:center.y-58 }]);
await delay(320);
if (!await evaluate(`document.querySelector('.foil-label').textContent.includes('Prismatic') &&
  document.querySelector('.foil-face').style.transform.includes('rotateY') &&
  parseFloat(document.querySelector('.foil-face').style.getPropertyValue('--lit-x')) > 50`))
  throw new Error('Touch reflection missing');
await shot('mythic-tilt');
await touch('touchEnd', []);
await click('.flip');
await waitFor('document.querySelector(".card-turn").dataset.back === "true"');
await delay(600);
await shot('mythic-back');
await click('.flip');
await delay(550);
await send('Emulation.setEmulatedMedia', { features:[{name:'prefers-reduced-motion',value:'reduce'}] });
await clickText('SQUARE');
await waitFor('!!document.querySelector(".foil-zone[data-format=square] img")?.naturalWidth');
await evaluate('document.querySelector(".foil-zone").focus()');
await send('Input.dispatchKeyEvent', {type:'keyDown',key:'ArrowLeft',code:'ArrowLeft'});
if (!await evaluate('document.querySelector(".foil-face").style.transform === "none"')) throw new Error('Reduced motion tilt');
await shot('square-reduced');
const beforePose = await evaluate('document.querySelector(".foil-face img").src.slice(-4000)');
await evaluate(`(() => { const s=document.querySelector('.photo-tools select'); s.value='Cheer'; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
await click('[aria-label="Turn right"]');
await waitFor('document.querySelector(".sheet-card")?.ariaBusy === "false"');
if (beforePose === await evaluate('document.querySelector(".foil-face img").src.slice(-4000)')) throw new Error('Pose did not update');
await shot('posed');
await send('Page.navigate',{url: APP+'?v=5&n=YW1hcmE&card=1&pose=Cheer&a=-7&shape=square'});
await waitFor('!!document.querySelector(".foil-zone[data-format=square] img")?.naturalWidth');
if (!await evaluate(`document.querySelector('.photo-tools select').value === 'Cheer' && document.querySelector('[aria-label="Face forward"]').textContent.startsWith('-7')`)) throw new Error('Pose link failed');
await send('Emulation.setEmulatedMedia', { features:[] });
await send('Emulation.setTouchEmulationEnabled', { enabled:false });
console.log(JSON.stringify({ report, errors }, null, 1));
const bad = Object.values(report).flatMap((r) => ('name' in r ? [r] : [r.afterSummon, r.afterReroll, r.afterBrowse])).filter((x) => x.overflow || !x.stageH);
if (errors.length || bad.length) { console.error('v5 app review FAILED'); process.exitCode = 1; }
socket.close();
