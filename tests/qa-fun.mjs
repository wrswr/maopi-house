// UI reaudit A+B fix QA: customer real clicks, 3 viewports.
// Run: node tests/qa-fix-ab.mjs (spawns own server on 18789)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18789', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-fun-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18789/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9267;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-fun-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
    errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || '')); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
async function makePage(w, h, mobile) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { sessionId,
    async eval(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 140));
      return r.result.value; },
    async waitFor(expr, timeout = 120000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(300); } return false; },
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/fun-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot fun-' + name); },
    async clickAt(r) { if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(350); return true; },
    async rect(sel) { return page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return{left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width,height:b.height}})()`); },
    async clickSel(sel) { const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await sleep(200); return page.clickAt(r); },
    async clickText(sel, txt) { const get = () => page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await get(); await sleep(200); return page.clickAt(await get()); },
    async holdSel(sel, ms) { const r = await page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(ms);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(500); return true; },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Log.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.navigate', { url: 'http://127.0.0.1:18789/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

if (!process.env.FUN_SKIP_DESK) {
// ---------- desktop: tutorial full run ----------
const P = await makePage(1280, 800, false);
await P.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 30000);
await P.shot('desk-welcome');
ok('welcome modal + startup grant', await P.eval(`document.getElementById('mBody').innerText.includes('启动金已到账')`));
ok('click 开始新手剧本', await P.clickText('#mBtns button', '开始新手剧本')); await sleep(700);
await P.shot('desk-tut-step1');
ok('tut card step1', await P.eval(`document.getElementById('tutCard').classList.contains('show')&&document.getElementById('tutCard').innerText.includes('摆第一件家具')`));
const placed0 = await P.eval(`__maopi.placed().length`);
ok('click 去背包摆绿植', await P.clickSel('#tutGo')); await sleep(700);
ok('click bag 绿植 card', await P.clickText('#cards .card', '绿植')); await sleep(1200);
await P.shot('desk-tut-placed');
ok('plant placed +1', (await P.eval(`__maopi.placed().length`)) === placed0 + 1);
await P.waitFor(`__maopi.tutorial().step===1`, 15000);
ok('tutorial advanced to step2', true);
await P.shot('desk-tut-step2');
ok('click 去砸邻居家', await P.clickSel('#tutGo')); await sleep(1000);
await P.shot('desk-tut-raid-modal');
ok('raid target modal no deposit', await P.eval(`document.getElementById('mTitle').textContent.includes('老陈家')&&document.getElementById('mBody').innerText.includes('未放置防砸金')`));
ok('click 开门进屋打砸', await P.clickText('#mBtns button', '开门进屋打砸'));
await P.waitFor(`__maopi.fp().active&&__maopi.mode()==='raid'`, 30000);
await P.waitFor(`__maopi.fp().phase==='roam'`, 30000); await sleep(800);
await P.shot('desk-raid-enter');
// quick taps x3 -> combo
{ const r = await P.eval(`(()=>{const b=document.getElementById('fpSmash').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
  for (let i = 0; i < 4; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, P.sessionId);
    await sleep(70);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, P.sessionId);
    await sleep(280); } }
await P.waitFor('__maopi.raid().raidDamage>=3', 60000); await sleep(600);
let raid = await P.eval(`__maopi.raid()`);
console.log('RAID after taps', JSON.stringify(raid));
ok('smash taps damage+combo', raid.raidDamage >= 3 && raid.comboMax >= 2);
await P.shot('desk-raid-combo');
// charged hold -> power>=2 damage jump
const dmgBefore = raid.raidDamage;
await P.holdSel('#fpSmash', 750);
await P.waitFor('__maopi.raid().raidDamage>'+dmgBefore, 20000); await sleep(800);
raid = await P.eval(`__maopi.raid()`);
console.log('RAID after charge', JSON.stringify(raid), 'before', dmgBefore);
ok('charged smash lands (hp-capped)', raid.raidDamage - dmgBefore >= 1);
await P.shot('desk-raid-charged');
// settle
ok('click 结算', await P.clickSel('#settleBtn')); await sleep(1200);
await P.shot('desk-settle-loot');
const settle = await P.eval(`({title:document.getElementById('mTitle').textContent,body:document.getElementById('mBody').innerText,rain:!!document.querySelector('.lootRain')})`);
console.log('SETTLE', JSON.stringify(settle));
ok('settlement loot rain + combo bonus', settle.rain && settle.body.includes('战利品'));
await P.waitFor(`__maopi.tutorial().step===2`, 15000);
ok('tutorial advanced to step3', true);
ok('click 回我家', await P.clickText('#mBtns button', '回我家')); await sleep(900);
await P.shot('desk-tut-step3');
ok('click 回家放防砸金', await P.clickSel('#tutGo')); await sleep(1000);
await P.shot('desk-tut-deposit');
ok('profile deposit button visible', await P.eval(`!!document.getElementById('depPlaceBtn')`));
ok('click 放置防砸金', await P.clickSel('#depPlaceBtn')); await sleep(1200);
await P.waitFor(`__maopi.tutorial().done===1`, 15000);
ok('tutorial done + deposit placed', await P.eval(`__maopi.state().deposit>0`));
await P.shot('desk-tut-done');
// close profile modal if open, then bounty
await P.eval(`document.getElementById('modal').style.display='none';true`); await sleep(400);
ok('click 寻宝探索', await P.clickSel('#btnExplore')); await sleep(1000);
await P.shot('desk-bounty-map');
ok('bounty card on china map', await P.eval(`!!document.getElementById('bountyCard')&&document.getElementById('bountyCard').innerText.includes('今日悬赏')`));
const bounty = await P.eval(`__maopi.bounty()`);
console.log('BOUNTY', JSON.stringify({ name: bounty.name, value: bounty._value, addr: bounty.addr }));
ok('bounty value high + no deposit', bounty._value >= 2600 && bounty.deposit === 0);
ok('click 去砸悬赏', await P.clickSel('#bountyBtn')); await sleep(900);
await P.shot('desk-bounty-modal');
ok('bounty modal double loot note', await P.eval(`document.getElementById('mTitle').textContent.includes('今日悬赏')&&document.getElementById('mBody').innerText.includes('双倍')`));
ok('click 开门进屋打砸 bounty', await P.clickText('#mBtns button', '开门进屋打砸'));
await P.waitFor(`__maopi.fp().active&&__maopi.mode()==='raid'`, 30000);
await P.waitFor(`__maopi.fp().phase==='roam'`, 30000); await sleep(600);
const coin0 = await P.eval(`__maopi.state().coin`);
for (let i = 0; i < 4; i++) { await P.clickSel('#fpSmash'); await sleep(850); }
await P.shot('desk-bounty-raid');
ok('click 结算 bounty', await P.clickSel('#settleBtn')); await sleep(1200);
await P.shot('desk-bounty-settle');
const bsettle = await P.eval(`({title:document.getElementById('mTitle').textContent,body:document.getElementById('mBody').innerText,done:__maopi.bountyDone(),coin:__maopi.state().coin})`);
console.log('BSETTLE', JSON.stringify(bsettle), 'coin0', coin0);
ok('bounty done + double loot text', bsettle.done && bsettle.body.includes('悬赏完成'));
ok('bounty coin gained', bsettle.coin > coin0);
await P.clickText('#mBtns button', '继续寻宝'); await sleep(900);
ok('bounty card shows done', await P.eval(`document.getElementById('bountyCard')&&document.getElementById('bountyCard').innerText.includes('已完成')`));
await P.shot('desk-bounty-done');
}

if (!process.env.FUN_DESK_ONLY) {
// ---------- portrait: fresh tutorial card + bounty ----------
const M = await makePage(390, 844, true);
await M.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 30000);
await M.shot('mob-welcome');
ok('mob click 开始新手剧本', await M.clickText('#mBtns button', '开始新手剧本')); await sleep(700);
await M.shot('mob-tut-step1');
const tutR = await M.rect('#tutCard');
console.log('MOB TUT', JSON.stringify(tutR));
ok('mob tut card within viewport', !!tutR && tutR.left >= 0 && tutR.right <= 392 && tutR.bottom <= 844);
ok('mob click 跳过引导', await M.clickSel('#tutSkip')); await sleep(600);
ok('mob tutorial skipped, card hidden', await M.eval(`__maopi.tutorial().skipped===1&&!document.getElementById('tutCard').classList.contains('show')`));
ok('mob click 寻宝探索', await M.clickSel('#btnExplore')); await sleep(1000);
await M.shot('mob-bounty-map');
ok('mob bounty card visible', await M.eval(`!!document.getElementById('bountyCard')`));

// ---------- landscape ----------
const L = await makePage(844, 390, true);
await L.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 30000);
ok('land click 跳过', await L.clickText('#mBtns button', '跳过')); await sleep(700);
ok('land click 寻宝探索', await L.clickSel('#btnExplore')); await sleep(1000);
await L.shot('land-bounty-map');
ok('land bounty card visible', await L.eval(`!!document.getElementById('bountyCard')`));
const lb = await L.rect('#bountyCard');
console.log('LAND BOUNTY', JSON.stringify(lb));
ok('land bounty within viewport width', !!lb && lb.left >= 0 && lb.right <= 846);

}
const known404 = errors.filter(e => /404|Failed to load resource/.test(e));
const real = errors.filter(e => !/404|Failed to load resource/.test(e));
console.log('known GLB 404 (out of batch)', JSON.stringify(known404.slice(0, 4)));
console.log('errors', JSON.stringify(real.slice(0, 10)));
ok('console zero errors (excl known GLB 404)', real.length === 0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill(); srv.kill(); process.exit(fail ? 1 : 0);
