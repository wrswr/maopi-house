"""Embed the Blender partitions while retaining the procedural fallback."""
from pathlib import Path
import base64, re

root=Path(__file__).resolve().parents[1]
page=root/'src/index.html'
s=page.read_text(encoding='utf8')
for label in ('DATA','BRANCH','END','LOAD'):
    s=re.sub(r'/\* THREE_PART_'+label+r'_BEGIN \*/.*?/\* THREE_PART_'+label+r'_END \*/','',s,flags=re.S)
raw=(root/'assets/layouts/three-room-partitions.glb').read_bytes()
assert raw[:4]==b'glTF'
data=base64.b64encode(raw).decode('ascii')
def block(label,code):
    return '/* THREE_PART_'+label+'_BEGIN */'+code+'/* THREE_PART_'+label+'_END */'
def after(anchor,code):
    global s
    assert s.count(anchor)==1,(anchor,s.count(anchor))
    s=s.replace(anchor,anchor+code,1)

after('const layoutGroup=new THREE.Group();layoutGroup.visible=false;roomGroup.add(layoutGroup);',
      block('DATA',"\nlet threeRoomPartitions=null;const THREE_ROOM_PARTITIONS='"+data+"';\n"))
branch="""
 if(viewLayout==='three'&&threeRoomPartitions){
  layoutGroup.add(threeRoomPartitions.clone(true));
  // Keep the collision segments in the same coordinate system as LAYOUTS.
  L.walls.forEach(([x1,z1,x2,z2,doors])=>{
   const horiz=z1===z2,from=horiz?x1:z1,to=horiz?x2:z2;
   let ivs=[[from,to]];
   (doors||[]).forEach(([at,w])=>{const a=at-w/2,b=at+w/2,next=[];
    ivs.forEach(([p,q])=>{if(a>p)next.push([p,Math.min(a,q)]);if(b<q)next.push([Math.max(b,p),q])});ivs=next});
   ivs.forEach(([p,q])=>{if(q-p<.04)return;const mid=(p+q)/2,len=q-p;
    const cx=horiz?bx(mid):bx(x1),cz=horiz?bz(z1):bz(mid);
    const w=horiz?bw(len):thX,d=horiz?thZ:bd(len);
    LAYOUT_SEGS.push([cx,cz,w,d]);
    for(const sign of [-1,1]){
     const off=(horiz?thZ:thX)/2+.018;
     layoutGroup.add(horiz?aoFloor(w,.55,cx,cz+sign*(off+.27),sign>0?0:Math.PI):
      aoFloor(d,.55,cx+sign*(off+.27),cz,sign>0?-Math.PI/2:Math.PI/2));
    }
   });
  });
 }else{
"""
anchor=' L.walls.forEach(([x1,z1,x2,z2,doors])=>{'
assert s.count(anchor)==1
s=s.replace(anchor,block('BRANCH',branch)+anchor,1)
end=' // 玄关:'
assert s.count(end)==1
s=s.replace(end,block('END','}\n')+end,1)
load="""
// Load the embedded Blender asset before switching the three-room shell.
requestAnimationFrame(()=>{
 try{
  new THREE.GLTFLoader().parse(b64buf(THREE_ROOM_PARTITIONS),'',g=>{
   const mats={shell_plaster:wallMat,shell_upper:layoutUpperMat,shell_trim:trimRealMat,
    shell_wood:walnutMat,shell_door:doorLeafMat,shell_brass:brassRealMat,
    shell_stone:realMat(0x8d8578,.35)};
   g.scene.traverse(o=>{if(!o.isMesh)return;const n=o.material.name;
    if(mats[n])o.material=mats[n];o.castShadow=n!=='shell_upper';o.receiveShadow=n!=='shell_upper'});
   threeRoomPartitions=g.scene;threeRoomPartitions.name='threeRoomPartitions';
   if(viewLayout==='three'){_layoutBuiltKey='';refreshLayoutWalls();if(typeof applyRoomZoom==='function')applyRoomZoom()}
  },e=>console.warn('Three-room partitions unavailable; using procedural walls',e));
 }catch(e){console.warn('Three-room partitions unavailable; using procedural walls',e)}
});
window.__threeRoomShell=()=>({loaded:!!threeRoomPartitions,active:!!layoutGroup.getObjectByName('threeRoomPartitions'),
 meshes:threeRoomPartitions?(()=>{let n=0;threeRoomPartitions.traverse(o=>{if(o.isMesh)n++});return n})():0});
"""
anchor='window.__maopi={'
assert s.count(anchor)==1
s=s.replace(anchor,block('LOAD',load)+anchor,1)
page.write_text(s,encoding='utf8',newline='\n')
print('Embedded partitions',len(raw),'bytes')
