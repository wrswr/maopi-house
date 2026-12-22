// UI reaudit A+B fix QA: customer real clicks, 3 viewports.
// Run: node tests/qa-fix-ab.mjs (spawns own server on 18788)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18788', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-fixab-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18788/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9266;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-fixab-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/fix-ab-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot fix-ab-' + name); },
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
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'http://127.0.0.1:18788/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}
const overlap = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// ---------- desktop ----------
const P = await makePage(1280, 800, false);
await P.shot('desk-home');
ok('desk moodBar visible', !!(await P.rect('#moodBar')));
ok('click mood 夜晚', await P.clickText('#moodBar button', '夜晚'));
await sleep(600); await P.shot('desk-home-night');
ok('mood night selected', await P.eval(`[...document.querySelectorAll('#moodBar button')].find(b=>b.textContent.includes('夜晚')).style.background.includes('gradient')`));
await P.clickText('#moodBar button', '午后'); await sleep(400);
// neighbor empty state
ok('click 已装修邻居', await P.clickSel('#btnSrv')); await sleep(700); await P.shot('desk-neighbors-empty');
const nb = await P.eval(`(()=>({title:document.getElementById('mTitle').textContent,body:document.getElementById('mBody').innerText,btns:[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent)}))()`);
console.log('NB', JSON.stringify(nb));
ok('neighbor empty state modal', nb.title.includes('已装修邻居') && nb.body.includes('单机模式') && nb.btns.some(t => t.includes('去开启服务器模式')));
ok('click guide -> profile server tab', await P.clickText('#mBtns button', '去开启服务器模式')); await sleep(700);
await P.shot('desk-profile-server');
ok('server tab active + toggle visible', await P.eval(`(()=>{const t=document.querySelector('.profTab.on');const tg=document.getElementById('srvToggle');return t&&t.textContent==='服务器'&&!!tg&&tg.offsetParent!==null})()`));
await P.clickText('#mBtns button', '关闭'); await sleep(500);
// random visit
ok('click 寻宝探索', await P.clickSel('#btnExplore')); await sleep(900);
ok('click 随机串门', await P.clickSel('#cnRandBtn')); await sleep(900); await P.shot('desk-random');
const rv = await P.eval(`(()=>{const btns=[...document.querySelectorAll('#mBtns button')];const toast=document.getElementById('toast');const tr=toast.getBoundingClientRect();
 return{title:document.getElementById('mTitle').textContent,btns:btns.map(b=>({t:b.textContent,alt:b.classList.contains('alt')})),
 toastOpacity:getComputedStyle(toast).opacity,toastTop:tr.top,
 cancelTop:btns.length?btns[btns.length-1].getBoundingClientRect().top:null}})()`);
console.log('RV', JSON.stringify(rv));
ok('random modal open', rv.title.includes('随机匹配到'));
ok('random buttons hierarchy (1 solid + alt rest)', rv.btns.length === 4 && !rv.btns[0].alt && rv.btns.slice(1).every(b => b.alt));
ok('toast not covering cancel', +rv.toastOpacity === 0 || rv.toastTop < rv.cancelTop - 40);
await P.clickText('#mBtns button', '取消'); await sleep(500);
ok('click 我的房间', await P.clickSel('#btnHome')); await sleep(700);
// mall aircon + price + buy + place + delete/undo
ok('click 商城 tab', await P.clickText('#tabs *,button', '商城')); await sleep(900);
await P.eval(`(()=>{const i=document.querySelector('#hallSearch,input[placeholder*=搜]');i.focus();i.value='空调';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
await sleep(800); await P.shot('desk-mall-aircon');
const price = await P.eval(`(()=>{const c=document.querySelector('.hcard[data-id="aircon"]');if(!c)return null;const p=c.querySelector('.price');
 return{text:p.textContent,ws:getComputedStyle(p).whiteSpace,h:p.getBoundingClientRect().height,img:c.querySelector('img').src.slice(0,30)}})()`);
console.log('PRICE', JSON.stringify(price));
ok('aircon card + price nowrap one line', !!price && price.ws === 'nowrap' && price.h < 22);
const before = await P.eval(`__maopi.placed().filter(o=>o.userData.id==='aircon').length`);
ok('click aircon card', await P.clickSel('.hcard[data-id="aircon"]')); await sleep(700); await P.shot('desk-aircon-preview');
ok('preview shows aircon', await P.eval(`document.getElementById('hpName').textContent.includes('挂式空调')`));
const bought = await P.clickText('#hpBtns button', '金币购买'); await sleep(800);
console.log('bought click', bought, await P.eval(`document.getElementById('hpInfo').textContent`));
// default room already has one aircon placed; buy a second so bag count allows placing
ok('click 再买一件', await P.clickText('#hpBtns button', '再买一件')); await sleep(800);
ok('click 摆进房间', await P.clickText('#hpBtns button', '摆进房间')); await sleep(900);
const afterPlace = await P.eval(`__maopi.placed().filter(o=>o.userData.id==='aircon').length`);
ok('aircon placed +1', afterPlace === before + 1);
await P.shot('desk-aircon-placed');
ok('selBar visible for placed aircon', await P.eval(`document.getElementById('selBar').classList.contains('show')`));
ok('click 删除', await P.clickSel('#delBtn')); await sleep(700);
const afterDel = await P.eval(`__maopi.placed().filter(o=>o.userData.id==='aircon').length`);
ok('delete works -1', afterDel === afterPlace - 1);
ok('undo toast shown', await P.eval(`document.getElementById('undoToast').classList.contains('show')`));
ok('click 撤销', await P.clickSel('#undoBtn')); await sleep(900);
const afterUndo = await P.eval(`__maopi.placed().filter(o=>o.userData.id==='aircon').length`);
ok('undo restores +1', afterUndo === afterPlace);
await P.shot('desk-after-undo');
// enter house HUD
ok('click 开门进屋', await P.clickSel('#btnDoor'));
await P.waitFor('__maopi.fp().active'); await sleep(2500); await P.shot('desk-enter-hud');
const moodR = await P.rect('#moodBar'), exitR = await P.rect('#fpExit');
console.log('MOOD', JSON.stringify(moodR), 'EXIT', JSON.stringify(exitR));
ok('enter: mood not overlapped by exit', !!moodR && !!exitR && !overlap(moodR, exitR));
ok('enter: header hidden', await P.eval(`getComputedStyle(document.querySelector('header')).display==='none'`));
ok('click mood 黄昏 in house', await P.clickText('#moodBar button', '黄昏')); await sleep(600);
ok('sunset selected in house', await P.eval(`[...document.querySelectorAll('#moodBar button')].find(b=>b.textContent.includes('黄昏')).style.background.includes('gradient')`));
await P.shot('desk-enter-sunset');
ok('click 退出进屋', await P.clickSel('#fpExit')); await sleep(900);
ok('exit fp + header back', await P.eval(`!__maopi.fp().active&&getComputedStyle(document.querySelector('header')).display!=='none'`));
await P.clickText('#moodBar button', '午后'); await sleep(300);

// ---------- portrait ----------
const M = await makePage(390, 844, true);
await M.shot('mob-home');
ok('mob click 寻宝探索', await M.clickSel('#btnExplore')); await sleep(1000); await M.shot('mob-china');
const gd = await M.eval(`(()=>{const t=document.querySelector('.cnTile[data-prov="广东"]');if(!t)return null;const b=t.querySelector('b');const r=t.getBoundingClientRect();
 return{text:b.textContent,sw:b.scrollWidth,cw:b.clientWidth,w:r.width,h:r.height,mine:t.classList.contains('mine')}})()`);
console.log('GD', JSON.stringify(gd));
ok('广东 tile text full not truncated', !!gd && gd.text === '广东' && gd.sw <= gd.cw + 1);
await M.eval(`(()=>{const r=document.getElementById('cnRank');r.scrollIntoView({block:'end'});return true})()`); await sleep(700);
await M.shot('mob-china-rank');
const rankNav = await M.eval(`(()=>{const r=document.getElementById('cnRank').getBoundingClientRect();
 const navs=['btnHome','btnExplore','btnSrv','btnDoor'].map(id=>document.getElementById(id).getBoundingClientRect()).filter(b=>b.width>0);
 const navTop=Math.min(...navs.map(b=>b.top));return{rankBottom:r.bottom,navTop,ih:innerHeight}})()`);
console.log('RANK', JSON.stringify(rankNav));
ok('heat rank not under bottom nav', rankNav.rankBottom <= rankNav.navTop + 2);
ok('mob click 我的房间', await M.clickSel('#btnHome')); await sleep(700);
ok('mob click 商城', await M.clickText('#tabs *,button', '商城')); await sleep(900);
await M.eval(`(()=>{const i=document.querySelector('#hallSearch,input[placeholder*=搜]');i.focus();i.value='空调';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
await sleep(800); await M.shot('mob-mall-aircon');
const mp = await M.eval(`(()=>{const c=document.querySelector('.hcard[data-id="aircon"]');if(!c)return null;const p=c.querySelector('.price');return{text:p.textContent,h:p.getBoundingClientRect().height,ws:getComputedStyle(p).whiteSpace}})()`);
console.log('MPRICE', JSON.stringify(mp));
ok('mob price one line', !!mp && mp.ws === 'nowrap' && mp.h < 22);

// ---------- landscape ----------
const L = await makePage(844, 390, true);
await sleep(1200); await L.shot('land-home');
const dockR = await L.rect('#dock'), lMood = await L.rect('#moodBar'), resetR = await L.rect('#camReset');
console.log('LAND dock', JSON.stringify(dockR), 'mood', JSON.stringify(lMood), 'reset', JSON.stringify(resetR));
ok('landscape dock <34% height', !!dockR && dockR.height / 390 < 0.34);
ok('landscape mood not overlapped by reset', !!lMood && !!resetR && !overlap(lMood, resetR));
ok('landscape click mood 夜晚', await L.clickText('#moodBar button', '夜晚')); await sleep(600);
ok('landscape night selected', await L.eval(`[...document.querySelectorAll('#moodBar button')].find(b=>b.textContent.includes('夜晚')).style.background.includes('gradient')`));
await L.shot('land-home-night');
ok('landscape click 复位', await L.clickSel('#camReset')); await sleep(600);

const known404 = errors.filter(e => /apt20|characters\/|404/.test(e));
const real = errors.filter(e => !/apt20|characters\/|404|ERR_ABORTED|EventSource/.test(e));
console.log('known GLB 404 (out of batch)', JSON.stringify(known404.slice(0, 4)));
console.log('errors', JSON.stringify(real.slice(0, 10)));
ok('console zero errors (excl known GLB 404)', real.length === 0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill(); srv.kill(); process.exit(fail ? 1 : 0);
