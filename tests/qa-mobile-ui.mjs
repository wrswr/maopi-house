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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9237',
  '--user-data-dir=/tmp/maopi-char-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9237/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
async function overflow(page){return page.eval(`({sw:document.documentElement.scrollWidth,iw:innerWidth,sh:document.documentElement.scrollHeight,ih:innerHeight})`)}
async function run(label,w,h,mobile,prefix){
 const P=await makePage(label,w,h,mobile);
 await send('Page.navigate',{url:URL},P.sessionId);
 await P.waitFor('window.__maopi&&window.__ld','boot');
 await P.waitFor('__ld.done','loaded',240000);
 await P.eval(`__maopi.state().coin=99999;__maopi.state().frag=9999;__maopi.state().smashCards=5`);
 await sleep(800);
 await P.clickEl('#mBtns button','跳过，我自己逛').catch(()=>{}); await sleep(500); // welcome modal
 let ov=await overflow(P); check(label+' home no h-overflow',ov.sw<=ov.iw+1,JSON.stringify(ov));
 await P.shot(prefix+'-01-home.jpg');
 // backpack / mall tab
 await P.clickEl('.tab','商城').catch(async()=>{await P.clickEl('.tab','背包')});
 await sleep(900); await P.shot(prefix+'-02-mall.jpg');
 const hallOpen=await P.eval(`document.getElementById('hall').classList.contains('open')`);
 if(hallOpen){await P.clickEl('#hallClose');await sleep(500);}
 // explore map
 await P.clickEl('#btnExplore'); await sleep(1000);
 await P.shot(prefix+'-03-china.jpg');
 // enter a province (click first cnTile with text 四川 if exists else first)
 await P.eval(`(()=>{const t=[...document.querySelectorAll('.cnTile')].find(e=>e.textContent.includes('四川'))||document.querySelector('.cnTile');if(t)t.click()})()`);
 await sleep(1200);
 // drill region cards until street grid visible
 for(let i=0;i<4;i++){
   const gridVis=await P.eval(`(()=>{const g=document.getElementById('gridViewport');return g&&g.offsetParent!==null&&document.querySelectorAll('.tile').length>0})()`);
   if(gridVis)break;
   const clicked=await P.eval(`(()=>{const c=document.querySelector('.regionCard');if(c){c.click();return c.textContent.slice(0,20)}return null})()`);
   console.log(label,'drill',clicked); await sleep(900);
 }
 ov=await overflow(P); check(label+' map no h-overflow',ov.sw<=ov.iw+1,JSON.stringify(ov));
 await P.shot(prefix+'-04-street.jpg');
 // dig a tile -> neighbor preview
 await P.eval(`(()=>{const t=[...document.querySelectorAll('.tile')];const mid=t[12]||t[0];if(mid)mid.click()})()`);
 await sleep(1200); await P.shot(prefix+'-05-preview.jpg');
 const prev=await P.eval(`document.getElementById('previewCard').textContent.slice(0,60)`);
 console.log(label,'preview:',prev);
 // back home, enter house character
 await P.clickEl('#btnHome'); await sleep(700);
 await P.clickEl('#btnDoor');
 await P.waitFor(`__maopi.fp().phase==='roam'`,'roam',60000).catch(()=>{});
 await sleep(900); await P.shot(prefix+'-06-character.jpg');
 const fp=await P.eval(`({phase:__maopi.fp().phase,view:__maopi.fp().view})`);
 check(label+' character roam',fp.phase==='roam',JSON.stringify(fp));
 ov=await overflow(P); check(label+' fp no h-overflow',ov.sw<=ov.iw+1,JSON.stringify(ov));
}
await run('portrait',390,844,true,'mobp');
await run('landscape',844,390,true,'mobl');
await run('desktop',1280,800,false,'desk');
check('console zero errors',errors.length===0,errors.slice(0,3).join(' | '));
const fail=results.filter(r=>!r[1]);
console.log(`\n${results.length-fail.length}/${results.length} pass`);
chrome.kill(); process.exit(fail.length?1:0);
