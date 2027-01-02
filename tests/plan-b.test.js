const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('src/index.html','utf8');
for(const [,body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(body);
function parseEmbeddedJson(pattern,label){const match=html.match(pattern);assert.ok(match,label+' embedded JSON');return JSON.parse(match[1].replace(/\/\*[\s\S]*?\*\//g,''))}
const base=parseEmbeddedJson(/^const ASSETS=(.+);$/m,'base assets');
const assets=parseEmbeddedJson(/^Object.assign\(ASSETS,(.+)\);$/m,'added assets');
const items=parseEmbeddedJson(/^CATALOG.push\(\.\.\.(.+)\);$/m,'catalog');
function verify(encoded){
 const data=Buffer.from(encoded,'base64');
 assert.equal(data.toString('ascii',0,4),'glTF');assert.equal(data.readUInt32LE(8),data.length);
 const json=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)));
 assert(json.meshes.length);
 for(const e of [...json.buffers,...(json.images||[])])assert(!e.uri||e.uri.startsWith('data:'));
 return json;
}
for(const item of Object.values(base))verify(item.glb);
const shellBuffer=Buffer.from(html.match(/const THREE_ROOM_PARTITIONS='(.+)';/m)[1],'base64');
const shell=verify(shellBuffer.toString('base64'));
const names=shell.nodes.map(o=>o.name);
for(const part of ['shell_brass','shell_door','shell_plaster','shell_stone','shell_trim','shell_upper','shell_wood'])assert(names.includes(part),part+' partition material');
assert.equal(shell.meshes.length,7);
assert(fs.readFileSync('assets/layouts/three-room-partitions.glb').equals(shellBuffer));
assert.equal(items.length,6);
for(const item of items){
 assert.equal(item.cat,'厨卫');assert(item.fit.length===3&&item.fit.every(Number.isFinite));
 assert(!names.includes(item.id));assert(!base[item.id]);assert(assets[item.id].thumb.startsWith('data:image/png;base64,'));
 verify(assets[item.id].glb);
}
const start=html.indexOf('const LAYOUTS='),end=html.indexOf('function layoutDef(',start);
const layouts=vm.runInNewContext(html.slice(start,end)+';LAYOUTS');
const three=layouts.three,roomNames=Object.values(three.rooms).map(r=>r.name);
assert.equal(three.name,'三室一厅一厨一卫');
for(const room of ['客厅','餐区','主卧','次卧','小卧','厨房','卫生间'])assert(roomNames.includes(room),room+' room');
for(const [id,r] of Object.entries(three.rooms)){assert(r.r[1]>r.r[0]&&r.r[3]>r.r[2],id+' positive room bounds')}
assert(html.includes('function roomBounds(key)')&&html.includes('threeRoomPartitions.clone(true)'));
const parts=[1,2,3,4].map(n=>fs.readFileSync('src/parts/index.part'+n+'.txt','utf8').replace(/\r\n/g,'\n')).join('');
assert.equal(parts,html);
console.log('PASS',Object.keys(base).length,'existing assets, 6 kitchen fixtures, three-room shell, room bounds, four parts and inline scripts');
