// Move-near-friend + admin divisions QA: A desktop, B mobile, B moves next to A.
// Run: node tests/qa-move-near-friend.mjs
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
  '--user-data-dir=/tmp/maopi-move-profile', '--no-sandbox', '--disable-gpu',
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
const SPORT = 18791, SBASE = 'http://127.0.0.1:' + SPORT;
const dataFile = os.tmpdir() + '/maopi-move-' + Date.now() + '.json';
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
let aAddr=null;
await stage('A register (Guangdong default)', async () => {
  await loadPage(A);
  const st = await registerInGame(A, 'movealice');
  check('A registered', st.mode && st.account === 'movealice');
  await A.clickBtn('关闭'); await sleep(500);
  aAddr = await A.eval(`({...__maopi.state().addr})`);
  console.log('A addr', JSON.stringify(aAddr));
});
const B = await makePage('B-mobile', 390, 844, true);
await stage('B register from Sichuan, sees A card with move button', async () => {
  await loadPage(B);
  await B.eval(`__maopi.state().addr={prov:'四川',city:'成都',district:'锦江区',town:'春熙路街道',community:'海棠苑',building:2,unit:1,room:301};__maopi.state().myProv='四川'`);
  const st = await registerInGame(B, 'movebob');
  check('B registered', st.mode && st.account === 'movebob');
  await B.clickBtn('关闭'); await sleep(500);
  await openNeighbors(B);
  const txt = await B.eval(`document.getElementById('mBody').textContent`);
  check('B sees A card + move-near button', txt.includes('搬到他附近') && txt.includes(aAddr.community), txt.replace(/\s+/g,' ').slice(0,200));
  await B.shot('move-01-b-neighbor-card.jpg');
});
await stage('B moves next to A (confirm modal)', async () => {
  const before = await B.eval(`({layout:(__maopi.state().layout||[]).length,coin:__maopi.state().coin,dep:__maopi.state().deposit||0})`);
  await B.clickEl('[data-srvmove]');
  await B.waitFor(`document.getElementById('mBody').textContent.includes('新地址')`,'confirm modal',30000);
  await sleep(400);
  const txt = await B.eval(`document.getElementById('mBody').textContent`);
  check('confirm shows new addr same community, keeps layout note', txt.includes(aAddr.community) && txt.includes('不会丢'), txt.replace(/\s+/g,' ').slice(0,220));
  await B.shot('move-02-confirm.jpg');
  await B.clickBtn('确认搬家'); await sleep(2500);
  const after = await B.eval(`({addr:{...__maopi.state().addr},layout:(__maopi.state().layout||[]).length,coin:__maopi.state().coin,dep:__maopi.state().deposit||0,moveCount:__maopi.state().moveCount})`);
  console.log('B after move', JSON.stringify(after), 'before', JSON.stringify(before));
  check('B now same prov/city/district/town/community as A',
    after.addr.prov===aAddr.prov&&after.addr.city===aAddr.city&&after.addr.district===aAddr.district&&after.addr.town===aAddr.town&&after.addr.community===aAddr.community);
  check('B doorplate differs from A', !(after.addr.building===aAddr.building&&after.addr.unit===aAddr.unit&&after.addr.room===aAddr.room));
  check('layout/deposit preserved, first move free', after.layout===before.layout&&after.dep===before.dep&&after.coin>=before.coin);
  await B.shot('move-03-b-street-after.jpg');
});
await stage('A sees B moved nearby (server sync)', async () => {
  await sleep(2500);
  await openNeighbors(A);
  const txt = await A.eval(`document.getElementById('mBody').textContent`);
  check('A neighbor list shows B in same community', txt.includes(aAddr.community) && txt.includes('搬到他附近'), txt.replace(/\s+/g,' ').slice(0,240));
  await A.shot('move-04-a-sees-b-nearby.jpg');
  await A.clickBtn('关闭'); await sleep(400);
});
await stage('admin divisions drill-down samples', async () => {
  const samples = await A.eval(`(()=>{const f=(p,c)=>__maopi.districtsOf(p,c);
    return {tangshan:f('河北','唐山'),kashi:f('新疆','喀什'),yiwuCity:'义乌市' in {} ,jinhua:f('浙江','金华'),
      haikou:f('海南','海口'),wanning:f('海南','万宁'),yanbian:f('吉林','延边'),sim:f('新疆','石河子')}})()`);
  console.log('samples', JSON.stringify(samples).slice(0,400));
  check('Tangshan real districts', samples.tangshan.real && samples.tangshan.list.includes('路南区'));
  check('Kashi real districts', samples.kashi.real && samples.kashi.list.includes('疏附县'));
  check('Jinhua includes Yiwu', samples.jinhua.list.includes('义乌市'));
  check('Wanning real towns/districts', samples.wanning.real && samples.wanning.list.includes('万城镇'));
  await A.clickEl('#btnExplore'); await sleep(1200);
  await A.eval(`__maopi.enterProv('新疆')`); await sleep(900);
  const cityTxt = await A.eval(`document.getElementById('regionWrap').textContent`);
  check('Xinjiang city list expanded (>10 cities)', cityTxt.includes('喀什')&&cityTxt.includes('伊犁')&&cityTxt.includes('阿勒泰'));
  await A.shot('move-05-xinjiang-cities.jpg');
  await A.eval(`__maopi.enterCity('喀什')`); await sleep(900);
  const distTxt = await A.eval(`document.getElementById('regionWrap').textContent`);
  check('Kashi district list real names', distTxt.includes('疏附县')&&distTxt.includes('莎车县'));
  await A.shot('move-06-kashi-districts.jpg');
  await A.eval(`__maopi.enterProv('四川')`); await sleep(900);
  const scTxt = await A.eval(`document.getElementById('regionWrap').textContent`);
  check('Sichuan city list expanded', scTxt.includes('宜宾')&&scTxt.includes('绵阳')&&scTxt.includes('凉山')&&scTxt.includes('甘孜'));
  await A.shot('move-07-sichuan-cities.jpg');
});
await stage('address form cascade no blank levels', async () => {
  await A.eval(`__maopi.openAddrForm()`); await sleep(800);
  const counts = await A.eval(`(()=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('change'))};
    set('afProv','河北');const cities=document.getElementById('afCity').options.length;
    set('afCity','唐山');const dists=document.getElementById('afDistrict').options.length;
    const firstDist=document.getElementById('afDistrict').options[0].text;
    const towns=document.getElementById('afTown').options.length;
    return{cities,dists,firstDist,towns,preview:document.getElementById('afPreview').textContent}})()`);
  console.log('cascade', JSON.stringify(counts));
  check('Hebei cities + Tangshan districts + towns non-empty', counts.cities>=11&&counts.dists>=10&&counts.towns>=5&&counts.firstDist==='路南区');
  await A.shot('move-08-addr-form.jpg');
  await A.clickBtn('取消'); await sleep(400);
});
const realErrors = errors.filter(e => !/favicon/.test(e));
check('console zero errors', realErrors.length === 0, realErrors.slice(0,5).join(' | '));
const pass = results.filter(r => r[1]).length;
console.log(`\nqa-move-near-friend: ${pass}/${results.length} pass`);
try { srv.kill(); } catch (e) {}
try { chrome.kill(); } catch (e) {}
process.exit(pass === results.length ? 0 : 1);
