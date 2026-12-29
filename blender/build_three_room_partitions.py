"""Build the fixed interior partitions for LAYOUTS.three.

The game owns perimeter walls, windows, floor finishes, lighting and collision.
This asset uses roomGroup's 12.4 x 8.4 local coordinates and is scaled with it.
"""
import bpy, bmesh, math
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/layouts'; OUT.mkdir(parents=True,exist_ok=True)
source=(ROOT/'src/index.html').read_text(encoding='utf8')
for signature in ('ref:[11,10]','r:[0,4.2,0,3.4]','r:[8.6,11,6.8,10]'):
    if signature not in source: raise RuntimeError('Layout changed: '+signature)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'; scene.unit_settings.scale_length=1
W,D,H=12.4,8.4,3.6
def X(x): return (x/11-.5)*W
def Y(z): return -(z/10-.5)*D
TX,TZ=.16*W/11,.16*D/10
walls=[
 (4.2,0,4.2,3.4,[]),(7.6,0,7.6,3.4,[]),
 (0,3.4,11,3.4,[(2.1,.9),(5.9,.9),(9.3,.9)]),
 (4.2,3.4,4.2,10,[(6.7,2.2)]),
 (4.2,4.6,11,4.6,[(6.4,1.6)]),
 (8.6,4.6,8.6,10,[(5.7,.8),(8.4,.9)]),
 (8.6,6.8,11,6.8,[]),
]
def lin(x):
    x=x/255
    return x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4
def mat(name,rgb,rough,metal=0,alpha=1):
    m=bpy.data.materials.new(name); m.diffuse_color=(*[lin(x) for x in rgb],alpha)
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=m.diffuse_color
    b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if alpha<1: b.inputs['Alpha'].default_value=alpha; m.surface_render_method='DITHERED'
    return m
materials={
 'shell_plaster':mat('shell_plaster',(231,224,213),.9),
 'shell_upper':mat('shell_upper',(221,216,207),.9,alpha=.055),
 'shell_trim':mat('shell_trim',(213,204,189),.65),
 'shell_wood':mat('shell_wood',(118,79,52),.53),
 'shell_door':mat('shell_door',(141,105,75),.57),
 'shell_brass':mat('shell_brass',(157,119,70),.32,.72),
 'shell_stone':mat('shell_stone',(139,133,123),.38),
}
parts={k:([],[]) for k in materials}
def box(mat,c,d,bevel=0):
    # Bevel in object space, then append to the material's mesh.
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts:
        for i in range(3): v.co[i]=v.co[i]*d[i]+c[i]
    if bevel:
        bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(bevel,min(d)*.24),
                        segments=2,affect='EDGES',profile=.5)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.verts.ensure_lookup_table(); bm.verts.index_update()
    vs,fs=parts[mat]; offset=len(vs)
    vs.extend(tuple(v.co) for v in bm.verts)
    fs.extend(tuple(offset+v.index for v in f.verts) for f in bm.faces)
    bm.free()
def planbox(mat,horiz,a,b,fixed,z,h,th,offset=0,bevel=0):
    if horiz: box(mat,((X(a)+X(b))/2,Y(fixed)-offset,z),(abs(X(b)-X(a)),th,h),bevel)
    else: box(mat,(X(fixed)+offset,(Y(a)+Y(b))/2,z),(th,abs(Y(b)-Y(a)),h),bevel)
def subtract(intervals,a,b):
    out=[]
    for p,q in intervals:
        if b<=p or a>=q: out.append((p,q)); continue
        if a>p: out.append((p,a))
        if b<q: out.append((b,q))
    return out

previous=[]
for x1,z1,x2,z2,doors in walls:
    horiz=z1==z2
    start,end=(x1,x2) if horiz else (z1,z2)
    fixed=z1 if horiz else x1
    thick=TZ if horiz else TX
    intervals=[(start,end)]
    for at,width in doors: intervals=subtract(intervals,at-width/2,at+width/2)
    # Trim junctions against earlier solid walls to avoid coplanar faces.
    for ph,pf,pa,pb in previous:
        if ph==horiz or not pa-1e-6<=fixed<=pb+1e-6: continue
        half=(TX/2/(W/11)) if horiz else (TZ/2/(D/10))
        intervals=subtract(intervals,pf-half,pf+half)
    for a,b in intervals:
        if b-a<.03: continue
        planbox('shell_plaster',horiz,a,b,fixed,.675,1.35,thick)
        planbox('shell_wood',horiz,a,b,fixed,1.3775,.055,thick+.05,bevel=.006)
        planbox('shell_upper',horiz,a,b,fixed,(1.405+H)/2,H-1.405,thick)
        for side in (-1,1):
            planbox('shell_trim',horiz,a+.012,b-.012,fixed,.067,.13,.035,
                    side*(thick/2+.019),.006)
            if b-a>1.6:
                count=max(1,round((b-a)/1.5)); span=(b-a)/count
                face=side*(thick/2+.012)
                for j in range(count):
                    l=a+j*span+.15; r=a+(j+1)*span-.15
                    if r-l<.35: continue
                    for z in (.27,1.12):
                        planbox('shell_trim',horiz,l,r,fixed,z,.028,.018,face)
                    for p in (l,r):
                        planbox('shell_trim',horiz,p-.012,p+.012,fixed,.695,.822,.018,face)
    # Only the solid spans below doors are used for junction trimming.
    previous.extend((horiz,fixed,a,b) for a,b in intervals)
    for at,width in doors:
        a,b=at-width/2,at+width/2
        planbox('shell_upper',horiz,a,b,fixed,(2.15+H)/2,H-2.15,thick)
        planbox('shell_stone',horiz,a,b,fixed,.014,.026,thick+.08,bevel=.003)
        if width>1.3: continue
        for side in (a,b):
            planbox('shell_wood',horiz,side-.035,side+.035,fixed,1.078,2.144,thick+.06,bevel=.008)
        planbox('shell_wood',horiz,a-.035,b+.035,fixed,2.17,.075,thick+.06,bevel=.008)
        # Door leaf lies against the adjoining wall, keeping the passage open.
        direction=-1 if at-start>end-at else 1
        leafw=width-.06; center=at+direction*(width/2+leafw/2+.045)
        lo,hi=center-leafw/2,center+leafw/2
        off=thick/2+.05
        planbox('shell_door',horiz,lo,hi,fixed,1.05,2.09,.045,off,.012)
        for edge in (lo+.05,hi-.05):
            planbox('shell_wood',horiz,edge-.012,edge+.012,fixed,1.05,1.94,.009,off+.026,.002)
        handle=center-direction*(leafw/2-.10)
        planbox('shell_brass',horiz,handle-.035,handle+.035,fixed,1.03,.14,.025,off+.033,.006)

objs=[]
for name,(verts,faces) in parts.items():
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    # World-space planar UVs keep plaster and wood textures sharp in Three.js.
    uv=me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        axis=max(range(3),key=lambda i:abs(poly.normal[i]))
        for li in poly.loop_indices:
            v=me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv=((v.x/2,v.y/2) if axis==2 else
                            (v.x/2,v.z/2) if axis==1 else (v.y/2,v.z/2))
    ob=bpy.data.objects.new(name,me); scene.collection.objects.link(ob); me.materials.append(materials[name]); objs.append(ob)
path=OUT/'three-room-partitions.glb'
bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_yup=True,
    export_texcoords=True,export_normals=True,export_animations=False,export_cameras=False,export_lights=False)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender/three-room-partitions.blend'))

# Review scene is added after export so it cannot affect the game asset.
def reviewbox(name,c,d,m):
    me=bpy.data.meshes.new(name)
    x,y,z=c; a,b,h=(v/2 for v in d)
    me.from_pydata([(x-a,y-b,z-h),(x+a,y-b,z-h),(x+a,y+b,z-h),(x-a,y+b,z-h),
                    (x-a,y-b,z+h),(x+a,y-b,z+h),(x+a,y+b,z+h),(x-a,y+b,z+h)],[],
                   [(0,3,2,1),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)])
    ob=bpy.data.objects.new(name,me); scene.collection.objects.link(ob); me.materials.append(m)
reviewbox('Review floor',(0,0,-.06),(W,D,.12),mat('review_oak',(159,119,78),.65))
for x in (-W/2,W/2): reviewbox('Review perimeter',(x,0,.675),(.16,D,1.35),materials['shell_plaster'])
reviewbox('Review rear',(0,D/2,.675),(W,.16,1.35),materials['shell_plaster'])
scene.render.engine='BLENDER_WORKBENCH'; scene.display.shading.light='STUDIO'
scene.display.shading.color_type='MATERIAL'; scene.display.shading.show_cavity=True
scene.display.shading.cavity_type='BOTH'; scene.display.shading.show_shadows=True
scene.world=bpy.data.worlds.new('Review world'); scene.world.color=(.22,.20,.17)
cam=bpy.data.objects.new('Review camera',bpy.data.cameras.new('Review camera')); scene.collection.objects.link(cam)
cam.location=(13,-19,19); cam.rotation_euler=(Vector((0,0,.7))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'; cam.data.ortho_scale=17.5; scene.camera=cam
scene.render.resolution_x=1400; scene.render.resolution_y=1000; scene.render.resolution_percentage=100
scene.render.filepath=str(ROOT/'blender/three-room-partitions-review.png')
bpy.ops.render.render(write_still=True)
print('PARTITIONS',path,path.stat().st_size)
