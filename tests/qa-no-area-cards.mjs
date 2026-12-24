// Wall/floor page must not duplicate area cards; area lives in top-left dropdown only.
// Run: node tests/qa-no-area-cards.mjs (spawns own server on 18798)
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
    DATA_FILE: path.join(os.tmpdir(), 'maopi-no-area-cards-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18798/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9288;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-no-area-cards-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70, fromSurface: false }, sessionId);
      fs.writeFileSync(SHOT + '/no-area-cards-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot no-area-cards-' + name); },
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

const P=await makePage(1100,750,false);
await skipTutorial(P);
await P.eval(`__maopi.renderer.setAnimationLoop(null);true`); // pause swiftshader 3D loop: UI acceptance only, frees CPU
let info=await P.eval(`__maopi.layoutType()`);console.log('INIT',JSON.stringify(info));
ok('default sample 100',info.mine==='single'&&info.area===100);
// wall/floor tab: no 60/80/100 area cards, only floor+wall cards remain
ok('click wall/floor tab',await P.clickText('.tab','墙面地板'));await sleep(700);
let cards=await P.eval(`[...document.querySelectorAll('#cards .card')].map(c=>c.innerText.split(String.fromCharCode(10)).join(' '))`);
console.log('WALL CARDS',JSON.stringify(cards));
ok('no area cards on wall page',!cards.some(c=>c.includes('房屋面积')||c.includes('点我切换，各房间同比放大')||/^(60|80|100)㎡/.test(c.trim())));
ok('no layout cards on wall page',!cards.some(c=>c.includes('客厅样板房')||c.includes('三室')));
ok('only floor+wall cards (3+9)',cards.length===12&&cards[0].includes('木地板')&&cards.some(c=>c.includes('奶油白墙')));
// template tab still has the 3 layout cards
ok('click template tab',await P.clickText('.tab','模板'));await sleep(600);
cards=await P.eval(`[...document.querySelectorAll('#cards .card')].map(c=>c.innerText)`);
ok('template tab keeps 3 layouts',cards.length===3&&cards[0].includes('客厅样板房')&&cards[1].includes('三室一厅一厨一卫')&&cards[2].includes('三室两厅一厨一卫'));
await P.clickText('.tab','墙面地板');await sleep(600);
// top-left dropdown still there and switches
let badge=await P.eval(`(()=>{const e=document.getElementById('areaBadge');if(!e)return null;const b=e.getBoundingClientRect();return{text:e.innerText,left:b.left,top:b.top,visible:b.width>0&&b.height>0}})()`);
console.log('BADGE',JSON.stringify(badge));
ok('top-left area badge visible 100',!!badge&&badge.visible&&badge.text.includes('100')&&badge.left<400);
ok('open area menu',await P.clickSel('#areaBadge'));await sleep(500);
let dd=await P.eval(`window.__areaDropdown()`);console.log('DROPDOWN',JSON.stringify(dd));
ok('dropdown tiers 60/80/100',dd.options.map(o=>o.area).join()=='60,80,100');
ok('choose 60 via dropdown',await P.clickText('#areaMenu button','60㎡'));await sleep(1300);
info=await P.eval(`__maopi.layoutType()`);
ok('area switched to 60',info.area===60);
badge=await P.eval(`document.getElementById('areaBadge').innerText`);
ok('badge updated 60',badge.includes('60'));
// explore: horizontal tabs, only one panel visible
await send('Emulation.setDeviceMetricsOverride',{width:1100,height:750,deviceScaleFactor:1,mobile:false},P.sessionId);await sleep(900);
ok('click explore',await P.clickSel('#btnExplore'));await sleep(1500);
let tabs=await P.eval(`[...document.querySelectorAll('[data-explore-tab]')].map(b=>{const r=b.getBoundingClientRect();return{k:b.dataset.exploreTab,t:b.innerText,left:r.left,top:r.top,on:b.classList.contains('on')}})`);
console.log('EXPLORE TABS',JSON.stringify(tabs));
ok('4 explore tabs horizontal',tabs.length===4&&tabs.every((t,i)=>i===0||t.left>tabs[i-1].left)&&Math.max(...tabs.map(t=>t.top))-Math.min(...tabs.map(t=>t.top))<6);
let vis=await P.eval(`[...document.querySelectorAll('[data-explore-panel]')].filter(x=>x.offsetParent!==null).map(x=>x.dataset.explorePanel)`);
ok('only daily panel visible',JSON.stringify(vis)==='["daily"]');
await P.shot('desk-explore-tabs-daily');
for(const [k,label] of [['pbounty','玩家悬赏'],['grudge','恩怨簿'],['spring','春节活动']]){
 ok('click explore tab '+k,await P.clickText('[data-explore-tab]',label));await sleep(500);
 vis=await P.eval(`[...document.querySelectorAll('[data-explore-panel]')].filter(x=>x.offsetParent!==null).map(x=>x.dataset.explorePanel)`);
 ok('only '+k+' panel visible',JSON.stringify(vis)===JSON.stringify([k]));
 }
// action inside tab still works: grudge book opens and closes
await P.clickText('[data-explore-tab]','恩怨簿');await sleep(400);
ok('click grudge action',await P.clickSel('#grudgeBtn'));await sleep(800);
let modalTxt=await P.eval(`document.getElementById('modal').style.display+'|'+document.getElementById('mBody').innerText.slice(0,40)`);
console.log('GRUDGE MODAL',modalTxt);
ok('grudge modal opens',modalTxt.startsWith('flex'));
ok('close grudge modal',await P.clickText('#mBtns button','关闭'));await sleep(500);
// mobile explore tabs horizontal scroll row
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);await sleep(1000);
tabs=await P.eval(`[...document.querySelectorAll('[data-explore-tab]')].map(b=>{const r=b.getBoundingClientRect();return{left:r.left,top:r.top}})`);
ok('mobile explore tabs one row',tabs.length===4&&Math.max(...tabs.map(t=>t.top))-Math.min(...tabs.map(t=>t.top))<6);
await P.shot('mob-explore-tabs');
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
