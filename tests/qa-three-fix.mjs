// Three-bedroom layout QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18794)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18794', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-three-fix-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18794/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9284;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-three-fix-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/three-fix-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot three-fix-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18794/game' }, sessionId);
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


// ---------- delete 三室二厅 + 三室一厅可用性 ----------
const P=await makePage(1024,640,false);
await skipTutorial(P);
await P.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;return true})()`);
const auditExpr=`(()=>{const THREE=__maopi.THREE;const segs=[{x1:-.68,x2:-.52,z1:-4.2,z2:-3.35},{x1:-.68,x2:-.52,z1:-2.28,z2:-.53},{x1:-.68,x2:-.52,z1:.53,z2:2.28},{x1:-.68,x2:-.52,z1:3.35,z2:4.2},{x1:-.6,x2:6.2,z1:-1.48,z2:-1.32},{x1:-.6,x2:6.2,z1:1.32,z2:1.48}];
 const rows=__maopi.placed().map(o=>{o.updateMatrixWorld(true);const b=new THREE.Box3().setFromObject(o);
  return{id:o.userData.id,x:+o.position.x.toFixed(2),z:+o.position.z.toFixed(2),y:+o.position.y.toFixed(3),host:!!o.userData.hostRef,
   minx:+b.min.x.toFixed(2),maxx:+b.max.x.toFixed(2),miny:+b.min.y.toFixed(3),minz:+b.min.z.toFixed(2),maxz:+b.max.z.toFixed(2)}});
 const floor=rows.filter(r=>!r.host&&r.y<0.5&&!['rug','poster','wall_art','photo_frame'].includes(r.id));
 const cross=floor.filter(r=>segs.some(sg=>r.minx<sg.x2&&r.maxx>sg.x1&&r.minz<sg.z2&&r.maxz>sg.z1));
 const out=floor.filter(r=>r.minx<-6.32||r.maxx>6.32||r.minz<-4.32||r.maxz>4.32);
 const sink=floor.filter(r=>r.miny<-0.02);
 return{n:rows.length,cross,out,sink,bedSingle:rows.filter(r=>r.id==='bed_single'),decor:__maopi.decorState(),lt:__maopi.layoutType()}})()`;
async function applyTpl(name){
 await P.eval(`document.getElementById('modal').style.display='none';true`);
 await P.clickText('.tab','模板');await sleep(800);
 await P.waitFor("document.getElementById('cards').innerText.includes('"+name+"模板')",20000);
 ok('click template '+name,await P.clickText('.card',name+'模板'));await sleep(700);
 await P.clickText('#mBtns button','套用');await sleep(2600);
 const a=await P.eval(auditExpr);console.log('AUDIT '+name,JSON.stringify(a));
 return a;
}
await P.clickText('.tab','模板');await sleep(600);
const tplText=await P.eval(`document.getElementById('cards').innerText`);
ok('三室二厅入口已删除',!tplText.includes('三室二厅')&&!tplText.includes('三室两厅'));
ok('三室一厅入口在',tplText.includes('三室一厅模板'));
await P.shot('tpl-list-no-three-two');
let a=await applyTpl('三室一厅');
ok('三室一厅31件套用',a.n>=28&&a.lt.mine==='three'&&a.lt.walls);
ok('三室一厅无装饰串套',a.decor.wedding===false&&a.decor.spring===false&&a.decor.hero===false);
ok('三室一厅家具不穿内墙',a.cross.length===0);
ok('三室一厅家具不出界',a.out.length===0);
ok('三室一厅不沉地',a.sink.length===0);
ok('单人床贴地',a.bedSingle.length===1&&a.bedSingle[0].miny>=-0.02);
await P.shot('three-applied');
// 房间聚焦逐间
for(const room of ['主卧','次卧']){
 ok('聚焦'+room,await P.clickText('#roomFocus button',room));await sleep(1100);
 const f=await P.eval(`__maopi.roomFocusState()`);console.log('FOCUS',room,JSON.stringify(f));
 await P.shot('focus-'+room);
}
await P.clickText('#roomFocus button','全屋');await sleep(900);
// 摆放:背包绿植拖进次卧
await P.eval(`(()=>{const S=__maopi.state();S.counts.plant=12;if(!S.unlocked.includes('plant'))S.unlocked.push('plant');return true})()`);
await P.clickText('.tab','背包');await sleep(500);
const before=await P.eval(`__maopi.placed().length`);
ok('背包摆绿植',await P.clickText('.card','绿植'));await sleep(900);
ok('摆放+1',await P.eval(`__maopi.placed().length`)===before+1);
await P.shot('three-placed');
// 进屋走门洞
ok('开门进屋',await P.clickSel('#btnDoor'));await sleep(3800);
let fp=await P.eval(`(()=>{const f=__maopi.fp();return{active:f.active,x:f.pos.x,z:f.pos.z}})()`);
console.log('FP',JSON.stringify(fp));ok('进屋客厅',fp.active&&fp.x<-0.6);
await P.shot('three-enter');
await P.eval(`(()=>{const f=__maopi.fp();f.pos.set(-0.82,1.6,0);f.yaw=-Math.PI/2;return true})()`);
await key(P,'KeyW',6000);
fp=await P.eval(`(()=>{const f=__maopi.fp();return{x:f.pos.x,z:f.pos.z}})()`);
console.log('FP DOOR',JSON.stringify(fp));ok('穿门洞进次卧',fp.x>-0.6&&fp.z>-1.4&&fp.z<1.4);
await P.shot('three-enter-bed2');
await P.clickSel('#fpExit');await sleep(700);
// 婚房/春节装饰不串 + 穿墙
a=await applyTpl('中式婚房');
ok('婚房只有婚房装饰',a.decor.wedding===true&&a.decor.spring===false&&a.decor.hero===false);
ok('婚房不穿墙不出界不沉地',a.cross.length===0&&a.out.length===0&&a.sink.length===0);
await P.shot('wedding-applied');
a=await applyTpl('春节限定');
ok('春节只有春节装饰',a.decor.spring===true&&a.decor.wedding===false&&a.decor.hero===false);
ok('春节不穿墙不出界不沉地',a.cross.length===0&&a.out.length===0&&a.sink.length===0);
await P.shot('spring-applied');
a=await applyTpl('三室一厅');
ok('切回三室一厅装饰全关',a.decor.wedding===false&&a.decor.spring===false);
// 刷新保持
const n1=await P.eval(`__maopi.placed().length`);
await P.eval(`location.reload();true`);
await P.waitFor('window.__maopi&&window.__ld');await P.waitFor('__ld.done');await sleep(2500);
await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(400);
a=await P.eval(auditExpr);console.log('REFRESH',JSON.stringify(a));
ok('刷新三室一厅保持',a.lt.mine==='three'&&a.lt.walls&&a.n>=n1-1&&a.decor.wedding===false&&a.decor.spring===false);
await P.shot('three-refresh');
// 手机竖屏(同页缩放)
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);
await sleep(1500);
await P.clickText('.tab','模板');await sleep(600);
const mt=await P.eval(`document.getElementById('cards').innerText`);
ok('手机无三室二厅',!mt.includes('三室二厅'));
ok('手机套三室一厅',await P.clickText('.card','三室一厅模板'));await sleep(700);
await P.clickText('#mBtns button','套用');await sleep(2600);
const md=await P.eval(`({n:__maopi.placed().length,lt:__maopi.layoutType()})`);
console.log('MOB',JSON.stringify(md));ok('手机三室可用',md.n>=28&&md.lt.walls);
await P.shot('mob-three');
// 打砸三室邻居
await P.eval(`__maopi.enterNeighborFP({kind:'neighbor',name:'三室邻居家',tpl:'三室一厅',layoutType:'three',deposit:0,addr:{prov:'广东',city:'广州',community:'阳光花园',building:3,unit:1,room:502}},6000);true`);
await sleep(3800);
ok('打砸按钮',await P.clickSel('#fpSmash'));
for(let i=0;i<10;i++){await sleep(900);if(await P.eval(`__maopi.raid().raidDamage>0`))break;if(i===4)await P.clickSel('#fpSmash')}
const dmg=await P.eval(`__maopi.raid().raidDamage`);console.log('DMG',dmg);
ok('三室打砸掉血',dmg>0);await P.shot('three-raid-smashed');
const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
