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
const PORT = 9269;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-tv-lcd-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/tv-lcd-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot tv-lcd-' + name);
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
ok('cat 客厅', await P.clickText('#hallCats button', '客厅')); await sleep(500);
await P.shot('mall-living');
async function buyPlace(name, slug, buys = 1) {
  await P.clickText('#hallCats button', '全部'); await sleep(400);
  await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value=${JSON.stringify(name)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(500);
  const before = await P.eval(`__maopi.placed().filter(o=>o.userData.id===${JSON.stringify(slug)}).length`);
  ok('search card ' + name, await P.clickText('#hallGrid .hcard', name)); await sleep(600);
  await P.shot('preview-' + slug);
  for (let i = 0; i < buys; i++) { ok('buy coin ' + name, await P.clickText('#hpBtns button', '金币')); await sleep(700); }
  ok('place btn ' + name, await P.clickText('#hpBtns button', '摆进房间')); await sleep(1300);
  const after = await P.eval(`__maopi.placed().filter(o=>o.userData.id===${JSON.stringify(slug)}).length`);
  ok('placed +1 ' + name, after === before + 1);
  await P.shot('placed-' + slug);
}
await buyPlace('电视', 'tv', 2);
const info = await P.eval(`(()=>{const o=[...__maopi.placed()].reverse().find(x=>x.userData.id==='tv');
 const THREE=__maopi.THREE;const b=new THREE.Box3().setFromObject(o);const s=b.getSize(new THREE.Vector3());
 let mats=[];o.traverse(m=>{if(m.isMesh)mats.push(m.material.name)});return{w:+s.x.toFixed(2),h:+s.y.toFixed(2),d:+s.z.toFixed(2),mats}})()`);
console.log('tv bounds', info);
ok('tv thin depth<0.35 & wide 16:9-ish', info.d < 0.35 && info.w > 0.9 && info.w/info.h > 1.2);
ok('tv lcd materials', info.mats.includes('screen') && info.mats.includes('tvframe'));
// rotate via UI to show thin side
ok('click 旋转', await P.clickText('#selBar .sbtn', '旋转')); await sleep(500);
for (let i=0;i<3;i++){ await P.clickText('#selBar .sbtn', '右转'); await sleep(450); }
await P.shot('placed-tv-side');
// monitor already thin: check proto bounds via placed spawn in mall preview
await P.clickText('#tabs .tab', '商城'); await sleep(600);
await buyPlace('显示器', 'monitor', 1);
const mon = await P.eval(`(()=>{const o=[...__maopi.placed()].reverse().find(x=>x.userData.id==='monitor');
 const THREE=__maopi.THREE;const b=new THREE.Box3().setFromObject(o);const s=b.getSize(new THREE.Vector3());
 return{w:+s.x.toFixed(2),h:+s.y.toFixed(2),d:+s.z.toFixed(2)}})()`);
console.log('monitor bounds', mon);
ok('monitor thin depth<0.3', mon.d < 0.3);
// template not broken
await P.clickText('#tabs .tab', '模板'); await sleep(700);
ok('click 温馨模板', await P.clickText('#cards .card', '温馨模板')); await sleep(800);
const btns = await P.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent)`);
const btn = btns.find(b => b.includes('免费套用')) || btns.find(b => b.includes('碎片补齐'));
ok('template confirm modal', !!btn);
const sigBefore = await P.eval(`__maopi.placed().map(o=>o.userData.id).join(',')`);
if (btn) await P.clickText('#mBtns button', btn.includes('免费') ? '免费套用' : '碎片补齐并套用');
const tplDone = await P.waitFor(`__maopi.placed().length>=40 && __maopi.placed().map(o=>o.userData.id).join(',')!==${JSON.stringify('SIG')}`.replace('SIG', sigBefore), 90000);
await sleep(1600);
ok('template applied placed>=40', tplDone);
const tplTv = await P.eval(`__maopi.placed().filter(o=>o.userData.id==='tv').length`);
ok('template has tv', tplTv >= 1);
await P.shot('template-wenxin');
const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`tv-lcd QA ${pass}/${pass + fail}`);
chrome.kill();
process.exit(fail ? 1 : 0);
