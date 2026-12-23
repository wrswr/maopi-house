// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18795)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18795', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-room-zoom-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18795/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9285;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-room-zoom-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    async waitFor(expr, timeout = 120000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(300); } return false; },
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/room-zoom-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot room-zoom-' + name); },
    async clickAt(r) { if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(350); return true; },
    async rect(sel) { return page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return{left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,height:b.height}})()`); },
    async clickSel(sel) { const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await sleep(200); return page.clickAt(r); },
    async clickText(sel, txt) { const get = () => page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await get(); await sleep(200); return page.clickAt(await get()); },
    async holdSel(sel, ms) { const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(ms);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(500); return true; },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'http://127.0.0.1:18795/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

async function skipTutorial(P){
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(300);
}
const P=await makePage(1280,800,false);
await skipTutorial(P);
await P.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;S.counts.plant=12;if(!S.unlocked.includes('plant'))S.unlocked.push('plant');return true})()`);
// 方案B
await P.clickText('.tab','墙面地板');await sleep(700);
ok('click planB card',await P.clickText('.card','方案 B'));await sleep(700);
ok('apply planB',await P.clickText('#mBtns button','免费套用'));await sleep(2500);
let st=await P.eval(`__maopi.roomFocusState()`);console.log('PLANB ALL',JSON.stringify(st));
ok('planB focus buttons',st.visible&&st.key==='all');
await P.shot('planb-all');
ok('click 主卧',await P.clickText('#roomFocus button','主卧'));await sleep(900);
st=await P.eval(`__maopi.roomFocusState()`);console.log('PLANB MASTER',JSON.stringify(st));
ok('planB master zoomed',st.key==='master'&&st.camR<7.5);
await P.shot('planb-master');
// 聚焦主卧时背包摆放默认进主卧
await P.clickText('.tab','背包');await sleep(600);
const before=await P.eval(`__maopi.placed().length`);
ok('bag place plant',await P.clickText('.card','绿植'));await sleep(900);
let pos=await P.eval(`(()=>{const o=__maopi.placed()[__maopi.placed().length-1];return{id:o.userData.id,x:o.position.x,z:o.position.z,visible:o.visible}})()`);
console.log('PLACED IN MASTER',JSON.stringify(pos));
ok('placed into focused master',pos.x>=-5.15&&pos.x<=-1.35&&pos.z>=0.05&&pos.z<=5.55&&pos.visible);
await P.shot('planb-master-placed');
// 切厨房:主卧家具隐藏
ok('click 厨房',await P.clickText('#roomFocus button','厨房'));await sleep(900);
st=await P.eval(`__maopi.roomFocusState()`);console.log('PLANB KITCHEN',JSON.stringify(st));
ok('other room furniture hidden',st.placedHidden>=1&&st.placedVisible===0);
await P.shot('planb-kitchen');
// 全屋恢复
ok('click 全屋',await P.clickText('#roomFocus button','全屋'));await sleep(900);
st=await P.eval(`__maopi.roomFocusState()`);
ok('all restored visible',st.key==='all'&&st.placedHidden===0);
await P.shot('planb-back-all');
// 三室一厅模板
await P.clickText('.tab','模板');await sleep(700);
ok('click three tpl',await P.clickText('.card','三室一厅模板'));await sleep(700);
await P.clickText('#mBtns button','套用');await sleep(2800);
ok('click 主卧 three',await P.clickText('#roomFocus button','主卧'));await P.waitFor(`__maopi.roomFocusState().camR<7`,90000);await sleep(800);
st=await P.eval(`__maopi.roomFocusState()`);console.log('THREE MASTER',JSON.stringify(st));
ok('three master hides others',st.key==='master'&&st.placedHidden>5&&st.placedVisible>0&&st.camR<7);
await P.shot('three-master');
await P.clickText('.tab','背包');await sleep(600);
ok('bag place in three master',await P.clickText('.card','绿植'));await sleep(900);
pos=await P.eval(`(()=>{const o=__maopi.placed()[__maopi.placed().length-1];return{x:o.position.x,z:o.position.z,visible:o.visible}})()`);
console.log('THREE PLACED',JSON.stringify(pos));
ok('three placed into master',pos.x>=-0.75&&pos.z>=-4.3&&pos.z<=-1.25&&pos.visible);
await P.shot('three-master-placed');
ok('three back all',await P.clickText('#roomFocus button','全屋'));await P.waitFor(`__maopi.roomFocusState().placedHidden===0`,60000);await sleep(800);
st=await P.eval(`__maopi.roomFocusState()`);
ok('three all restored',st.placedHidden===0);
await P.shot('three-back-all');
// 手机竖屏
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);await sleep(1000);
ok('mob click 主卧',await P.clickText('#roomFocus button','主卧'));await P.waitFor(`__maopi.roomFocusState().key==='master'&&__maopi.roomFocusState().placedHidden>5`,90000);await sleep(800);
st=await P.eval(`__maopi.roomFocusState()`);console.log('MOB MASTER',JSON.stringify(st));
ok('mob master hidden others',st.placedHidden>5);
await P.shot('mob-master');
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
