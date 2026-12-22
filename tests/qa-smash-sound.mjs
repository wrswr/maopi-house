// Smash sound QA: real clicks (tutorial raid taps + charge hold + settle, then top-down raid click)
// + AudioContext state / audio event log checks. Run: node tests/qa-smash-sound.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18791', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-sound-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18791/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9271;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-sound-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/404|favicon|glb/i.test(m.params.entry.text + (m.params.entry.url || '')))
    errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || '')); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { browserContextId } = await send('Target.createBrowserContext');
const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const P = { sessionId,
  async eval(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 140));
    return r.result.value; },
  async waitFor(expr, timeout = 90000) { const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await P.eval(expr)) return true; } catch (e) {} await sleep(300); } return false; },
  async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
    fs.writeFileSync(SHOT + '/smash-sound-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot smash-sound-' + name); },
  async clickAt(x, y, holdMs = 90) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
    await sleep(holdMs);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0 }, sessionId);
    await sleep(400); },
  async clickText(sel, txt) { const get = () => P.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
    await get(); await sleep(200); const r = await get(); if (!r) return false; await P.clickAt(r.x, r.y); return true; },
  async clickSel(sel, holdMs) { const r = await P.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`); await sleep(250);
    if (!r) return false; await P.clickAt(r.x, r.y, holdMs); return true; },
};
await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
await send('Page.navigate', { url: 'http://127.0.0.1:18791/game' }, sessionId);
await P.waitFor('window.__maopi&&window.__ld'); await P.waitFor('__ld.done'); await sleep(1500);

const audio = () => P.eval(`__maopi.audio()`);
let a0 = await audio();
console.log('AUDIO before gesture', JSON.stringify(a0));
ok('audio uncreated before first gesture (autoplay policy respected)', a0.state === 'uncreated');
ok('material mapping glass/metal/soft/wood', await P.eval(
  `__maopi.smashMaterial('tv')==='glass'&&__maopi.smashMaterial('fridge')==='metal'&&__maopi.smashMaterial('sofa')==='soft'&&__maopi.smashMaterial('coffee_table')==='wood'`));


if (process.env.SOUND_TOPDOWN_ONLY) {
  await P.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 30000);
  ok('click 跳过，我自己逛', await P.clickText('#mBtns button', '跳过，我自己逛')); await sleep(700);
  ok('audio running after gesture', (await audio()).state === 'running');
  ok('click 寻宝探索', await P.clickSel('#btnExplore')); await sleep(1500);
  ok('click 随机串门', await P.clickSel('#cnRandBtn')); await sleep(1500);
  await P.shot('desk-random-modal');
  ok('click 取消 (preview pane remains)', await P.clickText('#mBtns button', '取消')); await sleep(800);
  const hasRaidBtn = await P.waitFor(`!!document.getElementById('raidBtn')`, 20000);
  ok('preview 俯视打砸 button present', hasRaidBtn);
  if (hasRaidBtn) {
    ok('click 俯视打砸', await P.clickSel('#raidBtn'));
    await P.waitFor(`__maopi.mode()==='raid'`, 30000); await sleep(1200);
    ok('top-down raid mode', await P.eval(`__maopi.mode()==='raid'`));
    const hitsBefore = (await audio()).events.filter(e => e.type === 'hit').length;
    const pts = await P.eval(`(()=>{const{placed,camera,renderer,THREE}=__maopi;const r=renderer.domElement.getBoundingClientRect();
      return placed().filter(o=>o.userData.hp>0).map(o=>{const v=new THREE.Vector3();o.getWorldPosition(v);v.y+=.4;v.project(camera);
        return{x:r.left+(v.x*.5+.5)*r.width,y:r.top+(-v.y*.5+.5)*r.height,id:o.userData.id}}).filter(p=>p.x>r.left&&p.x<r.right&&p.y>r.top&&p.y<r.bottom)})()`);
    console.log('top-down click points', JSON.stringify(pts.slice(0, 6)));
    let landed = false;
    for (const p of pts) { await P.clickAt(p.x, p.y, 80); await sleep(350);
      if (await P.eval(`__maopi.raid().raidDamage>0`)) { landed = true; break; } }
    let a6 = await audio();
    console.log('AUDIO top-down', JSON.stringify(a6.events.slice(-6)));
    ok('top-down real click smash hit sound', landed && a6.events.filter(e => e.type === 'hit').length > hitsBefore);
    ok('top-down swing whoosh', a6.events.some(e => e.type === 'swing'));
    await P.shot('desk-topdown-smash');
  }
  console.log('ERRORS', JSON.stringify(errors.slice(0, 8)));
  ok('console zero errors (known GLB 404 excluded)', errors.length === 0);
  console.log(`\n${pass} pass, ${fail} fail`);
  chrome.kill(); srv.kill(); process.exit(fail ? 1 : 0);
}

// tutorial -> raid (real clicks, same path as qa-fun)
await P.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 30000);
ok('click 开始新手剧本 (gesture unlock)', await P.clickText('#mBtns button', '开始新手剧本')); await sleep(600);
let a1 = await audio(); console.log('AUDIO after gesture', a1.state, a1.sampleRate);
ok('AudioContext running after real click', a1.state === 'running' && a1.sampleRate > 0);
ok('click 去背包摆绿植', await P.clickSel('#tutGo')); await sleep(600);
ok('click bag 绿植', await P.clickText('#cards .card', '绿植')); await sleep(1000);
await P.waitFor(`__maopi.tutorial().step===1`, 15000);
ok('click 去砸邻居家', await P.clickSel('#tutGo')); await sleep(900);
ok('click 开门进屋打砸', await P.clickText('#mBtns button', '开门进屋打砸'));
await P.waitFor(`__maopi.fp().active&&__maopi.mode()==='raid'`, 30000);
await P.waitFor(`__maopi.fp().phase==='roam'`, 30000); await sleep(700);
await P.shot('desk-raid-enter');
// quick taps x4 on 挥锤砸
{ const r = await P.eval(`(()=>{const b=document.getElementById('fpSmash').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
  for (let i = 0; i < 4; i++) { await P.clickAt(r.x, r.y, 70); await sleep(250); } }
await P.waitFor('__maopi.raid().raidDamage>=3', 60000); await sleep(600);
let a2 = await audio();
console.log('AUDIO events after taps', JSON.stringify(a2.events));
ok('swing whoosh events fired', a2.events.filter(e => e.type === 'swing').length >= 2);
ok('hit events fired with material (low-fps queue may coalesce taps)', a2.events.filter(e => e.type === 'hit' && e.material).length >= 1);
await P.shot('desk-raid-combo');
// charged hold 750ms
const dmgBefore = await P.eval(`__maopi.raid().raidDamage`);
ok('hold 挥锤砸 charge', await P.clickSel('#fpSmash', 750));
await P.waitFor('__maopi.raid().raidDamage>' + dmgBefore, 30000); await sleep(700);
let a3 = await audio();
console.log('AUDIO events after charge', JSON.stringify(a3.events.slice(-8)));
ok('charge start/stop events', a3.events.some(e => e.type === 'charge-start') && a3.events.some(e => e.type === 'charge-stop'));
ok('charged hit power>=2', a3.events.some(e => e.type === 'hit' && e.power >= 2));
await P.shot('desk-raid-charged');
// material + broke supplement: smash present objects of each material via exposed smash()
const matRes = await P.eval(`(()=>{const want={glass:null,metal:null,soft:null,wood:null};
  for(const o of __maopi.placed()){const m=__maopi.smashMaterial(o.userData.id);if(!want[m]&&o.userData.hp>0)want[m]=o}
  const got={};for(const m in want){if(want[m]){__maopi.smash(want[m],1);got[m]=want[m].userData.id}}
  // broke: keep smashing one object at power 3 until removed
  let brokeId=null;const t=__maopi.placed().find(o=>o.userData.hp>0);
  if(t){brokeId=t.userData.id;for(let i=0;i<6&&__maopi.placed().includes(t);i++)__maopi.smash(t,3)}
  return{got,brokeId,ids:__maopi.placed().map(o=>o.userData.id)}})()`);
await sleep(600);
let a4 = await audio();
console.log('MATERIAL smash', JSON.stringify(matRes), 'hit mats', [...new Set(a4.events.filter(e => e.type === 'hit').map(e => e.material))]);
ok('at least 3 materials hit in raid layout', new Set(a4.events.filter(e => e.type === 'hit').map(e => e.material)).size >= 3);
ok('broke event fired', a4.events.some(e => e.type === 'hit' && e.broke));
// settle -> loot sound
ok('click 结算', await P.clickSel('#settleBtn')); await sleep(1300);
let a5 = await audio();
console.log('AUDIO events after settle', JSON.stringify(a5.events.slice(-5)), 'state', a5.state);
ok('loot sound on settle', a5.events.some(e => e.type === 'loot'));
ok('settle modal shown', await P.eval(`document.getElementById('modal').classList.contains('show')||document.getElementById('mTitle').textContent.length>0`));
await P.shot('desk-settle-loot');
// top-down raid: 继续寻宝 -> neighbor preview -> 俯视打砸 -> click furniture on canvas
ok('click 继续寻宝', await P.clickText('#mBtns button', '继续寻宝')); await sleep(1200);
if (await P.eval(`!!document.getElementById('tutSkip')`)) { ok('click 跳过引导 (unblock preview)', await P.clickSel('#tutSkip')); await sleep(600); }
const hasRaidBtn = await P.waitFor(`!!document.getElementById('raidBtn')`, 20000);
if (hasRaidBtn) {
  ok('click 俯视打砸', await P.clickSel('#raidBtn')); await P.waitFor(`__maopi.mode()==='raid'`, 30000); await sleep(1200);
  ok('top-down raid mode', await P.eval(`__maopi.mode()==='raid'`));
  const hitsBefore = (await audio()).events.filter(e => e.type === 'hit').length;
  // project each placed furniture to screen, real-click until damage lands
  const pts = await P.eval(`(()=>{const{placed,camera,renderer,THREE}=__maopi;const r=renderer.domElement.getBoundingClientRect();
    return placed().filter(o=>o.userData.hp>0).map(o=>{const v=new THREE.Vector3();o.getWorldPosition(v);v.y+=.4;v.project(camera);
      return{x:r.left+(v.x*.5+.5)*r.width,y:r.top+(-v.y*.5+.5)*r.height,id:o.userData.id}}).filter(p=>p.x>r.left&&p.x<r.right&&p.y>r.top&&p.y<r.bottom)})()`);
  console.log('top-down click points', JSON.stringify(pts.slice(0, 6)));
  let landed = false;
  for (const p of pts) { await P.clickAt(p.x, p.y, 80); await sleep(300);
    if (await P.eval(`__maopi.raid().raidDamage>0`)) { landed = true; break; } }
  let a6 = await audio();
  console.log('AUDIO top-down hits', a6.events.filter(e => e.type === 'hit').length, 'before', hitsBefore);
  ok('top-down real click smash hit sound', landed && a6.events.filter(e => e.type === 'hit').length > hitsBefore);
  await P.shot('desk-topdown-smash');
} else ok('top-down raid entry present', false);

console.log('ERRORS', JSON.stringify(errors.slice(0, 8)));
ok('console zero errors (known GLB 404 excluded)', errors.length === 0);
console.log(`\n${pass} pass, ${fail} fail`);
chrome.kill(); srv.kill();
process.exit(fail ? 1 : 0);
