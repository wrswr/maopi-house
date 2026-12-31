// Entry anti-flicker regression (2026-12-31, user: 进来还是闪屏).
// Root causes fixed: same-size renderer.setSize clearing canvas, host panel
// continuous resize resetting the drawing buffer every frame, adaptive
// pixel-ratio oscillation (downgrade<->upgrade every 3s), loader fading
// before any real frame was presented, cards/map DOM blocking load paint.
// Run: node tests/qa-loader-flicker.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + extra); cond ? pass++ : fail++; };

const hostPath = '/tmp/maopi-flicker-host.html';
fs.writeFileSync(hostPath, `<!doctype html><meta charset=utf-8>
<style>body{margin:0;background:#e8e2d5}#panel{width:1240px;height:760px;margin:8px auto;overflow:hidden;background:#fff}
iframe{width:100%;height:100%;border:0;display:block}</style>
<div id=panel><iframe id=game src="file://${ROOT}/src/index.html"></iframe></div>`);

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9253',
  '--user-data-dir=/tmp/maopi-flicker-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--allow-file-access-from-files', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9253/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1.25, mobile: false }, sessionId);
await send('Page.navigate', { url: 'file://' + hostPath }, sessionId);

// wait loader fully gone (fade after real frames, not abrupt cut)
let gone = false;
for (let i = 0; i < 360; i++) {
  gone = await evl(`(()=>{const w=document.getElementById('game').contentWindow;
    return !!(w&&w.__ld&&w.__ld.done&&!w.document.getElementById('loader'))})()`).catch(() => false);
  if (gone) break;
  await sleep(500);
}
ok('loader fades out and is removed', gone);

const base = await evl(`(()=>{const w=document.getElementById('game').contentWindow,d=w.document;
  const c=d.querySelector('#view>canvas');
  w.__canvasResets=0;
  w.__resetLog=[];new w.MutationObserver(()=>{w.__canvasResets++;w.__resetLog.push(c.width+'x'+c.height+' view='+d.getElementById('view').clientWidth+'x'+d.getElementById('view').clientHeight)}).observe(c,{attributes:true,attributeFilter:['width','height']});
  return{canvas:c.width+'x'+c.height,cards:d.querySelectorAll('#cards .card').length,
    cn:d.querySelectorAll('#cnMap .cnTile').length,pr:w.__maopi.camState().pixelRatio}})()`);
console.log('base', JSON.stringify(base));
ok('cards rendered after playable', base.cards > 0);
ok('china map rendered after playable', base.cn > 0);

await sleep(1500); // let welcome modal / srvBar / debounced resize settle
await evl(`(()=>{const w=document.getElementById('game').contentWindow;w.__canvasResets=0;w.__resetLog=[];return true})()`);
// 1) same-size resize storm must not reset canvas buffer
await evl(`(()=>{const w=document.getElementById('game').contentWindow;
  for(let i=0;i<20;i++)w.dispatchEvent(new w.Event('resize'));return true})()`);
await sleep(600);
let resets = await evl(`document.getElementById('game').contentWindow.__canvasResets`);
const rlog=await evl(`document.getElementById('game').contentWindow.__resetLog`);
ok('same-size resize x20: zero canvas resets', resets === 0, ' resets=' + resets + ' log=' + JSON.stringify(rlog));

// 2) host panel height oscillation (scrollbar/content feedback) coalesces
await evl(`(()=>{const p=document.getElementById('panel');let n=0;
  window.__osc=setInterval(()=>{n++;p.style.height=(760+(n%2?14:-14))+'px';
    if(n>=10){clearInterval(window.__osc);p.style.height='760px'}},90);return true})()`);
await sleep(2200);
resets = await evl(`document.getElementById('game').contentWindow.__canvasResets`);
ok('panel oscillation x10: canvas resets coalesced (<=2)', resets <= 2, ' resets=' + resets);

// 3) benign host errors must not resurrect loader
await evl(`(()=>{const w=document.getElementById('game').contentWindow;
  w.dispatchEvent(new w.ErrorEvent('error',{message:'ResizeObserver loop completed with undelivered notifications.'}));
  w.dispatchEvent(new w.ErrorEvent('error',{message:'Script error.'}));return true})()`);
await sleep(500);
const back = await evl(`!!document.getElementById('game').contentDocument.getElementById('loader')`);
ok('benign errors: loader does not flash back', !back);

console.log(`loader-flicker QA ${pass}/${pass + fail}`);
chrome.kill(); process.exit(fail ? 1 : 0);
