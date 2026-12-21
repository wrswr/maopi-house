import bpy
import math
import os

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "assets", "furniture"))
os.makedirs(OUT_DIR, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def make_mat(name, color, roughness=0.5, metallic=0.0, coat=0.0, transmission=0.0, alpha=1.0, emission=None, em_str=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    if emission and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat

def smooth_bevel(obj, bevel_w=0.025, segs=3, subdiv=1):
    bpy.context.view_layer.objects.active = obj
    if bevel_w > 0:
        bv = obj.modifiers.new("Bevel", "BEVEL")
        bv.width = bevel_w
        bv.segments = segs
        bv.limit_method = 'NONE'
    if subdiv > 0:
        sd = obj.modifiers.new("Subsurf", "SUBSURF")
        sd.levels = subdiv
        sd.render_levels = subdiv
    bpy.ops.object.shade_smooth()
    return obj

def add_box(name, size, loc, mat, rot=(0, 0, 0), bevel_w=0.025, segs=3, subdiv=1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    return smooth_bevel(obj, bevel_w, segs, subdiv)

def add_cyl(name, r, h, loc, mat, rot=(0, 0, 0), verts=20, bevel_w=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    if bevel_w > 0:
        smooth_bevel(obj, bevel_w, 2, 0)
    else:
        bpy.ops.object.shade_smooth()
    return obj

def export_glb(fid):
    fp = os.path.join(OUT_DIR, f"{fid}.glb")
    bpy.ops.export_scene.gltf(filepath=fp, export_format='GLB', export_apply=True, export_materials='EXPORT', export_yup=True)
    print(f"EXPORTED {fid}.glb -> {os.path.getsize(fp)} bytes")

# 1. sofa_l: 意式奶油高精 L 型转角沙发（饱满无缝坐垫 + 贵妃榻 + 撞色抱枕）
def build_sofa_l():
    reset()
    m_cream = make_mat("CreamLinen", (0.88, 0.82, 0.74), roughness=0.86)
    m_walnut = make_mat("Walnut", (0.28, 0.16, 0.08), roughness=0.32, coat=0.35)
    m_terra = make_mat("Terra", (0.76, 0.36, 0.20), roughness=0.82)
    m_sage = make_mat("Sage", (0.36, 0.50, 0.40), roughness=0.84)
    # 主体底座 + 左侧贵妃榻底座（严丝合缝）
    add_box("MainBase", (2.85, 0.96, 0.24), (0, 0.35, 0.24), m_cream, bevel_w=0.04, segs=3, subdiv=1)
    add_box("ChaiseBase", (0.98, 1.05, 0.24), (-0.935, -0.58, 0.24), m_cream, bevel_w=0.04, segs=3, subdiv=1)
    # 靠背 + 左右扶手
    add_box("MainBack", (2.85, 0.22, 0.62), (0, 0.74, 0.58), m_cream, bevel_w=0.05, segs=3, subdiv=1)
    add_box("ArmL", (0.22, 1.98, 0.46), (-1.34, -0.14, 0.45), m_cream, bevel_w=0.05, segs=3, subdiv=1)
    add_box("ArmR", (0.22, 0.94, 0.46), (1.34, 0.35, 0.45), m_cream, bevel_w=0.05, segs=3, subdiv=1)
    # 饱满厚实坐垫（4 块紧贴无漏缝）
    add_box("ChaiseSeat", (0.86, 1.66, 0.19), (-0.86, -0.18, 0.44), m_cream, bevel_w=0.06, segs=3, subdiv=1)
    for cx in (-0.02, 0.82):
        add_box(f"Seat_{cx}", (0.84, 0.78, 0.19), (cx, 0.28, 0.44), m_cream, bevel_w=0.06, segs=3, subdiv=1)
    # 柔软微倾靠包
    for cx in (-0.86, -0.02, 0.82):
        add_box(f"Cush_{cx}", (0.80, 0.19, 0.42), (cx, 0.56, 0.68), m_cream, rot=(0.16, 0, 0), bevel_w=0.06, segs=3, subdiv=1)
    # 撞色抱枕
    add_box("P1", (0.38, 0.13, 0.36), (-1.08, 0.42, 0.64), m_terra, rot=(0.22, 0.12, -0.35), bevel_w=0.05, segs=2, subdiv=1)
    add_box("P2", (0.36, 0.12, 0.34), (1.06, 0.40, 0.63), m_sage, rot=(0.20, -0.10, 0.32), bevel_w=0.05, segs=2, subdiv=1)
    # 实木锥形腿
    for lx, ly in [(-1.32, 0.72), (1.32, 0.72), (1.32, -0.05), (-1.32, -1.0), (-0.52, -1.0)]:
        add_cyl(f"Leg_{lx}_{ly}", 0.024, 0.14, (lx, ly, 0.07), m_walnut, verts=14)
    export_glb("sofa_l")

# 2. coffee_table: 胡桃木 + 钢化玻璃圆润茶几
def build_coffee_table():
    reset()
    m_walnut = make_mat("Walnut", (0.28, 0.16, 0.08), roughness=0.32, coat=0.35)
    m_glass = make_mat("Glass", (0.82, 0.90, 0.89), roughness=0.06, metallic=0.05, transmission=0.7, alpha=0.55)
    m_cer = make_mat("Ceramic", (0.94, 0.91, 0.86), roughness=0.16, coat=0.75)
    m_book = make_mat("Book", (0.82, 0.75, 0.65), roughness=0.65)
    add_box("Top", (1.26, 0.68, 0.038), (0, 0, 0.42), m_glass, bevel_w=0.014, segs=3, subdiv=1)
    add_box("Rim", (1.28, 0.70, 0.03), (0, 0, 0.395), m_walnut, bevel_w=0.01, segs=2, subdiv=1)
    add_box("Shelf", (1.08, 0.52, 0.03), (0, 0, 0.17), m_walnut, bevel_w=0.008, segs=2, subdiv=0)
    for lx in (-0.52, 0.52):
        for ly in (-0.24, 0.24):
            add_cyl(f"Leg_{lx}_{ly}", 0.02, 0.40, (lx, ly, 0.20), m_walnut, verts=14)
    add_box("Book", (0.26, 0.19, 0.03), (-0.24, -0.04, 0.455), m_book, rot=(0, 0, 0.25), bevel_w=0.004, segs=1, subdiv=0)
    add_cyl("Cup", 0.04, 0.085, (0.20, 0.04, 0.48), m_cer, verts=18, bevel_w=0.005)
    export_glb("coffee_table")

# 3. floor_lamp: 拉丝黄铜落地灯
def build_floor_lamp():
    reset()
    m_blk = make_mat("BaseBlk", (0.12, 0.11, 0.10), roughness=0.38, metallic=0.6)
    m_brass = make_mat("Brass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.92)
    m_shade = make_mat("Shade", (0.98, 0.92, 0.82), roughness=0.82, emission=(1.0, 0.74, 0.42), em_str=0.7)
    add_cyl("Base", 0.22, 0.04, (0, 0, 0.02), m_blk, verts=28, bevel_w=0.008)
    add_cyl("Pole", 0.015, 1.68, (0, 0, 0.86), m_brass, verts=14)
    bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=0.24, radius2=0.14, depth=0.28, location=(0, 0, 1.70))
    sh = bpy.context.active_object
    sh.name = "Shade"
    sh.data.materials.append(m_shade)
    bpy.ops.object.shade_smooth()
    export_glb("floor_lamp")

# 4. tv_console: 实木格栅电视柜
def build_tv_console():
    reset()
    m_walnut = make_mat("Walnut", (0.28, 0.16, 0.08), roughness=0.32, coat=0.35)
    m_blk = make_mat("MetalBlk", (0.09, 0.09, 0.10), roughness=0.35, metallic=0.75)
    add_box("Body", (2.15, 0.45, 0.38), (0, 0, 0.28), m_walnut, bevel_w=0.018, segs=2, subdiv=0)
    for gx in range(-9, 10):
        add_box(f"Grille_{gx}", (0.02, 0.018, 0.30), (gx * 0.105, -0.23, 0.28), m_walnut, bevel_w=0.002, segs=1, subdiv=0)
    for lx in (-0.90, 0.90):
        for ly in (-0.16, 0.16):
            add_cyl(f"Leg_{lx}_{ly}", 0.016, 0.12, (lx, ly, 0.06), m_blk, verts=12)
    export_glb("tv_console")

# 5. desk: 现代胡桃木+金属书桌/电竞桌（带显示器支架感与抽屉）
def build_desk():
    reset()
    m_walnut = make_mat("Walnut", (0.32, 0.19, 0.10), roughness=0.34, coat=0.3)
    m_blk = make_mat("MatteBlk", (0.11, 0.11, 0.13), roughness=0.35, metallic=0.72)
    m_brass = make_mat("Brass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.9)
    add_box("Top", (1.45, 0.72, 0.045), (0, 0, 0.74), m_walnut, bevel_w=0.012, segs=2, subdiv=0)
    add_box("Drawer", (0.42, 0.64, 0.30), (0.46, 0, 0.56), m_walnut, bevel_w=0.01, segs=2, subdiv=0)
    add_cyl("Handle", 0.01, 0.12, (0.46, -0.33, 0.58), m_brass, rot=(0, math.pi / 2, 0), verts=10)
    for lx in (-0.66, 0.66):
        for ly in (-0.30, 0.30):
            add_box(f"Leg_{lx}_{ly}", (0.036, 0.036, 0.72), (lx, ly, 0.36), m_blk, bevel_w=0.004, segs=1, subdiv=0)
    export_glb("desk")

# 6. gaming_chair: 高精人体工学电竞椅（包裹侧翼 + 颈枕腰靠 + 五星金属脚）
def build_gaming_chair():
    reset()
    m_dark = make_mat("LeatherDark", (0.14, 0.15, 0.18), roughness=0.42, coat=0.2)
    m_accent = make_mat("AccentOrange", (0.82, 0.34, 0.16), roughness=0.45, coat=0.15)
    m_metal = make_mat("Chrome", (0.72, 0.74, 0.78), roughness=0.2, metallic=0.9)
    add_cyl("Stem", 0.028, 0.36, (0, 0, 0.24), m_metal, verts=16)
    for i in range(5):
        a = (i / 5.0) * math.pi * 2
        add_box(f"Foot_{i}", (0.30, 0.04, 0.03), (math.cos(a) * 0.15, math.sin(a) * 0.15, 0.05), m_metal, rot=(0, 0, a), bevel_w=0.006, segs=1, subdiv=0)
    add_box("Seat", (0.54, 0.52, 0.11), (0, 0, 0.46), m_dark, bevel_w=0.035, segs=3, subdiv=1)
    add_box("Back", (0.50, 0.12, 0.76), (0, 0.22, 0.86), m_dark, rot=(0.12, 0, 0), bevel_w=0.04, segs=3, subdiv=1)
    add_box("HeadPillow", (0.28, 0.09, 0.16), (0, 0.18, 1.12), m_accent, rot=(0.12, 0, 0), bevel_w=0.03, segs=2, subdiv=1)
    add_box("Lumbar", (0.32, 0.08, 0.14), (0, 0.14, 0.62), m_accent, bevel_w=0.03, segs=2, subdiv=1)
    for ax in (-0.28, 0.28):
        add_box(f"Arm_{ax}", (0.06, 0.28, 0.04), (ax, 0.02, 0.64), m_dark, bevel_w=0.01, segs=2, subdiv=0)
        add_cyl(f"ArmPost_{ax}", 0.015, 0.18, (ax, 0.02, 0.54), m_metal, verts=10)
    export_glb("gaming_chair")

# 7. wardrobe2: 极简奶油+胡桃木双门大衣柜（长条黄铜拉手）
def build_wardrobe2():
    reset()
    m_cream = make_mat("CreamWood", (0.91, 0.87, 0.80), roughness=0.45, coat=0.2)
    m_walnut = make_mat("Walnut", (0.30, 0.18, 0.09), roughness=0.35, coat=0.3)
    m_brass = make_mat("Brass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.9)
    add_box("Carcass", (1.45, 0.58, 2.08), (0, 0, 1.08), m_walnut, bevel_w=0.015, segs=2, subdiv=0)
    for dx in (-0.355, 0.355):
        add_box(f"Door_{dx}", (0.69, 0.025, 2.00), (dx, -0.30, 1.08), m_cream, bevel_w=0.008, segs=2, subdiv=0)
    for hx in (-0.05, 0.05):
        add_cyl(f"Handle_{hx}", 0.01, 0.55, (hx, -0.325, 1.08), m_brass, verts=12)
    export_glb("wardrobe2")

# 8. dining_table: 实木圆角大餐桌
def build_dining_table():
    reset()
    m_oak = make_mat("OakWood", (0.58, 0.40, 0.24), roughness=0.36, coat=0.3)
    add_box("Top", (1.68, 0.92, 0.05), (0, 0, 0.74), m_oak, bevel_w=0.018, segs=3, subdiv=1)
    for lx in (-0.70, 0.70):
        for ly in (-0.36, 0.36):
            add_cyl(f"Leg_{lx}_{ly}", 0.032, 0.73, (lx, ly, 0.365), m_oak, verts=16)
    export_glb("dining_table")

# 9. fridge: 极简拉丝金属双门冰箱
def build_fridge():
    reset()
    m_steel = make_mat("BrushedSteel", (0.76, 0.78, 0.80), roughness=0.26, metallic=0.82, coat=0.25)
    m_dark = make_mat("DarkTrim", (0.15, 0.16, 0.18), roughness=0.4, metallic=0.5)
    add_box("Body", (0.82, 0.72, 1.84), (0, 0.02, 0.92), m_steel, bevel_w=0.025, segs=3, subdiv=0)
    add_box("TopDoor", (0.79, 0.04, 1.12), (0, -0.35, 1.24), m_steel, bevel_w=0.015, segs=2, subdiv=0)
    add_box("BotDoor", (0.79, 0.04, 0.64), (0, -0.35, 0.34), m_steel, bevel_w=0.015, segs=2, subdiv=0)
    add_box("Panel", (0.14, 0.01, 0.22), (0.20, -0.375, 1.42), m_dark, bevel_w=0.002, segs=1, subdiv=0)
    export_glb("fridge")

# 10. bookshelf: 胡桃木开放式多层书架（带彩色精装书摆件）
def build_bookshelf():
    reset()
    m_walnut = make_mat("Walnut", (0.32, 0.19, 0.10), roughness=0.36, coat=0.3)
    b_mats = [make_mat(f"B{i}", c, roughness=0.65) for i, c in enumerate([(0.76, 0.36, 0.22), (0.34, 0.48, 0.40), (0.86, 0.80, 0.70), (0.28, 0.38, 0.52)])]
    for sx in (-0.54, 0.54):
        add_box(f"Side_{sx}", (0.036, 0.34, 1.82), (sx, 0, 0.91), m_walnut, bevel_w=0.006, segs=1, subdiv=0)
    for i, sz in enumerate([0.08, 0.48, 0.88, 1.28, 1.68]):
        add_box(f"Shelf_{i}", (1.08, 0.34, 0.032), (0, 0, sz), m_walnut, bevel_w=0.005, segs=1, subdiv=0)
        if i < 4:
            for k in range(5):
                bh = 0.22 + (k % 3) * 0.035
                add_box(f"Book_{i}_{k}", (0.042, 0.20, bh), (-0.36 + k * 0.16 + (i % 2) * 0.06, -0.02, sz + 0.016 + bh / 2), b_mats[(i + k) % 4], bevel_w=0.003, segs=1, subdiv=0)
    export_glb("bookshelf")

if __name__ == "__main__":
    build_sofa_l()
    build_coffee_table()
    build_floor_lamp()
    build_tv_console()
    build_desk()
    build_gaming_chair()
    build_wardrobe2()
    build_dining_table()
    build_fridge()
    build_bookshelf()
    print("ALL 10 BATCH-2 HIGH-POLY FURNITURE GLBS EXPORTED!")
