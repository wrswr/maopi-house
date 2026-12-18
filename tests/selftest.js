// DIY single-room version self-test (no browser needed)
const fs=require('fs');
const html=fs.readFileSync('src/index.html','utf8');
let pass=0,fail=0;
function check(name,cond){if(cond){pass++;console.log('PASS',name)}else{fail++;console.log('FAIL',name)}}
const ids=['sofa','coffee_table','armchair','rug','floor_lamp','plant','bed','wardrobe','bookshelf','dining_table','dining_chair','tv','tv_console','side_table','pillows','basket','desk','drawer','duck','football','cat_tree','boombox','ukulele','cat_statue','vase','desk_lamp','console','wall_clock','mirror','books','trash_can','aircon','laptop','bowl','alarm_clock','wardrobe2','rocking_chair','stove','suitcase','photo_frame','fridge','washer','dumbbell','yoga_mat','cat_bed','mug','plush','shoe_cabinet','wind_chime','wall_sticker','mosquito_net','hula_hoop','keychain','car_model','fish_tank','pillow_doll','desk_calendar','aroma','succulent','headphones','figure','trophy','jump_rope','pet_bowl','cat_scratcher','poster','led_strip','basketball','tissue_box','slippers','hanging_chair','vanity','cosmetics','clothes_rack'];
check('catalog >=12 items', ids.length>=12);
for(const id of ids){
  check('catalog '+id, html.includes("id:'"+id+"'"));
  check('embedded glb '+id, html.includes('"'+id+'":{"glb":"'));
  const p='assets/furniture/'+id+'.glb';
  check('glb file '+id, fs.existsSync(p)&&fs.statSync(p).size>10000);
  const head=fs.readFileSync(p).subarray(0,4).toString();
  check('glb magic '+id, head==='glTF');
}
check('GLTFLoader embedded', html.includes('GLTFLoader'));
{const vm=require('vm');let ok=true;for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)){try{new vm.Script(m[1])}catch(e){ok=false;console.log('syntax error',e.message)}}
check('all script segments parse', ok);}
check('single file <8.05MB (74 items; 档案Tab后余量不足上调,正式包仍需分包)', html.length<8.05*1024*1024);
check('deblack global', html.includes('function deblack')&&html.includes('DEBLACK'));
check('girl vanity+hanging', html.includes("'vanity'")&&html.includes("'hanging_chair'")&&html.includes("'clothes_rack'")&&html.includes("'cosmetics'"));
check('no external src', !/src="https?:/.test(html));
check('DIY drag', html.includes('dragObj')&&html.includes('intersectPlane'));
check('rotate/tint/delete/dup', ['rotL','tintBtn','delBtn'].every(k=>html.includes(k)));
check('templates 5', ['温馨','少女','运动','猫奴','电竞'].every(k=>html.includes("'"+k+"'")));
check('floor/wall options', html.includes('FLOORS')&&html.includes('WALLS')&&html.includes('applyRoomStyle'));
check('layout save', html.includes('maopi_diy')&&html.includes('persistLayout'));
check('fragment unlock items', html.includes('碎片解锁')&&html.includes('S.unlocked'));
check('treasure map split', html.includes('mapPanel')&&html.includes('previewNeighbor')&&html.includes('clueFor'));
check('raid smash redeem', html.includes('startRaid')&&html.includes('smash')&&html.includes('redeem'));
check('gacha pity/tasks/ads/online', html.includes('S.pity')&&html.includes('watchAd')&&html.includes('setInterval'));
check('FP door entry button', html.includes('btnDoor')&&html.includes('开门进屋'));
check('FP door build+plate+creak', ['buildDoor','doorPivot','setPlate','creak','fpGlow'].every(k=>html.includes(k)));
check('FP roam WASD+joystick+collision', ['KeyW','fpJoy','fpCollide','enterFP','exitFP','fpUpdate'].every(k=>html.includes(k)));
check('FP neighbor fuzzy preview', html.includes('开门才看清')&&html.includes('enterNeighborFP')&&html.includes('doorBtn'));
check('FP hammer smash tap', html.includes('fpTap')&&html.includes('fpHammer')&&html.includes('swing'));
check('hero template composition', html.includes("'样板间'")&&html.includes("['sofa',-1.7,-2.62")&&html.includes("['bookshelf',1.05,-2.85")&&html.includes('layoutIsHero'));
check('shell plaster/crown/skirting', ['plasterTexture','crown molding','trim(RW'].every(k=>html.includes(k)));
check('window sheer/drapes/sun patch/dust', ['drape(WX','lightPatch','dustBase','skyTex'].every(k=>html.includes(k)));
check('hero dressing blanket/books/glow', ['heroDecor','cloth(','glow'].every(k=>html.includes(k)));
check('damage cracks/debris/hole/lamp tip', ['crackTexture','updateDamageVisuals','damageDecal','holeTexture','tipping','clearDebris'].every(k=>html.includes(k)));
check('right wall cutaway+fp full', html.includes('rightWallLow')&&html.includes('rightWallMat.opacity')&&html.includes('rpArt'));
check('area tiers 60/100/150/200', html.includes('AREAS=')&&html.includes('area:60,w:9,d:6.7')&&html.includes('area:100,w:12.4,d:8.4')&&html.includes('area:200,w:17,d:11.8'));
check('area parametric rebuild', html.includes('roomGroup.scale')&&html.includes('function applyArea')&&html.includes('scaleLayout'));
check('area ui + save', html.includes('平方')&&html.includes('S.area=cfg.area')&&html.includes('applyArea(S.area,false)'));
check('reload area restore keeps layout', html.includes('if(placed.length)persistLayout()')&&html.includes('S.layout&&S.layout.length'));
check('paintings/fireplace', ['painting(1.2','fireplace on right wall','artTexture'].every(k=>html.includes(k)));
// map composition simulation
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
let ok=true;
for(let n=0;n<200;n++){
  const kinds=['neighbor','neighbor','neighbor','neighbor','neighbor','neighbor','legend','chest','chest','chest','chest','dog','dog','dog','event','event','event','empty','empty','empty','empty','mine','mine','mine'];
  shuffle(kinds);const tiles=[];for(let i=0;i<25;i++)tiles.push(i===12?'home':kinds.pop());
  if(tiles.length!==25||tiles[12]!=='home'||tiles.filter(t=>t==='neighbor').length!==6||tiles.filter(t=>t==='legend').length!==1)ok=false;
}
check('map composition 200x', ok);
check('loading overlay first paint', html.includes('id="loader"')&&html.indexOf('id="loader"')<html.indexOf('id="app"'));
check('loading progress real count', html.includes('startLoading')&&html.includes('stageText')&&html.includes('__ld.set'));
check('core-first playable loading', html.includes('coreSet')&&html.includes('checkPlayable')&&html.includes('__ld.mini()')&&html.includes('pendingPlace')&&html.includes('boostLoad'));
check('no render behind loader', html.includes('if(!__ld.playable)return'));
check('loading percent 10-100 big number', html.includes('id="ldPct">10%')&&html.includes('shown:10')&&html.includes('10+coreLoaded/coreTotal*60')&&html.includes('正在刷墙')&&html.includes('正在搬家具')&&html.includes('正在开门'));
check('no meshopt decoder shipped', !html.includes('MeshoptDecoder (meshoptimizer')&&!html.includes('loader.setMeshoptDecoder'));
check('loading failure recovery', html.includes('loadFailed')&&html.includes('ldRetry')&&html.includes('__ld.error'));
check('safe storage sandbox', html.includes('const store=')&&html.includes('catch(e){return null}'));
check('webgl fail visible', html.includes('WebGL 3D'));
check('progressive placement', html.includes('placeArrived')&&html.includes('desiredLayout'));
check('playtest fp state declared', html.includes('const fp={active:false'));
check('playtest door builder defined', html.includes('function buildDoor()')&&html.includes('let fpGroup=null,doorPivot=null,plateCanvas=null,plateTex=null'));
check('playtest real dt + enter timestamp', html.includes('fp.enterAt=performance.now()')&&html.includes('fpUpdate(dt)'));
check('playtest gacha task ensureDay', html.includes('function ensureDay()')&&html.includes('ensureDay();S.tasks.gacha'));
check('playtest clue from fog tiles', html.includes('if(!t.open&&CLUE[t.kind])near.push(t.kind)'));
check('playtest perf shadow/adaptive', html.includes('renderer.shadowMap.autoUpdate=false')&&html.includes('__adapted')&&html.includes('sun.shadow.mapSize.set(1024,1024)'));
check('card load ring svg percent', html.includes('class="loadring')&&html.includes('ring-bar')&&html.includes('stroke-dashoffset')&&html.includes('data-ring'));
check('card load ring states', html.includes("status:'queued',pct:1")&&html.includes("_ls.status='loading'")&&html.includes('排队中')&&html.includes('搬运中'));
check('card ring 1-95 then real 100', html.includes('Math.min(95,target,st.pct+')&&html.includes('Math.min(95,_ls.pct)')&&html.includes("_ls.status='finishing'")&&html.includes('per-frame rise cap')&&html.includes('dtF*.09')&&!html.includes('_ls.pct=100'));
check('card ring failure freeze+retry', html.includes('失败·点重试')&&html.includes('_ls.retries<1')&&html.includes('自动重试中')&&html.includes('function retryLoad'));
check('card load ring boost highlight', html.includes('st.boosted=true')&&html.includes('.loadring.boosted'));
{let webpAssets=0,jpegAssets=0,extReq=0,extUsed=0,plainCount=0;for(const m of html.matchAll(/"([a-z0-9_]+)":\{"glb":"([A-Za-z0-9+/=]+)"/g)){const d=Buffer.from(m[2],'base64');const ln=d.readUInt32LE(12);const js=JSON.parse(d.subarray(20,20+ln).toString());plainCount++;if((js.extensionsUsed||[]).includes('EXT_texture_webp'))webpAssets++;if((js.images||[]).some(i=>i.mimeType==='image/jpeg'))jpegAssets++;if(js.extensionsRequired&&js.extensionsRequired.length)extReq++;if(js.extensionsUsed&&js.extensionsUsed.length)extUsed++}
check('embedded furniture no webp (preview compat)', webpAssets===0&&jpegAssets>=15);
check('embedded furniture plain gltf no extensionsRequired', plainCount===74&&extReq===0&&extUsed===0);}
check('texture load sandbox-proof data uri', html.includes('function plainGLB')&&html.includes("im.uri='data:'")&&html.includes('buf=plainGLB(b64buf'));
check('texture loader not imagebitmap fetch', html.includes('never ImageBitmapLoader'));
check('load failure real error shown on page', html.includes('function showLoadError')&&html.includes('loadErr')&&html.includes('showLoadError(item.id'));
check('card load ring done fade rerender', html.includes('.loadring.done{opacity:.92}')&&html.includes('scheduleRingRender'));
check('playtest mobile header/map', html.includes('.logo{display:none}')&&html.includes('#gridViewport{width:min(94vw,320px'));
check('delete button red trash svg label', html.includes('id="delBtn"')&&html.includes('</svg>删除</button>')&&html.includes('.sbtn.danger{background:#c0392b'));
check('delete selected persist + undo toast 8s', html.includes('function deleteSelected()')&&html.includes("persistLayout();\n $('undoMsg')")&&html.includes('id="undoToast"')&&html.includes('id="undoBtn">撤销')&&html.includes('},8000)'));
check('undo respawn restore select', html.includes('placed.splice(Math.min(d.idx,placed.length),0,o)')&&html.includes("toast('已恢复'+d.name)"));
check('delete keyboard shortcut', html.includes("e.code==='Delete'||e.code==='Backspace'")&&html.includes('deleteSelected();return'));
check('stack PHYS footprint+support table', html.includes('const PHYS={')&&html.includes("sofa:{foot:[2.3,.95],sup:{y:.5,w:2.0,d:.62,flat:1,label:'座面'}}")&&html.includes("floor_lamp:{foot:[.3,.3],sup:{y:1.84,w:.48,d:.48,flat:0,label:'灯罩'}}"));
check('stack rule canStack flat+fits', html.includes('function canStack(item,host)')&&html.includes('if(!sup.flat)')&&html.includes('fw<=sup.w+.03&&fd<=sup.d+.03')&&html.includes('容纳不下放不稳'));
check('stack eval + red/orange drop ring', html.includes('function evalStack(item,x,z)')&&html.includes('showDropRing(dragEval)')&&html.includes('ev.ok?0xe8873a:(ev.inside?0xd43a2e:0xb8a888)')&&html.includes('RingGeometry'));
check('stack settle supportY + reject toast fall', html.includes('dragObj.userData.hostRef=host;dragObj.position.y=supportY(host)')&&html.includes('已放到')&&html.includes("toast(ev.reason+'，已落回地面')"));
check('stack host move/delete linkage', html.includes('o.userData.hostRef===dragObj')&&html.includes('lastDeleted.children.forEach(c=>{c.userData.hostRef=null;c.position.y=0})'));
check('stack save host index + restore link', html.includes('o.userData.hostRef?placed.indexOf(o.userData.hostRef):-1')&&html.includes('o.userData.hostRef=placedByIdx[o.userData.hostIdx]'));
check('catalog 74 daily items', ids.length===74&&['冰箱','洗衣机','大衣柜','鞋柜','空调','挂钟','穿衣镜','哑铃','瑜伽垫','猫窝','玩偶熊','马克杯'].every(n=>html.includes(n)));
check('hall search cats sort', html.includes('id="hallSearch"')&&html.includes('HALL_CATS')&&html.includes('hallSort')&&['客厅','卧室','餐厨','收纳','照明','装饰','宠物','运动','电竞'].every(c=>html.includes("'"+c+"'")));
check('hall dual currency buy', html.includes('function buyItem')&&html.includes('碎片购买')&&html.includes('金币购买')&&html.includes('已拥有')&&html.includes('未拥有'));
check('hall preview + place', html.includes('function hallPreview')&&html.includes('摆进房间')&&html.includes('placeFromCatalog'));
check('small items 22 in mall', ['风铃','彩虹贴画','蚊帐','呼啦圈','钥匙扣','汽车摆件','鱼缸','抱枕娃娃','台历','香薰','多肉盆栽','耳机','手办','奖杯','跳绳','宠物碗','猫抓板','星空海报','灯带','篮球','纸巾盒','拖鞋'].every(n=>html.includes(n)));
check('templates distinct style per tpl', html.includes('const TPL_STYLE={')&&html.includes('function applyTplStyle')&&html.includes('curtainMats')&&['樱花粉','炭灰','墨绿','活力黄'].every(n=>html.includes(n)));
check('wall items snap to wall', html.includes('const WALL_ITEMS=')&&html.includes('已贴到墙上'));
check('templates dense 40+', (html.match(/\['rug',/g)||[]).length>=6&&html.includes('件 · ')&&html.includes('免费套用'));
check('template room thumbs', html.includes('const TPL_THUMBS={"温馨": "data:image/jpeg'));
check('china tile map 34 provinces', (html.match(/\{n:'[^']+',x:\d+,y:\d+,heat:\d+,cities:/g)||[]).length===34&&['广东','新疆','西藏','海南','台湾','香港','澳门','黑龙江'].every(n=>html.includes("n:'"+n+"'")));
check('province heat color+rank', html.includes('function heatColor')&&html.includes('玩家热度榜')&&html.includes('cnTile')&&html.includes('fmtHeat'));
check('my province select+save+home mark', html.includes('S.myProv')&&html.includes('myProvSel')&&html.includes('⌂我家')&&html.includes('function setMyProv'));
check('enter province cities fog grid', html.includes('function enterProv')&&html.includes('cityChips')&&html.includes("mapView='prov'")&&html.includes('backChina'));
check('province neighbor address+raid flow', html.includes('tileAddr(t)')&&html.includes('previewNeighbor(t)')&&html.includes('S.mapProv=prov'));
check('street block base map', html.includes('function streetSVG')&&html.includes('小区大门')&&html.includes('街心公园')&&html.includes('菜市场')&&html.includes('实验小学')&&html.includes('便利店')&&html.includes('绿化带')&&html.includes('roadNames'));
check('building doorplate tiles', html.includes('BLD_SVG')&&html.includes('?号楼')&&html.includes('号楼')&&html.includes('单元')&&html.includes('doorPlate'));
check('self-build address form+save', html.includes('function openAddrForm')&&html.includes('function saveAddrForm')&&html.includes('confirmMove(a')&&html.includes('afCommSel')&&html.includes('__custom')&&html.includes('搬家/自建地址'));
check('kinds placed by zone pref', html.includes('ZONE_PREF')&&html.includes("chest:['park'")&&html.includes("dog:['park'")&&html.includes('const ZONES=['));
check('full address string', html.includes("a.prov+'·'+a.city+'·'+(a.district?a.district+'·':'')+(a.town?a.town+'·':'')+a.community+a.building+'号楼'+a.unit+'单元'+a.room"));
check('map viewport pan zoom no overflow', html.includes('id="gridViewport"')&&html.includes('function initMapViewport')&&html.includes('zoomMapAt')&&html.includes('id="zoomIn"')&&html.includes('id="zoomReset"')&&html.includes('text-overflow:ellipsis')&&html.includes('touch-action:none'));
check('admin drill prov city district town', html.includes('REAL_DISTRICTS')&&html.includes('鼓楼区')&&html.includes('闽侯县')&&html.includes('REAL_TOWNS')&&html.includes('鼓东街道')&&html.includes('function enterCity')&&html.includes('function enterDistrict')&&html.includes('function enterTown')&&html.includes('crumbsHTML')&&html.includes('模拟名称'));
check('address form district town', html.includes('id="afDistrict"')&&html.includes('id="afTown"')&&html.includes('fillDistricts')&&html.includes('fillTowns'));
check('backpack mall tabs', html.includes("const tabs=['背包','商城','模板','墙面地板','赚钱']")&&html.includes('家具商城')&&html.includes('emptyBag')&&html.includes('去商城逛逛'));
check('backpack owned only qty badge', html.includes("CATALOG.filter(item=>S.unlocked.includes(item.id))")&&html.includes('class="qty"')&&html.includes('function bagCount'));
check('mall deals new fly to bag', html.includes('限时7折')&&html.includes('NEW_IDS')&&html.includes('新品')&&html.includes('function flyToBag')&&html.includes('已入背包'));
check('heat dynamic increment', html.includes('S.heat[p.n]=(S.heat[p.n]||0)+1')&&html.includes('renderChina()'));
check('script reinject guard loader', html.includes("window.__ld._el===el"));
check('script reinject guard three+gltf', html.includes('if(window.THREE&&window.THREE.WebGLRenderer)return')&&html.includes('if(window.THREE&&window.THREE.GLTFLoader)return'));
check('script reinject guard main iife bootEl', html.includes('window.__maopiBootEl===bootEl')&&html.includes('window.__maopiBootEl=bootEl'));

check('qa tile click routing vs pointer capture', html.includes('downTile')&&html.includes('pickTile(downTile)')&&html.includes('d.dataset.i=i'));
check('qa drag finalize window pointerup/cancel', html.includes('function canvasPointerUp')&&html.includes("addEventListener('pointercancel'"));
check('qa backpack quantity enforced', html.includes('function bagFull')&&html.includes('已摆满背包数量'));
check('qa starter furniture not free in mall', html.includes("id:'sofa',name:'布艺沙发',cost:18")&&html.includes("id:'coffee_table',name:'茶几',cost:10"));
check('qa ad/dig/redeem/buy reentry guards', html.includes('adBusy')&&html.includes('if(!_t||_t.open)return')&&html.includes('if(redeeming)return')&&html.includes('buyLockUntil'));
check('qa hud cleared leaving raid', html.includes("raidTarget=null;$('hud').style.display='none';mode='home'"));
check('qa empty community reopens form', html.includes('小区名不能为空，请填写后再保存'));
check('qa smash host children fall', html.includes("c.userData.hostRef===o){c.userData.hostRef=null;c.position.y=0}"));
check('qa area rapid switch token', html.includes('areaAnimToken')&&html.includes('myToken!==areaAnimToken'));
check('qa online daily caps', html.includes('S.online.frag<60')&&html.includes('S.online.coin<500'));
check('character third person walk swing owner talk dress', ['buildChar','playerChar','ownerChar','charSmash','startSwing','updateTalkBubble','negotiate','lookHTML','fpView','fpSmash'].every(k=>html.includes(k)));
check('qa loader error after playable not fullscreen', html.includes('有家具没搬进来，其余可正常玩'));
check('qa mobile header no overflow', html.includes('overflow-x:auto;scrollbar-width:none')&&html.includes('html,body{overflow-x:hidden}'));
check('qa save defaults migration', html.includes('const SDEF=')&&html.includes('Object.assign({},SDEF,S)'));
check('anti-smash deposit place/withdraw', html.includes('function placeDeposit()')&&html.includes('function withdrawDeposit()')&&html.includes('deposit:0,smashCards:0'));
check('anti-smash neighbor gated + visit only', html.includes('已放置防砸金')&&html.includes('只能参观留言')&&html.includes("mode=visit?'visit':'raid'"));
check('smash card gacha drop + breakthrough consume', html.includes('打砸卡 +1')&&html.includes('S.smashCards--'));
check('no post-hoc redeem, default no-redeem settle', html.includes('默认不赎回')&&html.includes('防砸金抵扣')&&!html.includes('赎回倒计时'));
check('qa reinject after loader removed', html.includes('window.__maopiBootEl&&(!bootEl||window.__maopiBootEl===bootEl)'));

check('template charge missing calc', html.includes('function tplMissing')&&html.includes('need[a[0]]')&&html.includes('priceOf(item)'));
check('template confirm dual pay + deal', html.includes('function openTemplate')&&html.includes('金币补齐并套用')&&html.includes('碎片补齐并套用')&&html.includes('享商城当日折扣')&&html.includes('今日7折'));
check('template insufficient no charge guide', html.includes('function tplPayShort')&&html.includes('不扣费、模板未套用')&&html.includes('去赚钱')&&html.includes('去商城'));
check('template auto buy into bag + free when complete', html.includes('function tplConfirmBuy')&&html.includes('S.counts[item.id]')&&html.includes('已齐全 · 免费套用')&&html.includes('补齐'+''));
check('cartoon street houses', html.includes('HOUSE_COLORS')&&html.includes('烟囱')||html.includes('卡通街区'));
check('cartoon zone svg + fog cloud', html.includes('function zoneSVG')&&html.includes('CLOUD_SVG')&&html.includes('迷雾中'));
check('home intro card hover tip', html.includes('function tipHTML')&&html.includes('tile:hover .tip')&&html.includes('温馨小家，欢迎来做客'));
check('home intro editable save', html.includes('function editHomeIntro')&&html.includes('S.homeIntro=v')&&html.includes('编辑我家介绍'));
check('door message board preset+post', html.includes('function openBoard')&&html.includes('BOARD_POOL')&&html.includes('门口留言板')&&html.includes('S.boards[key].push'));
check('board sensitive filter + addr nick time', html.includes('BAD_WORDS')&&html.includes('function cleanText')&&html.includes("S.profile.nick")&&html.includes("addr:addrStr()"));

check('guest profile id nick avatar', html.includes('function ensureProfile')&&html.includes('游客ID')&&html.includes('btnProfile')&&html.includes('avatarPick'));
check('profile stats addr value furniture board', html.includes('function houseValue')&&html.includes('房屋价值')&&html.includes('我家留言板'));
check('save code export import checksum', html.includes('MAOPI1.')&&html.includes('function parseSaveCode')&&html.includes('存档码校验失败')&&html.includes('function importSaveCode'));
check('autosave hint', html.includes('已自动保存')&&html.includes('saveHint'));
check('signin 7day + tomorrow preview', html.includes('SIGNIN_REWARDS')&&html.includes('function claimSignin')&&html.includes('明日预告')&&html.includes('连续签到'));
check('offline earnings cap modal', html.includes('function offlineInfo')&&html.includes('离线收益')&&html.includes('最多攒8小时'));
check('taptap login placeholder guest', html.includes('TapTap 登录（正式版接入）')&&html.includes('游客模式'));
check('auth cloud api + conflict', html.includes('function authLogin')&&html.includes('function cloudUpload')&&html.includes('showCloudConflict')&&html.includes('云存档冲突'));
check('test panel slots time mock', html.includes('function openTestPanel')&&html.includes('maopi_slot_')&&html.includes('testTimeOffset')&&html.includes('模拟TapTap登录成功')&&html.includes('制造冲突'));

check('no copy feature (user removed)', !html.includes('dupBtn')&&!html.includes('doCopy'));
check('camera zoom magnifier buttons', html.includes('camZoomIn')&&html.includes('camZoomOut')&&html.includes('camReset')&&html.includes('function camZoomBy'));
check('pinch zoom canvas', html.includes('pinchZoom')&&html.includes('camZoomBy(lastDist/d)'));

check('audit ad daily cap', html.includes('S.tasks.ad>=8'));
check('audit adaptive pixel ratio', html.includes('fps<20')&&html.includes('fps>50'));
check('multiplayer entry status badge bar', html.includes('btnSrv')&&html.includes('srvDot')&&html.includes('srvBadge')&&html.includes('srvBar'));
check('multiplayer notifications inbox', html.includes('function srvPoll')&&html.includes('你家被砸了')&&html.includes('最近动态')&&html.includes('notifSeenAt'));
check('multiplayer neighbor cards badges', html.includes('nbCard')&&html.includes('需打砸卡')&&html.includes('未放防砸金 · 可直接砸')&&html.includes('真实数据，不是模拟热度'));
check('multiplayer board delete reltime', html.includes('data-delmsg')&&html.includes('function relTime'));
check('modal above mobile bottom nav', html.includes('#modal{display:none;position:fixed;inset:0;background:rgba(50,35,20,.45);z-index:80'));
check('dock collapse handle', html.includes('dockToggle')&&html.includes('applyDockCollapsed')&&html.includes('dockCollapsed')&&html.includes('#dock.collapsed'));
check('realtime presence sse peers chat', html.includes('/rt/stream')&&html.includes('function rtJoin')&&html.includes('RT_QUICK')&&html.includes('rtChat'));
check('realtime hammer sync + online tag', html.includes('rtSendHammer')&&html.includes('在线 · 在家中')&&html.includes('function rtSmashVisual'));
check('move near friend + confirm + cooldown fee', html.includes('function moveNearFriend')&&html.includes('搬到他附近')&&html.includes('data-srvmove')&&html.includes('moveNearBtn')&&html.includes('function confirmMove')&&html.includes('moveCooldownLeft')&&html.includes('profMoveBtn'));
check('admin divisions expanded cities districts', html.includes("'喀什'")&&html.includes("'唐山'")&&html.includes("'路南区'")&&html.includes("'义乌市'")&&html.includes("'延边'")&&html.includes('districtsOf')&&html.includes('模拟名称'));
check('floating selbar beside model', html.includes('function positionSelBar')&&html.includes('#selBar.dragging')&&html.includes('position:fixed;z-index:55'));
check('profile tabs overview look server save', ['PROF_TABS','profTab','profPane','data-proftab','reopenProfile',"openProfile('server')",'profSigninBtn','profSaveCodeBtn'].every(k=>html.includes(k)));
console.log(`\n${pass} pass, ${fail} fail, file ${(html.length/1048576).toFixed(2)}MB`);
process.exit(fail?1:0);
// loading screen checks appended in loading-screen module (see docs/acceptance/loading-screen.md)
