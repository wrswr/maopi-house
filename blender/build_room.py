import bpy,math,os
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=32;s.cycles.device='CPU';s.cycles.use_denoising=True
s.render.resolution_x=1280;s.render.resolution_y=800;s.view_settings.view_transform='Filmic';s.view_settings.look='Medium High Contrast';s.view_settings.exposure=-.25

def mat(name,c,r=.7,emit=None,es=0):
 m=bpy.data.materials.new(name);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=r
 if emit:b.inputs['Emission Color'].default_value=(*emit,1);b.inputs['Emission Strength'].default_value=es
 return m
def box(n,loc,dim,m,bev=.01,rot=(0,0,0)):
 bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot);o=bpy.context.object;o.name=n;o.dimensions=dim;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 if bev:mod=o.modifiers.new('b','BEVEL');mod.width=bev;mod.segments=2
 if m:o.data.materials.append(m)
 return o
def cyl(n,loc,r,d,m,rot=(0,0,0)):
 bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=d,location=loc,rotation=rot);o=bpy.context.object;o.name=n;o.data.materials.append(m);return o

wall=mat('wall',(.88,.82,.72),.92);accent=mat('accent',(.38,.5,.46),.92);white=mat('white',(.95,.95,.93),.5);wood=mat('wood',(.42,.25,.13),.5);dark=mat('dark',(.08,.07,.06),.4)
# wood floor via brick texture shader
fm=bpy.data.materials.new('wood floor');fm.use_nodes=True;nt=fm.node_tree;bs=nt.nodes['Principled BSDF'];bs.inputs['Roughness'].default_value=.42
tex=nt.nodes.new('ShaderNodeTexCoord');brick=nt.nodes.new('ShaderNodeTexBrick');brick.inputs['Color1'].default_value=(.55,.34,.18,1);brick.inputs['Color2'].default_value=(.68,.44,.24,1);brick.inputs['Mortar'].default_value=(.3,.19,.1,1);brick.inputs['Scale'].default_value=.65;brick.inputs['Mortar Size'].default_value=.008;brick.inputs['Brick Width'].default_value=1.35;brick.inputs['Row Height'].default_value=.38
noise=nt.nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=18;noise.inputs['Detail'].default_value=5
mix=nt.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs['Fac'].default_value=.28
nt.links.new(tex.outputs['Object'],brick.inputs['Vector']);nt.links.new(tex.outputs['Object'],noise.inputs['Vector']);nt.links.new(brick.outputs['Color'],mix.inputs[1]);nt.links.new(noise.outputs['Color'],mix.inputs[2]);nt.links.new(mix.outputs['Color'],bs.inputs['Base Color'])
box('floor',(0,0,-.06),(8.4,6.4,.12),fm,0)
box('back wall',(0,3.18,1.65),(8.4,.16,3.3),wall,0);box('left wall',(-4.18,0,1.65),(.16,6.4,3.3),accent,0)
box('skirt b',(0,3.06,.09),(8.4,.06,.18),white,.01);box('skirt l',(-4.06,0,.09),(.06,6.4,.18),white,.01)
# window back-left with outdoor gradient
box('window sky',(-2.55,3.08,1.95),(2.0,.05,1.55),mat('sky',(.62,.82,.95),.1,(.62,.82,.95),1.4),0)
for dx in (-1.02,0,1.02):box('win v',(-2.55+dx,3.04,1.95),(.07,.08,1.65),white,.01)
for dz in (-.82,0,.82):box('win h',(-2.55,3.04,1.95+dz),(2.1,.08,.07),white,.01)
# curtains
for x in (-3.72,-1.38):
 for i in range(5):box('curtain',(x+i*.07,2.96,1.9),(.055,.06,1.95),mat('curtain',(.72,.55,.38),.95),.02)
# art + rug
box('art frame',(.65,3.06,2.15),(1.25,.06,.9),wood,.015);box('art',(.65,3.02,2.15),(1.1,.04,.75),mat('art',(.78,.45,.25),.9),0)
box('rug',(.35,-.55,.025),(4.7,3.1,.05),mat('rug',(.62,.52,.4),1),.04)
box('rug inner',(.35,-.55,.055),(4.3,2.7,.012),mat('rug2',(.72,.62,.48),1),.03)

BASE=os.path.expanduser('~/workspace/proactivity/house-raid-demo/assets')
def import_asset(aid,loc,target_w,rot_z=0):
 before=set(bpy.data.objects);path=os.path.join(BASE,aid,f'{aid}_1k.gltf')
 bpy.ops.import_scene.gltf(filepath=path);objs=[o for o in bpy.data.objects if o not in before]
 # bbox in world
 pts=[]
 for o in objs:
  if o.type=='MESH':pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
 mn=Vector((min(p.x for p in pts),min(p.y for p in pts),min(p.z for p in pts)));mx=Vector((max(p.x for p in pts),max(p.y for p in pts),max(p.z for p in pts)))
 size=mx-mn;scale=target_w/max(size.x,size.y);center=(mn+mx)/2
 # parent empty at origin then transform group around center-bottom
 empty=bpy.data.objects.new(aid+'_root',None);s.collection.objects.link(empty)
 for o in objs:
  if o.parent is None:o.parent=empty
 empty.scale=(scale,scale,scale);empty.rotation_euler=(0,0,rot_z)
 # after scale/rot, approximate placement: move so center xz? use rotated center offset
 c=Vector((center.x*scale,center.y*scale,0));c.rotate(empty.rotation_euler)
 empty.location=(loc[0]-c.x,loc[1]-c.y,-mn.z*scale)
 print(aid,'size',tuple(size),'scale',scale)
 return empty

import_asset('Sofa_01',(.45,1.55),2.7,0)       # against back wall facing camera
import_asset('CoffeeTable_01',(.45,-.35),1.35,0)
import_asset('ArmChair_01',(2.55,-.75),1.0,-.65)
import_asset('dining_table',(-2.65,-1.35),1.9,0)
import_asset('dining_chair_02',(-3.55,-1.35),.55,math.pi/2)
import_asset('dining_chair_02',(-1.75,-1.35),.55,-math.pi/2)
import_asset('potted_plant_01',(3.55,2.25),.85,0)
import_asset('potted_plant_01',(-3.65,2.45),.65,0)
# floor lamp + pendant + bookshelf procedural
cyl('lamp base',(2.25,2.35,.04),.22,.07,dark);cyl('lamp pole',(2.25,2.35,.85),.025,1.65,dark)
bpy.ops.mesh.primitive_cone_add(radius1=.34,radius2=.24,depth=.48,location=(2.25,2.35,1.85));o=bpy.context.object;o.data.materials.append(mat('shade',(.95,.8,.55),.9,(1,.72,.4),.7))
for x in (-.6,1.3):
 cyl('cord',(x,-.3,2.9),.012,.75,dark);bpy.ops.mesh.primitive_cone_add(radius1=.3,radius2=.09,depth=.34,location=(x,-.3,2.45));o=bpy.context.object;o.data.materials.append(dark)
# low media console right + decor books/vase on coffee table
box('console',(3.72,.65,.38),(.55,2.0,.68),wood,.02)
cols=[(.6,.16,.12),(.14,.3,.52),(.82,.58,.16),(.22,.46,.3)]
for i,c in enumerate(cols):box('book',(.25+i*.11,-.15,.55),(.09,.42,.05),mat(f'bk{i}',c,.8),.008,(0,0,.12))
cyl('mug',(.75,-.68,.58),.075,.14,mat('mug',(.85,.35,.2),.35))
# lights
def light(n,t,loc,e,c=(1,.92,.8),size=4):
 d=bpy.data.lights.new(n,t);d.energy=e;d.color=c
 if t=='AREA':d.shape='RECTANGLE';d.size=size;d.size_y=size*.7
 o=bpy.data.objects.new(n,d);o.location=loc;s.collection.objects.link(o);return o
sun=light('sun','SUN',(4,-4,7),3.4,(1,.88,.72));sun.rotation_euler=(math.radians(50),math.radians(15),math.radians(35))
win=light('window','AREA',(-2.55,2.7,2.0),420,(.8,.9,1),2.2);win.rotation_euler=(math.radians(90),0,0)
fill=light('fill','AREA',(4,-5,4),320,(1,.94,.86),5);fill.rotation_euler=(math.radians(65),0,math.radians(35))
light('lamp','POINT',(2.25,2.25,1.85),28,(1,.7,.4))
w=bpy.data.worlds['World'];w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.68,.8,.92,1);w.node_tree.nodes['Background'].inputs[1].default_value=.45
camd=bpy.data.cameras.new('cam');cam=bpy.data.objects.new('cam',camd);s.collection.objects.link(cam);s.camera=cam;cam.location=(7.4,-8.8,6.2);camd.lens=44
cam.rotation_euler=(Vector((-.15,.15,.7))-cam.location).to_track_quat('-Z','Y').to_euler()
out=os.path.expanduser('~/workspace/proactivity/house-raid-demo');s.render.filepath=os.path.join(out,'blender-room-v2.png')
bpy.ops.render.render(write_still=True);bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out,'blender-room-v2.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(out,'blender-room-v2.glb'),export_format='GLB')
print('DONE V2')
