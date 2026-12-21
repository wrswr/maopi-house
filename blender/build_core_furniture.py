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

def add_cyl(name, r, h, loc, mat, rot=(0, 0, 0), verts=24, bevel_w=0.0):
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
    bpy.ops.export_scene.gltf(
        filepath=fp,
        export_format='GLB',
        export_apply=True,
        export_materials='EXPORT',
        export_yup=True
    )
    print(f"EXPORTED {fid}.glb -> {os.path.getsize(fp)} bytes")

# 1. sofa: 意式奶油布艺三人沙发
def build_sofa():
    reset()
    m_cream = make_mat("CreamLinen", (0.89, 0.84, 0.76), roughness=0.86)
    m_walnut = make_mat("Walnut", (0.28, 0.16, 0.08), roughness=0.32, coat=0.35)
    m_terra = make_mat("Terra", (0.74, 0.35, 0.19), roughness=0.82)
    m_sage = make_mat("Sage", (0.36, 0.50, 0.40), roughness=0.84)
    add_box("Base", (2.3, 0.90, 0.22), (0, 0, 0.25), m_cream, bevel_w=0.04, segs=3, subdiv=1)
    add_box("Back", (2.3, 0.20, 0.58), (0, 0.35, 0.58), m_cream, bevel_w=0.05, segs=3, subdiv=1)
    for ax in (-1.06, 1.06):
        add_box(f"Arm_{ax}", (0.20, 0.88, 0.46), (ax, 0, 0.44), m_cream, bevel_w=0.05, segs=3, subdiv=1)
    for cx in (-0.68, 0, 0.68):
        add_box(f"Seat_{cx}", (0.66, 0.72, 0.17), (cx, -0.05, 0.43), m_cream, bevel_w=0.05, segs=3, subdiv=1)
        add_box(f"Cush_{cx}", (0.64, 0.17, 0.40), (cx, 0.20, 0.66), m_cream, rot=(0.15, 0, 0), bevel_w=0.05, segs=3, subdiv=1)
    for lx in (-0.98, 0.98):
        for ly in (-0.34, 0.34):
            add_cyl(f"Leg_{lx}_{ly}", 0.022, 0.16, (lx, ly, 0.08), m_walnut, verts=14)
    add_box("P1", (0.34, 0.12, 0.32), (-0.82, 0.04, 0.62), m_terra, rot=(0.2, 0.1, -0.35), bevel_w=0.04, segs=2, subdiv=1)
    add_box("P2", (0.32, 0.11, 0.30), (0.82, 0.03, 0.61), m_sage, rot=(0.18, -0.1, 0.3), bevel_w=0.04, segs=2, subdiv=1)
    export_glb("sofa")

# 2. table: 胡桃木 + 钢化玻璃圆润茶几
def build_table():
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
    export_glb("table")

# 3. tv: 纯超薄全面屏液晶电视（无多余电视柜，底座+支架+屏幕严丝合缝，专为摆在电视柜上设计）
def build_tv():
    reset()
    m_blk = make_mat("MetalBlk", (0.09, 0.09, 0.10), roughness=0.32, metallic=0.78)
    m_scr = make_mat("TVScr", (0.06, 0.09, 0.13), roughness=0.1, metallic=0.1, emission=(0.14, 0.22, 0.32), em_str=0.6)
    # 贴地底座 + 稳固立柱 + 超薄全面屏（三者重叠衔接，零缝隙）
    add_box("Base", (0.56, 0.22, 0.024), (0, 0, 0.012), m_blk, bevel_w=0.005, segs=2, subdiv=0)
    add_box("Neck", (0.14, 0.06, 0.16), (0, 0.02, 0.09), m_blk, bevel_w=0.005, segs=1, subdiv=0)
    add_box("Frame", (1.42, 0.04, 0.82), (0, 0.0, 0.54), m_blk, bevel_w=0.008, segs=2, subdiv=0)
    add_box("Screen", (1.37, 0.01, 0.77), (0, -0.022, 0.54), m_scr, bevel_w=0.0, segs=1, subdiv=0)
    export_glb("tv")

# 4. bed: 奶油软包双人床
def build_bed():
    reset()
    m_frame = make_mat("CreamBed", (0.86, 0.81, 0.74), roughness=0.85)
    m_quilt = make_mat("Quilt", (0.94, 0.92, 0.88), roughness=0.88)
    m_throw = make_mat("Throw", (0.72, 0.44, 0.28), roughness=0.84)
    m_walnut = make_mat("Walnut", (0.28, 0.16, 0.08), roughness=0.35, coat=0.3)
    add_box("BedBase", (1.92, 2.15, 0.28), (0, 0, 0.22), m_frame, bevel_w=0.04, segs=3, subdiv=1)
    add_box("Headboard", (1.96, 0.16, 1.05), (0, 1.02, 0.62), m_frame, bevel_w=0.05, segs=3, subdiv=1)
    add_box("Mattress", (1.82, 2.02, 0.22), (0, -0.02, 0.46), m_quilt, bevel_w=0.05, segs=3, subdiv=1)
    add_box("ThrowBlanket", (1.86, 0.62, 0.24), (0, -0.68, 0.47), m_throw, bevel_w=0.04, segs=3, subdiv=1)
    for px in (-0.44, 0.44):
        add_box(f"Pillow_{px}", (0.64, 0.36, 0.14), (px, 0.72, 0.62), m_quilt, rot=(0.18, 0, 0), bevel_w=0.04, segs=3, subdiv=1)
    for lx in (-0.85, 0.85):
        for ly in (-0.95, 0.95):
            add_cyl(f"Leg_{lx}_{ly}", 0.025, 0.10, (lx, ly, 0.05), m_walnut, verts=12)
    export_glb("bed")

# 5. lamp: 拉丝黄铜落地灯
def build_lamp():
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
    export_glb("lamp")

# 6. plant: 现代陶瓷盆栽绿植
def build_plant():
    reset()
    m_cer = make_mat("PotCeramic", (0.92, 0.89, 0.84), roughness=0.28, coat=0.45)
    m_soil = make_mat("Soil", (0.18, 0.13, 0.09), roughness=0.95)
    m_leaf = make_mat("Leaf", (0.16, 0.38, 0.20), roughness=0.42, coat=0.2)
    add_cyl("Pot", 0.20, 0.40, (0, 0, 0.20), m_cer, verts=24, bevel_w=0.014)
    add_cyl("Soil", 0.17, 0.04, (0, 0, 0.38), m_soil, verts=20)
    for i in range(10):
        ang = (i / 10.0) * math.pi * 2.0
        r_off = 0.22 + (i % 2) * 0.07
        z_off = 0.56 + (i % 3) * 0.15
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=0.18, location=(math.cos(ang) * r_off, math.sin(ang) * r_off, z_off))
        lf = bpy.context.active_object
        lf.name = f"Leaf_{i}"
        lf.scale = (1.2, 0.7, 0.16)
        lf.rotation_euler = (0.32, 0.18, ang)
        bpy.ops.object.transform_apply(scale=True)
        lf.data.materials.append(m_leaf)
        bpy.ops.object.shade_smooth()
    export_glb("plant")

if __name__ == "__main__":
    build_sofa()
    build_table()
    build_tv()
    build_bed()
    build_lamp()
    build_plant()
    print("ALL 6 CORE FURNITURE GLBS EXPORTED!")
