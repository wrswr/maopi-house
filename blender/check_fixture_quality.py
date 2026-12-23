"""Re-import every Plan B shop fixture and run the game asset QA profile."""
from collections import Counter
from pathlib import Path
import json
import sys
import bpy

qa_dir = Path(r"C:/Users/Admin123/.codex/skills/blender-asset-qa/scripts")
sys.path.insert(0, str(qa_dir))
import qa_check

root = Path(__file__).with_name("fixtures")
report = []
for glb in sorted(root.glob("b_*.glb")):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb))
    result = qa_check.run(profile="game", eps=0.003, tol=0.005)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    triangles = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
    points = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    dimensions = [round(max(p[i] for p in points) - min(p[i] for p in points), 3) for i in range(3)]
    report.append({
        "id": glb.stem,
        "bytes": glb.stat().st_size,
        "meshes": len(meshes),
        "triangles": triangles,
        "dimensions": dimensions,
        "pass": result["pass"],
        "errors": result["errors"],
        "warnings": dict(Counter(x.split(":", 1)[0] for x in result["warnings"])),
    })
print("FIXTURE_QA " + json.dumps(report, ensure_ascii=False))
