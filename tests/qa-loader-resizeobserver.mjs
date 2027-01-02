// Preview-iframe loader regression: Chrome delivers the benign
// "ResizeObserver loop completed with undelivered notifications." as a
// window error event. It must NOT turn the loader into a fatal full-screen
// error (user screenshot: stuck at 82% + flash). Game is embedded in an
// iframe like the artifact preview panel, error dispatched mid-load.
// Run: node tests/qa-loader-resizeobserver.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };

// host page mimicking preview panel: fixed panel + iframe, host observes
// panel size with ResizeObserver (the loop source in real previews)
const hostPath = '/tmp/maopi-preview-host.html';
fs.writeFileSync(hostPath, `<!doctype html><meta charset=utf-8>
<style>body{margin:0;background:#f3e9d7}#panel{width:1240px;height:760px;margin:8px auto;border-radius:16px;overflow:hidden;background:#fff}
iframe{width:100%;height:100%;border:0;display:block}</style>
<div id=panel><iframe id=game src="file://${ROOT}/src/index.html"></iframe></div>
<script>new ResizeObserver(()=>{document.getElementById('panel').style.height='760px'})
 .observe(document.getElementById('panel'));</script>`);

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9252',
  '--user-data-dir=/tmp/maopi-ro-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--allow-file-access-from-files', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9252/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
};
function send(method, params = {}, sessionId) {
  return new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params, sessionId })); });
}
const { browserContextId } = await send('Target.createBrowserContext');
const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const evl = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }, sessionId);
  fs.writeFileSync(SHOT + '/' + name + '.jpg', Buffer.from(r.data, 'base64'));
  console.log('shot ' + name);
};
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
await send('Page.navigate', { url: 'file://' + hostPath }, sessionId);

// wait until game loader exists inside iframe and is still loading (<100%)
let dispatchedAt = null;
for (let i = 0; i < 240; i++) {
  const st = await evl(`(()=>{const w=document.getElementById('game').contentWindow;
    if(!w||!w.__ld)return null;return{done:w.__ld.done,shown:Math.round(w.__ld.shown)}})()`).catch(() => null);
  if (st && !st.done) {
    dispatchedAt = st.shown;
    await evl(`(()=>{const w=document.getElementById('game').contentWindow;
      w.dispatchEvent(new w.ErrorEvent('error',{message:'ResizeObserver loop completed with undelivered notifications.'}));
      w.dispatchEvent(new w.ErrorEvent('error',{message:'ResizeObserver loop limit exceeded'}));
      return true})()`);
    break;
  }
  await sleep(250);
}
ok('dispatched ResizeObserver error mid-load', dispatchedAt !== null);
console.log('dispatched at shown=' + dispatchedAt + '%');
await sleep(600);
await shot('loader-ro-midload');
const mid = await evl(`(()=>{const d=document.getElementById('game').contentDocument;
  const e=d.getElementById('ldErr'),t=d.getElementById('ldText'),r=d.getElementById('ldRetry');
  return{errVisible:!!e&&e.style.display==='block',errText:e?e.textContent:'',
    ldText:t?t.textContent:'',retryVisible:!!r&&r.style.display==='block'}})()`);
console.log('mid-load state', JSON.stringify(mid));
ok('no fatal loader error from ResizeObserver', !mid.errVisible && !mid.retryVisible && mid.ldText !== '加载遇到问题');

// loading must still complete and loader must leave (no flash-back)
let done = false;
for (let i = 0; i < 360; i++) {
  done = await evl(`(()=>{const w=document.getElementById('game').contentWindow;
    return !!(w&&w.__ld&&w.__ld.done)})()`).catch(() => false);
  if (done) break;
  await sleep(500);
}
ok('loading completes after ResizeObserver error', done);
for (let i = 0; i < 40; i++) { // loader fade timers starve under swiftshader; poll, don't fixed-sleep
  const gone = await evl(`!document.getElementById('game').contentDocument.getElementById('loader')`).catch(() => false);
  if (gone) break;
  await sleep(500);
}
const after = await evl(`(()=>{const w=document.getElementById('game').contentWindow,d=w.document;
  return{loaderGone:!d.getElementById('loader'),playable:!!w.__ld.playable,
    appVisible:!!d.getElementById('app')}})()`);
ok('loader removed, game playable', after.loaderGone && after.playable && after.appVisible);
await shot('loader-ro-done');

// error after done must not resurrect loader (flash)
await evl(`(()=>{const w=document.getElementById('game').contentWindow;
  w.dispatchEvent(new w.ErrorEvent('error',{message:'ResizeObserver loop completed with undelivered notifications.'}));
  return true})()`);
await sleep(700);
const flash = await evl(`(()=>{const d=document.getElementById('game').contentDocument;
  const l=d.getElementById('loader');return{loaderBack:!!l&&!l.classList.contains('done')}})()`);
ok('no loader flash-back after done', !flash.loaderBack);
await shot('loader-ro-after-done');

console.log(`loader-resizeobserver QA ${pass}/${pass + fail}`);
chrome.kill(); process.exit(fail ? 1 : 0);
