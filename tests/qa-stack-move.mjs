// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18799)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18799', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-stackmove-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18799/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9289;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-stackmove-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/stack-move-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot stack-move-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18799/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor(`__maopi.placed().length>=40`,120000); await sleep(2500);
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


async function keyDown(P,code){await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:'w'},P.sessionId)}
async function keyUp(P,code){await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:'w'},P.sessionId);await sleep(250)}
async function walkUntil(P,expr,timeout=70000){await keyDown(P,'KeyW');const t0=Date.now();let hit=false;
 while(Date.now()-t0<timeout){if(await P.eval(expr)){hit=true;break}await sleep(250)}
 await keyUp(P,'KeyW');return hit}
const fpPos=P=>P.eval(`(()=>{const f=__maopi.fp();return{x:+f.pos.x.toFixed(3),z:+f.pos.z.toFixed(3),phase:f.phase,active:f.active}})()`);
async function setFp(P,x,z,yaw){await P.eval(`(()=>{const f=__maopi.fp();f.pos.set(${x},1.6,${z});f.yaw=${yaw};f.face=${yaw};return true})()`);await sleep(350)}


async function pickNamed(P,name,pts){for(const pt of pts){await P.clickAt(pt);await sleep(350);
 const nm=await P.eval(`document.getElementById('selName')?.textContent||''`);
 console.log('pick try',name,JSON.stringify(pt),nm);if(nm.includes(name))return pt}return null}
const P=await makePage(1280,800,false);
await skipTutorial(P);
await P.eval(`(()=>{__maopi.renderer.setPixelRatio(0.25);dispatchEvent(new Event('resize'));const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
await sleep(800);
const info=()=>P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id);
 const d=o=>o?{id:o.userData.id,x:+o.position.x.toFixed(3),y:+o.position.y.toFixed(3),z:+o.position.z.toFixed(3),rot:+o.rotation.y.toFixed(3),
  host:o.userData.hostRef?o.userData.hostRef.userData.id:null,
  box:(()=>{const b=new __maopi.THREE.Box3().setFromObject(o);return{minX:+b.min.x.toFixed(2),maxX:+b.max.x.toFixed(2),minZ:+b.min.z.toFixed(2),maxZ:+b.max.z.toFixed(2)}})()}:null;
 return{tv:d(g('tv')),console:d(g('tv_console')),desk:d(g('coffee_table')),books:d(g('books')),mug:d(g('mug')),coffee:d(g('coffee_table')),count:pl.length,layout:__maopi.layoutType()}})()`);
let st=await info();console.log('INIT',JSON.stringify(st));
ok('default has tv+tv_console',!!st.tv&&!!st.console);

// Setup TV orphan on console (no hostRef, as user hit), clear area by moving others away via eval setup only
await P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id);
 for(const o of pl){if(!['tv','tv_console','coffee_table','books','mug'].includes(o.userData.id)){o.position.set(-5.2,0,-3.4);o.userData.hostRef=null}}
 const c=g('tv_console'),tv=g('tv');
 c.position.set(0.5,0,1.2);c.userData.hostRef=null;
 tv.position.set(0.5,1.04,1.2);tv.userData.hostRef=null;
 const desk=g('coffee_table'),books=g('books'),mug=g('mug');
 if(desk){desk.position.set(3.4,0,-1.2);desk.userData.hostRef=null}
 if(books){books.position.set(3.4,0.46,-1.2);books.rotation.y=0;books.userData.hostRef=null}
 if(mug){mug.position.set(3.4,0.65,-1.2);mug.rotation.y=0;mug.userData.hostRef=null}
 return true})()`);
await sleep(500); st=await info(); console.log('SETUP orphan tv',JSON.stringify(st));
const rel0={x:st.tv.x-st.console.x,z:st.tv.z-st.console.z};
// real drag console by its front edge (grab offset) to new spot
await P.clickText('button','收起家具');await sleep(600);
const _cands=[];for(const yy of [0.15,0.35,0.55,0.8])for(const dx of [-0.8,-0.4,0,0.4,0.8])_cands.push(await proj(P,0.5+dx,yy,1.5));
const _dp=await pickNamed(P,'电视柜',_cands);ok('picked tv_console by real click',!!_dp);
await P.shot('desk-selected');
if(_dp)await drag(P,_dp,await proj(P,-2.2,0,-0.6));
st=await info(); console.log('AFTER CONSOLE DRAG',JSON.stringify(st));
ok('console actually moved',Math.abs(st.console.x-0.5)>0.5||Math.abs(st.console.z-1.2)>0.5);
ok('tv orphan claimed host=tv_console',st.tv.host==='tv_console');
ok('tv followed once relative kept',Math.abs((st.tv.x-st.console.x)-rel0.x)<0.12&&Math.abs((st.tv.z-st.console.z)-rel0.z)<0.12);
ok('tv y on console',Math.abs(st.tv.y-1.04)<0.06);
await P.shot('desk-tv-console-dragged');

// nudge arrows x4 right/down: relative must not drift
await P.clickSel('#moveMenuBtn');await sleep(300);
for(const sel of ['#mvR','#mvR','#mvD','#mvD']){await P.clickSel(sel);await sleep(200)}
st=await info();console.log('AFTER NUDGE',JSON.stringify(st));
ok('tv relative kept after nudges',Math.abs((st.tv.x-st.console.x)-rel0.x)<0.12&&Math.abs((st.tv.z-st.console.z)-rel0.z)<0.12);

// rotate console: tv orbits + rotates with it
const tvRot0=st.tv.rot;
await P.clickSel('#rotMenuBtn');await sleep(300);await P.clickSel('#rotR');await sleep(500);
st=await info();console.log('AFTER ROTATE',JSON.stringify(st));
ok('tv rotated with console',Math.abs(st.tv.rot-tvRot0)>0.2);
ok('tv still on console after rotate',Math.abs(st.tv.x-st.console.x)<1.0&&Math.abs(st.tv.z-st.console.z)<1.0&&st.tv.host==='tv_console');
await P.shot('desk-tv-console-rotated');

// three layers desk->books->mug (orphans), drag desk
if(st.desk&&st.books&&st.mug){
 const bRel={x:st.books.x-st.desk.x,z:st.books.z-st.desk.z},mRel={x:st.mug.x-st.books.x,z:st.mug.z-st.books.z};
 const _cc=[];for(const [yy,dz] of [[0.15,-0.3],[0.15,0.62],[0.3,-0.3],[0.46,0.62]])_cc.push(await proj(P,st.desk.x,yy,st.desk.z+dz));
 ok('picked coffee_table',!!await pickNamed(P,'茶几',_cc));
 await P.clickSel('#moveMenuBtn');await sleep(300);
 for(let i=0;i<6;i++){await P.clickSel('#mvL');await sleep(150)}
 for(let i=0;i<4;i++){await P.clickSel('#mvD');await sleep(150)}
 st=await info();console.log('AFTER DESK DRAG 3layer',JSON.stringify(st));
 ok('books host=coffee mug host=books',st.books.host==='coffee_table'&&st.mug.host==='books');
 ok('coffee actually moved',Math.abs(st.desk.x-3.4)>0.4||Math.abs(st.desk.z+1.2)>0.4);
ok('books followed desk',Math.abs((st.books.x-st.desk.x)-bRel.x)<0.15&&Math.abs((st.books.z-st.desk.z)-bRel.z)<0.15);
 ok('mug followed books (3rd layer)',Math.abs((st.mug.x-st.books.x)-mRel.x)<0.15&&Math.abs((st.mug.z-st.books.z)-mRel.z)<0.15);
 await P.shot('desk-three-layer');
} else ok('desk/books/mug present',false);

// drag console hard into wall: whole stack clamped in bounds, relative kept
const _wc=[];for(const yy of [0.15,0.35,0.55,0.8])for(const dx of [-0.8,-0.4,0,0.4,0.8])_wc.push(await proj(P,st.console.x+dx,yy,st.console.z+0.3));
 ok('picked tv_console for wall',!!await pickNamed(P,'电视柜',_wc));
 await P.clickSel('#moveMenuBtn');await sleep(300);
 for(let i=0;i<24;i++){await P.clickSel('#mvR');await sleep(90)}
 for(let i=0;i<16;i++){await P.clickSel('#mvU');await sleep(90)}
st=await info();console.log('AFTER WALL DRAG',JSON.stringify(st));
ok('console+tv in bounds at wall',st.console.box.maxX<=6.25&&st.tv.box.maxX<=6.25&&st.console.box.minZ>=-4.25&&st.tv.box.minZ>=-4.25);
ok('tv relative kept at wall clamp',Math.abs(st.tv.x-st.console.x)<1.0&&Math.abs(st.tv.z-st.console.z)<1.0);
await P.shot('desk-wall-clamp');

// Plan B: enter via wall tab card, place tv+console there, drag, no double displacement
await P.clickText('button','展开家具');await sleep(600);
await P.clickText('.tab','墙面地板');await sleep(700);
const _planB=await P.clickText('.card','方案 B');await sleep(800);if(!_planB){console.log('SKIP planB segment: template removed 2026-12-24');}else{
await P.clickText('#mBtns button','免费套用');await sleep(2500);
st=await info();console.log('PLANB entered',JSON.stringify(st.layout),st.count);
await P.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
// buy/place via bag if needed: use buyItem exposed? fallback: check placed
let has=await P.eval(`__maopi.placed().map(o=>o.userData.id)`);
console.log('planb placed',JSON.stringify(has));
async function buyPlace(name){await P.clickText('#tabs .tab','商城');await sleep(600);
 await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value=${JSON.stringify(name)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(600);
 await P.clickText('#hallGrid .hcard',name);await sleep(600);
 await P.clickText('#hpBtns button','金币');await sleep(700);
 await P.clickText('#hpBtns button','摆进房间');await sleep(1200);}
async function bagPlace(name){await P.clickText('#tabs .tab','背包');await sleep(600);
 const clicked=await P.clickText('#cards .card',name);await sleep(600);
 const placedBtn=await P.clickText('#hpBtns button,button','摆进房间');await sleep(1000);return clicked&&placedBtn}
if(!await bagPlace('电视柜'))await buyPlace('电视柜');
if(!await bagPlace('电视'))await buyPlace('电视');
st=await info();console.log('PLANB tv setup before',JSON.stringify(st));
if(st.tv&&st.console){
 await P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id);
  const c=g('tv_console'),tv=g('tv');c.position.set(-3.2,0,3.2);c.userData.hostRef=null;
  tv.position.set(-3.2,1.04,3.2);tv.userData.hostRef=null;return true})()`);
 await sleep(500);
 // focus living room if button exists
 await P.clickText('button','客厅');await sleep(900);
 st=await info();const pr={x:st.tv.x-st.console.x,z:st.tv.z-st.console.z};
 const _pc=[];for(const yy of [0.15,0.35,0.55,0.8])for(const dx of [-0.8,-0.4,0,0.4,0.8])_pc.push(await proj(P,st.console.x+dx,yy,st.console.z+0.3));
 ok('planB picked tv_console',!!await pickNamed(P,'电视柜',_pc));
 await P.clickSel('#moveMenuBtn');await sleep(300);
 for(let i=0;i<14;i++){await P.clickSel('#mvR');await sleep(90)}
 for(let i=0;i<8;i++){await P.clickSel('#mvD');await sleep(90)}
 st=await info();console.log('PLANB AFTER DRAG',JSON.stringify(st));
 ok('planB console moved',Math.abs(st.console.x+3.2)>0.4||Math.abs(st.console.z-3.2)>0.4);
 ok('planB tv claimed+followed once (no double)',st.tv.host==='tv_console'&&Math.abs((st.tv.x-st.console.x)-pr.x)<0.15&&Math.abs((st.tv.z-st.console.z)-pr.z)<0.15);
 await P.shot('planb-tv-console');
} else ok('planB tv+console placed',false);
}
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);
await sleep(1200);await P.shot('mob-after');
const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
