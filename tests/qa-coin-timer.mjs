// Online coin timer capsule QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18792)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18792', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-cointimer-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18792/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9270;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-cointimer-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/coin-timer-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot coin-timer-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18792/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

async function skipTutorial(P){
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(300);
}

const ctInfo=`(()=>{const b=document.getElementById('coinTimer');if(!b)return null;const r=b.getBoundingClientRect();
 const mood=document.getElementById('moodBar')?.getBoundingClientRect();
 const dock=document.getElementById('dock')?.getBoundingClientRect();
 return{label:document.getElementById('ctTime')?.textContent,sub:document.getElementById('ctSub')?.textContent,
 ready:b.classList.contains('ready'),full:b.classList.contains('full'),
 anim:getComputedStyle(b).animationName,
 rect:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height},
 mood:mood?{left:mood.left,top:mood.top,right:mood.right,bottom:mood.bottom}:null,
 dockTop:dock?dock.top:null,vw:innerWidth,vh:innerHeight,
 state:window.__coinTimerState?__coinTimerState():null}})()`;
const overlap=(a,b)=>a&&b&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;

// ---------- desktop countdown -> ready -> claim ----------
const P=await makePage(1280,800,false);
await skipTutorial(P);
await P.eval(`(()=>{const S=__maopi.state();S.piggy={coin:35,frag:4};S.online={coin:35,frag:4};S.coinNextAt=Date.now()+30000;return true})()`);
await sleep(600);
let info=await P.eval(ctInfo);console.log('COUNTING',JSON.stringify(info));
await P.shot('desk-counting');
ok('capsule visible countdown mm:ss',!!info&&/^\d{2}:\d{2}$/.test(info.label)&&info.sub.includes('已攒 35'));
ok('capsule in viewport, no moodBar overlap, above dock',info.rect.left>=0&&info.rect.right<=info.vw&&!overlap(info.rect,info.mood)&&info.rect.bottom<info.dockTop);
ok('click while counting',await P.clickSel('#coinTimer'));await sleep(400);
ok('counting click toast remaining, no grant',await P.eval(`document.getElementById('toast').textContent.includes('还差')&&__maopi.state().piggy.coin>=35`));
await P.eval(`__maopi.state().coinNextAt=Date.now()-100;true`);
await P.waitFor(`document.getElementById('coinTimer').classList.contains('ready')`,8000);await sleep(400);
info=await P.eval(ctInfo);console.log('READY',JSON.stringify(info));
await P.shot('desk-ready');
ok('ready state label+breath+red dot',info.label==='领取'&&info.anim.includes('ctBreath')&&info.state.dot!=='none');
const before=await P.eval(`({f:__maopi.state().frag,c:__maopi.state().coin,pf:__maopi.state().piggy.frag,pc:__maopi.state().piggy.coin})`);
ok('click claim capsule',await P.clickSel('#coinTimer'));await sleep(200);
const floatOk=await P.eval(`!!document.querySelector('.ctFloat')&&document.getElementById('toast').textContent.includes('系统赠送到账')`);
await P.shot('desk-claimed-fx');
const after=await P.eval(`({f:__maopi.state().frag,c:__maopi.state().coin,piggy:__maopi.state().piggy,nextAt:__maopi.state().coinNextAt})`);
console.log('CLAIMED',JSON.stringify({before,after}));
ok('claim grants piggy amount, piggy cleared',after.c===before.c+before.pc&&after.f===before.f+before.pf&&after.piggy.coin<=5&&after.piggy.frag<=1);
ok('claim float + gift toast',floatOk);
info=await P.eval(ctInfo);
ok('timer reset ~5min counting',!info.ready&&info.state.remain>270000&&info.state.remain<=300000);
// refresh: no double claim, timestamp persists
const nextAt=after.nextAt, coinAfterClaim=after.c;
await P.eval(`location.reload();true`);
await P.waitFor('window.__maopi&&window.__ld');await P.waitFor('__ld.done');await sleep(1800);
await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(400);
info=await P.eval(ctInfo);console.log('AFTER REFRESH',JSON.stringify(info));
ok('refresh keeps nextAt, still counting, coin unchanged',Math.abs(info.state.nextAt-nextAt)<1500&&!info.ready&&(await P.eval(`__maopi.state().coin`))===coinAfterClaim);
// daily cap full
await P.eval(`(()=>{const S=__maopi.state();S.piggy={coin:0,frag:0};S.online={coin:500,frag:60};S.coinNextAt=Date.now()-1000;return true})()`);
await sleep(700);
info=await P.eval(ctInfo);console.log('FULL',JSON.stringify(info));
await P.shot('desk-full');
ok('cap full shows 明日再来',info.full&&info.label==='明日再来'&&info.sub.includes('上限'));
ok('click full capsule',await P.clickSel('#coinTimer'));await sleep(400);
ok('full click toast, no grant',await P.eval(`document.getElementById('toast').textContent.includes('已达上限')&&__maopi.state().coin===${coinAfterClaim}`));

if(process.env.CT_DESKTOP_ONLY){console.log(`RESULT ${pass} pass ${fail} fail (desktop only)`);chrome.kill();srv.kill();process.exit(fail?1:0);}
// ---------- mobile portrait ----------
const M=await makePage(390,844,true);
await skipTutorial(M);
await M.eval(`(()=>{const S=__maopi.state();S.piggy={coin:50,frag:5};S.online={coin:50,frag:5};S.coinNextAt=Date.now()-500;return true})()`);
await sleep(700);
info=await M.eval(ctInfo);console.log('MOB READY',JSON.stringify(info));
await M.shot('mob-ready');
ok('mobile ready in viewport no mood overlap',info.ready&&info.rect.left>=0&&info.rect.right<=info.vw&&info.rect.top>=0&&!overlap(info.rect,info.mood));
const mBefore=await M.eval(`({c:__maopi.state().coin,pc:__maopi.state().piggy.coin})`);
ok('mobile tap claim',await M.clickSel('#coinTimer'));await sleep(500);
await M.shot('mob-claimed');
ok('mobile claim grants piggy, timer reset', (await M.eval(`__maopi.state().coin`))===mBefore.c+mBefore.pc && !(await M.eval(ctInfo)).ready);

// ---------- mobile landscape ----------
const L=await makePage(844,390,true);
await skipTutorial(L);
await L.eval(`(()=>{const S=__maopi.state();S.piggy={coin:20,frag:2};S.online={coin:20,frag:2};S.coinNextAt=Date.now()+180000;return true})()`);
await sleep(700);
info=await L.eval(ctInfo);console.log('LAND',JSON.stringify(info));
await L.shot('land-counting');
ok('landscape counting 03:00 in viewport no overlap above dock',info.label==='03:00'&&info.rect.right<=info.vw&&!overlap(info.rect,info.mood)&&info.rect.bottom<info.dockTop);

const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404 (out of batch)',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
