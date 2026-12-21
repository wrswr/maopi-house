import bpy
import math
import os

# 清空默认场景
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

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

def smooth_bevel(obj, bevel_w=0.03, segs=3, subdiv=1):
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

def add_box(name, size, loc, mat, rot=(0, 0, 0), bevel_w=0.03, segs=3, subdiv=1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    return smooth_bevel(obj, bevel_w, segs, subdiv)

def add_cyl(name, r, h, loc, mat, rot=(0, 0, 0), verts=32, bevel_w=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    if bevel_w > 0:
        smooth_bevel(obj, bevel_w, 2, 0)
    else:
        bpy.ops.object.shade_smooth()
    return obj

# PBR 材质库
m_cream = make_mat("CreamLinen", (0.88, 0.83, 0.75), roughness=0.86)
m_walnut = make_mat("WalnutWood", (0.28, 0.16, 0.08), roughness=0.32, coat=0.35)
m_terra = make_mat("TerracottaVelvet", (0.72, 0.34, 0.18), roughness=0.82)
m_sage = make_mat("SageVelvet", (0.35, 0.48, 0.38), roughness=0.84)
m_glass = make_mat("TemperedGlass", (0.82, 0.90, 0.89), roughness=0.06, metallic=0.05, transmission=0.72, alpha=0.52)
m_brass = make_mat("BrushedBrass", (0.82, 0.65, 0.32), roughness=0.22, metallic=0.92)
m_matte_blk = make_mat("MatteMetal", (0.09, 0.09, 0.10), roughness=0.35, metallic=0.75)
m_tv_scr = make_mat("TVScreen", (0.06, 0.09, 0.13), roughness=0.1, metallic=0.1, emission=(0.14, 0.22, 0.32), em_str=0.6)
m_ceramic = make_mat("WarmCeramic", (0.94, 0.91, 0.86), roughness=0.16, coat=0.75)
m_shade = make_mat("LampShade", (0.98, 0.92, 0.82), roughness=0.82, emission=(1.0, 0.72, 0.4), em_str=0.75)
m_leaf = make_mat("MonsteraLeaf", (0.16, 0.36, 0.19), roughness=0.42, coat=0.2)
m_book = make_mat("ArtBook", (0.82, 0.75, 0.65), roughness=0.65)

# 注意：Blender 为 Z-up，glTF 导出时自动转换为 Three.js Y-up (Blender X=X, Y=-Z, Z=Y)
# 1. 高精意式奶油三人沙发（位于 Three.js x=0.1, z=-1.78 -> Blender x=0.1, y=1.78）
sx, sy = 0.1, 1.78
add_box("SofaBase", (2.6, 0.96, 0.24), (sx, sy, 0.28), m_cream, bevel_w=0.05, segs=3, subdiv=1)
add_box("SofaBack", (2.6, 0.22, 0.64), (sx, sy + 0.37, 0.64), m_cream, bevel_w=0.06, segs=3, subdiv=1)
for ax in (-1.2, 1.2):
    add_box(f"SofaArm_{ax}", (0.22, 0.94, 0.50), (sx + ax, sy, 0.48), m_cream, bevel_w=0.06, segs=3, subdiv=1)
for cx in (-0.78, 0.0, 0.78):
    add_box(f"SofaSeat_{cx}", (0.76, 0.78, 0.19), (sx + cx, sy - 0.06, 0.47), m_cream, bevel_w=0.06, segs=4, subdiv=2)
    add_box(f"SofaCush_{cx}", (0.72, 0.19, 0.44), (sx + cx, sy + 0.22, 0.72), m_cream, rot=(0.16, 0, 0), bevel_w=0.06, segs=4, subdiv=2)
for lx in (-1.12, 1.12):
    for ly in (-0.36, 0.36):
        add_cyl(f"SofaLeg_{lx}_{ly}", 0.024, 0.18, (sx + lx, sy + ly, 0.09), m_walnut, verts=16)
# 柔软撞色抱枕（Subdiv 2）
add_box("Pillow1", (0.38, 0.14, 0.36), (sx - 0.92, sy + 0.04, 0.68), m_terra, rot=(0.22, 0.12, -0.35), bevel_w=0.05, segs=3, subdiv=2)
add_box("Pillow2", (0.36, 0.13, 0.34), (sx + 0.92, sy + 0.03, 0.67), m_sage, rot=(0.20, -0.10, 0.30), bevel_w=0.05, segs=3, subdiv=2)

# 2. 胡桃木 + 钢化玻璃圆润茶几（Three.js x=0.1, z=-0.35 -> Blender x=0.1, y=0.35）
tx, ty = 0.1, 0.35
add_box("TableGlassTop", (1.36, 0.74, 0.04), (tx, ty, 0.43), m_glass, bevel_w=0.015, segs=3, subdiv=1)
add_box("TableRim", (1.38, 0.76, 0.032), (tx, ty, 0.405), m_walnut, bevel_w=0.012, segs=2, subdiv=1)
add_box("TableShelf", (1.16, 0.56, 0.032), (tx, ty, 0.18), m_walnut, bevel_w=0.01, segs=2, subdiv=1)
for lx in (-0.56, 0.56):
    for ly in (-0.26, 0.26):
        add_cyl(f"TableLeg_{lx}_{ly}", 0.022, 0.41, (tx + lx, ty + ly, 0.205), m_walnut, verts=16)
# 茶几摆件：精装画册 + 陶瓷咖啡杯
add_box("CoffeeBook", (0.28, 0.21, 0.032), (tx - 0.26, ty - 0.04, 0.468), m_book, rot=(0, 0, 0.25), bevel_w=0.005, segs=2, subdiv=0)
add_cyl("CoffeeCup", 0.042, 0.09, (tx + 0.22, ty + 0.05, 0.495), m_ceramic, verts=24, bevel_w=0.006)

# 3. 悬浮实木格栅电视柜 + 75 寸全面屏电视（Three.js x=0.1, z=2.38 -> Blender x=0.1, y=-2.38）
tvx, tvy = 0.1, -2.38
add_box("TVConsole", (2.65, 0.46, 0.36), (tvx, tvy, 0.32), m_walnut, bevel_w=0.02, segs=3, subdiv=0)
for gx in range(-11, 12):
    add_box(f"TVGrille_{gx}", (0.022, 0.02, 0.28), (tvx + gx * 0.11, tvy + 0.235, 0.32), m_walnut, bevel_w=0.003, segs=1, subdiv=0)
add_box("TVFrame", (1.90, 0.045, 1.08), (tvx, tvy - 0.14, 1.32), m_matte_blk, bevel_w=0.008, segs=2, subdiv=0)
add_box("TVScreen", (1.84, 0.01, 1.02), (tvx, tvy - 0.115, 1.32), m_tv_scr, bevel_w=0.0, segs=1, subdiv=0)

# 4. 拉丝黄铜钓鱼落地灯（Three.js x=-1.65, z=-1.75 -> Blender x=-1.65, y=1.75）
lx, ly = -1.65, 1.75
add_cyl("LampBase", 0.23, 0.04, (lx, ly, 0.02), m_matte_blk, verts=32, bevel_w=0.008)
add_cyl("LampPole", 0.016, 1.74, (lx, ly, 0.89), m_brass, verts=16)
bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.25, radius2=0.14, depth=0.29, location=(lx, ly, 1.75))
shade = bpy.context.active_object
shade.name = "LampShade"
shade.data.materials.append(m_shade)
bpy.ops.object.shade_smooth()

# 5. 陶瓷花盆 + 龟背竹绿植（Three.js x=2.1, z=-2.0 -> Blender x=2.1, y=2.0）
px, py = 2.1, 2.0
add_cyl("PlantPot", 0.21, 0.42, (px, py, 0.21), m_ceramic, verts=28, bevel_w=0.015)
for i in range(10):
    ang = (i / 10.0) * math.pi * 2.0
    r_off = 0.24 + (i % 2) * 0.08
    z_off = 0.58 + (i % 3) * 0.17
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.19, location=(px + math.cos(ang) * r_off, py + math.sin(ang) * r_off, z_off))
    lf = bpy.context.active_object
    lf.name = f"Leaf_{i}"
    lf.scale = (1.25, 0.72, 0.18)
    lf.rotation_euler = (0.32, 0.18, ang)
    bpy.ops.object.transform_apply(scale=True)
    lf.data.materials.append(m_leaf)
    bpy.ops.object.shade_smooth()

out_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "demo", "realistic_furniture.glb"))
os.makedirs(os.path.dirname(out_path), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=out_path,
    export_format='GLB',
    export_apply=True,
    export_materials='EXPORT',
    export_yup=True
)
print("EXPORTED_GLB:", out_path, os.path.getsize(out_path), "bytes")
