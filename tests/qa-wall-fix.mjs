// Wall/floor change QA: customer-path real clicks on 墙面地板 cards.
// Run: node tests/qa-wall-fix.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9247;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-wall-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
    async waitFor(expr, timeout = 120000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(300); }
      return false;
    },
    async shot(name) {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/wall-fix-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot wall-fix-' + name);
      return Buffer.from(r.data, 'base64');
    },
    async clickAt(r) {
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(250); return true;
    },
    async clickTextReal(sel, txt) {
      const r = await page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await sleep(200);
      const r2 = await page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      return page.clickAt(r2 || r);
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld');
  await page.waitFor('__ld.done');
  await sleep(1000);
  return page;
}

const P = await makePage(1280, 800, false);
console.log('initial state', await P.eval(`JSON.stringify({wall:__maopi.state().wall,floor:__maopi.state().floor,tpl:__maopi.state().tplStyle,mode:__maopi.mode()})`));
await P.shot('00-home-before');
ok('click 墙面地板 tab', await P.clickTextReal('#tabs button, #tabs .tab, #tabs *', '墙面地板'));
await sleep(600);
await P.shot('01-tab-open');

const walls = ['奶油白墙','雾霾蓝墙','樱花粉墙','鼠尾草墙','水泥灰墙','深海蓝墙','墨绿墙','炭灰墙','活力黄墙'];
for (let i = 0; i < walls.length; i++) {
  const clicked = await P.clickTextReal('#cards .card', walls[i]);
  await sleep(700);
  const st = await P.eval(`__maopi.state().wall`);
  const cardTxt = await P.eval(`(()=>{const e=[...document.querySelectorAll('#cards .card')].find(x=>x.textContent.includes(${JSON.stringify(walls[i])}));return e?e.textContent.trim():''})()`);
  console.log(walls[i], 'clicked', clicked, 'S.wall', st, 'card', cardTxt);
  ok('wall ' + walls[i] + ' state=' + i, st === i);
  ok('wall ' + walls[i] + ' card 使用中', cardTxt.includes('使用中'));
  await P.shot('wall-' + i + '-' + walls[i]);
}
// floors
const floors = ['木地板','大理石','水泥地'];
for (let i = 0; i < floors.length; i++) {
  await P.clickTextReal('#cards .card', floors[i]);
  await sleep(700);
  const st = await P.eval(`__maopi.state().floor`);
  console.log(floors[i], 'S.floor', st);
  ok('floor ' + floors[i] + ' state=' + i, st === i);
  await P.shot('floor-' + i + '-' + floors[i]);
}
// set a distinctive combo then reload: persistence
await P.clickTextReal('#cards .card', '雾霾蓝墙'); await sleep(500);
await P.clickTextReal('#cards .card', '水泥地'); await sleep(500);
await send('Page.reload', {}, P.sessionId);
await P.waitFor('window.__maopi&&window.__ld');
await P.waitFor('__ld.done');
await sleep(1200);
const after = await P.eval(`JSON.stringify({wall:__maopi.state().wall,floor:__maopi.state().floor,tpl:__maopi.state().tplStyle})`);
console.log('after reload', after);
ok('persist wall=1 floor=2 after reload', after.includes('"wall":1') && after.includes('"floor":2'));
await P.shot('99-after-reload');

// regression: user had 少女 template applied (tplStyle saved, pink wall/marble floor).
// Manual wall change must survive reload, not be overridden by template style on boot.
await P.eval(`__maopi.state().tplStyle='少女'`);
await P.clickTextReal('#tabs button, #tabs .tab, #tabs *', '墙面地板');
await sleep(500);
await P.clickTextReal('#cards .card', '深海蓝墙');
await sleep(700);
ok('tpl-save wall click state=5', await P.eval(`__maopi.state().wall`) === 5);
await P.shot('tpl-deepblue-before-reload');
await send('Page.reload', {}, P.sessionId);
await P.waitFor('window.__maopi&&window.__ld');
await P.waitFor('__ld.done');
await sleep(1200);
const tplAfter = await P.eval(`JSON.stringify(__maopi.roomStyle())`);
console.log('tpl-save after reload', tplAfter);
ok('tpl-save wall=5 survives reload (not reset to pink)', tplAfter.includes('"wall":5'));
ok('wall material hex is deep blue', tplAfter.includes('"wallHex":"39536b"'));
await P.shot('tpl-deepblue-after-reload');

// FP / enter-home walls must follow chosen wall color too
const btn = await P.eval(`(()=>{const e=document.getElementById('btnDoor');if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
ok('click 开门进屋', await P.clickAt(btn));
ok('fp active', await P.waitFor(`__maopi.fp()&&__maopi.fp().active`, 30000));
await sleep(3500);
const fpStyle = await P.eval(`JSON.stringify(__maopi.roomStyle())`);
console.log('fp style', fpStyle);
ok('fp wall hex matches chosen wall', fpStyle.includes('"fpWallHex":"39536b"'));
await P.shot('fp-deepblue-wall');

const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors', realErrors.length === 0);
if (realErrors.length) console.log(realErrors.join('\n'));
console.log(`wall-fix QA ${pass}/${pass + fail}`);
chrome.kill();
process.exit(fail ? 1 : 0);
