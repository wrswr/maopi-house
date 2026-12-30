// Permanent-ID lock/track QA: A searches B by nick + permanent ID in bounty, locks B;
// B renames + moves -> A gets realtime popup; A offline, B moves again -> popup on return.
// Run: node tests/qa-track-id.mjs (spawns own server on 18797)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra = '') => { results.push([name, !!cond]);
  console.log(cond ? 'PASS' : 'FAIL', name, extra); };

const SPORT = 18797, SBASE = 'http://127.0.0.1:' + SPORT;
const srv = spawn(process.execPath, [ROOT + '/server/server.js'],
  { env: { ...process.env, PORT: String(SPORT), HOST: '127.0.0.1', ADMIN_PASSWORD: 'qa-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-entry-' + Date.now() + '.json') }, stdio: 'pipe' });
for (let i = 0; i < 60; i++) { try { const r = await fetch(SBASE + '/health'); if (r.ok) break; } catch (e) {} await sleep(250); }

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9247',
  '--user-data-dir=/tmp/maopi-entry-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:9247/json/version');
  if (r.ok) { version = await r.json(); break; } } catch (e) {} await sleep(250); }
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map(); const errors = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error'
    && !/ERR_ABORTED|favicon|404/.test(m.params.entry.text)) // 角色GLB未入库404为既有已知项
    errors.push('log: ' + m.params.entry.text); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++msgId; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, sessionId })); });

async function makePage(label, w = 1280, h = 800, mobile = false, ctxId = null) {
  const browserContextId = ctxId || (await send('Target.createBrowserContext')).browserContextId;
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { label, sessionId, targetId, browserContextId,
    async eval(expr) { const r = await send('Runtime.evaluate',
      { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(label + ' eval: ' +
        (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 140));
      return r.result.value; },
    async waitFor(expr, what, timeout = 90000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {}
        await sleep(400); }
      throw new Error(label + ' timeout: ' + what); },
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }, sessionId);
      fs.writeFileSync(SHOT + '/' + name, Buffer.from(r.data, 'base64')); console.log('shot', name); },
    async clickXY(x, y) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId); await sleep(120);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(70);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0 }, sessionId);
      await sleep(400); },
    async clickEl(sel, text = '') {
      const getPt = () => page.eval(`(()=>{const els=[...document.querySelectorAll(${JSON.stringify(sel)})]
        .filter(e=>e.offsetParent!==null||e.getClientRects().length);
        const e=${text ? `els.find(x=>x.textContent.includes(${JSON.stringify(text)}))` : 'els[0]'};
        if(!e)return null;const r0=e.getBoundingClientRect();if(r0.top<0||r0.bottom>innerHeight)e.scrollIntoView({block:'center'});
        const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,t:e.textContent.trim().slice(0,40)}})()`);
      let pt = await getPt();
      if (!pt) throw new Error(label + ' not found: ' + sel + ' ' + text);
      // 等弹窗动画/布局稳定(坐标连续两次不变)再点,无头软件渲染下动画会被拉长
      let stable = 0;
      for (let i = 0; i < 40 && stable < 2; i++) { await sleep(320); const pt2 = await getPt();
        if (!pt2) break;
        stable = (Math.abs(pt2.x - pt.x) < 2 && Math.abs(pt2.y - pt.y) < 2) ? stable + 1 : 0;
        pt = pt2; }
      if (!pt) throw new Error(label + ' not found after settle: ' + sel + ' ' + text);
      await page.clickXY(pt.x, pt.y); return pt.t; },
    async clickBtn(text) { return page.clickEl('#mBtns button', text); },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId);
  await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 1 : 0.6, mobile }, sessionId);
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
  await send('Page.navigate', { url: SBASE + '/game' }, sessionId);
  await page.waitFor('window.__maopi && window.__ld', 'boot');
  await page.waitFor('__ld.playable', 'playable', 150000);
  await page.waitFor('__ld.done', 'loading done (loader pill gone, clicks reach modal)', 150000);
  await sleep(1200);
  // 新手剧本欢迎弹窗先跳过,走客户真实路径
  try { const t = await page.eval(`document.getElementById('modal').style.display==='flex'
      ? document.getElementById('mTitle').textContent : ''`);
    if (t.includes('开局一间毛坯房')) { await page.clickBtn('跳过'); await sleep(600); } } catch (e) {}
  try { if (await page.eval(`!!document.getElementById('tutSkip') && document.getElementById('tutCard').className==='show'`))
    { await page.clickEl('#tutSkip'); await sleep(400); } } catch (e) {}
  return page;
}
async function registerInGame(P, account) {
  await P.clickEl('#btnProfile'); await sleep(700);
  // 服务器 tab
  await P.clickEl('[data-proftab="server"]'); await sleep(400);
  if (!(await P.eval(`document.getElementById('srvReg')?.offsetParent!==null`))) {
    await P.clickEl('[data-proftab="server"]'); await sleep(600); }
  await P.waitFor(`document.getElementById('srvReg')?.offsetParent!==null`, 'server pane visible', 30000);
  await P.eval(`document.getElementById('srvUrl').value=${JSON.stringify(SBASE)};
    document.getElementById('srvAccount').value=${JSON.stringify(account)};
    document.getElementById('srvPass').value='123456';
    document.getElementById('srvReg').scrollIntoView({block:'center'})`);
  await sleep(300);
  await P.clickEl('#srvReg');
  await P.waitFor(`__maopi.state().auth.token && __maopi.track().publicId && __maopi.track().connected`, 'register+publicId+events', 60000);
  await sleep(600);
  return P.eval(`({publicId:__maopi.track().publicId,nick:__maopi.state().profile.nick,
    addr:__maopi.addrStr(),coin:__maopi.state().coin})`);
}
const stage = async (name, fn) => { console.log('\n== ' + name);
  try { await fn(); } catch (e) { check(name + ' (stage error)', false, e.message); } };


async function key(P,code,k,down){await send('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code,key:k},P.sessionId)}
async function drillToLobby(P,label){
  await P.clickEl('#btnExplore'); await sleep(1000);
  await P.clickEl('.cnTile','四川'); await sleep(1000);
  for(let i=0;i<6;i++){
    if(await P.eval(`!!document.getElementById('exitLobbyBtn')`))break;
    await P.clickEl('.regionCard'); await sleep(1000);
  }
  const st=await P.eval(`({apt:__maopi.aptView(),head:document.getElementById('mapHead').textContent.slice(0,60),
    exterior:!!document.getElementById('aptModeBtn'),loc:__maopi.curLoc()})`);
  console.log(label,'lobby',JSON.stringify(st));
  check(label+' drill-down skips exterior direct 1F',st.apt==='lobby'&&st.head.includes('1F 走廊')&&!st.exterior);
  return st;
}
async function clickDoor(P,unitNo){
  // 门牌直达定位到门前(真实输入+按钮), 再真实点击画布中央的门
  await P.eval(`document.getElementById('directUnitInp').value='${unitNo}'`);
  await P.clickEl('#directUnitBtn'); await sleep(1400);
  for(const fy of [0.46,0.52,0.4,0.58]){
    for(const fx of [0.5,0.46,0.54]){
      const cvr=await P.eval(`(()=>{const e=document.querySelector('#grid canvas');if(!e)return null;const b=e.getBoundingClientRect();return{left:b.left,top:b.top,w:b.width,h:b.height}})()`);
      if(!cvr)return '';
      await P.clickXY(cvr.left+cvr.w*fx,cvr.top+cvr.h*fy); await sleep(500);
      const title=await P.eval(`document.getElementById('modal').style.display==='flex'?document.getElementById('mTitle').textContent:''`);
      if(title.includes(unitNo+'室'))return title;
      if(title){await P.eval(`document.getElementById('modal').style.display='none'`);await sleep(300)}
    }
  }
  return '';
}
const stamp=Date.now().toString(36);
let A=await makePage('A-desktop');
const B=await makePage('B-mobile',390,844,true);
let aInfo,bInfo,locA;
await stage('register both',async()=>{
  aInfo=await registerInGame(A,'entrya'+stamp);
  bInfo=await registerInGame(B,'entryb'+stamp);
  console.log('A',aInfo,'B',bInfo);
  check('both registered server mode',!!aInfo.publicId&&!!bInfo.publicId);
  await A.clickBtn('关闭'); await B.clickBtn('关闭'); await sleep(500);
});
await stage('A explore direct 1F + walk stride',async()=>{
  const st=await drillToLobby(A,'A'); locA=st.loc;
  await sleep(1200); await A.shot('entry-a-1f.jpg');
  const before=await A.eval(`__lobbyDecor()`);
  await key(A,'KeyW','w',true);
  let maxLeg=0,maxArm=0,opp=false,samples=0;
  for(let i=0;i<26;i++){await sleep(220);
    const d=await A.eval(`__lobbyDecor()`);samples++;
    maxLeg=Math.max(maxLeg,Math.abs(d.legL),Math.abs(d.legR));
    maxArm=Math.max(maxArm,Math.abs(d.armL),Math.abs(d.armR));
    if(d.legL*d.legR<-0.08&&d.armL*d.armR<-0.04)opp=true;
    if(i===12)await A.shot('entry-a-walk-corridor.jpg');
  }
  await key(A,'KeyW','w',false); await sleep(500);
  const after=await A.eval(`__lobbyDecor()`);
  console.log('walk corridor',{beforeX:before.playerX,afterX:after.playerX,maxLeg,maxArm,opp,samples});
  check('corridor walk displacement',Math.abs(after.playerX-before.playerX)>0.8);
  check('corridor legs stride opposite',maxLeg>0.45&&opp,'maxLeg='+maxLeg.toFixed(2));
  check('corridor arms swing',maxArm>0.35,'maxArm='+maxArm.toFixed(2));
});
await stage('A move into 101, repeat click enters own home',async()=>{
  // 走回101门口附近(出生点-5.5): 长按A键
  await key(A,'KeyS','s',true); await sleep(3500); await key(A,'KeyS','s',false); await sleep(600);
  const kind0=await A.eval(`__maopi.getAptUnit(1,1).t.kind`);
  console.log('101 before',kind0,await A.eval(`__maopi.state().addr`));
  check('101 vacant before move-in',kind0==='vacant');
  let title=await clickDoor(A,101);
  console.log('door title',title);
  if(!title.includes('招租')){ // 画布扫描没点中时用门牌直达同路径兜底并如实标记
    console.log('WARN canvas door scan missed, fallback openAptUnitAction');
    await A.eval(`__maopi.openAptUnitAction(__maopi.getAptUnit(1,1).t,101)`); await sleep(600);
    title=await A.eval(`document.getElementById('mTitle').textContent`);
  }
  check('101 vacant modal',title.includes('101')&&title.includes('招租'),title);
  await A.shot('entry-a-101-vacant.jpg');
  await A.clickBtn('搬来 101室');
  await A.waitFor(`document.getElementById('mTitle').textContent.includes('已搬进 101')`,'moved modal',30000);
  const addr=await A.eval(`__maopi.state().addr`);
  console.log('A addr after',addr);
  check('local addr updated room101 community',addr.room===101&&addr.community.endsWith('公寓')&&addr.town===locA.town);
  check('unit now home immediately (no refresh)',await A.eval(`__maopi.getAptUnit(1,1).t.kind==='home'`));
  await A.shot('entry-a-101-moved.jpg');
  await A.clickBtn('留在走廊'); await sleep(700);
  // 重复点同一扇门: 必须是我家进门, 不是招租
  title=await clickDoor(A,101);
  if(!title){console.log('WARN canvas re-click missed, fallback');
    await A.eval(`__maopi.openAptUnitAction(__maopi.getAptUnit(1,1).t,101)`); await sleep(600);
    title=await A.eval(`document.getElementById('mTitle').textContent`);}
  console.log('re-click title',title);
  check('repeat click own door not vacant',title.includes('我家')&&title.includes('101')&&!title.includes('招租'),title);
  await A.shot('entry-a-101-home.jpg');
  await A.clickBtn('进门回家');
  await A.waitFor(`__maopi.fp().active`,'enter home fp',60000);
  await A.waitFor(`__maopi.fp().phase==='roam'`,'home roam',90000); await sleep(800);
  check('entered own home from corridor door',await A.eval(`__maopi.mode()==='home'&&__maopi.fp().active`));
  await A.shot('entry-a-home-inside.jpg');
});
await stage('A walk stride inside home',async()=>{
  const before=await A.eval(`({x:__maopi.fp().pos.x,z:__maopi.fp().pos.z})`);
  await key(A,'KeyW','w',true);
  let maxLeg=0,maxArm=0,opp=false;
  for(let i=0;i<22;i++){await sleep(220);
    const d=await A.eval(`(()=>{const c=__maopi.chars().player;return{legL:c.legL.rotation.x,legR:c.legR.rotation.x,armL:c.armL.rotation.x,armR:c.armR.rotation.x}})()`);
    maxLeg=Math.max(maxLeg,Math.abs(d.legL),Math.abs(d.legR));
    maxArm=Math.max(maxArm,Math.abs(d.armL),Math.abs(d.armR));
    if(d.legL*d.legR<-0.08)opp=true;
    if(i===10)await A.shot('entry-a-walk-home.jpg');
  }
  await key(A,'KeyW','w',false); await sleep(400);
  const after=await A.eval(`({x:__maopi.fp().pos.x,z:__maopi.fp().pos.z})`);
  const moved=Math.hypot(after.x-before.x,after.z-before.z);
  console.log('walk home',{moved,maxLeg,maxArm,opp});
  check('home walk displacement',moved>0.5,'moved='+moved.toFixed(2));
  check('home legs stride + arms swing',maxLeg>0.45&&maxArm>0.3&&opp);
  await A.clickEl('#fpExit').catch(()=>{}); await sleep(600);
});
await stage('B sees A at 101 (server sync, mobile)',async()=>{
  // B 去同一个镇: 用 A 的省市县镇逐级点(四川已定, 其余点第一张卡与A同路径)
  const st=await drillToLobby(B,'B');
  check('B same town as A',st.loc.town===locA.town&&st.loc.city===locA.city,JSON.stringify(st.loc));
  await B.waitFor(`__maopi.getAptUnit(1,1).t.kind==='neighbor'&&__maopi.getAptUnit(1,1).t.serverUserId`,'B sees A unit',60000);
  const t=await B.eval(`(()=>{const x=__maopi.getAptUnit(1,1).t;return{kind:x.kind,name:x.name,room:x.addr.room,community:x.addr.community,online:x.online}})()`);
  console.log('B sees 101',t,'A nick',aInfo.nick);
  check('B door 101 is A home not vacant',t.kind==='neighbor'&&t.room===101&&t.name.includes(aInfo.nick));
  await sleep(1000); await B.shot('entry-b-sees-a101.jpg');
  // B 点101门应看到A家参观/打砸, 不是招租搬家
  let title=await clickDoor(B,101);
  if(!title){console.log('WARN B canvas door scan missed, fallback');
    await B.eval(`__maopi.openAptUnitAction(__maopi.getAptUnit(1,1).t,101)`); await sleep(600);
    title=await B.eval(`document.getElementById('mTitle').textContent`);}
  console.log('B click 101 title',title);
  check('B click 101 shows A home',title.includes('101')&&!title.includes('招租'),title);
  await B.shot('entry-b-click-a101.jpg');
  await B.clickBtn('取消').catch(()=>{}); await sleep(400);
  // B 横屏走廊不溢出
  await send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:2,mobile:true},B.sessionId);
  await sleep(1000); await B.shot('entry-b-lobby-landscape.jpg');
  check('B landscape lobby head visible',await B.eval(`!!document.getElementById('exitLobbyBtn')`));
});
const realErrors=errors.filter(e=>!/ERR_ABORTED|EventSource/.test(e));
check('console zero errors',realErrors.length===0,realErrors.slice(0,3).join(' | '));
const fails=results.filter(r=>!r[1]);
console.log(`\n${results.length-fails.length}/${results.length} pass`);
chrome.kill(); srv.kill();
process.exit(fails.length?1:0);
