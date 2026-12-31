// Selected-furniture ring toolbar QA: buttons float AROUND the model (not corner panel).
// Desktop 1280x800 + portrait 390x844 + landscape 844x390, real mouse clicks.
// Run: node tests/qa-selbar-ring.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name, extra); cond ? pass++ : fail++; };
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9337;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-selring-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    async waitFor(expr, timeout = 180000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(300); } return false; },
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/selring-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot selring-' + name); },
    async clickAt(x, y) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0 }, sessionId);
      await sleep(400); },
    async clickSel(sel) { const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      if (!r) return false; await page.clickAt(r.x, r.y); return true; },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld');
  await page.waitFor('__ld.playable');
  await sleep(2000);
  await page.eval(`document.getElementById('modal').style.display='none';__maopi.renderer.setPixelRatio(0.25);dispatchEvent(new Event('resize'));true`);
  await sleep(600);
  return page;
}
const ringState = P => P.eval(`(()=>{const b=document.getElementById('selBar');
 const btns={};for(const id of ['rotMenuBtn','moveMenuBtn','tintBtn','lockBtn','delBtn','scaleDown','scaleUp','mvU','mvD','mvL','mvR','rotL','rotR','findDecor']){
  const e=document.getElementById(id),r=e.getBoundingClientRect();
  btns[id]={vis:r.width>0&&getComputedStyle(e).display!=='none',x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,top:r.top,right:r.right,bottom:r.bottom,txt:e.textContent.trim()}}
 return{cls:b.className,show:b.classList.contains('show'),cx:parseFloat(b.style.left),cy:parseFloat(b.style.top),
  name:document.getElementById('selName').textContent,btns,iw:innerWidth,ih:innerHeight}})()`);
const inView = (s, ids) => ids.every(id => { const b = s.btns[id]; return b.vis && b.left >= -1 && b.top >= -1 && b.right <= s.iw + 1 && b.bottom <= s.ih + 1; });

// ---------- desktop: real click on sofa, ring around it ----------
const P = await makePage(1280, 800, false);
await P.eval(`(()=>{const o=__maopi.placed().find(o=>o.userData.id==='armchair');if(o){o.position.set(2.4,0,1.9);o.rotation.y=0;o.userData.hostRef=null}return !!o})()`); await sleep(600);
const sofaPt = await P.eval(`(()=>{const o=__maopi.placed().find(o=>o.userData.id==='armchair');if(!o)return null;
 const v=o.position.clone();v.y+=0.4;v.project(__maopi.camera);
 const r=__maopi.renderer.domElement.getBoundingClientRect();
 return{x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}})()`);
ok('armchair projected', !!sofaPt, JSON.stringify(sofaPt));
await P.clickAt(sofaPt.x, sofaPt.y); await sleep(600);
let st = await ringState(P);
console.log('DESKTOP', JSON.stringify(st));
ok('ring shows, no corner-panel class', st.show && !st.cls.includes('fest'), st.cls + ' ' + st.name);
const main = ['rotMenuBtn','moveMenuBtn','tintBtn','lockBtn','delBtn','scaleDown','scaleUp'];
ok('7 main buttons visible around model', inView(st, main));
ok('buttons surround center (left/right/above/below)',
  st.btns.rotMenuBtn.x < st.cx - 40 && st.btns.moveMenuBtn.x > st.cx + 40 &&
  st.btns.scaleDown.y < st.cy - 40 && st.btns.lockBtn.y > st.cy + 40 &&
  st.btns.tintBtn.x < st.cx && st.btns.delBtn.x > st.cx);
ok('ring center near clicked model (not corner)', Math.hypot(st.cx - sofaPt.x, st.cy - sofaPt.y) < 190,
  `ring=${st.cx},${st.cy} model=${sofaPt.x},${sofaPt.y}`);
await P.shot('desktop');
// move submenu: direction buttons appear beside ring, in viewport, and actually move
const pos0 = await P.eval(`(()=>{const o=__maopi.placed().find(o=>o.userData.id==='armchair');return{x:o.position.x,z:o.position.z,rot:o.rotation.y,scale:o.userData.scaleVal||1}})()`);
await P.clickSel('#moveMenuBtn'); await sleep(400);
st = await ringState(P);
ok('move sub-buttons visible in viewport', inView(st, ['mvU','mvD','mvL','mvR']), JSON.stringify(st.btns.mvR));
await P.clickSel('#mvL'); await sleep(400);
const pos1 = await P.eval(`(()=>{const o=__maopi.placed().find(o=>o.userData.id==='armchair');return{x:o.position.x,z:o.position.z}})()`);
ok('mvL actually moves armchair', Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z) > 0.01, JSON.stringify({ pos0, pos1 }));
// rotate submenu
await P.clickSel('#rotMenuBtn'); await sleep(400);
st = await ringState(P);
ok('rotate sub-buttons visible in viewport', inView(st, ['rotL','rotR']));
await P.clickSel('#rotR'); await sleep(400);
const rot1 = await P.eval(`__maopi.placed().find(o=>o.userData.id==='armchair').rotation.y`);
ok('rotR actually rotates', Math.abs(rot1 - pos0.rot) > 0.1, pos0.rot + '->' + rot1);
// scale up (was panel-only for normal furniture)
await P.clickSel('#scaleUp'); await sleep(400);
st = await ringState(P);
ok('scaleUp works + name shows %', /114%/.test(st.name), st.name);
await P.clickSel('#scaleDown'); await sleep(400);
// lock toggle
await P.clickSel('#lockBtn'); await sleep(400);
st = await ringState(P);
ok('lock toggles to unlock label', st.btns.lockBtn.txt.includes('解锁'), st.btns.lockBtn.txt);
await P.clickSel('#lockBtn'); await sleep(400);
// edge case: select item, shove it to far right edge, open move submenu -> still in viewport
await P.eval(`(()=>{const o=__maopi.placed().find(o=>o.userData.id==='armchair')||__maopi.placed()[0];
 o.position.x=4.6;o.position.z=2.4;__maopi.select(o);return o.userData.id})()`);
await sleep(500);
await P.clickSel('#moveMenuBtn'); await sleep(400);
st = await ringState(P);
ok('edge model: move sub-buttons clamped in viewport', inView(st, ['mvU','mvD','mvL','mvR','moveMenuBtn']), JSON.stringify(st.btns.mvR));
await P.shot('desktop-edge');

// ---------- portrait phone ----------
const M = await makePage(390, 844, true);
await M.eval(`(()=>{const o=__maopi.placed().find(o=>o.userData.id==='armchair');__maopi.select(o);return true})()`);
await sleep(600);
st = await ringState(M);
console.log('PORTRAIT', JSON.stringify(st));
ok('portrait ring visible no panel', st.show && !st.cls.includes('fest'), st.cls);
ok('portrait 7 buttons in viewport', inView(st, main), JSON.stringify(st.btns.moveMenuBtn));
await M.clickSel('#moveMenuBtn'); await sleep(400);
st = await ringState(M);
ok('portrait move sub-buttons in viewport', inView(st, ['mvU','mvD','mvL','mvR']), JSON.stringify(st.btns.mvR));
await M.shot('portrait');

// ---------- landscape phone ----------
const L = await makePage(844, 390, true);
await L.eval(`(()=>{const o=__maopi.placed().find(o=>o.userData.id==='armchair');__maopi.select(o);return true})()`);
await sleep(600);
st = await ringState(L);
console.log('LANDSCAPE', JSON.stringify(st));
ok('landscape ring visible no panel', st.show && !st.cls.includes('fest'), st.cls);
ok('landscape 7 buttons in viewport', inView(st, main), JSON.stringify(st.btns.lockBtn));
await L.shot('landscape');

ok('console zero errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${pass}/${pass + fail} pass`);
chrome.kill(); process.exit(fail ? 1 : 0);
