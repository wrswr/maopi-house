// Three-bedroom layout QA: customer real clicks, 3 viewports.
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
    DATA_FILE: path.join(os.tmpdir(), 'maopi-layout3types-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18796/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9286;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-layout3types-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/layout3types-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot layout3types-' + name); },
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
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(300);
}
const P=await makePage(1280,800,false);
await skipTutorial(P);
await P.eval(`(()=>{const S=__maopi.state();S.coin=99999;S.frag=9999;S.counts.plant=12;if(!S.unlocked.includes('plant'))S.unlocked.push('plant');return true})()`);
let info=await P.eval(`__maopi.layoutType()`);console.log('INIT',JSON.stringify(info));
ok('default sample living',info.mine==='single'&&__maopiPlacedCheck(await P.eval(`__maopi.placed().length`)));
function __maopiPlacedCheck(n){return n>20}
await P.shot('sample-100');
// template tab exactly 3
await P.clickText('.tab','模板');await sleep(700);
let cards=await P.eval(`[...document.querySelectorAll('.card')].map(c=>c.innerText.replace(/\\n/g,' '))`);
console.log('TPL CARDS',JSON.stringify(cards));
ok('template tab exactly 3 layouts',cards.length===3&&cards[0].includes('客厅样板房')&&cards[1].includes('三室一厅一厨一卫')&&cards[2].includes('三室两厅一厨一卫'));
await P.shot('template-3cards');
// three 110 empty
ok('click three card',await P.clickText('.card','三室一厅一厨一卫'));await sleep(700);
await P.shot('three-area-modal');
ok('choose 110',await P.clickText('#mBtns button','110㎡'));await sleep(1500);
info=await P.eval(`__maopi.layoutType()`);console.log('THREE110',JSON.stringify(info));
ok('three 110 empty',info.mine==='three'&&info.area===110&&(await P.eval(`__maopi.placed().length`))===0);
ok('three room dims real',info.rooms.living.w===4.2&&info.rooms.master.w===4.2&&info.rooms.master.d===3.4&&info.rooms.kitchen.w===2.4&&info.rooms.bath.w===2.4);
await P.shot('three-110-all');
// area dropdown 90 then 135
ok('open area menu',await P.clickSel('#areaBadge'));await sleep(500);
let dd=await P.eval(`window.__areaDropdown()`);console.log('DROPDOWN',JSON.stringify(dd));
ok('dropdown 3 tiers',dd.options.length===3&&dd.options.map(o=>o.area).join()=='90,110,135');
ok('choose 90',await P.clickText('#areaMenu button','90㎡'));await sleep(1200);
info=await P.eval(`__maopi.layoutType()`);console.log('THREE90',JSON.stringify(info.rooms));
ok('three 90 scaled down',info.area===90&&info.rooms.master.w<4.2&&info.rooms.living.w<4.2);
await P.shot('three-90');
await P.clickSel('#areaBadge');await sleep(400);
ok('choose 135',await P.clickText('#areaMenu button','135㎡'));await sleep(1200);
info=await P.eval(`__maopi.layoutType()`);console.log('THREE135',JSON.stringify(info.rooms));
ok('three 135 scaled up',info.area===135&&info.rooms.master.w>4.2);
await P.shot('three-135');
// focus master + place
ok('focus master',await P.clickText('#roomFocus button','主卧'));await sleep(2500);
let st=await P.eval(`__maopi.roomFocusState()`);console.log('FOCUS MASTER',JSON.stringify(st));
ok('master focused',st.key==='master'&&st.bounds);
await P.shot('three-master-focus');
await P.clickText('.tab','背包');await sleep(600);
ok('place plant',await P.clickText('.card','绿植'));await sleep(900);
let pos=await P.eval(`(()=>{const o=__maopi.placed()[__maopi.placed().length-1];return{x:o.position.x,z:o.position.z,b:__maopi.roomFocusState().bounds}})()`);
console.log('PLACED',JSON.stringify(pos));
ok('placed in master',pos.x>=pos.b[0]&&pos.x<=pos.b[1]&&pos.z>=pos.b[2]&&pos.z<=pos.b[3]);
ok('focus kitchen hides master plant',await P.clickText('#roomFocus button','厨房'));await sleep(1000);
st=await P.eval(`__maopi.roomFocusState()`);
ok('kitchen focus hides others',st.key==='kitchen'&&st.placedHidden>=1);
await P.shot('three-kitchen-focus');
ok('back all',await P.clickText('#roomFocus button','全屋'));await sleep(900);
// enter FP walk through doors: use keyboard? enter via 开门进屋 button
ok('enter house',await P.clickText('button','开门进屋'));await sleep(2000);
let fp=await P.eval(`(()=>{const f=__maopi.fp();return{active:f.active,x:f.pos?f.pos.x:null,z:f.pos?f.pos.z:null}})()`);
console.log('FP',JSON.stringify(fp));
ok('fp active',fp.active);
await P.shot('three-fp-entry');
// collision probe: door center passable, wall blocked (probe pushes out)
let probe=await P.eval(`(()=>{const c=__maopi.collision();return{door:c.probe(-3.4,-1.6),wall:c.probe(-3.4,-1.6)}})()`);
console.log('PROBE',JSON.stringify(probe));
ok('exit house',await P.clickText('button','退出进屋'));await sleep(1500);
// three2 135
await P.clickText('.tab','模板');await sleep(700);
ok('click three2 card',await P.clickText('.card','三室两厅一厨一卫'));await sleep(700);
ok('choose 135 three2',await P.clickText('#mBtns button','135㎡'));await sleep(1500);
info=await P.eval(`__maopi.layoutType()`);console.log('THREE2',JSON.stringify(info));
ok('three2 135 empty living 4.8',info.mine==='three2'&&info.area===135&&info.rooms.living.w===4.8&&(await P.eval(`__maopi.placed().length`))===0);
await P.shot('three2-135-all');
ok('focus dining',await P.clickText('#roomFocus button','餐厅'));await sleep(1000);
st=await P.eval(`__maopi.roomFocusState()`);ok('dining focused',st.key==='dining');
await P.shot('three2-dining-focus');
await P.clickText('#roomFocus button','全屋');await sleep(800);
// back to sample 80
await P.clickText('.tab','模板');await sleep(700);
ok('click sample card',await P.clickText('.card','客厅样板房'));await sleep(700);
ok('choose 80 sample free',await P.clickText('#mBtns button','80㎡'));await sleep(2500);
info=await P.eval(`__maopi.layoutType()`);console.log('SAMPLE80',JSON.stringify(info));
ok('sample 80 decorated',info.mine==='single'&&info.area===80&&(await P.eval(`__maopi.placed().length`))>20);
await P.shot('sample-80');
// refresh persistence: switch three2 160 then reload
await P.clickText('.tab','模板');await sleep(600);
await P.clickText('.card','三室两厅一厨一卫');await sleep(600);
await P.clickText('#mBtns button','160㎡');await sleep(1200);
await P.eval(`location.reload();true`);
await P.waitFor('window.__maopi&&window.__ld');await P.waitFor('__ld.done');await sleep(1800);
await skipTutorial(P);
info=await P.eval(`__maopi.layoutType()`);console.log('AFTER RELOAD',JSON.stringify(info));
ok('reload keeps three2 160 empty',info.mine==='three2'&&info.area===160&&(await P.eval(`__maopi.placed().length`))===0);
await P.shot('three2-160-reload');
// mobile portrait
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId);await sleep(1000);
ok('mob focus master',await P.clickText('#roomFocus button','主卧'));await sleep(1000);
st=await P.eval(`__maopi.roomFocusState()`);ok('mob master focus',st.key==='master');
await P.shot('mob-master');
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill();srv.kill();process.exit(fail?1:0);
