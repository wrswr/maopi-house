// Validate the published single-file festival catalog and its core glTF assets.
const fs=require('node:fs'), assert=require('node:assert/strict'), crypto=require('node:crypto');
const html=fs.readFileSync('src/index.html','utf8');
const section=html.split('/* FESTIVAL_ASSETS_BEGIN */')[1]?.split('/* FESTIVAL_ASSETS_END */')[0];
assert.ok(section,'missing festival assets');
const assets=JSON.parse('{'+section.slice(1)+'}');
const ids=Object.keys(assets); assert.ok(ids.length>=50);
const catalogSection=html.split('/* FESTIVAL_CATALOG_BEGIN */')[1]?.split('/* FESTIVAL_CATALOG_END */')[0];
assert.ok(catalogSection,'missing festival catalog');
const festivalRows=[...catalogSection.matchAll(/\{id:'(festival_[^']+)',name:'[^']+',cat:'([^']+)'/g)];
assert.equal(festivalRows.length,ids.length,'festival catalog item count');
assert.ok(festivalRows.every(([,id,cat])=>assets[id]&&cat==='春节'),'all festival items use the 春节 shop category');
assert.ok(html.includes("const HALL_CATS=['全部','春节'"),'dedicated 春节 mall tab');
for(const id of ids){
  assert.ok(html.includes("{id:'"+id+"',name:"),id+' catalog');
  assert.ok(html.includes(id+':{foot:['),id+' footprint');
  const a=assets[id], b=Buffer.from(a.glb,'base64');
  assert.equal(b.toString('ascii',0,4),'glTF',id); assert.equal(b.readUInt32LE(4),2,id);
  assert.equal(b.readUInt32LE(8),b.length,id); assert.ok(b.length<=200*1024,id+' size');
  const g=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
  assert.ok(g.meshes?.length&&g.materials?.length,id+' mesh');
  assert.ok(!g.extensionsRequired?.length,id+' extensions');
  let tris=0, minY=Infinity;
  for(const mesh of g.meshes) for(const p of mesh.primitives){
    const pos=g.accessors[p.attributes.POSITION]; minY=Math.min(minY,pos.min[1]);
    tris+=(p.indices!==undefined?g.accessors[p.indices].count:pos.count)/3;
  }
  assert.ok(tris<=20000,id+' triangles'); assert.ok(Math.abs(minY)<.015,id+' ground '+minY);
  assert.ok(Buffer.from(a.thumb.split(',')[1],'base64').subarray(0,2).equals(Buffer.from([255,216])),id+' thumbnail');
  const source=fs.readFileSync('assets/furniture/'+id+'.glb');
  assert.equal(source.toString('ascii',0,4),'glTF',id+' source GLB');
  assert.equal(source.readUInt32LE(8),source.length,id+' source length');
  const sg=JSON.parse(source.toString('utf8',20,20+source.readUInt32LE(12)));
  let sourceTris=0;
  for(const mesh of sg.meshes) for(const p of mesh.primitives){
    const pos=sg.accessors[p.attributes.POSITION];
    sourceTris+=(p.indices!==undefined?sg.accessors[p.indices].count:pos.count)/3;
  }
  assert.equal(sourceTris,tris,id+' source triangles');
}
const parts=Buffer.concat([1,2,3,4].map(i=>Buffer.from(fs.readFileSync('src/parts/index.part'+i+'.txt','utf8').replace(/\r\n/g,'\n'))));
assert.equal(crypto.createHash('sha256').update(parts).digest('hex'),crypto.createHash('sha256').update(html).digest('hex'));
console.log('Festival catalog: '+ids.length+' assets passed');
