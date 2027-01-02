// 多室墙面 QA: 三室一厅俯视上半墙半透明,进屋后全墙面不透明到顶。
// Run: node tests/qa-wall-full.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = '/tmp/audit'; fs.mkdirSync(SHOT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const chromeBin = process.env.HOME + '/.cache/puppeteer/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell';
const PORT = 9369;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-wallfull-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { version = await r.json(); break; } } catch (e) {}
  await sleep(250);
}
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map();
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }, sessionId);
  fs.writeFileSync(`${SHOT}/${name}.jpg`, Buffer.from(r.data, 'base64')); console.log('shot', name);
};
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true }, sessionId);
await send('Page.addScriptToEvaluateOnNewDocument',
  { source: `localStorage.setItem('maopi_diy',JSON.stringify({layoutType:'three',area:135,tutorial:1,coin:9999}))` }, sessionId);
await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
for (let i = 0; i < 300; i++) { if (await ev(`!!(window.__ld&&__ld.done)`).catch(() => false)) break; await sleep(1000); }
console.log('loaded'); await sleep(2000);
await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent.includes('跳过'));if(b)b.click();})()`);
await sleep(1500);
console.log('layout', JSON.stringify(await ev(`window.__maopi?__maopi.layoutType():null`)));
await shot('wall-dollhouse');
console.log('enter', await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent.includes('开门进屋'));if(b)b.click();return !!b})()`));
await sleep(7000);
await shot('wall-fp');
console.log('fp', JSON.stringify(await ev(`window.__maopi?{active:__maopi.fp().active,phase:__maopi.fp().phase}:null`)));
console.log('errors:', errors.slice(0, 5));
chrome.kill(); process.exit(0);
