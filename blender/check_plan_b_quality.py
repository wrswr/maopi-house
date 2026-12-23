"""Summarize mesh/material QA for the delivered, re-imported plan B GLB."""
from collections import Counter
from pathlib import Path
import json, sys
import bpy

qa_dir = Path(r"C:/Users/Admin123/.codex/skills/blender-asset-qa/scripts")
sys.path.insert(0, str(qa_dir))
import qa_check

glb = Path(__file__).with_name("plan-b-complete.glb")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(glb))
result = qa_check.run(profile="game", eps=0.003, tol=0.005)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
triangles = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
images = sum(1 for i in bpy.data.images if i.source == "FILE")
materials = len({m.name for o in meshes for m in o.data.materials if m})
points = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
dimensions = [round(max(p[i] for p in points) - min(p[i] for p in points), 3) for i in range(3)]

def category(message):
    if "z-fighting:" in message:
        return "z-fighting"
    if "feeds ['bump']" in message:
        return "bump map color-space"
    if "Non-Color but drives Base Color" in message:
        return "base color map color-space"
    if "duplicate verts=" in message:
        return "modular duplicate vertices"
    if "UV overlap" in message:
        return "intentional repeated UVs"
    if "hidden back-to-back" in message:
        return "touching floor-board faces"
    if "lowest point" in message:
        return "floor slab below z=0"
    if "nonmanifold_edges" in message:
        return "nonmanifold edges"
    if "boundary_edges" in message:
        return "boundary edges"
    if "inside_out_islands" in message:
        return "inside-out islands"
    if "unapplied" in message:
        return "transform"
    if "floating/detached" in message:
        return "floating geometry"
    return "other"

errors = Counter(category(x) for x in result["errors"])
warnings = Counter(category(x) for x in result["warnings"])
summary = {
    "glb": str(glb),
    "bytes": glb.stat().st_size,
    "meshes": len(meshes),
    "materials": materials,
    "images": images,
    "triangles": triangles,
    "dimensions": dimensions,
    "pass": result["pass"],
    "errors": len(result["errors"]),
    "error_categories": errors,
    "warning_categories": warnings,
    "examples": {label: next(x for x in result["errors"] + result["warnings"] if category(x) == label)
                 for label in set(errors) | set(warnings)},
}
print("PLAN_B_QA " + json.dumps(summary, ensure_ascii=False, default=dict))
