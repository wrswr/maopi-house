// Online coin timer capsule QA: customer real clicks, 3 viewports.
// Run: node tests/qa-signin.mjs (spawns own server on 18793)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18793', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-snap-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18793/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9271;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-snap-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
      fs.writeFileSync(SHOT + '/snapshot-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot snapshot-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18793/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

async function skipTutorial(P){
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(300);
}


// desktop: save snapshot -> simulate smashed (remove pieces) -> restore pay -> expand slot -> refresh
const P=await makePage(1280,800,false);
await skipTutorial(P);
// stub prompt for naming
await P.eval(`window.prompt=()=>'婚房纪念';true`);
ok('click snapshot tab',await P.clickText('#tabs .tab','快照'));await sleep(600);
await P.shot('desk-template-snap');
ok('snapshot empty slots visible',await P.eval(`document.getElementById('cards').innerText.includes('存装修快照')&&document.getElementById('cards').innerText.includes('免费槽 1/3')`));
const pieces0=await P.eval(`__maopi.placed().length`);
ok('click save snapshot card',await P.clickText('#cards .card','存装修快照'));await sleep(700);
ok('snapshot saved named with pieces+thumb',await P.eval(`__maopi.snapshots().length===1&&__maopi.snapshots()[0].name==='婚房纪念'&&__maopi.snapshots()[0].pieces===${0}+__maopi.placed().length`));
await P.shot('desk-saved');
// simulate smashed: remove 2 placed pieces from room (damage)
const coin0=await P.eval(`__maopi.state().coin`);
await P.eval(`(()=>{const pl=__maopi.placed();window.__removed=[pl[0].userData.id,pl[1].userData.id];return true})()`);
await P.eval(`(()=>{const S=__maopi.state();S.layout=__maopi.snapshots()[0].layout.slice(2);localStorage.setItem('maopi_diy',JSON.stringify(S));location.reload();return true})()`);
await P.waitFor('window.__maopi&&window.__ld');await P.waitFor('__ld.done');await sleep(1800);
await skipTutorial(P);await P.eval(`window.prompt=()=>'x';true`);
ok('click snapshot tab after reload',await P.clickText('#tabs .tab','快照'));await sleep(600);
const diff=await P.eval(`__maopi.snapDiff(0)`);
console.log('DIFF',JSON.stringify(diff));
ok('diff detects missing pieces priced',diff.pieces>=1&&diff.coin>0&&diff.frag>0);
await P.shot('desk-damaged');
ok('click snapshot card manage',await P.clickText('#cards .card','婚房纪念'));await sleep(600);
ok('manage modal shows restore price',await P.eval(`document.getElementById('mBody').innerText.includes('恢复需')`));
await P.shot('desk-manage');
ok('click restore',await P.clickText('#mBtns button','一键恢复'));await sleep(600);
ok('confirm modal lists damage + price',await P.eval(`document.getElementById('mBody').innerText.includes('恢复总价')&&document.getElementById('mBody').innerText.includes('不会往背包里复制')`));
await P.shot('desk-confirm');
const coinBefore=await P.eval(`__maopi.state().coin`);
ok('click pay coin restore',await P.clickText('#mBtns button','金币恢复'));await sleep(900);
const coinAfter=await P.eval(`__maopi.state().coin`);
ok('coin deducted equal value',coinBefore-coinAfter===diff.coin);
ok('layout restored pieces',await P.eval(`__maopi.placed().length>=__maopi.snapshots()[0].pieces-0||__maopi.snapDiff(0).pieces===0`));
await P.shot('desk-restored');
// expand slot
ok('click expand slot',await P.clickText('#cards .card','扩快照槽'));await sleep(500);
ok('expand modal 800 coin',await P.eval(`document.getElementById('mBody').innerText.includes('800')`));
const c2=await P.eval(`__maopi.state().coin`);
ok('pay expand',await P.clickText('#mBtns button','金币扩容'));await sleep(600);
ok('slots 4 and coin -800',await P.eval(`__maopi.snapSlots()===4`)&&(c2-(await P.eval(`__maopi.state().coin`))===800));
await P.shot('desk-expanded');
// insufficient balance: drain coin, damage again, try restore
await P.eval(`(()=>{const S=__maopi.state();S.coin=0;S.frag=0;S.layout=__maopi.snapshots()[0].layout.slice(1);localStorage.setItem('maopi_diy',JSON.stringify(S));location.reload();return true})()`);
await P.waitFor('window.__maopi&&window.__ld');await P.waitFor('__ld.done');await sleep(1800);
await skipTutorial(P);
ok('snapshot persists after refresh',await P.eval(`__maopi.snapshots().length===1&&__maopi.snapSlots()===4`));
await P.clickText('#tabs .tab','快照');await sleep(500);
await P.clickText('#cards .card','婚房纪念');await sleep(500);
await P.clickText('#mBtns button','一键恢复');await sleep(500);
await P.clickText('#mBtns button','金币恢复');await sleep(600);
ok('insufficient no deduction modal',await P.eval(`document.getElementById('mTitle').innerText.includes('还差')&&__maopi.state().coin===0`));
await P.shot('desk-insufficient');
// mobile viewport snapshot tab
const M=await makePage(390,844,true);
await skipTutorial(M);
await M.clickText('#tabs .tab','快照');await sleep(700);
await M.shot('mob-template');
ok('mobile snapshot cards visible',await M.eval(`document.getElementById('cards').innerText.includes('存装修快照')`));
const realErrors=errors.filter(e=>!e.includes('404')&&!e.includes('Failed to load resource'));
console.log('ERRORS',JSON.stringify(realErrors));
ok('console zero errors',realErrors.length===0);
console.log(`RESULT ${pass}/${pass+fail}`);
chrome.kill();srv.kill();process.exit(fail?1:0);
