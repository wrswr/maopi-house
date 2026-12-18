// Dock collapse/expand QA: portrait 390x844, landscape 844x390, desktop 1280x800.
// Run: node tests/qa-dock-collapse.mjs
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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9247',
  '--user-data-dir=/tmp/maopi-selbar-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9247/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
const barState = P => P.eval(`(()=>{const b=document.getElementById('selBar'),r=b.getBoundingClientRect();
 return{show:b.classList.contains('show'),disp:getComputedStyle(b).display,left:r.left,top:r.top,right:r.right,bottom:r.bottom,
  w:r.width,h:r.height,name:document.getElementById('selName').textContent,
  btns:[...b.querySelectorAll('button')].map(x=>x.textContent.trim()),
  inDock:!!b.closest('#dock'),sw:document.documentElement.scrollWidth,iw:innerWidth,ih:innerHeight}})()`);
async function run(label,w,h,mobile,prefix){
 const P=await makePage(label,w,h,mobile);
 await send('Page.navigate',{url:URL},P.sessionId);
 await P.waitFor('window.__maopi&&window.__ld','boot');
 await P.waitFor('__ld.playable','loaded',240000);
 await P.waitFor('__ld.done','all loaded',240000).catch(()=>{});
 await sleep(2500);
 let st=await barState(P);
 check(label+' bar hidden when nothing selected',!st.show||st.disp==='none',JSON.stringify(st));
 const pt=await P.proj('sofa')||await P.proj('coffee_table');
 check(label+' sofa projected',!!pt,JSON.stringify(pt));
 await P.clickXY(pt.x,pt.y); await sleep(600);
 st=await barState(P);
 check(label+' bar shows beside model',st.show&&st.disp!=='none'&&!st.inDock,JSON.stringify(st));
 check(label+' only 4 buttons no copy',st.btns.length===4&&st.btns.join(',').includes('左转')&&st.btns.join(',').includes('删除')&&!st.btns.join(',').includes('复制'),st.btns.join(','));
 check(label+' bar inside viewport',st.left>=0&&st.right<=w+1&&st.top>=0&&st.bottom<=h+1,JSON.stringify(st));
 const cx=(st.left+st.right)/2,cy=(st.top+st.bottom)/2;
 check(label+' bar near model not bottom dock',Math.hypot(cx-pt.x,cy-pt.y)<260&&st.bottom<h-60,`barC=${cx},${cy} model=${pt.x},${pt.y} ih=${h}`);
 check(label+' no h-overflow',st.sw<=st.iw+1,`sw=${st.sw} iw=${st.iw}`);
 await P.shot(prefix+'.jpg');
 // rotate via floating button
 const before=await P.eval(`__maopi.placed().find(o=>o.userData.id==='sofa')?.rotation.y`);
 await P.clickEl('#rotR'); await sleep(400);
 const after=await P.eval(`__maopi.placed().find(o=>o.userData.id==='sofa')?.rotation.y`);
 check(label+' rotate button works',before===undefined||Math.abs(after-before)>0.1,`${before} -> ${after}`);
 // collapse dock: bar still usable
 await P.clickEl('#dockToggle'); await sleep(700);
 st=await barState(P);
 check(label+' bar visible with dock collapsed',st.show&&st.disp!=='none',JSON.stringify(st));
 await P.shot(prefix+'-collapsed.jpg');
 await P.clickEl('#dockToggle'); await sleep(700);
 // deselect by clicking empty corner of canvas
 await P.clickXY(36,120); await sleep(500);
 st=await barState(P);
 check(label+' bar hides after deselect',!st.show||st.disp==='none',JSON.stringify(st));
}
await run('portrait',390,844,true,'toolbar-portrait');
await run('landscape',844,390,true,'toolbar-landscape');
await run('desktop',1280,800,false,'toolbar-desktop');
check('console zero errors',errors.length===0,errors.slice(0,3).join(' | '));
const fail=results.filter(r=>!r[1]);
console.log(`\n${results.length-fail.length}/${results.length} pass`);
chrome.kill(); process.exit(fail.length?1:0);
