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
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14,ring_count=10,radius=r,location=loc)
    o=bpy.context.object; o.name=name; o.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(o,m)
def torus(name,loc,R,r,m,rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=24,minor_segments=8,location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; return finish(o,m)
def cone(name,loc,r,h,m,rot=(0,0,0)):
    return cyl(name,loc,r,h,m,rot,24,0.001)
def plane_wave(name,loc,w,h,m,amp=.03,freq=18,rot=(0,0,0)):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=16,y_subdivisions=8,size=1,location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; o.dimensions=(w,h,0)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for v in o.data.vertices: v.co.z=math.sin(v.co.x*freq)*amp
    sol=o.modifiers.new('s','SOLIDIFY'); sol.thickness=.006
    bpy.ops.object.modifier_apply(modifier=sol.name)
    return finish(o,m)

# palette
PINK=mat('pink',(.96,.62,.72),.8); PINKD=mat('pinkd',(.9,.42,.58),.8)
CREAM=mat('cream',(.97,.92,.84),.85); WHITE=mat('white',(.98,.98,.97),.5)
WOOD=mat('wood',(.62,.44,.28),.7); WOODL=mat('woodl',(.8,.62,.42),.7)
GOLD=mat('gold',(.85,.65,.25),.3,.9); SILVER=mat('silver',(.8,.82,.85),.25,.9)
RED=mat('red',(.82,.22,.18),.55); BLUE=mat('blue',(.2,.42,.78),.55)
GREEN=mat('green',(.3,.62,.34),.7); GREEND=mat('greend',(.16,.42,.24),.7)
ORANGE=mat('orange',(.95,.52,.16),.55); PURPLE=mat('purple',(.5,.32,.78),.6)
BLACK=mat('black',(.08,.08,.1),.45); GREY=mat('grey',(.55,.57,.6),.6)
GLASS=mat('glass',(.75,.9,.95),.08,0,.16); WATER=mat('water',(.35,.7,.85),.15,0,.38)
BROWN=mat('brown',(.45,.3,.18),.8); YELLOW=mat('yellow',(.98,.8,.25),.6)
TEAL=mat('teal',(.15,.65,.62),.6); LILAC=mat('lilac',(.78,.68,.92),.8)

def wind_chime():
    cyl('top',(0,0,.52),.09,.025,WOOD)
    cyl('string',(0,0,.62),.004,.18,BROWN,verts=8)
    for i in range(6):
        a=i*math.pi/3; x,y=math.cos(a)*.065,math.sin(a)*.065
        cyl('tube',(x,y,.36),.011,.3-i%3*.05,SILVER,verts=12)
        sph('bead',(x,y,.5),.013,PINKD if i%2 else TEAL)
    cyl('clapper',(0,0,.34),.02,.05,WOOD)
    box('tag',(0,0,.14),(.07,.008,.16),PINK,bevel=.005)
    sph('heart',(0,-.008,.16),.02,RED,(1,.4,1.15))
def wall_sticker():
    # rainbow + clouds + stars, flat on wall (front -y), origin bottom center
    for i,(r,m) in enumerate([(.34,PINKD),(.28,ORANGE),(.22,YELLOW),(.16,GREEN),(.10,BLUE)]):
        torus('arc',(0,0,.34),r,.028,m,(math.pi/2,0,0))
    for x in (-.32,.32):
        sph('cloud',(x,-.01,.34),.09,WHITE,(1.3,.35,.75))
        sph('cloud2',(x+.07,-.01,.38),.06,WHITE,(1.2,.35,.8))
    for x,z in [(-.42,.66),(.42,.74),(-.2,.82),(.18,.86)]:
        cone('star',(x,-.01,z),.035,.02,YELLOW,(math.pi/2,0,0))
def mosquito_net():
    # canopy over bed: 4 posts + draped translucent panels + top frame
    for x in (-.85,.85):
        for y in (-.45,.45):
            cyl('post',(x,y,.95),.022,1.9,PINK,verts=12)
            sph('finial',(x,y,1.93),.035,PINKD)
    box('rail',(0,-.45,1.88),(1.74,.035,.035),WHITE)
    box('rail',(0,.45,1.88),(1.74,.035,.035),WHITE)
    box('rail',(-.85,0,1.88),(.035,.94,.035),WHITE)
    box('rail',(.85,0,1.88),(.035,.94,.035),WHITE)
    net=mat('net',(.97,.78,.86),.9,0,.5)
    plane_wave('drapeB',(0,.45,.95),1.7,1.8,net,.035,14,(math.pi/2,0,0))
    plane_wave('drapeL',(-.85,0,.95),.9,1.8,net,.03,16,(math.pi/2,0,math.pi/2))
    plane_wave('drapeR',(.85,0,.95),.9,1.8,net,.03,16,(math.pi/2,0,math.pi/2))
    plane_wave('top',(0,0,1.9),1.7,.92,net,.015,10,(0,0,0))
    for x in (-.85,.85):
        torus('tie',(x,-.45,.75),.045,.014,PINKD,(math.pi/2,0,0))
def hula_hoop():
    torus('hoop',(0,0,.46),.44,.022,ORANGE,(math.pi/2-.18,0,.12))
    for i in range(8):
        a=i*math.pi/4
        sph('stripe',(math.cos(a)*.44,math.sin(a)*.08, .46+math.sin(a)*.43),.026,WHITE if i%2 else BLUE)
def keychain():
    # built 2.5x, catalog scale .4
    torus('ring',(0,0,.34),.09,.014,SILVER)
    cyl('link',(0,0,.22),.012,.07,SILVER,verts=10)
    sph('bear',(0,0,.1),.085,PINK,(1,.62,1.05))
    for x in (-.065,.065): sph('ear',(x,0,.175),.032,PINK)
    sph('muzzle',(0,-.045,.075),.038,CREAM,(1,.55,.8))
    for x in (-.03,.03): sph('eye',(x,-.052,.125),.01,BLACK)
    sph('nose',(0,-.07,.085),.012,PINKD)
    box('tag',(.11,0,.16),(.07,.012,.1),TEAL,rot=(0,0,.3),bevel=.008)
def car_model():
    box('body',(0,0,.085),(.44,.19,.09),RED,bevel=.03)
    box('cabin',(-.02,0,.165),(.22,.17,.085),RED,bevel=.03)
    box('glass',(-.02,0,.17),(.2,.175,.06),GLASS,bevel=.025)
    box('spoiler',(-.21,0,.17),(.05,.2,.015),BLACK)
    box('stripe',(0,0,.133),(.45,.06,.012),WHITE)
    for x in (-.15,.15):
        for y in (-.095,.095):
            cyl('wheel',(x,y,.05),.05,.035,BLACK,(math.pi/2,0,0),20)
            cyl('hub',(x,y*1.02,.05),.024,.04,SILVER,(math.pi/2,0,0),16)
    for y in (-.06,.06): sph('light',(.225,y,.095),.018,YELLOW,(.5,1,1))
def fish_tank():
    box('base',(0,0,.03),(.62,.34,.06),BLACK,bevel=.01)
    box('water',(0,0,.24),(.56,.28,.34),WATER)
    # glass shell: 4 panes + top rim
    box('paneF',(0,-.155,.26),(.6,.012,.4),GLASS); box('paneB',(0,.155,.26),(.6,.012,.4),GLASS)
    box('paneL',(-.295,0,.26),(.012,.3,.4),GLASS); box('paneR',(.295,0,.26),(.012,.3,.4),GLASS)
    box('rim',(0,0,.475),(.63,.35,.03),BLACK,bevel=.008)
    box('gravel',(0,0,.075),(.54,.26,.03),mat('sand',(.85,.75,.55),.95))
    for i,(x,z,m) in enumerate([(-.16,.3,ORANGE),(.05,.36,RED),(.17,.26,YELLOW)]):
        sph('fish',(x,0,z),.035,m,(1.7,.45,.8))
        cone('tail',(x-.07,0,z),.028,.05,m,(0,-math.pi/2,0))
        sph('eye',(x+.045,-.016,z+.008),.006,BLACK)
    for x in (-.22,.22):
        for j in range(3):
            cone('weed',(x+j*.03-.03,.06,.16),.014,.2,GREEN if j%2 else GREEND,rot=(.12*(j-1),0,0))
    sph('castle',(-.05,.07,.13),.05,GREY,(1.2,.8,1.1))
    cyl('tower',(-.05,.07,.2),.025,.12,GREY,verts=12)
def pillow_doll():
    sph('body',(0,0,.24),.24,PINK,(1.05,.55,1.0))
    for x in (-.16,.16): sph('ear',(x,0,.45),.075,PINK)
    for x in (-.16,.16): sph('earin',(x,-.045,.45),.04,CREAM)
    sph('face',(0,-.1,.22),.15,CREAM,(1.05,.45,.9))
    for x in (-.07,.07): sph('eye',(x,-.16,.28),.018,BLACK)
    sph('nose',(0,-.17,.22),.02,PINKD,(1.2,.6,.8))
    for x in (-.13,.13): sph('cheek',(x,-.155,.2),.032,PINKD,(1,.35,.7))
    for x in (-.24,.24): sph('arm',(x,0,.16),.07,PINK,(.7,.6,1.2))
    torus('bow',(.14,-.06,.47),.045,.016,RED,(.4,0,.5))
def desk_calendar():
    box('stand',(0,.02,.09),(.3,.16,.02),WOOD,rot=(.5,0,0),bevel=.005)
    box('page',(0,-.015,.13),(.28,.012,.24),WHITE,rot=(-.28,0,0),bevel=.004)
    box('header',(0,-.052,.215),(.28,.014,.07),RED,rot=(-.28,0,0))
    for r in range(3):
        for c in range(5):
            box('day',(-.1+c*.05,-.045+r*.004,.15-r*.045),(.032,.006,.03),TEAL if (r+c)%3 else ORANGE,rot=(-.28,0,0))
    for x in (-.1,0,.1): torus('ring',(x,-.03,.255),.016,.004,SILVER,(0,math.pi/2,0))
def aroma():
    cyl('jar',(0,0,.055),.055,.11,mat('amber',(.55,.32,.12),.25),verts=20)
    cyl('wax',(0,0,.105),.048,.015,CREAM,verts=20)
    cyl('wick',(0,0,.12),.004,.02,BLACK,verts=8)
    sph('flame',(0,0,.145),.014,mat('flame',(1,.6,.15),.4,0,1,(1,.55,.1)),(.7,.7,1.5))
    cyl('lid',(.1,0,.012),.058,.024,WOODL,verts=20)
    for a in (0,2.1,4.2):
        cyl('reed',(math.cos(a)*.02,math.sin(a)*.02,.17),.0035,.16,BROWN,rot=(math.sin(a)*.25,math.cos(a)*.25,0),verts=8)
def succulent():
    cyl('pot',(0,0,.07),.085,.14,mat('terra',(.78,.45,.3),.85),verts=20,r2=.065)
    cyl('rim',(0,0,.145),.09,.03,mat('terra2',(.85,.52,.36),.85),verts=20)
    cyl('soil',(0,0,.155),.078,.012,BROWN,verts=20)
    for ring,(n,rr,tilt,sz) in enumerate([(9,.055,.75,.05),(7,.035,.45,.042),(5,.015,.18,.034)]):
        for i in range(n):
            a=i/n*math.pi*2+ring*.4
            sph('leaf',(math.cos(a)*rr,math.sin(a)*rr,.19+ring*.025),sz,GREEN if ring%2 else TEAL,(.55,.55,1.25))
    sph('bud',(0,0,.26),.026,PINK)
def headphones():
    torus('band',(0,0,.2),.17,.02,BLACK,(0,0,0))
    box('mask',(0,0,.02),(.42,.1,.08),BLACK)  # base stand hides lower band
    cyl('stand',(0,.03,.09),.016,.18,GREY,verts=12)
    box('base',(0,.03,.012),(.2,.14,.024),BLACK,bevel=.008)
    for x in (-.17,.17):
        cyl('cup',(x,0,.2),.075,.055,PURPLE,(0,math.pi/2,0),24)
        cyl('pad',(x*.92,0,.2),.058,.06,BLACK,(0,math.pi/2,0),24)
        torus('ring',(x*1.06,0,.2),.05,.008,mat('neon',(.2,.9,.95),.4,0,1,(0,.8,.9)),(0,math.pi/2,0))
def figure():
    cyl('base',(0,0,.015),.11,.03,BLACK,verts=24)
    for x in (-.045,.045):
        cyl('leg',(x,0,.13),.032,.2,BLUE,verts=14)
        box('shoe',(x,-.02,.035),(.06,.11,.035),RED,bevel=.01)
    box('torso',(0,0,.33),(.15,.09,.2),ORANGE,bevel=.03)
    box('belt',(0,0,.245),(.155,.095,.035),BLACK)
    sph('head',(0,0,.51),.075,mat('skin',(.96,.78,.62),.7))
    sph('hair',(0,.015,.545),.078,mat('hair',(.25,.16,.1),.8),(1,1,.82))
    for x in (-.028,.028): sph('eye',(x,-.068,.515),.008,BLACK)
    for s in (-1,1):
        cyl('arm',(s*.105,0,.36),.026,.17,ORANGE,rot=(0,s*.5,0),verts=12)
        sph('hand',(s*.15,0,.29),.03,mat('skin2',(.96,.78,.62),.7))
    box('sword',(.19,-.03,.42),(.018,.05,.34),SILVER,rot=(0,-.35,0))
    box('guard',(.155,-.03,.28),(.07,.06,.018),GOLD,rot=(0,-.35,0))
def trophy():
    cyl('base',(0,0,.025),.09,.05,BLACK,verts=20)
    cyl('stem',(0,0,.09),.028,.09,GOLD,verts=16)
    cyl('cup',(0,0,.24),.075,.17,GOLD,verts=24,r2=.045)
    torus('rim',(0,0,.325),.075,.012,GOLD)
    for s in (-1,1):
        torus('handle',(s*.085,0,.26),.045,.011,GOLD,(0,math.pi/2,0))
    sph('star',(0,-.062,.25),.028,RED,(1,.4,1))
def jump_rope():
    # coiled rope on floor + two handles
    for i,r in enumerate([.17,.135,.1]):
        torus('coil',(0,0,.025+i*.028),r,.016,TEAL if i%2 else BLUE)
    for s in (-1,1):
        cyl('handle',(s*.24,.1,.035),.026,.16,ORANGE,rot=(math.pi/2,0,s*.5),verts=14)
        cyl('cap',(s*.24,.17,.035),.028,.03,BLACK,rot=(math.pi/2,0,s*.5),verts=14)
def pet_bowl():
    cyl('bowl',(0,0,.045),.14,.09,PINKD,verts=24,r2=.1)
    cyl('food',(0,0,.085),.115,.02,BROWN,verts=24)
    for i in range(9):
        a=i*2.4; sph('kibble',(math.cos(a)*.07*(i%3)/2,math.sin(a)*.07*(i%3)/2,.1),.016,mat('kib',(.5,.34,.18),.9))
    sph('paw',(0,-.128,.05),.028,WHITE,(1.15,.35,.9))
    for x in (-.045,0,.045): sph('toe',(x,-.132,.085),.013,WHITE,(1,.35,1))
def cat_scratcher():
    box('base',(0,0,.025),(.42,.34,.05),WOODL,bevel=.01)
    cyl('post',(0,0,.38),.075,.68,mat('rope',(.78,.66,.45),.95),verts=20)
    for i in range(7):
        torus('wrap',(0,0,.1+i*.09),.077,.012,mat('rope2',(.68,.55,.36),.95))
    box('top',(0,0,.75),(.34,.3,.045),PINK,bevel=.015)
    sph('ball',(.16,-.12,.55),.04,RED)
    cyl('string',(.16,-.12,.66),.004,.16,BROWN,verts=8)
def poster():
    box('board',(0,0,.42),(.62,.025,.84),WHITE,bevel=.005)
    box('art',(0,-.016,.42),(.54,.008,.76),mat('posterbg',(.16,.2,.42),.8))
    sph('moon',(.14,-.025,.66),.09,YELLOW,(1,.25,1))
    sph('mooncut',(.19,-.028,.7),.075,mat('posterbg2',(.16,.2,.42),.8),(1,.25,1))
    for x,z in [(-.18,.7),(-.05,.58),(.2,.45),(-.16,.4),(.05,.78)]:
        cone('star',(x,-.025,z),.028,.012,WHITE,(math.pi/2,0,0))
    cone('mount',(-.12,-.02,.18),.2,.3,TEAL); cone('mount2',(.14,-.02,.14),.16,.22,GREEND)
    box('title',(0,-.025,.09),(.34,.01,.045),ORANGE)
def led_strip():
    # wall light bar with glowing strip, origin bottom
    box('bar',(0,0,.5),(.08,.035,1.0),BLACK,bevel=.01)
    box('glow',(0,-.022,.5),(.045,.012,.92),mat('led',(.65,.3,.95),.35,0,1,(.55,.2,1)))
    for i in range(6):
        sph('dot',(0,-.03,.12+i*.16),.014,mat('led2',(.3,.9,.95),.35,0,1,(0,.85,.9)),(1,.5,1))
    box('foot',(0,.03,.02),(.16,.14,.04),BLACK,bevel=.01)
def basketball():
    sph('ball',(0,0,.16),.16,ORANGE)
    torus('seam',(0,0,.16),.16,.006,BLACK)
    torus('seam2',(0,0,.16),.16,.006,BLACK,(math.pi/2,0,0))
    torus('seam3',(0,0,.16),.16,.006,BLACK,(0,math.pi/2,0))
    for s in (-1,1):
        torus('curve',(s*.09,0,.16),.132,.005,BLACK,(0,math.pi/2,0))
def tissue_box():
    box('box',(0,0,.07),(.3,.16,.14),TEAL,bevel=.015)
    box('lid',(0,0,.145),(.31,.17,.02),WOODL,bevel=.008)
    box('slot',(0,0,.157),(.16,.035,.006),BLACK)
    plane_wave('tissue',(0,0,.22),.15,.14,WHITE,.02,22,(.35,0,.15))
    sph('dot',(-.09,-.083,.07),.025,YELLOW,(1,.3,1))
    sph('dot2',(.02,-.083,.05),.018,PINK,(1,.3,1))
def slippers():
    for s in (-1,1):
        box('sole',(s*.09,0,.02),(.13,.3,.04),PINK,rot=(0,0,s*.08),bevel=.018)
        sph('upper',(s*.09,-.07,.055),.065,PINKD,(.95,1.25,.62))
        sph('bunny',(s*.09,-.13,.1),.035,WHITE)
        for e in (-1,1):
            sph('ear',(s*.09+e*.02,-.13,.16),.016,WHITE,(.7,.5,1.9))

ITEMS={'wind_chime':wind_chime,'wall_sticker':wall_sticker,'mosquito_net':mosquito_net,
'hula_hoop':hula_hoop,'keychain':keychain,'car_model':car_model,'fish_tank':fish_tank,
'pillow_doll':pillow_doll,'desk_calendar':desk_calendar,'aroma':aroma,'succulent':succulent,
'headphones':headphones,'figure':figure,'trophy':trophy,'jump_rope':jump_rope,
'pet_bowl':pet_bowl,'cat_scratcher':cat_scratcher,'poster':poster,'led_strip':led_strip,
'basketball':basketball,'tissue_box':tissue_box,'slippers':slippers}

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
            mod=o.modifiers.new('dec','DECIMATE'); mod.ratio=0.38
            bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,cid+'.glb'),export_format='GLB')
    # thumb render
    sc=bpy.context.scene
    sc.render.engine='CYCLES'; sc.cycles.samples=20; sc.cycles.use_denoising=True
    sc.render.resolution_x=256; sc.render.resolution_y=256
    sc.render.filepath=os.path.join(TH,cid+'.png')
    center=(mins+maxs)/2; d=max(size)*1.5+0.35
    cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co)
    co.location=center+Vector((d*0.55,-d*0.85,d*0.5))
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
