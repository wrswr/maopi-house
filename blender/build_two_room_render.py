"""《开局一间毛坯房》3D升级效果图：两室一厅鸟瞰（剖切式户型）。
资产: Poly Haven CC0 gltf (house-raid-demo/assets) + PBR贴图 + HDRI。
渲染: Cycles CPU, 1280x800, 低采样+denoise。PREVIEW=1 时降分辨率快速预览。
运行: blender -b --python build_two_room_render.py
"""
import bpy, math, os
from mathutils import Vector

PREVIEW = os.environ.get('PREVIEW') == '1'
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 16 if PREVIEW else 64
s.cycles.use_adaptive_sampling = True
s.cycles.adaptive_threshold = 0.02 if PREVIEW else 0.01
s.cycles.device = 'CPU'
s.cycles.use_denoising = True
s.render.resolution_x = 640 if PREVIEW else 1280
s.render.resolution_y = 400 if PREVIEW else 800
s.view_settings.view_transform = 'Filmic'
s.view_settings.look = 'Medium High Contrast'
s.view_settings.exposure = -0.22

ROOT = os.path.expanduser('~/workspace/proactivity/house-raid-demo')
TEXDIR = os.path.join(ROOT, 'textures')
BASE = os.path.join(ROOT, 'assets')

def mat(name, c, r=.7, emit=None, es=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = es
    return m

def texmat(name, file, rough=.8, repeat=(1, 1), emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    img = bpy.data.images.load(os.path.join(TEXDIR, file))
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    coord = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (*repeat, 1)
    nt.links.new(coord.outputs['UV'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if emit:
        b.inputs['Emission Strength'].default_value = emit
        nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
    return m

def pbrmat(name, aid, repeat=(1, 1), tint=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    coord = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (*repeat, 1)
    nt.links.new(coord.outputs['UV'], mp.inputs['Vector'])
    def img(suffix, srgb=True):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(os.path.join(TEXDIR, 'pbr', f'{aid}_{suffix}.jpg'))
        if not srgb: t.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector']); return t
    d = img('Diffuse')
    if tint:
        mix = nt.nodes.new('ShaderNodeMixRGB'); mix.blend_type = 'MULTIPLY'
        mix.inputs['Fac'].default_value = .78; mix.inputs[2].default_value = (*tint, 1)
        nt.links.new(d.outputs['Color'], mix.inputs[1])
        nt.links.new(mix.outputs['Color'], b.inputs['Base Color'])
    else:
        nt.links.new(d.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(img('Rough', False).outputs['Color'], b.inputs['Roughness'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = .6
    nt.links.new(img('nor_gl', False).outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m

def box(n, loc, dim, m, bev=.01, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object; o.name = n; o.dimensions = dim
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bev:
        mod = o.modifiers.new('b', 'BEVEL'); mod.width = bev; mod.segments = 3
    if m: o.data.materials.append(m)
    return o

def plane(n, loc, size, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(location=loc, rotation=rot)
    o = bpy.context.object; o.name = n; o.dimensions = (*size, 0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m); return o

def cyl(n, loc, r, d, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, location=loc, rotation=rot)
    o = bpy.context.object; o.name = n; o.data.materials.append(m); return o

# ---------- materials ----------
wall_m   = pbrmat('wall beige', 'beige_wall_001', (3, 1.2))
wall_sage= pbrmat('wall sage', 'beige_wall_001', (3, 1.2), (.62, .76, .68))
wall_blush=pbrmat('wall blush', 'beige_wall_001', (3, 1.2), (.92, .76, .68))
wall_blue= pbrmat('wall blue', 'beige_wall_001', (3, 1.2), (.66, .78, .92))
white = mat('white', (.95, .94, .91), .5)
wood  = mat('walnut', (.40, .24, .12), .48)
wood_l= mat('oak', (.52, .35, .19), .55)
dark  = mat('dark', (.09, .08, .07), .4)
linen_cream = pbrmat('linen cream', 'rough_linen', (2, 2), (1.02, .96, .86))
linen_teal  = pbrmat('linen teal', 'rough_linen', (2, 2), (.10, .36, .34))
linen_rust  = pbrmat('linen rust', 'rough_linen', (2, 2), (.82, .42, .26))
linen_blue  = pbrmat('linen blue', 'rough_linen', (2, 2), (.18, .34, .72))
linen_pink  = pbrmat('linen pink', 'rough_linen', (2, 2), (.95, .68, .72))
curtain_m   = pbrmat('curtain', 'rough_linen', (2, 3), (.88, .76, .60))

# ---------- shell: 11 x 7.5 m, dollhouse cutaway ----------
# ground + plinth
plane('ground', (0, 0, -0.22), (60, 60), mat('ground', (.52, .55, .48), 1))
box('plinth', (0, 0, -0.13), (11.7, 8.2, 0.18), mat('plinth', (.78, .72, .62), .8), .03)
box('floor slab', (0, 0, -0.05), (11.0, 7.5, 0.1), wood, 0)
plane('floor top', (0, 0, 0.012), (11.0, 7.5), pbrmat('floor pbr', 'wood_floor', (3.2, 2.2), (.88, .68, .48)))

def wall(n, loc, dim, m=wall_m, cap=True):
    box(n, loc, dim, m, 0)
    if cap:  # wood cap on cut walls = premium dollhouse trim
        box(n + ' cap', (loc[0], loc[1], loc[2] + dim[2] / 2 + 0.025),
            (dim[0] + 0.04, dim[1] + 0.04, 0.05), wood_l, .01)

# perimeter: back + left tall, right mid, front stub
wall('back wall', (0, 3.75, 1.35), (11.16, 0.16, 2.7), wall_m, cap=False)
wall('left wall', (-5.5, 0, 1.35), (0.16, 7.66, 2.7), wall_sage, cap=False)
wall('right wall', (5.5, 0, 0.55), (0.16, 7.66, 1.1), wall_m)
wall('front stub', (0, -3.75, 0.16), (11.16, 0.16, 0.32), wall_m)
# partitions (h=1.5) with door gaps: living | bedrooms at x=0.2, master/second at y=0.3
wall('part A1', (0.2, -2.85, 0.75), (0.14, 1.8, 1.5), wall_m)          # y -3.75..-1.95
wall('part A2', (0.2, -0.15, 0.75), (0.14, 1.5, 1.5), wall_m)          # y -0.9..0.6 (door gaps both sides)
wall('part A3', (0.2, 2.7, 0.75), (0.14, 2.1, 1.5), wall_m)            # y 1.65..3.75
wall('part B', (2.85, 0.3, 0.75), (5.3, 0.14, 1.5), wall_m)            # x 0.2..5.5
# bedroom accent panels on back wall / partition faces
plane('master accent', (3.4, 3.66, 1.35), (4.6, 2.7), wall_blush, (math.radians(90), 0, 0))
plane('second accent', (2.85, 0.22, 0.75), (5.3, 1.5), wall_blue, (math.radians(90), 0, 0))

# ---------- windows + curtains + art (back wall) ----------
def window(cx, w=2.0, cz=1.85, h=1.5):
    plane('window sky', (cx, 3.635, cz), (w, h),
          texmat('outdoor', 'outdoor.jpg', .2, (1, 1), .45), (math.radians(90), 0, 0))
    for dx in (-w/2, 0, w/2):
        box('win v', (cx + dx, 3.62, cz), (.07, .09, h + .1), white, .01)
    for dz in (-h/2, 0, h/2):
        box('win h', (cx, 3.62, cz + dz), (w + .1, .09, .07), white, .01)
    cyl('curtain rod', (cx, 3.52, cz + h/2 + .18), .022, w + .9,
        mat('rod', (.35, .28, .18), .35), (0, math.pi/2, 0))
    for side in (-1, 1):
        for i in range(6):
            box('curtain fold', (cx + side * (w/2 + .12) + side * i * .062, 3.52, cz - .05),
                (.052, .07, h + .55), curtain_m, .02)

window(-3.9, 2.1)          # living
window(4.35, 1.7, 1.9, 1.4)  # master

def art(cx, cz, w=1.2, h=.85, y=3.63):
    box('art frame', (cx, y, cz), (w + .1, .06, h + .1), wood, .015)
    plane('art', (cx, y - .04, cz), (w, h), texmat('art tex', 'art.jpg', .9),
          (math.radians(90), 0, 0))
art(-1.35, 2.0, 1.35, .95)   # living, above sofa right end
art(1.55, 1.95, .95, .7)     # master

# ---------- rugs ----------
def rug(cx, cy, w, d, color, inner):
    box('rug base', (cx, cy, .028), (w, d, .045), mat('rugbase', color, 1), .04)
    plane('rug top', (cx, cy, .055), (w - .35, d - .35), mat('rug inner', inner, 1))
rug(-2.65, 1.15, 4.5, 3.0, (.58, .44, .30), (.74, .62, .48))   # living
rug(3.4, 1.55, 3.1, 2.6, (.64, .46, .40), (.78, .64, .56))     # master
rug(2.6, -2.0, 3.0, 2.4, (.32, .44, .62), (.50, .62, .78))     # second

# ---------- asset import (from build_room_v10) ----------
def import_asset(aid, loc, target_w, rot_z=0, z=0.0):
    before = set(bpy.data.objects)
    path = os.path.join(BASE, aid, f'{aid}_1k.gltf')
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before]
    for o in objs:
        if 'cloth' in o.name.lower(): o.hide_render = True
    pts = []
    for o in objs:
        if o.type == 'MESH':
            pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    size = mx - mn; scale = target_w / max(size.x, size.y); center = (mn + mx) / 2
    empty = bpy.data.objects.new(aid + '_root', None); s.collection.objects.link(empty)
    for o in objs:
        if o.parent is None: o.parent = empty
    empty.scale = (scale, scale, scale); empty.rotation_euler = (0, 0, rot_z)
    c = Vector((center.x * scale, center.y * scale, 0)); c.rotate(empty.rotation_euler)
    empty.location = (loc[0] - c.x, loc[1] - c.y, z - mn.z * scale)
    print(aid, 'size', tuple(round(v, 2) for v in size), 'scale', round(scale, 3))
    return empty

# ---------- procedural bed ----------
def bed(cx, cy, w, l, blanket_m, pillow_m=linen_cream, npillows=2):
    """Headboard at +y end. cy = bed centre."""
    box('bed frame', (cx, cy, .22), (w, l, .3), wood, .03)
    box('headboard', (cx, cy + l/2 - .05, .75), (w, .12, 1.15), wood, .04)
    box('mattress', (cx, cy - .04, .46), (w - .12, l - .16, .22), linen_cream, .07)
    box('blanket', (cx, cy - l * .18, .56), (w - .06, l * .58, .14), blanket_m, .06)
    box('blanket fold', (cx, cy + l * .10, .60), (w - .06, .18, .10), pillow_m, .05)
    xs = [cx] if npillows == 1 else [cx - w * .24, cx + w * .24]
    for x in xs:
        box('pillow', (x, cy + l/2 - .36, .68), (w * .4, .42, .16), pillow_m, .07,
            rot=(math.radians(-18), 0, 0))

def table_lamp(x, y, zbase):
    cyl('lamp base', (x, y, zbase + .03), .09, .05, dark)
    cyl('lamp stem', (x, y, zbase + .2), .018, .32, dark)
    bpy.ops.mesh.primitive_cone_add(radius1=.17, radius2=.12, depth=.24,
                                    location=(x, y, zbase + .44))
    o = bpy.context.object; o.name = 'lamp shade'
    o.data.materials.append(mat('shade', (.96, .82, .58), .9, (1, .72, .4), .9))

def floor_lamp(x, y):
    cyl('fl base', (x, y, .04), .2, .07, dark)
    cyl('fl pole', (x, y, .85), .025, 1.65, dark)
    bpy.ops.mesh.primitive_cone_add(radius1=.33, radius2=.23, depth=.47, location=(x, y, 1.85))
    o = bpy.context.object; o.name = 'fl shade'
    o.data.materials.append(mat('shade2', (.96, .82, .58), .9, (1, .72, .4), .9))

# ================= LIVING ROOM =================
import_asset('Sofa_01', (-2.65, 2.75), 2.8, 0)                       # against back wall
import_asset('throw_pillows_01', (-2.65, 2.88), 1.35, 0, z=.52)       # on sofa
import_asset('modern_coffee_table_01', (-2.65, 1.25), 1.35, 0)
import_asset('modern_arm_chair_01', (-0.55, 0.55), 1.0, -.7)
import_asset('potted_plant_02', (-4.9, 3.05), .88, 0)
import_asset('potted_plant_01', (-0.35, 3.1), .78, 0)
import_asset('side_table_01', (-4.45, 2.7), .6, 0)
import_asset('ceramic_vase_01', (-4.45, 2.7), .24, 0, z=.56)
import_asset('book_encyclopedia_set_01', (-2.95, 1.2), .5, .25, z=.40)
import_asset('ceramic_vase_01', (-2.3, 1.35), .2, 0, z=.40)
floor_lamp(-0.55, 2.9)
# dining corner (front-left)
import_asset('dining_table', (-3.6, -2.3), 1.9, 0)
import_asset('dining_chair_02', (-4.5, -2.3), .55, math.pi/2)
import_asset('dining_chair_02', (-2.7, -2.3), .55, -math.pi/2)
import_asset('dining_chair_02', (-3.6, -3.25), .55, 0)
import_asset('brass_vase_03', (-3.6, -2.3), .15, 0, z=.78)
import_asset('wooden_bookshelf_worn', (-5.05, -0.4), 1.15, math.pi/2)
for _si, _sz in enumerate((.32, .72, 1.12, 1.52)):
    for _bi in range(5):
        box('shelf book', (-5.02, -0.78 + _bi * .17 + (_si % 2) * .04, _sz + .14),
            (.3, .11, .28), mat(f'book{_si}{_bi}', [(.62,.3,.24),(.25,.42,.55),(.35,.52,.36),(.78,.6,.3),(.5,.36,.55)][(_si+_bi)%5], .8), .008)
import_asset('wicker_basket_01', (-4.7, 1.5), .58, .3)
import_asset('concrete_cat_statue', (-4.55, -0.95), .45, .7)
# cat bed
cyl('cat bed', (-1.25, -1.75, .09), .36, .16, mat('catbed pink', (.82, .52, .58), 1))
bpy.ops.mesh.primitive_torus_add(major_radius=.30, minor_radius=.085, location=(-1.25, -1.75, .17))
bpy.context.object.data.materials.append(mat('catbed pink2', (.88, .60, .65), 1))

# ================= MASTER BEDROOM =================
bed(3.35, 2.45, 1.85, 2.25, linen_teal)
for x in (2.05, 4.65):
    box('nightstand', (x, 3.3, .26), (.52, .42, .52), wood_l, .02)
    table_lamp(x, 3.35, .52)
import_asset('potted_plant_02', (0.85, 3.1), .8, 0)
import_asset('wall_clock', (2.35, 3.6), .52, 0, z=1.75)
import_asset('wicker_basket_01', (1.0, 1.35), .55, .4)
import_asset('book_encyclopedia_set_01', (2.05, 3.15), .38, .2, z=.52)
# low wardrobe along right cut wall
box('wardrobe', (5.08, 1.35, .52), (.62, 1.9, 1.04), wood_l, .02)
for yy in (0.88, 1.35, 1.82):
    box('wardrobe door', (4.76, yy, .52), (.03, .42, .92), wood, .01)
import_asset('ceramic_vase_01', (5.08, 0.75), .22, 0, z=1.04)
import_asset('book_encyclopedia_set_01', (5.08, 1.95), .45, math.pi/2, z=1.04)

# ================= SECOND BEDROOM (sport/music theme) =================
bed(4.55, -1.05, 1.25, 2.15, linen_blue, linen_cream, npillows=1)
box('desk', (1.35, -3.15, .74), (1.7, .62, .06), wood_l, .015)
for dx in (-.78, .78):
    for dy in (-.24, .24):
        box('desk leg', (1.35 + dx, -3.15 + dy, .36), (.06, .06, .72), dark, .01)
import_asset('dining_chair_02', (1.35, -2.45), .55, math.pi)
import_asset('boombox', (0.85, -3.2), .55, .15, z=.77)
import_asset('rubber_duck_toy', (1.85, -3.05), .32, .8, z=.77)
import_asset('book_encyclopedia_set_01', (1.45, -3.3), .42, -.15, z=.77)
import_asset('football', (2.75, -2.35), .56, .6)
import_asset('football', (3.45, -3.15), .4, 2.1)
import_asset('Ukulele_01', (1.15, -0.18), .5, -.35)
import_asset('concrete_cat_statue', (5.0, -3.15), .45, -.6)
import_asset('wicker_basket_01', (3.55, -0.35), .55, .2)
import_asset('potted_plant_01', (0.75, -1.15), .58, 0)
import_asset('throw_pillows_01', (4.55, -0.35), .8, .3, z=.58)
box('floor cushion', (1.7, -1.5, .12), (.62, .62, .2), linen_rust, .08, rot=(0, 0, .4))
box('floor cushion2', (3.3, -1.35, .12), (.58, .58, .2), linen_teal, .08, rot=(0, 0, -.3))
# dumbbells
for i, (x, y) in enumerate([(2.35, -1.15), (2.35, -1.45)]):
    cyl(f'db bar{i}', (x, y, .09), .025, .42, dark, (math.pi/2, 0, 0))
    for dy in (-.17, .17):
        cyl(f'db plate{i}', (x, y + dy, .11), .11, .07, dark, (math.pi/2, 0, 0))

# ---------- lights ----------
def light(n, t, loc, e, c=(1, .92, .8), size=4):
    d = bpy.data.lights.new(n, t); d.energy = e; d.color = c
    if t == 'AREA': d.shape = 'RECTANGLE'; d.size = size; d.size_y = size * .7
    o = bpy.data.objects.new(n, d); o.location = loc; s.collection.objects.link(o); return o

sun = light('sun', 'SUN', (5, -5, 8), 4.4, (1, .86, .68))
sun.rotation_euler = (math.radians(52), math.radians(12), math.radians(32))
fill = light('fill', 'AREA', (3, -7, 7), 420, (1, .94, .86), 7)
fill.rotation_euler = (math.radians(58), 0, math.radians(18))
win = light('window glow', 'AREA', (-3.9, 3.2, 2.0), 220, (.82, .9, 1), 2.4)
win.rotation_euler = (math.radians(90), 0, 0)
light('living warm', 'POINT', (-0.55, 2.8, 1.85), 30, (1, .7, .4))
light('master warm L', 'POINT', (2.05, 3.25, 1.0), 16, (1, .72, .42))
light('master warm R', 'POINT', (4.65, 3.25, 1.0), 16, (1, .72, .42))
light('second warm', 'POINT', (2.8, -1.8, 2.1), 22, (1, .8, .55))
light('dining warm', 'POINT', (-3.6, -2.3, 2.2), 20, (1, .78, .5))

w = bpy.data.worlds['World']; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[1].default_value = .38
env = w.node_tree.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(os.path.join(TEXDIR, 'art_studio_1k.hdr'))
lp = w.node_tree.nodes.new('ShaderNodeLightPath')
mixw = w.node_tree.nodes.new('ShaderNodeMixShader')
bg2 = w.node_tree.nodes.new('ShaderNodeBackground')
bg2.inputs[0].default_value = (.66, .72, .76, 1); bg2.inputs[1].default_value = .55
out = w.node_tree.nodes['World Output']
w.node_tree.links.new(env.outputs['Color'], bg.inputs[0])
w.node_tree.links.new(lp.outputs['Is Camera Ray'], mixw.inputs[0])
w.node_tree.links.new(bg.outputs[0], mixw.inputs[1])
w.node_tree.links.new(bg2.outputs[0], mixw.inputs[2])
w.node_tree.links.new(mixw.outputs[0], out.inputs[0])

# ---------- camera: bird view ----------
camd = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', camd)
s.collection.objects.link(cam); s.camera = cam
cam.location = (4.6, -10.0, 9.4); camd.lens = 38
cam.rotation_euler = (Vector((-.2, .2, .2)) - cam.location).to_track_quat('-Z', 'Y').to_euler()

outpath = os.path.expanduser(
    '~/workspace/projects/maopi-house/docs/store/visual-upgrade-render.png')
if PREVIEW:
    outpath = '/tmp/two-room-preview.png'
os.makedirs(os.path.dirname(outpath), exist_ok=True)
s.render.filepath = outpath
bpy.ops.render.render(write_still=True)
print('DONE', outpath)
