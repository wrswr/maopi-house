"""Export the festival catalog objects from blender/festival-collection.blend.

Run with Blender 5.3 from the repository root:
blender --background blender/festival-collection.blend --python blender/export_festival_collections.py
"""
import bpy, json, struct, sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets'/'furniture'
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
if args: OUT=Path(args[0]).resolve()
OUT.mkdir(parents=True,exist_ok=True)
rows=[]
collections=sorted((c for c in bpy.data.collections if c.name.startswith('festival_')),key=lambda c:c.name)
for collection in collections:
    objects=[o for o in collection.all_objects if o.type=='MESH']
    if not objects: continue
    origins={(round(o.location.x,6),round(o.location.y,6),round(o.location.z,6)) for o in objects}
    if len(origins)!=1:
        raise RuntimeError(f'{collection.name}: object origins differ: {origins}')
    bpy.ops.object.select_all(action='DESELECT')
    offset=objects[0].location.copy()
    try:
        for obj in objects:
            obj.location-=offset
            obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        target=OUT/(collection.name+'.glb')
        bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_yup=True,
            use_selection=True,export_cameras=False,export_lights=False,export_animations=False,
            export_materials='EXPORT',export_normals=True,export_texcoords=True)
        blob=target.read_bytes()
        if blob[:4]!=b'glTF' or struct.unpack_from('<I',blob,8)[0]!=len(blob):
            raise RuntimeError(f'{collection.name}: invalid GLB')
        json_len=struct.unpack_from('<I',blob,12)[0]
        document=json.loads(blob[20:20+json_len])
        triangles=sum((document['accessors'][p['indices']]['count'] if 'indices' in p
                       else document['accessors'][p['attributes']['POSITION']]['count'])//3
                       for mesh in document.get('meshes',[]) for p in mesh.get('primitives',[]))
        rows.append({'id':collection.name,'triangles':triangles,'bytes':len(blob),
                     'objects':len(objects)})
    finally:
        for obj in objects:
            obj.location+=offset
            obj.select_set(False)
if len(rows)<50: raise RuntimeError(f'Expected at least 50 models, exported {len(rows)}')
manifest=ROOT/'blender'/'festival-collection.json'
manifest.write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding='utf-8')
print(f'FESTIVAL_EXPORT_OK {len(rows)}')
