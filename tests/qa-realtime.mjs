// Realtime presence QA: A desktop at home, B mobile enters A's house; see each other walk/chat/hammer.
// Run: node tests/qa-realtime.mjs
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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9244',
  '--user-data-dir=/tmp/maopi-rt-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9244/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
const SPORT = 18790, SBASE = 'http://127.0.0.1:' + SPORT;
const dataFile = os.tmpdir() + '/maopi-rt-' + Date.now() + '.json';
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

async function key(P, code, down) {
  await send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: code.replace('Key','').toLowerCase(), windowsVirtualKeyCode: code.charCodeAt(3) }, P.sessionId);
}
const A = await makePage('A-desktop');
const B = await makePage('B-mobile', 390, 844, true);
await stage('A register + enter own house FP', async () => {
  await loadPage(A);
  const st = await registerInGame(A, 'rtalice');
  check('A registered', st.mode && st.account === 'rtalice');
  await A.clickBtn('关闭'); await sleep(600);
  await A.clickEl('#btnDoor');
  await A.waitFor(`__maopi.fp().active && __maopi.fp().phase==='roam'`, 'A roam', 60000);
  check('A in own house, rt joined own room', await A.eval(`!!__maopi.rt().house`));
});
await stage('B register + neighbor card online/atHome + visit A', async () => {
  await loadPage(B);
  const st = await registerInGame(B, 'rtbob');
  check('B registered', st.mode && st.account === 'rtbob');
  await B.clickBtn('关闭'); await sleep(600);
  await openNeighbors(B);
  const txt = await B.eval(`document.getElementById('mBody').textContent`);
  check('B card shows A online at home', txt.includes('在线 · 在家中'), txt.replace(/\s+/g,' ').slice(0,200));
  await B.shot('rt-01-b-neighbor-online.jpg');
  await B.clickEl('[data-srvvisit]');
  await B.waitFor(`__maopi.fp().active && __maopi.fp().phase==='roam'`, 'B roam', 60000);
  await B.waitFor(`__maopi.rt().peers.length>=1`, 'B sees A peer', 30000);
  await A.waitFor(`__maopi.rt().peers.length>=1`, 'A sees B peer', 30000);
  check('mutual presence', true);
  await sleep(1200);
  await A.shot('rt-02-a-sees-b.jpg');
  await B.shot('rt-03-b-sees-a.jpg');
});
await stage('walk sync both ways', async () => {
  const before = await A.eval(`__maopi.rt().peers[0]`);
  await key(B, 'KeyW', true); await sleep(4500); await key(B, 'KeyW', false);
  await sleep(900);
  const after = await A.eval(`__maopi.rt().peers[0]`);
  check('A sees B walk (pos moved)', Math.hypot(after.tx-before.tx, after.tz-before.tz)  > 0.12,
    JSON.stringify({before, after}));
  const bBefore = await B.eval(`__maopi.rt().peers[0]`);
  await key(A, 'KeyA', true); await sleep(4500); await key(A, 'KeyA', false);
  await sleep(900);
  const bAfter = await B.eval(`__maopi.rt().peers[0]`);
  check('B sees A walk', Math.hypot(bAfter.tx-bBefore.tx, bAfter.tz-bBefore.tz)  > 0.12,
    JSON.stringify({bBefore, bAfter}));
  await A.shot('rt-04-a-after-walk.jpg');
});
await stage('face-to-face chat bubbles', async () => {
  await B.eval(`document.querySelector('[data-rtq]').scrollIntoView()`);
  await B.clickEl('[data-rtq]', '交个朋友');
  await A.waitFor(`__maopi.rt().peers[0] && __maopi.rt().peers[0].bubble.includes('交个朋友')`, 'A bubble', 20000);
  check('A sees B quick-chat bubble', true);
  await A.shot('rt-05-a-chat-bubble.jpg');
  await A.eval(`document.getElementById('rtInput').value='欢迎来玩，随便逛'`);
  await A.clickEl('#rtSend');
  await B.waitFor(`__maopi.rt().peers[0] && __maopi.rt().peers[0].bubble.includes('欢迎来玩')`, 'B bubble', 20000);
  check('B sees A free-text bubble', true);
  await B.shot('rt-06-b-chat-bubble.jpg');
});
await stage('hammer sync: B raids, A watches furniture break', async () => {
  await B.clickEl('#fpExit'); await sleep(1000);
  await openNeighbors(B);
  await B.waitFor(`!!document.querySelector('[data-srvraid]')`, 'raid btn', 30000);
  await B.clickEl('[data-srvraid]'); await sleep(1200);
  // preview card: click enter/smash button in preview
  await B.waitFor(`!!document.getElementById('doorBtn')`, 'doorBtn', 30000);
  const clicked = await B.eval(`(()=>{const b=document.getElementById('doorBtn');b.click();return b.textContent})()`);
  console.log('preview click:', clicked);
  await B.waitFor(`__maopi.fp().active && __maopi.fp().phase==='roam' && __maopi.mode()==='raid'`, 'B raid roam', 60000);
  await A.waitFor(`__maopi.rt().peers.length>=1`, 'A sees B back', 30000);
  const hpBefore = await A.eval(`__maopi.placed().reduce((s,o)=>s+Math.max(0,o.userData.hp),0)`);
  await B.clickEl('#fpSmash');
  for (let i = 0; i < 40; i++) { await sleep(1500);
    const hp = await A.eval(`__maopi.placed().reduce((s,o)=>s+Math.max(0,o.userData.hp),0)`);
    if (hp < hpBefore) break;
    if (i === 12) await B.clickEl('#fpSmash').catch(() => {}); }
  const hpAfter = await A.eval(`__maopi.placed().reduce((s,o)=>s+Math.max(0,o.userData.hp),0)`);
  check('A sees hammer damage in realtime', hpAfter < hpBefore, hpBefore + '->' + hpAfter);
  await A.shot('rt-07-a-hammer-sync.jpg');
  await B.shot('rt-08-b-raiding.jpg');
});
await stage('leave + reconnect degrade', async () => {
  await B.clickEl('#fpExit'); await sleep(4000);
  check('B left room, A peers cleared or B rejoined own', await A.eval(`__maopi.rt().peers.length===0`));
});
console.log('\nconsole/page errors:', errors.length ? errors.slice(0, 8) : 'none');
const realErrors = errors.filter(e => !e.includes('ERR_ABORTED'));
check('console zero errors', realErrors.length === 0, realErrors.slice(0,3).join(' | '));
const pass = results.filter(r => r[1]).length;
console.log(`\nqa-realtime: ${pass}/${results.length} pass`);
srv.kill('SIGINT'); chrome.kill('SIGKILL');
try { fs.unlinkSync(dataFile); } catch (e) {}
process.exit(pass === results.length ? 0 : 1);
