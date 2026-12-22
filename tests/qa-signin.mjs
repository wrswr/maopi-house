// Daily signin redesign QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18790)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18790', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-signin-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18790/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9268;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-signin-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/signin-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot signin-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18790/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

async function skipTutorial(P){
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(300);
}
const cellInfo=`(()=>{const cells=[...document.querySelectorAll('.signCell')];return{
 n:cells.length,
 grandW:document.querySelector('.signCell.grand')?.getBoundingClientRect().width||0,
 normalW:cells[0]?.getBoundingClientRect().width||0,
 today:document.querySelector('.signCell.today')?.dataset.day,
 todayAnim:(()=>{const t=document.querySelector('.signCell.today');return t?getComputedStyle(t).animationName:''})(),
 checks:document.querySelectorAll('.signCheck').length,
 svgs:document.querySelectorAll('.signCell svg').length,
 prog:document.querySelector('.signProgTxt')?.textContent||'',
 streak:document.querySelector('.signStreak b')?.textContent||'',
 overflow:cells.some(c=>c.scrollWidth>c.clientWidth+1),
 box:(()=>{const b=document.querySelector('#modal .box').getBoundingClientRect();return{left:b.left,right:b.right,top:b.top,bottom:b.bottom}})(),
 vw:innerWidth,vh:innerHeight}})()`;

// ---------- desktop day1 claim ----------
const P=await makePage(1280,800,false);
await skipTutorial(P);
ok('click 签到 button',await P.clickSel('#btnSignin'));await sleep(700);
await P.shot('desk-day1');
let info=await P.eval(cellInfo);console.log('DAY1',JSON.stringify(info));
ok('7 cells, grand spans ~2x',info.n===7&&info.grandW>info.normalW*1.8);
ok('today=day1 breathing',info.today==='0'&&info.todayAnim.includes('signBreath'));
ok('reward icons svg>=8, no cell overflow',info.svgs>=8&&!info.overflow);
ok('progress 0/7 streak 0',info.prog.includes('0/7')&&info.streak==='0');
const frag0=await P.eval(`__maopi.state().frag`);
ok('click 领取今日奖励',await P.clickText('#mBtns button','领取今日奖励'));await sleep(550);
await P.shot('desk-claimed-fx');
info=await P.eval(cellInfo);console.log('CLAIMED',JSON.stringify(info));
ok('frag +5 after claim',(await P.eval(`__maopi.state().frag`))===frag0+5);
ok('cell done+check+stamp, modal stays',await P.eval(`!!document.querySelector('.signCell.done .signCheck')&&!!document.querySelector('.signStamp')&&document.getElementById('modal').style.display==='flex'`));
ok('claim btn claimed state',await P.eval(`document.querySelector('#mBtns .signClaimBtn.claimed')?.textContent.includes('已领取')`));
ok('progress 1/7 streak 1',info.prog.includes('1/7')&&info.streak==='1');
ok('click 关闭',await P.clickText('#mBtns button','关闭'));await sleep(500);
ok('reopen signin claimed',await P.clickSel('#btnSignin'));await sleep(700);
await P.shot('desk-already');
ok('already claimed: 明天再来, no claim btn',await P.eval(`document.getElementById('mBtns').innerText.includes('明天再来')&&!document.querySelector('.signClaimBtn')`));
ok('signin dot cleared',await P.eval(`!document.querySelector('#btnSignin .dot')`));

// ---------- desktop day7 grand ----------
await P.eval(`(()=>{const d=new Date(Date.now()-86400000);const k=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');__maopi.state().signin={streak:6,lastClaim:k};return k})()`);
await P.clickText('#mBtns button','明天再来');await sleep(500);
ok('reopen signin day7',await P.clickSel('#btnSignin'));await sleep(700);
await P.shot('desk-day7-grand');
info=await P.eval(cellInfo);console.log('DAY7',JSON.stringify(info));
ok('grand is today, 6 checks, progress 6/7',info.today==='6'&&info.checks===6&&info.prog.includes('6/7'));
const before=await P.eval(`({f:__maopi.state().frag,c:__maopi.state().coin})`);
ok('click claim grand',await P.clickText('#mBtns button','领取今日奖励'));await sleep(600);
await P.shot('desk-day7-claimed');
const after=await P.eval(`({f:__maopi.state().frag,c:__maopi.state().coin})`);
ok('grand reward frag+25 coin+450',after.f===before.f+25&&after.c===before.c+450);
info=await P.eval(cellInfo);
ok('progress 7/7 streak 7',info.prog.includes('7/7')&&info.streak==='7');

// ---------- mobile portrait ----------
const M=await makePage(390,844,true);
await skipTutorial(M);
ok('mobile click 签到',await M.clickSel('#btnSignin'));await sleep(800);
await M.shot('mob-day1');
info=await M.eval(cellInfo);console.log('MOB',JSON.stringify(info));
ok('mobile box fits width, no overflow',info.box.left>=0&&info.box.right<=info.vw&&!info.overflow);
ok('mobile grand 2x + today breath',info.grandW>info.normalW*1.8&&info.todayAnim.includes('signBreath'));
ok('mobile claim click',await M.clickText('#mBtns button','领取今日奖励'));await sleep(600);
await M.shot('mob-claimed');
ok('mobile claimed stamp+btn',await M.eval(`!!document.querySelector('.signStamp')&&!!document.querySelector('.signClaimBtn.claimed')`));

// ---------- mobile landscape ----------
const L=await makePage(844,390,true);
await skipTutorial(L);
ok('landscape click 签到',await L.clickSel('#btnSignin'));await sleep(800);
await L.shot('land-day1');
info=await L.eval(cellInfo);console.log('LAND',JSON.stringify(info));
ok('landscape cells ok no overflow',info.n===7&&!info.overflow);
ok('landscape claim reachable',await L.clickText('#mBtns button','领取今日奖励'));await sleep(600);
await L.shot('land-claimed');
ok('landscape claimed',await L.eval(`!!document.querySelector('.signClaimBtn.claimed')`));

const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404 (out of batch)',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
