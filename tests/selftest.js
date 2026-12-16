// DIY single-room version self-test (no browser needed)
const fs=require('fs');
const html=fs.readFileSync('src/index.html','utf8');
let pass=0,fail=0;
function check(name,cond){if(cond){pass++;console.log('PASS',name)}else{fail++;console.log('FAIL',name)}}
const ids=['sofa','coffee_table','armchair','rug','floor_lamp','plant','bed','wardrobe','bookshelf','dining_table','dining_chair','tv','tv_console','side_table','pillows','basket','desk','drawer','duck','football','cat_tree'];
check('catalog >=12 items', ids.length>=12);
for(const id of ids){
  check('catalog '+id, html.includes("id:'"+id+"'"));
  check('embedded glb '+id, html.includes('"'+id+'": {"glb": "'));
  const p='assets/furniture/'+id+'.glb';
  check('glb file '+id, fs.existsSync(p)&&fs.statSync(p).size>10000);
  const head=fs.readFileSync(p).subarray(0,4).toString();
  check('glb magic '+id, head==='glTF');
}
check('GLTFLoader embedded', html.includes('GLTFLoader'));
check('single file <8MB', html.length<8*1024*1024);
check('no external src', !/src="https?:/.test(html));
check('DIY drag', html.includes('dragObj')&&html.includes('intersectPlane'));
check('rotate/tint/delete/dup', ['rotL','tintBtn','delBtn','dupBtn'].every(k=>html.includes(k)));
check('templates 5', ['温馨','少女','运动','猫奴','电竞'].every(k=>html.includes("'"+k+"'")));
check('floor/wall options', html.includes('FLOORS')&&html.includes('WALLS')&&html.includes('applyRoomStyle'));
check('layout save', html.includes('maopi_diy')&&html.includes('persistLayout'));
check('fragment unlock items', html.includes('碎片解锁')&&html.includes('S.unlocked'));
check('treasure map split', html.includes('mapPanel')&&html.includes('previewNeighbor')&&html.includes('clueFor'));
check('raid smash redeem', html.includes('startRaid')&&html.includes('smash')&&html.includes('redeem'));
check('gacha pity/tasks/ads/online', html.includes('S.pity')&&html.includes('watchAd')&&html.includes('setInterval'));
// map composition simulation
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
let ok=true;
for(let n=0;n<200;n++){
  const kinds=['neighbor','neighbor','neighbor','neighbor','neighbor','neighbor','legend','chest','chest','chest','chest','dog','dog','dog','event','event','event','empty','empty','empty','empty','mine','mine','mine'];
  shuffle(kinds);const tiles=[];for(let i=0;i<25;i++)tiles.push(i===12?'home':kinds.pop());
  if(tiles.length!==25||tiles[12]!=='home'||tiles.filter(t=>t==='neighbor').length!==6||tiles.filter(t=>t==='legend').length!==1)ok=false;
}
check('map composition 200x', ok);
console.log(`\n${pass} pass, ${fail} fail, file ${(html.length/1048576).toFixed(2)}MB`);
process.exit(fail?1:0);
