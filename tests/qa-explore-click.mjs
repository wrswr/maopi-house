// Real-mouse customer path: home -> explore -> province/region -> building window
// -> 神秘住户 modal -> 探索这里 -> result -> 开门参观进屋. No internal function calls
// for actions; eval only locates elements / reads state for assertions.
// Run: node tests/qa-explore-click.mjs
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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9244',
  '--user-data-dir=/tmp/maopi-explore-profile-'+Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9244/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
  const P = { sessionId,
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 120));
      return r.result.value;
    },
    async waitFor(expr, timeout = 120000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await P.eval(expr)) return true; } catch (e) {} await sleep(300); }
      return false;
    },
    async shot(name) {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }, sessionId);
      fs.writeFileSync(SHOT + '/explore-fix-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot explore-fix-' + name);
    },
    async mouse(x, y, type, buttons = 0) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mousePressed' ? 1 : 0 }, sessionId);
    },
    async realClick(x, y) {
      await P.mouse(x, y, 'mouseMoved'); await sleep(60);
      await P.mouse(x, y, 'mousePressed', 1); await sleep(90);
      await P.mouse(x, y, 'mouseReleased', 0); await sleep(120);
    },
    async rectOf(expr) {
      return P.eval(`(()=>{const e=${expr};if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,left:r.left,top:r.top}})()`);
    },
    async clickEl(expr, label) {
      const r = await P.rectOf(expr);
      if (!r) { ok('click ' + label + ' (element found)', false); return false; }
      await P.realClick(r.x, r.y); return true;
    },
    async drag(x1, y1, x2, y2) {
      await P.mouse(x1, y1, 'mouseMoved'); await sleep(60);
      await P.mouse(x1, y1, 'mousePressed', 1);
      for (let i = 1; i <= 10; i++) { await P.mouse(x1 + (x2 - x1) * i / 10, y1 + (y2 - y1) * i / 10, 'mouseMoved', 1); await sleep(40); }
      await P.mouse(x2, y2, 'mouseReleased', 0); await sleep(200);
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await P.waitFor('window.__maopi&&window.__ld');
  await P.waitFor('__ld.done');
  await sleep(900);
  return P;
}
const byText = (sel, txt) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>e.getClientRects().length).find(e=>e.textContent.includes(${JSON.stringify(txt)}))`;

const P = await makePage(1280, 800, false);
// 新手欢迎弹窗先跳过(客户真实路径), 否则点击被弹窗挡住
try { await P.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 20000);
  await P.clickEl(byText('#mBtns button', '跳过'), '跳过新手'); await sleep(800); } catch (e) {}
await P.shot('01-home');
await P.clickEl(`document.getElementById('btnExplore')`, '寻宝探索');
await sleep(1100); await P.shot('02-china');
await P.clickEl(byText('.cnTile', '四川') + `||document.querySelector('.cnTile')`, '省份');
await sleep(1100); await P.shot('03-province');
for (let i = 0; i < 6; i++) {
  console.log('region step', i, await P.eval(`document.getElementById('mapHead').textContent.slice(0,40)`));
  if (await P.eval(`!!document.getElementById('exitLobbyBtn')`)) break;
  await P.clickEl(`document.querySelector('.regionCard')`, '地区卡' + i);
  await sleep(1000);
}
ok('drill-down skips exterior direct 1F corridor', await P.eval(`__maopi.aptView()==='lobby'&&document.getElementById('mapHead').textContent.includes('1F 走廊')&&!document.getElementById('enterLobbyBtn')`));
await sleep(900); await P.shot('04-lobby1f');
// exterior is optional: corridor -> 看楼外观 -> 进楼坐电梯 back to corridor
await P.clickEl(`document.getElementById('exitLobbyBtn')`, '看楼外观');
await sleep(1200); await P.shot('04b-exterior-optional');
ok('exterior optional entry', await P.eval(`__maopi.aptView()==='exterior'&&!!document.getElementById('enterLobbyBtn')`));
await P.clickEl(`document.getElementById('enterLobbyBtn')`, '进楼坐电梯');
await sleep(1800); await P.shot('05-lobby');
ok('in corridor lobby', await P.eval(`!!document.getElementById('openElevBtn')`));
await P.clickEl(`document.getElementById('directUnitInp')`, '门牌输入框');
await send('Input.insertText', { text: '2005' }, P.sessionId);
await sleep(300);
await P.clickEl(`document.getElementById('directUnitBtn')`, '直达2005');
await sleep(1800); await P.shot('05b-door-2005');
let entered = false, explored = 0;
for (let attempt = 0; attempt < 9 && !entered; attempt++) {
  // real clicks around corridor door center until 神秘住户 modal appears
  let modalTitle = '';
  const cvr = await P.eval(`(()=>{const e=document.querySelector('#grid canvas');if(!e)return null;const b=e.getBoundingClientRect();return{left:b.left,top:b.top,w:b.width,h:b.height}})()`);
  outer:
  for (const fy of [0.42, 0.5, 0.34, 0.58, 0.26]) {
    for (const fx of [0.5, 0.44, 0.56, 0.38, 0.62]) {
      if (!cvr) break outer;
      await P.realClick(cvr.left + cvr.w * fx, cvr.top + cvr.h * fy);
      await sleep(500);
      modalTitle = await P.eval(`document.getElementById('modal').style.display==='flex'?document.getElementById('mTitle').textContent:''`);
      if (modalTitle.includes('神秘住户')) break outer;
      if (modalTitle) {
        await P.clickEl(byText('#mBtns button', '取消') + `||${byText('#mBtns button', '关闭')}`, '关闭弹窗');
        await sleep(500);
        break outer; // door already open/known; handled below via re-click logic
      }
    }
  }
  ok('神秘住户 modal opened by real door click: ' + modalTitle, modalTitle.includes('神秘住户'));
  if (!modalTitle.includes('神秘住户')) break;
  if (attempt === 0) await P.shot('06-mystery-modal');
  const before = await P.eval(`({points:__maopi.state().points,open:__maopi.state().map.tiles.filter(t=>t.open).length})`);
  await P.clickEl(byText('#mBtns button', '探索这里'), '探索这里');
  await sleep(1600);
  if (attempt === 0) await P.shot('07-after-explore');
  const after = await P.eval(`({points:__maopi.state().points,open:__maopi.state().map.tiles.filter(t=>t.open).length,
    modal:document.getElementById('modal').style.display==='flex'?document.getElementById('mTitle').textContent:'',
    btns:[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent)})`);
  console.log('attempt', attempt, 'before', before, 'after', after);
  ok('explore consumed 1 point (event/interval may refund)', after.points >= before.points - 1 && after.points <= before.points + 1);
  ok('explore opened a tile', after.open === before.open + 1);
  ok('explore gives visible result (modal with next action)', !!after.modal && after.btns.length > 0);
  explored++;
  if (after.btns.some(b => b.includes('开门参观'))) {
    await P.shot('07b-neighbor-result');
    await P.clickEl(byText('#mBtns button', '开门参观'), '开门参观');
    const roam = await P.waitFor(`__maopi.fp().phase==='roam'||__maopi.mode()==='visit'`, 60000);
    await sleep(1200); await P.shot('08-entered-house');
    ok('entered neighbor house', roam);
    entered = roam;
  } else {
    // non-neighbor result: close, go to next doorplate (2004, 2003, ...) and explore again
    await P.clickEl(byText('#mBtns button', '知道了') + `||${byText('#mBtns button', '取消')}`, '关闭探索结果');
    await sleep(700);
    // locate a neighbor door to visit next (actions below are still real clicks)
    const nextUnit = await P.eval(`(()=>{const i=__maopi.state().map.tiles.findIndex(t=>!t.open&&(t.kind==='neighbor'||t.kind==='legend'));if(i<0)return 0;const fl=20-Math.floor(i/5);return fl*100+(i%5)+1})()`);
    console.log('next neighbor unit', nextUnit);
    if (!nextUnit) break;
    await P.clickEl(`document.getElementById('directUnitInp')`, '门牌输入框');
    await P.eval(`document.getElementById('directUnitInp').select()`);
    await send('Input.insertText', { text: String(nextUnit) }, P.sessionId);
    await sleep(300);
    await P.clickEl(`document.getElementById('directUnitBtn')`, '直达' + nextUnit);
    await sleep(1500);
  }
}
ok('explored at least one tile', explored > 0);
ok('entered neighbor house after exploring', entered);
const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`explore click QA ${pass}/${pass + fail}`);
chrome.kill();
process.exit(fail ? 1 : 0);
