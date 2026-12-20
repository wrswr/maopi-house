// Real-mouse customer path: 底部坞模板Tab -> 逐套点模板卡 -> 补齐/免费套用 -> 截图.
// Run: node tests/qa-templates-v2.mjs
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
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9253',
  '--user-data-dir=/tmp/maopi-tplv2-profile-'+Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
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
  const P = { sessionId,
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 120));
      return r.result.value;
    },
    async waitFor(expr, timeout = 120000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await P.eval(expr)) return true; } catch (e) {} await sleep(300); }
      return false;
    },
    async shot(name) {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }, sessionId);
      fs.writeFileSync(SHOT + '/template-v2-' + name + '.jpg', Buffer.from(r.data, 'base64'));
      console.log('shot template-v2-' + name);
    },
    async mouse(x, y, type, buttons = 0) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mousePressed' ? 1 : 0 }, sessionId);
    },
    async realClick(x, y) {
      await P.mouse(x, y, 'mouseMoved'); await sleep(60);
      await P.mouse(x, y, 'mousePressed', 1); await sleep(90);
      await P.mouse(x, y, 'mouseReleased', 0); await sleep(120);
    },
    async rectOf(expr) {
      return P.eval(`(()=>{const e=${expr};if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,left:r.left,top:r.top}})()`);
    },
    async clickEl(expr, label) {
      const r = await P.rectOf(expr);
      if (!r) { ok('click ' + label + ' (element found)', false); return false; }
      await P.realClick(r.x, r.y); return true;
    },
    async drag(x1, y1, x2, y2) {
      await P.mouse(x1, y1, 'mouseMoved'); await sleep(60);
      await P.mouse(x1, y1, 'mousePressed', 1);
      for (let i = 1; i <= 10; i++) { await P.mouse(x1 + (x2 - x1) * i / 10, y1 + (y2 - y1) * i / 10, 'mouseMoved', 1); await sleep(40); }
      await P.mouse(x2, y2, 'mouseReleased', 0); await sleep(200);
    },
  };
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
  await P.waitFor('window.__maopi&&window.__ld');
  await P.waitFor('__ld.done');
  await sleep(900);
  return P;
}
const byText = (sel, txt) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>e.getClientRects().length).find(e=>e.textContent.includes(${JSON.stringify(txt)}))`;



const TPLS=[['温馨','wenxin'],['样板间','yangban'],['少女','shaonv'],['运动','yundong'],['猫奴','maonu'],['电竞','dianjing']];
async function applyTpl(P,name,slug,label){
  await P.clickEl(byText('#tabs .tab','模板'),'模板Tab'); await sleep(700);
  if(label==='desk'&&slug==='wenxin') await P.shot('desk-00-template-tab');
  await P.clickEl(byText('#cards .card',name+'模板'),name+'模板卡'); await sleep(800);
  const m=await P.eval(`({title:document.getElementById('mTitle').textContent,btns:[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent)})`);
  console.log(label,name,m);
  const btn=m.btns.find(b=>b.includes('免费套用'))||m.btns.find(b=>b.includes('金币补齐'));
  ok(label+' '+name+' confirm modal', !!btn);
  await P.clickEl(byText('#mBtns button',btn.includes('免费')?'免费套用':'金币补齐并套用'),'确认套用');
  const done=await P.waitFor(`__maopi.placed().length>=40`,90000);
  await sleep(1600);
  const st=await P.eval(`({placed:__maopi.placed().length,ids:[...new Set(__maopi.placed().map(o=>o.userData.id))],modal:document.getElementById('modal').style.display})`);
  console.log(label,name,st.placed,st.ids.join(','));
  ok(label+' '+name+' applied placed>=40', done&&st.placed>=40);
  ok(label+' '+name+' modal closed', st.modal!=='flex');
  await P.shot(label+'-'+slug);
  return st;
}
const P=await makePage(1280,800,false);await P.eval(`__maopi.state().coin=999999;__maopi.state().frag=99999`);
for(const [name,slug] of TPLS) await applyTpl(P,name,slug,'desk');
await P.clickEl(byText('#tabs .tab','模板'),'模板Tab'); await sleep(700);
await P.shot('desk-07-template-tab-newthumbs');
const M=await makePage(390,844,true);await M.eval(`__maopi.state().coin=999999;__maopi.state().frag=99999`);
await applyTpl(M,'少女','shaonv','mob');
await applyTpl(M,'电竞','dianjing','mob');
const realErrors=errors.filter(e=>!/ERR_ABORTED|EventSource/.test(e));
ok('console zero errors',realErrors.length===0);
if(realErrors.length)console.log(realErrors.join('\n'));
console.log(`templates v2 QA ${pass}/${pass+fail}`);
chrome.kill();process.exit(fail?1:0);
