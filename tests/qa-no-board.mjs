// No message board: preset taunt/beg phrases only, online chat ephemeral (exit house clears).
// Run: node tests/qa-no-board.mjs (spawns own server on 18799)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18799', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-no-board-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18799/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9289;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-no-board-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70, fromSurface: false }, sessionId);
      fs.writeFileSync(SHOT + '/no-board-' + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot no-board-' + name); },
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
  await send('Page.navigate', { url: 'http://127.0.0.1:18799/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(1800);
  return page;
}

async function skipTutorial(P){
  const has=await P.waitFor(`document.getElementById('modal').style.display==='flex'&&document.getElementById('mBody').innerText.includes('启动金')`,30000);
  if(has){await P.clickText('#mBtns button','跳过');await sleep(600);}
  await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(300);
}

const P=await makePage(760,540,false);
await skipTutorial(P);
await P.eval(`__maopi.renderer.setPixelRatio(0.6);__maopi.renderer.shadowMap.enabled=false;window.__raf=requestAnimationFrame;requestAnimationFrame=()=>0;true`); // pause swiftshader loop: UI acceptance, clicks real
// profile: no board card / no board wording
ok('click profile', await P.clickSel('#btnProfile')); await sleep(700);
let prof = await P.eval(`({txt:document.getElementById('mBody').innerText,card:!!document.getElementById('profBoardCard')})`);
console.log('PROFILE hasBoardWord', prof.txt.includes('留言'), 'card', prof.card);
ok('profile no message board', !prof.card && !prof.txt.includes('留言'));
await P.shot('desk-profile-no-board');
ok('close profile', await P.clickText('#mBtns button','关闭')); await sleep(500);
// explore -> random visit modal: no board entry
ok('click explore', await P.clickSel('#btnExplore')); await sleep(1600);
ok('click random visit', await P.clickSel('#cnRandBtn')); await sleep(1200);
let modal = await P.eval(`({show:document.getElementById('modal').style.display,txt:document.getElementById('mBody').innerText,btns:[...document.querySelectorAll('#mBtns button')].map(b=>b.innerText)})`);
console.log('RANDOM MODAL', JSON.stringify(modal));
ok('random modal opens', modal.show === 'flex');
ok('random modal no board', !modal.txt.includes('留言') && !modal.btns.some(b=>b.includes('留言')));
await P.shot('desk-random-no-board');
// Full-template neighbor FP blocks headless swiftshader main thread (verified pre-existing on HEAD),
// so enter a sparse neighbor house as setup; all UI clicks below are real.
ok('close random modal', await P.clickText('#mBtns button','取消')); await sleep(500);
ok('back home (stop map render)', await P.clickSel('#btnHome')); await sleep(1200);
await P.eval(`__maopi.enterNeighborFP({kind:'neighbor',name:'阿May家',tpl:'温馨',layoutType:'single',area:60,deposit:0,layout:[['sofa',-1,-1,0,0,0,-1]],addr:{prov:'广东',city:'广州',district:'越秀区',town:'洪桥街道',community:'阳光花园',building:3,unit:1,room:502}},600,true);true`); await sleep(1500);
let fp = await P.eval(`({mode:__maopi.mode(),active:__maopi.fp().active,phase:__maopi.fp().phase})`);
console.log('FP', JSON.stringify(fp));
ok('entered neighbor house', fp.active && fp.mode === 'visit');
// online chat panel: preset phrases only, no free-text input
let rt = await P.eval(`({input:!!document.getElementById('rtInput'),send:!!document.getElementById('rtSend'),
 head:document.getElementById('rtLogHead').innerText,
 phrases:[...document.querySelectorAll('#rtQuick [data-phrase]')].map(b=>b.dataset.phrase),
 labels:[...document.querySelectorAll('#rtQuick .phraseLab')].map(x=>x.innerText)})`);
console.log('RT', JSON.stringify(rt));
ok('online chat no free-text input', !rt.input && !rt.send);
ok('online chat head says exit not saved', rt.head.includes('退出不保存'));
ok('online phrases 13 grouped taunt/beg/friendly', rt.phrases.length === 13 && rt.labels.join() === '😏 挑衅,🙏 求饶,👋 友好');
ok('phrases include taunt+beg', rt.phrases.includes('锤子已就位，你家小心了！') && rt.phrases.includes('大哥手下留情，别砸我家！'));
// free text via rtSay is rejected client-side too
let logBefore = await P.eval(`document.getElementById('rtLogList').innerText`);
await P.eval(`__maopi.rtSay('自由文本加微信');true`); await sleep(400);
let logAfter = await P.eval(`document.getElementById('rtLogList').innerText`);
ok('rtSay free text rejected', logBefore === logAfter);
// walk up to owner (position setup) then real-click 交涉
// pause render loop (swiftshader saturation) then position at owner; clicks remain real
await P.eval(`window.__raf=requestAnimationFrame;requestAnimationFrame=()=>0;true`);
await P.eval(`(()=>{const o=__maopi.chars().owner.g.position;const f=__maopi.fp();f.phase='roam';f.pos.x=o.x+0.8;f.pos.z=o.z+0.8;__maopi.updateTalkBubble();return true})()`);
let talk = await P.waitFor(`!!document.getElementById('tbTalk')&&document.getElementById('talkBubble').classList.contains('show')`, 15000);
ok('talk bubble shows near owner', talk);
let bubble = await P.eval(`document.getElementById('talkBubble').innerText`);
console.log('BUBBLE', bubble);
ok('talk bubble no board button', !bubble.includes('留言') && !await P.eval(`!!document.getElementById('tbBoard')`));
await P.shot('desk-talk-bubble');
ok('click negotiate', await P.clickSel('#tbTalk')); await sleep(700);
let nego = await P.eval(`({txt:document.getElementById('mBody').innerText,
 phrases:[...document.querySelectorAll('#mBody [data-phrase]')].map(b=>b.dataset.phrase),
 labels:[...document.querySelectorAll('#mBody .phraseLab')].map(x=>x.innerText)})`);
console.log('NEGO labels', JSON.stringify(nego.labels), 'n', nego.phrases.length);
ok('negotiate phrase groups', nego.labels.join() === '😏 挑衅,🙏 求饶,👋 友好' && nego.phrases.length === 13);
ok('negotiate says not saved', nego.txt.includes('退出房屋就不保存'));
await P.shot('desk-negotiate-phrases');
ok('click taunt phrase', await P.clickText('#mBody [data-phrase]','锤子已就位')); await sleep(500);
let reply1 = await P.eval(`document.getElementById('negoReply').innerText`);
console.log('REPLY taunt', reply1);
ok('owner replies to taunt', reply1.length > 3);
ok('click beg phrase', await P.clickText('#mBody [data-phrase]','大哥手下留情')); await sleep(500);
let reply2 = await P.eval(`document.getElementById('negoReply').innerText`);
console.log('REPLY beg', reply2);
ok('owner replies to beg', reply2.length > 3);
await P.shot('desk-negotiate-reply');
ok('close negotiate', await P.clickText('#mBtns button','继续逛逛')); await sleep(500);
// exit house clears online chat log (inject a fake log line as setup, then real-click exit)
await P.eval(`document.getElementById('rtLogList').innerHTML='<div class="rtMsg">旧聊天记录</div>';true`);
ok('click exit house', await P.clickSel('#fpExit')); await sleep(900);
let cleared = await P.eval(`({log:document.getElementById('rtLogList').innerText,active:__maopi.fp().active})`);
console.log('AFTER EXIT', JSON.stringify(cleared));
ok('exit house clears chat log', !cleared.active && !cleared.log.includes('旧聊天记录'));
// old save with boards: reload -> purged from state and storage after a save-triggering click
await P.eval(`(()=>{const S=__maopi.state();S.boards={'x':[{nick:'旧',text:'旧留言'}]};localStorage.setItem('maopi_diy',JSON.stringify(S));location.reload();return true})()`);
await P.waitFor('window.__maopi&&window.__ld'); await P.waitFor('__ld.done'); await sleep(1800);
await skipTutorial(P);
let st = await P.eval(`({boards:__maopi.state().boards===undefined})`);
ok('old save boards purged from state', st.boards);
ok('click explore after reload', await P.clickSel('#btnExplore')); await sleep(1200);
let stored = await P.eval(`(()=>{const s=JSON.parse(localStorage.getItem('maopi_diy')||'{}');return{boards:'boards' in s}})()`);
console.log('STORED', JSON.stringify(stored));
ok('old save boards purged from storage', !stored.boards);
// mobile negotiate phrases fit
await P.eval(`window.__raf=requestAnimationFrame;requestAnimationFrame=()=>0;true`);
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},P.sessionId); await sleep(900);
ok('mobile click random', await P.clickSel('#cnRandBtn')); await sleep(1100);
ok('mobile close random modal', await P.clickText('#mBtns button','取消')); await sleep(500);
ok('mobile back home', await P.clickSel('#btnHome')); await sleep(1200);
await P.eval(`__maopi.enterNeighborFP({kind:'neighbor',name:'阿May家',tpl:'温馨',layoutType:'single',area:60,deposit:0,layout:[['sofa',-1,-1,0,0,0,-1]],addr:{prov:'广东',city:'广州',district:'越秀区',town:'洪桥街道',community:'阳光花园',building:3,unit:1,room:502}},600,true);true`); await sleep(1500);
await P.eval(`window.__raf=requestAnimationFrame;requestAnimationFrame=()=>0;true`);
await P.eval(`(()=>{const o=__maopi.chars().owner.g.position;const f=__maopi.fp();f.phase='roam';f.pos.x=o.x+0.8;f.pos.z=o.z+0.8;__maopi.updateTalkBubble();return true})()`);
await P.waitFor(`!!document.getElementById('tbTalk')`, 15000);
ok('mobile click negotiate', await P.clickSel('#tbTalk')); await sleep(700);
let mob = await P.eval(`(()=>{const b=[...document.querySelectorAll('#mBody [data-phrase]')];return{n:b.length,
 overflow:b.some(x=>x.getBoundingClientRect().right>innerWidth+1)}})()`);
console.log('MOB NEGO', JSON.stringify(mob));
ok('mobile phrases fit width', mob.n === 13 && !mob.overflow);
await P.shot('mob-negotiate-phrases');
const real = errors.filter(e=>!/\.glb|404/.test(e));
console.log('errors', JSON.stringify(real.slice(0,10)));
ok('console zero errors (excl known GLB 404)', real.length === 0);
console.log(`RESULT ${pass} pass ${fail} fail`);
chrome.kill(); srv.kill(); process.exit(fail?1:0);
