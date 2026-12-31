// Fresh full playthrough QA (desktop + mobile 390px), real mouse where feasible.
// Run: node tests/qa-fresh-play.mjs  (spawns mock server + headless Chromium via CDP)
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACCT = 'fresh' + Date.now().toString(36);
const results = [];
const check = (name, cond, extra = '') => { results.push([name, !!cond]);
  console.log(cond ? 'PASS' : 'FAIL', name, extra); };

const server = spawn('node', [ROOT + '/server/mock-auth-server.js'], { stdio: 'pipe' });
for (let i = 0; i < 50; i++) {
  try { const r = await fetch('http://127.0.0.1:8787/health'); if (r.ok) break; } catch (e) {}
  await sleep(200);
}
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=9225',
  '--user-data-dir=/tmp/maopi-fresh-profile', '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch('http://127.0.0.1:9225/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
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
const URL = 'file://' + ROOT + '/src/index.html?test=1';
const stage = async (name, fn) => { console.log('\n== ' + name);
  try { await fn(); } catch (e) { check(name + ' (stage error)', false, e.message); } };

// ---------- Desktop fresh player ----------
const P = await makePage('desktop');
await send('Page.navigate', { url: URL }, P.sessionId);
await stage('loading rings', async () => {
  await P.waitFor('window.__maopi && window.__ld', 'boot');
  const pcts = [];
  for (let i = 0; i < 14; i++) {
    pcts.push(await P.eval(`document.getElementById('ldPct')?.textContent||''`));
    if (await P.eval('window.__ld && __ld.playable')) break;
    await sleep(500);
  }
  console.log('loader pct samples:', pcts.join(' '));
  await P.waitFor('__ld.playable', 'playable');
  await P.eval(`document.getElementById('tpClose')?.click()`); await sleep(300);
  await P.clickBtn('跳过，我自己逛').catch(()=>{}); await sleep(500); // welcome modal
  await P.shot('fresh-01-home.jpg');
  check('home placed furniture >30', await P.eval('__maopi.placed().length') > 30);
  await P.waitFor(`__ld.done`, 'all furniture loaded', 120000);
  check('all 48 furniture loaded, rings gone',
    await P.eval(`document.querySelectorAll('#cards .ring,#cards [class*=ring]').length`) === 0);
});

await stage('profile nickname + signin', async () => {
  await P.clickEl('#btnProfile'); await sleep(400);
  await P.clickEl('.profTab[data-proftab="look"]'); await sleep(400); // nick input lives in 装扮 pane
  await P.shot('fresh-02-profile.jpg');
  await P.eval(`document.getElementById('nickInput').value='新鲜玩家'`);
  await P.clickBtn('保存昵称头像'); await sleep(300);
  check('nickname saved', await P.eval(`__maopi.state().profile.nick==='新鲜玩家'`));
  await P.clickBtn('关闭');
  await P.clickEl('#btnSignin'); await sleep(400); await P.shot('fresh-03-signin.jpg');
  await P.clickBtn('领取今日奖励'); await sleep(300);
  check('signin streak 1', await P.eval('__maopi.state().signin.streak===1'));
  await P.clickBtn('明天再来');
});

await stage('backpack place/drag/rotate/tint/delete/undo, no copy', async () => {
  await P.clickEl('#tabs .tab', '背包'); await sleep(300);
  // sofa x1 already placed: delete one first so backpack placement is possible
  await P.eval(`__maopi.select(__maopi.placed().filter(o=>o.userData.id==='sofa').pop())`);
  await sleep(300); await P.clickEl('#delBtn'); await sleep(600);
  try { await P.clickEl('#undoBtn'); await sleep(300); } catch (e) {}
  // undo restored it; delete again and let undo expire visually (just proceed)
  await P.eval(`__maopi.select(__maopi.placed().filter(o=>o.userData.id==='sofa').pop())`);
  await sleep(300); await P.clickEl('#delBtn'); await sleep(600);
  const before = await P.eval('__maopi.placed().length');
  await P.clickEl('#cards .card', '三人沙发'); await sleep(600);
  const after = await P.eval('__maopi.placed().length');
  check('place sofa from backpack', after === before + 1, before + '->' + after);
  await P.shot('fresh-04-placed.jpg');
  check('no copy button anywhere', await P.eval(
    `!document.getElementById('dupBtn') && ![...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='复制')`));
  const pt = await P.proj('sofa');
  await P.drag(pt.x, pt.y, pt.x - 90, pt.y + 45);
  const pt2 = await P.proj('sofa');
  check('drag moves sofa', Math.abs(pt2.px - pt.px) + Math.abs(pt2.pz - pt.pz) > 0.15);
  await P.eval(`__maopi.select(__maopi.placed().filter(o=>o.userData.id==='sofa').pop())`);
  await sleep(300);
  const rot0 = (await P.proj('sofa')).rot;
  await P.clickEl('#rotR'); await sleep(300);
  check('rotate works', Math.abs((await P.proj('sofa')).rot - rot0) > 0.1);
  await P.clickEl('#tintBtn'); await sleep(400); await P.shot('fresh-05-tint.jpg');
  const tintBtns = await P.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent.trim()).join('/')`);
  console.log('tint modal buttons:', tintBtns);
  if (tintBtns) { try { await P.clickEl('#mBtns button'); } catch (e) {} await sleep(300); }
  await P.eval(`__maopi.select(__maopi.placed().filter(o=>o.userData.id==='sofa').pop())`);
  await sleep(300);
  const n0 = await P.eval('__maopi.placed().length');
  await P.clickEl('#delBtn'); await sleep(500);
  check('delete removes', await P.eval('__maopi.placed().length') === n0 - 1);
  await P.shot('fresh-06-deleted-undo.jpg');
  await P.clickEl('#undoBtn'); await sleep(700);
  if (await P.eval('__maopi.placed().length') !== n0) {
    try { await P.eval(`document.getElementById('undoBtn').click()`); await sleep(700); } catch (e) {}
  }
  check('undo restores', await P.eval('__maopi.placed().length') === n0);
});

await stage('magnifier zoom decorate reset', async () => {
  const cam0 = await P.eval('__maopi.camState().camR');
  await P.clickEl('#camZoomIn'); await P.clickEl('#camZoomIn'); await P.clickEl('#camZoomIn');
  await sleep(700);
  check('zoom in', await P.eval('__maopi.camState().camR') < cam0 * 0.65);
  await P.shot('fresh-07-zoomed.jpg');
  const pt = await P.proj('sofa');
  await P.drag(pt.x, pt.y, pt.x + 55, pt.y + 22);
  const pt2 = await P.proj('sofa');
  check('drag while zoomed', Math.abs(pt2.px - pt.px) + Math.abs(pt2.pz - pt.pz) > 0.1);
  await P.clickEl('#camZoomOut'); await P.clickEl('#camReset'); await sleep(700);
  check('zoom reset', Math.abs(await P.eval('__maopi.camState().camR') - cam0) < 1.2);
  await P.shot('fresh-08-zoom-reset.jpg');
});

await stage('mall search + buy into backpack', async () => {
  await P.clickEl('#tabs .tab', '商城'); await sleep(600);
  await P.shot('fresh-09-mall.jpg');
  await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value='冰箱';
    i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(600);
  const n = await P.eval(`document.querySelectorAll('#hallGrid > *').length`);
  check('mall search fridge narrows', n >= 1 && n <= 3, 'cards=' + n);
  await P.shot('fresh-10-mall-search.jpg');
  const bag0 = await P.eval(`__maopi.bagCount('fridge')`);
  const coin0 = await P.eval('__maopi.state().coin');
  await P.clickEl('#hallGrid > *'); await sleep(600);
  await P.shot('fresh-11-mall-preview.jpg');
  const btns = await P.eval(`[...document.querySelectorAll('#hpBtns button')].map(b=>b.textContent.trim()).join(' / ')`);
  console.log('mall preview buttons:', btns);
  await P.clickEl('#hpBtns button', '金币'); await sleep(700);
  check('buy fridge coin deducted + bag+1',
    await P.eval(`__maopi.bagCount('fridge')`) === bag0 + 1 &&
    await P.eval('__maopi.state().coin') < coin0);
  try { await P.clickEl('#hpBtns button', '关闭'); await sleep(400); } catch (e) {}
  await P.clickEl('#hallClose'); await sleep(400);
});

await stage('template charge confirm', async () => {
  await P.clickEl('#tabs .tab', '模板'); await sleep(500);
  await P.shot('fresh-12-templates.jpg');
  const coin0 = await P.eval('__maopi.state().coin');
  await P.clickEl('#cards .card', '客厅样板房'); await sleep(700);
  const title = await P.eval(`document.getElementById('mTitle').textContent`);
  const body = await P.eval(`document.getElementById('mBody').textContent.slice(0,160)`);
  console.log('template modal:', title, '|', body);
  await P.shot('fresh-13-template-confirm.jpg');
  check('template confirm modal shown', /模板|补齐|购买|套用/.test(title + body));
  const btns = await P.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent.trim()).join(' / ')`);
  console.log('template buttons:', btns);
  if (/金币/.test(btns)) await P.clickBtn('金币');
  else await P.clickEl('#mBtns button');
  await sleep(900);
  check('template applied (placed>30)', await P.eval('__maopi.placed().length') > 30,
    'coin ' + coin0 + '->' + await P.eval('__maopi.state().coin'));
  await P.shot('fresh-14-template-applied.jpg');
});

await stage('area switch 60 then 100 (dropdown tiers)', async () => {
  await P.shot('fresh-15-wall-area.jpg');
  await P.clickEl('#areaBadge'); await sleep(500);
  await P.clickEl('#areaMenu [data-area]', '60'); await sleep(1200);
  check('area 60', await P.eval('__maopi.state().area===60'));
  await P.shot('fresh-16-area60.jpg');
  await P.clickEl('#areaBadge'); await sleep(500);
  await P.clickEl('#areaMenu [data-area]', '100'); await sleep(1200);
  check('area back 100', await P.eval('__maopi.state().area===100'));
});

await stage('first person door', async () => {
  await P.clickEl('#btnDoor'); await sleep(4200);
  await P.shot('fresh-17-firstperson.jpg');
  const fpOn = await P.eval(`document.getElementById('fpUI').style.display!=='none' &&
    getComputedStyle(document.getElementById('fpUI')).display!=='none'`);
  check('first person UI visible', fpOn);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW' }, P.sessionId);
  await sleep(900);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW' }, P.sessionId);
  await P.shot('fresh-18-fp-walk.jpg');
  await P.clickEl('#fpExit'); await sleep(700);
  check('exit first person', await P.eval(
    `getComputedStyle(document.getElementById('fpUI')).display==='none'`));
});

await stage('anti-smash deposit place/withdraw/replace', async () => {
  await P.eval(`(()=>{const S=__maopi.state();S.coin+=20000;localStorage.setItem('maopi_diy',JSON.stringify(S))})()`);
  await P.clickEl('#btnProfile'); await sleep(500);
  await P.shot('fresh-17b-deposit-profile.jpg');
  const v = await P.eval('__maopi.homeValue()');
  const coin0 = await P.eval('__maopi.state().coin');
  await P.clickEl('#depPlaceBtn'); await sleep(700);
  if (await P.eval('__maopi.state().deposit') !== v) {
    try { await P.clickEl('#depPlaceBtn'); await sleep(700); } catch (e) {}
  }
  check('deposit placed = home value, coin locked',
    await P.eval('__maopi.state().deposit') === v &&
    await P.eval('__maopi.state().coin') === coin0 - v, 'v=' + v);
  await P.shot('fresh-17c-deposit-placed.jpg');
  await P.clickEl('#depWithdrawBtn'); await sleep(600);
  check('deposit withdrawn refunded',
    await P.eval('__maopi.state().deposit') === 0 &&
    Math.abs(await P.eval('__maopi.state().coin') - coin0) <= 15);
  await P.clickEl('#depPlaceBtn'); await sleep(600);
  check('deposit re-placed', await P.eval('__maopi.state().deposit') === v);
  try { await P.clickBtn('关闭'); } catch (e) {}
});

await stage('treasure drill + explore + smash + redeem', async () => {
  await P.clickEl('#btnExplore'); await sleep(900);
  await P.shot('fresh-19-china-map.jpg');
  check('china 34 tiles', await P.eval(`document.querySelectorAll('#cnMap .cnTile').length`) === 34);
  await P.clickEl('#cnMap .cnTile', '广东'); await sleep(700);
  await P.shot('fresh-20-guangdong-cities.jpg');
  await P.clickEl('#regionWrap .regionCard', '广州'); await sleep(700);
  console.log('crumbs:', await P.eval(`document.getElementById('crumbs').textContent.trim()`));
  await P.shot('fresh-21-districts.jpg');
  const district = await P.eval(`document.querySelector('#regionWrap').textContent.trim().slice(0,60)`);
  console.log('districts:', district);
  await P.clickEl('#regionWrap .regionCard'); await sleep(700);
  await P.shot('fresh-22-towns.jpg');
  await P.clickEl('#regionWrap .regionCard'); await sleep(900);
  console.log('crumbs2:', await P.eval(`document.getElementById('crumbs').textContent.trim()`));
  await P.shot('fresh-23-street-fog.jpg');
  // dig tiles until a neighbor preview with smash/seize appears
  let found = false;
  for (let round = 0; round < 16 && !found; round++) {
    await P.eval(`(()=>{const S=__maopi.state();if(S.points<3)S.points=9})()`);
    const tiles = await P.eval(`[...document.querySelectorAll('#grid > *')]
      .map((e,i)=>({i,t:e.textContent.trim().slice(0,24),
        r:(()=>{const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()}))`);
    const fog = tiles.filter(t => /号楼|\?|雾/.test(t.t) && !/我家/.test(t.t));
    if (!fog.length) break;
    await P.clickXY(fog[0].r.x, fog[0].r.y); await sleep(500);
    if (await P.eval(`!!document.getElementById('digBtn')`)) {
      await P.clickEl('#digBtn'); await sleep(800);
    }
    const prev = await P.eval(`document.getElementById('previewCard').textContent.trim().slice(0,160)`);
    console.log('dig', round, prev.replace(/\s+/g, ' '));
    if (/打砸|夺取|参观/.test(prev) && /家|号楼/.test(prev)) found = true;
    const modal = await P.eval(`document.getElementById('modal').style.display`);
    if (modal && modal !== 'none') {
      const t = await P.eval(`document.getElementById('mTitle').textContent`);
      console.log('modal during dig:', t);
      try { await P.clickEl('#mBtns button'); } catch (e) {}
      await sleep(400);
    }
  }
  await P.shot('fresh-24-neighbor-found.jpg');
  check('neighbor found via digging', found);
  if (found) {
    const prevBtns = await P.eval(`[...document.querySelectorAll('#previewCard button')]
      .map(b=>b.textContent.trim()).join(' / ')`);
    console.log('preview buttons:', prevBtns);
    const depInfo = await P.eval(`document.getElementById('previewCard').textContent`);
    if (/已放置防砸金/.test(depInfo)) {
      check('protected neighbor: smash disabled without card',
        await P.eval(`document.getElementById('raidBtn').disabled===true`));
      await P.shot('fresh-24b-protected-visit-only.jpg');
      var nbIdx = await P.eval(`[...document.querySelectorAll('#grid > *')]
        .findIndex(e=>/家|豪宅/.test(e.textContent)&&!/我家/.test(e.textContent))`);
      await P.clickEl('#visitBtn'); await sleep(4200);
      await P.shot('fresh-24c-visit-fp.jpg');
      check('visit FP entered', await P.eval(
        `getComputedStyle(document.getElementById('fpUI')).display!=='none'`));
      await P.clickEl('#fpExit'); await sleep(700);
      // earn a smash card through gacha with forced random (15% band)
      await P.eval(`(()=>{window.__origRandom=Math.random;Math.random=()=>0.2;
        document.getElementById('btnHome').click()})()`);
      await sleep(600);
      await P.clickEl('#tabs .tab', '赚钱'); await sleep(400);
      await P.clickEl('#cards .card', '抽卡'); await sleep(600);
      check('gacha drops smash card', await P.eval('__maopi.state().smashCards') >= 1,
        'cards=' + await P.eval('__maopi.state().smashCards'));
      await P.shot('fresh-24d-gacha-card.jpg');
      await P.eval(`Math.random=window.__origRandom||Math.random`);
      await P.clickEl('#btnExplore'); await sleep(800);
      // re-drill to same street quickly via API, then re-pick neighbor tile
      await P.eval(`__maopi.enterProv('广东')`); await sleep(500);
      await P.clickEl('#regionWrap .regionCard', '广州'); await sleep(500);
      await P.clickEl('#regionWrap .regionCard'); await sleep(500);
      await P.clickEl('#regionWrap .regionCard'); await sleep(800);
      const nbPt = await P.eval(`(()=>{const e=document.querySelectorAll('#grid > *')[${nbIdx}];
        if(!e)return null;const b=e.getBoundingClientRect();
        return{x:b.left+b.width/2,y:b.top+b.height/2,t:e.textContent.trim()}})()`);
      console.log('return to neighbor tile', nbIdx, nbPt && nbPt.t);
      if (nbPt) { await P.clickXY(nbPt.x, nbPt.y); await sleep(800); }
      if (!(await P.eval(`!!document.getElementById('raidBtn')`))) {
        await P.eval(`__maopi.pickTile(${nbIdx})`); await sleep(800);
      }
      await P.shot('fresh-24e-card-ready.jpg');
      check('with card smash enabled',
        await P.eval(`document.getElementById('raidBtn') && !document.getElementById('raidBtn').disabled`));
    }
    await P.clickEl('#previewCard button', '打砸'); await sleep(1000);
    await P.shot('fresh-25-smash-start.jpg');
    // click furniture in 3D a few times to smash
    for (let i = 0; i < 6; i++) {
      const pt = await P.eval(`(()=>{const os=__maopi.placed();if(!os.length)return null;
        const o=os[Math.floor(os.length/2)];const v=o.position.clone();v.y+=0.4;v.project(__maopi.camera);
        const r=__maopi.renderer.domElement.getBoundingClientRect();
        return{x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}})()`);
      if (pt) await P.clickXY(pt.x, pt.y);
      await sleep(450);
    }
    await P.shot('fresh-26-smashing.jpg');
    const hud = await P.eval(`document.getElementById('hud').textContent.trim().slice(0,120)`);
    console.log('raid hud:', hud.replace(/\s+/g, ' '));
    const raidBtns = await P.eval(`[...document.querySelectorAll('#hud button,#raidBtn')]
      .filter(b=>b.offsetParent).map(b=>b.textContent.trim()).join(' / ')`);
    console.log('raid buttons:', raidBtns);
    if (/结算|收手|完成/.test(raidBtns)) {
      try { await P.clickEl('#hud button', '结算'); }
      catch (e) { try { await P.clickEl('#hud button', '收手'); } catch (e2) {} }
    }
    await sleep(1000);
    await P.shot('fresh-27-settle.jpg');
    const title = await P.eval(`document.getElementById('mTitle').textContent`);
    console.log('settle modal:', title);
    if (title) {
      const btns = await P.eval(`[...document.querySelectorAll('#mBtns button')].map(b=>b.textContent.trim()).join(' / ')`);
      console.log('settle buttons:', btns);
      await P.clickEl('#mBtns button'); await sleep(800);
    }
    await P.shot('fresh-28-after-redeem.jpg');
  }
});

await stage('unprotected neighbor direct smash default no-redeem', async () => {
  await P.clickEl('#btnExplore'); await sleep(800);
  await P.eval(`__maopi.enterProv('广东')`); await sleep(500);
  await P.clickEl('#regionWrap .regionCard', '广州'); await sleep(500);
  await P.clickEl('#regionWrap .regionCard'); await sleep(500);
  await P.clickEl('#regionWrap .regionCard'); await sleep(800);
  let done = false;
  for (let round = 0; round < 20 && !done; round++) {
    await P.eval(`(()=>{const S=__maopi.state();if(S.points<3)S.points=9})()`);
    const tiles = await P.eval(`[...document.querySelectorAll('#grid > *')]
      .map((e,i)=>({i,t:e.textContent.trim(),
        r:(()=>{const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()}))`);
    const fog = tiles.filter(t => /号楼|\?/.test(t.t) && !/家|豪宅/.test(t.t));
    if (!fog.length) break;
    await P.clickXY(fog[0].r.x, fog[0].r.y); await sleep(500);
    if (await P.eval(`!!document.getElementById('digBtn')`)) {
      await P.clickEl('#digBtn'); await sleep(800);
    }
    const prev = await P.eval(`document.getElementById('previewCard').textContent`);
    console.log('unprotected dig', round, prev.replace(/\s+/g, ' ').slice(0, 80));
    if (/未放置防砸金/.test(prev)) {
      console.log('unprotected neighbor:', prev.replace(/\s+/g, ' ').slice(0, 120));
      await P.shot('fresh-28b-unprotected.jpg');
      await P.clickEl('#raidBtn'); await sleep(1000);
      for (let i = 0; i < 5; i++) {
        const pt = await P.eval(`(()=>{const os=__maopi.placed();if(!os.length)return null;
          const o=os[Math.floor(os.length/2)];const v=o.position.clone();v.y+=0.4;v.project(__maopi.camera);
          const r=__maopi.renderer.domElement.getBoundingClientRect();
          return{x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}})()`);
        if (pt) await P.clickXY(pt.x, pt.y);
        await sleep(450);
      }
      await P.shot('fresh-28c-unprotected-smashing.jpg');
      try { await P.clickEl('#hud button', '结算'); } catch (e) {}
      await sleep(1000);
      const title = await P.eval(`document.getElementById('mTitle').textContent`);
      console.log('unprotected settle:', title);
      check('unprotected settle = default no-redeem', /默认不赎回/.test(title));
      await P.shot('fresh-28d-unprotected-settle.jpg');
      try { await P.clickBtn('继续寻宝'); } catch (e) {}
      await sleep(600);
      done = true;
    }
    const modal = await P.eval(`document.getElementById('modal').style.display`);
    if (modal && modal !== 'none' && !done) {
      try { await P.clickEl('#mBtns button'); } catch (e) {}
      await sleep(400);
    }
  }
  check('unprotected neighbor found+settled', done);
});

await stage('guestbook post', async () => {
  await P.clickEl('#btnHome'); await sleep(700);
  const boardBtn = await P.eval(`!!document.getElementById('myBoardBtn') &&
    document.getElementById('myBoardBtn').offsetParent!==null`);
  if (boardBtn) await P.clickEl('#myBoardBtn');
  else await P.eval('__maopi.openBoard(__maopi.addrStr())');
  await sleep(700);
  await P.shot('fresh-29-board.jpg');
  await P.eval(`document.getElementById('boardInput').value='新鲜游玩留言：房子真好看'`);
  await P.clickEl('#boardSend'); await sleep(600);
  check('board message posted', await P.eval(
    `JSON.stringify(__maopi.state().boards).includes('新鲜游玩留言')`));
  await P.shot('fresh-30-board-posted.jpg');
  try { await P.clickBtn('关闭'); } catch (e) {}
});

await stage('save code export/import + test panel A/B cloud', async () => {
  const code = await P.eval('__maopi.exportSaveCode()');
  check('save code format', /^MAOPI1\..+\.[0-9a-f]{8}$/.test(code));
  await P.eval(`__maopi.openTestPanel();document.getElementById('tpAccount').value='${ACCT}';
    document.getElementById('tpPass').value='123456';document.getElementById('tpReg').click()`);
  await P.waitFor(`__maopi.state().auth.account==='${ACCT}'`, 'A register');
  await P.eval(`document.getElementById('tpUp').click()`);
  await P.waitFor('__maopi.state().auth.cloudVersion>=1', 'A upload');
  await sleep(400); await P.shot('fresh-31-testpanel-upload.jpg');
  check('A cloud uploaded', true);
  // device B
  const B = await makePage('deviceB');
  await send('Page.navigate', { url: URL }, B.sessionId);
  await B.waitFor('window.__maopi && __ld.playable', 'B playable');
  await B.eval(`document.getElementById('tpClose')?.click()`);
  await B.eval(`__maopi.openTestPanel();document.getElementById('tpAccount').value='${ACCT}';
    document.getElementById('tpPass').value='123456';document.getElementById('tpLogin').click()`);
  await B.waitFor(`__maopi.state().auth.account==='${ACCT}'`, 'B login');
  await sleep(500);
  await B.eval(`document.getElementById('tpDown').click()`);
  await B.waitFor(`window.__maopi && __maopi.state().profile.nick==='新鲜玩家'`, 'B restored');
  await sleep(1500);
  await B.waitFor('window.__maopi && window.__ld && __ld.playable', 'B playable after restore');
  check('B cloud download restored nick+board', await B.eval(
    `JSON.stringify(__maopi.state().boards).includes('新鲜游玩留言')`));
  await B.shot('fresh-32-deviceB-restored.jpg');
  // save-code import on B after changing nick
  await B.eval(`(()=>{const S=__maopi.state();S.profile.nick='被改掉';
    localStorage.setItem('maopi_diy',JSON.stringify(S))})()`);
  await B.eval(`__maopi.importSaveCode(${JSON.stringify(code)});location.reload()`);
  await B.waitFor(`window.__maopi && __maopi.state().profile.nick==='新鲜玩家'`, 'B code import');
  check('save-code import restored', true);
});

await stage('reload persistence desktop', async () => {
  await P.waitFor('window.__maopi', 'pre-reload boot');
  const nick = await P.eval('__maopi.state().profile.nick');
  const area = await P.eval('__maopi.state().area');
  await send('Page.reload', {}, P.sessionId);
  await sleep(1500);
  await P.waitFor(`window.__maopi && window.__ld && __ld.playable &&
    __maopi.state().profile.nick===${JSON.stringify('新鲜玩家')}`, 'reload playable');
  check('reload keeps nick/area/board',
    await P.eval('__maopi.state().profile.nick') === nick &&
    await P.eval('__maopi.state().area') === area &&
    await P.eval(`JSON.stringify(__maopi.state().boards).includes('新鲜游玩留言')`));
  await P.shot('fresh-33-reloaded.jpg');
});

// ---------- Mobile 390px fresh ----------
await stage('mobile 390 fresh play', async () => {
  const M = await makePage('mobile', 390, 844, true);
  await send('Page.navigate', { url: URL }, M.sessionId);
  await M.waitFor('window.__maopi && __ld.playable', 'mobile playable');
  await M.eval(`document.getElementById('tpClose')?.click()`); await sleep(300);
  await sleep(600); await M.shot('fresh-34-mobile-home.jpg');
  check('mobile no h-overflow', await M.eval('document.documentElement.scrollWidth<=395'),
    'sw=' + await M.eval('document.documentElement.scrollWidth'));
  await M.clickEl('#btnProfile'); await sleep(500);
  await M.shot('fresh-35-mobile-profile.jpg');
  try { await M.clickBtn('关闭'); } catch (e) {}
  await M.clickEl('#tabs .tab', '背包'); await sleep(400);
  await M.eval(`__maopi.select(__maopi.placed().filter(o=>o.userData.id==='sofa').pop())`);
  await sleep(300); await M.clickEl('#delBtn'); await sleep(600);
  const before = await M.eval('__maopi.placed().length');
  await M.clickEl('#cards .card', '布艺沙发'); await sleep(600);
  check('mobile place sofa', await M.eval('__maopi.placed().length') === before + 1);
  await M.clickEl('#camZoomIn'); await sleep(600);
  await M.shot('fresh-36-mobile-zoom.jpg');
  await M.clickEl('#btnExplore'); await sleep(900);
  await M.shot('fresh-37-mobile-china.jpg');
  check('mobile map no h-overflow', await M.eval('document.documentElement.scrollWidth<=395'));
  await M.clickEl('#cnMap .cnTile', '广东'); await sleep(700);
  await M.shot('fresh-38-mobile-guangdong.jpg');
});

const realErrors = errors.filter(e => !/favicon/.test(e) && !/status of 409/.test(e));
console.log('\nconsole errors:', realErrors.length, realErrors.slice(0, 8));
check('zero console errors', realErrors.length === 0);
const failed = results.filter(r => !r[1]);
console.log(`\nFRESH QA ${results.length - failed.length}/${results.length} pass`);
if (failed.length) console.log('failed:', failed.map(f => f[0]).join(' | '));
chrome.kill(); server.kill();
process.exit(failed.length ? 1 : 0);
