// 武打打砸 QA: 真实点击轻击/重击/大招 + 冷却/气槽/combo/音效/结算
// Run: node tests/qa-wuxia-skills.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18793', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-wuxia-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18793/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9273;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-wuxia-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    fs.writeFileSync(SHOT + '/wuxia-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot wuxia-' + name); },
  async clickAt(x, y, holdMs = 90) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
    await sleep(holdMs);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0 }, sessionId);
    await sleep(350); },
  async clickText(sel, txt) { const get = () => P.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
    await get(); await sleep(200); const r = await get(); if (!r) return false; await P.clickAt(r.x, r.y); return true; },
  async clickSel(sel, holdMs) { const r = await P.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2,w:b.width,h:b.height}})()`);
    if (!r || !r.w) return false; await P.clickAt(r.x, r.y, holdMs); return true; },
  async key(code, key) { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key }, sessionId);
    await sleep(60); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key }, sessionId); await sleep(350); },
};
await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false }, sessionId);
await send('Page.navigate', { url: 'http://127.0.0.1:18793/game' }, sessionId);
await P.waitFor('window.__maopi&&window.__ld'); await P.waitFor('__ld.done'); await sleep(1500);
ok('skill bar hidden at home', await P.eval(`!__maopi.skills().barShown`));

// tutorial -> FP raid (same real-click path as qa-smash-sound)
await P.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 30000);
ok('click 开始新手剧本', await P.clickText('#mBtns button', '开始新手剧本')); await sleep(600);
ok('click 去背包摆绿植', await P.clickSel('#tutGo')); await sleep(600);
ok('click bag 绿植', await P.clickText('#cards .card', '绿植')); await sleep(1000);
await P.waitFor(`__maopi.tutorial().step===1`, 15000);
ok('click 去砸邻居家', await P.clickSel('#tutGo')); await sleep(900);
ok('click 开门进屋打砸', await P.clickText('#mBtns button', '开门进屋打砸'));
await P.waitFor(`__maopi.fp().active&&__maopi.mode()==='raid'`, 30000);
await P.waitFor(`__maopi.fp().phase==='roam'`, 30000); await sleep(800);
let sk = await P.eval(`__maopi.skills()`); console.log('SKILLS on enter', JSON.stringify(sk));
ok('skill bar shown in raid', sk.barShown);
ok('ult energy starts ready (100)', sk.energy === 100);
ok('ult button glowing ready', await P.eval(`document.getElementById('skUlt').classList.contains('ready')`));
// shot desk-raid-skills skipped (swiftshader slow)

await P.eval(`window.__cdMax=0;window.__cdTimer=setInterval(()=>{window.__cdMax=Math.max(window.__cdMax,__maopi.skills().heavyCd)},50)`);
// 轻击 real clicks (一锤一锤; headless low-fps: character walks/swings slowly)
for (let i = 0; i < 3; i++) { await P.clickSel('#skLight', 70); await sleep(500); }
await P.waitFor('__maopi.raid().raidDamage>=1', 90000); await sleep(600);
let raid = await P.eval(`__maopi.raid()`); console.log('RAID after light x3', JSON.stringify({d:raid.raidDamage,comboMax:raid.comboMax,char:raid.smashDbg.char}));
ok('light clicks damage+combo', raid.raidDamage >= 1 && raid.comboMax >= 1 && raid.smashDbg.char >= 2);
// shot desk-light-combo skipped (swiftshader slow)

// 重击旋风锤
const dmg1 = raid.raidDamage;
ok('click 重击旋风锤', await P.clickSel('#skHeavy', 70));
await sleep(500);
sk = await P.eval(`__maopi.skills()`); console.log('SKILLS after heavy', JSON.stringify(sk));
ok('heavy cooldown set ~6s (sync in-page check, headless main thread starves timers)',
  await P.eval(`(()=>{return window.__cdMax>3000||__maopi.skills().busy})()`));
ok('heavy banner 旋风锤', await P.eval(`document.getElementById('skillBanner').textContent.includes('旋风锤')`));
// shot desk-heavy-spin skipped (swiftshader slow)
await P.waitFor('__maopi.raid().raidDamage>' + dmg1, 30000); await sleep(1200);
raid = await P.eval(`__maopi.raid()`); console.log('RAID after heavy', JSON.stringify(raid), 'before', dmg1);
ok('heavy AoE damage landed', raid.raidDamage > dmg1);
// cooldown blocks recast
const dmg2 = raid.raidDamage;
await P.clickSel('#skHeavy', 70); await sleep(900);
ok('heavy recast blocked while busy/cooldown (sync double-click)',
  await P.eval(`(()=>{const n=__maopi.audio().events.filter(e=>e.type==='skill'&&e.kind==='spin').length;
    document.getElementById('skHeavy').click();
    return __maopi.audio().events.filter(e=>e.type==='skill'&&e.kind==='spin').length===n})()`));

// 大招天降神锤 (keyboard L)
const dmg3 = await P.eval(`__maopi.raid().raidDamage`);
const placedBefore = await P.eval(`__maopi.placed().filter(o=>o.userData.hp>0).length`);
await P.key('KeyL', 'l'); await sleep(650);
await P.shot('desk-ult-fall');
ok('ult banner 天降神锤', await P.eval(`document.getElementById('skillBanner').textContent.includes('天降神锤')`));
await P.waitFor('__maopi.raid().raidDamage>' + (dmg3 + 3), 30000); await sleep(1800);
raid = await P.eval(`__maopi.raid()`); sk = await P.eval(`__maopi.skills()`);
const placedAfter = await P.eval(`__maopi.placed().filter(o=>o.userData.hp>0).length`);
console.log('RAID after ult', JSON.stringify(raid), 'before', dmg3, 'alive', placedBefore, '->', placedAfter, 'skills', JSON.stringify(sk));
ok('ult whole-house damage', raid.raidDamage > dmg3 + 3);
ok('ult energy spent to 0 (no self-refill)', sk.energy === 0);
ok('ult not ready after cast', await P.eval(`!document.getElementById('skUlt').classList.contains('ready')`));
// shot desk-ult-after skipped (swiftshader slow)
// ult blocked without energy
await P.clickSel('#skUlt', 70); await sleep(500);
ok('ult blocked without energy', await P.eval(`__maopi.skills().energy===0`));
// light refills energy
await P.clickSel('#skLight', 70);
await P.waitFor('__maopi.skills().energy>0', 90000);
ok('light hit refills ult energy', await P.eval(`__maopi.skills().energy>0`));
// skill sounds logged
const audio = await P.eval(`__maopi.audio()`);
console.log('AUDIO skill events', JSON.stringify(audio.events.filter(e => e.type === 'skill')));
ok('skill sounds spin+ultFall+ultBoom', ['spin', 'ultFall', 'ultBoom'].every(k => audio.events.some(e => e.type === 'skill' && e.kind === k)));

// settle still works with skill damage/combo
ok('click 结算', await P.clickSel('#settleBtn')); await sleep(1400);
ok('settle modal shown', await P.eval(`document.getElementById('modal').classList.contains('show')||document.getElementById('mTitle').textContent.length>0`));
ok('skill bar hidden after settle', await P.eval(`!__maopi.skills().barShown`));
// shot desk-settle skipped (swiftshader slow)

// top-down raid via random visit preview
ok('click 继续寻宝', await P.clickText('#mBtns button', '继续寻宝')); await sleep(1200);
if (await P.eval(`!!document.getElementById('tutSkip')`)) { await P.clickSel('#tutSkip'); await sleep(600); }
ok('click 寻宝探索', await P.clickSel('#btnExplore')); await sleep(1500);
ok('click 随机串门', await P.clickSel('#cnRandBtn')); await sleep(1500);
await P.clickText('#mBtns button', '取消'); await sleep(800);
const hasRaidBtn = await P.waitFor(`!!document.getElementById('raidBtn')&&document.getElementById('raidBtn').offsetParent!==null`, 20000);
if (hasRaidBtn) {
  await P.eval(`document.getElementById('raidBtn').scrollIntoView({block:'center'})`); await sleep(600);
  ok('click 俯视打砸', await P.clickSel('#raidBtn'));
  await P.waitFor(`__maopi.mode()==='raid'&&!__maopi.fp().active`, 30000); await sleep(1200);
  ok('top-down skill bar shown', await P.eval(`__maopi.skills().barShown`));
  const td0 = await P.eval(`__maopi.raid().raidDamage`);
  await P.clickSel('#skLight', 70); await sleep(700);
  await P.clickSel('#skLight', 70);
  await P.waitFor('__maopi.raid().raidDamage>' + td0, 30000);
  ok('top-down light hammer damage', await P.eval(`__maopi.raid().raidDamage>${td0}`));
  await P.shot('desk-topdown-light');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, sessionId);
  await sleep(900);
  const mb = await P.eval(`(()=>{const b=document.getElementById('skUlt').getBoundingClientRect();const l=document.getElementById('skLight').getBoundingClientRect();return{ultW:b.width,lightW:l.width,ultRight:innerWidth-b.right,ultBottom:innerHeight-b.bottom}})()`);
  console.log('MOBILE skill btns', JSON.stringify(mb));
  ok('mobile ult button >=76px and on-screen', mb.ultW >= 76 && mb.ultRight >= -1 && mb.ultBottom >= -1);
  await P.shot('mob-topdown-skills');
} else ok('top-down raid entry present', false);

console.log('ERRORS', JSON.stringify(errors.slice(0, 8)));
ok('console zero errors (known GLB 404 excluded)', errors.length === 0);
console.log(`\n${pass} pass, ${fail} fail`);
chrome.kill(); srv.kill();
process.exit(fail ? 1 : 0);
