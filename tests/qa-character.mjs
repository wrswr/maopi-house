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

const stage = async (name, fn) => { console.log('\n== ' + name);
  try { await fn(); } catch (e) { check(name + ' (stage error)', false, e.message); } };

const P = await makePage('desktop');
await send('Page.navigate', { url: URL }, P.sessionId);
await stage('load', async () => {
  await P.waitFor('window.__maopi && window.__ld', 'boot');
  await P.waitFor('__ld.playable', 'playable');
  await P.waitFor('__ld.done', 'all loaded', 240000);
  await P.eval(`__maopi.state().coin=999999;__maopi.state().frag=99999;__maopi.state().smashCards=5`);
  // welcome modal (new player) blocks clicks: dismiss via its real button
  await P.clickBtn('跳过，我自己逛').catch(()=>{}); await sleep(500);
  check('loaded', true);
});
await stage('dress up in profile', async () => {
  await P.eval(`__maopi.openProfile()`); await sleep(600);
  await P.clickEl('.profTab[data-proftab="look"]'); await sleep(500); // 装扮 pane (swatches hidden on 概览)
  const n = await P.eval(`document.querySelectorAll('.lookSw').length`);
  check('look swatches 24', n === 24, 'n=' + n);
  await P.clickEl('.lookSw[data-look="top"][data-color="#e58bb0"]'); await sleep(700);
  await P.clickEl('.lookSw[data-look="hair"][data-color="#b56a8a"]'); await sleep(700);
  const look = await P.eval(`__maopi.state().look`);
  check('look saved pink top+hair', look.top === '#e58bb0' && look.hair === '#b56a8a', JSON.stringify(look));
  await P.shot('char-01-profile-dress.jpg');
  await P.clickBtn('关闭'); await sleep(400);
});
await stage('enter home third person walk', async () => {
  await P.clickEl('#btnDoor'); await P.waitFor(`__maopi.fp().phase==='roam'`,'home roam',60000); await sleep(800);
  const st = await P.eval(`({phase:__maopi.fp().phase,view:__maopi.fp().view,
    vis:__maopi.chars().player.g.visible,
    px:__maopi.chars().player.g.position.x,pz:__maopi.chars().player.g.position.z})`);
  console.log('home char', JSON.stringify(st));
  check('third person char visible roam', st.phase === 'roam' && st.view === 'third' && st.vis);
  await P.shot('char-02-home-third.jpg');
  const before = await P.eval(`({x:__maopi.fp().pos.x,z:__maopi.fp().pos.z})`);
  await P.eval(`__maopi.fp().keys.KeyW=true`);
  await P.waitFor(`Math.hypot(__maopi.fp().pos.x-(${0}+0),0)>=0&&Math.abs(__maopi.fp().pos.z-1.8)>0.55`,'walk dist',60000).catch(()=>{});
  await P.eval(`__maopi.fp().keys.KeyW=false`);
  const after = await P.eval(`({x:__maopi.fp().pos.x,z:__maopi.fp().pos.z,
    leg:__maopi.chars().player.legL.rotation.x})`);
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  console.log('walk moved', moved.toFixed(2));
  check('WASD walk moves character', moved > 0.5);
  await P.shot('char-03-home-walk.jpg');
  await P.clickEl('#fpView'); await sleep(600);
  check('first person hides char', await P.eval(`__maopi.fp().view==='first'&&!__maopi.chars().player.g.visible`));
  await P.clickEl('#fpView'); await sleep(600);
  check('back to third', await P.eval(`__maopi.fp().view==='third'&&__maopi.chars().player.g.visible`));
  await P.clickEl('#fpExit'); await sleep(600);
  check('exit hides char', await P.eval(`!__maopi.fp().active&&!__maopi.chars().player.g.visible`));
});
await stage('neighbor raid char smash + owner talk', async () => {
  // fabricate a neighbor tile via map state if present, else minimal tile object
  const ok = await P.eval(`(()=>{const t={kind:'neighbor',name:'朵朵家',tpl:'少女',
    addr:{prov:'广东',city:'广州',district:'越秀区',town:'洪桥街道',community:'阳光花园',building:2,unit:1,room:601},
    intro:'温馨小家，欢迎来做客！',value:3000};
    __maopi.enterNeighborFP(t,3000,false);return true})()`);
  check('enter neighbor raid', ok);
  await P.waitFor(`__maopi.fp().phase==='roam'`,'raid roam',60000); await sleep(800);
  const st = await P.eval(`({mode:__maopi.mode(),phase:__maopi.fp().phase,
    ownerVis:__maopi.chars().owner.g.visible,
    smashBtn:document.getElementById('fpSmash').style.display})`);
  console.log('raid state', JSON.stringify(st));
  check('raid mode owner visible smash btn', st.mode === 'raid' && st.ownerVis && st.smashBtn !== 'none');
  await P.shot('char-04-neighbor-owner.jpg');
  // walk to owner to trigger talk bubble
  await P.eval(`(()=>{const o=__maopi.chars().owner.g.position;
    __maopi.fp().pos.x=o.x+1.2;__maopi.fp().pos.z=o.z+0.6})()`);
  await sleep(1200);
  const bubble = await P.eval(`document.getElementById('talkBubble').className+'|'+document.getElementById('talkBubble').textContent`);
  console.log('bubble:', bubble.slice(0, 90));
  check('talk bubble near owner', bubble.startsWith('show') && bubble.includes('朵朵家'));
  await P.shot('char-05-talk-bubble.jpg');
  await P.clickEl('#tbTalk'); await sleep(700);
  const modalT = await P.eval(`document.getElementById('mTitle').textContent`);
  check('negotiate modal', modalT.includes('当面交涉'), modalT);
  await P.clickBtn('继续逛逛'); await sleep(500);
  // smash via button: character walks to nearest furniture and swings
  const dmg0 = await P.eval(`__maopi.raid().raidDamage`);
  await P.clickEl('#fpSmash');
  await P.waitFor(`__maopi.raid().raidDamage>${dmg0}`, 'smash damage', 30000);
  check('char walked and smashed furniture', true);
  await P.shot('char-06-smashing.jpg');
  await P.clickEl('#fpSmash');
  await P.waitFor(`__maopi.raid().raidDamage>${dmg0 + 1}`, 'second smash', 30000);
  check('second smash', true);
  await P.clickEl('#fpExit'); await sleep(800);
});
await stage('mobile joystick', async () => {
  const M = await makePage('mobile', 390, 844, true);
  await send('Page.navigate', { url: URL }, M.sessionId);
  await M.waitFor('window.__maopi && __ld.playable', 'mobile playable', 120000);
  await M.waitFor('__ld.done', 'mobile loaded', 240000);
  await M.clickEl('#btnDoor'); await M.waitFor(`__maopi.fp().phase==='roam'`,'mobile roam',60000); await sleep(800);
  const st = await M.eval(`({phase:__maopi.fp().phase,vis:__maopi.chars().player.g.visible,
    sw:document.documentElement.scrollWidth})`);
  console.log('mobile', JSON.stringify(st));
  check('mobile third person char', st.phase === 'roam' && st.vis);
  check('mobile no h-overflow', st.sw <= 392, 'sw=' + st.sw);
  const before = await M.eval(`({x:__maopi.fp().pos.x,z:__maopi.fp().pos.z})`);
  await M.eval(`__maopi.fp().joyY=-1`); await sleep(9000);
  await M.eval(`__maopi.fp().joyY=0`);
  const after = await M.eval(`({x:__maopi.fp().pos.x,z:__maopi.fp().pos.z})`);
  check('mobile joystick walks', Math.hypot(after.x - before.x, after.z - before.z) > 0.4);
  await M.shot('char-07-mobile.jpg');
});
const passed = results.filter(r => r[1]).length;
console.log(`\nQA character: ${passed}/${results.length} pass, console errors: ${errors.length}`);
errors.slice(0, 8).forEach(e => console.log('ERR', e.slice(0, 220)));
chrome.kill();
process.exit(passed === results.length && errors.length === 0 ? 0 : 1);
