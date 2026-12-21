import bpy
import os

OUT_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "assets", "building", "apt20.glb"))
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)

def make_mat(name, color, roughness=0.7, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat

def add_box(name, size, loc, mat, bw=0.015):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(mat)
    if bw > 0:
        bv = o.modifiers.new("Bevel", "BEVEL")
        bv.width = bw
        bv.segments = 2
    bpy.ops.object.shade_smooth()
    return o

# 暖奶油 + 陶土橙 + 深胡桃木建筑配色（与全站 UI 同色温）
m_wall = make_mat("CreamStucco", (0.94, 0.89, 0.80), roughness=0.86)
m_trim = make_mat("WarmSand", (0.84, 0.75, 0.62), roughness=0.78)
m_terra = make_mat("Terracotta", (0.76, 0.40, 0.22), roughness=0.70)
m_wood = make_mat("DarkWood", (0.36, 0.24, 0.14), roughness=0.65)
m_metal = make_mat("BronzeRail", (0.28, 0.24, 0.21), roughness=0.40, metallic=0.72)
m_ac = make_mat("ACUnit", (0.86, 0.84, 0.80), roughness=0.55)
m_leaf = make_mat("BalconyPlant", (0.34, 0.52, 0.32), roughness=0.75)

FLOORS = 20
FL_H = 0.70
BLDG_H = FLOORS * FL_H + 0.80  # 14.8m
BLDG_W = 5.40
BLDG_D = 3.00

# 1. 主楼体 + 两侧立面装饰柱
add_box("MainBody", (BLDG_W, BLDG_D, BLDG_H), (0, 0, BLDG_H / 2), m_wall, bw=0.03)
for sx in (-BLDG_W / 2, BLDG_W / 2):
    add_box(f"Pillar_{sx}", (0.18, BLDG_D + 0.14, BLDG_H), (sx, 0, BLDG_H / 2), m_trim, bw=0.02)

# 2. 陶土橙屋顶女儿墙 + 屋顶水箱/设备间
add_box("Parapet", (BLDG_W + 0.26, BLDG_D + 0.26, 0.36), (0, 0, BLDG_H + 0.18), m_terra, bw=0.02)
add_box("RoofRoom", (1.6, 1.3, 0.85), (1.1, 0.2, BLDG_H + 0.42), m_trim, bw=0.02)
bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.48, depth=0.78, location=(-1.35, 0.1, BLDG_H + 0.65))
tk = bpy.context.active_object
tk.name = "WaterTank"
tk.data.materials.append(m_ac)
bpy.ops.object.shade_smooth()

# 3. 1 楼挑高入户大厅雨棚 + 两侧立柱
add_box("Canopy", (2.4, 1.15, 0.14), (0, -BLDG_D / 2 - 0.52, 0.90), m_terra, bw=0.02)
for px in (-1.05, 1.05):
    add_box(f"CanopyCol_{px}", (0.10, 0.10, 0.88), (px, -BLDG_D / 2 - 0.96, 0.44), m_wood, bw=0.01)

# 4. 每层立体腰线 + 错落阳台护栏 + 空调外机 + 阳台小绿植
for fl in range(1, FLOORS + 1):
    fz = 0.85 + (fl - 1) * FL_H
    if fl % 5 == 0:
        add_box(f"Band_{fl}", (BLDG_W + 0.18, BLDG_D + 0.18, 0.08), (0, 0, fz - 0.33), m_terra, bw=0.01)
    else:
        add_box(f"Trim_{fl}", (BLDG_W + 0.06, BLDG_D + 0.06, 0.04), (0, 0, fz - 0.33), m_trim, bw=0.005)
    # 错落阳台与空调外机（打破重复感）
    for u in range(1, 6):
        wx = -2.0 + (u - 1) * 1.0
        # 阳台挑板 + 细金属护栏
        if (fl + u) % 2 == 0 and fl > 1:
            add_box(f"Balc_{fl}_{u}", (0.86, 0.34, 0.05), (wx, -BLDG_D / 2 - 0.16, fz - 0.25), m_trim, bw=0.006)
            add_box(f"RailTop_{fl}_{u}", (0.86, 0.03, 0.03), (wx, -BLDG_D / 2 - 0.31, fz - 0.04), m_metal, bw=0.003)
            if (fl * 3 + u) % 5 == 0:
                add_box(f"Plant_{fl}_{u}", (0.28, 0.14, 0.16), (wx - 0.22, -BLDG_D / 2 - 0.22, fz - 0.15), m_leaf, bw=0.02)
        # 空调外机位（点缀在窗户一侧）
        if (fl + u * 2) % 4 == 0 and fl > 1:
            add_box(f"AC_{fl}_{u}", (0.22, 0.16, 0.18), (wx + 0.44, -BLDG_D / 2 - 0.08, fz - 0.12), m_ac, bw=0.008)

bpy.ops.export_scene.gltf(
    filepath=OUT_PATH,
    export_format='GLB',
    export_apply=True,
    export_materials='EXPORT',
    export_yup=True
)
print("EXPORTED_APT20:", OUT_PATH, os.path.getsize(OUT_PATH), "bytes")
