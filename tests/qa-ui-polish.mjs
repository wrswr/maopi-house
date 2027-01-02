// UI polish review: capture every screen desktop+mobile, prefix from argv (before/after)
// Run: node tests/qa-ui-polish.mjs before
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const PRE = 'ui-polish-' + (process.argv[2] || 'before');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9241',
  '--user-data-dir=/tmp/maopi-uipolish-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9241/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
  await sleep(250);
}
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map();
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
};
function send(method, params = {}, sessionId) {
  return new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params, sessionId })); });
}
async function makePage(w, h, mobile) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { sessionId,
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 120));
      return r.result.value;
    },
    async waitFor(expr, timeout = 180000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return; } catch (e) {} await sleep(400); }
      throw new Error('timeout ' + expr);
    },
    async shot(name) {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }, sessionId);
      fs.writeFileSync(SHOT + '/' + PRE + '-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot', PRE + '-' + name);
    },
    async clickText(sel, text) {
      return page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})]
        .filter(x=>x.offsetParent!==null||x.getClientRects().length)
        .find(x=>x.textContent.includes(${JSON.stringify(text)}));
        if(!e)return false;e.scrollIntoView({block:'center'});e.click();return true})()`);
    },
    async clickId(id) { return page.eval(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(!e)return false;e.click();return true})()`); },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld');
  await page.waitFor('__ld.done');
  await page.eval(`__maopi.state().coin=99999;__maopi.state().frag=9999;__maopi.state().smashCards=5`);
  await sleep(900);
  await page.clickText('#mBtns button','跳过，我自己逛').catch(()=>{}); await sleep(500); // welcome modal
  await page.eval(`(()=>{const m=document.getElementById('modal');if(m&&m.style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金'))m.style.display='none';return true})()`);
  return page;
}
async function closeModal(P) {
  await P.clickText('#modal button, .box button', '关闭').catch(()=>{});
  await P.eval(`(()=>{const h=document.getElementById('hall');if(h)h.classList.remove('open')})()`);
  await sleep(350);
}
// ---- desktop ----
{
  const P = await makePage(1280, 800, false);
  await P.shot('desk-01-home');
  for (const [tab, name] of [['背包','bag'],['商城','mall'],['模板','tpl'],['墙面地板','wall'],['福利','welfare']]) {
    await P.clickText('#tabs .tab, .tab', tab); await sleep(900);
    await P.shot('desk-02-' + name);
    await closeModal(P);
  }
  await P.clickId('btnExplore'); await sleep(1100); await P.shot('desk-03-china');
  await P.eval(`(()=>{const t=[...document.querySelectorAll('.cnTile')].find(e=>e.textContent.includes('四川'))||document.querySelector('.cnTile');if(t)t.click()})()`);
  await sleep(1100); await P.shot('desk-04-province');
  for (let i = 0; i < 4; i++) {
    const g = await P.eval(`(()=>{const v=document.getElementById('gridViewport');return v&&v.offsetParent!==null&&document.querySelectorAll('.tile').length>0})()`);
    if (g) break;
    await P.eval(`(()=>{const c=document.querySelector('.regionCard');if(c)c.click()})()`); await sleep(900);
  }
  await P.shot('desk-05-street');
  await P.eval(`(()=>{const t=[...document.querySelectorAll('.tile')];const m=t[12]||t[0];if(m)m.click()})()`);
  await sleep(1100); await P.shot('desk-06-preview');
  await P.clickId('btnHome'); await sleep(700);
  await P.clickId('btnProfile'); await sleep(800);
  for (const [tab, name] of [['概览','overview'],['装扮','look'],['服务器','server'],['存档','save']]) {
    await P.clickText('button', tab); await sleep(600);
    await P.shot('desk-07-profile-' + name);
  }
  await closeModal(P);
  await P.clickId('btnSrv'); await sleep(1000); await P.shot('desk-08-neighbors');
  await closeModal(P);
  await P.clickId('btnDoor');
  await P.waitFor(`__maopi.fp().phase==='roam'`, 60000).catch(() => {});
  await sleep(1000); await P.shot('desk-09-enter');
}
// ---- mobile portrait ----
{
  const P = await makePage(390, 844, true);
  await P.shot('mob-01-home');
  await P.clickText('#tabs .tab, .tab', '商城'); await sleep(900); await P.shot('mob-02-mall');
  await closeModal(P);
  await P.clickText('#tabs .tab, .tab', '福利'); await sleep(900); await P.shot('mob-03-welfare');
  await closeModal(P);
  await P.clickId('btnExplore'); await sleep(1100); await P.shot('mob-04-china');
  await P.clickId('btnHome'); await sleep(600);
  await P.clickId('btnProfile'); await sleep(800); await P.shot('mob-05-profile');
  await closeModal(P);
}
// ---- mobile landscape ----
{
  const P = await makePage(844, 390, true);
  await P.shot('land-01-home');
  await P.clickId('btnExplore'); await sleep(1100); await P.shot('land-02-explore');
}
console.log('console errors:', errors.length, errors.slice(0, 3).join(' | '));
chrome.kill();
process.exit(errors.length ? 1 : 0);
