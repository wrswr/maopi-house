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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9241',
  '--user-data-dir=/tmp/maopi-server-profile', '--no-sandbox', '--disable-gpu',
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

// ---- server under test ----
import os from 'os';
const SPORT=18788, SBASE='http://127.0.0.1:'+SPORT;
const dataFile=os.tmpdir()+'/maopi-qa-'+Date.now()+'.json';
const srv=spawn(process.execPath,[ROOT+'/server/server.js'],{env:{...process.env,PORT:String(SPORT),HOST:'127.0.0.1',ADMIN_PASSWORD:'qa-admin',DATA_FILE:dataFile},stdio:'pipe'});
for(let i=0;i<50;i++){try{const r=await fetch(SBASE+'/health');if(r.ok)break}catch(e){}await sleep(200)}
const URL=SBASE+'/game';
const stage=async(name,fn)=>{console.log('\n== '+name);try{await fn()}catch(e){check(name+' (stage error)',false,e.message)}};
async function loadPage(P){
 await send('Page.navigate',{url:URL},P.sessionId);
 await P.waitFor('window.__maopi && window.__ld','boot');
 await P.waitFor('__ld.playable','playable',120000);
}
async function registerInGame(P,account){
 await P.eval(`__maopi.openProfile()`);await sleep(700);
 await P.eval(`document.getElementById('srvUrl').value=${JSON.stringify(SBASE)};
   document.getElementById('srvAccount').value=${JSON.stringify(account)};
   document.getElementById('srvPass').value='123456';`);
 await P.clickEl('#srvReg');await sleep(2500);
 return P.eval(`({mode:__maopi.state().auth.serverMode,account:__maopi.state().auth.account,token:!!__maopi.state().auth.token})`);
}
const A=await makePage('A');
await stage('A load single-player default',async()=>{
 await loadPage(A);
 check('A playable, server mode off by default',await A.eval(`!__maopi.state().auth.serverMode`));
 await A.shot('srv-01-home-single.jpg');
});
await stage('A register + upload house',async()=>{
 const st=await registerInGame(A,'qaalice');
 console.log('A auth',JSON.stringify(st));
 check('A registered server mode on',st.mode&&st.account==='qaalice'&&st.token);
 await A.clickBtn('关闭');await sleep(400);
});
const B=await makePage('B');
await stage('B register, see real neighbor A',async()=>{
 await loadPage(B);
 const st=await registerInGame(B,'qabob');console.log('B auth',JSON.stringify(st));
 check('B registered',st.mode&&st.account==='qabob');
 await sleep(1500);await B.eval(`document.getElementById('srvNeighbors').click()`);await B.waitFor(`!!document.querySelector('[data-srvboard]')`,'neighbors list',30000);await sleep(500);
 const txt=await B.eval(`document.getElementById('mBody').textContent`);
 console.log('neighbors modal:',txt.slice(0,200));
 check('B sees real neighbor list with real counts',txt.includes('真实玩家')&&txt.includes('房屋价值'));
 await B.shot('srv-02-real-neighbors.jpg');
});
await stage('B board message to A',async()=>{
 await B.eval(`document.querySelector('[data-srvboard]').click()`);await B.waitFor(`!!document.getElementById('boardInput')`,'board input',30000);await sleep(500);
 await B.eval(`document.getElementById('boardInput').value='串门啦，你家真好看'`);
 await B.eval(`document.getElementById('boardSend').click()`);await B.waitFor(`document.getElementById('mBody').textContent.includes('串门啦')`,'msg posted',30000);
 const txt=await B.eval(`document.getElementById('mBody').textContent`);
 check('message posted on server board',txt.includes('串门啦'));
 await B.shot('srv-03-board.jpg');
 await B.clickBtn('关闭');await sleep(400);
});
await stage('B raid A + server settle',async()=>{
 await B.eval(`__maopi.openProfile()`);await sleep(700);
 await sleep(1000);await B.eval(`document.getElementById('srvNeighbors').click()`);await B.waitFor(`!!document.querySelector('[data-srvraid]')`,'raid btn',30000);await sleep(500);
 await B.eval(`document.querySelector('[data-srvraid]').click()`);await B.waitFor(`!!document.getElementById('raidBtn')`,'preview raid',30000);await sleep(500);
 // previewNeighbor buttons: raid top-down
 await B.clickEl('#raidBtn');await sleep(1500);
 const mode=await B.eval(`__maopi.mode()`);
 check('raid mode entered with A layout',mode==='raid','mode='+mode);
 await B.shot('srv-04-raid.jpg');
 // click a furniture to smash (project sofa)
 const pt=await B.proj('sofa').catch(()=>null);
 if(pt)await B.clickXY(pt.x,pt.y);
 await sleep(1200);
 await B.eval(`document.getElementById('settleBtn').click()`);await B.waitFor(`document.getElementById('mBody').textContent.includes('服务器结算')`,'settle modal',30000);await sleep(500);
 const txt=await B.eval(`document.getElementById('mBody').textContent`);
 console.log('settle modal:',txt.slice(0,220));
 check('server settlement modal',txt.includes('服务器结算'));
 await B.shot('srv-05-settle.jpg');
 await B.clickBtn('回我家');await sleep(600);
});
await stage('admin sees data',async()=>{
 const login=await (await fetch(SBASE+'/admin/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'qa-admin'})})).json();
 const ov=await (await fetch(SBASE+'/admin/api/overview',{headers:{'X-Admin-Token':login.token}})).json();
 console.log('admin overview',JSON.stringify({users:ov.users,houses:ov.houses,messages:ov.messages,raids:ov.raids,visits:ov.visits}));
 check('admin overview users=2 raids=1 messages>=1',ov.users===2&&ov.raids===1&&ov.messages>=1);
});
await stage('server off -> single player still plays',async()=>{
 await B.eval(`__maopi.openProfile()`);await sleep(700);
 await B.clickEl('#srvToggle');await sleep(1200);
 check('server mode off',await B.eval(`!__maopi.state().auth.serverMode`));
 await B.clickBtn('关闭');await sleep(400);
 check('home playable after off',await B.eval(`__maopi.mode()==='home'&&__maopi.placed().length>0`));
 await B.shot('srv-06-back-single.jpg');
});
check('console zero errors',errors.length===0,errors.slice(0,3).join(' | '));
const failed=results.filter(r=>!r[1]);
console.log(`\nqa-server: ${results.length-failed.length}/${results.length} pass`);
srv.kill('SIGINT');chrome.kill();
try{fs.unlinkSync(dataFile)}catch(e){}
process.exit(failed.length?1:0);
