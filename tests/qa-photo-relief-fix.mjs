// Customer path: 拍照造家具 -> 上传用户滑翔伞复杂照片(默认智能) -> 应自动整图浮雕完整生成
// -> 旋转看侧面; 再上传纯色背景物件图 -> 抠图浮雕仍正常.
// Run: node tests/qa-photo-relief-fix.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const PARA = process.env.HOME + '/workspace/user/media_library/image/20251202120646_107_56.png';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };

// Solid-background object source: mall plant thumbnail embedded in the game.
const html = fs.readFileSync(ROOT + '/src/index.html', 'utf8');
const m = html.match(/"plant":\{"glb":"[^"]+","thumb":"data:image\/jpeg;base64,([^"]+)"/);
if (!m) throw new Error('plant thumb not found');
const plantImg = '/tmp/photo3d-fix-plant.jpg';
fs.writeFileSync(plantImg, Buffer.from(m[1], 'base64'));

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9263',
  '--user-data-dir=/tmp/maopi-photo3dfix-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9263/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
  await sleep(250);
}
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map();
ws.onmessage = ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result); }
  else if (msg.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'warning')
    console.log('console.warn:', msg.params.args.map(a => a.value || a.description || '').join(' '));
  else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error')
    errors.push('console: ' + msg.params.args.map(a => a.value || a.description || '').join(' '));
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
      fs.writeFileSync(SHOT + '/photo3d-fix-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot photo3d-fix-' + name);
    },
    async mouse(x, y, type, buttons = 0) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mousePressed' ? 1 : 0 }, sessionId);
    },
    async realClick(x, y) {
      await P.mouse(x, y, 'mouseMoved'); await sleep(60);
      await P.mouse(x, y, 'mousePressed', 1); await sleep(90);
      await P.mouse(x, y, 'mouseReleased', 0); await sleep(160);
    },
    async rectOf(expr) {
      return P.eval(`(()=>{const e=${expr};if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,left:r.left,top:r.top,right:r.right,bottom:r.bottom}})()`);
    },
    async clickEl(expr, label) {
      const r = await P.rectOf(expr);
      if (!r) { ok('click ' + label + ' (element found)', false); return false; }
      await P.realClick(r.x, r.y); return true;
    },
    async setFile(selector, file) {
      const { root } = await send('DOM.getDocument', {}, sessionId);
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector }, sessionId);
      await send('DOM.setFileInputFiles', { nodeId, files: [file] }, sessionId);
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('DOM.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: process.env.QA_GAME_URL || ('file://' + ROOT + '/src/index.html') }, sessionId);
  await P.waitFor('window.__maopi&&window.__ld');
  await P.waitFor('__ld.done');
  await sleep(900);
  return P;
}
const byText = (sel, txt) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>e.getClientRects().length).find(e=>e.textContent.includes(${JSON.stringify(txt)}))`;
const customState = `(()=>{const o=[...__maopi.placed()].reverse().find(x=>String(x.userData.id).startsWith('cust_'));
 if(!o)return null;const bb=new __maopi.THREE.Box3().setFromObject(o),sz=bb.getSize(new __maopi.THREE.Vector3());
 const names=[];o.traverse(c=>{if(c.name)names.push(c.name)});
 return{id:o.userData.id,rot:o.rotation.y,size:{x:sz.x,y:sz.y,z:sz.z},names,
  saved:(__maopi.state().customItems||[]).slice(-1).map(c=>({mode:c.mode,reliefStyle:c.reliefStyle,reliefResolved:c.reliefResolved,aiSource:c.aiSource||null}))}})()`;

async function generate(P, img, label) {
  await P.clickEl(byText('#tabs .tab', '背包'), label + '背包Tab'); await sleep(500);
  await P.clickEl(byText('#cards .card', '拍照造家具'), label + '拍照造家具卡'); await sleep(600);
  const info = await P.eval(`({mode:document.getElementById('p3dMode').value,
    styles:[...document.querySelectorAll('#p3dReliefStyle option')].map(o=>o.value),
    style:document.getElementById('p3dReliefStyle').value})`);
  console.log(label, 'modal', info);
  await P.setFile('#p3dFile', img);
  await P.waitFor(`document.getElementById('p3dPrev').style.display==='block'`);
  await P.eval(`document.getElementById('p3dSize').value='large'`);
  await sleep(300);
  return info;
}

// --- 1. User's paraglider complex photo, default smart style ---
const P = await makePage(1280, 800, false);
const info = await generate(P, PARA, '滑翔伞');
ok('modal has auto/cutout/full style switch, default auto',
  JSON.stringify(info.styles) === JSON.stringify(['auto', 'cutout', 'full']) && info.style === 'auto' && info.mode === 'relief');
await P.shot('01-modal-style-switch');
await P.clickEl(byText('#mBtns button', '生成并放入背包'), '滑翔伞生成按钮');
const gen = await P.waitFor(`__maopi.placed().some(o=>String(o.userData.id).startsWith('cust_'))&&document.getElementById('modal').style.display!=='flex'`, 60000);
await sleep(900);
let st = await P.eval(customState);
console.log('paraglider', st);
ok('paraglider generated and placed', gen && !!st);
const aiMode = !!process.env.QA_GAME_URL;
ok(aiMode ? 'paraglider server AI cutout relief (person+canopy, no frame)'
          : 'paraglider auto full-photo relief (complete, framed)',
  st && st.saved[0].reliefStyle === 'auto' && (aiMode
    ? st.saved[0].reliefResolved === 'cutout' && st.saved[0].aiSource === 'server' && !st.names.includes('photoReliefFrame')
    : st.saved[0].reliefResolved === 'full' && st.names.includes('photoReliefFrame')));
ok('paraglider relief has thickness', st && st.size.z > .04);
for (let i = 0; i < 4; i++) { await P.clickEl(`document.getElementById('scaleUp')`, '放大物件'); await sleep(250); }
for (let i = 0; i < 9; i++) { await P.clickEl(`document.getElementById('camZoomIn')`, '放大视角'); await sleep(220); }
await P.shot('02-paraglider-ai-cutout-front');
await P.clickEl(`document.getElementById('rotMenuBtn')`, '旋转菜单'); await sleep(300);
for (let i = 0; i < 4; i++) { await P.clickEl(`document.getElementById('rotR')`, '右转'); await sleep(220); }
st = await P.eval(customState);
ok('paraglider rotated to side', st && Math.abs(st.rot) > 1.2);
await P.shot('03-paraglider-ai-cutout-side');

// --- 2. Solid-background object photo, cutout still works ---
const Q = P; // reuse page: second heavy context load times out under software rendering
await Q.eval(`__maopi.state().auth.server='http://127.0.0.1:9'`);
await generate(Q, plantImg, '盆栽');
await Q.clickEl(byText('#mBtns button', '生成并放入背包'), '盆栽生成按钮');
const gen2 = await Q.waitFor(`__maopi.placed().some(o=>String(o.userData.id).startsWith('cust_'))&&document.getElementById('modal').style.display!=='flex'`, 60000);
await sleep(900);
let st2 = await Q.eval(customState);
console.log('plant', st2);
ok('solid-bg object generated and placed', gen2 && !!st2);
ok('solid-bg object local-fallback cutout relief (no frame, no AI source)',
  st2 && st2.saved[0].reliefResolved === 'cutout' && !st2.saved[0].aiSource && !st2.names.includes('photoReliefFrame')
  && ['photoReliefFront', 'photoReliefSide', 'photoReliefBack'].every(n => st2.names.includes(n)));
for (let i = 0; i < 5; i++) { await Q.clickEl(`document.getElementById('camZoomIn')`, '放大视角'); await sleep(250); }
await Q.shot('04-plant-cutout-front');

// --- 3. Manual full-photo style (complete framed picture) ---
await generate(Q, PARA, '整图');
await Q.eval(`document.getElementById('p3dReliefStyle').value='full'`);
await Q.clickEl(byText('#mBtns button', '生成并放入背包'), '整图生成按钮');
const gen3 = await Q.waitFor(`document.getElementById('modal').style.display!=='flex'`, 60000);
await sleep(900);
let st3 = await Q.eval(customState);
console.log('full', st3);
ok('manual full-photo relief framed complete',
  gen3 && st3 && st3.saved[0].reliefStyle === 'full' && st3.saved[0].reliefResolved === 'full'
  && st3.names.includes('photoReliefFrame'));
await Q.shot('05-paraglider-full-front');

const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`photo relief fix QA ${pass}/${pass + fail}`);
chrome.kill(); process.exit(fail ? 1 : 0);
