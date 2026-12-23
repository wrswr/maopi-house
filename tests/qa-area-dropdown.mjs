// Online coin timer capsule QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18796)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18796', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-areadd-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18796/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9276;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-areadd-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/area-dropdown-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot area-dropdown-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18796/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

async function skipTutorial(P){
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(300);
}


async function planFlow(P){let st;
// Plan B locked
ok('desk wall tab again',await P.clickText('#tabs button','墙面地板'));await sleep(600);
ok('desk click planB card',await P.clickText('#cards .card','方案 B'));await sleep(800);
ok('desk confirm planB free',await P.clickText('#mBtns button','免费套用'));
const locked=await P.waitFor(`window.__areaDropdown&&__areaDropdown().locked&&__areaDropdown().badge.includes('115㎡')`,60000);await sleep(600);
st=await P.eval(`__areaDropdown()`);
ok('desk planB badge 115 locked',locked&&st.locked&&st.badge.includes('115㎡')&&st.badge.includes('方案 B'));
await P.shot('desk-planb-locked');
ok('desk click locked badge',await P.clickSel('#areaBadge'));await sleep(500);
st=await P.eval(`__areaDropdown()`);
const toastTxt=await P.eval(`document.getElementById('toast').textContent`);
ok('desk planB menu stays closed + toast',!st.open&&toastTxt.includes('固定尺寸'));
await P.shot('desk-planb-toast');
// restore original -> dropdown usable again
ok('desk wall tab planB',await P.clickText('#tabs button','墙面地板'));await sleep(600);
ok('desk click restore card',await P.clickText('#cards .card','恢复原户型'));await sleep(700);
ok('desk confirm restore',await P.clickText('#mBtns button','恢复'));await sleep(1600);
st=await P.eval(`__areaDropdown()`);
ok('desk restored unlocked original area',!st.locked&&st.badge.includes(st.area+'㎡'));
await P.shot('desk-restored');
}
// Desktop full flow
if(!process.env.QA_SEGMENT||process.env.QA_SEGMENT==='desk'){
 const P=await makePage(1280,800,false); await skipTutorial(P);
 let st=await P.eval(`__areaDropdown()`);
 ok('desk badge 100 single closed',st.area===100&&!st.open&&st.badge.includes('100㎡')&&st.options.length===4);
 ok('desk click badge opens menu',await P.clickSel('#areaBadge'));await sleep(400);
 st=await P.eval(`__areaDropdown()`);
 ok('desk menu 4 options current 100',st.open&&st.options.map(o=>o.area).join()=='60,100,150,200'&&st.options[1].on);
 await P.shot('desk-open');
 ok('desk select 150',await P.clickSel('#areaMenu button[data-area="150"]'));await sleep(1400);
 st=await P.eval(`__areaDropdown()`);
 ok('desk area150 badge updated menu closed',st.area===150&&!st.open&&st.badge.includes('150㎡'));
 await P.shot('desk-150');
 // wall cards sync
 ok('desk open wall tab',await P.clickText('#tabs button','墙面地板'));await sleep(700);
 let cards=await P.eval(`[...document.querySelectorAll('#cards .card')].map(e=>e.textContent.replace(/\s+/g,' ').trim())`);
 ok('desk wall card current 150 sync',cards.some(c=>c.includes('房屋面积 150㎡')&&c.includes('当前面积')));
 await P.shot('desk-wall-sync');
 // three layout: dropdown sits above room-focus column
 ok('desk switch three layout',await P.clickText('#cards .card','三室一厅户型'));await sleep(1400);
 let geo=await P.eval(`(()=>{const a=document.getElementById('areaBadge').getBoundingClientRect(),r=document.getElementById('roomFocus').getBoundingClientRect();return{badgeBottom:a.bottom,focusTop:r.top,focusDisplay:getComputedStyle(document.getElementById('roomFocus')).display,badge:document.getElementById('areaBadge').textContent}})()`);
 ok('desk three: dropdown above room focus',geo.focusDisplay!=='none'&&geo.badgeBottom<=geo.focusTop+2&&geo.badge.includes('三室一厅'));
 ok('desk three open menu',await P.clickSel('#areaBadge'));await sleep(400);await P.shot('desk-three-open');
 ok('desk three select 200',await P.clickSel('#areaMenu button[data-area="200"]'));await sleep(1400);
 st=await P.eval(`__areaDropdown()`);
 ok('desk three area200 badge',st.area===200&&st.badge.includes('200㎡')&&st.badge.includes('三室一厅'));
 ok('desk focus master still works',await P.clickText('#roomFocus button','主卧'));await sleep(900);
 ok('desk master active',(await P.eval(`__roomFocus().active`))==='主卧');
 await P.shot('desk-three-200-master');
 await planFlow(P);
}
if(process.env.QA_SEGMENT==='plan'){const P=await makePage(1280,800,false);await skipTutorial(P);await planFlow(P);}
// Mobile portrait + landscape: open + select, in-viewport
for(const [name,w,h] of [['mob',390,844],['land',844,390]].filter(x=>!process.env.QA_SEGMENT||x[0]===process.env.QA_SEGMENT)){
 const P=await makePage(w,h,true); await skipTutorial(P);
 ok(name+' click badge',await P.clickSel('#areaBadge'));await sleep(400);
 let geo=await P.eval(`(()=>{const m=document.getElementById('areaMenu').getBoundingClientRect();return{left:m.left,top:m.top,right:m.right,bottom:m.bottom,open:__areaDropdown().open}})()`);
 ok(name+' menu open in viewport',geo.open&&geo.left>=0&&geo.right<=w+1&&geo.bottom<=h+1);
 await P.shot(name+'-open');
 ok(name+' select 60',await P.clickSel('#areaMenu button[data-area="60"]'));await sleep(1400);
 let st=await P.eval(`__areaDropdown()`);
 ok(name+' area60 badge',st.area===60&&st.badge.includes('60㎡')&&!st.open);
 await P.shot(name+'-60');
}
const realErrors=errors.filter(e=>!/404|Failed to load resource/.test(e));
ok('console zero errors (excl known GLB 404)',realErrors.length===0);
if(realErrors.length)console.log(realErrors.join('\n'));
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
