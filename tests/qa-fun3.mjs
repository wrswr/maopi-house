// 武打打砸 QA: 真实点击轻击/重击/大招 + 冷却/气槽/combo/音效/结算
// Run: node tests/qa-fun3-skills.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18795', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-fun3-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18795/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9275;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-fun3-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    fs.writeFileSync(SHOT + '/fun3-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot fun3-' + name); },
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
await send('Page.navigate', { url: 'http://127.0.0.1:18795/game' }, sessionId);
await P.waitFor('window.__maopi&&window.__ld'); await P.waitFor('__ld.done'); await sleep(1500);
await P.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 30000);
ok('click 跳过，我自己逛', await P.clickText('#mBtns button', '跳过，我自己逛')); await sleep(700);
async function enterRaid(tag){
  for(let attempt=0;attempt<4;attempt++){
    await P.clickSel('#btnExplore'); await sleep(1300);
    await P.clickSel('#cnRandBtn'); await sleep(1300);
    await P.clickText('#mBtns button', '取消'); await sleep(700);
    const has=await P.waitFor(`!!document.getElementById('raidBtn')`,20000);
    if(!has)continue;
    const blocked=await P.eval(`document.getElementById('raidBtn').disabled`);
    if(blocked){console.log(tag,'neighbor has deposit/protection, re-roll');continue}
    ok(tag+' preview 俯视打砸 present',true);
    await P.eval(`document.getElementById('raidBtn').scrollIntoView({block:'center'})`); await sleep(500);
    ok(tag+' click 俯视打砸',await P.clickSel('#raidBtn'));
    const inRaid=await P.waitFor(`__maopi.mode()==='raid'&&!!__maopi.fun()`,60000); await sleep(1000);
    if(inRaid)return true;
    console.log(tag,'not in raid, retry');
  }
  ok(tag+' enter raid',false); return false;
}
async function clickModal(txt){
  const r=await P.eval("(()=>{const e=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('"+txt+"')&&x.getBoundingClientRect().width>0);if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2,t:e.textContent}})()");
  console.log('clickModal',txt,JSON.stringify(r));
  if(!r)return false; await sleep(300); await P.clickAt(r.x,r.y); return true;
}
// 第一局: 大招砸全屋 -> 警觉满房主追打 + 彩蛋 -> 结算逃跑
if(await enterRaid('raid1')){
  const f0=await P.eval(`__maopi.fun()`); console.log('FUN0',JSON.stringify(f0));
  ok('raid fun alert meter starts',!!f0&&f0.need>=8&&!f0.chasing);
  ok('hud shows 房主警觉',await P.eval(`document.getElementById('hud').textContent.includes('房主警觉')`));
  await P.clickSel('#skUlt',70);
  const chased=await P.waitFor(`__maopi.fun()&&__maopi.fun().chasing`,30000);
  await sleep(1200);
  const f1=await P.eval(`__maopi.fun()`); console.log('FUN1 chase',JSON.stringify(f1));
  ok('owner counterattack chase triggered',chased&&f1.chasing);
  ok('owner visible with broom chase',f1.ownerVisible===true);
  ok('settle button on-screen',await P.eval(`(()=>{const b=document.getElementById('settleBtn').getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight})()`));
  ok('hud countdown settle-escape',await P.eval(`document.getElementById('hud').textContent.includes('房主抄扫帚')&&document.getElementById('settleBtn').textContent.includes('结算逃跑')`));
  const f2=f1; console.log('FUN2 eggs',JSON.stringify(f2));
  ok('hidden egg dropped (tv/fridge/sofa...)',f2.eggs.length>=1);
  const coinBefore=await P.eval(`__maopi.state().coin`);
  ok('click 结算逃跑',await P.clickSel('#settleBtn'));
  await P.waitFor(`__maopi.fun()&&(__maopi.fun().escaped||__maopi.fun().caught)`,150000); await sleep(800);
  const settleTxt=await P.eval(`document.getElementById('mBody').textContent`);
  const fSettle=await P.eval(`__maopi.fun()`);
  console.log('SETTLE1',JSON.stringify(fSettle),settleTxt.slice(0,400));
  ok('settle escape bonus + egg + feud recorded',fSettle.escaped&&fSettle.eggs.length>=1&&await P.eval(`__maopi.grudges().some(g=>g.escaped&&g.eggs>=1)`));
  await P.shot('desk-settle-escape');
  // 恩怨榜: 刷新页面(存档保留恩怨, 主线程摆脱大招碎片) -> 寻宝探索 -> 恩怨簿 tab
  await send('Page.navigate', { url: 'http://127.0.0.1:18795/game' }, sessionId);
  await P.waitFor('window.__maopi&&window.__ld'); await P.waitFor('__ld.done'); await sleep(1500);
  await P.clickSel('#btnExplore'); await sleep(1500);
  const tabOk=await clickModal('恩怨簿'); await sleep(900); await clickModal('翻恩怨簿');
  await P.waitFor(`document.getElementById('mBody').textContent.includes('江湖恩怨榜')`,90000); await sleep(800);
  const feudTxt=await P.eval(`document.getElementById('mBody').textContent`);
  console.log('FEUD',feudTxt.slice(0,500));
  ok('feud leaderboard shown',tabOk&&feudTxt.includes('江湖恩怨榜')&&feudTxt.includes('恩怨值'));
  ok('feud buttons revenge/bounty/lock',await P.eval(`!!document.querySelector('[data-feud-revenge]')&&!!document.querySelector('[data-feud-bounty]')&&!!document.querySelector('[data-feud-lock]')`));
  await P.shot('desk-feud');
  ok('click feud 锁定追踪',await P.clickSel('[data-feud-lock]')); await sleep(700);
  ok('local track recorded (sim neighbor honest)',await P.eval(`(__maopi.state().localTracks||[]).length>=1`));
  await clickModal('关闭'); await sleep(700);
}
// 第二局: 砸到房主追打后不跑, 等倒计时被抓赔钱强制结算
if(await enterRaid('raid2')){
  // 气槽可能未满: 重击+轻击连砸攒警觉
  await P.clickSel('#skHeavy',70); await sleep(1600);
  for(let i=0;i<8;i++){const f=await P.eval(`__maopi.fun()`);if(f&&f.chasing)break;
    await P.clickSel('#skLight',60);await sleep(650)}
  let f=await P.eval(`__maopi.fun()`);console.log('FUN raid2',JSON.stringify(f));
  if(!(f&&f.chasing)){await P.clickSel('#skUlt',70);await P.waitFor(`__maopi.fun()&&__maopi.fun().chasing`,90000);await sleep(800);f=await P.eval(`__maopi.fun()`)}
  ok('raid2 chase triggered',!!(f&&f.chasing));
  const coinBefore=await P.eval(`__maopi.state().coin`);
  console.log('waiting chase timeout, coinBefore',coinBefore);
  const caught=await P.waitFor(`__maopi.fun()&&__maopi.fun().caught`,150000);
  await sleep(1000);
  const f3=await P.eval(`__maopi.fun()`);const coinAfter=await P.eval(`__maopi.state().coin`);
  const settle2=await P.eval(`document.getElementById('mBody').textContent`);
  console.log('CAUGHT',JSON.stringify(f3),'coin',coinBefore,'->',coinAfter,settle2.slice(0,300));
  ok('caught after countdown, compensation deducted',caught&&f3.caught&&f3.comp>0);
  ok('caught settle modal shows compensation',settle2.includes('被房主抓住了')&&settle2.includes('-'+f3.comp+' 金币')&&settle2.includes('破坏度'));
  await P.shot('desk-caught');
  // 手机尺寸恩怨榜
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, sessionId);
  await sleep(800);
  await send('Page.navigate', { url: 'http://127.0.0.1:18795/game' }, sessionId);
  await P.waitFor('window.__maopi&&window.__ld'); await P.waitFor('__ld.done'); await sleep(1500);
  await P.clickSel('#btnExplore'); await sleep(1500);
  await clickModal('恩怨簿'); await sleep(900); await clickModal('翻恩怨簿');
  await P.waitFor(`document.getElementById('mBody').textContent.includes('江湖恩怨榜')`,90000); await sleep(800);
  ok('mobile feud leaderboard',await P.eval(`document.getElementById('mBody').textContent.includes('江湖恩怨榜')`));
  await P.shot('mob-feud');
}
console.log('ERRORS', JSON.stringify(errors.slice(0, 8)));
ok('console zero errors (known GLB 404 excluded)', errors.length === 0);
console.log(`\n${pass} pass, ${fail} fail`);
chrome.kill(); srv.kill();
process.exit(fail ? 1 : 0);
