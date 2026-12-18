// Server-origin QA: game opened via 127.0.0.1 and via LAN IP must both reach
// the server (default = page origin; stale saved 127.0.0.1 ignored on LAN page).
// Run: node tests/qa-server-origin.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (n, c, x = '') => { results.push([n, !!c]); console.log(c ? 'PASS' : 'FAIL', n, x); };

// VM 网卡 IP 自连被网络层拦截，用回环别名 127.0.0.2 模拟局域网源：
 // hostname 不是 127.0.0.1/localhost，走与真局域网 IP 相同的同源逻辑。
const lanIp = '127.0.0.2';
const SPORT = 18791;
const srv = spawn(process.execPath, [ROOT + '/server/server.js'],
  { env: { ...process.env, PORT: String(SPORT), HOST: '0.0.0.0',
    DATA_FILE: os.tmpdir() + '/maopi-origin-' + Date.now() + '.json' }, stdio: 'pipe' });
for (let i = 0; i < 50; i++) {
  try { const r = await fetch(`http://127.0.0.1:${SPORT}/health`); if (r.ok) break; } catch (e) {}
  await sleep(200);
}

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9244',
  '--user-data-dir=/tmp/maopi-origin-' + Date.now(), '--no-sandbox','--no-proxy-server', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9244/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
  await sleep(250);
}
if (!version) { console.log('FAIL chrome CDP not up'); chrome.kill(); srv.kill(); process.exit(1); }
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map(); const errors = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || ''));
  else if (m.method === 'Network.loadingFailed' && !/favicon/.test(m.params.type || ''))
    errors.push('netfail ' + (m.params.errorText || ''));
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++msgId; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, sessionId })); });

async function makePage(label) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { label, sessionId,
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(label + ' eval: ' + (r.exceptionDetails.exception?.description || ''));
      return r.result.value; },
    async waitFor(expr, what, timeout = 300000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return; } catch (e) {} await sleep(400); }
      throw new Error(label + ' timeout ' + what); },
    async clickEl(sel) {
      const pt = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});
        if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();
        return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      if (!pt) throw new Error(label + ' not found ' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(60);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', buttons: 0, clickCount: 1 }, sessionId);
      await sleep(400); },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId);
  await send('Network.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
  return page;
}
async function load(P, url, playable = true) {
  await send('Page.navigate', { url }, P.sessionId);
  await P.waitFor(playable ? 'window.__maopi && window.__ld && __ld.playable' : 'window.__maopi', 'boot');
  await sleep(600);
}
async function registerNoUrlTouch(P, account) {
  await P.eval('__maopi.openProfile()'); await sleep(700);
  const shown = await P.eval(`document.getElementById('srvUrl').value`);
  await P.eval(`document.getElementById('srvAccount').value=${JSON.stringify(account)};
    document.getElementById('srvPass').value='123456'`);
  await P.clickEl('#srvReg');
  await P.waitFor('__maopi.state().auth.token && __maopi.state().auth.serverMode', 'register', 60000);
  await sleep(1000);
  return shown;
}

try {
  const A = await makePage('A-127');
  await load(A, `http://127.0.0.1:${SPORT}/game`);
  check('A 默认地址=页面同源', await A.eval('__maopi.serverUrl()') === `http://127.0.0.1:${SPORT}`);
  const shownA = await registerNoUrlTouch(A, 'originA');
  check('A 不改地址注册成功', true, 'shown=' + shownA);
  await send('Page.navigate', { url: 'about:blank' }, A.sessionId); // free CPU for B

  const B = await makePage('B-LAN');
  await load(B, `http://${lanIp}:${SPORT}/game`, false);
  // simulate user's stale save: default 127.0.0.1 auto-saved earlier
  await B.eval(`(()=>{const s=JSON.parse(localStorage.getItem('maopi_diy'));
    s.auth=s.auth||{};s.auth.server='http://127.0.0.1:8787';
    localStorage.setItem('maopi_diy',JSON.stringify(s))})()`);
  await load(B, `http://${lanIp}:${SPORT}/game`, false);
  check('B 旧存档127被忽略改同源', await B.eval('__maopi.serverUrl()') === `http://${lanIp}:${SPORT}`,
    await B.eval('__maopi.serverUrl()'));
  const shownB = await registerNoUrlTouch(B, 'originB');
  check('B 局域网IP不改地址注册成功', true, 'shown=' + shownB);

  await B.eval('__maopi.openServerNeighbors()'); await sleep(2500);
  const body = await B.eval(`document.getElementById('mBody').textContent`);
  check('B 真人邻居看到 A', /房屋 <b>1|房屋 1 户/.test(body) || body.includes('开门参观'), body.slice(0, 200));
  const bar = await B.eval(`document.getElementById('srvBar').className`);
  check('B 无降级条', bar !== 'show', bar);
  check('控制台零错误', errors.length === 0, errors.join(' | ').slice(0, 300));
} catch (e) { check('stage', false, e.message); }
const pass = results.filter(r => r[1]).length;
console.log(`\n${pass}/${results.length} pass`);
chrome.kill(); srv.kill();
process.exit(pass === results.length ? 0 : 1);
