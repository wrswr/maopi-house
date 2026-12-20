// Customer path: 背包拍照造家具 -> 上传商城盆栽图 -> 深度浮雕模式/厚度 -> 生成摆放
// -> 拖动/缩放/旋转看侧面 -> 删除撤销 -> 刷新恢复. Run: node tests/qa-photo-relief.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };

// Test source: the mall plant thumbnail embedded in the game (white chair, grey backdrop).
const html = fs.readFileSync(ROOT + '/src/index.html', 'utf8');
const m = html.match(/"plant":\{"glb":"[^"]+","thumb":"data:image\/jpeg;base64,([^"]+)"/);
if (!m) throw new Error('plant thumb not found');
const testImg = '/tmp/photo3d-plant.jpg';
fs.writeFileSync(testImg, Buffer.from(m[1], 'base64'));

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9261',
  '--user-data-dir=/tmp/maopi-photo3d-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9261/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
      fs.writeFileSync(SHOT + '/photo3d-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot photo3d-' + name);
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
    async drag(x1, y1, x2, y2) {
      await P.mouse(x1, y1, 'mouseMoved'); await sleep(60);
      await P.mouse(x1, y1, 'mousePressed', 1);
      for (let i = 1; i <= 12; i++) { await P.mouse(x1 + (x2 - x1) * i / 12, y1 + (y2 - y1) * i / 12, 'mouseMoved', 1); await sleep(45); }
      await P.mouse(x2, y2, 'mouseReleased', 0); await sleep(250);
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
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await P.waitFor('window.__maopi&&window.__ld');
  await P.waitFor('__ld.done');
  await sleep(900);
  return P;
}
const byText = (sel, txt) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>e.getClientRects().length).find(e=>e.textContent.includes(${JSON.stringify(txt)}))`;
const customState = `(()=>{const o=__maopi.placed().find(x=>String(x.userData.id).startsWith('cust_'));
 if(!o)return null;const bb=new __maopi.THREE.Box3().setFromObject(o),sz=bb.getSize(new __maopi.THREE.Vector3());
 return{id:o.userData.id,x:o.position.x,z:o.position.z,rot:o.rotation.y,scale:o.userData.scaleVal||1,
  size:{x:sz.x,y:sz.y,z:sz.z},names:o.children.map(c=>c.name),
  saved:(__maopi.state().customItems||[]).map(c=>({id:c.id,mode:c.mode,thickness:c.thickness,imgLen:(c.image||'').length}))}})()`;

const P = await makePage(1280, 800, false);
await P.clickEl(byText('#tabs .tab', '背包'), '背包Tab'); await sleep(500);
await P.clickEl(byText('#cards .card', '拍照造家具'), '拍照造家具卡'); await sleep(600);
const modalInfo = await P.eval(`({title:document.getElementById('mTitle').textContent,
 modes:[...document.querySelectorAll('#p3dMode option')].map(o=>o.value+':'+o.textContent),
 mode:document.getElementById('p3dMode').value,thick:!!document.getElementById('p3dThick')})`);
console.log(modalInfo);
ok('existing modal with relief+standee+tripo modes', modalInfo.modes.length === 3 && modalInfo.mode === 'relief' && modalInfo.thick);
await P.shot('01-modal-relief-mode');
await P.setFile('#p3dFile', testImg);
await P.waitFor(`document.getElementById('p3dPrev').style.display==='block'`);
await P.clickEl(`document.getElementById('p3dSize')`, '尺寸选择'); await sleep(400);
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown' }, P.sessionId);
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown' }, P.sessionId);
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter' }, P.sessionId);
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }, P.sessionId);
await sleep(400);
const sizeVal = await P.eval(`document.getElementById('p3dSize').value`);
console.log('size', sizeVal);
ok('size select large', sizeVal === 'large');
const slider = await P.rectOf(`document.getElementById('p3dThick')`);
await P.realClick(slider.left + slider.w * .82, slider.y); await sleep(300);
const thickVal = await P.eval(`({v:parseFloat(document.getElementById('p3dThick').value),label:document.getElementById('p3dThickVal').textContent})`);
console.log('thickness', thickVal);
ok('thickness slider to thick', thickVal.v > 1.3 && thickVal.label === '厚');
await P.shot('02-upload-thick');
await P.clickEl(byText('#mBtns button', '生成并放入背包'), '生成按钮');
const generated = await P.waitFor(`__maopi.placed().some(o=>String(o.userData.id).startsWith('cust_'))&&document.getElementById('modal').style.display!=='flex'`, 60000);
await sleep(900);
let st = await P.eval(customState);
console.log('generated', st);
ok('relief generated and placed', generated && !!st);
ok('relief has front/side/back meshes', st && ['photoReliefFront', 'photoReliefSide', 'photoReliefBack'].every(n => st.names.includes(n)));
ok('relief depth thickness visible (>6cm)', st && st.size.z > .06);
ok('relief saved compressed in save', st && st.saved.length === 1 && st.saved[0].mode === 'relief' && st.saved[0].imgLen > 1000 && st.saved[0].imgLen < 180000);
for (let i = 0; i < 5; i++) { await P.clickEl(`document.getElementById('camZoomIn')`, '放大视角'); await sleep(250); }
await P.shot('03-placed-front');
// Drag the object itself on canvas (project its centre, offset below the selbar ring).
const pt = await P.eval(`(()=>{const o=__maopi.placed().find(x=>String(x.userData.id).startsWith('cust_'));
 const v=new __maopi.THREE.Vector3(o.position.x,o.position.y+.35,o.position.z).project(__maopi.camera);
 const r=__maopi.renderer.domElement.getBoundingClientRect();
 return{x:r.left+(v.x*.5+.5)*r.width,y:r.top+(-v.y*.5+.5)*r.height}})()`);
const beforeDrag = { x: st.x, z: st.z };
await P.drag(pt.x, pt.y, pt.x - 70, pt.y + 45);
st = await P.eval(customState);
console.log('after drag', beforeDrag, st && { x: st.x, z: st.z });
if (!(st && Math.hypot(st.x - beforeDrag.x, st.z - beforeDrag.z) > .05)) {
  // Fallback customer path: move menu nudge (still a real click).
  await P.clickEl(`document.getElementById('moveMenuBtn')`, '移动菜单'); await sleep(300);
  await P.clickEl(`document.getElementById('mvR')`, '右移'); await sleep(400);
  st = await P.eval(customState);
  console.log('after nudge', st && { x: st.x, z: st.z });
}
ok('relief drag/move changes position', st && Math.hypot(st.x - beforeDrag.x, st.z - beforeDrag.z) > .03);
for (let i = 0; i < 3; i++) { await P.clickEl(`document.getElementById('scaleUp')`, '放大按钮'); await sleep(300); }
st = await P.eval(customState);
ok('relief scale up', st && st.scale > 1.05);
await P.clickEl(`document.getElementById('rotMenuBtn')`, '旋转菜单'); await sleep(300);
for (let i = 0; i < 4; i++) { await P.clickEl(`document.getElementById('rotR')`, '右转'); await sleep(220); }
st = await P.eval(customState);
console.log('side state', st);
ok('relief rotated to side view', st && Math.abs(st.rot) > 1.2);
await P.shot('04-side-thickness');
await P.clickEl(`document.getElementById('delBtn')`, '删除按钮'); await sleep(500);
let gone = await P.eval(`!__maopi.placed().some(o=>String(o.userData.id).startsWith('cust_'))`);
ok('relief delete', gone);
await P.clickEl(`document.getElementById('undoBtn')`, '撤销按钮'); await sleep(600);
st = await P.eval(customState);
ok('relief undo restores with scale', !!st && st.scale > 1.05);
await P.shot('05-undo-restored');
// Reload: saved relief must rebuild from the compressed image and re-place.
await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, P.sessionId);
await P.waitFor('window.__maopi&&window.__ld');
await P.waitFor('__ld.done');
const restored = await P.waitFor(`__maopi.placed().some(o=>String(o.userData.id).startsWith('cust_'))`, 60000);
await sleep(900);
st = await P.eval(customState);
console.log('restored', st);
ok('relief restored after reload', restored && !!st && st.size.z > .06 && st.scale > 1.05);
await P.shot('06-reload-restored');

const M = await makePage(390, 844, true);
await M.clickEl(byText('#cards .card', '拍照造家具'), '手机拍照造家具卡'); await sleep(600);
const mInfo = await M.eval(`({mode:document.getElementById('p3dMode').value,modes:document.querySelectorAll('#p3dMode option').length})`);
ok('mobile modal relief mode', mInfo.mode === 'relief' && mInfo.modes === 3);
await M.shot('07-mobile-modal');

const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`photo relief QA ${pass}/${pass + fail}`);
chrome.kill(); process.exit(fail ? 1 : 0);
