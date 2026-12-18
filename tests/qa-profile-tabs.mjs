// Profile tabs QA: 概览/装扮/服务器/存档 Tab switching, draft preservation, per-tab functions.
// Run: node tests/qa-profile-tabs.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra = '') => { results.push([name, !!cond]);
  console.log(cond ? 'PASS' : 'FAIL', name, extra); };

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9251',
  '--user-data-dir=/tmp/maopi-proftab-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9251/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
  await sleep(250);
}
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map(); const errors = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
  else if (m.method === 'Network.loadingFailed')
    errors.push('netfail ' + (m.params.errorText||'') + ' ' + (m.params.type||''));
  else if (m.method === 'Network.responseReceived' && m.params.response.status >= 400)
    errors.push('http ' + m.params.response.status + ' ' + m.params.response.url);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
    errors.push('log: ' + m.params.entry.text);
};
function send(method, params = {}, sessionId) {
  return new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params, sessionId })); });
}
async function makePage(label, w = 1280, h = 800, mobile = false) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { label, sessionId,
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(label + ' eval: ' +
        (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 140));
      return r.result.value;
    },
    async waitFor(expr, what, timeout = 90000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        try { if (await page.eval(expr)) return; } catch (e) {}
        await sleep(400);
      }
      throw new Error(label + ' timeout: ' + what);
    },
    async shot(name) {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }, sessionId);
      fs.writeFileSync(SHOT + '/' + name, Buffer.from(r.data, 'base64')); console.log('shot', name);
    },
    async mouse(type, x, y, btn = 0) {
      await send('Input.dispatchMouseEvent',
        { type, x, y, button: 'left', buttons: btn, clickCount: 1, pointerType: mobile ? 'touch' : 'mouse' }, sessionId);
    },
    async clickXY(x, y) { await page.mouse('mousePressed', x, y, 1); await sleep(60);
      await page.mouse('mouseReleased', x, y, 0); await sleep(350); },
    async clickEl(sel, text = '') {
      const pt = await page.eval(`(()=>{const els=[...document.querySelectorAll(${JSON.stringify(sel)})]
        .filter(e=>e.offsetParent!==null||e.getClientRects().length);
        const e=${text ? `els.find(x=>x.textContent.includes(${JSON.stringify(text)}))` : 'els[0]'};
        if(!e)return null;const r0=e.getBoundingClientRect();if(r0.top<0||r0.bottom>innerHeight)e.scrollIntoView({block:'center'});
        const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,t:e.textContent.trim().slice(0,40)}})()`);
      if (!pt) throw new Error(label + ' not found: ' + sel + ' ' + text);
      await page.clickXY(pt.x, pt.y); return pt.t;
    },
    async clickBtn(text) { return page.clickEl('#mBtns button', text); },
    async proj(id) {
      return page.eval(`(()=>{const os=__maopi.placed().filter(o=>o.userData.id===${JSON.stringify(id)});
        const o=os[os.length-1];if(!o)return null;
        const v=o.position.clone();v.y+=0.35;v.project(__maopi.camera);
        const r=__maopi.renderer.domElement.getBoundingClientRect();
        return{x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}})()`);
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Log.enable', {}, sessionId);
  await send('Network.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride',
    { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
  return page;
}

// ---- server under test ----
const SPORT = 18797, SBASE = 'http://127.0.0.1:' + SPORT;
const dataFile = os.tmpdir() + '/maopi-proftab-' + Date.now() + '.json';
const srv = spawn(process.execPath, [ROOT + '/server/server.js'],
  { env: { ...process.env, PORT: String(SPORT), HOST: '127.0.0.1', ADMIN_PASSWORD: 'qa-admin', DATA_FILE: dataFile }, stdio: 'pipe' });
for (let i = 0; i < 50; i++) { try { const r = await fetch(SBASE + '/health'); if (r.ok) break; } catch (e) {} await sleep(200); }
const URL = SBASE + '/game';
const stage = async (name, fn) => { console.log('\n== ' + name);
  try { await fn(); } catch (e) { check(name + ' (stage error)', false, e.message); } };
async function loadPage(P) {
  await send('Page.navigate', { url: URL }, P.sessionId);
  await P.waitFor('window.__maopi && window.__ld', 'boot');
  await P.waitFor('__ld.playable', 'playable', 150000);
  await P.waitFor('__ld.done', 'loading done (no loader pill over modal)', 150000);
  await sleep(800);
}

const tabOn = P => P.eval(`document.querySelector('.profTab.on')?.dataset.proftab`);
const paneOn = P => P.eval(`document.querySelector('.profPane.on')?.dataset.pane`);
const boxFit = P => P.eval(`(()=>{const b=document.querySelector('#modal .box');
  const pane=document.querySelector('.profPane.on');
  return{boxScroll:b.scrollHeight-b.clientHeight,paneScroll:pane.scrollHeight-pane.clientHeight,
   boxH:b.clientHeight,vh:innerHeight,overflow:getComputedStyle(b).overflowY}})()`);
async function clickTab(P, id) { await P.clickEl(`[data-proftab="${id}"]`); await sleep(350); }

const A = await makePage('A-desktop');
await stage('desktop: open profile via header button, overview tab', async () => {
  await loadPage(A);
  await A.clickEl('#btnProfile'); await sleep(600);
  check('profile modal open', await A.eval(`document.getElementById('modal').style.display==='flex'`));
  check('4 tabs', await A.eval(`document.querySelectorAll('.profTab').length===4`));
  check('overview default on', (await tabOn(A)) === 'overview' && (await paneOn(A)) === 'overview');
  const fit = await boxFit(A); console.log('fit overview', JSON.stringify(fit));
  check('whole box does not scroll', fit.boxScroll <= 1, JSON.stringify(fit));
  check('overview fits one screen (pane no scroll)', fit.paneScroll <= 1, JSON.stringify(fit));
  await A.shot('profile-tab-desktop-overview.jpg');
});
await stage('desktop: look tab, draft nick/avatar, switch away and back', async () => {
  await clickTab(A, 'look');
  check('look pane on', (await paneOn(A)) === 'look');
  const fit = await boxFit(A); console.log('fit look', JSON.stringify(fit));
  check('look fits one screen (pane no scroll)', fit.paneScroll <= 1, JSON.stringify(fit));
  await A.shot('profile-tab-desktop-look.jpg');
  await A.eval(`document.getElementById('nickInput').value='草稿昵称'`);
  await A.clickEl('[data-av="3"]'); await sleep(200);
  await clickTab(A, 'server');
  check('server pane on', (await paneOn(A)) === 'server');
  const fit2 = await boxFit(A); console.log('fit server', JSON.stringify(fit2));
  check('server fits one screen (pane no scroll)', fit2.paneScroll <= 1, JSON.stringify(fit2));
  await A.shot('profile-tab-desktop-server.jpg');
  await A.eval(`document.getElementById('srvAccount').value='tabuser1';
    document.getElementById('srvPass').value='123456'`);
  await clickTab(A, 'save');
  check('save pane on', (await paneOn(A)) === 'save');
  const fit3 = await boxFit(A); console.log('fit save', JSON.stringify(fit3));
  check('save fits one screen (pane no scroll)', fit3.paneScroll <= 1, JSON.stringify(fit3));
  await A.shot('profile-tab-desktop-save.jpg');
  await clickTab(A, 'look');
  check('nick draft preserved across tabs',
    await A.eval(`document.getElementById('nickInput').value==='草稿昵称'`));
  check('avatar draft preserved across tabs',
    await A.eval(`document.querySelector('.avatarPick.on').dataset.av==='3'`));
  await clickTab(A, 'server');
  check('server account draft preserved across tabs',
    await A.eval(`document.getElementById('srvAccount').value==='tabuser1' &&
      document.getElementById('srvPass').value==='123456'`));
});
await stage('desktop: look color keeps tab + nick draft, then save nick', async () => {
  await clickTab(A, 'look');
  await A.clickEl('[data-look="hair"][data-color="#b56a8a"]'); await sleep(600);
  check('hair color applied', await A.eval(`__maopi.state().look.hair==='#b56a8a'`));
  check('still on look tab after color refresh', (await tabOn(A)) === 'look');
  check('nick draft preserved after color refresh',
    await A.eval(`document.getElementById('nickInput').value==='草稿昵称'`));
  await A.clickBtn('保存昵称头像'); await sleep(600);
  check('nick saved', await A.eval(`__maopi.state().profile.nick==='草稿昵称' &&
    __maopi.state().profile.avatar===3`));
  check('profile reopened after save, header updated',
    await A.eval(`document.getElementById('modal').style.display==='flex' &&
      document.querySelector('.profHead').textContent.includes('草稿昵称')`));
});
await stage('desktop: overview deposit place/withdraw + move form', async () => {
  await clickTab(A, 'overview');
  await A.clickEl('#depPlaceBtn'); await sleep(600);
  check('deposit placed', await A.eval(`__maopi.state().deposit>0`));
  check('still on overview after deposit', (await tabOn(A)) === 'overview');
  await A.clickEl('#depWithdrawBtn'); await sleep(600);
  check('deposit withdrawn', await A.eval(`__maopi.state().deposit===0`));
  await A.clickEl('#profMoveBtn'); await sleep(700);
  check('move address form opens',
    await A.eval(`document.getElementById('mTitle').textContent.includes('地址') ||
      !!document.getElementById('afProv')`));
  await A.clickBtn('取消'); await sleep(400);
});
await stage('desktop: save tab signin + save code entries', async () => {
  await A.eval(`__maopi.openProfile('save')`); await sleep(600);
  check('openProfile(save) lands on save tab', (await tabOn(A)) === 'save');
  await A.clickEl('#profSigninBtn'); await sleep(600);
  check('signin modal opens', await A.eval(
    `document.getElementById('mTitle').textContent.includes('签到')`));
  await A.eval(`document.querySelectorAll('#mBtns button').forEach(b=>{
    if(b.textContent.includes('关闭')||b.textContent.includes('明天'))b.click()})`); await sleep(400);
  await A.eval(`__maopi.openProfile('save')`); await sleep(600);
  await A.clickEl('#profSaveCodeBtn'); await sleep(600);
  check('save code modal opens with code', await A.eval(
    `document.getElementById('mTitle').textContent.includes('存档码') &&
     document.getElementById('codeOut').value.startsWith('MAOPI1.')`));
  await A.clickBtn('关闭'); await sleep(400);
});
await stage('desktop: server tab register real account', async () => {
  await A.eval(`__maopi.openProfile('server')`); await sleep(600);
  check('openProfile(server) lands on server tab', (await tabOn(A)) === 'server');
  await A.eval(`document.getElementById('srvAccount').value='tabuser1';
    document.getElementById('srvPass').value='123456'`);
  await A.clickEl('#srvReg');
  await A.waitFor(`__maopi.state().auth.token`, 'register', 60000);
  await sleep(900);
  check('registered + server mode on', await A.eval(
    `!!__maopi.state().auth.token && __maopi.state().auth.serverMode===true`));
  check('still on server tab after register', (await tabOn(A)) === 'server');
  await A.shot('profile-tab-desktop-server-registered.jpg');
  await A.clickBtn('关闭'); await sleep(400);
});

const B = await makePage('B-mobile', 390, 844, true);
await stage('mobile portrait: each tab fits, screenshots', async () => {
  await loadPage(B);
  await B.clickEl('#btnProfile'); await sleep(700);
  for (const [id, name] of [['overview', 'overview'], ['look', 'look'],
      ['server', 'server'], ['save', 'save']]) {
    await clickTab(B, id);
    check('mobile ' + id + ' pane on', (await paneOn(B)) === id);
    const fit = await boxFit(B); console.log('mobile fit', id, JSON.stringify(fit));
    check('mobile ' + id + ' whole box does not scroll', fit.boxScroll <= 1, JSON.stringify(fit));
    check('mobile ' + id + ' fits one screen (pane no scroll)', fit.paneScroll <= 1, JSON.stringify(fit));
    await B.shot('profile-tab-mobile-' + name + '.jpg');
  }
  await clickTab(B, 'look');
  await B.eval(`document.getElementById('nickInput').value='手机草稿'`);
  await clickTab(B, 'overview'); await clickTab(B, 'look');
  check('mobile nick draft preserved',
    await B.eval(`document.getElementById('nickInput').value==='手机草稿'`));
  await B.clickBtn('关闭'); await sleep(400);
});
const C = await makePage('C-landscape', 844, 390, true);
await stage('mobile landscape: tabs usable, only pane scrolls', async () => {
  await loadPage(C);
  await C.clickEl('#btnProfile'); await sleep(700);
  for (const id of ['overview', 'look', 'server', 'save']) {
    await clickTab(C, id);
    const fit = await boxFit(C); console.log('landscape fit', id, JSON.stringify(fit));
    check('landscape ' + id + ' pane on + box fixed', (await paneOn(C)) === id && fit.boxScroll <= 1,
      JSON.stringify(fit));
  }
  await clickTab(C, 'look'); await sleep(300);
  await C.shot('profile-tab-landscape-look.jpg');
  await C.clickBtn('关闭'); await sleep(400);
});
console.log('\nconsole/page errors:', errors.length ? errors.slice(0, 8) : 'none');
const realErrors = errors.filter(e => !e.includes('ERR_ABORTED'));
check('console zero errors', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
const pass = results.filter(r => r[1]).length;
console.log(`\nqa-profile-tabs: ${pass}/${results.length} pass`);
srv.kill('SIGINT'); chrome.kill('SIGKILL');
try { fs.unlinkSync(dataFile); } catch (e) {}
process.exit(pass === results.length ? 0 : 1);
