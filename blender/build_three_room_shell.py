"""Build the project-aligned three-bedroom, one-living-room shell.

The export contains only fixed architecture (floor, partitions and interior doors).
The main app continues to own outer walls, windows, room labels, lights and collision.
Coordinates mirror LAYOUTS.three in src/index.html and are normalized to its 12.4 x
8.4 roomGroup base so the existing area-tier scaling remains authoritative.
"""
from array import array
from pathlib import Path
import math
import random
import re

import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "layouts"
PREVIEW = ROOT / "blender" / "review" / "three-bedroom-shell.png"
OUT.mkdir(parents=True, exist_ok=True)
PREVIEW.parent.mkdir(parents=True, exist_ok=True)

REF_W, REF_D = 11.0, 10.0
BASE_W, BASE_D = 12.4, 8.4
WALL_H = 3.6
WALL_T = 0.16

# These are the project LAYOUTS.three room bounds and wall openings.
ROOMS = {
    "living": (0, 4.2, 3.4, 10),
    "dining": (4.2, 8.6, 4.6, 10),
    "master": (0, 4.2, 0, 3.4),
    "bed2": (4.2, 7.6, 0, 3.4),
    "bed3": (7.6, 11, 0, 3.4),
    "kitchen": (8.6, 11, 6.8, 10),
    "bath": (8.6, 11, 4.6, 6.8),
}
WALLS = [
    (4.2, 0, 4.2, 3.4, []),
    (7.6, 0, 7.6, 3.4, []),
    (0, 3.4, 11, 3.4, [(2.1, .9), (5.9, .9), (9.3, .9)]),
    (4.2, 3.4, 4.2, 10, [(6.7, 2.2)]),
    (4.2, 4.6, 11, 4.6, [(6.4, 1.6)]),
    (8.6, 4.6, 8.6, 10, [(5.7, .8), (8.4, .9)]),
    (8.6, 6.8, 11, 6.8, []),
]


def check_source_layout():
    source = (ROOT / "src" / "index.html").read_text(encoding="utf-8")
    if "three:{name:" not in source or "rooms:{living:{name:" not in source:
        raise RuntimeError("src/index.html no longer contains the expected three-room layout")
    # Hard guard the coordinates most likely to move when the accepted plan changes.
    for signature in (
        "ref:[11,10]",
        "r:[0,4.2,3.4,10]",
        "r:[0,4.2,0,3.4]",
        "r:[8.6,11,6.8,10]",
        "r:[8.6,11,4.6,6.8]",
    ):
        if signature not in source:
            raise RuntimeError("layout coordinate changed; update this Blender source: " + signature)


def mx(x):
    return (x / REF_W - .5) * BASE_W


def mz(z):
    # Blender Y is reversed so glTF +Y-up export lands in Three.js +Z.
    return -((z / REF_D - .5) * BASE_D)


def srgb8_to_linear(v):
    c = v / 255.0
    return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4


def hex_rgb(value):
    return tuple(srgb8_to_linear((value >> s) & 255) for s in (16, 8, 0))


def tex_image(name, width, height, kind, seed=9):
    random.seed(seed)
    img = bpy.data.images.new(name, width=width, height=height, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB"
    pixels = array("f")
    for y in range(height):
        for x in range(width):
            if kind == "oak":
                band = min(7, int(y * 8 / height))
                local_y = (y * 8 / height) - band
                base = [(.46, .32, .20), (.51, .36, .23), (.43, .30, .18),
                        (.55, .39, .25), (.48, .33, .20), (.40, .28, .17),
                        (.53, .37, .22), (.45, .31, .19)][band]
                wave = math.sin(x * .095 + band * 2.1) * .018 + math.sin(x * .021 + band) * .012
                grain = math.sin(x * .34 + math.sin(x * .023) * 2.0 + band) * .006
                knot = math.exp(-((x - ((band * 53 + 37) % width)) / 22.0) ** 2) * math.sin(local_y * 18.0) * .026
                noise = (random.random() - .5) * .009 + wave + grain + knot
                rgb = [max(0, min(1, c + noise * (1.0 if i < 2 else .72))) for i, c in enumerate(base)]
            else:
                n = (random.random() - .5) * .018
                rgb = [max(0, min(1, .76 + n)), max(0, min(1, .745 + n)), max(0, min(1, .71 + n))]
            pixels.extend((*rgb, 1.0))
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def pbr(name, color, rough=.75, metallic=0.0, alpha=1.0, image=None):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*hex_rgb(color), alpha)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*hex_rgb(color), 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < .999:
        bsdf.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "DITHERED"
    if image:
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        tex.interpolation = "Linear"
        tex.location = (-400, 100)
        m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def apply_bevel(obj, width, segments=2):
    if not width:
        return
    mod = obj.modifiers.new("Soft machined edge", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons:
        poly.use_smooth = False


def add_box(name, center, size, material, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    apply_bevel(obj, bevel)
    return obj


def add_cylinder(name, center, radius, depth, material, axis="Z", vertices=16):
    rot = (0, math.pi / 2, 0) if axis == "X" else ((math.pi / 2, 0, 0) if axis == "Y" else (0, 0, 0))
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth,
                                        end_fill_type="NGON", location=center, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    for poly in obj.data.polygons:
        poly.use_smooth = len(poly.vertices) == 4
    return obj


def plan_box(name, x1, x2, z1, z2, bottom, top, material, bevel=0):
    cx = (mx(x1) + mx(x2)) / 2
    cy = (mz(z1) + mz(z2)) / 2
    return add_box(name, (cx, cy, (bottom + top) / 2),
                   (abs(mx(x2) - mx(x1)), abs(mz(z2) - mz(z1)), top - bottom), material, bevel)


def floor_board_mesh(oak_mats):
    """Single low-drawcall mesh of individually gapped, staggered oak planks."""
    verts, faces, face_variants, top_uv_bands = [], [], [], []
    board_width, board_len, gap = .185, 1.18, .005
    z = .025
    # Continuous plank direction through the whole floor; alternate courses start half a board in.
    row = 0
    at_z = .018
    while at_z < REF_D - .015:
        z0, z1 = max(.012, at_z), min(REF_D - .012, at_z + board_width - gap)
        if z1 > z0:
            offset = (row % 2) * board_len * .48
            at_x = -offset
            seg = 0
            while at_x < REF_W:
                x0, x1 = max(.012, at_x), min(REF_W - .012, at_x + board_len - gap)
                if x1 - x0 > .16:
                    # Build a closed rectangular plank around its precise plan footprint.
                    xa, xb, ya, yb = mx(x0), mx(x1), mz(z0), mz(z1)
                    start = len(verts)
                    verts.extend([(xa, ya, .012), (xb, ya, .012), (xb, yb, .012), (xa, yb, .012),
                                  (xa, ya, z), (xb, ya, z), (xb, yb, z), (xa, yb, z)])
                    local_faces = [(4, 7, 6, 5), (0, 1, 2, 3), (0, 4, 5, 1),
                                   (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
                    variant = (row * 3 + seg * 5 + (row // 3)) % len(oak_mats)
                    for fi, f in enumerate(local_faces):
                        faces.append(tuple(start + j for j in f))
                        face_variants.append(variant)
                        top_uv_bands.append((variant / len(oak_mats), (variant + 1) / len(oak_mats)) if fi == 0 else None)
                at_x += board_len - gap
                seg += 1
        at_z += board_width
        row += 1
    mesh = bpy.data.meshes.new("Continuous oak plank floor")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.clear()
    for m in oak_mats:
        mesh.materials.append(m)
    mesh.update()
    for i, poly in enumerate(mesh.polygons):
        poly.material_index = face_variants[i]
    uv = mesh.uv_layers.new(name="UVMap")
    for pi, poly in enumerate(mesh.polygons):
        loops = list(poly.loop_indices)
        band = top_uv_bands[pi]
        if band is not None:
            lo, hi = band
            coords = [(0, lo), (0, hi), (1, hi), (1, lo)]
        else:
            coords = [(0, 0), (1, 0), (1, 1), (0, 1)]
        for li, co in zip(loops, coords):
            uv.data[li].uv = co
    obj = bpy.data.objects.new("Oak floor | staggered engineered boards", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def tile_mesh(tile_mats, grout_mat):
    verts, faces, mats = [], [], []
    size, gap, bottom, top = .60, .006, .014, .029
    # Substrate grout is a single plane, then separate stone tiles sit 2 mm above oak.
    add_box("Kitchen and bath grout bed", (mx(9), mz(7.3), .017),
            (abs(mx(11) - mx(8.6)) - .01, abs(mz(10) - mz(4.6)) - .01, .003), grout_mat)
    for room_name in ("kitchen", "bath"):
        x0, x1, z0, z1 = ROOMS[room_name]
        z = z0 + .035
        ri = 0
        while z < z1 - .02:
            x = x0 + .035
            ci = 0
            while x < x1 - .02:
                xa, xb = max(x0 + .02, x), min(x1 - .02, x + size - gap)
                za, zb = max(z0 + .02, z), min(z1 - .02, z + size - gap)
                if xb - xa > .08 and zb - za > .08:
                    a, b, c, d = mx(xa), mx(xb), mz(za), mz(zb)
                    st = len(verts)
                    verts.extend([(a, c, bottom), (b, c, bottom), (b, d, bottom), (a, d, bottom),
                                  (a, c, top), (b, c, top), (b, d, top), (a, d, top)])
                    faces.extend([(st+4, st+7, st+6, st+5), (st, st+1, st+2, st+3),
                                  (st, st+4, st+5, st+1), (st+1, st+5, st+6, st+2),
                                  (st+2, st+6, st+7, st+3), (st+3, st+7, st+4, st)])
                    mats.extend([((ri + ci + (0 if room_name == "kitchen" else 1)) % len(tile_mats))] * 6)
                x += size
                ci += 1
            z += size
            ri += 1
    mesh = bpy.data.meshes.new("Porcelain floor tiles with recessed grout")
    mesh.from_pydata(verts, [], faces)
    for m in tile_mats:
        mesh.materials.append(m)
    mesh.update()
    for i, poly in enumerate(mesh.polygons):
        poly.material_index = mats[i]
    obj = bpy.data.objects.new("Stone tile floor | kitchen and bathroom", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def add_wall_segment(x1, z1, x2, z2, intervals, plaster, upper, trim, trimtop):
    horiz = abs(z2-z1) < 1e-5
    thx, thy = WALL_T * BASE_W / REF_W, WALL_T * BASE_D / REF_D
    for p, q in intervals:
        if q-p < .04:
            continue
        if horiz:
            a, b = mx(p), mx(q)
            y = mz(z1)
            dx, dy = b-a, thy
            center = ((a+b)/2, y, 0)
        else:
            a, b = mz(p), mz(q)
            x = mx(x1)
            dx, dy = thx, abs(b-a)
            center = (x, (a+b)/2, 0)
        # Opaque plaster to the sightline, then translucent cutaway wall above it.
        add_box("Partition | opaque gypsum", (center[0], center[1], .675), (dx, dy, 1.35), plaster)
        add_box("Partition | translucent upper cutaway", (center[0], center[1], (1.35+WALL_H)/2),
                (dx, dy, WALL_H-1.35), upper)
        # Oak cap at sightline, warm white baseboards on both faces.
        cap_h = .055
        add_box("Partition | oak reveal cap", (center[0], center[1], 1.38),
                (dx+.05, dy+.05, cap_h), trimtop, .006)
        for side in (-1, 1):
            off = side * ((dy if horiz else dx)/2 + .018)
            if horiz:
                add_box("Partition | painted skirting", (center[0], center[1]+off, .065),
                        (max(.05, dx-.04), .035, .13), trim, .006)
            else:
                add_box("Partition | painted skirting", (center[0]+off, center[1], .065),
                        (.035, max(.05, dy-.04), .13), trim, .006)


def door_opening(x1, z1, x2, z2, at, width, start, end, oak, brass, trim, tile):
    horiz = abs(z2-z1) < 1e-5
    center_x = mx(at) if horiz else mx(x1)
    center_y = mz(z1) if horiz else mz(at)
    thx, thy = WALL_T * BASE_W / REF_W, WALL_T * BASE_D / REF_D
    wall_dx, wall_dy = (abs(mx(x2)-mx(x1)), thy) if horiz else (thx, abs(mz(z2)-mz(z1)))
    # Door head above a real 2.15 m opening; keep the established open passage width.
    add_box("Door opening | cutaway lintel", (center_x, center_y, (2.15+WALL_H)/2),
            (wall_dx, wall_dy, WALL_H-2.15), pbr_lintel)
    # Stone threshold sits flush with the two floor finishes.
    add_box("Door opening | stone threshold", (center_x, center_y, .032),
            (wall_dx+.06 if not horiz else abs(mx(at+width/2)-mx(at-width/2)),
             abs(mz(at+width/2)-mz(at-width/2)) if horiz else wall_dy+.06, .025), tile, .004)
    # Only narrow openings receive a casing and door leaf, matching project behavior.
    if width > 1.3:
        return
    side_a, side_b = at-width/2, at+width/2
    casing_w = .075
    for v in (side_a, side_b):
        if horiz:
            add_box("Door casing | jamb", (mx(v), center_y, 1.075),
                    (casing_w, wall_dy+.075, 2.15), trim, .009)
        else:
            add_box("Door casing | jamb", (center_x, mz(v), 1.075),
                    (wall_dx+.075, casing_w, 2.15), trim, .009)
    if horiz:
        add_box("Door casing | head", (center_x, center_y, 2.15),
                (abs(mx(side_b)-mx(side_a))+.15, wall_dy+.075, .09), trim, .009)
    else:
        add_box("Door casing | head", (center_x, center_y, 2.15),
                (wall_dx+.075, abs(mz(side_b)-mz(side_a))+.15, .09), trim, .009)
    # Leaf rests parallel to the partition so the room-to-room passage remains open.
    direction = -1 if (at-start) > (end-at) else 1
    leaf_center_at = at + direction * (width/2 + (width-.05)/2 + .03)
    face_off = (wall_dy if horiz else wall_dx)/2 + .043
    leaf_w = width - .05
    if horiz:
        lx, ly = mx(leaf_center_at), center_y + face_off
        add_box("Open interior door | oak veneer", (lx, ly, 1.04),
                (abs(mx(leaf_w/2)-mx(-leaf_w/2)), .048, 2.08), oak, .012)
        # Fine routed detail, visible at realistic scale without a cartoony raised-panel look.
        for yoff in (-.012, .012):
            add_box("Door | subtle routed stile", (lx, ly+yoff, 1.04),
                    (abs(mx(leaf_w/2-.075)-mx(-leaf_w/2+.075)), .004, 1.92), oak, .002)
        handle_x, handle_y = mx(leaf_center_at + direction*(leaf_w/2-.11)), ly+.031
    else:
        lx, ly = center_x + face_off, mz(leaf_center_at)
        add_box("Open interior door | oak veneer", (lx, ly, 1.04),
                (.048, abs(mz(leaf_w/2)-mz(-leaf_w/2)), 2.08), oak, .012)
        for xoff in (-.012, .012):
            add_box("Door | subtle routed stile", (lx+xoff, ly, 1.04),
                    (.004, abs(mz(leaf_w/2-.075)-mz(-leaf_w/2+.075)), 1.92), oak, .002)
        handle_x, handle_y = lx+.031, mz(leaf_center_at + direction*(leaf_w/2-.11))
    # A realistic lever plate and 3 compact hinges; handle parts don't change collision.
    add_box("Door | brass escutcheon", (handle_x, handle_y, 1.03), (.085, .014, .18), brass, .02)
    add_cylinder("Door | brass lever spindle", (handle_x, handle_y+.012, 1.03), .017, .025, brass, axis="Y")
    for hz in (.22, 1.02, 1.82):
        if horiz:
            add_cylinder("Door | hinge barrel", (mx(leaf_center_at-direction*(leaf_w/2-.015)), ly, hz), .012, .06, brass, axis="X", vertices=12)
        else:
            add_cylinder("Door | hinge barrel", (lx, mz(leaf_center_at-direction*(leaf_w/2-.015)), hz), .012, .06, brass, axis="Y", vertices=12)


def join_by_material():
    groups = {}
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH" or obj.name.startswith("Preview"):
            continue
        mat = obj.data.materials[0] if obj.data.materials else None
        groups.setdefault(mat, []).append(obj)
    for mat, objects in groups.items():
        if len(objects) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        objects[0].name = "Shell | " + (mat.name if mat else "unassigned")
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(obj.data)
            bm.free()
            obj.data.update()


def add_preview_shell(plaster, upper, trim):
    # Cutaway perimeter is for the Blender review image only; game outer shell stays dynamic.
    thx, thy = WALL_T * BASE_W / REF_W, WALL_T * BASE_D / REF_D
    for side in (-1, 1):
        x = side * BASE_W / 2
        add_box("Preview | outer side lower", (x, 0, .675), (thx, BASE_D, 1.35), plaster)
        add_box("Preview | outer side upper", (x, 0, (1.35+WALL_H)/2), (thx, BASE_D, WALL_H-1.35), upper)
    # Back wall is cut low for the camera; front remains open for a clear plan read.
    y = BASE_D/2
    add_box("Preview | back wall", (0, y, .675), (BASE_W, thy, 1.35), plaster)
    add_box("Preview | rear wall cap", (0, y, 1.38), (BASE_W+.05, thy+.05, .055), trim)


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 36
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Apartment review world")
    scene.world.color = (.24, .24, .24)
    scene.render.film_transparent = False
    scene.camera = None
    return scene


check_source_layout()
scene = setup_scene()
img_oak = tex_image("Natural oak | low-contrast longitudinal grain", 256, 256, "oak", 23)
img_plaster = tex_image("Mineral plaster | fine aggregate", 128, 128, "plaster", 31)
oak_mats = [pbr("oak_floor_%02d" % i, c, .67, image=img_oak) for i, c in enumerate(
    (0x9a744e, 0xa07b54, 0x936c48, 0xa4825b, 0x98734c, 0x8f6945, 0xa17c55, 0x956f4a))]
plaster = pbr("warm_mineral_plaster", 0xe7e1d7, .92, image=img_plaster)
upper = pbr("cutaway_upper_wall", 0xd9d6cf, .86, alpha=.055)
trim = pbr("soft_cream_architrave", 0xd1c8b9, .62)
trimtop = pbr("natural_oak_wall_cap", 0x886544, .52, image=img_oak)
oak_door = pbr("oak_door_veneer", 0x8f6c4a, .45, image=img_oak)
brass = pbr("brushed_brass_hardware", 0x9a764b, .31, .72)
tile_a = pbr("porcelain_limestone_tile", 0xc5c7c0, .34)
tile_b = pbr("porcelain_limestone_tile_variation", 0xb8bbb5, .37)
grout = pbr("tile_grout_warm_grey", 0x8e918b, .91)
pbr_lintel = pbr("door_head_plaster", 0xded8ce, .9, image=img_plaster)

# Create floor and fixed partitions.
floor_board_mesh(oak_mats)
tile_mesh([tile_a, tile_b], grout)
for x1, z1, x2, z2, doors in WALLS:
    horiz = abs(z2-z1) < 1e-5
    start, end = (x1, x2) if horiz else (z1, z2)
    intervals = [[start, end]]
    for at, width in doors:
        a, b = at-width/2, at+width/2
        nxt = []
        for p, q in intervals:
            if a > p: nxt.append([p, min(a, q)])
            if b < q: nxt.append([max(b, p), q])
        intervals = nxt
    add_wall_segment(x1, z1, x2, z2, intervals, plaster, upper, trim, trimtop)
    for at, width in doors:
        door_opening(x1, z1, x2, z2, at, width, start, end, oak_door, brass, trim, tile_a)

# The first and second bedroom dividers need continuous privacy walls; no openings there.
# Their hidden upper portions still use the app's established cutaway opacity.

# Built-in base trim at outer wall edges, kept to architecture only.
for x in (0, REF_W):
    add_box("Perimeter | plaster return", (mx(x), mz(REF_D/2), 1.79),
            (.07, BASE_D, .035), trimtop, .004)

# A simple light-reveal edge around the bath and kitchen tile threshold.
for x, z0, z1 in ((8.6, 4.6, 10),):
    add_box("Tile threshold | stone edge", (mx(x), (mz(z0)+mz(z1))/2, .035),
            (.025, abs(mz(z1)-mz(z0)), .018), tile_b, .003)

# Add non-exported preview perimeter walls after the real asset geometry is complete.
asset_objects = [o for o in scene.objects if o.type == "MESH"]
asset_names = {o.name for o in asset_objects}
preview_start = set(scene.objects)
add_preview_shell(plaster, upper, trimtop)
preview_objects = [o for o in scene.objects if o not in preview_start]

# Join the actual exported shell by material to keep the GLB drawcall count low.
for obj in preview_objects:
    bpy.data.objects.remove(obj, do_unlink=True)
join_by_material()

# Hide only the translucent top wall in the real-time viewport? Keep it in export: the
# game uses the same 5.5% cutaway wall so all rooms remain readable in dollhouse view.

# Set origin and transforms to the game roomGroup base: centered footprint, floor at Y=0.
for obj in [o for o in scene.objects if o.type == "MESH"]:
    obj.location.x = 0  # geometry is authored in absolute local game coordinates
    obj.location.y = 0
    obj.location.z = 0
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.select_set(False)

# Export exactly the mesh objects; the .blend retains camera and lights for review.
export_path = OUT / "three-bedroom-shell.glb"
bpy.ops.export_scene.gltf(
    filepath=str(export_path), export_format="GLB", export_yup=True,
    export_apply=True, export_texcoords=True, export_normals=True,
    export_materials="EXPORT", export_image_format="AUTO",
    export_cameras=False, export_lights=False, export_animations=False,
    export_skins=False, export_morph=False, use_selection=False,
)

# Review composition: orthographic cutaway, all structural rooms visible, no furniture.
add_preview_shell(plaster, upper, trimtop)
camera_data = bpy.data.cameras.new("Review camera")
camera = bpy.data.objects.new("Review camera", camera_data)
scene.collection.objects.link(camera)
camera.location = (15.7, -21.0, 22.0)
direction = Vector((0, 0, 1.0)) - camera.location
camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
camera.data.type = "ORTHO"
camera.data.ortho_scale = 18.2
scene.camera = camera
for name, location, energy, size in (
    ("Key softbox", (0, -3, 12), 1850, 9),
    ("Fill softbox", (-8, 2, 8), 1100, 7),
    ("Warm edge", (5, 7, 9), 1250, 5),
):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector((0, 0, 1)) - obj.location).to_track_quat("-Z", "Y").to_euler()
scene.render.filepath = str(PREVIEW)

# Save the Blender source before rendering and report exact export metrics.
blend_path = OUT / "three-bedroom-shell.blend"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
scene.render.image_settings.file_format = "PNG"
bpy.ops.render.render(write_still=True)
triangles = sum(sum(len(poly.vertices)-2 for poly in o.data.polygons) for o in scene.objects if o.type == "MESH")
print("THREE_ROOM_SHELL", {"glb": str(export_path), "bytes": export_path.stat().st_size,
                           "triangles": triangles, "blend": str(blend_path), "preview": str(PREVIEW)})
