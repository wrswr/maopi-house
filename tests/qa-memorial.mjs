// Customer path: 背包生活纪念册 -> 简化弹窗(只留上传/名称/5档尺寸) -> 上传滑翔伞图 -> 生成摆放
// Run: QA_GAME_URL=http://127.0.0.1:8791/game node tests/qa-memorial.mjs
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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9264',
  '--user-data-dir=/tmp/maopi-photo3dfix-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9264/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
      fs.writeFileSync(SHOT + '/memorial-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot memorial-' + name);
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


const P = await makePage(1280, 800, false);
await P.clickEl(byText('#tabs .tab', '背包'), '背包Tab'); await sleep(500);
await P.clickEl(byText('#cards .card', '生活纪念册'), '生活纪念册卡'); await sleep(600);
const info = await P.eval(`(()=>{const vis=id=>{const e=document.getElementById(id);return !!e&&e.getClientRects().length>0};
 return {title:document.getElementById('mTitle').textContent,
  nameVis:vis('p3dName'),sizeVis:vis('p3dSize'),dropVis:vis('p3dDrop'),
  modeVis:vis('p3dMode'),styleVis:vis('p3dReliefStyle'),thickVis:vis('p3dThick'),
  mode:document.getElementById('p3dMode').value,style:document.getElementById('p3dReliefStyle').value,
  thick:parseFloat(document.getElementById('p3dThick').value),
  sizes:[...document.querySelectorAll('#p3dSize option')].map(o=>o.value+':'+o.textContent),
  sizeVal:document.getElementById('p3dSize').value,
  labels:[...document.querySelectorAll('#mBody .addrForm > span')].filter(e=>e.getClientRects().length).map(e=>e.textContent)}})()`);
console.log('modal', info);
ok('modal renamed 生活纪念册', info.title.includes('生活纪念册'));
ok('only upload/name/size visible', info.nameVis && info.sizeVis && info.dropVis && !info.modeVis && !info.styleVis && !info.thickVis
  && JSON.stringify(info.labels) === JSON.stringify(['名称','尺寸']));
ok('defaults hidden relief/auto/thickness-mid', info.mode==='relief' && info.style==='auto' && info.thick===1);
ok('5 size tiers, default desktop 48cm', info.sizes.length===5 && info.sizeVal==='medium'
  && info.sizes[0].includes('18cm') && info.sizes[4].includes('墙面相册') && info.sizes[4].includes('95cm'));
await P.setFile('#p3dFile', PARA);
await P.waitFor(`document.getElementById('p3dPrev').style.display==='block'`);
await P.eval(`document.getElementById('p3dSize').value='big'`); await sleep(300);
await P.shot('01-modal-simplified');
await P.clickEl(byText('#mBtns button', '生成并放入背包'), '生成按钮');
const gen = await P.waitFor(`__maopi.placed().some(o=>String(o.userData.id).startsWith('cust_'))&&document.getElementById('modal').style.display!=='flex'`, 60000);
await sleep(900);
let st = await P.eval(customState);
console.log('placed', st);
ok('memorial generated and placed (big tier)', gen && !!st && st.size.y > .45 && st.size.z > .04);
for (let i = 0; i < 6; i++) { await P.clickEl(`document.getElementById('camZoomIn')`, '放大视角'); await sleep(220); }
await P.shot('02-placed-front');
// mobile modal: resize same page (second heavy context times out under software rendering)
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, P.sessionId);
await sleep(800);
const M = P;
await M.clickEl(byText('#tabs .tab', '背包'), '手机背包Tab'); await sleep(500);
await M.clickEl(byText('#cards .card', '生活纪念册'), '手机生活纪念册卡'); await sleep(600);
const mInfo = await M.eval(`({title:document.getElementById('mTitle').textContent,
  modeVis:document.getElementById('p3dMode').getClientRects().length>0,
  sizes:document.querySelectorAll('#p3dSize option').length})`);
ok('mobile modal simplified too', mInfo.title.includes('生活纪念册') && !mInfo.modeVis && mInfo.sizes===5);
await M.shot('03-mobile-modal');
const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`memorial QA ${pass}/${pass + fail}`);
chrome.kill(); process.exit(fail ? 1 : 0);
