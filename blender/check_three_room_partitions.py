"""Re-import the shipped partition GLB and measure its game constraints."""
from pathlib import Path
import bpy, json, sys
from collections import Counter

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,r'C:/Users/Admin123/.codex/skills/blender-asset-qa/scripts')
import qa_check
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root/'assets/layouts/three-room-partitions.glb'))
bpy.context.view_layer.update()
objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
points=[o.matrix_world@v.co for o in objects for v in o.data.vertices]
dim=[round(max(p[i] for p in points)-min(p[i] for p in points),4) for i in range(3)]
tris=sum(len(p.vertices)-2 for o in objects for p in o.data.polygons)
qa=qa_check.run(profile='game',eps=.001,tol=.01)
result=dict(meshes=len(objects),triangles=tris,dimensions_xyz=dim,
    min_z=round(min(p.z for p in points),4),qa_pass=qa['pass'],
    errors=qa['errors'],warnings=dict(Counter(w.split(':',1)[0] for w in qa['warnings'])))
print('PARTITION_QA '+json.dumps(result,ensure_ascii=False))
assert len(objects)==7 and tris<20000 and abs(result['min_z'])<.02
