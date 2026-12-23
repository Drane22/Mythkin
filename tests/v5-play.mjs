import assert from 'node:assert/strict';
import {send, evaluate, delay, shot, click, clickText, waitFor, APP, errors, socket} from './review-client.mjs';

const ready = () => waitFor('document.querySelector(".shrine")?.dataset.busy === "false" && !!document.querySelector(".identity")');
try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width:390,height:844,deviceScaleFactor:1,mobile:true });
  await send('Page.navigate',{url: APP});
  await waitFor('!!document.querySelector(".shrine canvas") && document.querySelector(".shrine")?.dataset.busy === "false"');
  await click('.gift');
  await waitFor('document.querySelectorAll(".draw").length === 3');
  await shot('pack');
  const unopened = await evaluate('document.querySelectorAll(".draw[data-open=false]").length');
  await click(unopened ? '.draw[data-open=false]' : '.draw');
  await ready();
  await delay(850);
  const url = await evaluate('location.search');
  await shot('find');
  await click('.echo-button');
  await waitFor('!!document.querySelector(".echo")');
  await shot('echo');
  await evaluate(`window.notesPlayed=[];
    new MutationObserver(changes => changes.forEach(c => {
      if (c.target.dataset.lit === 'true' && c.target.tagName === 'BUTTON')
        window.notesPlayed.push([...c.target.parentNode.children].indexOf(c.target))
    })).observe(document.querySelector('.notes'),{subtree:true,attributes:true,attributeFilter:['data-lit']})`);
  await clickText('Start');
  await waitFor('document.querySelector(".echo h3")?.textContent === "Your turn"');
  const notes = await evaluate('window.notesPlayed.slice()');
  assert.equal(notes.length,2);
  for (const n of notes) { await click('.notes button:nth-child('+(n+1)+')'); await delay(120); }
  await waitFor('document.querySelector(".echo-score")?.textContent.includes("Best 1 / 8") || document.querySelector(".echo-score")?.textContent.includes("Round 2")');
  await click('.echo .px-icon');
  await click('.tools .book-link:nth-child(2)');
  await waitFor('!!document.querySelector(".recall")');
  await shot('album');
  await clickText('Stamps');
  await waitFor('document.querySelectorAll(".stamp-grid article").length===8');
  await shot('stamps');
  await click('.book-tabs button:nth-child(2)');
  await waitFor('!!document.querySelector(".star")');
  if (!await evaluate('document.querySelector(".star").ariaPressed === "true"')) await click('.star');
  await click('.library .px-icon');
  await send('Page.navigate',{url:APP});
  await waitFor('!!document.querySelector(".shrine canvas") && !!document.querySelector(".hero") && document.querySelector(".shrine").dataset.busy === "false"');
  await click('.tools .book-link:nth-child(2)');
  await waitFor('!!document.querySelector(".star")');
  assert.equal(await evaluate('document.querySelector(".star").ariaPressed'),'true');
  assert.ok(await evaluate('document.querySelector(".recall small:last-child").textContent.includes("1")'));
  await click('.recall');
  await ready();
  assert.equal(await evaluate('location.search'),url);
  await click('.gift');
  await waitFor('!!document.querySelector(".draw[data-open=true]")');
  assert.equal(await evaluate('document.querySelectorAll(".draw[data-open=false]").length'), Math.max(0, unopened-1));
  assert.deepEqual(errors,[]);
  console.log('Daily pack, echo round, favorite, persisted score and replay passed.');
} finally { socket.close(); }
