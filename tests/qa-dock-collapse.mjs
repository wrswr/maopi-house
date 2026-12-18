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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9241',
  '--user-data-dir=/tmp/maopi-dock-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9241/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
const dockState = P => P.eval(`(()=>{const d=document.getElementById('dock'),t=document.getElementById('dockToggle');
 const r=e=>{const b=e.getBoundingClientRect();return{top:b.top,bottom:b.bottom,left:b.left,right:b.right,w:b.width,h:b.height}};
 return{collapsed:d.classList.contains('collapsed'),dockH:d.offsetHeight,viewH:document.getElementById('view').clientHeight,
  cardsVis:getComputedStyle(document.getElementById('cards')).display!=='none',
  tabsVis:getComputedStyle(document.getElementById('tabs')).display!=='none',
  label:document.getElementById('dockToggleTxt').textContent,aria:t.getAttribute('aria-expanded'),
  saved:(JSON.parse(localStorage.getItem('maopi_diy')||'{}').dockCollapsed)||0,
  handle:r(t),nav:r(document.getElementById('btnHome')),zoom:r(document.getElementById('camZoom')),
  dockDisp:getComputedStyle(d).display,sw:document.documentElement.scrollWidth,iw:innerWidth}})()`);
async function run(label,w,h,mobile,prefix,full){
 const P=await makePage(label,w,h,mobile);
 await send('Page.navigate',{url:URL},P.sessionId);
 await P.waitFor('window.__maopi&&window.__ld','boot');
 await P.waitFor('__ld.playable','loaded',240000);
 await sleep(2500);
 let st=await dockState(P);
 check(label+' starts expanded',!st.collapsed&&st.cardsVis&&st.label==='收起家具',JSON.stringify(st));
 await P.shot(prefix+'-dock-expanded.jpg');
 const expH=st.dockH,expView=st.viewH;
 await P.clickEl('#dockToggle');
 await P.waitFor(`document.getElementById('dock').style.height===''`,'dock anim done',20000); await sleep(250);
 st=await dockState(P);
 check(label+' collapsed hides tabs+cards',st.collapsed&&!st.cardsVis&&!st.tabsVis&&st.label==='展开家具'&&st.aria==='false',JSON.stringify(st));
 check(label+' collapsed dock shorter, room taller',st.dockH<expH-40&&st.viewH>expView+40,`dock ${expH}->${st.dockH} view ${expView}->${st.viewH}`);
 check(label+' collapsed state saved',st.saved===1,'saved='+st.saved);
 check(label+' no h-overflow collapsed',st.sw<=st.iw+1,`sw=${st.sw} iw=${st.iw}`);
 check(label+' handle fully in viewport',st.handle.top>=0&&st.handle.bottom<=h+1,`handleBottom=${st.handle.bottom} vh=${h}`);
 if(mobile&&h>w)check(label+' handle clear of bottom nav',st.handle.bottom<=st.nav.top+2,`handleBottom=${st.handle.bottom} navTop=${st.nav.top}`);
 check(label+' handle clear of magnifier',st.handle.right<st.zoom.left||st.handle.bottom<st.zoom.top||st.handle.top>st.zoom.bottom,
   `handle=${JSON.stringify(st.handle)} zoom=${JSON.stringify(st.zoom)}`);
 await P.shot(prefix+'-dock-collapsed.jpg');
 if(full){
   // persistence across reload
   await send('Page.reload',{},P.sessionId);
   await P.waitFor('window.__maopi&&window.__ld','reboot');
   await P.waitFor('__ld.playable','reloaded',240000);
   await sleep(1500); st=await dockState(P);
   check(label+' collapsed persists after reload',st.collapsed&&!st.cardsVis&&st.dockH<expH-40,JSON.stringify({dockH:st.dockH,expH}));
   await P.shot(prefix+'-dock-collapsed-reload.jpg');
   // explore mode hides dock entirely; back home keeps collapsed state
   await P.clickEl('#btnExplore'); await sleep(900); st=await dockState(P);
   check(label+' explore hides dock',st.dockDisp==='none','disp='+st.dockDisp);
   await P.clickEl('#btnHome'); await sleep(800); st=await dockState(P);
   check(label+' back home still collapsed',st.collapsed&&st.dockDisp!=='none',JSON.stringify({collapsed:st.collapsed,disp:st.dockDisp}));
 }
 await P.clickEl('#dockToggle');
 await P.waitFor(`document.getElementById('dock').style.height===''`,'dock anim done',20000); await sleep(250);
 st=await dockState(P);
 check(label+' expanded again',!st.collapsed&&st.cardsVis&&st.label==='收起家具'&&st.saved===0,JSON.stringify(st));
 check(label+' expanded height restored',Math.abs(st.dockH-expH)<=3,`dock ${st.dockH} vs ${expH}`);
 await P.shot(prefix+'-dock-reexpanded.jpg');
}
await run('portrait',390,844,true,'mobp',true);
await run('landscape',844,390,true,'mobl',false);
await run('desktop',1280,800,false,'desk',false);
check('console zero errors',errors.length===0,errors.slice(0,3).join(' | '));
const fail=results.filter(r=>!r[1]);
console.log(`\n${results.length-fail.length}/${results.length} pass`);
chrome.kill(); process.exit(fail.length?1:0);
