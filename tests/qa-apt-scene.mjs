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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9251',
  '--user-data-dir=/tmp/maopi-aptscene-profile-'+Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9251/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
  ok('drill-down skips exterior direct 1F corridor', await P.eval(`__maopi.aptView()==='lobby'&&document.getElementById('mapHead').textContent.includes('1F 走廊')&&!document.getElementById('aptModeBtn')`));
  await P.clickId('exitLobbyBtn'); await sleep(1200);
  ok('exterior optional entry from corridor', await P.eval(`__maopi.aptView()==='exterior'&&!!document.getElementById('aptModeBtn')`));
  await sleep(1600);
}
let P;
{
  P=await makePage(1024,640,false);
  await gotoApt(P);
  ok('day mode hook', await P.eval(`window.__aptScene&&window.__aptScene&&__aptScene().mode==='day'&&__aptScene().shops===4`));
  ok('laundry present', await P.eval(`window.__aptScene&&__aptScene().laundry>10`));
  ok('pets present cats+dogs', await P.eval(`window.__aptScene&&__aptScene().pets>=6&&__aptScene().cats>=3&&__aptScene().dogs>=2`));
  const petX1=await P.eval(`window.__aptScene&&__aptScene().petX[3]`); await sleep(2500);
  ok('dog walking moves', await P.eval(`window.__aptScene&&__aptScene().petX[3]`)!==petX1);
  await P.shot('desk-day');
  await P.clickId('aptModeBtn'); await sleep(1800);
  ok('night mode + lit windows', await P.eval(`window.__aptScene&&window.__aptScene&&__aptScene().mode==='night'&&__aptScene().litWindows>25`));
  ok('night btn label', await P.eval(`((document.getElementById('aptModeBtn')||{}).textContent||'').includes('夜晚')`));
  await P.shot('desk-night');
  await P.clickId('aptModeBtn'); await sleep(1800);
  ok('rain mode', await P.eval(`window.__aptScene&&__aptScene().mode==='rain'`));
  ok('rain glow dimmed not blown out', await P.eval(`window.__aptScene&&__aptScene().shopEi<=.4&&__aptScene().lampI<=1.4`));
  ok('exterior pets scaled visible', await P.eval(`window.__aptScene&&__aptScene().petScale>=1.8`));
  await P.shot('desk-rain');
  await P.clickId('aptModeBtn'); await sleep(1500);
  ok('back to day', await P.eval(`window.__aptScene&&__aptScene().mode==='day'`));
  // into corridor
  await P.clickId('enterLobbyBtn');
  ok('lobby decor hook', await P.waitFor(`window.__lobbyDecor&&__lobbyDecor().doors===5`,30000));
  await sleep(1500); await P.shot('desk-corridor');
  ok('lobby pets present', await P.eval(`__lobbyDecor().pets>=3&&__lobbyDecor().cats>=2&&__lobbyDecor().dogs>=1`));
  ok('sleeping cat away from spawn camera', await P.eval(`__lobbyDecor().petPos[2][0]>6`));
  ok('elevator still off state', await P.eval(`__maopi.elev().state==='off'`));
  await P.clickId('openElevBtn');
  ok('elevator calling after decor', await P.waitFor(`__maopi.elev().state==='calling'`,6000));
  await sleep(400); await P.shot('desk-corridor-elev');
}{
  // same page resized to mobile portrait (avoid second full load in swiftshader)
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);
  await sleep(1200); await P.shot('mob-corridor');
  ok('mobile corridor decor', await P.eval(`!!window.__lobbyDecor&&__lobbyDecor().pets>=3`));
}

const realErrors=errors.filter(e=>!/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length===0);
if(realErrors.length)console.log(realErrors.join('\n'));
console.log(`apt-scene QA ${pass}/${pass+fail}`);
chrome.kill(); process.exit(fail?1:0);
