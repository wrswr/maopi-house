// Retention + local login/cloud test QA: two isolated browser contexts = two devices.
// Run: node tests/qa-retention.mjs   (spawns mock server + headless Chromium via CDP)
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACCT = 'testA' + Date.now().toString(36);

const server = spawn('node', [ROOT + '/server/mock-auth-server.js'], { stdio: 'pipe' });
for (let i = 0; i < 50; i++) {
  try { const r = await fetch('http://127.0.0.1:8787/health'); if (r.ok) break; } catch (e) {}
  await sleep(200);
}
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9223',
  '--user-data-dir=/tmp/maopi-cdp-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9223/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
    errors.push('log: ' + m.params.entry.text);
};
function send(method, params = {}, sessionId) {
  return new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params, sessionId })); });
}
async function makePage(label) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { label, sessionId,
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(label + ' eval: ' +
        (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 120));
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
    async clickBtn(text) {
      const ok = await page.eval(`(()=>{const b=[...document.querySelectorAll('#mBtns button')].find(x=>x.textContent.includes(${JSON.stringify(text)}));if(b){b.click();return true}return false})()`);
      if (!ok) throw new Error(label + ' modal button not found: ' + text);
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
  return page;
}
const URL = 'file://' + ROOT + '/src/index.html?test=1';
const results = [];
const check = (name, cond) => { results.push([name, !!cond]); console.log(cond ? 'PASS' : 'FAIL', name); };

// Device A: profile, signin, save code, register, upload
const A = await makePage('A');
await send('Page.navigate', { url: URL }, A.sessionId);
await A.waitFor('window.__maopi && window.__ld && __ld.playable', 'A playable');
await A.eval(`document.getElementById('btnProfile').click()`);
await sleep(500); await A.shot('ret-01-profile.jpg');
await A.eval(`document.getElementById('nickInput').value='测试小满';document.querySelector('[data-av="2"]').click()`);
await A.clickBtn('保存昵称头像'); await sleep(400);
check('A nick+avatar saved', await A.eval(`__maopi.state().profile.nick==='测试小满'&&__maopi.state().profile.avatar===2`));
await A.clickBtn('关闭');
await A.eval(`document.getElementById('btnSignin').click()`);
await sleep(400); await A.shot('ret-02-signin.jpg');
await A.clickBtn('领取今日奖励'); await sleep(400);
check('A signin streak1', await A.eval(`__maopi.state().signin.streak===1`));
await A.clickBtn('明天再来');
const code = await A.eval(`__maopi.exportSaveCode()`);
check('save code format+checksum', /^MAOPI1\..+\.[0-9a-f]{8}$/.test(code) &&
  await A.eval(`(()=>{try{__maopi.parseSaveCode(${JSON.stringify(code.slice(0, -2) + 'zz')});return false}catch(e){return /校验/.test(e.message)}})()`));
await A.eval(`__maopi.openTestPanel();document.getElementById('tpAccount').value='${ACCT}';
  document.getElementById('tpPass').value='123456';document.getElementById('tpReg').click()`);
await A.waitFor(`__maopi.state().auth.account==='${ACCT}'`, 'A registered');
await A.eval(`(()=>{const S=__maopi.state();S.coin+=777;
  S.boards[__maopi.addrStr()]=[{nick:S.profile.nick,addr:__maopi.addrStr(),text:'A设备留言：云存档见',time:'今天 12:00'}];
  localStorage.setItem('maopi_diy',JSON.stringify(S))})()`);
await A.eval(`document.getElementById('tpUp').click()`);
await A.waitFor(`__maopi.state().auth.cloudVersion>=1`, 'A uploaded');
await sleep(400); await A.shot('ret-03-testpanel-upload.jpg');
const coinA = await A.eval(`__maopi.state().coin`);

// Device B: same account login, download, board visible, save-code import, mobile
const B = await makePage('B');
await send('Page.navigate', { url: URL }, B.sessionId);
await B.waitFor('window.__maopi && window.__ld && __ld.playable', 'B playable');
check('B fresh profile differs', await B.eval(`__maopi.state().profile.nick!=='测试小满'`));
await B.eval(`__maopi.openTestPanel();document.getElementById('tpAccount').value='${ACCT}';
  document.getElementById('tpPass').value='123456';document.getElementById('tpLogin').click()`);
await B.waitFor(`__maopi.state().auth.account==='${ACCT}'`, 'B login');
await sleep(600);
await B.eval(`document.getElementById('tpDown').click()`);
await B.waitFor(`window.__maopi && __maopi.state().profile.nick==='测试小满'`, 'B restored');
await B.waitFor('window.__ld && __ld.playable', 'B playable after restore');
check('B coin restored (online tick tolerance)', await B.eval(`Math.abs(__maopi.state().coin-${coinA})<=12`));
check('B sees A board message', await B.eval(`JSON.stringify(__maopi.state().boards).includes('A设备留言')`));
await B.eval(`document.getElementById('btnProfile').click()`);
await sleep(500); await B.shot('ret-04-deviceB-restored.jpg');
await B.clickBtn('关闭');
await B.eval(`(()=>{const S=__maopi.state();S.profile.nick='改掉的名字';
  localStorage.setItem('maopi_diy',JSON.stringify(S))})()`);
await B.eval(`__maopi.importSaveCode(${JSON.stringify(code)});location.reload()`);
await B.waitFor(`window.__maopi && __maopi.state().profile.nick==='测试小满'`, 'B code import');
check('B save-code import restored', true);
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, B.sessionId);
await B.waitFor('window.__ld && __ld.playable', 'B mobile playable');
await B.eval(`document.getElementById('btnProfile').click()`);
await sleep(500); await B.shot('ret-05-mobile-profile.jpg');
check('B mobile no h-overflow', await B.eval(`document.documentElement.scrollWidth<=395`));

// A: offline earnings, conflict, TapTap mock, copy, zoom
await A.eval(`__maopi.openTestPanel();document.getElementById('tpPlus8h').click();document.getElementById('tpOffline').click()`);
await A.waitFor(`document.getElementById('mTitle').textContent.includes('离线收益')`, 'offline modal');
await A.shot('ret-06-offline.jpg');
const frag0 = await A.eval(`__maopi.state().frag`);
await A.clickBtn('领取'); await sleep(400);
check('offline reward granted', await A.eval(`__maopi.state().frag>${frag0}`));
await A.eval(`__maopi.openTestPanel();document.getElementById('tpConflict').click()`);
await A.waitFor(`document.getElementById('mTitle').textContent.includes('云存档冲突')`, 'conflict modal');
await A.shot('ret-07-conflict.jpg');
await A.clickBtn('先不处理');
await A.eval(`document.getElementById('tpTapFail').click()`); await sleep(300);
check('taptap fail keeps progress', await A.eval(`__maopi.state().profile.nick==='测试小满'`));
await A.eval(`document.getElementById('tpTapOk').click()`); await sleep(300);
check('taptap mock success syncs', await A.eval(
  `__maopi.state().profile.nick==='TapTap玩家'&&__maopi.state().auth.provider==='taptap-mock'`));
// copy feature removed per user: toolbar has no copy button
await A.eval(`document.getElementById('testPanel').style.display='none';
  __maopi.select(__maopi.placed().find(o=>o.userData.id==='sofa'))`);
await sleep(400);
check('toolbar has no copy button', await A.eval(`!document.getElementById('dupBtn')`));
check('toolbar only rotate/tint/delete', await A.eval(
  `['rotL','rotR','tintBtn','delBtn'].every(id=>!!document.getElementById(id))`));
await A.shot('ret-08-toolbar-nocopy.jpg');
// zoom buttons + drag while zoomed + reset
const cam0 = await A.eval(`__maopi.camState().camR`);
await A.eval(`document.getElementById('camZoomIn').click();document.getElementById('camZoomIn').click();document.getElementById('camZoomIn').click()`);
await sleep(600);
check('zoom in shrinks camR', await A.eval(`__maopi.camState().camR`) < cam0 * 0.6);
await A.shot('ret-09-zoomed.jpg');
const pt = await A.eval(`(()=>{const o=__maopi.placed().filter(x=>x.userData.id==='sofa').pop();
  const v=o.position.clone();v.y+=0.4;v.project(__maopi.camera);
  const r=__maopi.renderer.domElement.getBoundingClientRect();
  return{x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height,px:o.position.x,pz:o.position.z}})()`);
for (const [type, x, y, btn] of [['mousePressed', pt.x, pt.y, 1],
  ['mouseMoved', pt.x + 40, pt.y + 18, 1], ['mouseMoved', pt.x + 85, pt.y + 36, 1],
  ['mouseReleased', pt.x + 85, pt.y + 36, 0]])
  await send('Input.dispatchMouseEvent', { type, x, y, button: btn ? 'left' : 'none', buttons: btn, clickCount: 1 }, A.sessionId);
await sleep(600);
const pt2 = await A.eval(`(()=>{const o=__maopi.placed().filter(x=>x.userData.id==='sofa').pop();
  return{px:o.position.x,pz:o.position.z}})()`);
check('drag while zoomed moves furniture', Math.abs(pt2.px - pt.px) + Math.abs(pt2.pz - pt.pz) > 0.15);
await A.shot('ret-10-zoom-drag.jpg');
await A.eval(`document.getElementById('camZoomOut').click();document.getElementById('camReset').click()`);
await sleep(600);
check('zoom reset restores camR', Math.abs(await A.eval(`__maopi.camState().camR`) - 16.2) < 0.6);
await A.shot('ret-11-zoom-reset.jpg');

const realErrors = errors.filter(e => !/favicon/.test(e) && !/status of 409/.test(e));
console.log('console errors:', realErrors.length, realErrors.slice(0, 5));
check('zero console errors (409 conflict expected)', realErrors.length === 0);
const failed = results.filter(r => !r[1]);
console.log(`\nQA ${results.length - failed.length}/${results.length} pass`);
chrome.kill(); server.kill();
process.exit(failed.length ? 1 : 0);
