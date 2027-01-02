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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9243',
  '--user-data-dir=/tmp/maopi-elevator-profile-'+Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9243/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
      fs.writeFileSync(SHOT + '/elevator-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot elevator-' + name);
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
      const r = await page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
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
async function gotoLobby(P) {
  await P.clickId('btnExplore'); await sleep(1000);
  await P.clickTextReal('.cnTile', '四川');
  await sleep(1000);
  for (let i = 0; i < 6; i++) {
    if (await P.eval(`!!document.getElementById('exitLobbyBtn')`)) break;
    await P.clickTextReal('.regionCard', '');
    await sleep(900);
  }
  ok('drill-down direct 1F corridor (no exterior)', await P.eval(`__maopi.aptView()==='lobby'&&document.getElementById('mapHead').textContent.includes('1F 走廊')`));
  ok('lobby elevator state hook', await P.waitFor(`window.__maopi&&__maopi.elev()&&__maopi.elev().state==='off'`, 30000));
  await sleep(1200);
  // real drag to turn around and face the elevator panel (customer path)
  const cvr = await P.eval(`(()=>{const e=document.querySelector('#grid canvas');if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2,w:b.width}})()`);
  if (cvr) {
    const x1 = cvr.x - cvr.w * 0.28, x2 = cvr.x + cvr.w * 0.28;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: cvr.y }, P.sessionId);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: cvr.y, button: 'left', buttons: 1, clickCount: 1 }, P.sessionId);
    for (let i = 1; i <= 12; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * i / 12, y: cvr.y, buttons: 1 }, P.sessionId);
      await sleep(50);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: cvr.y, button: 'left', buttons: 0 }, P.sessionId);
    await sleep(900);
  }
}
// ---- desktop ----
{
  const P = await makePage(1280, 800, false);
  await gotoLobby(P);
  ok('off label on head button', await P.eval(`document.getElementById('openElevBtn').textContent.includes('关')`));
  await P.shot('desktop-off');
  await P.clickId('openElevBtn');
  ok('calling state', await P.waitFor(`__maopi.elev().state==='calling'`, 5000));
  await sleep(280); await P.shot('desktop-calling');
  ok('calling label lit', await P.eval(`/已呼叫|开门中/.test(document.getElementById('openElevBtn').textContent)`));
  ok('open state', await P.waitFor(`__maopi.elev().state==='open'&&__maopi.elev().openAmt>0.7`, 8000));
  await P.shot('desktop-open');
  ok('floor modal after open', await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.querySelectorAll('.elevFlBtn').length===20`, 8000));
  await P.shot('desktop-modal');
  await P.clickTextReal('#mBtns button', '取消');
  ok('cancel closes to off', await P.waitFor(`__maopi.elev().state==='off'&&__maopi.elev().openAmt<0.35`, 25000));
  await sleep(500); await P.shot('desktop-closed');
  // ride to another floor
  const fl0 = await P.eval(`__maopi.elev().floor`);
  await P.clickId('openElevBtn');
  await P.waitFor(`document.getElementById('modal').style.display==='flex'`, 10000);
  await P.clickTextReal('.elevFlBtn', (fl0 === 20 ? 19 : 20) + 'F');
  ok('arrive other floor open', await P.waitFor(`__maopi.elev().floor!==${fl0}&&__maopi.elev().state==='open'`, 10000));
  await sleep(600); await P.shot('desktop-arrived');
  ok('auto close after arrive', await P.waitFor(`__maopi.elev().state==='off'`, 10000));
}
// ---- mobile portrait ----
{
  const P = await makePage(390, 844, true);
  await gotoLobby(P);
  await P.shot('mobile-off');
  await P.clickId('openElevBtn');
  await P.waitFor(`__maopi.elev().state==='calling'`, 5000);
  await sleep(280); await P.shot('mobile-calling');
  ok('mobile open state', await P.waitFor(`__maopi.elev().state==='open'&&__maopi.elev().openAmt>0.7`, 8000));
  await P.shot('mobile-open');
}
const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`elevator QA ${pass}/${pass + fail}`);
chrome.kill();
process.exit(fail ? 1 : 0);
