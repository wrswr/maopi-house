"""Report the bed's embedded and high-detail GLBs through the project import path."""
from collections import Counter
from pathlib import Path
import base64
import json
import re
import sys
import tempfile

import bpy

ROOT = Path(__file__).resolve().parents[1]
QA_DIR = Path(r"C:/Users/Admin123/.codex/skills/blender-asset-qa/scripts")
sys.path.insert(0, str(QA_DIR))
import qa_check

html = (ROOT / "src/index.html").read_text(encoding="utf-8")
match = re.search(r'"bed":\{"glb":"([^"]+)"', html)
if not match:
    raise SystemExit("embedded bed GLB was not found in src/index.html")

with tempfile.TemporaryDirectory(prefix="maopi-bed-qa-") as temp:
    embedded = Path(temp) / "bed-inline.glb"
    embedded.write_bytes(base64.b64decode(match.group(1)))
    files = [embedded, ROOT / "assets/furniture/bed.glb"]
    report = []
    for path in files:
        if not path.is_file():
            report.append({"file": str(path), "missing": True})
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path))
        bpy.context.view_layer.update()
        objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        points = [o.matrix_world @ v.co for o in objects for v in o.data.vertices]
        result = qa_check.run(profile="game", eps=0.003, tol=0.01)
        report.append({
            "file": path.name,
            "bytes": path.stat().st_size,
            "meshes": len(objects),
            "triangles": sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons),
            "dimensions_xyz": [round(max(p[i] for p in points) - min(p[i] for p in points), 4) for i in range(3)],
            "bounds_min_xyz": [round(min(p[i] for p in points), 4) for i in range(3)],
            "materials": sorted({m.name for o in objects for m in o.data.materials if m}),
            "images": sorted({n.image.name for m in bpy.data.materials if m.node_tree for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image}),
            "pass": result["pass"],
            "errors": result["errors"],
            "warning_categories": dict(Counter(x.split(":", 1)[0] for x in result["warnings"])),
        })
print("BED_ASSET_QA " + json.dumps(report, ensure_ascii=False))
