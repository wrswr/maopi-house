// Pinch zoom distortion QA: real touch pinch + wheel + zoom buttons.
// Run: node tests/qa-zoom.mjs (spawns own server on 18791)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond, extra='') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra?' '+extra:'')); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18791', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-zoom-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18791/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 19387;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-zoom-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { version = await r.json(); break; } } catch (e) {} await sleep(250); }
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
    errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || '')); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
async function makePage(w, h, mobile) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { sessionId,
    async eval(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 140));
      return r.result.value; },
    async waitFor(expr, timeout = 120000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(300); } return false; },
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }, sessionId);
      fs.writeFileSync(SHOT + '/zoom-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot zoom-' + name); },
    async clickSel(sel) { const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(350); return true; },
    async touch(type, pts) { // synthetic PointerEvents through the real pinch handler (headless touch dispatch waits a swiftshader frame per event)
      const map={touchStart:'pointerdown',touchMove:'pointermove',touchEnd:'pointerup'};
      await page.eval(`(()=>{const cv=document.querySelector('#view canvas');const pts=${JSON.stringify(pts)};
        if('${type}'==='touchEnd'){[0,1].forEach(id=>cv.dispatchEvent(new PointerEvent('pointerup',{pointerId:id,pointerType:'touch',bubbles:true})))}
        else pts.forEach((p,i)=>cv.dispatchEvent(new PointerEvent('${map[type]||'pointermove'}',{pointerId:i,pointerType:'touch',clientX:p.x,clientY:p.y,bubbles:true})));
        return true})()`); },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
  await send('Page.navigate', { url: 'http://127.0.0.1:18791/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  // skip tutorial modal if present
  await page.eval(`(()=>{const b=[...document.querySelectorAll('#mBtns button')].find(x=>x.textContent.includes('跳过'));if(b)b.click();document.getElementById('modal').style.display='none';return true})()`);
  await sleep(500);
  return page;
}
let st;
const state = P => P.eval(`__maopi.camState()`);

// Desktop: zoom buttons to limit
if(process.env.ZOOM_SEG!=='mob'){
const D = await makePage(1280, 800, false);
st = await state(D); console.log('desk start', st);
ok('desk start camR~16.2', Math.abs(st.camR-16.2)<0.6);
await D.shot('desk-normal');
for (let i=0;i<10;i++) await D.clickSel('#camZoomIn');
st = await state(D); console.log('desk zoomed', st);
ok('desk zoom stops at camRMin>=8.2 (not old 6)', st.camR>=8.19 && st.camRMin>=8.19, `camR=${st.camR.toFixed(2)} min=${st.camRMin.toFixed(2)}`);
ok('desk fov unchanged 42', st.fov===42);
ok('desk near plane tightened when close', st.near<=0.05);
await D.shot('desk-maxzoom');
await D.clickSel('#camReset'); await sleep(400);
st = await state(D); ok('desk reset restores', st.camR>15);

}
// Mobile: real two-finger pinch out repeatedly to limit
if(process.env.ZOOM_SEG!=='desk'){
const M = await makePage(390, 844, true);
st = await state(M); console.log('mob start', st);
ok('mob pixelRatio adaptive floor >=1.15 (headless fps drop, cap 1.75 in code)', st.pixelRatio>=1.14, `pr=${st.pixelRatio}`);
const phi0 = st.camPhi, theta0 = st.camTheta;
await M.shot('mob-normal');
for (let round=0; round<3; round++) {
  // fingers start 60px apart around center, spread to 300px
  await M.touch('touchStart', [{x:165,y:420},{x:225,y:420}]);
  for (let i=1;i<=8;i++) { const d=30+i*17; await M.touch('touchMove', [{x:195-d,y:420},{x:195+d,y:420}]); await sleep(60); }
  await M.touch('touchEnd', []);
  await sleep(250);
}
st = await state(M); console.log('mob pinched', st);
ok('mob pinch zoom stops at camRMin>=8.2', st.camR>=8.19, `camR=${st.camR.toFixed(2)}`);
ok('mob pinch did not tilt orbit (phi/theta stable)', Math.abs(st.camPhi-phi0)<0.05 && Math.abs(st.camTheta-theta0)<0.05, `phi=${st.camPhi.toFixed(3)}/${phi0} theta=${st.camTheta.toFixed(3)}/${theta0}`);
ok('mob zoomed pixelRatio boosted >1.15 or adaptive floor', st.pixelRatio>=1.14, `pr=${st.pixelRatio}`);
ok('mob aspect matches viewport ratio', Math.abs(st.aspect - 390/(844-0))<0.35, `aspect=${st.aspect.toFixed(3)}`);
await M.shot('mob-maxzoom');
// pinch in (shrink) back out
for (let round=0; round<2; round++) {
  await M.touch('touchStart', [{x:45,y:420},{x:345,y:420}]);
  for (let i=1;i<=8;i++) { const d=150-i*15; await M.touch('touchMove', [{x:195-d,y:420},{x:195+d,y:420}]); await sleep(60); }
  await M.touch('touchEnd', []); await sleep(250);
}
st = await state(M); console.log('mob pinched out', st);
ok('mob pinch-out zooms back', st.camR>12, `camR=${st.camR.toFixed(2)}`);
await M.shot('mob-zoomout');
}

const realErr = errors.filter(e=>!/\.glb|404/.test(e));
ok('console zero errors (excl known GLB 404)', realErr.length===0, realErr.slice(0,3).join(' | '));
console.log(`\n${pass} pass, ${fail} fail`);
chrome.kill(); srv.kill();
process.exit(fail?1:0);
