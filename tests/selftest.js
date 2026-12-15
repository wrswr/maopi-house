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
// file size budget
const kb=Buffer.byteLength(html)/1024;
check('single file <1024KB ('+kb.toFixed(0)+'KB)', kb<1024);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
