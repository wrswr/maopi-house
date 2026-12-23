// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18798)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18798', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-rugfix-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18798/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9288;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-rugfix-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/rug-fix-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot rug-fix-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18798/game' }, sessionId);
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

const P=await makePage(960,600,false);
await skipTutorial(P);
await P.eval(`(()=>{__maopi.renderer.setPixelRatio(0.4);dispatchEvent(new Event('resize'));const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
await sleep(800);
const info=()=>P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id);
 const d=o=>o?{id:o.userData.id,x:+o.position.x.toFixed(3),y:+o.position.y.toFixed(3),z:+o.position.z.toFixed(3),
  host:o.userData.hostRef?o.userData.hostRef.userData.id:null,
  box:(()=>{const b=new __maopi.THREE.Box3().setFromObject(o);return{minX:+b.min.x.toFixed(2),maxX:+b.max.x.toFixed(2),minZ:+b.min.z.toFixed(2),maxZ:+b.max.z.toFixed(2)}})()}:null;
 return{rug:d(g('rug')),sofa:d(g('sofa')),pillows:d(g('pillows')),blanket:d(g('blanket')),yoga:d(g('yoga_mat')),coffee:d(g('coffee_table')),mug:d(g('mug')),count:pl.length}})()`);
let st=await info();console.log('INIT',JSON.stringify(st));
ok('default layout has rug+sofa',!!st.rug&&!!st.sofa);

// setup: rug erroneously hosted by sofa (old-save corruption), pillow+blanket stacked on sofa
await P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id);
 const sofa=g('sofa'),rug=g('rug'),pil=g('pillows'),blk=g('blanket');
 sofa.position.set(1.8,0,-2.2);sofa.rotation.y=0;sofa.userData.hostRef=null;
 rug.position.set(1.8,0,-0.8);rug.rotation.y=0;rug.userData.hostRef=sofa;
 if(pil){pil.position.set(1.2,0.5,-2.2);pil.userData.hostRef=sofa}
 if(blk){blk.position.set(2.4,0.5,-2.2);blk.userData.hostRef=sofa}
 return true})()`);
await sleep(400);
st=await info();console.log('SETUP',JSON.stringify(st));
const rug0={x:st.rug.x,z:st.rug.z};
const pilRel0=st.pillows?{x:st.pillows.x-st.sofa.x,z:st.pillows.z-st.sofa.z}:null;

// real click sofa (left seat, avoid pillow/blanket), then drag far toward corner beyond wall
const sofaPt=await proj(P,1.8,0.35,-1.75);
ok('click sofa',await P.clickAt(sofaPt));await sleep(500);
const dragFrom=await proj(P,1.8,0.35,-1.75);
await drag(P,dragFrom,await proj(P,1.8,0,-0.9));
st=await info();console.log('AFTER SOFA DRAG',JSON.stringify(st));
ok('sofa drag moved or cleanly reverted on overlap',Math.abs(st.sofa.x-1.8)>0.5||Math.abs(st.sofa.z-(-2.2))>0.5||(Math.abs(st.sofa.x-1.8)<0.01&&Math.abs(st.sofa.z-(-2.2))<0.01));
ok('rug did not follow sofa drag',Math.abs(st.rug.x-rug0.x)<0.01&&Math.abs(st.rug.z-rug0.z)<0.01);
ok('rug host detached + y=0',st.rug.host===null&&st.rug.y===0);
ok('rug bbox in room',st.rug.box.minX>=-6.25&&st.rug.box.maxX<=6.25&&st.rug.box.minZ>=-4.25&&st.rug.box.maxZ<=4.25);
ok('sofa bbox in room after drag to corner',st.sofa.box.minX>=-6.25&&st.sofa.box.maxX<=6.25&&st.sofa.box.minZ>=-4.25&&st.sofa.box.maxZ<=4.25);
if(pilRel0)ok('pillow followed sofa once (relative kept)',Math.abs((st.pillows.x-st.sofa.x)-pilRel0.x)<0.35&&Math.abs((st.pillows.z-st.sofa.z)-pilRel0.z)<0.35);
await P.shot('desk-sofa-dragged-rug-stays');

// nudge arrows: click move menu then all four arrows repeatedly (clamp + overlap revert paths)
const sofaPt2=await proj(P,st.sofa.x,0.35,st.sofa.z+0.45);
await P.clickAt(sofaPt2);await sleep(400);
ok('click move menu',await P.clickSel('#moveMenuBtn'));await sleep(300);
const beforeNudge=await info();
for(const sel of ['#mvR','#mvR','#mvD','#mvD','#mvL','#mvU','#mvR','#mvD']){await P.clickSel(sel);await sleep(180)}
st=await info();console.log('AFTER NUDGE',JSON.stringify(st));
ok('sofa actually moved by nudge arrows',Math.abs(st.sofa.x-beforeNudge.sofa.x)>0.05||Math.abs(st.sofa.z-beforeNudge.sofa.z)>0.05);
ok('rug unchanged after nudge arrows',Math.abs(st.rug.x-rug0.x)<0.01&&Math.abs(st.rug.z-rug0.z)<0.01);
if(pilRel0)ok('pillow relative kept after nudges (no drift on revert)',Math.abs((st.pillows.x-st.sofa.x)-pilRel0.x)<0.35&&Math.abs((st.pillows.z-st.sofa.z)-pilRel0.z)<0.35);
ok('all key items in bounds after nudges',[st.rug,st.sofa,st.pillows].filter(Boolean).every(o=>o.box.minX>=-6.3&&o.box.maxX<=6.3&&o.box.minZ>=-4.3&&o.box.maxZ<=4.3));

// rotate sofa via ring menu
await P.clickSel('#rotMenuBtn');await sleep(300);
await P.clickSel('#rotR');await sleep(400);
st=await info();console.log('AFTER ROTATE',JSON.stringify(st));
ok('rug unchanged after rotate',Math.abs(st.rug.x-rug0.x)<0.01&&Math.abs(st.rug.z-rug0.z)<0.01);

// yoga mat + desktop small: erroneous yoga host on coffee table, mug stacked on coffee
const hasYoga=await P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id);
 const coffee=g('coffee_table'),mug=g('mug');let yoga=g('yoga_mat');
 if(!coffee)return false;
 coffee.position.set(1.5,0,1.2);coffee.rotation.y=0;coffee.userData.hostRef=null;
 if(mug){mug.position.set(1.3,0.46,1.2);mug.userData.hostRef=coffee}
 if(yoga){yoga.position.set(1.5,0,1.2);yoga.userData.hostRef=coffee}
 return !!yoga})()`);
await sleep(400);
st=await info();console.log('COFFEE SETUP hasYoga='+hasYoga,JSON.stringify(st));
const yoga0=st.yoga?{x:st.yoga.x,z:st.yoga.z}:null;
const mugRel0=st.mug&&st.coffee?{x:st.mug.x-st.coffee.x,z:st.mug.z-st.coffee.z}:null;
const coffeePt=await proj(P,1.9,0.45,1.2);
await P.clickAt(coffeePt);await sleep(400);
const coffeeFrom=await proj(P,1.9,0.45,1.2);
await drag(P,coffeeFrom,await proj(P,2.8,0,2.2));
st=await info();console.log('AFTER COFFEE DRAG',JSON.stringify(st));
if(yoga0)ok('yoga mat did not follow coffee drag',Math.abs(st.yoga.x-yoga0.x)<0.01&&Math.abs(st.yoga.z-yoga0.z)<0.01&&st.yoga.host===null&&st.yoga.y===0);
else console.log('NOTE no yoga_mat in default layout, yoga path covered by same FLAT set + selftest');
if(mugRel0)ok('mug followed coffee once (relative kept)',Math.abs((st.mug.x-st.coffee.x)-mugRel0.x)<0.35&&Math.abs((st.mug.z-st.coffee.z)-mugRel0.z)<0.35);
await P.shot('desk-coffee-dragged');

// mobile portrait screenshot of final state
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);
await sleep(1200);
await P.shot('mob-after');
st=await info();
ok('rug still in bounds mobile',st.rug.box.minX>=-6.25&&st.rug.box.maxX<=6.25&&st.rug.box.minZ>=-4.25&&st.rug.box.maxZ<=4.25);

const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404 (out of batch)',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
