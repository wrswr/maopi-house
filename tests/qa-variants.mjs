// Customer-path QA: 2026 trend palette (cognac sofa, khaki fridge, burgundy accent).
// Run: node tests/qa-trend2026.mjs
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
const PORT = 9273;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-variants-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/variants-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot variants-' + name);
    },
    async clickAt(r) {
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(300); return true;
    },
    async clickText(sel, txt) {
      const expr = `(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(x=>x.getClientRects().length).find(x=>x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`;
      await P.eval(expr); await sleep(250);
      return P.clickAt(await P.eval(expr));
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await P.waitFor('window.__maopi&&window.__ld');
  await P.waitFor('__ld.done');
  await sleep(1200);
  return P;
}



const P = await makePage(1280, 800, false);
ok('click 商城 tab', await P.clickText('#tabs .tab', '商城')); await sleep(700);
for (const c of ['客厅','卧室','餐厨','电竞']) {
  ok('cat '+c, await P.clickText('#hallCats button', c)); await sleep(500);
  await P.shot('mall-'+c);
}
async function searchShot(q, slug){
  await P.clickText('#hallCats button', '全部'); await sleep(350);
  await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(550);
  const names = await P.eval(`[...document.querySelectorAll('#hallGrid .hcard b')].map(e=>e.textContent)`);
  console.log('search', q, names);
  await P.shot('search-'+slug);
  return names;
}
const ac = await searchShot('空调','aircon');
ok('空调 both forms', ac.includes('挂式空调') && ac.includes('立柜空调'));
const pc = await searchShot('电脑','pc');
ok('电脑 both forms', pc.includes('台式电脑') && pc.includes('笔记本电脑'));
const sf = await searchShot('沙发','sofa');
ok('沙发 forms', sf.includes('三人沙发') && sf.includes('双人沙发') && sf.includes('L型沙发'));
async function buyPlace(name, slug){
  await searchShot(name, slug);
  const before = await P.eval(`__maopi.placed().filter(o=>o.userData.id===${JSON.stringify(slug)}).length`);
  ok('card '+name, await P.clickText('#hallGrid .hcard', name)); await sleep(550);
  await P.shot('preview-'+slug);
  ok('buy '+name, await P.clickText('#hpBtns button', '金币')); await sleep(650);
  ok('place '+name, await P.clickText('#hpBtns button', '摆进房间')); await sleep(1200);
  const after = await P.eval(`__maopi.placed().filter(o=>o.userData.id===${JSON.stringify(slug)}).length`);
  ok('placed '+name, after===before+1);
  await P.shot('placed-'+slug);
  await P.clickText('#tabs .tab', '商城'); await sleep(550);
}
await buyPlace('立柜空调','aircon_floor');
await buyPlace('L型沙发','sofa_l');
await buyPlace('上下铺','bunk_bed');
await buyPlace('双开门冰箱','fridge_double');
await buyPlace('台式电脑','desktop_pc');
const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length===0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`variants QA ${pass}/${pass+fail}`);
chrome.kill(); process.exit(fail?1:0);
