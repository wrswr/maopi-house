// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18831)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18831', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-tight-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18831/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9321;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-tight-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/tight-place-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot tight-place-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18831/game' }, sessionId);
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
console.log('IDS',await P.eval(`__maopi.placed().map(o=>o.userData.id).join(',')`));
const info=()=>P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id);
 const d=o=>{if(!o)return null;const b=new __maopi.THREE.Box3();o.updateWorldMatrix(true,true);o.traverseVisible(m=>{if(!m.isMesh||['hitProxy','standeeBase','contactShadow','wallPin'].includes(m.name))return;if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld))});
  return{id:o.userData.id,x:+o.position.x.toFixed(3),y:+o.position.y.toFixed(3),z:+o.position.z.toFixed(3),
  host:o.userData.hostRef?o.userData.hostRef.userData.id:null,
  minX:+b.min.x.toFixed(3),maxX:+b.max.x.toFixed(3),minZ:+b.min.z.toFixed(3),maxZ:+b.max.z.toFixed(3)}};
 return{table:d(g('coffee_table')),vase:d(g('vase')),mug:d(g('mug')),books:d(g('books')),
  sofa:d(g('sofa')),chair:d(g('armchair')),console:d(g('tv_console')),side:d(g('side_table'))}})()`);
// setup: coffee table centre, vase+mug on top along z; others parked far
await P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id);
 for(const o of pl){if(!['coffee_table','vase','mug','sofa','armchair'].includes(o.userData.id)){o.position.set(-5.4,0,-3.6);o.userData.hostRef=null;o.visible=false}}
 const t=g('coffee_table');t.position.set(0,0,0.6);t.rotation.y=0;t.userData.hostRef=null;
 const v=g('vase');v.position.set(-0.18,0.46,0.25);v.rotation.y=0;v.userData.hostRef=t;
 const m=g('mug');m.position.set(0,0.46,0.95);m.rotation.y=0;m.userData.hostRef=t;
 const s=g('sofa');if(s){s.position.set(-2.6,0,-1.8);s.rotation.y=0;s.userData.hostRef=null}
 const c=g('armchair');if(c){c.position.set(1.8,0,-1.8);c.rotation.y=0;c.userData.hostRef=null}
 return true})()`);
await sleep(600);
let st=await info();console.log('SETUP',JSON.stringify(st));
ok('setup table+vase+mug',!!st.table&&!!st.vase&&!!st.mug);
const gapZ=(a,b)=>Math.max(b.minZ-a.maxZ,a.minZ-b.maxZ); // signed separation along z (negative=overlap in z proj)
// --- nudge mug toward vase repeatedly (camera fwd is -z-ish: mvU moves away from camera)
await P.eval(`(()=>{const m=__maopi.placed().find(o=>o.userData.id==='mug');__maopi.select(m);return true})()`);
await sleep(300);
await P.clickText('button','收起家具').catch(()=>{});await sleep(600);
await P.eval(`(()=>{const m=__maopi.placed().find(o=>o.userData.id==='mug');__maopi.select(m);return true})()`);
await P.waitFor(`document.getElementById('selBar').classList.contains('show')`,30000);await sleep(400);
await P.clickSel('#moveMenuBtn');await sleep(400);
console.log('selbar',await P.eval(`document.getElementById('selBar').className+' mvU='+JSON.stringify(document.getElementById('mvU').getBoundingClientRect())`));
let prev=null;
for(let i=0;i<14;i++){await P.clickSel('#mvU');await sleep(220);st=await info(); console.log('nudge',i,JSON.stringify({mug:st.mug,vase:st.vase,gap:+gapZ(st.mug,st.vase).toFixed(3)}));
 if(prev&&Math.abs(st.mug.z-prev)<0.001&&i>2)break;prev=st.mug.z;}
st=await info();
const g1=Math.max(gapZ(st.mug,st.vase),Math.max(st.vase.minX-st.mug.maxX,st.mug.minX-st.vase.maxX));
ok('nudge mug tight to vase gap<3.5cm',g1>-0.02&&g1<0.035);
ok('mug still on coffee_table',st.mug.host==='coffee_table');
// one more nudge: stays tight, does not overlap/revert far
const zBefore=st.mug.z;await P.clickSel('#mvU');await sleep(300);st=await info();
ok('extra nudge stays tight no overlap',Math.abs(st.mug.z-zBefore)<0.06&&Math.max(gapZ(st.mug,st.vase),Math.max(st.vase.minX-st.mug.maxX,st.mug.minX-st.vase.maxX))>-0.02);
await P.shot('tabletop-tight');
// --- drag mug far away then drag onto vase centre: drop resolves tight beside, not revert
const mugPt=await proj(P,st.mug.x,st.mug.y+0.08,st.mug.z);
await drag(P,mugPt,await proj(P,0.25,0.46,1.15));
st=await info();console.log('DRAGGED AWAY',JSON.stringify(st.mug));
const mugPt2=await proj(P,st.mug.x,st.mug.y+0.08,st.mug.z);
await drag(P,mugPt2,await proj(P,st.vase.x,0.46,st.vase.z));
st=await info();console.log('DRAG ONTO VASE',JSON.stringify({mug:st.mug,vase:st.vase}));
const sep=Math.max(gapZ(st.mug,st.vase),Math.max(st.vase.minX-st.mug.maxX,st.mug.minX-st.vase.maxX));
ok('drag onto vase resolves tight beside (sep<4cm, no deep overlap)',sep>-0.02&&sep<0.04);
ok('dragged mug host still table',st.mug.host==='coffee_table');
await P.shot('drag-tight');
// --- floor: nudge armchair toward sofa along x via repeated mvL/mvR whichever reduces distance
if(st.sofa&&st.chair){
 const cp=await proj(P,st.chair.x,0.5,st.chair.z);
 await drag(P,cp,await proj(P,st.sofa.x+1.2,0,st.sofa.z));
 st=await info();console.log('FLOOR',JSON.stringify({sofa:st.sofa,chair:st.chair}));
 const gx=Math.max(st.chair.minX-st.sofa.maxX,st.sofa.minX-st.chair.maxX);
 const gz=Math.max(st.chair.minZ-st.sofa.maxZ,st.sofa.minZ-st.chair.maxZ);
 console.log('floor gaps x/z',gx,gz);
 ok('floor chair tight to sofa (sep<5cm, no deep overlap)',Math.max(gx,gz)>-0.02&&Math.max(gx,gz)<0.05);
 await P.shot('floor-tight');
}
console.log('errors',errors.slice(0,5));
ok('console zero errors',errors.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
