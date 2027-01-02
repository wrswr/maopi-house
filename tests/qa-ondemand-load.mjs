// 真·按需加载 QA: 冷启动只解析核心件/静置不涨/逛商城不解析/买新品摆放/快照批量/刷新不缺件/模板批量/手机商城
// node tests/qa-ondemand-load.mjs
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOT = ROOT + '/docs/store/playtest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = []; let pass = 0, fail = 0;
const ok = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); c ? pass++ : fail++; };
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18803', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-ondemand-' + Date.now() + '.json') }, stdio: ['ignore','pipe','pipe'] });
for (let i=0;i<60;i++){ try{ const r=await fetch('http://127.0.0.1:18803/health'); if(r.ok)break; }catch(e){} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9293;
const chrome = spawn(chromeBin, ['--headless','--remote-debugging-port='+PORT,
  '--user-data-dir=/tmp/maopi-ondemand-'+Date.now(),'--no-sandbox','--disable-gpu',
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

const SNAP_ITEMS=['down_quilt','tea_set','shoe_rack_tier','coat_rack','backpack','kick_scooter'];
const baseSeed={frag:99999,coin:99999,unlocked:['sofa','coffee_table'],counts:{sofa:1,coffee_table:1},
 layout:[],floor:0,wall:0,points:6,area:100,layoutType:'single',customItems:[],tutorial:{done:1},
 signin:{day:new Date().toISOString().slice(0,10),streak:1,claimed:true},
 snapshots:[{name:'按需测试',ts:Date.now(),layoutType:'single',area:100,wall:0,floor:0,tplStyle:'',thumb:'',pieces:SNAP_ITEMS.length+1,
   layout:[['sofa',-2,-2,0,0,0,-1,0,1],...SNAP_ITEMS.map((id,i)=>[id,-3+i*1.4,1.5,0,0,0,-1,0,1])]}]};
async function makePage(w,h,mobile,seed,ctxId){
  const browserContextId = ctxId || (await send('Target.createBrowserContext')).browserContextId;
  const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const page={sessionId,browserContextId,targetId,
    async close(){try{await send('Target.closeTarget',{targetId})}catch(e){}await sleep(400)},
    async eval(expr){const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId);
      if(r.exceptionDetails)throw new Error('eval: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)+' << '+expr.slice(0,140));
      return r.result.value;},
    async waitFor(expr,timeout=120000){const t0=Date.now();while(Date.now()-t0<timeout){try{if(await page.eval(expr))return true;}catch(e){}await sleep(350);}return false;},
    async shot(name){const r=await send('Page.captureScreenshot',{format:'jpeg',quality:78,fromSurface:false},sessionId);
      fs.writeFileSync(SHOT+'/ondemand-'+name+'.jpg',Buffer.from(r.data,'base64'));console.log('shot ondemand-'+name);},
    async clickAt(r){if(!r)return false;
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.x,y:r.y},sessionId);
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x:r.x,y:r.y,button:'left',buttons:1,clickCount:1},sessionId);
      await sleep(90);
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:r.x,y:r.y,button:'left',buttons:0},sessionId);
      await sleep(500);return true;},
    async clickText(sel,txt){const get=()=>page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent!==null&&x.textContent.includes(${JSON.stringify(txt)}));if(!e)return null;e.scrollIntoView({block:'nearest',inline:'center'});const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await get();await sleep(250);return page.clickAt(await get());},
    stats(){return page.eval(`__maopi.loadStats()`)},
  };
  await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:mobile?2:1,mobile},sessionId);
  if(seed)await send('Page.addScriptToEvaluateOnNewDocument',{source:`try{localStorage.setItem('maopi_diy',${JSON.stringify(JSON.stringify(seed))})}catch(e){}`},sessionId);
  const t0=Date.now();
  await send('Page.navigate',{url:'http://127.0.0.1:18803/game'},sessionId);
  await page.waitFor('window.__maopi&&window.__ld');
  page.playableMs=null;
  for(let i=0;i<400;i++){ if(await page.eval('__ld.playable')){page.playableMs=Date.now()-t0;break;} await sleep(250); }
  await page.waitFor('__ld.done',30000); await sleep(600);
  return page;
}

// ---- A: 默认样板房冷启动 ----
const A=await makePage(1280,800,false,baseSeed);
let st=await A.stats(); console.log('A cold',A.playableMs+'ms',JSON.stringify(st));
ok('cold playable parsed == core only',st.parsed===st.coreTotal&&st.coreTotal<60);
ok('cold catalog 254, most idle',st.catalogTotal===254&&st.idle===254-st.coreTotal);
ok('cold placed 52 template pieces',await A.eval('__maopi.placed().length')===52);
ok('loader finished (not mini capsule)',st.done===true&&await A.eval(`!document.getElementById('loader')||document.getElementById('loader').classList.contains('done')`));
await A.shot('desk-cold-room');
const parsedCold=st.parsed;
await sleep(5000); st=await A.stats(); console.log('A idle5s',JSON.stringify(st));
ok('idle 5s parsed does not grow',st.parsed===parsedCold&&st.queue===0&&st.loading===0);

// ---- 逛商城不解析 ----
ok('click mall tab',await A.clickText('#tabs button','商城'));await sleep(900);
ok('click 衣物 category',await A.clickText('#hallCats button','衣物'));await sleep(800);
ok('衣物 cards 28',await A.eval(`document.querySelectorAll('#hallGrid .hcard').length`)===28);
st=await A.stats(); console.log('A mall browse',JSON.stringify(st));
ok('browsing category parses nothing',st.parsed===parsedCold);
await A.shot('desk-mall-clothes');
await A.eval(`(()=>{const i=document.getElementById('hallSearch');i.value='遮光窗帘';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
await sleep(600);
ok('click blackout curtain card',await A.clickText('#hallGrid .hcard','遮光窗帘'));await sleep(600);
ok('preview says not loaded yet',await A.eval(`document.getElementById('hpInfo').textContent.includes('未加载')`));
st=await A.stats(); ok('preview parses nothing',st.parsed===parsedCold);
ok('click coin buy',await A.clickText('#hpBtns button','金币购买'));await sleep(400);
ok('click place into room',await A.clickText('#hpBtns button','摆进房间'));
ok('blackout curtain auto-placed after buy',await A.waitFor(`__maopi.placed().some(o=>o.userData.id==='blackout_curtain')`,30000));
st=await A.stats(); console.log('A after curtain',JSON.stringify(st));
ok('only curtain parsed additionally',st.parsed===parsedCold+1);

// ---- 快照批量补齐未加载件 ----
ok('click 快照 tab',await A.clickText('#tabs button','快照'));await sleep(700);
ok('click snapshot card',await A.clickText('#cards .card','按需测试'));await sleep(700);
ok('click 一键恢复',await A.clickText('#mBtns button','一键恢复'));await sleep(700);
ok('click coin restore',await A.clickText('#mBtns button','金币恢复'));
ok('snapshot pieces all placed',await A.waitFor(`['sofa',${SNAP_ITEMS.map(id=>`'${id}'`).join(',')}].every(id=>__maopi.placed().some(o=>o.userData.id===id))`,60000));
st=await A.stats(); console.log('A after snapshot',JSON.stringify(st));
ok('snapshot parsed only its 6 new kinds',st.parsed===parsedCold+1+SNAP_ITEMS.length);
await A.shot('desk-snapshot-restored');

// ---- 刷新(同 context 新页,不重种存档):不缺件,核心=摆放+已拥有 ----
const A2=await makePage(1280,800,false,null,A.browserContextId);
st=await A2.stats(); console.log('A2 reload',A2.playableMs+'ms',JSON.stringify(st));
ok('reload placed snapshot layout complete',await A2.eval('__maopi.placed().length')===SNAP_ITEMS.length+1);
ok('reload parsed == core (layout+owned)',st.parsed===st.coreTotal&&st.coreTotal<=12);

await A.close();await A2.close();
// ---- B: 只摆沙发冷启动 -> 套模板批量加载 ----
const seedB={...baseSeed,snapshots:[],layout:[['sofa',0,-2,0,0,0,-1,0,1]],unlocked:['sofa'],counts:{sofa:1}};
const B=await makePage(1280,800,false,seedB);
st=await B.stats(); console.log('B cold',B.playableMs+'ms',JSON.stringify(st));
ok('sofa-only cold parsed 1',st.parsed===1&&st.coreTotal===1);
ok('click 模板 tab',await B.clickText('#tabs button','模板'));await sleep(700);
ok('click sample template card',await B.clickText('#cards .card','客厅样板房'));await sleep(700);
ok('click 100㎡ 套用',await B.clickText('#mBtns button','100㎡ 套用'));
ok('template 52 pieces placed after batch load',await B.waitFor('__maopi.placed().length===52',180000));
st=await B.stats(); console.log('B after template',JSON.stringify(st));
ok('template parsed 47 kinds only',st.parsed===47);
await B.shot('desk-template-batch');

await B.close();
// ---- C: 手机竖屏商城 ----
const C=await makePage(390,780,true,baseSeed);
st=await C.stats(); console.log('C mobile cold',C.playableMs+'ms',JSON.stringify(st));
ok('mobile cold parsed == core',st.parsed===st.coreTotal);
ok('mobile click mall',await C.clickText('#tabs button','商城'));await sleep(900);
ok('mobile click 日用',await C.clickText('#hallCats button','日用'));await sleep(800);
ok('mobile 日用 cards 32',await C.eval(`document.querySelectorAll('#hallGrid .hcard').length`)===32);
st=await C.stats(); ok('mobile browsing parses nothing',st.parsed===st.coreTotal);
await C.shot('mob-mall-daily');

const realErrors=errors.filter(e=>!/404|ERR_ABORTED|EventSource|characters|apt20/.test(e));
console.log('ERRORS',JSON.stringify(realErrors.slice(0,6)));
ok('console zero errors (known GLB 404 excluded)',realErrors.length===0);
console.log(`RESULT ${pass}/${pass+fail}`);
chrome.kill();srv.kill();
process.exit(fail?1:0);
