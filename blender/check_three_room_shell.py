"""Re-import and check the exported game shell with the project Blender QA skill."""
from collections import Counter
from pathlib import Path
import json
import sys

import bpy

ROOT = Path(__file__).resolve().parents[1]
QA_DIR = Path(r"C:/Users/Admin123/.codex/skills/blender-asset-qa/scripts")
sys.path.insert(0, str(QA_DIR))
import qa_check

glb = ROOT / "assets" / "layouts" / "three-bedroom-shell.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(glb))
bpy.context.view_layer.update()
meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
points = [obj.matrix_world @ vertex.co for obj in meshes for vertex in obj.data.vertices]
report = qa_check.run(profile="game", eps=.003, tol=.01)
triangles = sum(sum(len(poly.vertices)-2 for poly in obj.data.polygons) for obj in meshes)
result = {
    "file": str(glb),
    "bytes": glb.stat().st_size,
    "meshes": len(meshes),
    "triangles": triangles,
    "dimensions_xyz": [round(max(p[i] for p in points)-min(p[i] for p in points), 4) for i in range(3)],
    "bounds_min_xyz": [round(min(p[i] for p in points), 4) for i in range(3)],
    "object_bounds": [{
        "name": obj.name,
        "min": [round(min((obj.matrix_world @ v.co)[i] for v in obj.data.vertices), 3) for i in range(3)],
        "max": [round(max((obj.matrix_world @ v.co)[i] for v in obj.data.vertices), 3) for i in range(3)],
    } for obj in meshes],
    "materials": sorted({m.name for o in meshes for m in o.data.materials if m}),
    "images": sorted({n.image.name for m in bpy.data.materials if m.node_tree for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image}),
    "pass": report["pass"],
    "errors": report["errors"],
    "warning_categories": dict(Counter(x.split(":", 1)[0] for x in report["warnings"])),
}
print("THREE_ROOM_SHELL_QA " + json.dumps(result, ensure_ascii=False))
