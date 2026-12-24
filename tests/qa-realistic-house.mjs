// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18797)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18797', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-realistic-house-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18797/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9287;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-realistic-house-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/realistic-house-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot realistic-house-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18797/game' }, sessionId);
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
let info=await P.eval(`__maopi.layoutType()`);console.log('INIT',JSON.stringify(info));
ok('default sample living decorated',info.mine==='single'&&(await P.eval(`__maopi.placed().length`))>20);
let shell=await P.eval(`(()=>({housePolish:window.__housePolish&&__housePolish(),realFinish:window.__realFinish&&__realFinish(),light:window.__lightState&&__lightState(),filter:__maopi.renderer.domElement.style.filter,pixelRatio:__maopi.renderer.getPixelRatio()}))()`);
console.log('SHELL',JSON.stringify(shell));
ok('real finish shell present',shell.realFinish&&shell.realFinish.children>20);
ok('sharp filter + pixelRatio>=1',/contrast/.test(shell.filter)&&shell.pixelRatio>=1);
await P.shot('sample-afternoon');
// dusk via real slider click (right-center of track)
let sr=await P.rect('#lightSlider');console.log('slider',JSON.stringify(sr));
await P.clickAt({x:sr.left+sr.width*.52,y:sr.top+sr.height/2});await sleep(900);
let ls=await P.eval(`__lightState()`);console.log('DUSK',JSON.stringify(ls));
ok('dusk light applied',ls.t>.35&&ls.t<.7);
await P.shot('sample-dusk');
sr=await P.rect('#lightSlider');
await P.clickAt({x:sr.left+sr.width*.97,y:sr.top+sr.height/2});await sleep(900);
ls=await P.eval(`__lightState()`);console.log('NIGHT',JSON.stringify(ls));
ok('night light applied',ls.t>.85);
await P.shot('sample-night');
sr=await P.rect('#lightSlider');
await P.clickAt({x:sr.left+sr.width*.03,y:sr.top+sr.height/2});await sleep(900);
ls=await P.eval(`__lightState()`);ok('back to afternoon',ls.t<.15);
// wall/floor style switch still works (real clicks)
await P.clickText('.tab','墙面地板');await sleep(700);
await P.clickText('.tab','模板');await sleep(700);
ok('click three card',await P.clickText('.card','三室一厅一厨一卫'));await sleep(600);
ok('choose 110',await P.clickText('#mBtns button','110㎡'));await sleep(1600);
info=await P.eval(`__maopi.layoutType()`);console.log('LAYOUTINFO',JSON.stringify(await P.eval(`window.__layoutInfo&&__layoutInfo()`)));
ok('three 110 empty',info.mine==='three'&&info.area===110&&(await P.eval(`__maopi.placed().length`))===0);
await P.shot('three-110-all');
ok('focus master',await P.clickText('#roomFocus button','主卧'));await sleep(1400);
await P.shot('three-master-focus');
ok('focus kitchen',await P.clickText('#roomFocus button','厨房'));await sleep(1200);
await P.shot('three-kitchen-focus');
ok('focus bath',await P.clickText('#roomFocus button','卫生间'));await sleep(1200);
await P.shot('three-bath-focus');
ok('back all',await P.clickText('#roomFocus button','全屋'));await sleep(900);
ok('enter house',await P.clickText('button','开门进屋'));await sleep(2600);
let fp=await P.eval(`(()=>{const f=__maopi.fp();return{active:f.active}})()`);
ok('fp active',fp.active);
await P.shot('three-fp-entry');
ok('exit house',await P.clickText('button','退出进屋'));await sleep(1400);
// three2 balcony/dining
await P.clickText('.tab','模板');await sleep(600);
await P.clickText('.card','三室两厅一厨一卫');await sleep(600);
ok('choose 135 three2',await P.clickText('#mBtns button','135㎡'));await sleep(1600);
await P.shot('three2-135-all');
ok('focus balcony',await P.clickText('#roomFocus button','阳台'));await sleep(1200);
await P.shot('three2-balcony-focus');
await P.clickText('#roomFocus button','全屋');await sleep(800);
// back sample + reload persistence of light/layout
await P.clickText('.tab','模板');await sleep(600);
await P.clickText('.card','客厅样板房');await sleep(600);
ok('choose 100 sample',await P.clickText('#mBtns button','100㎡'));await sleep(2400);
await P.shot('sample-100-return');
await P.eval(`location.reload();true`);
await P.waitFor('window.__maopi&&window.__ld');await P.waitFor('__ld.done');await sleep(1800);
await skipTutorial(P);
info=await P.eval(`__maopi.layoutType()`);
ok('reload keeps sample 100',info.mine==='single'&&info.area===100);
await P.shot('sample-reload');
// mobile portrait three master
await P.clickText('.tab','模板');await sleep(600);
await P.clickText('.card','三室一厅一厨一卫');await sleep(600);
await P.clickText('#mBtns button','110㎡');await sleep(1400);
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);await sleep(1100);
ok('mob focus master',await P.clickText('#roomFocus button','主卧'));await sleep(1200);
await P.shot('mob-master');
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
