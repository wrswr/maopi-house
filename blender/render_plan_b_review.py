"""Render an empty-house material review from the current plan B scene."""
from pathlib import Path
import bpy

root = Path(__file__).resolve().parents[1]
scene = bpy.context.scene
assert scene.camera is not None
scene.render.engine = "CYCLES"
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.render.resolution_x = 1440
scene.render.resolution_y = 810
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = str(root / "docs" / "acceptance" / "plan-b-living-final.png")
bpy.ops.render.render(write_still=True)
print("PLAN_B_REVIEW", scene.render.filepath)
