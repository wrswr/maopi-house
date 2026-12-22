// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18796)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18796', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-collision-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18796/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9286;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-collision-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/collision-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot collision-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18796/game' }, sessionId);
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


async function keyDown(P,code){await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:'w'},P.sessionId)}
async function keyUp(P,code){await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:'w'},P.sessionId);await sleep(250)}
async function walkUntil(P,expr,timeout=70000){await keyDown(P,'KeyW');const t0=Date.now();let hit=false;
 while(Date.now()-t0<timeout){if(await P.eval(expr)){hit=true;break}await sleep(250)}
 await keyUp(P,'KeyW');return hit}
const fpPos=P=>P.eval(`(()=>{const f=__maopi.fp();return{x:+f.pos.x.toFixed(3),z:+f.pos.z.toFixed(3),phase:f.phase,active:f.active}})()`);
async function setFp(P,x,z,yaw){await P.eval(`(()=>{const f=__maopi.fp();f.pos.set(${x},1.6,${z});f.yaw=${yaw};f.face=${yaw};return true})()`);await sleep(350)}

// desktop: three-bedroom template via real clicks, then enter home
const P=await makePage(960,600,false);
await skipTutorial(P);
await P.eval(`(()=>{__maopi.renderer.setPixelRatio(0.55);dispatchEvent(new Event('resize'));return true})()`);await sleep(800);
await P.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
ok('click wall/floor tab',await P.clickText('.tab','墙面地板'));await sleep(500);
ok('click three-bedroom card',await P.clickText('.card','三室一厅户型'));await sleep(800);
ok('click template tab',await P.clickText('.tab','模板'));await sleep(500);
ok('click three template card',await P.clickText('.card','三室一厅模板'));await sleep(600);
ok('confirm template apply',await P.clickText('#mBtns button','套用'));await sleep(2500);
const coll=await P.eval(`__maopi.collision()`);
console.log('COLLISION',JSON.stringify(coll));
ok('radius .21 door 1.05',coll.radius===0.21&&coll.doorWidth===1.05);
ok('click enter home',await P.clickSel('#btnDoor'));
ok('entered roam phase',await P.waitFor(`__maopi.fp().active&&__maopi.fp().phase==='roam'`,20000));
let fp=await fpPos(P);console.log('FP ENTER',JSON.stringify(fp));
await P.shot('desk-enter');

// 1) door edge: z=0.38 is inside 1.05m doorway but old .3 inflation left only |z|<.175
await setFp(P,-1.05,0.38,-Math.PI/2);
await P.shot('desk-door-edge-before');
ok('walk through door near edge (z=.38)',await walkUntil(P,`__maopi.fp().pos.x>-0.05`));
fp=await fpPos(P);console.log('DOOR EDGE',JSON.stringify(fp));
ok('now in second bedroom',fp.x>-0.05&&fp.z>-1.4&&fp.z<1.4);
await P.shot('desk-door-edge-through');

// 2) other two doors, centred
for(const [name,dz] of [['master',-2.8],['study',2.8]]){
 await setFp(P,-1.05,dz,-Math.PI/2);
 ok('walk through '+name+' door',await walkUntil(P,`__maopi.fp().pos.x>-0.05`));
 fp=await fpPos(P);console.log('DOOR',name,JSON.stringify(fp));
}

// 3) inner wall still blocks (no door at z=-1.4)
await setFp(P,-1.02,-1.4,-Math.PI/2);
await key(P,'KeyW',9000);
fp=await fpPos(P);console.log('WALL BLOCK',JSON.stringify(fp));
ok('inner wall blocks, no穿墙',fp.x<-0.8&&fp.x>-1.05);
await P.shot('desk-wall-block');

// 4) furniture gap: two dining chairs, 0.52m clear gap (old .34 inflation needed .68m)
const gapSetup=await P.eval(`(()=>{const ch=__maopi.placed().filter(o=>o.userData.id==='dining_chair');
 if(ch.length<2)return{err:'chairs '+ch.length};
 [[-3,-0.55],[-3,0.55]].forEach((pos,i)=>{const o=ch[i];o.position.set(pos[0],0,pos[1]);o.rotation.y=0;o.userData.hostRef=null;o.userData._collSig=null});
 return{chairs:ch.slice(0,2).map(o=>({x:o.position.x,z:o.position.z}))}})()`);
console.log('GAP SETUP',JSON.stringify(gapSetup));
await setFp(P,-3.95,0,-Math.PI/2);
await P.shot('desk-gap-before');
ok('walk through 0.52m furniture gap',await walkUntil(P,`__maopi.fp().pos.x>-2.05`));
fp=await fpPos(P);console.log('GAP THROUGH',JSON.stringify(fp));
await P.shot('desk-gap-through');

// 5) furniture still blocks: walk into dining table front
await setFp(P,-3.2,2.15,Math.PI);
await key(P,'KeyW',9000);
fp=await fpPos(P);console.log('TABLE BLOCK',JSON.stringify(fp));
ok('dining table blocks, no穿模',fp.z>2.18&&fp.z<2.55);
await P.shot('desk-table-block');

// 6) wall hanging does not block: poster on inner wall in second bedroom, probe + walk past
const probe=await P.eval(`(()=>{const c=__maopi.collision();const poster=__maopi.placed().find(o=>o.userData.id==='poster');
 return{poster:poster?{x:poster.position.x,y:poster.position.y,z:poster.position.z}:null,
  atPoster:poster?c.probe(poster.position.x,poster.position.z+0.45):null}})()`);
console.log('POSTER PROBE',JSON.stringify(probe));
ok('wall probe pushed out',await P.eval(`__maopi.collision().probe(-0.6,-1.4).x<-0.85`));
ok('wall poster zone walkable',!!probe.poster&&Math.abs(probe.atPoster.x-probe.poster.x)<0.01&&Math.abs(probe.atPoster.z-(probe.poster.z+0.45))<0.01);

// exit + mobile portrait enter screenshot
ok('exit FP',await P.clickSel('#fpExit'));await sleep(600);
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);
await sleep(1200);
ok('mobile click enter home',await P.clickSel('#btnDoor'));
ok('mobile entered roam',await P.waitFor(`__maopi.fp().active&&__maopi.fp().phase==='roam'`,20000));
await setFp(P,-1.05,0.38,-Math.PI/2);
ok('mobile walk through door edge',await walkUntil(P,`__maopi.fp().pos.x>0.15`));
fp=await fpPos(P);console.log('MOBILE DOOR',JSON.stringify(fp));
await P.shot('mob-door-through');

const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404 (out of batch)',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
