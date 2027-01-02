from pathlib import Path
import bpy,sys
from mathutils.bvhtree import BVHTree
sys.path.insert(0,r'C:/Users/Admin123/.codex/skills/blender-asset-qa/scripts')
from qa_check import _point_in_tri
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(Path(__file__).resolve().parents[1]/'assets/layouts/three-room-partitions.glb'))
objs=[o for o in bpy.context.scene.objects if o.type=='MESH']
verts=[];tris=[];meta=[]
for o in objs:
    o.data.calc_loop_triangles(); n=len(verts)
    verts.extend(o.matrix_world@v.co for v in o.data.vertices)
    for t in o.data.loop_triangles:
        tris.append(tuple(n+i for i in t.vertices));meta.append((o.name,(o.matrix_world.to_3x3()@t.normal).normalized()))
bvh=BVHTree.FromPolygons(verts,tris,all_triangles=True)
hits=[]
for i,t in enumerate(tris):
    if 'shell_wood' not in meta[i][0]:continue
    a,b,c=[verts[j] for j in t]; n=meta[i][1]; center=(a+b+c)/3
    for p in (center,center.lerp(a,.6),center.lerp(b,.6),center.lerp(c,.6)):
      for _,_,j,_ in bvh.find_nearest_range(p,.001):
        if j is None or 'shell_plaster' not in meta[j][0] or n.dot(meta[j][1])<.999:continue
        aa,bb,cc=[verts[k] for k in tris[j]]
        if _point_in_tri(p-meta[j][1]*meta[j][1].dot(p-aa),aa,bb,cc,meta[j][1]):
            hits.append((tuple(round(v,3) for v in p),tuple(round(v,2) for v in n)))
print('OVERLAP_SAMPLES',hits[:20])
