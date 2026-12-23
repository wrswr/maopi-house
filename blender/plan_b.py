"""One hall layout. Draw in plan coordinates (right, down), map to Blender XY."""
import bpy,sys,math
from pathlib import Path
from mathutils import Matrix,Vector
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from rebalance_rooms import retile
from interior_geometry import geometry
D=bpy.data;scene=bpy.context.scene
assert Path(D.filepath).stem=='apartment-architecture'
shell=D.collections['Apartment_Realistic'];finish=D.collections['Architectural details']
kit=geometry(finish);mat,mesh,box,path,lathe=kit

bpy.context.view_layer.update()
for ob in list(scene.objects):
    n=ob.name
    if n=='Apartment_Z_Up_Root' or n=='Living' or n.startswith(('Floor_Bedroom','Floor_Living')):continue
    D.objects.remove(ob,do_unlink=True)
glass=mat('Reeded partition',(.48,.59,.6),.34)
glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.34
glass.surface_render_method='DITHERED'
paint=D.materials['Mineral plaster'];oak=D.materials['M_Walnut_Cabinet'];white=D.materials['Eggshell trim']
metal=D.materials['M_Bronze_Metal'];stone=D.materials['M_Quartz']
gl=D.materials['M_Glass_Tint']

# Keep the oak color image in sRGB and use an independent Non-Color image
# datablock for bump. glTF does not preserve Blender's per-node color space.
_oak_bump_images={}
for material in D.materials:
    if not material.name.startswith('European oak') or not material.node_tree:continue
    nt=material.node_tree
    for tex in [n for n in nt.nodes if n.type=='TEX_IMAGE' and n.image]:
        bump_links=[link for link in list(nt.links) if link.from_node==tex and link.to_node.type=='BUMP']
        if not bump_links:continue
        source=tex.image
        if source.name not in _oak_bump_images:
            image=source.copy();image.name=source.name+' [Bump]';image.colorspace_settings.name='Non-Color'
            if image.filepath and not image.packed_file:image.pack()
            _oak_bump_images[source.name]=image
        bump_tex=nt.nodes.new('ShaderNodeTexImage')
        bump_tex.image=_oak_bump_images[source.name]
        bump_tex.extension=tex.extension;bump_tex.interpolation=tex.interpolation;bump_tex.projection=tex.projection
        bump_tex.location=(tex.location.x,tex.location.y-260)
        for link in [l for l in nt.links if l.to_node==tex and l.to_socket.name=='Vector']:
            nt.links.new(link.from_socket,bump_tex.inputs['Vector'])
        for link in bump_links:
            target=link.to_socket
            nt.links.remove(link)
            nt.links.new(bump_tex.outputs['Color'],target)
def block(n,x,y,z,w,d,h,m=paint,c=finish):
    return box(n,(-x,y,z),(w,d,h),m,.002,coll=c)
def wall(n,l,r,y,side=False):
    if r-l<.01:return
    def beam(name,c,z,d,h,m,sz,off=0,coll=finish):
        a,b=(y+off,c) if side else (c,y+off)
        return block(name,a,b,z,d if side else sz,sz if side else d,h,m,coll)
    beam(n,(l+r)/2,1.425,.16,2.85,paint,r-l,0,shell)
    if r-l<.21:return
    for s in [-1,1]:beam('Base trim',(l+r)/2,.052,.014,.094,white,r-l-.213,s*.092)
def door(n,l,r,y,x,side=False):
    wall('Bedroom_Front_Wall_Seg',l,x-.5,y,side);wall('Interior wall',x+.5,r,y,side)
    def part(name,u,v,z,w,d,h,m,c=finish):
        a,b=(y+v,x+u) if side else (x+u,y+v)
        block(name,a,b,z,d if side else w,w if side else d,h,m,c)
    part('Header',0,0,2.52,1,.16,.66,paint)
    for s in (-1,1):
        part(n+'_Jamb',s*.47,0,1.095,.06,.205,2.19,oak,shell)
        part('Lever',-.31,s*.072,1.04,.133,.025,.024,metal)
        part('Spindle',-.37,s*.046,1.04,.034,.06,.034,metal)
    part(n+'_Lintel',0,0,2.165,.875,.204,.05,oak,shell)
    part(n,0,0,1.07,.872,.056,2.13,oak,shell)
    part('Door bead',0,0,1.08,.75,.065,1.97,white)
def window(n,x,y,w,low=.76):
    high=2.49
    sill_height=.054
    for a,b in [(0,low-sill_height),(high,2.85)]:block('Window wall',x,y,(a+b)/2,w,.16,b-a)
    block(n+'_Window_Glass',x,y,(low+high)/2,w-.065,.012,high-low-.068,gl,shell)
    for a in (-1,0,1):block(n+'_Window_Frame',x+a*(w/2-.027),y,(low+high)/2,.05,.134,high-low-.102,metal,shell)
    for z in (low+.025,high-.025):block('Window rail',x,y,z,w,.146,.05,metal)
    # A recessed wall opening supports the sill without intersecting the frame.
    block('Sill',x,y,low-sill_height/2,w+.06,.31,sill_height,stone)
# Coordinates are wall centrelines. Outer faces follow the stepped outline.
def facade(y,l,r,c,w,n,low=.76):
    wall('Front_Wall',l,c-w/2,y);wall('Front_Wall',c+w/2,r,y)
    window(n,c,y,w,low)
facade(-6.10,-5.08,-1.36,-3.22,2.41,'Bedroom2')
facade(-4.71,-1.36,1.84,.16,1.72,'Galley',1.09)
facade(5.43,-5.08,-1.36,-3.22,2.48,'Bedroom1')
facade(5.43,1.68,4.88,3.28,2.22,'Bedroom3')
wall('Exterior_Left',-6.02,5.35,-5,True)
wall('Exterior_Right',.20,5.35,4.80,True)
wall('Master side',.20,5.35,-1.44,True)
wall('Small side',1.68,5.35,1.76,True)
wall('Kitchen side',-6.02,-2.63,-1.44,True)
wall('Kitchen return',-4.63,.20,1.76,True)
door('Bedroom_2_Door',-4.92,-1.36,-2.55,-1.99)
door('Bedroom_1_Door',-4.92,-1.36,.12,-1.99)
door('Wet_Bath_1_Door',-2.47,.04,-2.57,-1.05,True)
door('Bedroom_3_Door',1.68,4.72,1.60,4.07)
# Kitchen opening, sliding glass and rail.
wall('Galley end',-1.36,-.86,-2.55)
wall('Galley side',1.10,1.68,-2.55)
block('Galley transom',.12,-2.55,2.58,1.96,.16,.54,paint,shell)
for x in (-.83,.08):block('Slider stile',x,-2.55,1.15,.04,.06,2.3,metal)
block('Slider glass',-.375,-2.55,1.15,.865,.016,2.18,D.materials['Reeded partition'])
for z in (.035,2.27):block('Slider rail',-.375,-2.55,z,.873,.051,.05,metal)
# Right-hand entrance, opening inward toward the hall.
ex=3.02
wall('Entry wall',1.84,ex-.575,.12);wall('Entry wall',ex+.575,4.88,.12)
for sign in [-1,1]:block('Portal jamb',ex+sign*.55,.12,1.125,.05,.19,2.25,oak)
block('Portal lintel',ex,.12,2.275,1.15,.19,.05,oak)
block('Portal header',ex,.12,2.575,1.15,.16,.55)
# Enclosed balcony with glazing and a wide opening to the living room.
for x in (-1.44,1.76):
    if x>0:wall('Balcony reveal',5.51,7.39,x,True)
    block('Pocket',x,5.43,1.143,.388,.151,2.274,white)
block('Beam',.16,5.43,2.565,2.815,.154,.57)
facade(7.47,-1.52,1.84,.16,2.76,'Main_Living',.46)
facade(7.47,-3.79,-1.52,-2.655,1.92,'Family',.46)
wall('Balcony side',5.51,7.39,-3.71,True)
# The balcony extends in front of the master bedroom.

# Fixed bathroom wall finishes only.
dark=D.materials['Window seal']
tile=mat('Warm porcelain',(.44,.423,.392),.42)
for j in range(4):
    for k in range(5):
        # 2.5 mm joints along the back wall and 3.5 mm on the return wall.
        # Tile faces sit 4-7 mm clear of plaster and start above the base trim.
        block('Bath tile',-4.888+(j+.5)*.5675,-2.45,.381+k*.547,.565,.027,.542,tile)
        block('Wet tile',-4.902,-2.435+(j+.5)*.6275,.381+k*.547,.028,.624,.542,tile)
# Floor zones include half-wall allowances, with aligned edge joints.
zones=[('Bedroom_1',-5,-1.44,.12,5.43),('Bedroom_2',-5,-1.44,-6.1,-2.55),('Bedroom_3',1.76,4.80,1.6,5.43),('Living_Main',-1.44,1.76,-2.55,5.43),('Living_Family',1.76,4.80,.12,1.6),('Passage',-2.57,-1.44,-2.55,.12),('Galley',-1.44,1.76,-4.71,-2.55),('Bath',-5,-2.57,-2.55,.12),('Balcony',-3.71,1.76,5.43,7.47)]
for i,(n,a,b,c,d) in enumerate(zones):
    x=(a+b)/2;y=(c+d)/2;w=b-a;h=d-c
    if i<6:
        if i==5:
            src=D.objects['Floor_Living_Main'];ob=src.copy();ob.data=src.data.copy();ob.name='Floor_Passage';shell.objects.link(ob)
        else:ob=D.objects['Floor_'+n]
        retile(ob,-b,-a,c,d)
    else:
        cols=round(w/.6);rows=round(h/.6)
        for j in range(cols):
            for k in range(rows):
                block('Tile',a+(j+.5)*w/cols,c+(k+.5)*h/rows,-.08,w/cols-.003,h/rows-.003,.16,stone)
    block('Slab',x,y,-.21,w-.002,h-.002,.08,dark)
    block('Ceiling slab',x,y,2.93,w-.001,h-.001,.16,white)
    light=D.lights.new('Diffuse bounce','AREA');light.energy=11*w*h;light.size=min(w,h)*.78
    lamp=D.objects.new(light.name,light);scene.collection.objects.link(lamp);lamp.location=(-x,y,2.6)
    lamp.visible_glossy=False
bpy.context.view_layer.update()
for ob in list(scene.objects):
    if ob.parent is None:ob.matrix_world=Matrix.Rotation(math.pi,4,'Z')@ob.matrix_world
anchor=D.objects.new('Entry_anchor',None);shell.objects.link(anchor);anchor.location=(ex,-.12,0)
cam=scene.camera=D.objects['Living'];cam.location=(1.48,-.89,1.6)
cam.rotation_euler=(Vector((-.65,-3.5,1.28))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=21
scene.cycles.samples=12;scene.render.resolution_percentage=85
# Keep the assembly free of unused source assets and staging props.
for coll in list(D.collections):
    if coll not in (shell,finish) and not coll.all_objects:D.collections.remove(coll)
D.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'plan-b.blend'))
scene.render.filepath=str(out.parent/'docs'/'plan-b-living.png')
if __import__('os').getenv('PLAN_RENDER'):bpy.ops.render.render(write_still=True)
