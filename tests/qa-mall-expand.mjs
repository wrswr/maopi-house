// Wall/floor change QA: customer-path real clicks on 墙面地板 cards.
// Run: node tests/qa-wall-fix.mjs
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
const PORT = 9251;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-mall-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/mall-expand-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot mall-expand-' + name);
      return Buffer.from(r.data, 'base64');
    },
    async clickAt(r) {
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(250); return true;
    },
    async clickTextReal(sel, txt) {
      const r = await page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await sleep(200);
      const r2 = await page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      return page.clickAt(r2 || r);
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld');
  await page.waitFor('__ld.playable||__ld.done');
  await sleep(1000);
  return page;
}

const P = await makePage(960, 640, false);
ok('click 商城 tab', await P.clickTextReal('#tabs button, #tabs .tab, #tabs *', '商城'));
await sleep(800);
const cats = ['客厅','卧室','餐厨','收纳','照明','装饰','宠物','运动','电竞'];
for (const c of cats) {
  ok('cat '+c, await P.clickTextReal('#hallCats button', c));
  await sleep(350);
  const n = await P.eval(`document.querySelectorAll('#hallGrid .hcard').length`);
  console.log(c, 'cards', n);
  ok(c+' >=12 cards', n >= 12);
  await P.shot('cat-' + c);
}
// buy + place a few new items via real clicks (search then card then buy then place)
async function buyPlace(name) {
  await P.clickTextReal('#hallCats button', '全部'); await sleep(400);
  await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value=${JSON.stringify(name)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(500);
  ok('search card '+name, await P.clickTextReal('#hallGrid .hcard', name));
  await sleep(600);
  await P.shot('preview-' + name);
  const before = await P.eval(`__maopi.state().coin`);
  ok('buy coin '+name, await P.clickTextReal('#hpBtns button', '金币购买'));
  await sleep(700);
  const owned = await P.eval(`__maopi.state().unlocked.length`);
  console.log(name,'coin before',before,'unlocked',owned);
  ok('place btn '+name, await P.clickTextReal('#hpBtns button', '摆进房间'));
  await sleep(1200);
  await P.shot('placed-' + name);
  // back to mall
  await P.clickTextReal('#tabs button, #tabs .tab, #tabs *', '商城');
  await sleep(600);
}
await buyPlace('扫地机器人');
await buyPlace('机械键盘');
await buyPlace('吸顶灯');
const placedNames = await P.eval(`JSON.stringify(__maopi.placed ? __maopi.placed().map(o=>o.userData.id||o.userData.itemId||o.name) : [])`);
console.log('placed', placedNames);
const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`mall-expand QA ${pass}/${pass + fail}`);
chrome.kill();
process.exit(fail ? 1 : 0);
