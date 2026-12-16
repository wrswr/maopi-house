import bpy, os, math, json
from mathutils import Vector
OUT=os.path.expanduser('~/workspace/projects/maopi-house/assets/furniture')
TH=os.path.join(OUT,'thumbs'); os.makedirs(TH,exist_ok=True)
man=json.load(open(os.path.join(OUT,'manifest.json')))
for cid in man:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT,cid+'.glb'))
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH']
    mins=Vector((1e9,)*3); maxs=Vector((-1e9,)*3)
    for o in objs:
        for c in o.bound_box:
            w=o.matrix_world@Vector(c)
            mins=Vector(map(min,mins,w)); maxs=Vector(map(max,maxs,w))
    center=(mins+maxs)/2; size=max(maxs-mins)
    sc=bpy.context.scene
    sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.use_denoising=True
    sc.render.resolution_x=256; sc.render.resolution_y=256
    sc.render.film_transparent=True
    sc.render.filepath=os.path.join(TH,cid+'.png')
    cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co)
    d=size*2.1+0.6
    co.location=center+Vector((d*0.62,-d*0.78,d*0.55))
    direction=center-co.location
    co.rotation_euler=direction.to_track_quat('-Z','Y').to_euler()
    cam.lens=42; sc.camera=co
    sun=bpy.data.lights.new('s','SUN'); sun.energy=3.2
    so=bpy.data.objects.new('s',sun); sc.collection.objects.link(so)
    so.rotation_euler=(math.radians(50),0,math.radians(35))
    world=bpy.data.worlds.new('w'); world.use_nodes=True
    world.node_tree.nodes['Background'].inputs[0].default_value=(1,0.96,0.9,1)
    world.node_tree.nodes['Background'].inputs[1].default_value=0.55
    sc.world=world
    bpy.ops.render.render(write_still=True)
    print('THUMB',cid,os.path.getsize(sc.render.filepath))
