# Blender-modeled cream fabric sofa / armchair / pillows matching the target image.
# Existing Poly Haven sofas are dark ornate leather; the hero room needs simple
# cream modern upholstery, so these three pieces are modeled here (subdiv cushions,
# linen texture) and exported as GLB replacing assets/furniture/{sofa,armchair,pillows}.glb
import bpy, os, math
from mathutils import Vector

ROOT = os.path.expanduser('~/workspace/projects/maopi-house')
OUT = os.path.join(ROOT, 'assets/furniture')
TEX = os.path.expanduser('~/workspace/proactivity/house-raid-demo/textures')

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def fabric(name, color):
    # generated cream linen texture (glTF exporter ignores MixRGB, so bake color in)
    import random as _r
    _r.seed(hash(name) & 9999)
    img = bpy.data.images.new(name + '_tex', 256, 256)
    px = []
    for y in range(256):
        for x in range(256):
            weave = .94 + .06 * ((x // 2 + y // 2) % 2) + _r.uniform(-.025, .025)
            px += [min(1, color[0] * weave), min(1, color[1] * weave),
                   min(1, color[2] * weave), 1.0]
    img.pixels = px; img.pack()
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
    nt.links.new(tex.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 1.0
    return m

def plain(name, color, rough=.8):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    return m

def cushion(name, loc, dims, material, rot=(0, 0, 0), puff=.16):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.active_object; o.name = name
    o.dimensions = dims; o.rotation_euler = rot
    bpy.ops.object.transform_apply(scale=True)
    bev = o.modifiers.new('bev', 'BEVEL')
    bev.width = min(dims) * puff; bev.segments = 3
    bpy.ops.object.modifier_apply(modifier=bev.name)
    sub = o.modifiers.new('sub', 'SUBSURF'); sub.levels = 1
    bpy.ops.object.modifier_apply(modifier=sub.name)
    for p in o.data.polygons: p.use_smooth = True
    o.data.materials.append(material)
    return o

def leg(x, y, h=.14):
    bpy.ops.mesh.primitive_cone_add(location=(x, y, h/2), radius1=.028, radius2=.04, depth=h, vertices=12)
    o = bpy.context.active_object
    o.data.materials.append(plain('legwood', (.45, .3, .18), .6))
    return o

def build_seat(width, seats):
    clear()
    cream = fabric('cream_fabric', (1.02, .97, .88))
    cream2 = cream
    depth, seat_h, arm_w = .95, .46, .24
    inner = width - arm_w * 2
    cushion('base', (0, 0, .30), (width, depth, .34), cream2, puff=.1)
    cushion('backframe', (0, depth/2 - .13, .62), (width, .26, .72), cream2, puff=.12)
    for sx in (-1, 1):
        cushion('arm', (sx * (width/2 - arm_w/2), 0, .58), (arm_w, depth, .58), cream, puff=.2)
    sw = inner / seats
    for i in range(seats):
        cx = -inner/2 + sw * (i + .5)
        cushion('seat', (cx, -.08, seat_h), (sw - .04, .62, .2), cream, puff=.24)
        cushion('back', (cx, .28, .74), (sw - .03, .22, .58), cream,
                rot=(math.radians(-9), 0, 0), puff=.24)
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(sx * (width/2 - .14), sy * (depth/2 - .13))
    return list(bpy.context.scene.objects)

def normalize(objs):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mins = Vector((1e9,) * 3); maxs = Vector((-1e9,) * 3)
    for o in objs:
        if o.type != 'MESH': continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mins = Vector(map(min, mins, w)); maxs = Vector(map(max, maxs, w))
    cx, cy = (mins.x + maxs.x) / 2, (mins.y + maxs.y) / 2
    for o in objs:
        o.location.x -= cx; o.location.y -= cy; o.location.z -= mins.z
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    return maxs - mins

def export(cid):
    path = os.path.join(OUT, cid + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB',
        export_image_format='JPEG', export_jpeg_quality=72,
        export_apply=True, export_yup=True)
    return os.path.getsize(path)

def thumb(cid, dist=3.4):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    co.location = (dist * .55, -dist, 1.7)
    co.rotation_euler = (Vector((0, 0, .42)) - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    sun = bpy.data.lights.new('s', 'SUN'); sun.energy = 3.6
    so = bpy.data.objects.new('s', sun); sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(52), 0, math.radians(28))
    w = bpy.data.worlds.new('w'); w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.96, .92, .85, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .8
    sc.world = w
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 32; sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = 320
    sc.render.filepath = os.path.join(OUT, 'thumbs', cid + '.jpg')
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 82
    bpy.ops.render.render(write_still=True)

for cid, width, seats in [('sofa', 2.3, 2), ('armchair', 1.02, 1)]:
    objs = build_seat(width, seats)
    dims = normalize(objs)
    size = export(cid)
    print('ITEM', cid, [round(d, 2) for d in dims], size)
    thumb(cid, 3.6 if cid == 'sofa' else 2.6)

# pillows: two throw cushions, mustard + sage
clear()
cushion('pillow_a', (-.24, 0, .24), (.46, .16, .46), fabric('mustard', (.92, .66, .25)),
        rot=(math.radians(-12), 0, math.radians(6)), puff=.3)
cushion('pillow_b', (.25, .03, .24), (.46, .16, .46), fabric('sage', (.68, .78, .7)),
        rot=(math.radians(-12), 0, math.radians(-7)), puff=.3)
objs = list(bpy.context.scene.objects)
dims = normalize(objs)
print('ITEM pillows', [round(d, 2) for d in dims], export('pillows'))
thumb('pillows', 1.9)
print('DONE')
