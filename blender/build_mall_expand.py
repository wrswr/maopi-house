import bpy, os, math, json
from mathutils import Vector
OUT=os.path.expanduser('~/workspace/projects/maopi-house/assets/furniture')
TH=os.path.join(OUT,'thumbs'); os.makedirs(TH,exist_ok=True)
MATS={}
def mat(name,color,rough=.65,metal=0.0,alpha=1.0,emit=None):
    if name in MATS: return MATS[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; m.diffuse_color=(*color,alpha)
    b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*(c**2.2 for c in color),1)
    b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if alpha<1:
        b.inputs['Alpha'].default_value=alpha; m.surface_render_method='BLENDED'
    if emit:
        b.inputs['Emission Color'].default_value=(*emit,1); b.inputs['Emission Strength'].default_value=1.4
    MATS[name]=m; return m
# no pure black: screens/tyres use slate/brown
C={
'cream':mat('cream',(.97,.92,.84),.85),'white':mat('white',(.98,.97,.94),.5),
'wood':mat('wood',(.62,.44,.28),.7),'woodl':mat('woodl',(.82,.64,.43),.7),
'pink':mat('pink',(.96,.66,.74),.8),'pinkd':mat('pinkd',(.9,.45,.6),.8),
'mint':mat('mint',(.62,.82,.7),.75),'sage':mat('sage',(.55,.68,.55),.8),
'blue':mat('blue',(.35,.55,.85),.6),'sky':mat('sky',(.65,.82,.95),.6),
'teal':mat('teal',(.2,.65,.62),.6),'orange':mat('orange',(.95,.55,.2),.55),
'red':mat('red',(.85,.3,.25),.55),'yellow':mat('yellow',(.98,.8,.3),.6),
'purple':mat('purple',(.58,.42,.85),.6),'lilac':mat('lilac',(.8,.7,.92),.8),
'grey':mat('grey',(.62,.64,.68),.6),'slate':mat('slate',(.3,.34,.42),.4),
'screen':mat('screen',(.16,.22,.32),.25,0,1,(.1,.18,.3)),
'gold':mat('gold',(.88,.68,.3),.3,.85),'silver':mat('silver',(.82,.84,.87),.25,.85),
'brown':mat('brown',(.48,.33,.2),.8),'green':mat('green',(.35,.65,.38),.7),
'glass':mat('glass',(.78,.9,.95),.1,0,.25),
'warmglow':mat('warmglow',(1,.85,.6),.4,0,1,(1,.75,.45)),
'neon':mat('neon',(.4,.85,.95),.35,0,1,(.2,.8,.9)),
'terra':mat('terra',(.8,.48,.33),.85),
}
def finish(o,m,smooth=True):
    o.data.materials.append(m)
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    return o
def box(loc,dims,m,rot=(0,0,0),bev=.008):
    bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot); o=bpy.context.object
    o.dimensions=dims; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bev>0:
        mod=o.modifiers.new('b','BEVEL'); mod.width=min(bev,min(dims)*.45); mod.segments=1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return finish(o,m,False)
def cyl(loc,r,h,m,rot=(0,0,0),verts=12,r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts,radius1=r,radius2=r if r2 is None else r2,depth=h,location=loc,rotation=rot)
    return finish(bpy.context.object,m)
def sph(loc,r,m,scale=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=7,radius=r,location=loc)
    o=bpy.context.object; o.scale=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(o,m)
def torus(loc,R,r,m,rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=18,minor_segments=6,location=loc,rotation=rot)
    return finish(bpy.context.object,m)
def cone(loc,r,h,m,rot=(0,0,0)): return cyl(loc,r,h,m,rot,18,.001)
B=lambda x,y,z,dx,dy,dz,c,**k: box((x,y,z),(dx,dy,dz),C[c],**k)
CY=lambda x,y,z,r,h,c,**k: cyl((x,y,z),r,h,C[c],**k)
S=lambda x,y,z,r,c,**k: sph((x,y,z),r,C[c],**k)
T=lambda x,y,z,R,r,c,rot=(0,0,0): torus((x,y,z),R,r,C[c],rot)
PI=math.pi

def robot_vacuum():
    CY(0,0,.05,.17,.09,'white',verts=24); CY(0,0,.1,.12,.02,'mint',verts=24)
    CY(.07,-.05,.115,.035,.03,'slate',verts=16); S(-.08,.06,.105,.018,'orange')
    B(0,-.165,.05,.16,.02,.04,'slate')
def air_purifier():
    B(0,0,.32,.36,.24,.64,'white',bev=.03); B(0,-.125,.38,.28,.015,.42,'sky')
    for i in range(4): B(0,-.135,.22+i*.1,.24,.008,.02,'grey')
    CY(0,-.13,.58,.03,.015,'teal',rot=(PI/2,0,0)); S(.1,-.135,.58,.012,'mint')
def floor_fan():
    CY(0,0,.03,.16,.05,'grey',verts=20); CY(0,0,.5,.025,.95,'silver')
    T(0,-.02,1.08,.24,.018,'white',(PI/2,0,0)); CY(0,-.03,1.08,.05,.06,'mint',rot=(PI/2,0,0))
    for i in range(3):
        a=i*2.1; S(math.cos(a)*.13,-.035,1.08+math.sin(a)*.13,.1,'sky',scale=(1,.25,.65))
def sideboard():
    B(0,0,.42,.95,.38,.72,'woodl',bev=.02); B(0,0,.8,.99,.42,.04,'wood')
    for x in (-.24,.24): B(x,-.2,.45,.4,.015,.55,'cream'); CY(x,-.22,.45,.018,.03,'gold',rot=(PI/2,0,0))
    for x in (-.42,.42):
        for y in (-.14,.14): CY(x,y,.04,.02,.08,'brown')
def nightstand():
    B(0,0,.26,.45,.36,.46,'cream',bev=.02); B(0,-.19,.36,.36,.015,.16,'pink')
    CY(0,-.21,.36,.02,.03,'gold',rot=(PI/2,0,0)); B(0,-.19,.16,.36,.015,.14,'white')
    for x in (-.18,.18):
        for y in (-.13,.13): CY(x,y,.025,.018,.05,'wood')
def pillow():
    B(0,0,.09,.62,.4,.17,'white',bev=.07); B(0,0,.1,.5,.3,.18,'sky',bev=.07)
def blanket():
    B(0,0,.07,.85,.6,.13,'pink',bev=.05); B(0,-.1,.145,.85,.34,.03,'cream',bev=.015)
    for x in (-.3,-.1,.1,.3): S(x,-.1,.17,.025,'pinkd',scale=(1,1,.5))
def humidifier():
    CY(0,0,.14,.13,.28,'white',verts=20,r2=.1); CY(0,0,.3,.07,.04,'mint',verts=20)
    CY(0,-.125,.16,.035,.02,'sky',rot=(PI/2,0,0))
    for i in range(3): S(.02*(i-1),0,.4+i*.09,.035,'sky',scale=(1,1,1.4))
def rice_cooker():
    CY(0,0,.14,.16,.26,'cream',verts=22); CY(0,0,.29,.15,.05,'pink',verts=22)
    T(0,0,.34,.07,.015,'brown'); B(0,-.155,.15,.14,.02,.09,'slate'); S(0,-.17,.15,.018,'orange')
def air_fryer():
    B(0,0,.19,.32,.34,.38,'mint',bev=.04); B(0,-.18,.2,.24,.02,.2,'slate')
    B(0,-.2,.13,.16,.03,.035,'silver'); CY(0,-.18,.34,.035,.02,'orange',rot=(PI/2,0,0))
def microwave():
    B(0,0,.19,.52,.36,.34,'white',bev=.02); B(-.07,-.19,.19,.34,.015,.26,'screen')
    B(.19,-.19,.19,.09,.015,.26,'cream')
    for i in range(3): CY(.19,-.2,.27-i*.08,.018,.015,'teal',rot=(PI/2,0,0))
def coffee_machine():
    B(0,.03,.24,.3,.34,.48,'slate',bev=.03); B(0,-.12,.42,.24,.12,.1,'silver')
    CY(0,-.14,.3,.035,.07,'brown'); CY(0,-.14,.09,.06,.1,'white',verts=18)
    CY(0,-.14,.13,.05,.015,'brown',verts=18); S(.09,-.15,.47,.015,'orange')
def knife_block():
    B(0,0,.13,.16,.22,.26,'wood',rot=(.18,0,0),bev=.015)
    for i,x in enumerate((-.05,0,.05)):
        B(x,-.02,.34,.018,.035,.17,'silver',rot=(.18,0,0)); B(x,.03,.44,.025,.04,.09,'brown' if i%2 else 'red',rot=(.18,0,0))
def spice_rack():
    B(0,0,.03,.42,.16,.03,'woodl')
    for i,x in enumerate((-.15,-.05,.05,.15)):
        CY(x,0,.11,.04,.13,'glass',verts=14); CY(x,0,.085,.034,.08,['red','orange','yellow','green'][i],verts=14)
        CY(x,0,.185,.042,.025,'wood',verts=14)
def storage_box():
    B(0,0,.17,.52,.38,.32,'sky',bev=.025); B(0,0,.35,.55,.41,.05,'white',bev=.02)
    B(0,-.2,.2,.2,.015,.07,'cream')
    for x in (-.27,.27): B(x,0,.3,.02,.16,.06,'blue')
def shelf_rack():
    for x in (-.3,.3):
        for y in (-.14,.14): CY(x,y,.55,.018,1.1,'silver')
    for i,z in enumerate((.08,.48,.88)):
        B(0,0,z,.68,.34,.035,'woodl')
    B(-.16,0,.62,.24,.26,.2,'mint',bev=.015); B(.17,0,.6,.2,.24,.16,'pink',bev=.015)
    CY(-.15,0,1.0,.07,.16,'terra',verts=16); S(-.15,0,1.13,.08,'green')
def hanger_set():
    for i in range(4):
        x=-.18+i*.12; T(x,0,.34,.035,.008,'silver')
        cyl((x,0,.27),.008,.07,C['silver'],verts=8)
        B(x-.07,0,.16,.17,.018,.025,['pink','mint','sky','yellow'][i],rot=(0,0,.5))
        B(x+.07,0,.16,.17,.018,.025,['pink','mint','sky','yellow'][i],rot=(0,0,-.5))
    B(0,0,.02,.55,.2,.03,'woodl')
def makeup_box():
    B(0,0,.09,.4,.26,.17,'pink',bev=.02); B(0,.1,.24,.4,.03,.2,'pinkd',rot=(-.25,0,0))
    for i,x in enumerate((-.13,-.04,.05,.14)):
        CY(x,-.03,.22,.025,.1,['red','purple','orange','teal'][i],verts=12); CY(x,-.03,.29,.028,.04,'gold',verts=12)
    CY(0,-.14,.09,.025,.02,'gold',rot=(PI/2,0,0))
def key_holder():
    B(0,0,.22,.42,.05,.44,'woodl',bev=.02); B(-.1,-.035,.3,.16,.012,.2,'sky')
    for i,x in enumerate((.02,.1,.18)):
        CY(x,-.05,.36,.012,.05,'gold',rot=(PI/2,0,0)); T(x,-.07,.28,.032,.007,'silver',(PI/2,0,0))
        B(x,-.07,.19,.035,.012,.09,['red','teal','orange'][i])
def shoe_rack():
    for x in (-.34,.34):
        for y in (-.13,.13): CY(x,y,.3,.016,.6,'wood')
    for z in (.06,.3,.54): B(0,0,z,.74,.32,.03,'cream')
    for i,(x,z,c) in enumerate([(-.18,.13,'pink'),(.15,.13,'sky'),(-.18,.37,'mint'),(.15,.61,'yellow')]):
        B(x-.06,0,z,.11,.26,.07,c,bev=.025); B(x+.06,0,z,.11,.26,.07,c,bev=.025)
def ceiling_lamp():
    CY(0,0,.06,.3,.1,'cream',verts=26,r2=.24); CY(0,0,.015,.26,.03,'warmglow',verts=26)
    T(0,0,.02,.27,.012,'gold')
def pendant_lamp():
    CY(0,0,.78,.008,.5,'brown',verts=8); cone((0,0,.42),.2,.26,C['terra'])
    S(0,0,.3,.055,'warmglow'); CY(0,0,1.04,.05,.04,'gold',verts=14)
def bedside_lamp():
    CY(0,0,.025,.09,.05,'gold',verts=18); CY(0,0,.16,.016,.24,'gold')
    cyl((0,0,.34),.13,.18,C['cream'],verts=22,r2=.1); CY(0,0,.26,.1,.015,'warmglow',verts=22)
def night_light():
    S(0,0,.11,.11,'warmglow',scale=(1,.85,1)); S(-.04,-.09,.13,.014,'slate'); S(.04,-.09,.13,.014,'slate')
    S(-.07,-.085,.09,.02,'pink',scale=(1,.4,.7)); S(.07,-.085,.09,.02,'pink',scale=(1,.4,.7))
    CY(0,0,.015,.08,.03,'woodl',verts=18)
def sensor_light():
    B(0,0,.07,.34,.07,.13,'white',bev=.02); B(0,-.04,.07,.28,.012,.07,'warmglow')
    S(.12,-.045,.07,.018,'orange')
def eye_lamp():
    CY(0,0,.025,.11,.05,'white',verts=20); CY(-.05,0,.3,.018,.55,'silver',rot=(0,.18,0))
    B(.06,0,.6,.34,.07,.06,'white',rot=(0,-.15,0),bev=.02); B(.06,-.01,.565,.3,.05,.015,'warmglow',rot=(0,-.15,0))
def sunset_lamp():
    CY(0,0,.025,.1,.05,'slate',verts=18); CY(0,0,.32,.016,.58,'slate')
    CY(0,-.02,.68,.14,.035,'orange',rot=(PI/2-.3,0,0),verts=24)
    CY(0,-.045,.68,.11,.02,'warmglow',rot=(PI/2-.3,0,0),verts=24)
def wall_lamp():
    B(0,.03,.3,.07,.05,.42,'gold'); CY(0,-.06,.38,.018,.16,'gold',rot=(PI/2,0,0))
    cyl((0,-.13,.42),.11,.16,C['cream'],verts=20,r2=.085); S(0,-.13,.35,.04,'warmglow')
def string_lights():
    for i in range(7):
        x=-.45+i*.15; z=.62-abs(i-3)*.045
        CY(x,0,z+.07,.005,.12,'brown',verts=6)
        S(x,0,z,.032,['warmglow','pink','sky','mint'][i%4])
    B(0,0,.78,.98,.02,.025,'brown')
def mirror_light():
    B(0,0,.36,.46,.035,.72,'sky',bev=.02); B(0,-.022,.36,.38,.012,.64,'glass')
    for i in range(5):
        z=.08+i*.14; S(-.26,-.03,z,.026,'warmglow'); S(.26,-.03,z,.026,'warmglow')
def wall_art():
    B(0,0,.34,.56,.035,.68,'wood',bev=.01); B(0,-.022,.34,.48,.012,.6,'cream')
    S(.1,-.032,.5,.09,'orange',scale=(1,.25,1))
    cone((-.12,-.03,.2),.17,.28,C['sage']); cone((.14,-.03,.16),.13,.2,C['mint'])
def flower_bouquet():
    CY(0,0,.14,.09,.28,'sky',verts=18,r2=.065)
    for i,(x,y,c) in enumerate([(-.09,0,'pink'),(.09,0,'red'),(0,-.07,'yellow'),(-.05,.06,'purple'),(.06,.06,'orange')]):
        CY(x/2,y/2,.36,.008,.22,'green',rot=(y*2,-x*2,0),verts=8)
        S(x,y,.5,.055,c); S(x,y,.53,.025,'yellow')
def dog_bed():
    CY(0,0,.09,.34,.17,'sage',verts=24); CY(0,0,.16,.27,.08,'cream',verts=24)
    S(0,-.3,.13,.05,'brown',scale=(1.4,.5,.8))
def pet_mat():
    B(0,0,.035,.72,.5,.06,'lilac',bev=.03); B(0,0,.07,.6,.38,.02,'cream',bev=.02)
    S(0,0,.09,.05,'pink',scale=(1.2,1,.4))
def auto_feeder():
    B(0,.04,.24,.3,.3,.48,'white',bev=.04); CY(0,.04,.5,.11,.08,'sky',verts=18,r2=.13)
    CY(0,-.2,.06,.13,.1,'mint',verts=20,r2=.1); CY(0,-.2,.105,.1,.02,'brown',verts=20)
    S(.09,-.12,.36,.015,'orange')
def litter_box():
    B(0,0,.14,.52,.38,.27,'mint',bev=.03); B(0,-.1,.2,.34,.2,.2,'cream',bev=.04)
    B(0,-.195,.16,.26,.015,.18,'slate',bev=.05)
def pet_toy():
    S(0,0,.11,.11,'red'); T(0,0,.11,.11,.014,'yellow'); T(0,0,.11,.11,.014,'sky',(PI/2,0,0))
    S(.14,.08,.05,.05,'teal')
def leash():
    T(0,0,.2,.17,.02,'orange',(PI/2,0,0)); B(0,-.02,.4,.16,.05,.07,'red',bev=.02)
    CY(.16,0,.05,.025,.1,'silver',verts=12); B(-.14,0,.04,.12,.06,.05,'teal',bev=.015)
def resistance_band():
    T(0,0,.06,.26,.028,'pink'); T(0,0,.06,.2,.024,'purple'); B(.3,0,.05,.14,.07,.05,'slate',bev=.015)
def massage_gun():
    B(0,0,.3,.09,.11,.3,'teal',bev=.03); CY(0,-.12,.42,.035,.16,'slate',rot=(PI/2,0,0))
    S(0,-.22,.42,.05,'grey'); B(0,.02,.12,.1,.12,.08,'mint',bev=.02); S(0,-.06,.34,.015,'orange')
def foam_roller():
    CY(0,0,.11,.11,.48,'blue',rot=(0,PI/2,0),verts=22)
    for x in (-.18,-.06,.06,.18): T(x,0,.11,.112,.012,'sky',(0,PI/2,0))
def badminton():
    T(0,0,.48,.17,.014,'silver',(PI/2,0,0)); CY(0,0,.2,.014,.3,'brown')
    B(0,0,.05,.035,.035,.12,'red',bev=.01)
    for i in range(-2,3): B(i*.06,-.005,.48,.006,.006,.3,'cream')
    for i in range(-2,3): B(0,-.005,.48+i*.06,.3,.006,.006,'cream')
    S(.24,0,.04,.035,'white'); cone((.24,0,.1),.045,.09,C['cream'])
def table_tennis():
    CY(0,0,.2,.14,.025,'red',rot=(PI/2,0,0),verts=24); CY(0,.018,.2,.14,.012,'woodl',rot=(PI/2,0,0),verts=24)
    B(0,0,.05,.045,.03,.14,'brown',bev=.01); S(.2,0,.03,.03,'orange')
def exercise_bike():
    CY(-.28,0,.26,.26,.05,'slate',rot=(PI/2,0,0),verts=26); CY(-.28,0,.26,.2,.06,'grey',rot=(PI/2,0,0),verts=26)
    B(.05,0,.12,.75,.08,.06,'teal'); CY(.22,0,.45,.025,.65,'silver',rot=(0,-.25,0))
    B(.3,0,.82,.34,.05,.045,'slate'); B(-.12,0,.78,.3,.16,.07,'brown',bev=.03)
    CY(-.12,0,.5,.022,.55,'silver',rot=(0,.15,0))
    for s in (-1,1): B(.02,s*.14,.28,.2,.05,.03,'orange')
def keyboard():
    B(0,0,.035,.46,.17,.05,'cream',bev=.015)
    for r in range(4):
        for i in range(10):
            B(-.19+i*.042,-.055+r*.037,.068,.034,.03,.018,['white','pink','mint','sky'][ (i+r)%4 ],bev=0)
    B(0,.065,.068,.2,.03,.018,'white',bev=.004)
def mouse():
    S(0,0,.035,.055,'purple',scale=(.85,1.35,.65)); B(0,-.045,.07,.012,.05,.012,'neon')
    T(0,0,.045,.075,.008,'neon')
def monitor():
    B(0,0,.42,.62,.035,.4,'slate',bev=.015); B(0,-.022,.42,.56,.012,.34,'screen')
    B(-.12,-.03,.46,.2,.008,.12,'neon'); B(.14,-.03,.36,.16,.008,.08,'purple')
    CY(0,.02,.14,.025,.24,'silver'); B(0,0,.02,.3,.2,.035,'slate',bev=.01)
def gaming_chair():
    B(0,.08,.78,.52,.13,.78,'purple',rot=(-.1,0,0),bev=.06); B(0,-.02,.42,.54,.5,.13,'lilac',bev=.05)
    B(0,.14,1.12,.34,.1,.18,'pink',bev=.05)
    for s in (-1,1): B(s*.32,-.02,.62,.07,.34,.05,'slate',bev=.02); CY(s*.32,.08,.48,.02,.24,'silver')
    CY(0,0,.22,.035,.34,'silver')
    for i in range(5):
        a=i*1.257; B(math.cos(a)*.2,math.sin(a)*.2,.05,.34,.05,.04,'slate',rot=(0,0,a)); S(math.cos(a)*.34,math.sin(a)*.34,.035,.035,'grey')
def speaker():
    B(0,0,.17,.2,.2,.34,'wood',bev=.02); CY(0,-.11,.22,.065,.03,'slate',rot=(PI/2,0,0),verts=20)
    CY(0,-.11,.09,.04,.03,'orange',rot=(PI/2,0,0),verts=18); T(0,-.125,.22,.07,.01,'gold',(PI/2,0,0))
def webcam():
    B(0,0,.16,.2,.07,.09,'slate',bev=.02); CY(0,-.045,.16,.032,.03,'screen',rot=(PI/2,0,0),verts=18)
    S(.06,-.045,.19,.01,'neon'); B(0,0,.06,.07,.07,.12,'grey'); B(0,0,.015,.16,.12,.03,'slate',bev=.01)
def headset_stand():
    CY(0,0,.025,.11,.05,'slate',verts=20); CY(0,0,.24,.018,.44,'silver')
    T(0,0,.48,.13,.018,'purple'); B(0,0,.02,.24,.16,.035,'slate',bev=.01)
    for s in (-1,1): CY(s*.13,0,.4,.055,.045,'purple',rot=(0,PI/2,0),verts=18)

ITEMS={
'robot_vacuum':robot_vacuum,'air_purifier':air_purifier,'floor_fan':floor_fan,'sideboard':sideboard,
'nightstand':nightstand,'pillow':pillow,'blanket':blanket,'humidifier':humidifier,
'rice_cooker':rice_cooker,'air_fryer':air_fryer,'microwave':microwave,'coffee_machine':coffee_machine,
'knife_block':knife_block,'spice_rack':spice_rack,'storage_box':storage_box,'shelf_rack':shelf_rack,
'hanger_set':hanger_set,'makeup_box':makeup_box,'key_holder':key_holder,'shoe_rack':shoe_rack,
'ceiling_lamp':ceiling_lamp,'pendant_lamp':pendant_lamp,'bedside_lamp':bedside_lamp,'night_light':night_light,
'sensor_light':sensor_light,'eye_lamp':eye_lamp,'sunset_lamp':sunset_lamp,'wall_lamp':wall_lamp,
'string_lights':string_lights,'mirror_light':mirror_light,'wall_art':wall_art,'flower_bouquet':flower_bouquet,
'dog_bed':dog_bed,'pet_mat':pet_mat,'auto_feeder':auto_feeder,'litter_box':litter_box,'pet_toy':pet_toy,'leash':leash,
'resistance_band':resistance_band,'massage_gun':massage_gun,'foam_roller':foam_roller,'badminton':badminton,
'table_tennis':table_tennis,'exercise_bike':exercise_bike,'keyboard':keyboard,'mouse':mouse,'monitor':monitor,
'gaming_chair':gaming_chair,'speaker':speaker,'webcam':webcam,'headset_stand':headset_stand}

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
    bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join()
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,cid+'.glb'),export_format='GLB')
    sc=bpy.context.scene
    sc.render.engine='BLENDER_WORKBENCH'
    sc.display.shading.light='STUDIO'; sc.display.shading.color_type='MATERIAL'
    sc.display.shading.show_cavity=True; sc.display.shading.cavity_type='BOTH'
    sc.display.shading.background_type='VIEWPORT'; sc.display.shading.background_color=(0.98,0.94,0.88)
    sc.render.film_transparent=True; sc.render.resolution_x=192; sc.render.resolution_y=192
    sc.render.filepath=os.path.join(TH,cid+'.png')
    center=(mins+maxs)/2; d=max(size)*1.55+0.3
    cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co)
    co.location=center+Vector((d*0.55,-d*0.9,d*0.5))
    co.rotation_euler=(center-co.location).to_track_quat('-Z','Y').to_euler()
    cam.lens=42; sc.camera=co
    sun=bpy.data.lights.new('s','SUN'); sun.energy=3.5
    so=bpy.data.objects.new('s',sun); sc.collection.objects.link(so)
    so.rotation_euler=(math.radians(50),0,math.radians(35))
    world=bpy.data.worlds.new('w'); world.use_nodes=True
    world.node_tree.nodes['Background'].inputs[0].default_value=(0.98,0.94,0.88,1)
    world.node_tree.nodes['Background'].inputs[1].default_value=0.9
    sc.world=world
    bpy.ops.render.render(write_still=True)
    print('ITEM',cid,'size',[round(v,2) for v in size],'glb',os.path.getsize(os.path.join(OUT,cid+'.glb')))
print('DONE',len(ITEMS))
