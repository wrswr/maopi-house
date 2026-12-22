// Light slider QA: real drags, 3 viewports + signin screenshot retakes.
// Run: node tests/qa-light-slider.mjs (spawns own server on 18791)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18791', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-light-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18791/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9269;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-light-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    async shot(name) { try{await page.eval(`(()=>{const m=document.getElementById('modal');if(m){m.style.backdropFilter='none'}const b=document.querySelector('#modal .box');if(b)b.style.animation='none';return true})()`)}catch(e){} await sleep(900); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot ' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18791/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}


async function skipTutorial(P){
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(300);
}
async function dragSlider(P,toT){
  const r=await P.eval(`(()=>{const e=document.getElementById('lightSlider');const b=e.getBoundingClientRect();const t=window.__lightState().t;return{left:b.left,width:b.width,y:b.top+b.height/2,fromX:b.left+11+(b.width-22)*t,toX:b.left+11+(b.width-22)*${toT}}})()`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.fromX,y:r.y},P.sessionId);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:r.fromX,y:r.y,button:'left',buttons:1,clickCount:1},P.sessionId);
  for(let i=1;i<=8;i++){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.fromX+(r.toX-r.fromX)*i/8,y:r.y,buttons:1},P.sessionId);await sleep(90);}
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:r.toX,y:r.y,button:'left',buttons:0},P.sessionId);
  await sleep(700);
}
const lightState=P=>P.eval(`window.__lightState()`);
const overlap=(a,b)=>a&&b&&a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;

// ---------- desktop ----------
const P=await makePage(1280,800,false);
await skipTutorial(P);
ok('slider exists, no mood buttons',await P.eval(`!!document.getElementById('lightSlider')&&document.querySelectorAll('#moodBar button').length===0`));
let ls=await lightState(P);console.log('LIGHT0',JSON.stringify(ls));
ok('default t0 午后',ls.t===0&&ls.label==='午后');
await P.clickSel('#btnSignin');await sleep(3000);
await P.shot('signin-desk-day1');
ok('signin modal visible for retake',await P.eval(`document.querySelectorAll('.signCell').length===7`));
await P.clickText('#mBtns button','关闭');await sleep(800);
await dragSlider(P,0.5);
ls=await lightState(P);console.log('LIGHT50',JSON.stringify(ls));
ok('drag to sunset snap .5 saved',ls.t===0.5&&ls.label==='黄昏'&&ls.saved===0.5&&ls.bg==='dcc2a8');
await sleep(2200);await P.shot('light-slider-desk-sunset');
await dragSlider(P,0.8);
ls=await lightState(P);console.log('LIGHT80',JSON.stringify(ls));
ok('drag 80% continuous no snap, saved=t',ls.t>0.72&&ls.t<0.88&&ls.saved===ls.t&&ls.label==='夜晚'&&ls.bg!=='dcc2a8'&&ls.bg!=='1f2533');
await sleep(2200);await P.shot('light-slider-desk-dusk80');
const t80=ls.t;
// reload persistence
await send('Page.navigate',{url:'http://127.0.0.1:18791/game'},P.sessionId);
await P.waitFor('window.__maopi&&window.__ld&&window.__lightState');await P.waitFor('__ld.done');await sleep(2500);
await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(400);
ls=await lightState(P);console.log('LIGHT-RELOAD',JSON.stringify(ls));
ok('reload restores slider t',Math.abs(ls.t-t80)<0.02&&Math.abs(ls.slider-Math.round(t80*100))<=1);
await dragSlider(P,1);
ls=await lightState(P);
ok('drag to night t1 saved',ls.t===1&&ls.label==='夜晚'&&ls.saved===1&&ls.bg==='1f2533');
await sleep(2200);await P.shot('light-slider-desk-night');
// enter house, slider consistent + no overlap with exit
ok('click 开门进屋',await P.clickSel('#btnDoor'));
await P.waitFor(`__maopi.fp().active`,30000);await sleep(2500);
const fpRects=await P.eval(`(()=>{const g=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return{left:b.left,right:b.right,top:b.top,bottom:b.bottom}};return{mood:g('#moodBar'),exit:g('#fpExit'),fpBtns:g('#fpBtns')}})()`);
console.log('FP-RECTS',JSON.stringify(fpRects));
ok('fp slider visible no overlap exit',fpRects.mood&&!overlap(fpRects.mood,fpRects.exit));
await dragSlider(P,0);
ls=await lightState(P);
ok('fp drag back to day t0',ls.t===0&&ls.label==='午后');
await sleep(2200);await P.shot('light-slider-fp-day');

// ---------- mobile portrait ----------
const M=await makePage(390,844,true);
await skipTutorial(M);
const mRect=await M.eval(`(()=>{const b=document.getElementById('moodBar').getBoundingClientRect();return{left:b.left,right:b.right,top:b.top,bottom:b.bottom,vw:innerWidth}})()`);
console.log('MOB-MOOD',JSON.stringify(mRect));
ok('mobile slider fits viewport',mRect.left>=0&&mRect.right<=mRect.vw);
await dragSlider(M,1);
ls=await lightState(M);
ok('mobile drag night',ls.t===1&&ls.label==='夜晚');
await sleep(2200);await M.shot('light-slider-mob-night');
await M.clickSel('#btnSignin');await sleep(3000);
await M.shot('signin-mob-day1');
ok('mobile signin retake cells',await M.eval(`document.querySelectorAll('.signCell').length===7`));

// ---------- landscape ----------
const L=await makePage(844,390,true);
await skipTutorial(L);
const lRects=await L.eval(`(()=>{const g=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return{left:b.left,right:b.right,top:b.top,bottom:b.bottom}};return{mood:g('#moodBar'),cam:g('#camZoom')}})()`);
console.log('LAND-RECTS',JSON.stringify(lRects));
ok('landscape slider no overlap camZoom',lRects.mood&&!overlap(lRects.mood,lRects.cam));
await dragSlider(L,0.5);
ls=await lightState(L);
ok('landscape drag sunset',ls.t===0.5&&ls.label==='黄昏');
await sleep(2200);await L.shot('light-slider-land-sunset');
await L.clickSel('#btnSignin');await sleep(3000);
await L.shot('signin-land-day1');
ok('landscape signin retake cells',await L.eval(`document.querySelectorAll('.signCell').length===7`));

const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404 (out of batch)',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
