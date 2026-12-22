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
    DATA_FILE: path.join(os.tmpdir(), 'maopi-wedding-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18797/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9287;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-wedding-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/wedding-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot wedding-' + name); },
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

async function key(P,code,ms){await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:code==='KeyW'?'w':code},P.sessionId);await sleep(ms);await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:code==='KeyW'?'w':code},P.sessionId);await sleep(300)}
const proj=(P,x,y,z)=>P.eval(`(()=>{const v=new __maopi.THREE.Vector3(${x},${y},${z}).project(__maopi.camera);const r=__maopi.renderer.domElement.getBoundingClientRect();return{x:r.left+(v.x*.5+.5)*r.width,y:r.top+(-v.y*.5+.5)*r.height}})()`);
async function drag(P,from,to){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:from.x,y:from.y},P.sessionId);
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:from.x,y:from.y,button:'left',buttons:1,clickCount:1},P.sessionId);await sleep(150);
 for(let i=1;i<=12;i++){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:from.x+(to.x-from.x)*i/12,y:from.y+(to.y-from.y)*i/12,buttons:1},P.sessionId);await sleep(60)}
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:to.x,y:to.y,button:'left',buttons:0},P.sessionId);await sleep(600)}


// desktop: apply wedding template from single (auto switch three)
const P=await makePage(960,620,false);
await skipTutorial(P);
await P.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
ok('click template tab',await P.clickText('.tab','模板'));await sleep(600);
await P.shot('desk-template-cards');
ok('click wedding template card',await P.clickText('.card','中式婚房模板'));await sleep(700);

const modalTxt=await P.eval(`document.getElementById('mBody').innerText`);
console.log('MODAL',modalTxt.slice(0,300));
ok('modal shows wedding pieces/price',/中式婚房|件/.test(modalTxt));
ok('confirm apply',await P.clickText('#mBtns button','套用'));await sleep(3000);
const dist=await P.eval(`(()=>{const pl=__maopi.placed();return{n:pl.length,lt:__maopi.layoutType(),tpl:__maopi.state().tplStyle,
 living:pl.filter(o=>o.position.x<-0.6).length,
 master:pl.filter(o=>o.position.x>=-0.6&&o.position.z<-1.4).length,
 bed2:pl.filter(o=>o.position.x>=-0.6&&o.position.z>=-1.4&&o.position.z<1.4).length,
 study:pl.filter(o=>o.position.x>=-0.6&&o.position.z>=1.4).length,
 value:__maopi.homeValue()}})()`);
console.log('DIST',JSON.stringify(dist));
ok('wedding auto three + 4 rooms',dist.lt.mine==='three'&&dist.lt.walls&&dist.tpl==='中式婚房'&&dist.n>=50&&dist.living>=15&&dist.master>=10&&dist.bed2>=5&&dist.study>=8);
await P.shot('desk-wedding');
// enter home
ok('click enter home',await P.clickSel('#btnDoor'));await sleep(3800);
let fp=await P.eval(`(()=>{const f=__maopi.fp();return{active:f.active,x:f.pos.x,z:f.pos.z}})()`);
console.log('FP',JSON.stringify(fp));
ok('entered wedding living',fp.active&&fp.x<-0.6);
await P.shot('desk-enter-living');
ok('exit FP',await P.clickSel('#fpExit'));await sleep(600);
// refresh keeps tplStyle/decor
await P.eval(`location.reload();true`);
await P.waitFor('window.__maopi&&window.__ld');await P.waitFor('__ld.done');await sleep(2200);
await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(400);
const rf=await P.eval(`({lt:__maopi.layoutType(),tpl:__maopi.state().tplStyle,n:__maopi.placed().length})`);
console.log('REFRESH',JSON.stringify(rf));
ok('refresh keeps wedding',rf.lt.mine==='three'&&rf.tpl==='中式婚房'&&rf.n>=50);
await P.shot('desk-refresh');
// mobile portrait + landscape
let M=await makePage(390,844,true);
await skipTutorial(M);
await M.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
await M.clickText('.tab','模板');await sleep(600);
ok('mob click wedding template',await M.clickText('.card','中式婚房模板'));await sleep(700);
await M.clickText('#mBtns button','套用');await sleep(3000);
const d=await M.eval(`({n:__maopi.placed().length,lt:__maopi.layoutType(),tpl:__maopi.state().tplStyle})`);
console.log('MOB',JSON.stringify(d));
ok('mob wedding placed',d.n>=50&&d.lt.walls&&d.tpl==='中式婚房');
await M.shot('mob-wedding');
await send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:2,mobile:true},M.sessionId);
await sleep(1600);
await M.shot('land-wedding');
const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
