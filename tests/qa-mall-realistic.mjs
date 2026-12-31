// Mall realistic polish: material classes, vertex AO, contact shadows, thumbs.
// Run: node tests/qa-mall-realistic.mjs [--before]  (spawns own server on 18801)
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const PREFIX = process.argv.includes('--before') ? 'mall-realistic-before-' : 'mall-realistic-';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18801', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-mall-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18801/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9291;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-mall-' + Date.now(), '--no-sandbox', '--disable-gpu',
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
    errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' ')); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

const BIG = ['sofa','coffee_table','rug','tv','tv_console','floor_lamp','plant','fridge','dining_table','dining_chair','bed','wardrobe2','bookshelf','washer','aircon_floor','gaming_chair','desk','monitor'];
const seed = { frag: 99999, coin: 99999, unlocked: BIG, counts: Object.fromEntries(BIG.map(id => [id, 3])),
  layout: [['rug',-2.2,0.4,0,0,0,-1,0,1],['sofa',-2.2,-1.2,0,0,0,-1,0,1],['coffee_table',-2.2,0.5,0,0,0,-1,0,1],
    ['tv_console',-2.2,2.4,0,0,0,-1,0,1],['tv',-2.2,2.4,0,0,0.62,-1,0,1],['floor_lamp',-4.3,-1.4,0,0,0,-1,0,1],
    ['plant',-0.2,-1.6,0,0,0,-1,0,1],['fridge',3.6,-2.6,0,0,0,-1,0,1],['dining_table',2.6,0.6,0,0,0,-1,0,1],
    ['dining_chair',1.7,0.6,1.57,0,0,-1,0,1],['bed',3.4,2.8,0,0,0,-1,0,1],['bookshelf',0.6,-2.9,0,0,0,-1,0,1],
    ['washer',4.6,-0.8,0,0,0,-1,0,1],['desk',-4.2,2.6,0,0,0,-1,0,1],['monitor',-4.2,2.6,0,0,0.78,-1,0,1],
    ['gaming_chair',-4.2,1.6,3.14,0,0,-1,0,1]],
  floor: 0, wall: 0, points: 6, area: 100, layoutType: 'single', testGrant10000: 1, customItems: [],
  signin: { day: new Date().toISOString().slice(0,10), streak: 1, claimed: true } };

async function makePage(w, h, mobile) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { sessionId,
    async eval(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' << ' + expr.slice(0, 140));
      return r.result.value; },
    async waitFor(expr, timeout = 150000) { const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await page.eval(expr)) return true; } catch (e) {} await sleep(400); } return false; },
    async shot(name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78, fromSurface: false }, sessionId);
      fs.writeFileSync(SHOT + '/' + PREFIX + name + '.jpg', Buffer.from(r.data, 'base64')); console.log('shot ' + PREFIX + name); },
    async clickAt(r) { if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0 }, sessionId);
      await sleep(450); return true; },
    async clickText(sel, txt) { const get = () => page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await get(); await sleep(250); return page.clickAt(await get()); },
  };
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument',
    { source: `try{localStorage.setItem('maopi_diy',${JSON.stringify(JSON.stringify(seed))})}catch(e){}` }, sessionId);
  await send('Page.navigate', { url: 'http://127.0.0.1:18801/game' }, sessionId);
  await page.waitFor('window.__maopi&&window.__ld'); await page.waitFor('__ld.done'); await sleep(2500);
  return page;
}

const P = await makePage(1280, 800, false);
// dismiss tutorial / signin if present (real click)
await P.clickText('#mBtns button', '跳过'); await sleep(600);
await P.eval(`document.getElementById('modal').style.display='none';true`); await sleep(800);
await P.shot('desk-room-big');

let info = await P.eval(`(()=>{const out={placed:__maopi.placed().length,items:{}};
 for(const o of __maopi.placed()){const mats=[];let shadow=false,vc=0,meshes=0;
  o.traverse(m=>{if(m.name==='contactShadow')shadow=true;if(!m.isMesh)return;meshes++;
   if(m.geometry&&m.geometry.attributes&&m.geometry.attributes.color)vc++;
   const ms=Array.isArray(m.material)?m.material:[m.material];
   ms.forEach(c=>{if(c&&c.isMeshStandardMaterial)mats.push({n:c.name,r:+c.roughness.toFixed(2),mt:+c.metalness.toFixed(2),env:+(c.envMapIntensity||0).toFixed(2),map:!!c.map,aniso:c.map?c.map.anisotropy:0,vc:!!c.vertexColors})})});
  out.items[o.userData.id]={shadow,vc,meshes,mats:mats.slice(0,6)}}
 out.polish=window.__mallPolish?__mallPolish():null;return out})()`);
console.log('PLACED', info.placed, 'POLISH', JSON.stringify(info.polish));
for (const id of ['sofa','fridge','tv','coffee_table','washer','desk']) console.log(id, JSON.stringify(info.items[id]));
ok('big items placed', info.placed >= 14);
ok('mall polish hook present (on-demand: core+HD only)', !!info.polish && info.polish.enhanced >= 20);
ok('sofa contact shadow', !!(info.items.sofa && info.items.sofa.shadow));
ok('fridge contact shadow', !!(info.items.fridge && info.items.fridge.shadow));
ok('rug no contact shadow (flat)', !(info.items.rug && info.items.rug.shadow));
ok('vertex AO on sofa meshes', !!(info.items.sofa && info.items.sofa.vc > 0));
const fridgeMats = (info.items.fridge || {}).mats || [];
ok('fridge enamel glossy (rough<0.45)', fridgeMats.some(m => m.r < 0.45));
const tvMats = (info.items.tv || {}).mats || [];
ok('tv screen glossy', tvMats.some(m => /screen/.test(m.n) && m.r <= 0.25));
const texMats = Object.values(info.items).flatMap(i => i.mats).filter(m => m.map);
ok('textured mats anisotropy>=8 (deblur)', texMats.length > 0 && texMats.every(m => m.aniso >= 8));

// real click: open mall, screenshot grid, switch category, search
ok('click mall tab', await P.clickText('#tabs button', '商城')); await sleep(1200);
await P.shot('desk-mall-grid');
let mall = await P.eval(`({cards:document.querySelectorAll('#hallGrid .hallCard,#hallGrid>*').length,txt:(document.getElementById('hall')||document.body).innerText.slice(0,120)})`);
console.log('MALL', JSON.stringify(mall));
ok('mall grid renders cards', mall.cards > 10);
ok('click category 餐厨', await P.clickText('#hallCats button,#hallCats>*', '餐厨')); await sleep(900);
await P.shot('desk-mall-kitchen');
// close mall back to room, click sofa in 3D (center-left), screenshot selected
await P.clickText('#hallClose', ''); await P.eval(`document.getElementById('hallClose')&&document.getElementById('hallClose').click();true`); await sleep(900);
await P.shot('desk-room-back');
// mobile mall
if(!process.argv.includes('--desk')){const M = await makePage(390, 780, true);
await M.clickText('#mBtns button', '跳过'); await sleep(500);
await M.eval(`document.getElementById('modal').style.display='none';true`); await sleep(700);
await M.shot('mob-room-big');
ok('mobile click mall', await M.clickText('#tabs button', '商城')); await sleep(1200);
await M.shot('mob-mall-grid');}

const realErrors = errors.filter(e => !/404|ERR_ABORTED|EventSource|characters|apt20/.test(e));
console.log('ERRORS', JSON.stringify(realErrors.slice(0, 6)));
ok('console zero errors (known GLB 404 excluded)', realErrors.length === 0);
console.log(`RESULT ${pass}/${pass + fail}`);
chrome.kill(); srv.kill();
process.exit(fail ? 1 : 0);
