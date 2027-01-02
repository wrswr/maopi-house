// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-collision.mjs (spawns own server on 18796)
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
async function setFp(P,x,z,yaw){await P.eval(`(()=>{const f=__maopi.fp();f.pos.set(${x},1.6,${z});f.yaw=${yaw};f.face=${yaw};return true})()`);await sleep(350)}
const fpPos=P=>P.eval(`(()=>{const f=__maopi.fp();return{x:+f.pos.x.toFixed(3),z:+f.pos.z.toFixed(3),phase:f.phase,active:f.active}})()`);
// desktop: three-bedroom EMPTY layout via real clicks (current UI: 模板页三户型卡 + 面积套用),
// then enter home and walk doors/walls/furniture. 110㎡ = 11x10m, ref coords == world metres:
// master door centre (-3.4,-1.6) w0.9, inner wall z=-1.6, living room x<-1.3.
const P=await makePage(960,600,false);
await skipTutorial(P);
await P.eval(`(()=>{__maopi.renderer.setPixelRatio(0.55);dispatchEvent(new Event('resize'));return true})()`);await sleep(800);
await P.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
ok('click template tab',await P.clickText('.tab','模板'));await sleep(500);
ok('click three-bedroom card',await P.clickText('.card','三室一厅一厨一卫'));await sleep(700);
ok('confirm 110sqm apply',await P.clickText('#mBtns button','110㎡ 套用'));await sleep(1500);
const lt=await P.eval(`__maopi.layoutType()`);
console.log('LAYOUT',JSON.stringify(lt));
ok('three layout 11x10 empty',lt.view==='three'&&lt.RW===11&&lt.RD===10);
const coll=await P.eval(`__maopi.collision()`);
console.log('COLLISION',JSON.stringify(coll));
ok('radius .21 door 1.05',coll.radius===0.21&&coll.doorWidth===1.05);
ok('click enter home',await P.clickSel('#btnDoor'));
ok('entered roam phase',await P.waitFor(`__maopi.fp().active&&__maopi.fp().phase==='roam'`,20000));
let fp=await fpPos(P);console.log('FP ENTER',JSON.stringify(fp));
await P.shot('desk-enter');

// 1) door edge: centre x=-3.4, walk at x=-3.22 (0.18 off-centre, 0.9m door, radius .21)
await setFp(P,-3.22,-2.6,Math.PI);
await P.shot('desk-door-edge-before');
ok('walk through door near edge',await walkUntil(P,`__maopi.fp().pos.z>-0.75`,45000));
fp=await fpPos(P);console.log('DOOR EDGE',JSON.stringify(fp));
ok('now in living room',fp.z>-0.75&&fp.x<-2.6&&fp.x>-3.9);
await P.shot('desk-door-edge-through');

// 2) other two bedroom doors, centred (x=0.4 bed2, x=3.8 bed3)
for(const [name,dx] of [['bed2',0.4],['bed3',3.8]]){
 await setFp(P,dx,-2.6,Math.PI);
 ok('walk through '+name+' door',await walkUntil(P,`__maopi.fp().pos.z>-0.75`,45000));
 fp=await fpPos(P);console.log('DOOR',name,JSON.stringify(fp));
}

// 3) inner wall still blocks (no door at x=-2.2)
await setFp(P,-2.2,-2.6,Math.PI);
await key(P,'KeyW',6000);
fp=await fpPos(P);console.log('WALL BLOCK',JSON.stringify(fp));
ok('inner wall blocks, no穿墙',fp.z<-1.8&&fp.z>-2.3);
await P.shot('desk-wall-block');

// 4) furniture gap: two dining chairs spawned in living room, 0.52m clear gap
const gapSetup=await P.eval(`(()=>{const out=[];
 for(const pos of [[-3,-0.55],[-3,0.55]]){const o=__maopi.spawn('dining_chair',pos[0],pos[1],0,0,null,0,1);
  if(o){__maopi.placed().push(o);out.push({x:o.position.x,z:o.position.z})}}
 return{chairs:out}})()`);
console.log('GAP SETUP',JSON.stringify(gapSetup));
ok('chairs spawned (proto from template)',gapSetup.chairs.length===2);
await setFp(P,-3.95,0,-Math.PI/2);
await P.shot('desk-gap-before');
ok('walk through 0.52m furniture gap',await walkUntil(P,`__maopi.fp().pos.x>-2.35`,45000));
fp=await fpPos(P);console.log('GAP THROUGH',JSON.stringify(fp));
await P.shot('desk-gap-through');

// 5) furniture still blocks: walk into dining table front
await P.eval(`(()=>{const o=__maopi.spawn('dining_table',-3,2.6,0,0,null,0,1);if(o)__maopi.placed().push(o);return !!o})()`);
await setFp(P,-3,1.2,Math.PI);
await key(P,'KeyW',6000);
fp=await fpPos(P);console.log('TABLE BLOCK',JSON.stringify(fp));
ok('dining table blocks, no穿模',fp.z>1.35&&fp.z<1.85);
await P.shot('desk-table-block');

// 6) wall hanging does not block; wall probe pushed out
const probe=await P.eval(`(()=>{const c=__maopi.collision();
 const o=__maopi.spawn('wall_clock',-0.6,-1.45,0,0,null,1.85,1);if(o)__maopi.placed().push(o);
 return{clock:o?{x:o.position.x,y:o.position.y,z:o.position.z}:null,
  atClock:c.probe(-0.6,-1.0),atWall:c.probe(-2.2,-1.6)}})()`);
console.log('WALL PROBE',JSON.stringify(probe));
ok('wall probe pushed out',probe.atWall.z<-1.8||probe.atWall.z>-1.4);
ok('wall clock zone walkable',!!probe.clock&&Math.abs(probe.atClock.x+0.6)<0.01&&Math.abs(probe.atClock.z+1.0)<0.01);

// exit + mobile portrait enter screenshot
ok('exit FP',await P.clickSel('#fpExit'));await sleep(600);
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);
await sleep(1200);
ok('mobile click enter home',await P.clickSel('#btnDoor'));
ok('mobile entered roam',await P.waitFor(`__maopi.fp().active&&__maopi.fp().phase==='roam'`,20000));
await setFp(P,-3.22,-2.6,Math.PI);
ok('mobile walk through door edge',await walkUntil(P,`__maopi.fp().pos.z>-0.75`,45000));
fp=await fpPos(P);console.log('MOBILE DOOR',JSON.stringify(fp));
await P.shot('mob-door-through');

const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404 (out of batch)',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
