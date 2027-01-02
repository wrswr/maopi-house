const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src/index.html'),'utf8');
const marker='window.__maopi={';
if(!source.includes(marker))throw new Error('Game debug surface was not found');

const hook=`window.qa={
 errors:[],
 loadCatalog(){for(const item of CATALOG)boostLoad(item.id);return CATALOG.length},
 stats:()=>loadStats(),catalog:()=>CATALOG,assetIds:()=>Object.keys(ASSETS),physics:()=>PHYS,
 models(){return CATALOG.map(item=>{const o=proto[item.id];if(!o)return{id:item.id,loaded:false};const b=new THREE.Box3().setFromObject(o),s=b.getSize(new THREE.Vector3());return{id:item.id,loaded:true,meshes:(()=>{let n=0;o.traverse(x=>{if(x.isMesh)n++});return n})(),size:[s.x,s.y,s.z]}})},
 clear(){clearPlaced();return true},
 place(id,x=0,z=0,rot=0,y=0,scale=1){const o=spawn(id,x,z,rot,0,null,y,scale);if(!o)return null;scene.add(o);placed.push(o);return o},
 set(rows){clearPlaced();const created=[];for(const a of rows){const [id,x,z,rot=0,tint=0,y=0,host=-1,scale=1]=a,o=spawn(id,x,z,rot,tint,null,y,scale);if(!o)throw new Error('Model not loaded: '+id);scene.add(o);placed.push(o);created.push(o)}for(let i=0;i<rows.length;i++){const h=rows[i][6];if(h>=0&&created[h]){const o=created[i],host=created[h];o.userData.hostRef=host;o.position.y=supportY(host);const t=surfaceTarget(o,host,o.position.x,o.position.z);o.position.x=t.x;o.position.z=t.z}}return created.length},
 placed:()=>placed,select,selected:()=>selected?.userData?.id||null,drag:()=>dragObj?.userData?.id||null,focus:(key)=>focusRoom(key,true),focusState:()=>window.__roomFocus(),layout:()=>layoutType(),camera:()=>({state:__maopi.camState(),clip:renderer.clippingPlanes?.length||0}),resetCamera:camResetView,
 dummy:(id,x=0,z=0,rotation,scaleVal=1)=>{const c=CATALOG.find(v=>v.id===id);return{userData:{id,scaleVal},position:{x,z},rotation:{y:rotation===undefined?(c?.rotY||0):rotation}}},
 target:(item,host,x,z,rotation)=>surfaceTarget(window.qa.dummy(item,0,0,rotation),window.qa.dummy(host),x,z),
 stack:(item,host,rotation,hostRotation)=>canStack(window.qa.dummy(item,0,0,rotation),window.qa.dummy(host,0,0,hostRotation)),
 fit:(item,host,x,z,rotation,hostRotation)=>surfaceTarget(window.qa.dummy(item,0,0,rotation),window.qa.dummy(host,0,0,hostRotation),x,z),
 placement:evalStack,
 overlaps:hasFloorOverlap,
 collisionPairs(){const rows=placed.filter(o=>o.visible).map(o=>({id:o.userData.id,box:hangingBounds(o).clone()})),hits=[];for(let i=0;i<rows.length;i++)for(let j=0;j<i;j++){const a=rows[i].box.clone().expandByScalar(-.005),b=rows[j].box.clone().expandByScalar(-.005);if(!a.isEmpty()&&!b.isEmpty()&&a.intersectsBox(b))hits.push([rows[j].id,rows[i].id])}return hits},
 box(id){const o=placed.find(x=>x.userData.id===id);if(!o)return null;const b=hangingBounds(o);return{p:o.position.toArray(),rot:o.rotation.y,min:b.min.toArray(),max:b.max.toArray()}},
 packFestival(seed=742){clearPlaced();const rand=()=>((seed=(seed*16807)%2147483647)-1)/2147483646;const items=CATALOG.filter(c=>c.id.startsWith('festival_')).map(c=>{const b=new THREE.Box3().setFromObject(proto[c.id]),s=b.getSize(new THREE.Vector3());return{c,area:s.x*s.z}}).sort((a,b)=>b.area-a.area);for(const{c}of items){const o=spawn(c.id,0,0,0,0,null,0);if(!o)return{count:placed.length,failed:c.id,pairs:qa.collisionPairs()};let found=false;for(let i=0;i<2500;i++){const angle=(c.rotY||0)+Math.floor(rand()*8)*Math.PI/8;o.rotation.y=angle;o.position.x=rand()*9.2-4.6;o.position.z=rand()*8.2-4.1;o.position.y=0;scene.add(o);placed.push(o);if(!qa.collisionPairs().length){found=true;break}placed.pop();scene.remove(o)}if(!found)return{count:placed.length,failed:c.id,pairs:qa.collisionPairs()}}return{count:placed.length,failed:null,pairs:qa.collisionPairs(),objects:placed.map(o=>[o.userData.id,o.position.x,o.position.z,o.rotation.y])}},
 wall(items,side='back'){clearPlaced();return items.map((r,i)=>{const vertical=side==='left'||side==='right',start={x:4+i*.35,y:0,z:3.8-i*.4,rot:r.rot||0,hostRef:null},o=spawn(r.id,vertical?start.x:(r.x||start.x),vertical?(r.z||start.z):start.z,start.rot,0,null,start.y);if(!o)throw new Error('Model not loaded: '+r.id);scene.add(o);placed.push(o);o.userData._dragStart={...start};const ok=dropOnWall(o,side,r.height||1.8),returned=!ok&&Math.hypot(o.position.x-start.x,o.position.y-start.y,o.position.z-start.z)<.01&&Math.abs(o.rotation.y-start.rot)<.01&&!mountedSide(o)&&!o.userData.hostRef;const b=hangingBounds(o),result={id:r.id,ok,returned,side,pos:o.position.toArray(),rot:o.rotation.y,mounted:mountedSide(o),bounds:[b.min.toArray(),b.max.toArray()]};if(!ok){scene.remove(o);placed.splice(placed.indexOf(o),1)}return result})},
 frameWall(x=-5.31,y=2.45,z=-.4){camTarget.set(x,y,z);camR=5;camTheta=Math.PI/2;camPhi=1.3;camUpdate()},
 geom:(id)=>{const o=proto[id];if(!o)return null;const b=new THREE.Box3().setFromObject(o),s=b.getSize(new THREE.Vector3());return{min:b.min.toArray(),max:b.max.toArray(),size:s.toArray()}},
 roomBounds:(key)=>roomBounds(key),
 project:(x,y,z)=>{camera.updateMatrixWorld();const p=new THREE.Vector3(x,y,z).project(camera),r=renderer.domElement.getBoundingClientRect();return[r.left+(p.x+1)*r.width/2,r.top+(1-p.y)*r.height/2]},
 floorHit:(x,y)=>{const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2),camera);const p=ray.ray.intersectPlane(floorPlane,new THREE.Vector3());return p?.toArray()||null},
 roomNames:()=>Object.fromEntries(Object.entries(layoutDef(viewLayout).rooms).map(([k,v])=>[k,v.name])),
 collision:()=>({radius:FP_RADIUS,doorWidth:1.05}),
};
window.addEventListener('error',e=>window.qa.errors.push(String(e.message||e.error||'window error')));
window.addEventListener('unhandledrejection',e=>window.qa.errors.push(String(e.reason||'unhandled rejection')));`;

const output=path.join(root,'blender/festival-playtest.local.html');
fs.writeFileSync(output,source.replace(marker,hook+'\n'+marker),'utf8');
console.log('Isolated Ego playtest page:',output,'bytes',fs.statSync(output).size);
