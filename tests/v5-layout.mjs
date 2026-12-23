// Exercise short landscape phones, small portrait devices and desktop controls.
import assert from 'node:assert/strict';
import {send, evaluate, waitFor, delay, shot, click, socket, errors, APP} from './review-client.mjs';

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate',{url:APP+'?v=5&n=ZHJhbmU'});
  await waitFor('!!document.querySelector(".identity") && document.querySelector(".shrine").dataset.busy === "false"');
  for (const [width,height] of [[320,568],[360,640],[667,375],[844,390],[1024,768]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<900,deviceScaleFactor:1});
    await delay(400);
    await shot('layout-'+width);
    const issues = await evaluate(`(() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      const bad = [...document.querySelectorAll('.top button,.dock button,.dock input,.identity,.plate')]
        .filter(e => {const b=e.getBoundingClientRect();return b.left<-.5 || b.right>innerWidth+.5 || b.top<-.5 || b.bottom>innerHeight+.5;})
        .map(e=>e.className);
      if(rect('.identity').top < rect('.top').bottom) bad.push('header overlap');
      if(rect('.plate').top-rect('.identity').bottom<90) bad.push('monster space');
      return bad;
    })()`);
    assert.deepEqual(issues,[],width+'px '+issues);
    await click('.gift');
    await waitFor('!!document.querySelector(".library")');
    assert.ok(await evaluate('document.querySelector(".library").scrollWidth <= document.querySelector(".library").clientWidth+1'));
    await click('.library .px-icon');
    await waitFor('!document.querySelector(".library")');
  }
  assert.deepEqual(errors, []);
  console.log('Five viewport checks passed.');
} finally { socket.close(); }
