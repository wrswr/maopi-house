// 打砸结算卡片 QA: 真打一局结算 + 最坏情况(被抓+3彩蛋+恩怨)桌面/手机截图
// Run: node tests/qa-settle-card.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18796', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-settle-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18796/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9276;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-settle-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    fs.writeFileSync(SHOT + '/fun3-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot settle-' + name); },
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
await send('Page.navigate', { url: 'http://127.0.0.1:18796/game' }, sessionId);
await P.waitFor('window.__maopi&&window.__ld'); await P.waitFor('__ld.done'); await sleep(1500);
await P.waitFor(`document.getElementById('mTitle').textContent.includes('开局一间毛坯房')`, 30000);
ok('click 跳过，我自己逛', await P.clickText('#mBtns button', '跳过，我自己逛')); await sleep(700);
async function enterRaid(tag){
  for(let attempt=0;attempt<10;attempt++){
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

const settleInfo=()=>P.eval(`(()=>{const box=document.querySelector('#modal .box'),b=box.getBoundingClientRect();
 const btns=[...document.querySelectorAll('#mBtns button')].map(x=>x.getBoundingClientRect());
 return{title:document.getElementById('mTitle').textContent,text:document.getElementById('mBody').textContent.replace(/\s+/g,' ').trim(),
  settleBox:box.classList.contains('settleBox'),hero:!!document.querySelector('.settleHero strong'),
  heroTxt:document.querySelector('.settleHero strong')?.textContent||'',
  cards:document.querySelectorAll('.lootCard').length,rows:document.querySelectorAll('.settleRow').length,
  boxH:Math.round(b.height),scrollH:box.scrollHeight,clientH:box.clientHeight,
  inView:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight,
  btnsInView:btns.length>=2&&btns.every(r=>r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight),
  btnsSideBySide:btns.length>=2&&Math.abs(btns[0].top-btns[1].top)<4}})()`);
// 真打一局: 大招 -> 追打 -> 结算逃跑 -> 卡片弹窗
if(await enterRaid('raid')){
  await P.clickSel('#skUlt',70);
  await P.waitFor(`__maopi.fun()&&__maopi.fun().chasing`,30000); await sleep(1000);
  ok('click 结算逃跑',await P.clickSel('#settleBtn'));
  await P.waitFor(`document.querySelector('#modal .box').classList.contains('settleBox')`,60000); await sleep(900);
  const info=await settleInfo(); console.log('SETTLE',JSON.stringify(info));
  ok('real settle card hero+loot+rows',info.settleBox&&info.hero&&info.cards>=1&&info.rows>=1);
  ok('real settle no long doc phrases',!/没有事后补救|记得提前结算逃跑|去恩怨簿可复仇/.test(info.text));
  ok('real settle fits desktop no scroll',info.inView&&info.btnsInView&&info.scrollH<=info.clientH+2);
  ok('buttons side by side',info.btnsSideBySide);
  await P.shot('desk-real');
  // 同一弹窗切手机尺寸
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},sessionId);
  await sleep(900);
  const mob=await settleInfo(); console.log('SETTLE-MOB',JSON.stringify(mob));
  ok('real settle fits mobile no scroll',mob.inView&&mob.btnsInView&&mob.scrollH<=mob.clientH+2);
  await P.shot('mob-real');
}
// 最坏情况复刻用户截图: 50% 18连砸 碎片6 金币184 彩蛋x3 被抓185 恩怨121
const worst=`(()=>{const rows=
  __maopi.settleRow('🎁','枕头红包','+90 金币','good')
 +__maopi.settleRow('🎁','扶手椅下硬币','+64 金币','good')
 +__maopi.settleRow('🎁','电视后私房钱','+168 金币','good')
 +__maopi.settleRow('🧹','被房主抓住了','-185 金币','bad','下次警觉满先逃')
 +__maopi.settleRow('📕','恩怨+1 · 年夜饭大户家','死对头 121','','你砸他家2次 · 他抓到你2次赔了311金币 · 彩蛋4个');
 __maopi.settleModal('🔨 砸完了！',__maopi.settleHTML({target:'年夜饭大户家 · 没放防砸金',pct:.5,combo:18,comboBonus:54,frag:6,coin:184,rows,note:'不赎回 · 他家受损降级'}),
  [['回我家',null],['继续寻宝',null]]);return true})()`;
await P.eval(worst); await sleep(800);
let w=await settleInfo(); console.log('WORST-MOB',JSON.stringify(w));
ok('worst-case mobile fits no scroll',w.inView&&w.btnsInView&&w.scrollH<=w.clientH+2&&w.rows===5&&w.cards===2);
await P.shot('mob-worst');
await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false},sessionId);
await sleep(900);
w=await settleInfo(); console.log('WORST-DESK',JSON.stringify(w));
ok('worst-case desktop fits no scroll',w.inView&&w.btnsInView&&w.scrollH<=w.clientH+2);
await P.shot('desk-worst');
// 横屏小屏
await send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:2,mobile:true},sessionId);
await sleep(900);
w=await settleInfo(); console.log('WORST-LAND',JSON.stringify(w));
ok('worst-case landscape buttons reachable',w.btnsInView);
await P.shot('land-worst');
console.log('ERRORS',JSON.stringify(errors.slice(0,8)));
ok('console zero errors',errors.length===0);
console.log(`\n${pass} pass, ${fail} fail`);
chrome.kill(); srv.kill();
process.exit(fail?1:0);
