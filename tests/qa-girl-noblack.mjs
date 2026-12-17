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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9231',
  '--user-data-dir=/tmp/maopi-girl-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9231/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
await stage('load all 74', async () => {
  await P.waitFor('window.__maopi && window.__ld', 'boot');
  await P.waitFor('__ld.playable', 'playable');
  await P.waitFor('__ld.done', 'all loaded', 240000);
  check('74 catalog in hall count', await P.eval(`(()=>{__maopi.openHall();const t=document.getElementById('hallRes').textContent;document.getElementById('hallClose').click();return t})()`).then(t=>/74/.test(t)));
  await P.eval(`__maopi.state().coin=999999;__maopi.state().frag=99999`);
});
const TPLS=['少女','温馨','样板间','运动','猫奴','电竞'];
for (const name of TPLS) {
  await stage('template '+name, async () => {
    await P.clickEl('#tabs .tab','模板'); await sleep(400);
    await P.clickEl('#cards .card', name+'模板'); await sleep(600);
    const btns = await P.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent.trim()).join('/')`);
    if (/金币补齐/.test(btns)) await P.clickEl('#mBtns button','金币补齐');
    else await P.clickEl('#mBtns button','免费套用');
    await sleep(3000);
    const info = await P.eval(`({n:__maopi.placed().length,style:__maopi.state().tplStyle,
      ids:__maopi.placed().map(o=>o.userData.id)})`);
    console.log(name,'n='+info.n);
    check(name+' placed >=35', info.n>=35);
    check(name+' style', info.style===name);
    if(name==='少女'){
      for(const id of ['hanging_chair','vanity','cosmetics','clothes_rack','shoe_cabinet'])
        check('girl has '+id, info.ids.includes(id));
      check('girl no rocking_chair', !info.ids.includes('rocking_chair'));
      const cos = await P.eval(`(()=>{const o=__maopi.placed().find(o=>o.userData.id==='cosmetics');
        return{y:+o.position.y.toFixed(2),host:o.userData.hostRef?o.userData.hostRef.userData.id:null}})()`);
      console.log('cosmetics on vanity:',JSON.stringify(cos));
      check('cosmetics stacked on vanity', cos.host==='vanity'&&cos.y>0.6);
    }
    await P.shot('tplnb-'+name+'.jpg');
  });
}
await stage('mall search hanging chair + vanity buy place, cosmetics stack', async () => {
  // back to girl template first
  await P.clickEl('#tabs .tab','模板'); await sleep(400);
  await P.clickEl('#cards .card','少女模板'); await sleep(600);
  const btns = await P.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent.trim()).join('/')`);
  if (/金币补齐/.test(btns)) await P.clickEl('#mBtns button','金币补齐'); else await P.clickEl('#mBtns button','免费套用');
  await sleep(2500);
  await P.clickEl('#tabs .tab','商城'); await sleep(600);
  for (const [kw,id] of [['吊床','hanging_chair'],['梳妆台','vanity'],['晾衣架','clothes_rack']]) {
    await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value=${JSON.stringify(kw)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await sleep(500);
    check('search '+kw+' 1 card', await P.eval(`document.querySelectorAll('#hallGrid .hcard').length`)===1);
    await P.shot('tplnb-mall-'+id+'.jpg');
    await P.clickEl('#hallGrid .hcard',kw); await sleep(500);
    const before = await P.eval(`__maopi.bagCount(${JSON.stringify(id)})`);
    const hb = await P.eval(`[...document.querySelectorAll('#hpBtns button')].map(b=>b.textContent.trim()).join('/')`);
    if (/金币/.test(hb)) { await P.clickEl('#hpBtns button','金币'); await sleep(700); }
    check('bought '+id, await P.eval(`__maopi.bagCount(${JSON.stringify(id)})`)>=before+1);
    await P.clickEl('#hpBtns button','关闭'); await sleep(400);
  }
  // place cosmetics from backpack, drag onto vanity
  await P.eval(`__maopi.state().coin=999999`);
  await P.clickEl('#tabs .tab','商城'); await sleep(500);
  await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value='化妆品';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(500);
  await P.clickEl('#hallGrid .hcard','化妆品'); await sleep(500);
  const hb2 = await P.eval(`[...document.querySelectorAll('#hpBtns button')].map(b=>b.textContent.trim()).join('/')`);
  if (/金币购买/.test(hb2)) { await P.clickEl('#hpBtns button','金币购买'); await sleep(600); }
  await P.clickEl('#hpBtns button','摆进房间'); await sleep(900);
  const from = await P.proj('cosmetics', true);
  const to = await P.proj('vanity');
  await P.drag(from.x, from.y, to.x, to.y);
  await sleep(700);
  const after = await P.eval(`(()=>{const os=__maopi.placed().filter(o=>o.userData.id==='cosmetics');const o=os[os.length-1];
    return{y:+o.position.y.toFixed(2),host:o.userData.hostRef?o.userData.hostRef.userData.id:null}})()`);
  console.log('cosmetics drag stack:',JSON.stringify(after));
  check('cosmetics dragged onto vanity', after.host==='vanity'&&after.y>0.6, JSON.stringify(after));
  await P.shot('tplnb-cosmetics-on-vanity.jpg');
  await P.shot('tplnb-少女.jpg');
});
const M = await makePage('mobile', 390, 844, true);
await send('Page.navigate', { url: URL }, M.sessionId);
await stage('mobile girl template + mall', async () => {
  await M.waitFor('window.__maopi && __ld.playable', 'mobile playable');
  await M.eval(`__maopi.state().coin=999999;__maopi.state().frag=99999`);
  await M.clickEl('#tabs .tab','模板'); await sleep(500);
  await M.clickEl('#cards .card','少女模板'); await sleep(600);
  const btns = await M.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent.trim()).join('/')`);
  if (/金币补齐/.test(btns)) await M.clickEl('#mBtns button','金币补齐'); else await M.clickEl('#mBtns button','免费套用');
  await sleep(3000);
  check('mobile girl placed', await M.eval(`__maopi.placed().some(o=>o.userData.id==='hanging_chair')`));
  check('mobile no h-overflow', await M.eval(`document.documentElement.scrollWidth<=400`));
  await M.shot('tplnb-mobile-girl.jpg');
});
console.log('\nconsole errors:', errors.length, errors.slice(0,5).join(' | '));
check('console zero errors', errors.length===0);
const pass=results.filter(r=>r[1]).length;
console.log(`\nQA ${pass}/${results.length} pass`);
chrome.kill(); process.exit(results.some(r=>!r[1])?1:0);
