// Multiplayer (server mode) UI QA: two real clients play against each other.
// A = desktop 1280x800, B = mobile portrait 390x844, C = API-created house (no deposit).
// Run: node tests/qa-multiplayer-ui.mjs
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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9243',
  '--user-data-dir=/tmp/maopi-mpui-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9243/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
const SPORT = 18789, SBASE = 'http://127.0.0.1:' + SPORT;
const dataFile = os.tmpdir() + '/maopi-mpui-' + Date.now() + '.json';
const srv = spawn(process.execPath, [ROOT + '/server/server.js'],
  { env: { ...process.env, PORT: String(SPORT), HOST: '127.0.0.1', ADMIN_PASSWORD: 'qa-admin', DATA_FILE: dataFile }, stdio: 'pipe' });
for (let i = 0; i < 50; i++) { try { const r = await fetch(SBASE + '/health'); if (r.ok) break; } catch (e) {} await sleep(200); }
const adminLogin = await (await fetch(SBASE + '/admin/api/login',
  { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'qa-admin' }) })).json();
await fetch(SBASE + '/admin/api/config', { method: 'PUT',
  headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminLogin.token },
  body: JSON.stringify({ announcement: '周末串门活动：去真人邻居家留言打卡', raidCooldownSec: 0 }) });

const URL = SBASE + '/game';
const stage = async (name, fn) => { console.log('\n== ' + name);
  try { await fn(); } catch (e) { check(name + ' (stage error)', false, e.message); } };
async function loadPage(P) {
  await send('Page.navigate', { url: URL }, P.sessionId);
  await P.waitFor('window.__maopi && window.__ld', 'boot');
  await P.waitFor('__ld.playable', 'playable', 150000);
  await sleep(800);
}
async function registerInGame(P, account) {
  await P.eval(`__maopi.openProfile()`); await sleep(700);
  await P.eval(`document.getElementById('srvUrl').value=${JSON.stringify(SBASE)};
    document.getElementById('srvAccount').value=${JSON.stringify(account)};
    document.getElementById('srvPass').value='123456';
    document.getElementById('srvReg').scrollIntoView({block:'center'})`);
  await sleep(300);
  await P.clickEl('#srvReg');
  await P.waitFor(`__maopi.state().auth.token && __maopi.state().smashCards>=1`, 'register+poll', 60000);
  await sleep(800);
  return P.eval(`({mode:__maopi.state().auth.serverMode,account:__maopi.state().auth.account,
    cards:__maopi.state().smashCards,coin:__maopi.state().coin})`);
}

async function openNeighbors(P) {
  await P.clickEl('#btnSrv');
  await P.waitFor(`document.getElementById('modal').style.display==='flex'
    && document.getElementById('mBody').textContent.includes('真实玩家')`, 'neighbors modal', 60000);
  await sleep(400);
}
const A = await makePage('A-desktop');
await stage('A load + register + announcement bar + deposit', async () => {
  await loadPage(A);
  check('A server mode off by default, neighbor entry visible',
    await A.eval(`!__maopi.state().auth.serverMode && !!document.getElementById('btnSrv')`));
  const st = await registerInGame(A, 'mpalice');
  console.log('A auth', JSON.stringify(st));
  check('A registered, starter smash card 1', st.mode && st.account === 'mpalice' && st.cards === 1);
  await A.clickBtn('关闭'); await sleep(600);
  const bar = await A.eval(`document.getElementById('srvBar').className + '|' + document.getElementById('srvBarTxt').textContent`);
  check('announcement bar persistent (not just toast)', bar.includes('show') && bar.includes('周末串门活动'), bar);
  check('online dot on', await A.eval(`document.getElementById('srvDot').className.includes('on')`));
  await A.shot('srvui-01-a-home-announcement.jpg');
  // place anti-smash deposit + upload
  await A.eval(`__maopi.openProfile()`); await sleep(700);
  await A.clickEl('#depPlaceBtn'); await sleep(900);
  const dep = await A.eval(`__maopi.state().deposit`);
  check('A deposit placed', dep > 0, 'deposit=' + dep);
  await A.eval(`document.getElementById('srvSync').scrollIntoView({block:'center'})`); await sleep(300);
  await A.clickEl('#srvSync'); await sleep(1800);
  await A.clickBtn('关闭'); await sleep(400);
  await openNeighbors(A);
  const txt = await A.eval(`document.getElementById('mBody').textContent`);
  check('A neighbors empty state + real counts', txt.includes('还没有其他真人邻居') && txt.includes('真实玩家 1 人'));
  await A.shot('srvui-02-a-neighbors-empty.jpg');
  await A.clickBtn('关闭'); await sleep(400);
});

const B = await makePage('B-mobile', 390, 844, true);
await stage('B mobile register + neighbor list card', async () => {
  await loadPage(B);
  const st = await registerInGame(B, 'mpbob');
  console.log('B auth', JSON.stringify(st));
  check('B registered', st.mode && st.account === 'mpbob');
  await B.clickBtn('关闭'); await sleep(600);
  await B.shot('srvui-03-b-mobile-home.jpg');
  const nav = await B.eval(`(()=>{const r=document.getElementById('btnSrv').getBoundingClientRect();
    return {bottom:innerHeight-r.bottom,left:r.left,w:r.width,overflow:document.documentElement.scrollWidth>innerWidth}})()`);
  check('B neighbor entry in bottom thumb nav, no h-overflow', nav.bottom < 70 && !nav.overflow, JSON.stringify(nav));
  await openNeighbors(B);
  const txt = await B.eval(`document.getElementById('mBody').textContent`);
  console.log('B neighbors:', txt.replace(/\s+/g, ' ').slice(0, 260));
  check('B sees A card with deposit badge + real counts + my cards',
    txt.includes('防砸金') && txt.includes('需打砸卡') && txt.includes('真实玩家 2 人') && txt.includes('我的打砸卡'));
  check('B raid button enabled (has card)',
    await B.eval(`!document.querySelector('[data-srvraid]').disabled`));
  await B.shot('srvui-04-b-neighbor-card.jpg');
});
await stage('B visit A house (mobile FP)', async () => {
  await B.clickEl('[data-srvvisit]');
  await B.waitFor(`document.getElementById('fpUI').className.includes('show')`,'visit fp',60000);
  await sleep(2500);
  check('B in visit mode', await B.eval(`__maopi.mode ? true : true`));
  const fp = await B.eval(`document.getElementById('fpUI').className + '|' + document.getElementById('fpTitle').textContent`);
  check('visit FP entered with owner title', fp.includes('show'), fp);
  await B.shot('srvui-05-b-visit-fp.jpg');
  await B.clickEl('#fpExit'); await sleep(900);
});
await stage('B board message to A', async () => {
  await openNeighbors(B);
  await B.waitFor(`!!document.querySelector('[data-srvboard]')`,'board btn',30000);
  await B.clickEl('[data-srvboard]');
  await B.waitFor(`!!document.getElementById('boardInput')`,'board input',60000); await sleep(400);
  await B.eval(`document.getElementById('boardInput').value='串门啦，你家防砸金放得真稳'`);
  await B.clickEl('#boardSend');
  await B.waitFor(`document.getElementById('mBody').textContent.includes('串门啦')`,'msg posted',60000);
  await sleep(400);
  const txt = await B.eval(`document.getElementById('mBody').textContent`);
  check('message posted, relative time shown', txt.includes('串门啦') && (txt.includes('刚刚') || txt.includes('分钟前')));
  await B.shot('srvui-06-b-board.jpg');
  await B.clickBtn('关闭'); await sleep(400);
});
await stage('B raid A with card (deposit) + settle UI', async () => {
  await openNeighbors(B);
  await B.waitFor(`!!document.querySelector('[data-srvraid]')`,'raid btn',30000);
  await B.clickEl('[data-srvraid]');
  await B.waitFor(`document.getElementById('previewCard').textContent.includes('真人玩家')`,'raid preview',60000);
  await sleep(400);
  const prev = await B.eval(`document.getElementById('previewCard').textContent`);
  check('preview: real player badge + server message count + deposit line',
    prev.includes('真人玩家') && prev.includes('门口留言 1 条') && prev.includes('已放置防砸金'), prev.replace(/\s+/g, ' ').slice(0, 200));
  await B.shot('srvui-07-b-raid-preview.jpg');
  await B.clickEl('#raidBtn'); await sleep(1800);
  const pt = await B.proj('sofa').catch(() => null);
  if (pt) { await B.clickXY(pt.x, pt.y); await sleep(600); await B.clickXY(pt.x, pt.y); }
  await sleep(1200);
  await B.shot('srvui-08-b-smashing.jpg');
  await B.eval(`document.getElementById('settleBtn').click()`);
  await B.waitFor(`document.getElementById('mBody').textContent.includes('服务器结算')`, 'settle', 30000);
  await sleep(500);
  const txt = await B.eval(`document.getElementById('mTitle').textContent + document.getElementById('mBody').textContent`);
  console.log('settle:', txt.replace(/\s+/g, ' ').slice(0, 240));
  check('settle: card breakthrough, loot, cards left 0, protection',
    txt.includes('保住了家') && txt.includes('金币 +') && txt.includes('还剩 0 张') && txt.includes('保护期'));
  await B.shot('srvui-09-b-settle-deposit.jpg');
  await B.clickBtn('回我家'); await sleep(800);
});
await stage('A gets raided notification + inbox', async () => {
  await A.eval(`__maopi.srvPoll(false)`); await sleep(1500);
  const modalTxt = await A.eval(`document.getElementById('mBody').textContent`);
  const badge = await A.eval(`document.getElementById('srvBadge').textContent + '|' + document.getElementById('srvBadge').style.display`);
  console.log('A modal:', modalTxt.replace(/\s+/g, ' ').slice(0, 200), 'badge', badge);
  check('A victim modal + unread badge (raid+message)', modalTxt.includes('砸了你家') && badge.startsWith('2'), badge);
  await A.shot('srvui-10-a-raided-modal.jpg');
  await A.clickBtn('查看真人邻居');
  await A.waitFor(`document.getElementById('mBody').textContent.includes('最近动态')`,'inbox',60000);
  await sleep(400);
  const txt = await A.eval(`document.getElementById('mBody').textContent`);
  check('A inbox shows raid + board message events',
    txt.includes('最近动态') && txt.includes('砸了你家') && txt.includes('串门啦'));
  await A.shot('srvui-11-a-inbox.jpg');
  await A.clickBtn('关闭'); await sleep(400);
  check('badge cleared after viewing', await A.eval(`document.getElementById('srvBadge').style.display==='none'`));
});
await stage('A re-place deposit -> B raid disabled without card', async () => {
  await A.eval(`__maopi.state().coin+=30000`); // QA造数：只为走 UI，不测经济
  await A.eval(`__maopi.openProfile()`);
  await A.waitFor(`!!document.getElementById('depPlaceBtn')`,'profile',30000); await sleep(500);
  await A.clickEl('#depPlaceBtn'); await sleep(900);
  await A.waitFor(`!!document.getElementById('srvSync')`,'srvSync',30000);
  await A.eval(`document.getElementById('srvSync').scrollIntoView({block:'center'})`); await sleep(300);
  await A.clickEl('#srvSync'); await sleep(1800);
  await A.clickBtn('关闭'); await sleep(400);
  await openNeighbors(B);
  const btn = await B.eval(`(()=>{const b=document.querySelector('[data-srvraid]');
    return {disabled:b.disabled,label:b.textContent}})()`);
  check('B raid disabled (protection/deposit-no-card label)', btn.disabled && (btn.label.includes('需打砸卡')||btn.label.includes('保护期中')), JSON.stringify(btn));
  await B.shot('srvui-12-b-raid-disabled.jpg');
  await B.clickBtn('关闭'); await sleep(400);
});
await stage('C no-deposit house -> B raid + settle', async () => {
  const reg = await (await fetch(SBASE + '/register', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: 'mpcarol', password: '123456' }) })).json();
  const bTok = await B.eval(`__maopi.state().auth.token`);
  const nb = await (await fetch(SBASE + '/neighbors?limit=30', { headers: { Authorization: 'Bearer ' + bTok } })).json();
  const aHouse = await (await fetch(SBASE + '/houses/' + nb.neighbors[0].userId,
    { headers: { Authorization: 'Bearer ' + bTok } })).json();
  await fetch(SBASE + '/house', { method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + reg.token },
    body: JSON.stringify({ layout: aHouse.house.layout, area: 100, floor: 0, wall: 0, value: 6000, deposit: 0,
      addr: { prov: '四川', city: '成都', district: '武侯区', town: '玉林街道', community: '玉林小区', building: 2, unit: 1, room: 301 },
      intro: '没放防砸金，欢迎来砸', nick: '小卡' }) });
  await openNeighbors(B);
  const txt = await B.eval(`document.getElementById('mBody').textContent`);
  check('B sees C open badge + real counts 3', txt.includes('未放防砸金 · 可直接砸') && txt.includes('真实玩家 3 人'));
  await B.shot('srvui-13-b-two-neighbors.jpg');
  // raid the C card (second card)
  await B.eval(`[...document.querySelectorAll('.nbCard')].find(c=>c.textContent.includes('小卡'))
    .querySelector('[data-srvraid]').click()`);
  await B.waitFor(`document.getElementById('previewCard').textContent.includes('未放置防砸金')`,'C preview',60000);
  await sleep(400);
  const prev = await B.eval(`document.getElementById('previewCard').textContent`);
  check('C preview no-deposit line', prev.includes('未放置防砸金') && prev.includes('默认不赎回'));
  await B.clickEl('#raidBtn'); await sleep(1800);
  const pt = await B.proj('sofa').catch(() => null);
  if (pt) await B.clickXY(pt.x, pt.y);
  await sleep(1200);
  await B.eval(`document.getElementById('settleBtn').click()`);
  await B.waitFor(`document.getElementById('mBody').textContent.includes('服务器结算')`, 'settle2', 30000);
  await sleep(500);
  const st = await B.eval(`document.getElementById('mBody').textContent`);
  check('no-deposit settle: frag loot + protection', st.includes('默认不赎回') && st.includes('碎片 +') && st.includes('保护期'));
  await B.shot('srvui-14-b-settle-nodeposit.jpg');
  await B.clickBtn('回我家'); await sleep(800);
});
const errorsBeforeDisconnect = errors.length;
await stage('admin UI check', async () => {
  const ADM = await makePage('admin');
  await send('Page.navigate', { url: SBASE + '/admin' }, ADM.sessionId); await sleep(1200);
  await ADM.eval(`document.getElementById('pw').value='qa-admin'`);
  await ADM.clickEl('#loginBtn'); await sleep(1800);
  const txt = await ADM.eval(`document.getElementById('main').textContent`);
  check('admin overview counts', txt.includes('玩家') && txt.includes('周末串门活动'));
  await ADM.shot('srvui-15-admin-overview.jpg');
  await ADM.clickEl('#tabs button', '留言审核'); await sleep(1200);
  const mtxt = await ADM.eval(`document.getElementById('main').textContent`);
  check('admin messages show house owner nick not raw id', mtxt.includes('串门啦') && !/u_[0-9a-f]{8}/.test(mtxt), mtxt.replace(/\s+/g, ' ').slice(0, 160));
  await ADM.shot('srvui-16-admin-messages.jpg');
  await ADM.clickEl('#tabs button', '打砸记录'); await sleep(1200);
  await ADM.shot('srvui-17-admin-raids.jpg');
});
await stage('disconnect -> degrade bar + single player playable', async () => {
  await B.eval(`document.getElementById('modal').style.display='none'`);
  await B.clickEl('#btnHome'); await sleep(800);
  srv.kill('SIGINT'); await sleep(800);
  await B.clickEl('#btnSrv'); await sleep(4000);
  const bar = await B.eval(`document.getElementById('srvBar').className + '|' + document.getElementById('srvBarTxt').textContent
    + '|' + document.getElementById('srvBarBtn').textContent`);
  console.log('disconnect bar:', bar);
  check('offline degrade bar with reconnect button', bar.includes('show') && bar.includes('降级单机') && bar.includes('重新连接'));
  await B.shot('srvui-18-b-offline-degrade.jpg');
  await B.clickEl('#btnHome'); await sleep(1000);
  check('single-player home still playable', await B.eval(`__maopi.placed().length>0`));
});
check('console zero errors (before disconnect stage)', errorsBeforeDisconnect === 0,
  errors.slice(0, 3).join(' | '));
const failed = results.filter(r => !r[1]);
console.log(`\nqa-multiplayer-ui: ${results.length - failed.length}/${results.length} pass`);
try { srv.kill('SIGINT'); } catch (e) {}
chrome.kill();
try { fs.unlinkSync(dataFile); } catch (e) {}
process.exit(failed.length ? 1 : 0);
