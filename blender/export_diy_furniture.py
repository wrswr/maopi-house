# Export DIY furniture catalog as individual compressed GLBs.
# Real assets: Poly Haven CC0 glTF cleaned in Blender (decimate + texture resize).
# Cat tree / rug / floor lamp: modeled in Blender here (bevel/subdiv, real geometry).
import bpy, os, math
from mathutils import Vector

SRC = os.path.expanduser('~/workspace/proactivity/house-raid-demo/assets')
OUT = os.path.expanduser('~/workspace/projects/maopi-house/assets/furniture')
os.makedirs(OUT, exist_ok=True)

# catalog id -> (asset folder, target triangles)
ITEMS = {
 'sofa': ('Sofa_01', 14000),
 'coffee_table': ('modern_coffee_table_01', 6000),
 'armchair': ('modern_arm_chair_01', 10000),
 'bed': ('vintage_day_bed', 14000),
 'wardrobe': ('modern_wooden_cabinet', 8000),
 'bookshelf': ('wooden_bookshelf_worn', 8000),
 'dining_table': ('dining_table', 6000),
 'dining_chair': ('dining_chair_02', 6000),
 'tv': ('Television_01', 5000),
 'tv_console': ('ClassicConsole_01', 6000),
 'plant': ('potted_plant_02', 9000),
 'side_table': ('side_table_01', 4000),
 'pillows': ('throw_pillows_01', 6000),
 'basket': ('wicker_basket_01', 6000),
 'desk': ('metal_office_desk', 8000),
 'desk_lamp': ('desk_lamp_arm_01', 6000),
 'drawer': ('drawer_cabinet', 6000),
 'console': ('gaming_console', 5000),
 'duck': ('rubber_duck_toy', 3000),
 'football': ('football', 3000),
 'boombox': ('boombox', 5000),
 'ukulele': ('Ukulele_01', 5000),
 'cat_statue': ('concrete_cat_statue', 4000),
 'vase': ('ceramic_vase_01', 3000),
}

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def tris(objs):
    n = 0
    for o in objs:
        if o.type == 'MESH':
            o.data.calc_loop_triangles(); n += len(o.data.loop_triangles)
    return n

def normalize(objs):
    # apply transforms, center XZ, bottom on z=0
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mins = Vector((1e9,)*3); maxs = Vector((-1e9,)*3)
    for o in objs:
        if o.type != 'MESH': continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mins = Vector(map(min, mins, w)); maxs = Vector(map(max, maxs, w))
    cx, cy = (mins.x+maxs.x)/2, (mins.y+maxs.y)/2
    for o in objs:
        o.location.x -= cx; o.location.y -= cy; o.location.z -= mins.z
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    return maxs - mins

def shrink(objs, target):
    total = tris(objs)
    if total <= target: return total
    for o in objs:
        if o.type != 'MESH': continue
        o.data.calc_loop_triangles(); t = len(o.data.loop_triangles)
        if t < 800: continue
        ratio = max(0.08, target / total)
        m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = ratio
        bpy.context.view_layer.objects.active = o
        try: bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception as e: print('decimate fail', o.name, e)
    return tris(objs)

def resize_textures(max_px=512):
    for img in bpy.data.images:
        if img.size[0] > max_px or img.size[1] > max_px:
            s = max_px / max(img.size)
            img.scale(max(1,int(img.size[0]*s)), max(1,int(img.size[1]*s)))

def strip_maps():
    # keep diffuse only: drop normal/roughness/metallic texture nodes (mobile budget)
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        nt=m.node_tree
        for n in list(nt.nodes):
            if n.type=='TEX_IMAGE':
                outs=[l.to_socket.name for l in n.outputs[0].links] if n.outputs[0].links else []
                # keep if feeding Base Color directly or via mix
                keep=False
                for l in n.outputs[0].links:
                    if l.to_socket.name=='Base Color': keep=True
                if not keep:
                    # check two-hop
                    for l in n.outputs[0].links:
                        for l2 in l.to_node.outputs[0].links if l.to_node.outputs else []:
                            if l2.to_socket.name=='Base Color': keep=True
                if not keep: nt.nodes.remove(n)
        for n in list(nt.nodes):
            if n.type=='NORMAL_MAP': nt.nodes.remove(n)

def export(cid):
    path = os.path.join(OUT, cid + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB',
        export_image_format='JPEG', export_jpeg_quality=68,
        export_apply=True, export_yup=True)
    return os.path.getsize(path)

results = {}
for cid, (folder, target) in ITEMS.items():
    clear()
    gltf = None
    for f in os.listdir(os.path.join(SRC, folder)):
        if f.endswith('.gltf'): gltf = os.path.join(SRC, folder, f)
    bpy.ops.import_scene.gltf(filepath=gltf)
    objs = list(bpy.context.scene.objects)
    dims = normalize(objs)
    after = shrink(objs, target)
    strip_maps()
    resize_textures(384)
    size = export(cid)
    results[cid] = (round(dims.x,2), round(dims.y,2), round(dims.z,2), after, size)
    print('ITEM', cid, results[cid])

# ---------- Blender-modeled items ----------
def mat(name, color, rough=0.8, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    return m

def box(name, loc, scale, material, bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.active_object; o.name = name; o.dimensions = scale
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        m = o.modifiers.new('bev','BEVEL'); m.width = bevel; m.segments = 3
        bpy.ops.object.modifier_apply(modifier=m.name)
    o.data.materials.append(material); return o

def cyl(name, loc, radius, depth, material, verts=24):
    bpy.ops.mesh.primitive_cylinder_add(location=loc, radius=radius, depth=depth, vertices=verts)
    o = bpy.context.active_object; o.name = name
    o.data.materials.append(material); return o

# cat tree
clear()
rope = mat('rope', (0.72,0.60,0.42), 0.95); plush = mat('plush', (0.85,0.78,0.70), 1.0)
plush2 = mat('plush2', (0.62,0.70,0.66), 1.0); wood = mat('wood', (0.55,0.38,0.24), 0.7)
box('base', (0,0,0.03), (0.62,0.5,0.06), plush, 0.03)
cyl('pole1', (-0.18,0,0.45), 0.045, 0.84, rope); cyl('pole2', (0.18,0,0.65), 0.045, 1.24, rope)
for i in range(14):  # rope wrap rings
    bpy.ops.mesh.primitive_torus_add(location=(-0.18,0,0.1+i*0.058), major_radius=0.047, minor_radius=0.008, major_segments=20, minor_segments=6)
    bpy.context.active_object.data.materials.append(rope)
box('condo', (-0.18,0,0.55), (0.42,0.4,0.36), plush2, 0.04)
cyl('hole', (-0.18,0.21,0.55), 0.11, 0.02, mat('dark',(0.08,0.07,0.06),1)).rotation_euler = (math.radians(90),0,0)
box('platform1', (0.18,0,0.92), (0.44,0.4,0.05), plush, 0.025)
box('platform2', (0.18,0,1.3), (0.4,0.36,0.05), plush2, 0.025)
box('rim', (0.18,0.17,1.36), (0.4,0.04,0.09), plush2, 0.02)
bpy.ops.mesh.primitive_uv_sphere_add(location=(0.32,0.1,1.05), radius=0.045)
bpy.context.active_object.data.materials.append(mat('ball',(0.8,0.35,0.3),0.9))
objs = list(bpy.context.scene.objects); dims = normalize(objs)
shrink(objs,6000); results['cat_tree'] = (round(dims.x,2),round(dims.y,2),round(dims.z,2),tris(objs),export('cat_tree'))
print('ITEM cat_tree', results['cat_tree'])

# rug with fringe + pattern via vertex-colored border boxes
clear()
rugm = mat('rug', (0.76,0.66,0.55), 1.0); rugb = mat('rugborder', (0.55,0.35,0.28), 1.0)
box('rug', (0,0,0.012), (2.2,1.5,0.024), rugm, 0.01)
box('rug_in', (0,0,0.026), (1.9,1.2,0.006), mat('rugin',(0.82,0.73,0.62),1), 0.005)
for sx in (-1,1):
    for i in range(16):
        cyl('fringe', (sx*1.16, -0.7+i*0.093, 0.012), 0.006, 0.12, rugb, 6).rotation_euler=(0,math.radians(90),0)
objs = list(bpy.context.scene.objects); dims = normalize(objs)
results['rug'] = (round(dims.x,2),round(dims.y,2),round(dims.z,2),tris(objs),export('rug'))
print('ITEM rug', results['rug'])

# floor lamp
clear()
brass = mat('brass', (0.72,0.55,0.3), 0.35, 0.85); shade = mat('shade', (0.95,0.88,0.75), 0.9)
cyl('lampbase', (0,0,0.02), 0.16, 0.04, brass)
cyl('lamppole', (0,0,0.8), 0.018, 1.56, brass)
bpy.ops.mesh.primitive_cone_add(location=(0,0,1.68), radius1=0.24, radius2=0.17, depth=0.32, vertices=32)
o = bpy.context.active_object; o.data.materials.append(shade)
bpy.ops.mesh.primitive_uv_sphere_add(location=(0,0,1.6), radius=0.05)
bulb = bpy.context.active_object
bm = mat('bulb',(1,0.9,0.7),0.4)
bm.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (1,0.85,0.6,1)
bm.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 2.0
bulb.data.materials.append(bm)
objs = list(bpy.context.scene.objects); dims = normalize(objs)
results['floor_lamp'] = (round(dims.x,2),round(dims.y,2),round(dims.z,2),tris(objs),export('floor_lamp'))
print('ITEM floor_lamp', results['floor_lamp'])

import json
json.dump(results, open(os.path.join(OUT,'manifest.json'),'w'), indent=1)
print('TOTAL', sum(v[4] for v in results.values()), 'bytes', len(results), 'items')
