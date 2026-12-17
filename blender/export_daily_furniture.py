# Export daily-life furniture additions: Poly Haven CC0 + Blender-modeled appliances.
import bpy, os, math, json
from mathutils import Vector
SRC=os.path.expanduser('~/workspace/proactivity/house-raid-demo/assets')
OUT=os.path.expanduser('~/workspace/projects/maopi-house/assets/furniture')
ITEMS={
 'wall_clock':('wall_clock',2500),'mirror':('ornate_mirror_01',3000),
 'books':('book_encyclopedia_set_01',3000),'trash_can':('metal_trash_can',2500),
 'aircon':('exterior_aircon_unit',3000),'laptop':('classic_laptop',3000),
 'bowl':('wooden_bowl_01',1500),'alarm_clock':('alarm_clock_01',2500),
 'wardrobe2':('chinese_cabinet',5000),'rocking_chair':('Rockingchair_01',4000),
 'stove':('electric_stove',5000),'suitcase':('vintage_suitcase',3000),
 'photo_frame':('standing_picture_frame_01',2000),
}
def clear(): bpy.ops.wm.read_factory_settings(use_empty=True)
def tris(objs):
 n=0
 for o in objs:
  if o.type=='MESH': o.data.calc_loop_triangles(); n+=len(o.data.loop_triangles)
 return n
def normalize(objs):
 bpy.ops.object.select_all(action='SELECT')
 bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 mins=Vector((1e9,)*3);maxs=Vector((-1e9,)*3)
 for o in objs:
  if o.type!='MESH':continue
  for c in o.bound_box:
   w=o.matrix_world@Vector(c);mins=Vector(map(min,mins,w));maxs=Vector(map(max,maxs,w))
 cx,cy=(mins.x+maxs.x)/2,(mins.y+maxs.y)/2
 for o in objs:o.location.x-=cx;o.location.y-=cy;o.location.z-=mins.z
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.transform_apply(location=True,rotation=False,scale=False)
 return maxs-mins
def shrink(objs,target):
 total=tris(objs)
 if total<=target:return total
 for o in objs:
  if o.type!='MESH':continue
  o.data.calc_loop_triangles();t=len(o.data.loop_triangles)
  if t<500:continue
  m=o.modifiers.new('dec','DECIMATE');m.ratio=max(0.06,target/total)
  bpy.context.view_layer.objects.active=o
  try:bpy.ops.object.modifier_apply(modifier=m.name)
  except Exception as e:print('dec fail',o.name,e)
 return tris(objs)
def strip_maps():
 for m in bpy.data.materials:
  if not m.use_nodes:continue
  nt=m.node_tree
  for n in list(nt.nodes):
   if n.type=='TEX_IMAGE':
    keep=any(l.to_socket.name=='Base Color' for l in n.outputs[0].links) or \
         any(l2.to_socket.name=='Base Color' for l in n.outputs[0].links for l2 in (l.to_node.outputs[0].links if l.to_node.outputs else []))
    if not keep:nt.nodes.remove(n)
  for n in list(nt.nodes):
   if n.type=='NORMAL_MAP':nt.nodes.remove(n)
 for img in bpy.data.images:
  if max(img.size)>256:
   s=256/max(img.size);img.scale(max(1,int(img.size[0]*s)),max(1,int(img.size[1]*s)))
def export(cid):
 p=os.path.join(OUT,cid+'.glb')
 bpy.ops.export_scene.gltf(filepath=p,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=66,export_apply=True,export_yup=True)
 return os.path.getsize(p)
results={}
for cid,(folder,target) in ITEMS.items():
 clear();gltf=None
 for f in os.listdir(os.path.join(SRC,folder)):
  if f.endswith('.gltf'):gltf=os.path.join(SRC,folder,f)
 bpy.ops.import_scene.gltf(filepath=gltf)
 objs=list(bpy.context.scene.objects);dims=normalize(objs);after=shrink(objs,target);strip_maps()
 results[cid]=(round(dims.x,2),round(dims.y,2),round(dims.z,2),after,export(cid))
 print('ITEM',cid,results[cid],flush=True)
# ---- Blender-modeled daily items ----
def mat(name,color,rough=0.7,metal=0.0):
 m=bpy.data.materials.new(name);m.use_nodes=True
 b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*color,1)
 b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;return m
def box(name,loc,scale,material,bevel=0.015):
 bpy.ops.mesh.primitive_cube_add(location=loc);o=bpy.context.active_object;o.name=name;o.dimensions=scale
 bpy.ops.object.transform_apply(scale=True)
 if bevel:
  md=o.modifiers.new('bev','BEVEL');md.width=bevel;md.segments=2;bpy.ops.object.modifier_apply(modifier=md.name)
 o.data.materials.append(material);return o
def cyl(name,loc,radius,depth,material,verts=28,rot=(0,0,0)):
 bpy.ops.mesh.primitive_cylinder_add(location=loc,radius=radius,depth=depth,vertices=verts)
 o=bpy.context.active_object;o.name=name;o.rotation_euler=rot;o.data.materials.append(material);return o
def finish(cid):
 objs=list(bpy.context.scene.objects);dims=normalize(objs)
 results[cid]=(round(dims.x,2),round(dims.y,2),round(dims.z,2),tris(objs),export(cid));print('ITEM',cid,results[cid],flush=True)
# fridge 双开门冰箱
clear();body=mat('fridgebody',(0.82,0.84,0.86),0.35,0.55);dark=mat('dark',(0.15,0.16,0.18),0.5);steel=mat('steel',(0.6,0.62,0.65),0.3,0.9)
box('fridge',(0,0,0.9),(0.92,0.68,1.8),body,0.03)
box('doorL',(-0.235,0.35,1.18),(0.44,0.03,1.16),mat('door',(0.88,0.89,0.9),0.3,0.4),0.01)
box('doorR',(0.235,0.35,1.18),(0.44,0.03,1.16),mat('door2',(0.88,0.89,0.9),0.3,0.4),0.01)
box('freezer',(0,0.35,0.32),(0.88,0.03,0.52),mat('door3',(0.86,0.87,0.88),0.3,0.4),0.01)
cyl('handleL',(-0.05,0.4,1.25),0.014,0.55,steel);cyl('handleR',(0.05,0.4,1.25),0.014,0.55,steel)
box('dispenser',(-0.24,0.375,1.28),(0.2,0.02,0.3),dark,0.008)
box('display',(0.24,0.375,1.62),(0.16,0.015,0.07),mat('screen',(0.1,0.35,0.45),0.2),0.005)
for x in(-0.38,0.38):box('foot',(x,0.24,0.025),(0.08,0.08,0.05),dark,0.01)
finish('fridge')
# washer 滚筒洗衣机
clear();steel=mat('steel',(0.6,0.62,0.65),0.3,0.9);wb=mat('washer',(0.9,0.9,0.91),0.4,0.2);glass=mat('glass',(0.12,0.16,0.2),0.15,0.3)
box('washer',(0,0,0.43),(0.6,0.58,0.86),wb,0.03)
cyl('door',(0,0.3,0.44),0.24,0.05,steel,36,(math.radians(90),0,0))
cyl('glass',(0,0.325,0.44),0.2,0.03,glass,36,(math.radians(90),0,0))
box('panel',(0,0.3,0.79),(0.56,0.03,0.12),mat('panel',(0.25,0.27,0.3),0.4),0.01)
cyl('knob',(-0.18,0.325,0.79),0.035,0.03,steel,24,(math.radians(90),0,0))
box('wscreen',(0.12,0.32,0.79),(0.2,0.02,0.06),mat('ws',(0.15,0.5,0.6),0.2),0.005)
finish('washer')
# dumbbell 哑铃一对
clear();iron=mat('iron',(0.16,0.16,0.18),0.45,0.7);grip=mat('grip',(0.35,0.36,0.38),0.35,0.9)
for dy in(-0.14,0.14):
 cyl('bar',(0,dy,0.11),0.02,0.42,grip,16,(0,math.radians(90),0))
 for dx,r in((-0.17,0.11),(-0.12,0.095),(0.12,0.095),(0.17,0.11)):
  cyl('plate',(dx,dy,0.11),r,0.045,iron,28,(0,math.radians(90),0))
finish('dumbbell')
# yoga mat 瑜伽垫卷+展开
clear();ym=mat('yogamat',(0.45,0.62,0.58),0.95);ym2=mat('yogamat2',(0.85,0.6,0.55),0.95)
box('mat',(0,0,0.012),(1.75,0.62,0.024),ym,0.01)
cyl('roll',(0.72,0,0.09),0.085,0.6,ym2,24,(math.radians(90),0,0))
finish('yoga_mat')
# cat bed 猫窝
clear();cb=mat('catbed',(0.82,0.72,0.62),1.0);cb2=mat('catbed2',(0.92,0.85,0.75),1.0)
cyl('base',(0,0,0.07),0.3,0.14,cb,32)
bpy.ops.mesh.primitive_torus_add(location=(0,0,0.15),major_radius=0.27,minor_radius=0.07,major_segments=32,minor_segments=12)
bpy.context.active_object.data.materials.append(cb)
cyl('cushion',(0,0,0.13),0.23,0.06,cb2,32)
finish('cat_bed')
# mug 马克杯
clear();mg=mat('mug',(0.75,0.35,0.28),0.35);coffee=mat('coffee',(0.25,0.15,0.09),0.25)
cyl('mug',(0,0,0.055),0.045,0.11,mg,28)
cyl('coffee',(0,0,0.105),0.04,0.012,coffee,28)
bpy.ops.mesh.primitive_torus_add(location=(0.055,0,0.055),major_radius=0.032,minor_radius=0.008,major_segments=24,minor_segments=8)
h=bpy.context.active_object;h.rotation_euler=(0,math.radians(90),0);h.data.materials.append(mg)
finish('mug')
# plush 玩偶熊(少女/猫奴)
clear();fur=mat('fur',(0.78,0.62,0.48),1.0);fur2=mat('fur2',(0.92,0.82,0.68),1.0);eye=mat('eye',(0.08,0.07,0.07),0.3)
def sph(name,loc,scale,material):
 bpy.ops.mesh.primitive_uv_sphere_add(location=loc,radius=1,segments=24,ring_count=16)
 o=bpy.context.active_object;o.name=name;o.scale=scale;bpy.ops.object.transform_apply(scale=True);o.data.materials.append(material);return o
sph('body',(0,0,0.24),(0.2,0.17,0.24),fur);sph('belly',(0,0.13,0.22),(0.13,0.08,0.16),fur2)
sph('head',(0,0,0.58),(0.19,0.17,0.17),fur);sph('muzzle',(0,0.14,0.53),(0.09,0.07,0.07),fur2)
for x in(-0.14,0.14):sph('ear',(x,0,0.73),(0.07,0.05,0.07),fur)
for x in(-0.07,0.07):sph('eye',(x,0.155,0.62),(0.02,0.015,0.02),eye)
for x in(-0.24,0.24):sph('arm',(x,0.02,0.3),(0.08,0.08,0.16),fur)
for x in(-0.13,0.13):sph('leg',(x,0.13,0.07),(0.09,0.14,0.08),fur)
finish('plush')
# shoe cabinet 鞋柜+鞋
clear();steel=mat('steel',(0.6,0.62,0.65),0.3,0.9);wood=mat('shoewood',(0.62,0.47,0.33),0.7);wood2=mat('shoewood2',(0.7,0.55,0.4),0.7)
box('cabinet',(0,0,0.5),(0.95,0.34,1.0),wood,0.02)
for i,z in enumerate((0.28,0.62)):
 box('door',(0,0.18,z),(0.88,0.025,0.3),wood2,0.01)
 cyl('knob',(0.3,0.21,z),0.016,0.04,steel,16,(math.radians(90),0,0))
for i,(x,c) in enumerate(((-0.28,(0.8,0.3,0.28)),(0.05,(0.3,0.45,0.7)))):
 sm=mat('shoe'+str(i),c,0.8)
 box('shoe',(x,0.3,0.045),(0.11,0.3,0.09),sm,0.03);box('shoe2',(x+0.14,0.3,0.045),(0.11,0.3,0.09),sm,0.03)
finish('shoe_cabinet')
json.dump(results,open(os.path.join(OUT,'manifest_daily.json'),'w'),indent=1)
print('TOTAL',sum(v[4] for v in results.values()),len(results))
