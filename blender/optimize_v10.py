import bpy, os
src=os.path.expanduser("~/workspace/proactivity/house-raid-demo/blender-room-v10.blend")
out=os.path.expanduser("~/workspace/proactivity/house-raid-demo/mobile/room-v10-decimated.glb")
bpy.ops.wm.open_mainfile(filepath=src)
def tris(o): return sum(len(p.vertices)-2 for p in o.data.polygons)
before=sum(tris(o) for o in bpy.context.scene.objects if o.type=='MESH')
for o in list(bpy.context.scene.objects):
    if o.type!='MESH': continue
    t=tris(o); name=o.name.lower()
    if 'leaves' in name or 'pebbles' in name: ratio=0.07
    elif t>20000: ratio=0.30
    elif t>8000: ratio=0.40
    elif t>3000: ratio=0.55
    else: continue
    # unique mesh data before modifying (duplicates share)
    o.data=o.data.copy()
    mod=o.modifiers.new("mobile_decimate","DECIMATE"); mod.ratio=ratio; mod.use_collapse_triangulate=True
    bpy.context.view_layer.objects.active=o
    try: bpy.ops.object.modifier_apply(modifier=mod.name)
    except Exception as e: print("DECIMATE_FAIL",o.name,e)
after=sum(tris(o) for o in bpy.context.scene.objects if o.type=='MESH')
print(f"TRIS_BEFORE {before} TRIS_AFTER {after}")
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH': o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True)
print("EXPORTED",out,os.path.getsize(out))
