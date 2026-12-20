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
const PORT = 9265;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-trend2026-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/trend2026-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot trend2026-' + name);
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
for (const c of ['客厅', '卧室', '餐厨']) {
  ok('cat ' + c, await P.clickText('#hallCats button', c)); await sleep(450);
  await P.shot('cat-' + c);
}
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
  return after;
}
await buyPlace('布艺沙发', 'sofa');
const sofaColor = await P.eval(`(()=>{const o=[...__maopi.placed()].reverse().find(x=>x.userData.id==='sofa');let hex=null;o.traverse(m=>{if(m.isMesh&&m.material&&m.material.name==='cream_fabric')hex=m.material.color.getHexString()});return hex})()`);
console.log('sofa default color', sofaColor);
ok('sofa default cognac 2026', sofaColor === '5e3418');
await P.clickText('#tabs .tab', '商城'); await sleep(600);
await buyPlace('电视', 'tv', 2); // 默认布局已有一台电视，买第二台才摆得下
const tvInfo = await P.eval(`(()=>{const o=[...__maopi.placed()].reverse().find(x=>x.userData.id==='tv');let vc=false,cols=new Set();o.traverse(m=>{if(m.isMesh){vc=vc||!!m.material.vertexColors;const a=m.geometry.attributes.color;if(a)for(let i=0;i<a.count;i+=37)cols.add([a.getX(i),a.getY(i),a.getZ(i)].map(v=>v.toFixed(2)).join(','))}});return{vc,n:cols.size,tint:o.userData.tint}})()`);
console.log('tv info', tvInfo);
ok('tv vertex colors screen/frame', tvInfo.vc && tvInfo.n >= 3 && !tvInfo.tint);
// 换色仍可用：点一圈回到默认
ok('click 换色', await P.clickText('#tintBtn', '换色')); await sleep(700);
const tint1 = await P.eval(`[...__maopi.placed()].reverse().find(x=>x.userData.id==='tv').userData.tint`);
ok('tint applied', !!tint1);
await P.shot('placed-tv-tinted');
for (let i = 0; i < 6; i++) { await P.clickText('#tintBtn', '换色'); await sleep(550); }
const tintBack = await P.eval(`[...__maopi.placed()].reverse().find(x=>x.userData.id==='tv').userData.tint`);
ok('tint cycles back to default', !tintBack);
// 模板不破坏：套温馨模板
await P.clickText('#tabs .tab', '模板'); await sleep(700);
await P.shot('template-tab');
ok('click 温馨模板', await P.clickText('#cards .card', '温馨模板')); await sleep(800);
const btns = await P.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent)`);
console.log('template btns', btns);
const btn = btns.find(b => b.includes('免费套用')) || btns.find(b => b.includes('碎片补齐'));
ok('template confirm modal', !!btn);
const sigBefore = await P.eval(`__maopi.placed().map(o=>o.userData.id).join(',')`);
if (btn) await P.clickText('#mBtns button', btn.includes('免费') ? '免费套用' : '碎片补齐并套用');
const tplDone = await P.waitFor(`__maopi.placed().length>=40 && __maopi.placed().map(o=>o.userData.id).join(',')!==${JSON.stringify('SIG')}`.replace('SIG', sigBefore), 90000);
await sleep(1600);
ok('template applied placed>=40', tplDone);
await P.shot('template-wenxin');
// 手机商城
const M = await makePage(390, 844, true);
await M.clickText('#tabs .tab', '商城'); await sleep(700);
await M.clickText('#hallCats button', '客厅'); await sleep(500);
await M.shot('mobile-cat-客厅');
const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`trend2026 QA ${pass}/${pass + fail}`);
chrome.kill();
process.exit(fail ? 1 : 0);
