// Regression fix QA 2026-12-31: HD double-scale, template tiers geometry,
// PHYS/model sizes, third-person inner-wall camera, wuxia auto stuck timeout,
// template-card/dock UI overflow. Real clicks + geometry audit + screenshots.
// Run: node tests/qa-regression-fix.mjs (spawns own server on 18807)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond, extra='') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18807', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-regr-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18807/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9299;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-regr-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/regr-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot regr-' + name); },
    async clickAt(r) { if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(400); return true; },
    async clickSel(sel) { const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await sleep(200); return page.clickAt(r); },
    async clickText(sel, txt) { const get = () => page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await get(); await sleep(200); return page.clickAt(await get()); },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'http://127.0.0.1:18807/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(2000);
  return page;
}
async function skipWelcome(P) {
  const has = await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`, 20000);
  if (has) { await P.clickText('#mBtns button', '跳过'); await sleep(600); }
  return has;
}

// model-only box (exclude contact shadow / hit proxy, which inflated old audits)
const AUDIT_FN = `window.__audit=(RW,RD)=>{const THREE=__maopi.THREE;
 const boxOf=o=>{o.updateMatrixWorld(true);const b=new THREE.Box3(),v=new THREE.Vector3();let any=false;
  o.traverse(m=>{if(!m.isMesh||m.name==='contactShadow'||m.name==='hitProxy'||!m.geometry)return;
   if(m.material&&m.material.visible===false)return;
   if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();const gb=m.geometry.boundingBox;if(!gb||gb.isEmpty())return;
   for(let i=0;i<8;i++){v.set(i&1?gb.max.x:gb.min.x,i&2?gb.max.y:gb.min.y,i&4?gb.max.z:gb.min.z).applyMatrix4(m.matrixWorld);b.expandByPoint(v);any=true}});
  return any?b:null};
 const items=__maopi.placed().map((o,i)=>{const b=boxOf(o);return{i,id:o.userData.id,x:o.position.x,y:o.position.y,z:o.position.z,
  host:!!o.userData.hostRef,minX:b.min.x,maxX:b.max.x,minY:b.min.y,maxY:b.max.y,minZ:b.min.z,maxZ:b.max.z,
  w:b.max.x-b.min.x,h:b.max.y-b.min.y,d:b.max.z-b.min.z}});
 const out=items.filter(a=>a.minX<-RW/2-.02||a.maxX>RW/2+.02||a.minZ<-RD/2-.02||a.maxZ>RD/2+.02)
  .map(a=>a.id+'#'+a.i+' x'+a.x.toFixed(2)+' z'+a.z.toFixed(2)+' '+a.w.toFixed(2)+'x'+a.d.toFixed(2));
 const flat=new Set(['rug','yoga_mat','led_strip','door_mat']);
 const floor=items.filter(a=>!flat.has(a.id)&&!a.host&&a.y<.22);
 const ov=[];
 for(let i=0;i<floor.length;i++)for(let j=i+1;j<floor.length;j++){const A=floor[i],B=floor[j];
  const ox=Math.min(A.maxX,B.maxX)-Math.max(A.minX,B.minX),oz=Math.min(A.maxZ,B.maxZ)-Math.max(A.minZ,B.minZ);
  if(ox>.02&&oz>.02)ov.push({a:A.id+'#'+A.i,b:B.id+'#'+B.i,area:+(ox*oz).toFixed(3)})}
 ov.sort((p,q)=>q.area-p.area);
 return{n:items.length,out,ovCount:ov.length,ovTop:ov.slice(0,8),ovArea:+ov.reduce((s,o)=>s+o.area,0).toFixed(3),items}};
 true`;

const P = await makePage(1280, 800, false);
ok('welcome modal shown+dismissed', await skipWelcome(P));
await P.eval(`__maopi.renderer.setPixelRatio(0.55);dispatchEvent(new Event('resize'));true`); await sleep(600);
await P.eval(AUDIT_FN);

// ---- 1) HD double-scale: server mode placed size == proto size (GLB x catalog scale) ----
await sleep(2500); // HD glb fetch+apply
const hd = await P.eval(`(()=>{const THREE=__maopi.THREE;const out={};
 for(const id of ['tv','bed','plant','wardrobe2','coffee_table','sofa']){
  const o=__maopi.placed().find(x=>x.userData.id===id);const p=__maopi.proto()[id];
  if(!o||!p){out[id]=null;continue}
  const items=__audit(99,99).items;const it=items.find(x=>x.id===id);
  const pb=new THREE.Box3().setFromObject(p);
  out[id]={objScale:+o.scale.x.toFixed(2),w:+it.w.toFixed(3),h:+it.h.toFixed(3),d:+it.d.toFixed(3),
   pw:+(pb.max.x-pb.min.x).toFixed(3),ph:+(pb.max.y-pb.min.y).toFixed(3),pd:+(pb.max.z-pb.min.z).toFixed(3),
   rot:+o.rotation.y.toFixed(2)}}return out})()`);
console.log('HD', JSON.stringify(hd));
for (const id of ['tv','bed','plant','wardrobe2','sofa']) {
  const r = hd[id];
  // rotation may swap w/d; compare sorted horizontal dims + height
  const a = [r.w, r.d].sort((x,y)=>x-y), b = [r.pw, r.pd].sort((x,y)=>x-y);
  ok('HD size = GLB x catalog scale: '+id,
     Math.abs(a[0]/b[0]-1)<0.06 && Math.abs(a[1]/b[1]-1)<0.06 && Math.abs(r.h/r.ph-1)<0.06,
     JSON.stringify(r));
}
{ const r = hd.coffee_table; const a=[r.w,r.d].sort((x,y)=>x-y), b=[r.pw,r.pd].sort((x,y)=>x-y);
  ok('HD size coffee_table (rotated)', Math.abs(a[0]/b[0]-1)<0.06 && Math.abs(a[1]/b[1]-1)<0.06, JSON.stringify(r)); }

// ---- 2) PHYS corrections + poster/wall_art model depth ----
const phys = await P.eval(`(()=>{const ph=__maopi.phys();return{plant:ph.plant.foot,tv:ph.tv.foot,poster:ph.poster.foot,wall_art:ph.wall_art.foot}})()`);
console.log('PHYS', JSON.stringify(phys));
ok('PHYS plant foot ~canopy', phys.plant[0]>=0.7 && phys.plant[1]>=0.66);
ok('PHYS tv foot ~model width', phys.tv[0]>=1.0);
const depths = await P.eval(`(async()=>{const THREE=__maopi.THREE;const out={};
 for(const id of ['poster','wall_art']){
  out[id]=await new Promise(res=>{new THREE.GLTFLoader().load('/assets/furniture/'+id+'.glb',g=>{
   const b=new THREE.Box3().setFromObject(g.scene);res({w:+(b.max.x-b.min.x).toFixed(3),d:+(b.max.z-b.min.z).toFixed(3)})},
   undefined,()=>res(null))})}return out})()`);
console.log('DEPTHS', JSON.stringify(depths));
ok('poster model depth ~0.06 (was 0.40)', depths.poster && depths.poster.d < 0.09);
ok('wall_art model depth ~0.07 (was 0.34)', depths.wall_art && depths.wall_art.d < 0.10);

// ---- 3) template tiers geometry: real clicks 模板 -> 客厅样板房 -> area ----
for (const [area, RW, RD] of [[100,12.4,8.4],[80,11.4,7],[60,10,6]]) {
  ok('click template tab '+area, await P.clickText('.tab','模板')); await sleep(400);
  ok('click sample card '+area, await P.clickText('.card','客厅样板房')); await sleep(600);
  ok('apply '+area+'sqm', await P.clickText('#mBtns button', area+'㎡ 套用')); await sleep(2200);
  const a = await P.eval(`__audit(${RW},${RD})`);
  console.log('TIER', area, JSON.stringify({n:a.n,out:a.out,ovCount:a.ovCount,ovArea:a.ovArea,ovTop:a.ovTop}));
  ok('template '+area+'sqm 52 placed', a.n===52);
  ok('template '+area+'sqm no out-of-bounds', a.out.length===0, a.out.join(';'));
  ok('template '+area+'sqm overlap ~0', a.ovArea<0.05 && a.ovCount<=2, 'area='+a.ovArea+' n='+a.ovCount);
  if (area===60) await P.shot('desk-template-60');
}

// ---- 4) third-person camera inner-wall occlusion + door gap ----
ok('click template tab (three)', await P.clickText('.tab','模板')); await sleep(400);
ok('click three card', await P.clickText('.card','三室一厅一厨一卫')); await sleep(600);
ok('apply three 110', await P.clickText('#mBtns button','110㎡ 套用')); await sleep(1500);
ok('enter home', await P.clickSel('#btnDoor'));
ok('roam', await P.waitFor(`__maopi.fp().active&&__maopi.fp().phase==='roam'`, 30000));
await P.eval(`(()=>{const f=__maopi.fp();f.view='third';f.pos.set(-2.2,1.6,-2.0);f.yaw=0;f.pitch=0;f.face=0;return true})()`);
await sleep(900);
let cam = await P.eval(`(()=>{const c=__maopi.camera.position,f=__maopi.fp();return{x:+c.x.toFixed(2),z:+c.z.toFixed(2),px:f.pos.x,pz:f.pos.z}})()`);
console.log('CAM wall', JSON.stringify(cam));
ok('camera stays player side of inner wall (z<-1.6)', cam.z < -1.65, JSON.stringify(cam));
await P.shot('desk-cam-innerwall');
await P.eval(`(()=>{const f=__maopi.fp();f.pos.set(-3.4,1.6,-2.0);f.yaw=0;f.pitch=0;return true})()`);
await sleep(900);
cam = await P.eval(`(()=>{const c=__maopi.camera.position;return{x:+c.x.toFixed(2),z:+c.z.toFixed(2)}})()`);
console.log('CAM door', JSON.stringify(cam));
ok('camera may pass through door gap', cam.z > -1.6, JSON.stringify(cam));

// ---- 5) wuxia auto stuck: destination inside bed footprint, far target ----
await P.clickSel('#fpExit'); await sleep(700);
// back to sample template so bed/plant exist
await P.clickText('.tab','模板'); await sleep(400);
await P.clickText('.card','客厅样板房'); await sleep(600);
await P.clickText('#mBtns button','100㎡ 套用'); await sleep(2200);
await P.clickSel('#btnDoor');
ok('roam again', await P.waitFor(`__maopi.fp().active&&__maopi.fp().phase==='roam'`, 30000));
const autoSetup = await P.eval(`(()=>{const f=__maopi.fp();
 const bed=__maopi.placed().find(o=>o.userData.id==='bed');
 const plant=__maopi.placed().find(o=>o.userData.id==='plant');
 f.pos.set(bed.position.x-2.3,1.6,bed.position.z);f.yaw=-Math.PI/2;f.face=-Math.PI/2;
 f.auto={x:bed.position.x,z:bed.position.z,obj:plant,power:1,t:6.5,best:0.01,stuck:1.2}; // preset near timeout: swiftshader game-time << real-time
 return{bed:{x:bed.position.x,z:bed.position.z},px:f.pos.x,pz:f.pos.z}})()`);
console.log('AUTO setup', JSON.stringify(autoSetup));
const autoCleared = await P.waitFor(`__maopi.fp().auto===null`, 60000);
const toastTxt = await P.eval(`document.getElementById('toast').textContent`);
console.log('AUTO cleared', autoCleared, 'toast', toastTxt);
ok('auto stuck cancels (no infinite wall push)', autoCleared);
ok('auto stuck toast explains', /够不着|够得着/.test(toastTxt), toastTxt);
await P.clickSel('#fpExit'); await sleep(700);

// ---- 6) UI: portrait template card + landscape dock ----
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true }, P.sessionId);
await sleep(900);
await P.clickText('.tab','模板'); await sleep(600);
const uiP = await P.eval(`(()=>{const out=[];const els=document.querySelectorAll('#cards .card');
 for(let i=0;i<els.length;i++){const c=els[i];const art=c.querySelector('.tplArt'),b=c.querySelector('b'),sm=c.querySelector('small');
  const r=c.getBoundingClientRect();
  out.push({txt:b?b.textContent:'',cardW:Math.round(r.width),
   artOverflow:art?art.scrollWidth-art.clientWidth:null,
   bOverflow:b?b.scrollWidth-b.clientWidth:null,
   overlap:(b&&sm)?Math.round(b.getBoundingClientRect().bottom-sm.getBoundingClientRect().top):null,
   inView:r.left>=-1&&r.top>=-1&&r.bottom<=innerHeight+1})}
 return out})()`);
console.log('UI portrait', JSON.stringify(uiP));
ok('portrait template art no overflow', uiP.every(c=>c.artOverflow===null||c.artOverflow<=1));
ok('portrait template title no overflow/overlap', uiP.every(c=>c.bOverflow<=1&&(c.overlap===null||c.overlap<=1)));
await P.shot('mob-portrait-templates');
await send('Emulation.setDeviceMetricsOverride', { width:844, height:390, deviceScaleFactor:2, mobile:true }, P.sessionId);
await sleep(900);
const uiL = await P.eval(`(()=>{const dock=document.getElementById('dock').getBoundingClientRect();
 const cards=[];const els=document.querySelectorAll('#cards .card');
 for(let i=0;i<els.length;i++){const r=els[i].getBoundingClientRect();
  cards.push({bottom:Math.round(r.bottom),top:Math.round(r.top),h:Math.round(r.height)})}
 return{ih:innerHeight,dockBottom:Math.round(dock.bottom),dockTop:Math.round(dock.top),cards}})()`);
console.log('UI landscape', JSON.stringify(uiL));
ok('landscape dock within viewport', uiL.dockBottom<=uiL.ih+1);
ok('landscape cards not clipped by dock', uiL.cards.every(c=>c.bottom<=uiL.dockBottom+1&&c.top>=uiL.dockTop-1));
await P.shot('mob-landscape-templates');

const real = errors.filter(e=>!/\.glb|404/.test(e));
console.log('errors', JSON.stringify(real.slice(0,10)));
ok('console zero errors', real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill(); srv.kill(); process.exit(fail?1:0);
