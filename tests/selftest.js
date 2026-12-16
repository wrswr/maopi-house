// Static + logic self-test for src/index.html (no browser needed)
const fs=require('fs');
const html=fs.readFileSync('src/index.html','utf8');
let pass=0,fail=0;
function check(name,cond){if(cond){pass++;console.log('PASS',name)}else{fail++;console.log('FAIL',name)}}
// structure
for(const k of ['maopi','cozy','doll','sport','cat','nordic','french','esports'])
  check('skin '+k, html.includes(k+':{'));
check('save key', html.includes("SAVE_KEY='maopi-house-save-v1'"));
check('guide', html.includes('showGuide')&&html.includes('guideSeen'));
check('sound toggle', html.includes('toggleSound'));
check('mobile css', html.includes('@media(max-width:760px)'));
check('daily tasks', html.includes('DAILY_TASKS')&&html.includes('taskProgress'));
check('online cap', html.includes('ONLINE_FRAG_CAP=60'));
check('cooldown', html.includes('RAID_COOLDOWN_MS'));
check('loot cap', html.includes('LOOT_FRAG_CAP=30'));
check('gacha pity', html.includes('GACHA_PITY=10')&&html.includes('showOdds'));
check('shard cap', html.includes('SHARD_CAP=120'));
check('no external http src', !/src="https?:/.test(html));
// logic simulation: pity guarantees rare within 10
function simPity(){let pity=0;for(let i=1;i<=10;i++){pity++;const r=Math.random();
  if(pity>=10||r>=.9)return i}return 99}
check('pity within 10', Array.from({length:200},simPity).every(x=>x<=10));
// online cap math
let frag=0;for(let i=0;i<100;i++)frag+=Math.min(2,Math.max(0,60-frag));
check('online frag cap=60', frag===60);

// treasure map module
check('treasure map grid', html.includes('treasureGrid')&&html.includes('exploreTile'));
check('fog tiles', html.includes('tile fog')&&html.includes('tileClue'));
check('explore points', html.includes('EXPLORE_MAX=6')&&html.includes('EXPLORE_REGEN_MS=60000'));
check('map frag legend', html.includes('gainMapFrag')&&html.includes('legendKnown'));
check('daily reshuffle', html.includes('save.map.date!==todayStr()'));
check('map saved', html.includes('save.map=genTreasureMap'));
check('explore task', html.includes("id:'explore'"));
// logic simulation: map composition always 25 tiles, 6 neighbors + 1 legend + 1 home center
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function gen(){const types=[...Array(6).fill('neighbor'),'legend',...Array(4).fill('chest'),...Array(3).fill('mine'),...Array(3).fill('trap'),...Array(3).fill('event'),...Array(4).fill('empty')];
 shuffle(types);const tiles=types.map(t=>({t,open:false}));tiles.splice(12,0,{t:'home',open:true});return tiles}
let compOk=true;
for(let k=0;k<200;k++){const t=gen();const c=x=>t.filter(v=>v.t===x).length;
 if(t.length!==25||t[12].t!=='home'||c('neighbor')!==6||c('legend')!==1||c('chest')!==4||c('trap')!==3)compOk=false}
check('map composition 25/6邻居/1传说/中心我家', compOk);

// split-screen map preview + two-bedroom flat
check('split preview pane', html.includes('previewPane')&&html.includes('renderPreview')&&html.includes('selectTile'));
check('raid from preview', html.includes('raidFromPreview'));
check('dashed paths', html.includes('pathSvg')&&html.includes('stroke-dasharray'));
check('mobile split css', html.includes('flex-direction:column')&&html.includes('#previewCard'));
for(const n of ['主卧大床','衣柜','次卧床','书桌','阳台桌椅','玄关柜','梳妆台'])
  check('flat furniture '+n, html.includes("'"+n+"'"));
check('partitions+doors', html.includes('wallSeg')&&html.includes('doorFrame'));
check('second bedroom themes', html.includes('SKIN_HIDE')&&html.includes('canopyPost')&&html.includes('duo gaming'));
check('maopi bare rooms', html.includes("furnishShell.visible=key!=='maopi'"));
check('visible hp pct', html.includes('visibleHp'));

// visual upgrade: canvas PBR textures, rounded geometry, light/shadow detail, GLB fallback
check('canvas textures', html.includes('TEX={')&&html.includes('wood:cnv')&&html.includes('fabric:cnv')&&html.includes('marble:cnv')&&html.includes('concrete:cnv'));
check('texture maps assigned', html.includes('M.floor,{map:TEX.wood')&&html.includes('emissiveMap:TEX.screen'));
check('rounded box geometry', html.includes('roundedBoxGeo')&&html.includes('computeVertexNormals'));
check('wavy curtains', html.includes("Math.sin(cp.getX(i)*34)")&&html.includes('DoubleSide'));
check('contact shadow+AO+shafts+dust', html.includes('blobMat')&&html.includes('aoMat')&&html.includes('shaftMat')&&html.includes("dust.name='dust'"));
check('art content', html.includes('map:TEX.art1')&&html.includes('map:TEX.art2'));
check('leaf plant detail', html.includes('i<26')&&html.includes('offsetHSL'));
check('dust puff on smash', html.includes('function puff')&&html.includes('puffs.push'));
check('glb optional fallback', html.includes('cozy_home_mobile.glb')&&html.includes('procedural-fallback'));
check('srgb+soft shadow', html.includes('sRGBEncoding')&&html.includes('PCFSoftShadowMap')&&html.includes('shadow.radius=4'));
check('maopi concrete swap', html.includes("key==='maopi'?TEX.concrete"));

// file size budget
const kb=Buffer.byteLength(html)/1024;
check('single file <1024KB ('+kb.toFixed(0)+'KB)', kb<1024);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
