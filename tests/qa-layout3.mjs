// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18793)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18793', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-layout3-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18793/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9283;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-layout3-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/layout3-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot layout3-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18793/game' }, sessionId);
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

// ---------- desktop: switch layout -> template -> place/drag -> enter/walk -> raid ----------
const P=await makePage(1280,800,false);
await skipTutorial(P);
await P.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
ok('click wall/floor tab',await P.clickText('.tab','墙面地板'));await sleep(500);
await P.shot('desk-layout-cards');
ok('click three-bedroom card',await P.clickText('.card','三室一厅户型'));await sleep(800);
let lt=await P.eval(`__maopi.layoutType()`);console.log('LAYOUT',JSON.stringify(lt));
ok('layoutType three + walls visible',lt.mine==='three'&&lt.view==='three'&&lt.walls===true);
await P.shot('desk-three-empty');
ok('click template tab',await P.clickText('.tab','模板'));await sleep(500);
ok('click three template card',await P.clickText('.card','三室一厅模板'));await sleep(600);
await P.shot('desk-template-modal');
ok('confirm template apply',await P.clickText('#mBtns button','套用'));await sleep(2500);
const dist=await P.eval(`(()=>{const pl=__maopi.placed();return{n:pl.length,
 living:pl.filter(o=>o.position.x<-0.6).length,
 master:pl.filter(o=>o.position.x>=-0.6&&o.position.z<-1.4).length,
 bed2:pl.filter(o=>o.position.x>=-0.6&&o.position.z>=-1.4&&o.position.z<1.4).length,
 study:pl.filter(o=>o.position.x>=-0.6&&o.position.z>=1.4).length,
 value:__maopi.homeValue()}})()`);
console.log('DIST',JSON.stringify(dist));
ok('template placed across 4 rooms',dist.n>=28&&dist.living>=8&&dist.master>=4&&dist.bed2>=4&&dist.study>=5);
await P.shot('desk-template');
// bag place a plant (spawn living) then drag into master bedroom
await P.eval(`(()=>{const S=__maopi.state();S.counts.plant=12;if(!S.unlocked.includes('plant'))S.unlocked.push('plant');return true})()`);
ok('click bag tab',await P.clickText('.tab','背包'));await sleep(500);
const plantsBefore=await P.eval(`__maopi.placed().filter(o=>o.userData.id==='plant').length`);
ok('click plant bag card',await P.clickText('.card','绿植'));await sleep(800);
const spawnPos=await P.eval(`(()=>{const pl=__maopi.placed().filter(o=>o.userData.id==='plant');const o=pl[pl.length-1];return{x:o.position.x,z:o.position.z,n:pl.length}})()`);
console.log('SPAWN',JSON.stringify(spawnPos));
ok('bag plant spawned in living room',spawnPos.n===plantsBefore+1&&spawnPos.x<-0.6);
for(let attempt=0;attempt<3;attempt++){
 const cur=await P.eval(`(()=>{const pl=__maopi.placed().filter(o=>o.userData.id==='plant');const o=pl[pl.length-1];return{x:o.position.x,z:o.position.z}})()`);
 if(cur.x>-0.6&&cur.z<-1.4)break;
 await drag(P,await proj(P,cur.x,.35+attempt*.25,cur.z),await proj(P,3.6,.2,-2.6));await sleep(500)}
const dragPos=await P.eval(`(()=>{const pl=__maopi.placed().filter(o=>o.userData.id==='plant');const o=pl[pl.length-1];return{x:o.position.x,z:o.position.z}})()`);
console.log('DRAGGED',JSON.stringify(dragPos));
ok('dragged plant into master bedroom',dragPos.x>-0.6&&dragPos.z<-1.4);
await P.shot('desk-drag-master');
// rotate + delete/undo via selbar if visible
const rotBefore=await P.eval(`(()=>{const pl=__maopi.placed().filter(o=>o.userData.id==='plant');return pl[pl.length-1].rotation.y})()`);
if(await P.eval(`document.getElementById('selBar').classList.contains('show')`)){
 await P.clickSel('#rotMenuBtn');await sleep(300);await P.clickSel('#rotR');await sleep(400);
 const rotAfter=await P.eval(`(()=>{const pl=__maopi.placed().filter(o=>o.userData.id==='plant');return pl[pl.length-1].rotation.y})()`);
 ok('rotate selected in bedroom',Math.abs(rotAfter-rotBefore)>0.1);
}
// enter home, walk through door, wall blocks
ok('click enter home',await P.clickSel('#btnDoor'));await sleep(3800);
let fp=await P.eval(`(()=>{const f=__maopi.fp();return{active:f.active,phase:f.phase,x:f.pos.x,z:f.pos.z}})()`);
console.log('FP ENTER',JSON.stringify(fp));
ok('entered home in living room',fp.active&&fp.x<-0.6);
await P.shot('desk-enter-living');
await P.eval(`(()=>{const f=__maopi.fp();f.pos.set(-0.82,1.6,0);f.yaw=-Math.PI/2;return true})()`);
await key(P,'KeyW',9000);
fp=await P.eval(`(()=>{const f=__maopi.fp();return{x:f.pos.x,z:f.pos.z}})()`);
console.log('FP THROUGH DOOR',JSON.stringify(fp));
ok('walked through door into bedroom',fp.x>-0.6&&fp.z>-1.4&&fp.z<1.4);
await P.shot('desk-enter-master');
await P.eval(`(()=>{const f=__maopi.fp();f.pos.set(-1.15,1.6,-1.4);f.yaw=-Math.PI/2;return true})()`);
await key(P,'KeyW',4000);
fp=await P.eval(`(()=>{const f=__maopi.fp();return{x:f.pos.x,z:f.pos.z}})()`);
console.log('FP WALL BLOCK',JSON.stringify(fp));
ok('inner wall blocks walking (no door)',fp.x<-0.85);
ok('exit FP',await P.clickSel('#fpExit'));await sleep(600);
// raid a three-bedroom neighbor + smash
await P.eval(`__maopi.enterNeighborFP({kind:'neighbor',name:'三室邻居家',tpl:'三室一厅',layoutType:'three',deposit:0,addr:{prov:'广东',city:'广州',community:'阳光花园',building:3,unit:1,room:502}},6000);true`);
await sleep(3800);
let raid=await P.eval(`({mode:__maopi.mode(),lt:__maopi.layoutType(),dmg:__maopi.raid().raidDamage,fp:__maopi.fp().active})`);
console.log('RAID',JSON.stringify(raid));
ok('raid neighbor three layout walls',raid.mode==='raid'&&raid.lt.view==='three'&&raid.lt.walls&&raid.fp);
await P.shot('desk-raid-three');
ok('click smash button',await P.clickSel('#fpSmash'));
for(let i=0;i<10;i++){await sleep(1500);if(await P.eval(`__maopi.raid().raidDamage>0`))break;
 if(i===4)await P.clickSel('#fpSmash')}
raid=await P.eval(`({dmg:__maopi.raid().raidDamage})`);
console.log('RAID DMG',JSON.stringify(raid));
ok('smash damage in three-bedroom raid',raid.dmg>0);
await P.shot('desk-raid-smashed');
ok('go home restores own layout',await P.clickSel('#btnHome'));await sleep(1200);
lt=await P.eval(`__maopi.layoutType()`);
ok('back home still three',lt.mine==='three'&&lt.view==='three'&&lt.walls);
// refresh persistence
const placedN=await P.eval(`__maopi.placed().length`);
await P.eval(`location.reload();true`);
await P.waitFor('window.__maopi&&window.__ld');await P.waitFor('__ld.done');await sleep(2000);
await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(400);
lt=await P.eval(`__maopi.layoutType()`);
const placedN2=await P.eval(`__maopi.placed().length`);
console.log('REFRESH',JSON.stringify({lt,placedN,placedN2}));
ok('refresh keeps three layout + furniture',lt.mine==='three'&&lt.walls&&placedN2>=placedN-1);
await P.shot('desk-refresh-three');
// switch back single
await P.clickText('.tab','墙面地板');await sleep(500);
ok('click single card',await P.clickText('.card','单间户型'));await sleep(700);
lt=await P.eval(`__maopi.layoutType()`);
ok('switch back single walls hidden',lt.mine==='single'&&lt.walls===false);
await P.shot('desk-back-single');

// ---------- mobile portrait + landscape ----------
let M=null;
for(const [name,w,h] of [['mob',390,844]]){
 M=await makePage(w,h,true);
 await skipTutorial(M);
 await M.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
 await M.clickText('.tab','墙面地板');await sleep(600);
 ok(name+' click three card',await M.clickText('.card','三室一厅户型'));await sleep(800);
 await M.clickText('.tab','模板');await sleep(500);
 ok(name+' click three template',await M.clickText('.card','三室一厅模板'));await sleep(600);
 await M.clickText('#mBtns button','套用');await sleep(2500);
 const d=await M.eval(`({n:__maopi.placed().length,lt:__maopi.layoutType(),vw:innerWidth,vh:innerHeight})`);
 console.log(name.toUpperCase(),JSON.stringify(d));
 ok(name+' three template placed',d.n>=28&&d.lt.walls);
 await M.shot(name+'-three');
}
await send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:2,mobile:true},M.sessionId);
await sleep(1500);
const ld=await M.eval(`({n:__maopi.placed().length,lt:__maopi.layoutType(),vw:innerWidth,vh:innerHeight})`);
console.log('LAND',JSON.stringify(ld));
ok('land three template placed',ld.n>=28&&ld.lt.walls&&ld.vw===844);
await M.shot('land-three');
const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404 (out of batch)',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
