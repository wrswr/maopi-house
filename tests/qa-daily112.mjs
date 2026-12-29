// Daily112: 衣28/食28/住32/行24 real-click QA. node tests/qa-daily112.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); c ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18802', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-daily-' + Date.now() + '.json') }, stdio: ['ignore','pipe','pipe'] });
for (let i=0;i<60;i++){ try{ const r=await fetch('http://127.0.0.1:18802/health'); if(r.ok)break; }catch(e){} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9292;
const chrome = spawn(chromeBin, ['--headless','--remote-debugging-port='+PORT,
  '--user-data-dir=/tmp/maopi-daily-'+Date.now(),'--no-sandbox','--disable-gpu',
  '--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'], { stdio:'pipe' });
let version=null;
for (let i=0;i<60;i++){ try{ const r=await fetch(`http://127.0.0.1:${PORT}/json/version`); if(r.ok){version=await r.json();break;} }catch(e){} await sleep(250); }
if(!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
let msgId=0; const pending=new Map();
ws.onmessage=ev=>{ const m=JSON.parse(ev.data);
  if(m.id&&pending.has(m.id)){const{res,rej}=pending.get(m.id);pending.delete(m.id);m.error?rej(new Error(JSON.stringify(m.error))):res(m.result);}
  else if(m.method==='Runtime.exceptionThrown') errors.push('exception: '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text));
  else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error') errors.push('console: '+m.params.args.map(a=>a.value||a.description||'').join(' ')); };
const send=(method,params={},sessionId)=>new Promise((res,rej)=>{const id=++msgId;pending.set(id,{res,rej});ws.send(JSON.stringify({id,method,params,sessionId}));});

const SHOW=['linen_curtain','quilt_cotton','dress_hanging','hat_stand','tea_set','soup_pot','fruit_bowl','toaster','shoe_rack_tier','coat_rack','vacuum_stick','drying_rack','sneakers','backpack','kick_scooter','picnic_basket'];
const seed={frag:99999,coin:99999,unlocked:SHOW,counts:Object.fromEntries(SHOW.map(id=>[id,2])),
 layout:SHOW.map((id,i)=>[id,-4.5+(i%4)*3,-3.6+Math.floor(i/4)*2.4,0,0,0,-1,0,1]),
 floor:0,wall:0,points:6,area:200,layoutType:'single',testGrant10000:1,customItems:[],
 signin:{day:new Date().toISOString().slice(0,10),streak:1,claimed:true}};
async function makePage(w,h,mobile){
  const {browserContextId}=await send('Target.createBrowserContext');
  const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const page={sessionId,
    async eval(expr){const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId);
      if(r.exceptionDetails)throw new Error('eval: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)+' << '+expr.slice(0,140));
      return r.result.value;},
    async waitFor(expr,timeout=150000){const t0=Date.now();while(Date.now()-t0<timeout){try{if(await page.eval(expr))return true;}catch(e){}await sleep(400);}return false;},
    async shot(name){const r=await send('Page.captureScreenshot',{format:'jpeg',quality:78,fromSurface:false},sessionId);
      fs.writeFileSync(SHOT+'/daily112-'+name+'.jpg',Buffer.from(r.data,'base64'));console.log('shot daily112-'+name);},
    async clickAt(r){if(!r)return false;
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.x,y:r.y},sessionId);
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x:r.x,y:r.y,button:'left',buttons:1,clickCount:1},sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:r.x,y:r.y,button:'left',buttons:0},sessionId);
      await sleep(500);return true;},
    async clickText(sel,txt){const get=()=>page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await get();await sleep(250);return page.clickAt(await get());},
  };
  await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:mobile?2:1,mobile},sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`try{localStorage.setItem('maopi_diy',${JSON.stringify(JSON.stringify(seed))})}catch(e){}`},sessionId);
  await send('Page.navigate',{url:'http://127.0.0.1:18802/game'},sessionId);
  await page.waitFor('window.__maopi&&window.__ld');await page.waitFor('__ld.done');await sleep(2500);
  return page;
}
const P=await makePage(1280,800,false);
await P.clickText('#mBtns button','跳过');await sleep(600);
await P.eval(`document.getElementById('modal').style.display='none';true`);await sleep(800);
await P.shot('desk-room-show');
let placed=await P.eval(`__maopi.placed().map(o=>o.userData.id)`);
console.log('PLACED',placed.join(','));
ok('showcase 16 daily items placed',SHOW.every(id=>placed.includes(id)));
ok('click mall tab',await P.clickText('#tabs button','商城'));await sleep(1200);
for(const [cat,n] of [['衣物',28],['餐食',28],['日用',32],['出行',24]]){
  ok('click category '+cat,await P.clickText('#hallCats button',cat));await sleep(800);
  const cards=await P.eval(`document.querySelectorAll('#hallGrid .hcard').length`);
  const thumbs=await P.eval(`[...document.querySelectorAll('#hallGrid .hcard img')].filter(i=>i.src.startsWith('data:image')).length`);
  console.log(cat,'cards',cards,'thumbs',thumbs);
  ok(cat+' count '+n,cards===n);
  ok(cat+' thumbs all',thumbs===n);
  await P.shot('desk-mall-'+cat);
}
// buy + place a curtain (not owned) via real clicks: search, card, coin buy, place
await P.clickText('#hallCats button','衣物');await sleep(600);
await P.eval(`(()=>{const i=document.getElementById('hallSearch');i.value='遮光窗帘';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
await sleep(700);
ok('search blackout curtain card',await P.clickText('#hallGrid .hcard','遮光窗帘'));await sleep(700);
await P.shot('desk-buy-curtain');
ok('click coin buy',await P.clickText('#hpBtns button','金币购买'));await sleep(900);
ok('click place into room',await P.clickText('#hpBtns button','摆进房间'));await sleep(1500);
placed=await P.eval(`__maopi.placed().map(o=>o.userData.id)`);
ok('blackout curtain placed after buy',placed.includes('blackout_curtain'));
await P.shot('desk-room-after-buy');
// mobile mall
const M=await makePage(390,780,true);
await M.clickText('#mBtns button','跳过');await sleep(500);
await M.eval(`document.getElementById('modal').style.display='none';true`);await sleep(700);
ok('mobile click mall',await M.clickText('#tabs button','商城'));await sleep(1000);
ok('mobile click 日用',await M.clickText('#hallCats button','日用'));await sleep(800);
await M.shot('mob-mall-daily');
const realErrors=errors.filter(e=>!/404|ERR_ABORTED|EventSource|characters|apt20/.test(e));
console.log('ERRORS',JSON.stringify(realErrors.slice(0,6)));
ok('console zero errors (known GLB 404 excluded)',realErrors.length===0);
console.log(`RESULT ${pass}/${pass+fail}`);
chrome.kill();srv.kill();
process.exit(fail?1:0);
