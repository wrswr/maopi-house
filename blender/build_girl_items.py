import bpy, os, math
from mathutils import Vector
OUT=os.path.expanduser('~/workspace/projects/maopi-house/assets/furniture')
TH=os.path.join(OUT,'thumbs'); os.makedirs(TH,exist_ok=True)

def mat(name,color,rough=.6,metal=0.0,alpha=1.0,emit=None):
    m=bpy.data.materials.new(name); m.use_nodes=True
    b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*(c**2.2 for c in color),1)
    b.inputs['Roughness'].default_value=rough
    b.inputs['Metallic'].default_value=metal
    if alpha<1:
        b.inputs['Alpha'].default_value=alpha
        m.surface_render_method='BLENDED'
    if emit:
        b.inputs['Emission Color'].default_value=(*emit,1)
        b.inputs['Emission Strength'].default_value=1.6
    return m
def finish(o,m,smooth=True):
    if m: o.data.materials.append(m)
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    return o
def box(name,loc,dims,m,rot=(0,0,0),bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; o.dimensions=dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel>0:
        mod=o.modifiers.new('b','BEVEL'); mod.width=bevel; mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return finish(o,m,False)
def cyl(name,loc,r,h,m,rot=(0,0,0),verts=16,r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts,radius1=r,radius2=r if r2 is None else r2,depth=h,location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; return finish(o,m)
def sph(name,loc,r,m,scale=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10,radius=r,location=loc)
    o=bpy.context.object; o.name=name; o.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(o,m)
def torus(name,loc,R,r,m,rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=32,minor_segments=8,location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; return finish(o,m)
def cone(name,loc,r,h,m,rot=(0,0,0)):
    return cyl(name,loc,r,h,m,rot,24,0.001)
def plane_wave(name,loc,w,h,m,amp=.03,freq=18,rot=(0,0,0)):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=16,y_subdivisions=10,size=1,location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; o.dimensions=(w,h,0)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for v in o.data.vertices: v.co.z=math.sin(v.co.x*freq)*amp*(0.4+abs(v.co.y))
    sol=o.modifiers.new('s','SOLIDIFY'); sol.thickness=.008
    bpy.ops.object.modifier_apply(modifier=sol.name)
    return finish(o,m)

PINK=mat('pink',(.96,.62,.72),.8); PINKD=mat('pinkd',(.9,.42,.58),.8)
CREAM=mat('cream',(.97,.92,.84),.85); WHITE=mat('white',(.98,.97,.95),.45)
WARM=mat('warmwhite',(.96,.9,.8),.55); WOODL=mat('woodl',(.82,.64,.44),.7)
RATTAN=mat('rattan',(.78,.6,.4),.85); GOLD=mat('gold',(.87,.66,.28),.3,.9)
SILVER=mat('silver',(.82,.84,.87),.22,.9); RED=mat('red',(.85,.25,.3),.5)
PURPLE=mat('purple',(.62,.45,.85),.75); LILAC=mat('lilac',(.82,.72,.94),.85)
TEAL=mat('teal',(.35,.72,.68),.6); YELLOW=mat('yellow',(.98,.82,.35),.6)
MIRROR=mat('mirror',(.82,.9,.96),.05,.85); GLASS=mat('glass',(.8,.92,.95),.08,0,.35)
BROWN=mat('brown',(.55,.4,.26),.8)

def hanging_chair():
    # C-stand: round base, curved pole segments, ring egg chair with cushion
    cyl('base',(0,.18,.03),.42,.06,WARM,verts=28)
    cyl('baseTrim',(0,.18,.065),.36,.015,GOLD,verts=28)
    pts=[(0,.42,.05),(0,.46,.7),(0,.42,1.35),(0,.26,1.82),(0,0,2.0)]
    for i in range(len(pts)-1):
        a,b=Vector(pts[i]),Vector(pts[i+1]); mid=(a+b)/2; d=b-a
        o=cyl('pole',tuple(mid),.028,d.length,WARM,verts=12)
        o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    sph('hook',(0,0,1.98),.035,GOLD)
    # ropes to ring top
    for x in (-.16,0,.16):
        a,b=Vector((0,0,1.96)),Vector((x,-.02,1.62))
        o=cyl('rope',tuple((a+b)/2),.008,(b-a).length,BROWN,verts=8)
        o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
    # main ring (vertical, facing -y) + inner weave rings
    torus('ring',(0,0,1.02),.58,.035,RATTAN,(math.pi/2,0,0))
    torus('ring2',(0,.1,1.02),.52,.02,RATTAN,(math.pi/2,0,0))
    for i in range(9):  # vertical weave cords across back half
        x=-.48+i*.12
        h=2*math.sqrt(max(.58**2-x*x,.01))*.92
        cyl('weave',(x,.09,1.02),.008,h,RATTAN,verts=6)
    for i in range(5):  # horizontal cords
        z=.62+i*.2; w=2*math.sqrt(max(.58**2-(z-1.02)**2,.01))*.95
        cyl('weaveH',(0,.1,z),.008,w,RATTAN,(0,math.pi/2,0),verts=6)
    # seat cushion + back pillow + throw
    cyl('seat',(0,-.02,.56),.42,.13,PINK,verts=28)
    sph('backPillow',(0,.16,.88),.34,PINKD,(1.15,.45,1.15))
    sph('sidePillow',(-.3,.02,.72),.17,CREAM,(1,.8,1))
    sph('sidePillow2',(.3,.02,.72),.17,LILAC,(1,.8,1))
    plane_wave('throw',(.28,-.3,.62),.34,.5,LILAC,.02,16,(.5,0,.2))

def vanity():
    # white vanity table, oval mirror, drawers, stool; top y=.78
    box('top',(0,0,.76),(1.24,.46,.05),WHITE,bevel=.012)
    box('apron',(0,.02,.68),(1.14,.38,.11),WARM,bevel=.01)
    for s in (-1,1):
        box('drawerBox',(s*.42,0,.42),(0.4,.4,.44),WHITE,bevel=.012)
        for i,z in enumerate((.56,.4,.24)):
            box('drawerFront',(s*.42,-.205,z),(.34,.015,.13),PINK if i==1 else WARM,bevel=.006)
            sph('knob',(s*.42,-.225,z),.02,GOLD)
        cyl('leg',(s*.56,.17,.1),.025,.2,GOLD,verts=10)
    box('kneeholeBack',(0,.18,.42),(.42,.03,.44),WARM)
    # mirror posts + oval mirror
    for s in (-1,1): cyl('post',(s*.34,.16,1.12),.018,.68,GOLD,verts=10)
    torus('mirrorFrame',(0,.16,1.22),.34,.028,GOLD,(math.pi/2,0,0))
    o=cyl('mirrorGlass',(0,.165,1.22),.325,.012,MIRROR,(math.pi/2,0,0),verts=36)
    o.scale=(1,1,1.25); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for i in range(7):  # vanity bulbs around mirror
        a=math.pi*(0.08+i*0.14)
        sph('bulb',(math.cos(a)*.37,.12,1.22+math.sin(a)*.43),.022,
            mat('bulb',(.99,.9,.7),.3,0,1,(1,.85,.55)))
    # stool in front (-y)
    cyl('stoolSeat',(0,-.52,.46),.24,.1,PINK,verts=24)
    cyl('stoolTrim',(0,-.52,.405),.2,.02,GOLD,verts=24)
    for a in (0.6,2.5,3.7,5.6):
        cyl('stoolLeg',(math.cos(a)*.15,-.52+math.sin(a)*.15,.2),.018,.4,GOLD,verts=8)

def cosmetics():
    # tray of makeup: perfume, lipstick, compact, brushes, cream jar (foot .44x.22)
    box('tray',(0,0,.015),(.46,.24,.03),GOLD,bevel=.008)
    # perfume bottles
    box('perfume',(-.15,-.03,.1),(.09,.06,.14),GLASS,bevel=.01)
    cyl('perfumeNeck',(-.15,-.03,.185),.016,.03,SILVER,verts=10)
    sph('perfumeCap',(-.15,-.03,.22),.028,PINKD)
    cyl('perfume2',(-.04,.05,.085),.035,.11,mat('rose',(.95,.55,.65),.25,0,.75),verts=16)
    cyl('cap2',(-.04,.05,.155),.02,.03,GOLD,verts=10)
    # lipsticks
    for i,(x,m) in enumerate([(.06,-.06),(.12,-.06)]):
        cyl('lipBase',(x,-.06,.06),.018,.07,GOLD,verts=12)
        cyl('lip',(x,-.06,.115),.013,.04,RED if i==0 else PINKD,verts=12)
    # powder compact open
    cyl('compact',(.17,.04,.045),.05,.025,PINK,verts=20)
    cyl('powder',(.17,.04,.06),.042,.008,CREAM,verts=20)
    o=cyl('compactLid',(.17,.095,.075),.05,.01,PINKD,(1.1,0,0),verts=20)
    # brush cup + brushes
    cyl('cup',(-.16,.06,.07),.04,.09,WHITE,verts=16)
    for i,dx in enumerate((-.02,0,.02)):
        cyl('brush',(-.16+dx,.06,.16),.007,.13,WOODL,(dx*4,dx*3,0),verts=8)
        cone('brushTip',(-.16+dx*1.6,.06,.245),.016,.05,PINKD,(dx*4,dx*3,0))
    # cream jar + nail polish
    cyl('jar',(.02,-.07,.05),.04,.05,WHITE,verts=16)
    cyl('jarLid',(.02,-.07,.082),.042,.015,PINK,verts=16)
    box('polish',(.19,-.07,.05),(.04,.04,.05),RED,bevel=.008)
    cyl('polishCap',(.19,-.07,.095),.013,.04,WARM,verts=10)

def clothes_rack():
    # garment rack: posts, top bar, cape + hat + dress + scarf; front -y
    for s in (-1,1):
        cyl('post',(s*.55,0,.82),.024,1.64,WARM,verts=12)
        sph('finial',(s*.55,0,1.67),.035,GOLD)
        box('foot',(s*.55,0,.025),(.07,.5,.05),WARM,bevel=.01)
        for fy in (-.2,.2): sph('caster',(s*.55,fy,.03),.032,GOLD)
    cyl('bar',(0,0,1.6),.02,1.14,GOLD,(0,math.pi/2,0),verts=12)
    cyl('lowBar',(0,0,.18),.014,1.1,WARM,(0,math.pi/2,0),verts=10)
    def hanger(x):
        torus('hook',(x,0,1.63),.035,.007,SILVER,(0,math.pi/2,0))
        cyl('hangerBar',(x,0,1.52),.009,.4,WOODL,(0,math.pi/2,0),verts=8)
    # cape (斗篷) left: wide wavy plane + collar + clasp
    hanger(-.34)
    plane_wave('cape',(-.34,-.02,1.02),.52,1.0,PURPLE,.035,14,(math.pi/2,0,0))
    torus('collar',(-.34,-.03,1.5),.11,.03,LILAC,(math.pi/2.4,0,0))
    sph('clasp',(-.34,-.09,1.44),.028,GOLD)
    # dress middle pink
    hanger(.02)
    plane_wave('dress',(.02,-.02,1.08),.4,.86,PINK,.03,16,(math.pi/2,0,0))
    box('dressTop',(.02,-.02,1.42),(.3,.03,.2),PINKD,bevel=.01)
    torus('belt',(.02,-.045,1.3),.14,.018,WHITE,(math.pi/2,0,0))
    # hat right hanging + scarf
    cyl('hatHook',(.42,0,1.56),.008,.1,SILVER,verts=8)
    cyl('hatBrim',(.42,-.02,1.42),.17,.015,YELLOW,verts=28)
    sph('hatTop',(.42,-.02,1.47),.1,YELLOW,(1,1,.75))
    torus('hatBand',(.42,-.02,1.435),.102,.016,PINKD)
    plane_wave('scarf',(.52,-.03,1.18),.13,.72,TEAL,.025,20,(math.pi/2,0,0))
    # shoes pair under rack
    for s in (-1,1):
        box('shoeSole',(-.2+s*.09,-.05,.025),(.11,.28,.035),WHITE,bevel=.012)
        sph('shoeUpper',(-.2+s*.09,-.1,.06),.055,PINKD,(.95,1.5,.7))

def shoe_cabinet():
    # rebuilt warm-white open shoe cabinet, 3 shelves with colorful shoes; front -y
    box('sideL',(-.46,0,.5),(.04,.34,1.0),WARM,bevel=.008)
    box('sideR',(.46,0,.5),(.04,.34,1.0),WARM,bevel=.008)
    box('top',(0,0,1.0),(.96,.36,.045),WHITE,bevel=.01)
    box('back',(0,.155,.5),(.88,.03,.96),CREAM)
    box('plinth',(0,0,.035),(.92,.34,.07),PINK,bevel=.008)
    shoe_cols=[PINKD,TEAL,YELLOW,PURPLE,RED,mat('mint',(.6,.88,.72),.6)]
    for i,z in enumerate((.1,.42,.74)):
        box('shelf',(0,0,z),(.88,.32,.03),WHITE,bevel=.006)
        for j in range(3):
            x=-.29+j*.29; m=shoe_cols[(i*3+j)%len(shoe_cols)]
            for s in (-1,1):
                box('sole',(x+s*.055,-.02,z+.035),(.09,.24,.03),WHITE,bevel=.01)
                sph('upper',(x+s*.055,-.07,z+.075),.048,m,(.9,1.6,.75))
                box('heel',(x+s*.055,.075,z+.03),(.07,.05,.05),m,bevel=.008)
    # top decor: small plant + key bowl
    cyl('pot',(-.3,0,1.09),.06,.11,PINK,verts=16)
    for a in range(6):
        sph('leaf',(-.3+math.cos(a)*.05,math.sin(a)*.05,1.2),.035,mat('leaf',(.4,.7,.4),.8),(1,1,1.4))
    cyl('bowl',(.28,0,1.05),.09,.045,GOLD,verts=20,r2=.06)
    torus('keys',(.28,0,1.085),.035,.008,SILVER)

ITEMS={'hanging_chair':hanging_chair,'vanity':vanity,'cosmetics':cosmetics,
'clothes_rack':clothes_rack,'shoe_cabinet':shoe_cabinet}

for cid,fn in ITEMS.items():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
    fn()
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH']
    mins=Vector((1e9,)*3); maxs=Vector((-1e9,)*3)
    for o in objs:
        for c in o.bound_box:
            w=o.matrix_world@Vector(c)
            mins=Vector(map(min,mins,w)); maxs=Vector(map(max,maxs,w))
    size=maxs-mins
    for o in objs:
        if len(o.data.polygons)>60:
            bpy.context.view_layer.objects.active=o
            mod=o.modifiers.new('dec','DECIMATE'); mod.ratio=0.45
            bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,cid+'.glb'),export_format='GLB')
    sc=bpy.context.scene
    sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.use_denoising=True
    sc.render.resolution_x=256; sc.render.resolution_y=256
    sc.render.filepath=os.path.join(TH,cid+'.png')
    center=(mins+maxs)/2; d=max(size)*1.45+0.35
    cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co)
    co.location=center+Vector((d*0.5,-d*0.9,d*0.45))
    co.rotation_euler=(center-co.location).to_track_quat('-Z','Y').to_euler()
    cam.lens=42; sc.camera=co
    sun=bpy.data.lights.new('s','SUN'); sun.energy=4.2
    so=bpy.data.objects.new('s',sun); sc.collection.objects.link(so)
    so.rotation_euler=(math.radians(50),0,math.radians(35))
    world=bpy.data.worlds.new('w'); world.use_nodes=True
    world.node_tree.nodes['Background'].inputs[0].default_value=(0.98,0.94,0.88,1)
    world.node_tree.nodes['Background'].inputs[1].default_value=0.85
    sc.world=world
    bpy.ops.render.render(write_still=True)
    print('ITEM',cid,'size',[round(v,2) for v in size],'glb',os.path.getsize(os.path.join(OUT,cid+'.glb')))
print('DONE',len(ITEMS))
