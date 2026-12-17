import bpy, os, math, random
from mathutils import Vector
random.seed(7)
ROOT = os.path.expanduser('~/workspace/projects/maopi-house')
FURN = os.path.join(ROOT, 'assets/furniture')
TEX = os.path.expanduser('~/workspace/proactivity/house-raid-demo/textures')
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, color, rough=.9, metallic=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metallic
    return m

def pbr_mat(name, diffuse, rough=None, normal=None, scale=3.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, scale)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    def tex(path, srgb=True):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(path)
        if not srgb: t.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        return t
    nt.links.new(tex(diffuse).outputs['Color'], b.inputs['Base Color'])
    if rough: nt.links.new(tex(rough, False).outputs['Color'], b.inputs['Roughness'])
    if normal:
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tex(normal, False).outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m

def box(loc, dims, material, rotz=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.active_object; o.dimensions = dims; o.rotation_euler.z = rotz
    bpy.ops.object.transform_apply(scale=True)
    if material: o.data.materials.append(material)
    return o

def cyl(loc, radius, depth, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(location=loc, radius=radius, depth=depth)
    o = bpy.context.active_object; o.rotation_euler = rot
    if material: o.data.materials.append(material)
    return o

# ---- shell: floor / walls with PBR, crown + skirting ----
floor_m = pbr_mat('wood_floor', f'{TEX}/pbr/wood_floor_Diffuse.jpg',
                  f'{TEX}/pbr/wood_floor_Rough.jpg', f'{TEX}/pbr/wood_floor_nor_gl.jpg', 2.2)
wall_m = mat('warm_wall', (0.93, 0.88, 0.79), .96)
trim_m = mat('trim', (0.96, 0.92, 0.85), .55)
box((0, 0, -0.09), (9.6, 6.4, 0.18), floor_m)
box((0, 3.2, 1.7), (9.6, 0.16, 3.4), wall_m)          # back wall (game z=-3.2)
box((-4.8, 0, 1.7), (0.16, 6.4, 3.4), wall_m)        # left wall
box((4.8, 0, 1.7), (0.16, 6.4, 3.4), wall_m)         # right wall (fireplace side)
box((0, 0, 3.47), (9.6, 6.4, 0.14), mat('ceiling', (0.96, 0.93, 0.87), .95))
for (loc, dims) in [((0, 3.06, 0.08), (9.6, .05, .16)), ((0, 3.04, 3.32), (9.6, .14, .1)),
                    ((0, 3.07, 3.2), (9.6, .09, .09)),
                    ((-4.66, 0, 0.08), (.05, 6.4, .16)), ((-4.64, 0, 3.32), (.14, 6.4, .1)),
                    ((4.66, 0, 0.08), (.05, 6.4, .16)), ((4.64, 0, 3.32), (.14, 6.4, .1))]:
    box(loc, dims, trim_m)

# ---- window on back wall right (game x=3.3) ----
frame_m = mat('frame', (0.98, 0.95, 0.9), .45)
sky_m = bpy.data.materials.new('sky'); sky_m.use_nodes = True
em = sky_m.node_tree.nodes.new('ShaderNodeEmission')
em.inputs['Color'].default_value = (1.0, 0.96, 0.86, 1); em.inputs['Strength'].default_value = 1.35
sky_m.node_tree.links.new(em.outputs['Emission'], sky_m.node_tree.nodes['Material Output'].inputs['Surface'])
box((3.3, 3.1, 1.98), (2.0, .04, 2.15), sky_m)
for loc, dims in [((3.3, 3.06, 3.08), (2.16, .09, .1)), ((3.3, 3.06, .88), (2.22, .09, .09)),
                  ((2.27, 3.06, 1.98), (.1, .09, 2.27)), ((4.33, 3.06, 1.98), (.1, .09, 2.27)),
                  ((3.3, 3.06, 1.98), (.055, .09, 2.15)), ((3.3, 3.06, 1.98), (2.0, .09, .055))]:
    box(loc, dims, frame_m)
linen_m = mat('linen', (0.9, 0.83, 0.7), 1)
def curtain(cx, w):
    bpy.ops.mesh.primitive_plane_add(location=(cx, 2.86, 1.82))
    o = bpy.context.active_object; o.dimensions = (w, 2.62, 0)
    o.rotation_euler.x = math.radians(90)
    bpy.ops.object.transform_apply(scale=True)
    # fold waves
    for v in o.data.vertices:
        v.co.y += math.sin(v.co.x * 26) * .05
    o.data.materials.append(linen_m)
    sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = .012
    return o
curtain(2.12, .58); curtain(4.48, .58)
rod = cyl((3.3, 2.86, 3.34), .024, 3.15, mat('brass', (.66, .5, .27), .3, .85),
          rot=(0, math.radians(90), 0))

# ---- paintings ----
art_m = bpy.data.materials.new('art'); art_m.use_nodes = True
at = art_m.node_tree.nodes.new('ShaderNodeTexImage')
at.image = bpy.data.images.load(f'{TEX}/art.jpg')
art_m.node_tree.links.new(at.outputs['Color'],
    art_m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
def painting(x, y, z, w, h, rotz=0.0):
    box((x, y, z), (w + .09, .045, h + .09), mat('pframe', (.6, .45, .28), .5), rotz)
    bpy.ops.mesh.primitive_plane_add(location=(x, y - .035, z))
    p = bpy.context.active_object; p.dimensions = (w, h, 0)
    p.rotation_euler = (math.radians(90), 0, rotz)
    bpy.ops.object.transform_apply(scale=True)
    p.data.materials.append(art_m)
    return p
painting(-1.7, 3.1, 2.12, 1.05, .8)

# ---- fireplace right wall (game z=-0.75 -> y=0.75) ----
stone_m = mat('stone', (.91, .87, .8), .8)
box((4.63, .75, 1.32), (.34, 1.5, .07), stone_m)
box((4.65, .12, .65), (.3, .22, 1.3), stone_m)
box((4.65, 1.38, .65), (.3, .22, 1.3), stone_m)
box((4.65, .75, 1.17), (.3, 1.5, .3), stone_m)
box((4.74, .75, .48), (.1, .95, .95), mat('firebox', (.1, .07, .05), 1))
box((4.52, .75, .02), (.55, 1.6, .035), mat('hearth', (.55, .51, .47), .6))

# ---- furniture: hero layout, game (x,z,rot) -> blender (x,-z,-rot) ----
layout = [
    ('rug', -1.0, .05, 0, 1.35), ('sofa', -1.7, -2.62, 0, 1),
    ('side_table', -3.35, -2.6, 0, 1.15), ('pillows', -2.05, -2.22, .05, 1),
    ('coffee_table', -1.65, -1.25, math.pi/2, 1.18),
    ('armchair', 2.45, -.75, -.62, 1.05), ('bookshelf', 1.05, -2.85, 0, 1.08),
    ('floor_lamp', -.05, -2.7, 0, 1), ('plant', 1.95, -2.3, 0, 1.3),
    ('basket', 3.6, -1.95, 0, 1.2),
]
for cid, x, z, rot, scale in layout:
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(FURN, cid + '.glb'))
    for o in [o for o in bpy.context.scene.objects if o not in before]:
        if o.parent is None:
            o.location.x += x; o.location.y += -z
            if cid == 'pillows': o.location.z += .5
            o.rotation_euler.z += -rot
            o.scale = (scale, scale, scale)

# books filling the bookshelf
shelf_cols = [(.54,.37,.29),(.49,.55,.45),(.71,.6,.45),(.42,.5,.56),(.64,.29,.23),(.85,.8,.7),(.37,.44,.32)]
for row, sy in enumerate([.32, .72, 1.12, 1.52]):
    bx = .48
    while bx < 1.58:
        bw = random.uniform(.035, .07); bh = random.uniform(.24, .33)
        if random.random() < .14: bx += .09; continue
        box((bx + bw/2, 2.86, sy + bh/2), (bw, .2, bh),
            mat('shelfbook', shelf_cols[(row*3 + int(bx*10)) % 7], .85))
        bx += bw + .006
for m in bpy.data.materials:
    if not m.use_nodes: continue
    b = m.node_tree.nodes.get('Principled BSDF')
    if not b: continue
    if m.name.startswith('rug'):
        for n in list(m.node_tree.nodes):
            if n.type == 'TEX_IMAGE': m.node_tree.nodes.remove(n)
        b.inputs['Base Color'].default_value = (.8, .7, .55, 1)
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    c = o.matrix_world.translation
    if o.dimensions.z < .06 and o.dimensions.x > 2.4:  # rug
        o.data.materials.clear(); o.data.materials.append(mat('rugbeige', (.79, .69, .54), 1))
    if abs(c.x + 1.65) < .8 and abs(c.y - 1.25) < .6 and .25 < c.z < .55:  # coffee table top
        o.data.materials.clear(); o.data.materials.append(mat('coffeetop', (.62, .45, .29), .55))
# throw blanket over sofa right arm + books + cups
knit_m = mat('knit', (.84, .76, .62), 1)
bpy.ops.mesh.primitive_grid_add(x_subdivisions=14, y_subdivisions=18, location=(-0.67, 2.3, .62))
_bl = bpy.context.active_object; _bl.dimensions = (.52, .62, .78)
bpy.ops.object.transform_apply(scale=True)
for _v in _bl.data.vertices:
    _v.co.y += math.sin(_v.co.x * 22) * .018
    if _v.co.z > .85: _v.co.y += (_v.co.z - .85) * 1.6
_bl.data.materials.append(knit_m)
_sol = _bl.modifiers.new('sol', 'SOLIDIFY'); _sol.thickness = .015
for (x, y, z, rz, c) in [(-2.02, 1.28, .42, .18, (.49, .55, .45)),
                         (-2.0, 1.27, .455, -.1, (.71, .6, .45)),
                         (-3.15, 2.62, .57, .3, (.54, .37, .29))]:
    box((x, y, z), (.3, .22, .035), mat('book', c, .85), rz)
for (x, y, z) in [(-1.18, 1.42, .44), (-3.02, 2.5, .6)]:
    cyl((x, y, z), .045, .08, mat('cup', (.95, .92, .85), .35))

# ---- damage dressing: debris, hole, fallen glass shade, wall cracks ----
debris_m = mat('debris', (.78, .72, .62), 1)
for i in range(70):
    x = -1.6 + random.gauss(0, 1.15); y = 1.15 + random.gauss(0, .8)
    s = random.uniform(.03, .13)
    o = box((x, y, .015), (s, s * random.uniform(.5, 1), .018), debris_m, random.random() * 3)
for i in range(16):  # plaster shards on sofa seat
    box((-1.7 + random.gauss(0, .45), 2.35 + random.gauss(0, .18), .68),
        (random.uniform(.04, .12), .07, .015), debris_m, random.random() * 3)
hole = cyl((-1.45, 1.22, .4), .17, .012, mat('hole', (.12, .08, .05), 1))
hole.scale = (1.5, 1, 1)
glass_m = bpy.data.materials.new('glass'); glass_m.use_nodes = True
gb = glass_m.node_tree.nodes['Principled BSDF']
gb.inputs['Transmission Weight'].default_value = 1.0
gb.inputs['Roughness'].default_value = .12
bpy.ops.mesh.primitive_cone_add(location=(.35, .75, .19), radius1=.27, radius2=.16, depth=.36)
shade = bpy.context.active_object; shade.rotation_euler = (math.radians(12), 0, .35)
shade.data.materials.append(glass_m)
cyl((.35, .75, .03), .13, .05, mat('lampbase', (.6, .52, .38), .35, .8))
crack_m = mat('crack', (.16, .12, .09), 1)
def crack(x, y, z, ang, length, w=.0032):
    cu = bpy.data.curves.new('crack', 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = w; cu.bevel_resolution = 1
    sp = cu.splines.new('POLY'); pts = [(x, y, z)]; cx, cz = x, z
    for i in range(10):
        ang += random.uniform(-.28, .28)
        cx += math.sin(ang) * length / 10; cz -= math.cos(ang) * length / 10
        pts.append((cx, y, cz))
    sp.points.add(len(pts) - 1)
    for p, co in zip(sp.points, pts): p.co = (*co, 1)
    o = bpy.data.objects.new('crack', cu); bpy.context.scene.collection.objects.link(o)
    cu.materials.append(crack_m)
crack(-4.35, 3.1, 3.38, .35, 1.5, .006)
crack(-4.3, 3.1, 3.1, -.5, .8, .004)
crack(.4, 3.1, 3.35, .2, .8, .003)

# ---- lights: sun through window, lamp point, soft fill ----
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 5.0; sun.angle = .12
sun.color = (1, .88, .72)
so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
so.rotation_euler = (math.radians(52), math.radians(-18), math.radians(215))
win = bpy.data.lights.new('win', 'AREA'); win.energy = 300; win.shape = 'RECTANGLE'
win.size = 2.0; win.size_y = 2.15; win.color = (1, .93, .8)
wo = bpy.data.objects.new('win', win); sc.collection.objects.link(wo)
wo.location = (3.3, 2.9, 2.0); wo.rotation_euler = (math.radians(90), 0, math.radians(18))
lamp = bpy.data.lights.new('lamp', 'POINT'); lamp.energy = 14; lamp.color = (1, .78, .52)
lo = bpy.data.objects.new('lamp', lamp); sc.collection.objects.link(lo)
lo.location = (0, 2.7, 1.62)
world = bpy.data.worlds.new('w'); world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, .95, .88, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = .55
sc.world = world

# ---- camera: standing at the door, looking across the hero composition ----
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam)
sc.collection.objects.link(co)
co.location = (2.55, -4.7, 1.78)
co.rotation_euler = (Vector((-0.95, 2.05, .9)) - co.location).to_track_quat('-Z', 'Y').to_euler()
cam.lens = 29; sc.camera = co

sc.render.engine = 'CYCLES'; sc.cycles.samples = 40
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.03
sc.cycles.max_bounces = 6
sc.cycles.transmission_bounces = 2; sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'AgX'
sc.view_settings.exposure = .3
sc.render.resolution_x = 1280; sc.render.resolution_y = 800
sc.render.filepath = os.path.join(ROOT, 'docs/store/hero-room-render.png')
bpy.ops.render.render(write_still=True)
print('RENDERED', sc.render.filepath, os.path.getsize(sc.render.filepath))
