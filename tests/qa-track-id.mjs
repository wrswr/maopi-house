// Permanent-ID lock/track QA: A searches B by nick + permanent ID in bounty, locks B;
// B renames + moves -> A gets realtime popup; A offline, B moves again -> popup on return.
// Run: node tests/qa-track-id.mjs (spawns own server on 18795)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra = '') => { results.push([name, !!cond]);
  console.log(cond ? 'PASS' : 'FAIL', name, extra); };

const SPORT = 18795, SBASE = 'http://127.0.0.1:' + SPORT;
const srv = spawn(process.execPath, [ROOT + '/server/server.js'],
  { env: { ...process.env, PORT: String(SPORT), HOST: '127.0.0.1', ADMIN_PASSWORD: 'qa-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-track-' + Date.now() + '.json') }, stdio: 'pipe' });
for (let i = 0; i < 60; i++) { try { const r = await fetch(SBASE + '/health'); if (r.ok) break; } catch (e) {} await sleep(250); }

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9245',
  '--user-data-dir=/tmp/maopi-track-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:9245/json/version');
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

let A = await makePage('A-desktop');
const B = await makePage('B-mobile', 390, 844, true);
let aInfo, bInfo;
await stage('A/B register, server issues permanent IDs', async () => {
  aInfo = await registerInGame(A, 'trackalice');
  bInfo = await registerInGame(B, 'trackbob');
  console.log('A', aInfo, 'B', bInfo);
  check('A permanent ID MH+8 digits', /^MH\d{8}$/.test(aInfo.publicId), aInfo.publicId);
  check('B permanent ID MH+8 digits, different', /^MH\d{8}$/.test(bInfo.publicId) && bInfo.publicId !== aInfo.publicId, bInfo.publicId);
  // B profile shows own permanent ID (profile modal still open after register)
  const shown = await B.eval(`document.getElementById('myPublicId')?.textContent`);
  check('B profile shows permanent ID', shown === bInfo.publicId, shown);
  await B.shot('track-b-profile-id.jpg');
  await A.clickBtn('关闭'); await B.clickBtn('关闭'); await sleep(500);
});
await stage('A bounty search by nick + by permanent ID, lock B', async () => {
  await A.clickEl('#btnExplore'); await sleep(900);
  await A.clickEl('[data-explore-tab="pbounty"]'); await sleep(500);
  await A.clickEl('#pbountyBtn');
  await A.waitFor(`!!document.getElementById('pbSearchQ')`, 'bounty search box', 30000);
  await sleep(700);
  await A.eval(`document.getElementById('pbSearchQ').value=${JSON.stringify(bInfo.nick)}`);
  await A.clickEl('#pbSearchBtn');
  await A.waitFor(`document.getElementById('pbSearchRes').textContent.includes(${JSON.stringify(bInfo.publicId)})`, 'nick search hit', 30000);
  check('search by nickname finds B + permanent ID', true);
  await A.eval(`document.getElementById('pbSearchQ').value=${JSON.stringify(bInfo.publicId.toLowerCase())}`);
  await A.clickEl('#pbSearchBtn');
  await A.waitFor(`document.querySelector('#pbSearchRes [data-track-toggle]') && document.getElementById('pbSearchRes').textContent.includes('锁定追踪')`, 'id search hit', 30000);
  check('search by permanent ID (lowercase) finds B', true);
  await A.shot('track-a-search.jpg');
  await A.clickEl('#pbSearchRes [data-track-toggle]');
  await A.waitFor(`document.getElementById('pbTrackList').textContent.includes(${JSON.stringify(bInfo.publicId)})`, 'track list has B', 30000);
  check('locked B, tracked list shows current nick/addr', await A.eval(
    `document.getElementById('pbTrackList').textContent.includes(${JSON.stringify(bInfo.nick)})`));
  await A.shot('track-a-locked.jpg');
  await A.clickBtn('关闭'); await sleep(600);
  check('A bounty modal closed (popup can show)', await A.eval(
    `document.getElementById('modal').style.display!=='flex'`));
});
await stage('B renames -> A realtime popup', async () => {
  await B.clickEl('#btnProfile'); await sleep(700);
  await B.clickEl('[data-proftab="look"]'); await sleep(400);
  await B.eval(`document.getElementById('nickInput').value='追踪小明'`);
  await B.clickBtn('保存昵称头像'); await sleep(500);
  check('B nick saved locally', (await B.eval(`__maopi.state().profile.nick`)) === '追踪小明');
  console.log('A track state before rename wait', await A.eval(`JSON.stringify(__maopi.track())`));
  await A.waitFor(`document.getElementById('modal').style.display==='flex'
    && document.getElementById('mTitle').textContent.includes('改名')`, 'A rename popup', 30000);
  const body = await A.eval(`document.getElementById('mBody').textContent`);
  check('A popup: old->new nick + same permanent ID',
    body.includes(bInfo.nick) && body.includes('追踪小明') && body.includes(bInfo.publicId), body.replace(/\s+/g, ' ').slice(0, 200));
  await A.shot('track-a-rename-popup.jpg');
  await A.clickBtn('知道了'); await sleep(500);
  await B.clickBtn('关闭'); await sleep(400);
});
async function bMove(community) {
  if (!(await B.eval(`document.getElementById('modal').style.display==='flex'
      && document.getElementById('mTitle').textContent.includes('档案')`))) {
    await B.clickEl('#btnProfile'); await sleep(700); }
  await B.clickEl('[data-proftab="overview"]'); await sleep(500);
  if (!(await B.eval(`document.getElementById('profMoveBtn')?.offsetParent!==null`))) {
    await B.clickEl('[data-proftab="overview"]'); await sleep(600); }
  await B.waitFor(`document.getElementById('profMoveBtn')?.offsetParent!==null`, 'move btn visible', 30000);
  await B.clickEl('#profMoveBtn'); await sleep(700);
  await B.eval(`(()=>{const sel=document.getElementById('afCommSel');sel.value='__custom';
    sel.dispatchEvent(new Event('change'));
    document.getElementById('afComm').value=${JSON.stringify(community)};
    document.getElementById('afComm').dispatchEvent(new Event('input'))})()`);
  await sleep(300);
  await B.clickBtn('保存地址'); await sleep(600);
  await B.clickBtn('确认搬家'); await sleep(800);
  await B.waitFor(`__maopi.state().addr.community===${JSON.stringify(community)}`, 'B moved', 30000)
    .catch(async e => { console.log('B addr after move attempt',
      await B.eval(`JSON.stringify(__maopi.state().addr)`),
      await B.eval(`document.getElementById('mTitle').textContent`)); throw e; });
  console.log('B moved to', await B.eval(`__maopi.addrStr()`));
}
await stage('B moves -> A realtime popup with new address', async () => {
  await bMove('追踪新苑');
  await A.waitFor(`document.getElementById('modal').style.display==='flex'
    && document.getElementById('mTitle').textContent.includes('搬家')`, 'A move popup', 120000);
  const body = await A.eval(`document.getElementById('mBody').textContent`);
  check('A popup: new community + permanent ID unchanged',
    body.includes('追踪新苑') && body.includes(bInfo.publicId), body.replace(/\s+/g, ' ').slice(0, 200));
  await A.shot('track-a-move-popup.jpg');
  await A.clickBtn('知道了'); await sleep(500);
});
await stage('A offline, B moves again -> popup on return', async () => {
  const ctx = A.browserContextId;
  await send('Target.closeTarget', { targetId: A.targetId });
  await sleep(800);
  await bMove('追踪二苑');
  await sleep(2500); // let B house sync reach server while A is gone
  A = await makePage('A-return', 1280, 800, false, ctx);
  await A.waitFor(`document.getElementById('modal').style.display==='flex'
    && document.getElementById('mTitle').textContent.includes('搬家')`, 'A offline popup on return', 60000);
  const body = await A.eval(`document.getElementById('mBody').textContent`);
  check('offline move delivered on return, ID still same',
    body.includes('追踪二苑') && body.includes(bInfo.publicId), body.replace(/\s+/g, ' ').slice(0, 200));
  check('A own permanent ID unchanged after reload',
    (await A.eval(`__maopi.track().publicId`)) === aInfo.publicId);
  await A.shot('track-a-offline-popup.jpg');
  await A.clickBtn('知道了'); await sleep(400);
});
check('console zero errors', errors.length === 0, errors.slice(0, 5).join(' | '));
const pass = results.filter(r => r[1]).length;
console.log(`\nqa-track-id: ${pass}/${results.length} pass`);
try { srv.kill('SIGINT'); } catch (e) {}
try { chrome.kill(); } catch (e) {}
process.exit(pass === results.length ? 0 : 1);
