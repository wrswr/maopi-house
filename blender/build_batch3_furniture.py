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

def smooth_bevel(obj, bevel_w=0.02, segs=2, subdiv=1):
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

def add_box(name, size, loc, mat, rot=(0, 0, 0), bevel_w=0.02, segs=2, subdiv=1):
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

# 1. sofa2: 奶油双人沙发
def build_sofa2():
    reset()
    m_c = make_mat("Cream", (0.89, 0.84, 0.76), roughness=0.86)
    m_w = make_mat("Walnut", (0.28, 0.16, 0.08), roughness=0.32, coat=0.35)
    m_p = make_mat("Pillow", (0.74, 0.36, 0.20), roughness=0.82)
    add_box("Base", (1.65, 0.88, 0.22), (0, 0, 0.24), m_c, bevel_w=0.04, subdiv=1)
    add_box("Back", (1.65, 0.20, 0.56), (0, 0.34, 0.56), m_c, bevel_w=0.04, subdiv=1)
    for ax in (-0.74, 0.74):
        add_box(f"Arm_{ax}", (0.18, 0.86, 0.44), (ax, 0, 0.43), m_c, bevel_w=0.04, subdiv=1)
    for cx in (-0.34, 0.34):
        add_box(f"Seat_{cx}", (0.64, 0.70, 0.16), (cx, -0.05, 0.42), m_c, bevel_w=0.05, subdiv=1)
        add_box(f"Cush_{cx}", (0.62, 0.16, 0.38), (cx, 0.19, 0.64), m_c, rot=(0.15, 0, 0), bevel_w=0.05, subdiv=1)
    add_box("Pillow", (0.32, 0.11, 0.30), (-0.48, 0.03, 0.58), m_p, rot=(0.2, 0.1, -0.3), bevel_w=0.04, subdiv=1)
    for lx in (-0.68, 0.68):
        for ly in (-0.32, 0.32):
            add_cyl(f"L_{lx}_{ly}", 0.022, 0.14, (lx, ly, 0.07), m_w, verts=12)
    export_glb("sofa2")

# 2. armchair: 现代圆润单人休闲椅
def build_armchair():
    reset()
    m_f = make_mat("Fabric", (0.82, 0.72, 0.60), roughness=0.85)
    m_w = make_mat("Walnut", (0.28, 0.16, 0.08), roughness=0.34, coat=0.3)
    add_box("Seat", (0.72, 0.70, 0.18), (0, 0, 0.42), m_f, bevel_w=0.05, subdiv=1)
    add_box("Back", (0.72, 0.18, 0.52), (0, 0.28, 0.72), m_f, rot=(0.14, 0, 0), bevel_w=0.05, subdiv=1)
    for ax in (-0.34, 0.34):
        add_box(f"Arm_{ax}", (0.12, 0.64, 0.32), (ax, 0.02, 0.54), m_f, bevel_w=0.04, subdiv=1)
    for lx in (-0.28, 0.28):
        for ly in (-0.26, 0.26):
            add_cyl(f"L_{lx}_{ly}", 0.022, 0.34, (lx, ly, 0.17), m_w, verts=12)
    export_glb("armchair")

# 3. dining_chair: 北欧实木餐椅
def build_dining_chair():
    reset()
    m_oak = make_mat("Oak", (0.58, 0.40, 0.24), roughness=0.36, coat=0.3)
    m_pad = make_mat("Pad", (0.90, 0.86, 0.78), roughness=0.85)
    add_box("Seat", (0.46, 0.44, 0.05), (0, 0, 0.45), m_oak, bevel_w=0.012, subdiv=0)
    add_box("Pad", (0.42, 0.40, 0.04), (0, 0, 0.49), m_pad, bevel_w=0.015, subdiv=1)
    add_box("BackBar", (0.44, 0.04, 0.20), (0, 0.21, 0.78), m_oak, rot=(0.1, 0, 0), bevel_w=0.01, subdiv=0)
    for lx in (-0.19, 0.19):
        add_cyl(f"FL_{lx}", 0.018, 0.44, (lx, -0.18, 0.22), m_oak, verts=12)
        add_cyl(f"BL_{lx}", 0.018, 0.86, (lx, 0.19, 0.43), m_oak, verts=12)
    export_glb("dining_chair")

# 4. rocking_chair: 实木摇椅
def build_rocking_chair():
    reset()
    m_w = make_mat("Walnut", (0.34, 0.20, 0.10), roughness=0.35, coat=0.3)
    m_c = make_mat("Cushion", (0.88, 0.82, 0.72), roughness=0.86)
    add_box("Seat", (0.60, 0.56, 0.10), (0, 0, 0.44), m_c, rot=(-0.08, 0, 0), bevel_w=0.03, subdiv=1)
    add_box("Back", (0.58, 0.10, 0.64), (0, 0.26, 0.78), m_c, rot=(0.22, 0, 0), bevel_w=0.03, subdiv=1)
    for sx in (-0.30, 0.30):
        add_box(f"Runner_{sx}", (0.04, 0.96, 0.045), (sx, 0, 0.03), m_w, bevel_w=0.01, subdiv=0)
        add_cyl(f"P1_{sx}", 0.018, 0.42, (sx, -0.22, 0.24), m_w, verts=12)
        add_cyl(f"P2_{sx}", 0.018, 0.44, (sx, 0.22, 0.25), m_w, verts=12)
        add_box(f"Arm_{sx}", (0.05, 0.56, 0.04), (sx, 0, 0.62), m_w, bevel_w=0.01, subdiv=0)
    export_glb("rocking_chair")

# 5. lounge_chair: 现代皮质躺椅
def build_lounge_chair():
    reset()
    m_l = make_mat("TanLeather", (0.64, 0.36, 0.18), roughness=0.38, coat=0.25)
    m_m = make_mat("BlackMetal", (0.12, 0.12, 0.14), roughness=0.32, metallic=0.8)
    add_box("Seat", (0.70, 0.72, 0.14), (0, -0.10, 0.36), m_l, rot=(-0.15, 0, 0), bevel_w=0.04, subdiv=1)
    add_box("Back", (0.68, 0.14, 0.72), (0, 0.32, 0.68), m_l, rot=(0.35, 0, 0), bevel_w=0.04, subdiv=1)
    add_box("Footrest", (0.66, 0.42, 0.12), (0, -0.68, 0.32), m_l, bevel_w=0.04, subdiv=1)
    for lx in (-0.30, 0.30):
        add_box(f"Frame_{lx}", (0.03, 0.90, 0.03), (lx, 0, 0.14), m_m, bevel_w=0.005, subdiv=0)
        add_cyl(f"FL_{lx}", 0.016, 0.28, (lx, -0.68, 0.14), m_m, verts=10)
    export_glb("lounge_chair")

# 6. bed_single: 奶油单人床
def build_bed_single():
    reset()
    m_f = make_mat("CreamBed", (0.86, 0.81, 0.74), roughness=0.85)
    m_q = make_mat("Quilt", (0.94, 0.92, 0.88), roughness=0.88)
    m_t = make_mat("Throw", (0.42, 0.56, 0.48), roughness=0.84)
    add_box("Base", (1.18, 2.05, 0.26), (0, 0, 0.20), m_f, bevel_w=0.035, subdiv=1)
    add_box("Head", (1.22, 0.14, 0.96), (0, 0.98, 0.56), m_f, bevel_w=0.04, subdiv=1)
    add_box("Matt", (1.10, 1.94, 0.20), (0, -0.02, 0.42), m_q, bevel_w=0.04, subdiv=1)
    add_box("Throw", (1.14, 0.56, 0.22), (0, -0.66, 0.43), m_t, bevel_w=0.035, subdiv=1)
    add_box("Pillow", (0.62, 0.34, 0.13), (0, 0.70, 0.57), m_q, rot=(0.16, 0, 0), bevel_w=0.04, subdiv=1)
    export_glb("bed_single")

# 7. nightstand: 胡桃木双抽床头柜
def build_nightstand():
    reset()
    m_w = make_mat("Walnut", (0.30, 0.18, 0.09), roughness=0.35, coat=0.3)
    m_b = make_mat("Brass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.9)
    add_box("Body", (0.52, 0.42, 0.46), (0, 0, 0.32), m_w, bevel_w=0.015, subdiv=0)
    for hz in (0.22, 0.42):
        add_cyl(f"H_{hz}", 0.012, 0.10, (0, -0.225, hz), m_b, rot=(0, math.pi / 2, 0), verts=10)
    for lx in (-0.21, 0.21):
        for ly in (-0.16, 0.16):
            add_cyl(f"L_{lx}_{ly}", 0.015, 0.10, (lx, ly, 0.05), m_w, verts=10)
    export_glb("nightstand")

# 8. shoe_cabinet: 奶油玄关鞋柜
def build_shoe_cabinet():
    reset()
    m_c = make_mat("Cream", (0.91, 0.87, 0.80), roughness=0.45, coat=0.2)
    m_w = make_mat("OakTop", (0.56, 0.38, 0.22), roughness=0.35, coat=0.3)
    m_b = make_mat("Brass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.9)
    add_box("Body", (1.15, 0.36, 0.92), (0, 0, 0.52), m_c, bevel_w=0.012, subdiv=0)
    add_box("Top", (1.18, 0.38, 0.035), (0, 0, 0.99), m_w, bevel_w=0.008, subdiv=0)
    for hx in (-0.25, 0.25):
        add_cyl(f"H_{hx}", 0.01, 0.18, (hx, -0.195, 0.64), m_b, verts=10)
    for lx in (-0.50, 0.50):
        add_cyl(f"L_{lx}", 0.016, 0.08, (lx, 0, 0.04), m_w, verts=10)
    export_glb("shoe_cabinet")

# 9. sideboard: 实木餐边柜
def build_sideboard():
    reset()
    m_w = make_mat("Walnut", (0.30, 0.18, 0.09), roughness=0.34, coat=0.3)
    m_b = make_mat("Brass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.9)
    add_box("Body", (1.55, 0.44, 0.72), (0, 0, 0.50), m_w, bevel_w=0.015, subdiv=0)
    for hx in (-0.42, 0, 0.42):
        add_cyl(f"H_{hx}", 0.01, 0.16, (hx, -0.235, 0.56), m_b, verts=10)
    for lx in (-0.68, 0.68):
        for ly in (-0.16, 0.16):
            add_cyl(f"L_{lx}_{ly}", 0.018, 0.16, (lx, ly, 0.08), m_w, verts=12)
    export_glb("sideboard")

# 10. drawer: 奶油五斗抽屉柜
def build_drawer():
    reset()
    m_c = make_mat("Cream", (0.91, 0.87, 0.80), roughness=0.45, coat=0.2)
    m_b = make_mat("Brass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.9)
    add_box("Body", (0.82, 0.46, 1.12), (0, 0, 0.62), m_c, bevel_w=0.014, subdiv=0)
    for hz in (0.24, 0.48, 0.72, 0.96):
        add_cyl(f"H_{hz}", 0.01, 0.14, (0, -0.245, hz), m_b, rot=(0, math.pi / 2, 0), verts=10)
    export_glb("drawer")

# 11. wardrobe: 实木矮柜
def build_wardrobe():
    reset()
    m_w = make_mat("Oak", (0.56, 0.38, 0.22), roughness=0.36, coat=0.3)
    m_b = make_mat("Brass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.9)
    add_box("Body", (1.10, 0.44, 0.68), (0, 0, 0.42), m_w, bevel_w=0.014, subdiv=0)
    for hx in (-0.06, 0.06):
        add_cyl(f"H_{hx}", 0.01, 0.22, (hx, -0.235, 0.44), m_b, verts=10)
    for lx in (-0.46, 0.46):
        for ly in (-0.16, 0.16):
            add_cyl(f"L_{lx}_{ly}", 0.018, 0.10, (lx, ly, 0.05), m_w, verts=10)
    export_glb("wardrobe")

# 12. round_table: 实木圆餐桌
def build_round_table():
    reset()
    m_w = make_mat("Walnut", (0.34, 0.20, 0.10), roughness=0.34, coat=0.32)
    add_cyl("Top", 0.62, 0.045, (0, 0, 0.74), m_w, verts=36, bevel_w=0.01)
    add_cyl("Pillar", 0.10, 0.70, (0, 0, 0.36), m_w, verts=24)
    add_cyl("Base", 0.34, 0.04, (0, 0, 0.02), m_w, verts=32, bevel_w=0.008)
    export_glb("round_table")

# 13. washer: 滚筒洗衣机
def build_washer():
    reset()
    m_w = make_mat("WhiteEnamel", (0.94, 0.94, 0.95), roughness=0.22, coat=0.5)
    m_g = make_mat("DrumGlass", (0.14, 0.18, 0.22), roughness=0.08, metallic=0.2, coat=0.8)
    m_c = make_mat("Chrome", (0.76, 0.78, 0.80), roughness=0.18, metallic=0.9)
    add_box("Body", (0.64, 0.62, 0.86), (0, 0, 0.43), m_w, bevel_w=0.018, subdiv=0)
    add_cyl("Rim", 0.21, 0.05, (0, -0.31, 0.42), m_c, rot=(math.pi / 2, 0, 0), verts=28)
    add_cyl("Glass", 0.17, 0.06, (0, -0.315, 0.42), m_g, rot=(math.pi / 2, 0, 0), verts=24)
    add_cyl("Dial", 0.032, 0.03, (0.16, -0.315, 0.76), m_c, rot=(math.pi / 2, 0, 0), verts=16)
    export_glb("washer")

# 14. stove: 现代厨房灶台
def build_stove():
    reset()
    m_c = make_mat("Cabinet", (0.88, 0.85, 0.80), roughness=0.4)
    m_t = make_mat("StoneTop", (0.22, 0.22, 0.24), roughness=0.24, coat=0.4)
    m_b = make_mat("Burner", (0.08, 0.08, 0.09), roughness=0.35, metallic=0.75)
    add_box("Base", (1.20, 0.62, 0.82), (0, 0, 0.41), m_c, bevel_w=0.012, subdiv=0)
    add_box("Counter", (1.24, 0.66, 0.045), (0, 0, 0.84), m_t, bevel_w=0.008, subdiv=0)
    for bx in (-0.28, 0.28):
        add_cyl(f"Burner_{bx}", 0.12, 0.025, (bx, 0, 0.875), m_b, verts=20)
    export_glb("stove")

# 15. aircon_floor: 圆柱立柜空调
def build_aircon_floor():
    reset()
    m_w = make_mat("PearlWhite", (0.94, 0.93, 0.91), roughness=0.22, coat=0.55)
    m_d = make_mat("VentDark", (0.14, 0.15, 0.18), roughness=0.35, metallic=0.5)
    add_cyl("Body", 0.22, 1.78, (0, 0, 0.89), m_w, verts=32, bevel_w=0.015)
    add_box("Vent", (0.16, 0.04, 0.86), (0, -0.21, 1.18), m_d, bevel_w=0.006, subdiv=0)
    export_glb("aircon_floor")

# 16. fridge_double: 旗舰拉丝对开双门冰箱
def build_fridge_double():
    reset()
    m_s = make_mat("DarkSteel", (0.36, 0.38, 0.42), roughness=0.26, metallic=0.84, coat=0.25)
    m_d = make_mat("Disp", (0.08, 0.10, 0.12), roughness=0.15, emission=(0.15, 0.45, 0.65), em_str=0.4)
    add_box("Body", (0.98, 0.74, 1.88), (0, 0.02, 0.94), m_s, bevel_w=0.022, subdiv=0)
    for dx in (-0.24, 0.24):
        add_box(f"Door_{dx}", (0.46, 0.04, 1.82), (dx, -0.36, 0.94), m_s, bevel_w=0.014, subdiv=0)
    add_box("Screen", (0.14, 0.01, 0.24), (0.24, -0.385, 1.32), m_d, bevel_w=0.002, subdiv=0)
    export_glb("fridge_double")

if __name__ == "__main__":
    for fn in [build_sofa2, build_armchair, build_dining_chair, build_rocking_chair, build_lounge_chair,
               build_bed_single, build_nightstand, build_shoe_cabinet, build_sideboard, build_drawer,
               build_wardrobe, build_round_table, build_washer, build_stove, build_aircon_floor, build_fridge_double]:
        fn()
    print("ALL 16 BATCH-3 HIGH-POLY FURNITURE GLBS EXPORTED!")
