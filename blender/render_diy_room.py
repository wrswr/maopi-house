import bpy, os, math
from mathutils import Vector
OUT=os.path.expanduser('~/workspace/projects/maopi-house/assets/furniture')
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
# floor + walls
def mat(name,color,rough=.9):
    m=bpy.data.materials.new(name);m.use_nodes=True
    b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*color,1);b.inputs['Roughness'].default_value=rough;return m
def box(loc,dims,material):
    bpy.ops.mesh.primitive_cube_add(location=loc);o=bpy.context.active_object;o.dimensions=dims
    bpy.ops.object.transform_apply(scale=True);o.data.materials.append(material);return o
box((0,0,-0.09),(9.6,6.4,0.18),mat('floor',(0.62,0.45,0.30),.7))
box((0,3.2,1.7),(9.6,0.16,3.4),mat('wall',(0.93,0.88,0.80)))
box((-4.8,0,1.7),(0.16,6.4,3.4),mat('wall2',(0.90,0.85,0.77)))
layout=[('rug',0,.4,0,1.15),('sofa',0,1.7,0,1.35),('coffee_table',0,.4,0,1),('armchair',-2.1,.6,-.7,1),
('floor_lamp',2.3,1.9,0,1),('plant',3.4,2.2,0,1.15),('tv_console',0,-2.5,3.14159,1.1),('tv',0,-2.45,0,1.7),
('bookshelf',-3.9,2.2,-.15,1),('pillows',-.5,1.55,-.3,1),('cat_tree',3.9,-1.6,-.3,1.1),('basket',2.5,-.8,0,1.2)]
# note: game z -> blender -y
for cid,x,z,rot,scale in layout:
    before=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT,cid+'.glb'))
    new=[o for o in bpy.context.scene.objects if o not in before]
    for o in new:
        if o.parent is None:
            o.location.x+=x; o.location.y+=-z; o.rotation_euler.z+=rot; o.scale=(scale,scale,scale)
sc.render.engine='CYCLES';sc.cycles.samples=64;sc.cycles.use_denoising=True
sc.render.resolution_x=1280;sc.render.resolution_y=800
sc.render.filepath=os.path.expanduser('~/workspace/projects/maopi-house/docs/store/diy-room-render.png')
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);sc.collection.objects.link(co)
co.location=(7.5,-10.5,7.5)
co.rotation_euler=(Vector((0,0,.6))-co.location).to_track_quat('-Z','Y').to_euler()
cam.lens=40;sc.camera=co
sun=bpy.data.lights.new('s','SUN');sun.energy=3.5
so=bpy.data.objects.new('s',sun);sc.collection.objects.link(so);so.rotation_euler=(math.radians(48),0,math.radians(130))
world=bpy.data.worlds.new('w');world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(1,.95,.88,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.6;sc.world=world
bpy.ops.render.render(write_still=True)
print('RENDERED',os.path.getsize(sc.render.filepath))
