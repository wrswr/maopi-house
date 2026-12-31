// Player bounty QA: customer real clicks (publish escrow / accept+smash+claim / expiry refund / own bounty not acceptable), 3 viewports.
// Run: node tests/qa-bounty.mjs (spawns own server on 18794)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18794', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-bounty-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18794/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9284;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-bounty-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
  const page = { sessionId, targetId,
    async eval(expr) { let lastErr;
      for (let attempt = 0; attempt < 4; attempt++) {
        try { const r = await Promise.race([send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId),
            sleep(45000).then(() => { throw new Error('eval timeout << ' + expr.slice(0, 80)); })]);
          if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 140));
          return r.result.value;
        } catch (e) { lastErr = e; if (!/eval timeout/.test(e.message)) throw e; await sleep(1500); } }
      throw lastErr; },
    async waitFor(expr, timeout = 120000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(300); } return false; },
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, sessionId);
      fs.writeFileSync(SHOT + '/bounty-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot bounty-' + name); },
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
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 1 : 0.6, mobile }, sessionId);
  await send('Page.navigate', { url: 'http://127.0.0.1:18794/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

async function skipTutorial(P){
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`).catch(()=>{});await sleep(300);
}

// QA_SEGMENT=land 只跑横屏段(低负载复跑用,桌面/竖屏已过时避免整脚本超时)
const LAND_ONLY=process.env.QA_SEGMENT==='land';let M=null;
if(!LAND_ONLY){
// ---------- desktop ----------
const P = await makePage(1024, 700, false);
await skipTutorial(P);
await P.eval(`(()=>{const S=__maopi.state();S.coin=5000;S.frag=999;return true})()`);
ok('click 寻宝探索', await P.clickSel('#btnExplore')); await sleep(1200);
await P.shot('desk-map');
ok('daily+player bounty cards on china map', await P.eval(`!!document.getElementById('bountyCard')&&!!document.getElementById('pbountyCard')&&document.getElementById('pbountyCard').innerText.includes('玩家悬赏')&&document.getElementById('pbountyCard').innerText.includes('单机模拟可接 3 单')`));
ok('click 悬赏榜', await P.clickSel('[data-explore-tab="pbounty"]'),await P.clickSel('#pbountyBtn')); await sleep(900);
await P.shot('desk-list');
const listInfo = await P.eval(`({title:document.getElementById('mTitle').textContent,body:document.getElementById('mBody').innerText,accepts:document.querySelectorAll('[data-pbaccept]').length,hasForm:!!document.getElementById('pbPublish')})`);
console.log('LIST', JSON.stringify({title:listInfo.title,accepts:listInfo.accepts,hasForm:listInfo.hasForm}));
ok('bounty list sim note + 3 accept + publish form', listInfo.title.includes('玩家悬赏') && listInfo.body.includes('单机模拟悬赏') && listInfo.accepts===3 && listInfo.hasForm);
ok('deposit bounty shows smash-card rule', listInfo.body.includes('已放防砸金') && listInfo.body.includes('需打砸卡突破'));
// publish 500 (+50 fee)
const coin0 = await P.eval(`__maopi.state().coin`);
ok('click chip 500', await P.clickSel('[data-pbchip="500"]')); await sleep(300);
ok('cost line shows escrow total 550', await P.eval(`(document.getElementById('pbCost')?.innerText||'').includes('预付 550')`));
ok('click 预付发布', await P.clickSel('#pbPublish')); await sleep(900);
await P.shot('desk-published');
const pub = await P.eval(`({coin:__maopi.state().coin,mine:__maopi.pbounties().map(b=>({reward:b.reward,fee:b.fee,status:b.status,target:b.target.name,ttlH:Math.round((b.expiresAt-b.createdAt)/3600000)})),body:document.getElementById('mBody').innerText,ownBtn:(()=>{const b=document.querySelector('[data-pbown]');return b?{text:b.textContent,disabled:b.disabled}:null})()})`);
console.log('PUBLISH', JSON.stringify(pub), 'coin0', coin0);
ok('publish deducts reward+fee 550', pub.coin === coin0 - 550);
ok('mine open 24h listed', pub.mine.length===1 && pub.mine[0].status==='open' && pub.mine[0].ttlH===24 && pub.body.includes('我发布的'));
ok('own bounty not acceptable (disabled)', !!pub.ownBtn && pub.ownBtn.disabled && pub.ownBtn.text.includes('自己发的'));
// accept first sim bounty (no deposit) and smash in FP
const sim0 = await P.eval(`(()=>{const b=__maopi.pbSim()[0];return{id:b.id,reward:b.reward,publisher:b.publisher,target:b.target.name,deposit:b.target.deposit}})()`);
console.log('SIM0', JSON.stringify(sim0));
ok('first sim bounty no deposit', sim0.deposit===0);
ok('click 接单去砸', await P.clickSel('[data-pbaccept="'+sim0.id+'"]')); await sleep(1000);
await P.shot('desk-accept');
ok('accept modal shows escrow reward', await P.eval(`document.getElementById('mTitle').textContent.includes('玩家悬赏')&&document.getElementById('mBody').innerText.includes('预付托管赏金 ${sim0.reward}')`));
ok('click 俯视打砸', await P.clickText('#mBtns button','俯视打砸'));
await P.waitFor(`__maopi.mode()==='raid'&&!!document.getElementById('settleBtn')`,60000);
await sleep(1500);
const pts = await P.eval(`(()=>{const v=new __maopi.THREE.Vector3();
 const r=__maopi.renderer.domElement.getBoundingClientRect();
 return __maopi.placed().filter(o=>o.userData.hp>0).slice(0,12).map(o=>{
  v.set(o.position.x,0.5,o.position.z).project(__maopi.camera);
  return {x:r.left+(v.x*0.5+0.5)*r.width,y:r.top+(-v.y*0.5+0.5)*r.height};})
  .filter(p=>p.x>r.left+30&&p.x<r.right-30&&p.y>r.top+60&&p.y<r.bottom-40)})()`);
console.log('SMASH PTS', JSON.stringify(pts));
for (const pt of pts){ await P.clickAt(pt); await sleep(700);
  if (await P.eval(`__maopi.raid().raidDamage>0`).catch(()=>false)) break; }
await P.waitFor('__maopi.raid().raidDamage>0',60000);
const raid = await P.eval(`__maopi.raid()`);
console.log('RAID', JSON.stringify(raid));
ok('smash damage >0', raid.raidDamage>0);
await P.shot('desk-raid');
const coin1 = await P.eval(`__maopi.state().coin`);
ok('click 结算', await P.clickSel('#settleBtn')); await sleep(1300);
await P.shot('desk-settle');
const settle = await P.eval(`({title:document.getElementById('mTitle').textContent,body:document.getElementById('mBody').innerText,coin:__maopi.state().coin})`);
console.log('SETTLE', JSON.stringify(settle), 'coin1', coin1);
ok('settle pays bounty reward text', settle.body.includes('玩家悬赏')&&settle.body.includes('+'+sim0.reward+' 金币'));
ok('coin gained at least reward', settle.coin >= coin1 + sim0.reward);
ok('click 继续寻宝', await P.clickText('#mBtns button','继续寻宝')); await sleep(1000);
ok('reopen 悬赏榜', await P.clickSel('[data-explore-tab="pbounty"]'),await P.clickSel('#pbountyBtn')); await sleep(800);
ok('completed sim bounty marked done', await P.eval(`(()=>{const b=document.querySelector('[data-pbaccept="${sim0.id}"]');return !!b&&b.disabled&&b.textContent.includes('已完成')})()`));
await P.shot('desk-done');
// expiry refund simulation: move my bounty expiry into the past, reopen map
ok('close list', await P.clickText('#mBtns button','关闭')); await sleep(500);
const coin2 = await P.eval(`(()=>{const S=__maopi.state();S.pbounties[0].expiresAt=Date.now()-1000;return S.coin})()`);
ok('click 寻宝探索 (map open checks expiry)', await P.clickSel('#btnExplore')); await sleep(1200);
const refund = await P.eval(`({coin:__maopi.state().coin,status:__maopi.pbounties()[0].status,toast:document.getElementById('toast').textContent})`);
console.log('REFUND', JSON.stringify(refund), 'coin2', coin2);
ok('expiry refunds reward 500 (fee kept)', refund.coin===coin2+500 && refund.status==='refunded');
await P.shot('desk-refund-map');
ok('open list shows refunded', await P.clickSel('[data-explore-tab="pbounty"]'),await P.clickSel('#pbountyBtn')); await sleep(800);
ok('refunded status text', await P.eval(`document.getElementById('mBody').innerText.includes('到期未完成，赏金已退回')`));
await P.shot('desk-refund-list');
await P.clickText('#mBtns button','关闭'); await sleep(400);

// ---------- mobile portrait ----------
await send('Target.closeTarget', { targetId: P.targetId }).catch(()=>{});
M = await makePage(390, 844, true);
await skipTutorial(M);
await M.eval(`(()=>{const S=__maopi.state();S.coin=5000;return true})()`).catch(()=>{});
ok('mob click 寻宝探索', await M.clickSel('#btnExplore')); await sleep(1200);
await M.shot('mob-map');
const mr = await M.rect('#pbountyCard');
console.log('MOB PB CARD', JSON.stringify(mr));
ok('mob player bounty card within viewport', !!mr && mr.left>=0 && mr.right<=392);
ok('mob click 悬赏榜', await M.clickSel('[data-explore-tab="pbounty"]'),await M.clickSel('#pbountyBtn')); await sleep(900);
await M.shot('mob-list');
const mbox = await M.rect('#modal .box');
console.log('MOB MODAL', JSON.stringify(mbox));
ok('mob bounty list modal within viewport', !!mbox && mbox.left>=0 && mbox.right<=392 && mbox.bottom<=846);
ok('mob list has accept+publish', await M.eval(`document.querySelectorAll('[data-pbaccept]').length===3&&!!document.getElementById('pbPublish')`));

}
// ---------- landscape ----------
if(!LAND_ONLY) await send('Target.closeTarget', { targetId: M.targetId }).catch(()=>{});
const L = await makePage(844, 390, true);
await skipTutorial(L);
ok('land click 寻宝探索', await L.clickSel('#btnExplore')); await sleep(1200);
await L.shot('land-map');
const lr = await L.rect('#pbountyCard');
console.log('LAND PB CARD', JSON.stringify(lr));
ok('land player bounty card within viewport', !!lr && lr.left>=0 && lr.right<=846);
ok('land click 悬赏榜', await L.clickSel('[data-explore-tab="pbounty"]'),await L.clickSel('#pbountyBtn')); await sleep(900);
await L.shot('land-list');
const lbox = await L.rect('#modal .box');
console.log('LAND MODAL', JSON.stringify(lbox));
ok('land bounty list modal within viewport', !!lbox && lbox.left>=0 && lbox.right<=846 && lbox.bottom<=392);
ok('land list has accept+publish', await L.eval(`document.querySelectorAll('[data-pbaccept]').length===3&&!!document.getElementById('pbPublish')`));

const known404=errors.filter(e=>/\.glb|404/.test(e));
const real=errors.filter(e=>!/\.glb|404/.test(e));
console.log('known GLB 404 (out of batch)',JSON.stringify(known404.slice(0,4)));
console.log('errors',JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)',real.length===0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill(); srv.kill(); process.exit(fail?1:0);
