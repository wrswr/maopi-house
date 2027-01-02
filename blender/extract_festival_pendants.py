"""Extract the four polished 福 pendant collections into a stable source blend.

Run from the repository root:
blender --background blender/festival-collection.blend --python blender/extract_festival_pendants.py
"""
import bpy
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
PENDANTS={
    'festival_fu_pendant_diamond',
    'festival_fu_pendant_moon',
    'festival_fu_pendant_octagon',
    'festival_fu_pendant_scroll',
}
missing=PENDANTS-set(bpy.data.collections.keys())
if missing:
    raise RuntimeError(f'Pendant collections missing from source scene: {sorted(missing)}')
keep_objects={obj for cid in PENDANTS for obj in bpy.data.collections[cid].all_objects}
for obj in list(bpy.data.objects):
    if obj not in keep_objects:
        bpy.data.objects.remove(obj,do_unlink=True)
for collection in list(bpy.data.collections):
    if collection.name not in PENDANTS:
        bpy.data.collections.remove(collection,do_unlink=True)
for collection in bpy.data.collections:
    collection.hide_render=False
    collection.hide_viewport=False
target=ROOT/'blender'/'festival-pendants-source.blend'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(target))
print(f'FESTIVAL_PENDANT_SOURCE_OK {len(PENDANTS)} {len(keep_objects)} {target}')
