// Elevator big-button switch QA: off -> calling(lit) -> open -> cancel close -> ride floor
// Run: node tests/qa-elevator.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9253',
  '--user-data-dir=/tmp/maopi-aptscene-profile-'+Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9253/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
  await sleep(250);
}
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map();
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
};
function send(method, params = {}, sessionId) {
  return new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params, sessionId })); });
}
async function makePage(w, h, mobile) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { sessionId,
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 120));
      return r.result.value;
    },
    async waitFor(expr, timeout = 120000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(300); }
      return false;
    },
    async shot(name) {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }, sessionId);
      fs.writeFileSync(SHOT + '/apt-scene-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot apt-scene-' + name);
    },
    async clickId(id) { // real mouse click at element center (customer path)
      const r = await page.eval(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(150); return true;
    },
    async clickTextReal(sel, txt) {
      const r = await page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(150); return true;
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld');
  await page.waitFor('__ld.done');
  await sleep(800);
  return page;
}

async function gotoApt(P){
  await P.clickTextReal('#mBtns button','跳过，我自己逛'); await sleep(800);
  await P.clickId('btnExplore'); await sleep(1000);
  await P.clickTextReal('.cnTile','四川'); await sleep(1000);
  for(let i=0;i<6;i++){ if(await P.eval(`!!document.getElementById('exitLobbyBtn')`))break;
    await P.clickTextReal('.regionCard',''); await sleep(900); }
  ok('drill-down direct 1F corridor', await P.eval(`__maopi.aptView()==='lobby'&&document.getElementById('mapHead').textContent.includes('1F 走廊')`));
  await sleep(1600);
}
let P;
{
  P=await makePage(1024,640,false);
  await gotoApt(P);
  ok('lobby decor hook', await P.waitFor(`window.__lobbyDecor&&__lobbyDecor().doors===5`,30000));
  await sleep(1800); await P.shot('desk-corridor');
  const d=await P.eval(`__lobbyDecor()`);
  console.log('lobby',JSON.stringify(d));
  ok('camera pulled back from avatar', Math.abs(d.playerX-d.camX)>=2.5);
  ok('sleeping cat away from spawn camera', d.petPos[2][0]>6);
}
const realErrors=errors.filter(e=>!/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length===0);
if(realErrors.length)console.log(realErrors.join('\n'));
console.log(`lobby-camera QA ${pass}/${pass+fail}`);
chrome.kill(); process.exit(fail?1:0);
