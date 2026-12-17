// Fresh full playthrough QA (desktop + mobile 390px), real mouse where feasible.
// Run: node tests/qa-fresh-play.mjs  (spawns mock server + headless Chromium via CDP)
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACCT = 'tpl' + Date.now().toString(36);
const results = [];
const check = (name, cond, extra = '') => { results.push([name, !!cond]);
  console.log(cond ? 'PASS' : 'FAIL', name, extra); };

const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9227',
  '--user-data-dir=/tmp/maopi-tpl-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9227/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
        { type, x, y, button: 'left', buttons: btn, clickCount: 1, pointerType: 'mouse' }, sessionId);
    },
    async clickXY(x, y) { await page.mouse('mousePressed', x, y, 1); await sleep(60);
      await page.mouse('mouseReleased', x, y, 0); await sleep(350); },
    // real mouse click on first element matching selector (+optional text)
    async clickEl(sel, text = '') {
      const pt = await page.eval(`(()=>{const els=[...document.querySelectorAll(${JSON.stringify(sel)})]
        .filter(e=>e.offsetParent!==null||e.getClientRects().length);
        const e=${text ? `els.find(x=>x.textContent.includes(${JSON.stringify(text)}))` : 'els[0]'};
        if(!e)return null;e.scrollIntoView({block:'center'});
        const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,t:e.textContent.trim().slice(0,40)}})()`);
      if (!pt) throw new Error(label + ' not found: ' + sel + ' ' + text);
      await page.clickXY(pt.x, pt.y); return pt.t;
    },
    async clickBtn(text) { return page.clickEl('#mBtns button', text); },
    async drag(x1, y1, x2, y2) {
      await page.mouse('mousePressed', x1, y1, 1); await sleep(120);
      for (let i = 1; i <= 5; i++) { await page.mouse('mouseMoved', x1 + (x2 - x1) * i / 5, y1 + (y2 - y1) * i / 5, 1); await sleep(90); }
      await page.mouse('mouseReleased', x2, y2, 0); await sleep(500);
    },
    async proj(id, last = true) {
      return page.eval(`(()=>{const os=__maopi.placed().filter(o=>o.userData.id===${JSON.stringify(id)});
        const o=${last ? 'os[os.length-1]' : 'os[0]'};if(!o)return null;
        const v=o.position.clone();v.y+=0.35;v.project(__maopi.camera);
        const r=__maopi.renderer.domElement.getBoundingClientRect();
        return{x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height,
          px:o.position.x,py:o.position.y,pz:o.position.z,rot:o.rotation.y}})()`);
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride',
    { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  return page;
}
const URL = 'file://' + ROOT + '/src/index.html';

const stage = async (name, fn) => { console.log('\n== ' + name);
  try { await fn(); } catch (e) { check(name + ' (stage error)', false, e.message); } };
const P = await makePage('desktop');
await send('Page.navigate', { url: URL }, P.sessionId);
await stage('load all 70', async () => {
  await P.waitFor('window.__maopi && window.__ld', 'boot');
  await P.waitFor('__ld.playable', 'playable');
  await P.waitFor('__ld.done', 'all loaded', 180000);
  check('70 catalog in hall count', await P.eval(`(()=>{__maopi.openHall();const t=document.getElementById('hallRes').textContent;document.getElementById('hallClose').click();return t})()`).then(t=>/70/.test(t)));
  await P.eval(`__maopi.state().coin=999999;__maopi.state().frag=99999`);
  await P.shot('tplnew-00-home.jpg');
});
const TPLS=['样板间','少女','运动','猫奴','电竞','温馨'];
for (const name of TPLS) {
  await stage('template '+name, async () => {
    await P.clickEl('#tabs .tab','模板'); await sleep(400);
    await P.clickEl('#cards .card', name+'模板'); await sleep(600);
    const btns = await P.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent.trim()).join('/')`);
    console.log(name,'modal:',btns.slice(0,80));
    if (/金币补齐/.test(btns)) await P.clickEl('#mBtns button','金币补齐');
    else await P.clickEl('#mBtns button','免费套用');
    await sleep(2600);
    const info = await P.eval(`({n:__maopi.placed().length,wall:__maopi.state().wall,floor:__maopi.state().floor,style:__maopi.state().tplStyle})`);
    console.log(name, JSON.stringify(info));
    check(name+' placed >=35', info.n>=35, 'n='+info.n);
    check(name+' style applied', info.style===name);
    await P.shot('tplnew-'+name+'.jpg');
  });
}
await stage('mall search wind chime + fish tank buy place stack', async () => {
  await P.clickEl('#tabs .tab','商城'); await sleep(600);
  await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value='风铃';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(500);
  const cards = await P.eval(`document.querySelectorAll('#hallGrid .hcard').length`);
  check('search 风铃 1 card', cards===1, 'cards='+cards);
  await P.shot('tplnew-mall-windchime.jpg');
  await P.clickEl('#hallGrid .hcard','风铃'); await sleep(500);
  const ownBefore = await P.eval(`__maopi.bagCount('wind_chime')`);
  await P.clickEl('#hpBtns button','金币'); await sleep(700);
  check('bought wind_chime into bag', await P.eval(`__maopi.bagCount('wind_chime')`)===ownBefore+1);
  await P.clickEl('#hpBtns button','关闭'); await sleep(400);
  await P.eval(`document.getElementById('hallSearch').value='鱼缸';document.getElementById('hallSearch').dispatchEvent(new Event('input',{bubbles:true}))`);
  await sleep(500);
  check('search 鱼缸 1 card', await P.eval(`document.querySelectorAll('#hallGrid .hcard').length`)===1);
  await P.clickEl('#hallGrid .hcard','鱼缸'); await sleep(500);
  await P.clickEl('#hpBtns button','摆进房间'); await P.waitFor(`__maopi.placed().some(o=>o.userData.id==='fish_tank')`,'fish placed',30000); await sleep(500);
  check('fish tank placed', await P.eval(`__maopi.placed().some(o=>o.userData.id==='fish_tank')`));
  await P.shot('tplnew-fishtank-placed.jpg');
  // place wind chime from backpack and drag onto coffee table (stack)
  await P.clickEl('#tabs .tab','背包'); await sleep(400);
  const placedBefore = await P.eval(`__maopi.placed().filter(o=>o.userData.id==='wind_chime').length`);
  await P.eval(`(()=>{const c=[...document.querySelectorAll('#cards .card')].find(c=>c.textContent.includes('风铃'));c&&c.scrollIntoView()})()`);
  await sleep(300);
  await P.clickEl('#cards .card','风铃'); await sleep(700);
  check('wind chime placed from bag', await P.eval(`__maopi.placed().filter(o=>o.userData.id==='wind_chime').length`)===placedBefore+1);
  const from = await P.proj('wind_chime', true);
  const to = await P.proj('coffee_table');
  await P.drag(from.x, from.y, to.x, to.y);
  await sleep(600);
  const after = await P.eval(`(()=>{const os=__maopi.placed().filter(o=>o.userData.id==='wind_chime');const o=os[os.length-1];return{y:o.position.y,host:o.userData.hostRef?o.userData.hostRef.userData.id:null}})()`);
  console.log('wind chime stack:', JSON.stringify(after));
  check('wind chime stacked on table y>0.3', after.y>0.3, JSON.stringify(after));
  await P.shot('tplnew-windchime-stacked.jpg');
});
await stage('wall sticker snaps to wall', async () => {
  await P.eval(`__maopi.state().coin=999999`);
  await P.clickEl('#tabs .tab','商城'); await sleep(500);
  await P.eval(`document.getElementById('hallSearch').value='贴画';document.getElementById('hallSearch').dispatchEvent(new Event('input',{bubbles:true}))`);
  await sleep(500);
  await P.clickEl('#hallGrid .hcard','彩虹贴画'); await sleep(500);
  const btns = await P.eval(`[...document.querySelectorAll('#hpBtns button')].map(b=>b.textContent.trim()).join('/')`);
  if (/金币购买/.test(btns)) { await P.clickEl('#hpBtns button','金币购买'); await sleep(600); }
  await P.clickEl('#hpBtns button','摆进房间'); await sleep(800);
  await P.eval(`(()=>{const os=__maopi.placed().filter(o=>o.userData.id==='wall_sticker');const o=os[os.length-1];o.position.set(0,0,2.6);__maopi.select(o)})()`);
  await sleep(400);
  const from = await P.proj('wall_sticker', true);
  // project a back-wall point
  const to = await P.eval(`(()=>{const v=new __maopi.THREE.Vector3(-2,1.6,-4.0);v.project(__maopi.camera);const r=__maopi.renderer.domElement.getBoundingClientRect();return{x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}})()`);
  await P.drag(from.x, from.y, to.x, to.y-190);
  await sleep(600);
  const after = await P.eval(`(()=>{const os=__maopi.placed().filter(o=>o.userData.id==='wall_sticker');const o=os[os.length-1];return{y:+o.position.y.toFixed(2),z:+o.position.z.toFixed(2)}})()`);
  console.log('sticker:', JSON.stringify(after));
  check('sticker snapped on wall y~1.45', Math.abs(after.y-1.45)<0.05, JSON.stringify(after));
  await P.shot('tplnew-sticker-wall.jpg');
});
await stage('reload save keeps style', async () => {
  await send('Page.reload', {}, P.sessionId);
  await P.waitFor('window.__maopi && __ld.playable', 'playable after reload');
  await P.waitFor(`window.__maopi && __maopi.state().tplStyle==='温馨'`,'style persisted',60000);
  check('tplStyle persisted', true);
});
const M = await makePage('mobile', 390, 844, true);
await send('Page.navigate', { url: URL }, M.sessionId);
await stage('mobile templates + mall', async () => {
  await M.waitFor('window.__maopi && __ld.playable', 'mobile playable');
  await M.eval(`__maopi.state().coin=999999;__maopi.state().frag=99999`);
  await M.clickEl('#tabs .tab','模板'); await sleep(600);
  await M.shot('tplnew-mobile-templates.jpg');
  check('mobile no h-overflow', await M.eval(`document.documentElement.scrollWidth<=400`));
  await M.clickEl('#tabs .tab','商城'); await sleep(700);
  await M.shot('tplnew-mobile-mall.jpg');
  check('mobile mall cards >20', await M.eval(`document.querySelectorAll('#hallGrid .hcard').length`)>20);
});
console.log('\nconsole errors:', errors.length, errors.slice(0,5).join(' | '));
check('console zero errors', errors.length===0);
const pass=results.filter(r=>r[1]).length;
console.log(`\nQA ${pass}/${results.length} pass`);
chrome.kill(); process.exit(results.some(r=>!r[1])?1:0);
