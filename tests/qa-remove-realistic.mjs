// Remove realistic demo QA: routes gone, showcase kept, homepage real clicks.
// Run: node tests/qa-remove-realistic.mjs (spawns own server on 18793)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18793', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-rmreal-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18793/health'); if (r.ok) break; } catch (e) {} await sleep(250); }

// route checks
const st = async p => (await fetch('http://127.0.0.1:18793' + p)).status;
ok('GET /game 200', await st('/game') === 200);
ok('GET /demo/realistic.html gone (404)', await st('/demo/realistic.html') === 404);
ok('GET /demo/realistic_furniture.glb gone (404)', await st('/demo/realistic_furniture.glb') === 404);
ok('GET /demo/showcase.html kept (200)', await st('/demo/showcase.html') === 200);
ok('demo/realistic.html file deleted', !fs.existsSync(ROOT + '/demo/realistic.html'));
ok('blender/build_realistic_demo.py deleted', !fs.existsSync(ROOT + '/blender/build_realistic_demo.py'));
ok('game has no realistic demo reference', !fs.readFileSync(ROOT + '/src/index.html', 'utf8').includes('realistic'));
ok('server has no realistic route', !fs.readFileSync(ROOT + '/server/server.js', 'utf8').includes('realistic'));

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9271;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-rmreal-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { version = await r.json(); break; } } catch (e) {} await sleep(250); }
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
    errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || '')); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
async function makePage(w, h, mobile) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { sessionId,
    async eval(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 140));
      return r.result.value; },
    async waitFor(expr, timeout = 120000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(300); } return false; },
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/rm-realistic-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot rm-realistic-' + name); },
    async clickAt(r) { if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(500); return true; },
    async clickText(sel, txt) { const get = () => page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await get(); await sleep(200); return page.clickAt(await get()); },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'http://127.0.0.1:18793/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

const P = await makePage(1280, 800, false);
const has = await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`, 30000);
if (has) { await P.clickText('#mBtns button', '跳过'); await sleep(600); }
await P.eval(`document.getElementById('modal').style.display='none';true`); await sleep(300);
await P.shot('desk-home');
ok('homepage loaded, room state present', await P.eval(`(()=>{const S=__maopi.state();return !!S&&typeof S.coin==='number'&&Object.keys(S).length>5})()`));
ok('no realistic demo entry in DOM', await P.eval(`![...document.querySelectorAll('a,button')].some(e=>/realistic|写实demo|写实 demo/i.test(e.textContent+(e.href||'')))`));
ok('click 商城 tab', await P.clickText('#tabs *,button', '商城')); await sleep(800);
await P.shot('desk-mall');
ok('mall opens with items', await P.eval(`document.body.innerText.includes('沙发')`));
ok('click 背包 tab back', await P.clickText('#tabs *,button', '背包')); await sleep(600);
const real = errors.filter(e => !/apt20|characters\/|404|ERR_ABORTED|EventSource/.test(e));
console.log('errors', JSON.stringify(errors.slice(0, 10)));
ok('console zero real errors', real.length === 0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill(); srv.kill(); process.exit(fail ? 1 : 0);
