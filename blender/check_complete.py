"""Compare exported glTF world vertices and test hinged doors after import."""
from pathlib import Path
import bpy,math
from mathutils import Vector
root=Path(__file__).parent
def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(root/path))
    bpy.context.view_layer.update()
    return {o.name:[o.matrix_world@v.co for v in o.data.vertices] for o in bpy.context.scene.objects if o.type=='MESH'}
base=load('plan-b.glb')
full=load('plan-b-complete.glb')
assert full.keys()-base.keys()=={'Ceiling'}
for n,verts in base.items():
    assert len(verts)==len(full[n]),n
    assert max((a-b).length for a,b in zip(verts,full[n]))<.0001,n
assert abs(min(v.z for v in full['Ceiling'])-2.85)<.001
objs=bpy.data.objects
assert (objs['Entry_anchor'].matrix_world.translation-Vector((3.02,-.12,0))).length<.001
doors=[o for o in bpy.context.scene.objects if o.name.endswith('_Hinge')]
assert len(doors)==4
for hinge in doors:
    door=hinge.name[:-6]
    assert {child.name for child in hinge.children}=={door,door+'_Details'}
    hinge.rotation_mode='XYZ'
    hinge.rotation_euler.z=math.radians(hinge['openDegrees'])
    bpy.context.view_layer.update()
    pos=objs[door].matrix_world.translation
    delta=pos-hinge.matrix_world.translation
    print(door,tuple(round(x,3) for x in delta))
    if door.startswith('Wet'):assert delta.x<-.43
    elif door=='Bedroom_2_Door':assert delta.y>.43
    else:assert delta.y<-.43
print('Verified',len(full),'meshes, ceiling, entrance and four hinges.')
