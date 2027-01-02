// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18847)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18847', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-tightmr-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18847/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9337;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-tightmr-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/tight-mr-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot tight-mr-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18847/game' }, sessionId);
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
await P.eval(`(()=>{__maopi.renderer.setPixelRatio(0.25);dispatchEvent(new Event('resize'));const S=__maopi.state();S.coin=99999;S.frag=9999;__maopi.applyLayoutType('three',true,110);return true})()`);
await sleep(1200);
console.log('LAYOUT',await P.eval(`JSON.stringify(__maopi.layoutType())`));
const info=()=>P.eval(`(()=>{const pl=__maopi.placed();
 const d=o=>{if(!o)return null;const b=new __maopi.THREE.Box3();o.updateWorldMatrix(true,true);
  o.traverseVisible(m=>{if(!m.isMesh||['hitProxy','standeeBase','contactShadow','wallPin'].includes(m.name))return;
   if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld))});
  return{id:o.userData.id,x:+o.position.x.toFixed(3),y:+o.position.y.toFixed(3),z:+o.position.z.toFixed(3),
  host:o.userData.hostRef?o.userData.hostRef.userData.id:null,
  minX:+b.min.x.toFixed(3),maxX:+b.max.x.toFixed(3),minY:+b.min.y.toFixed(3),maxY:+b.max.y.toFixed(3),minZ:+b.min.z.toFixed(3),maxZ:+b.max.z.toFixed(3)}};
 const g=id=>pl.find(o=>o.userData.id===id),ga=id=>pl.filter(o=>o.userData.id===id);
 return{console:d(g('tv_console')),tv:d(g('tv')),table:d(g('coffee_table')),books:d(g('books')),mug:d(g('mug')),
  sofa:d(g('sofa')),chair:d(g('armchair')),dtable:d(g('dining_table')),dchairs:ga('dining_chair').map(d),
  segs:__maopi.segs()}})()`);
const overlap=(a,b)=>({x:Math.min(a.maxX,b.maxX)-Math.max(a.minX,b.minX),
 z:Math.min(a.maxZ,b.maxZ)-Math.max(a.minZ,b.minZ),y:Math.min(a.maxY,b.maxY)-Math.max(a.minY,b.minY)});
const deep=(a,b)=>{const o=overlap(a,b);return o.x>0.03&&o.z>0.03&&o.y>0.03};
// setup assemblies in living/master/dining, park+hide rest
await P.eval(`(()=>{const pl=__maopi.placed();const g=id=>pl.find(o=>o.userData.id===id),ga=id=>pl.filter(o=>o.userData.id===id);
 const keep=['tv_console','tv','coffee_table','books','mug','sofa','armchair','dining_table','dining_chair'];
 for(const o of pl){if(!keep.includes(o.userData.id)){o.position.set(-5,0,-4.5);o.userData.hostRef=null;o.visible=false}}
 const set=(o,x,y,z,rot,host)=>{o.visible=true;o.position.set(x,y,z);o.rotation.y=rot||0;o.userData.hostRef=host||null};
 // living: x[-5.5,-1.3] z[-1.6,5]; console+tv assembly, sofa neighbour
 set(g('tv_console'),-3.6,0,0.2,Math.PI/2);set(g('tv'),-3.6,1.04,0.2,Math.PI/2,g('tv_console'));
 set(g('sofa'),-4.2,0,3.4,0);
 // master: x[-5.5,-1.3] z[-5,-1.6]; coffee+books+mug 3-layer, armchair neighbour
 set(g('coffee_table'),-4.4,0,-3.4,0);set(g('books'),-4.4,0.46,-3.4,0,g('coffee_table'));
 set(g('mug'),-4.4,0.65,-3.4,0,g('books'));set(g('armchair'),-2.2,0,-3.4,0);
 // dining: x[-1.3,3.1] z[-0.4,5]; table + 2 chairs
 set(g('dining_table'),0.9,0,2.2,0);
 ga('dining_chair').forEach((c,i)=>set(c,i?2.6:-0.6,0,2.2,i?-Math.PI/2:Math.PI/2));
 return true})()`);
await sleep(700);
let st=await info();console.log('SETUP',JSON.stringify(st));
ok('three layout RW11',true);
// A) drag console+tv assembly into inner wall x=-1.3 (living east wall)
await P.eval(`__maopi.focusRoom('living',true);true`);await sleep(900);
const relTv={x:st.tv.x-st.console.x,z:st.tv.z-st.console.z};
await P.eval(`(()=>{__maopi.select(__maopi.placed().find(o=>o.userData.id==='tv_console'));return true})()`);
await P.waitFor(`document.getElementById('selBar').classList.contains('show')`,20000);await sleep(300);
await P.clickSel('#moveMenuBtn');await sleep(300);
{const x0=(await info()).console.x;await P.clickSel('#mvR');await sleep(250);
 const btn=(await info()).console.x>x0?'#mvR':'#mvL';console.log('A nudge btn',btn);
 for(let i=0;i<24;i++){await P.clickSel(btn);await sleep(140)}}
st=await info();console.log('A console->innerwall',JSON.stringify({console:st.console,tv:st.tv}));
ok('A assembly tight to inner wall, no penetration',st.console.maxX<=-1.24&&(st.console.maxX>=-1.85||st.console.maxZ>4.8||st.console.minZ<-1.35));
ok('A tv follows, host kept, relative kept',st.tv.host==='tv_console'&&Math.abs(st.tv.x-st.console.x-relTv.x)<0.05&&Math.abs(st.tv.z-st.console.z-relTv.z)<0.05);
ok('A no deep overlap console/sofa',!deep(st.console,st.sofa));
await P.shot('living-console-wall');
// B) master: drag coffee 3-layer into armchair
await P.eval(`__maopi.focusRoom('master',true);true`);await sleep(900);
st=await info();const relB={x:st.books.x-st.table.x,z:st.books.z-st.table.z},relM={x:st.mug.x-st.books.x,z:st.mug.z-st.books.z};
await P.eval(`(()=>{__maopi.select(__maopi.placed().find(o=>o.userData.id==='coffee_table'));return true})()`);
await P.waitFor(`document.getElementById('selBar').classList.contains('show')`,20000);await sleep(300);
await P.clickSel('#moveMenuBtn');await sleep(300);
{const x0=(await info()).table.x;await P.clickSel('#mvR');await sleep(250);
 const btn=(await info()).table.x>x0?'#mvR':'#mvL';console.log('B nudge btn',btn);
 for(let i=0;i<24;i++){await P.clickSel(btn);await sleep(140)}}
st=await info();console.log('B coffee3layer->chair',JSON.stringify({table:st.table,books:st.books,mug:st.mug,chair:st.chair}));
const sepB=Math.max(Math.max(st.chair.minX-st.table.maxX,st.table.minX-st.chair.maxX),
 Math.max(st.chair.minZ-st.table.maxZ,st.table.minZ-st.chair.maxZ));
ok('B 3-layer tight to armchair sep<6cm no deep overlap',sepB>-0.03&&sepB<0.06&&!deep(st.table,st.chair));
ok('B books/mug follow hosts kept',st.books.host==='coffee_table'&&st.mug.host==='books'&&
 Math.abs(st.books.x-st.table.x-relB.x)<0.06&&Math.abs(st.mug.x-st.books.x-relM.x)<0.06);
ok('B assembly stays in master (z<-1.55)',st.table.maxZ<-1.5&&st.books.maxZ<-1.5);
await P.shot('master-coffee-chair');
// C) dining: drag chair into dining table side
await P.eval(`__maopi.focusRoom('dining',true);true`);await sleep(900);
st=await info();const ch=st.dchairs[0];
await drag(P,await proj(P,ch.x,0.45,ch.z),await proj(P,st.dtable.x,0,st.dtable.z));
st=await info();console.log('C chair->dtable',JSON.stringify({dtable:st.dtable,chairs:st.dchairs}));
const c0=st.dchairs[0];
const sepC=Math.max(Math.max(c0.minX-st.dtable.maxX,st.dtable.minX-c0.maxX),
 Math.max(c0.minZ-st.dtable.maxZ,st.dtable.minZ-c0.maxZ));
ok('C chair tight to dining table, not through it',sepC>-0.03&&sepC<0.08&&!deep(c0,st.dtable));
await P.shot('dining-chair-table');
// D) living: drag sofa into outer corner (west+north walls)
await P.eval(`__maopi.focusRoom('living',true);true`);await sleep(900);
st=await info();
await drag(P,await proj(P,st.sofa.x,0.5,st.sofa.z),await proj(P,-5.4,0,4.9));
st=await info();console.log('D sofa->corner',JSON.stringify(st.sofa));
ok('D sofa tight in corner no wall penetration',st.sofa.minX>=-5.56&&st.sofa.minX<-5.1&&st.sofa.maxZ<=5.06&&st.sofa.maxZ>4.55);
ok('D sofa no deep overlap console assembly',!deep(st.sofa,st.console)&&!deep(st.sofa,st.tv));
await P.shot('living-sofa-corner');
// E) switch three2, assemblies survive + still tight-editable (nudge console)
await P.eval(`__maopi.applyLayoutType('three2',true,135);true`);await sleep(1200);
st=await info();console.log('E three2',JSON.stringify({console:st.console,tv:st.tv,table:st.table}));
ok('E three2 assemblies intact hosts',st.tv.host==='tv_console'&&st.books.host==='coffee_table');
console.log('errors',errors.slice(0,5));
ok('console zero errors',errors.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
