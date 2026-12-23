const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('src/index.html','utf8');
for(const [,body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(body);
const base=JSON.parse(html.match(/^const ASSETS=(.+);$/m)[1]);
const assets=JSON.parse(html.match(/^Object.assign\(ASSETS,(.+)\);$/m)[1]);
const items=JSON.parse(html.match(/^CATALOG.push\(\.\.\.(.+)\);$/m)[1]);
function verify(encoded){
 const data=Buffer.from(encoded,'base64');
 assert.equal(data.toString('ascii',0,4),'glTF');assert.equal(data.readUInt32LE(8),data.length);
 const json=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)));
 assert(json.meshes.length);
 for(const e of [...json.buffers,...(json.images||[])])assert(!e.uri||e.uri.startsWith('data:'));
 return json;
}
for(const item of Object.values(base))verify(item.glb);
const shell=verify(html.match(/^const PLAN_B_GLB="(.+)";$/m)[1]);
const names=shell.nodes.map(o=>o.name);
assert(names.includes('Ceiling')&&names.includes('Entry_anchor'));
assert.equal(names.filter(x=>x.endsWith('_Hinge')).length,4);
assert.equal(items.length,6);
for(const item of items){
 assert.equal(item.cat,'厨卫');assert(item.fit.length===3&&item.fit.every(Number.isFinite));
 assert(!names.includes(item.id));assert(!base[item.id]);assert(assets[item.id].thumb.startsWith('data:image/png;base64,'));
 verify(assets[item.id].glb);
}
const zoneCode=html.slice(html.indexOf('const planZones='),html.indexOf('function planClamp('));
const point=vm.runInNewContext(zoneCode+'; (x,z)=>planPoint(x,z,.225,.225,walkZones)');
for(const [x,z,dx,dz] of [[-1.99,.12,0,1],[-1.99,-2.55,0,1],[4.07,1.6,0,1],[-2.57,-1.05,1,0],[.59,-2.55,0,1],[.16,5.43,0,1]]){
 for(let i=-10;i<=10;i++){let a=x+i*.05,b=z+i*.05;let [u,v]=point(dx?a:x,dz?b:z);assert(Math.hypot(u-(dx?a:x),v-(dz?b:z))<.001)}
}
for(const [x,z] of [[-3,.12],[2,1.60],[3,-1],[-4,7]]){let [a,b]=point(x,z);assert(Math.hypot(x-a,z-b)>.1)}
assert.equal([1,2,3,4].map(n=>fs.readFileSync('src/parts/index.part'+n+'.txt','utf8')).join(''),html);
console.log('PASS',Object.keys(base).length,'existing assets, 6 new products, shell, passages, wall limits, four parts and inline scripts');
