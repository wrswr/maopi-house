"""Original Spring Festival and Lantern Festival props for the H5 catalog.

Run with Blender 5.3 in background. Units are metres, front is -Y, floor is Z=0.
Exports core glTF 2.0 GLBs and workbench thumbnails. No external model assets.
"""
import bpy, math, json, os
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/furniture'
TH = ROOT / 'blender/festival-thumbs'
OUT.mkdir(parents=True, exist_ok=True)
TH.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
scene.render.engine = 'BLENDER_WORKBENCH'
scene.render.resolution_x = scene.render.resolution_y = 256
scene.render.resolution_percentage = 100
scene.display.shading.light = 'STUDIO'
scene.display.shading.studio_light = 'paint.sl'
scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.show_cavity = True
scene.display.shading.cavity_type = 'BOTH'
scene.display.shading.curvature_ridge_factor = 1.0
scene.display.shading.curvature_valley_factor = 1.0
scene.display.shading.show_shadows = True
scene.display.shading.show_specular_highlight = True
scene.display.shading.background_type = 'WORLD'
scene.world = bpy.data.worlds.new('Studio')
scene.world.color = (.23,.20,.17)
camera = bpy.data.objects.new('Thumbnail camera', bpy.data.cameras.new('Thumbnail camera'))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = 'ORTHO'

def linear(v):
    v /= 255
    return v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4

def material(name, rgb, rough, metal=0, emission=0):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*[linear(c) for c in rgb],1)
    m.use_nodes=True
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=m.diffuse_color
    b.inputs['Roughness'].default_value=rough
    b.inputs['Metallic'].default_value=metal
    if emission:
        b.inputs['Emission Color'].default_value=m.diffuse_color
        b.inputs['Emission Strength'].default_value=emission
    return m

M={
 'red':material('vermillion_paper',(181,40,35),.85),
 'silk':material('crimson_fabric',(148,27,35),.84),
 'gold':material('brushed_gold',(202,151,64),.34,.72),
 'wood':material('redwood_wood',(107,54,33),.52),
 'cream':material('rice_ceramic',(239,219,174),.43),
 'glow':material('amber_glow',(255,184,79),.48,0,.65),
 'jade':material('jade_ceramic',(51,119,89),.3),
 'leaf':material('leaf_green',(65,111,54),.78),
 'orange':material('tangerine_ceramic',(225,116,27),.38),
 'pink':material('plum_paper',(220,101,111),.76),
 'blue':material('ice_glass',(119,191,208),.26,.18),
 'ink':material('ink_wood',(61,37,31),.63),
 'white':material('rice_cotton',(240,231,204),.9),
}

class Builder:
    def __init__(self): self.parts={}
    def mesh(self, mat, verts, faces, smooth=False):
        v,f,s=self.parts.setdefault(mat,([],[],[])); n=len(v)
        v.extend(verts); f.extend(tuple(n+i for i in face) for face in faces)
        s.extend([smooth]*len(faces))
    def box(self,mat,c,d):
        x,y,z=c; a,b,h=[v/2 for v in d]
        self.mesh(mat,[(x-a,y-b,z-h),(x+a,y-b,z-h),(x+a,y+b,z-h),(x-a,y+b,z-h),
                       (x-a,y-b,z+h),(x+a,y-b,z+h),(x+a,y+b,z+h),(x-a,y+b,z+h)],
                  [(3,2,1,0),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)])
    def panel(self,mat,pts,y=0,th=.008):
        # Polygon in X/Z, front facing -Y. Points are ordered around the perimeter.
        n=len(pts); vs=[(x,y-th/2,z) for x,z in pts]+[(x,y+th/2,z) for x,z in pts]
        area=sum(pts[i][0]*pts[(i+1)%n][1]-pts[(i+1)%n][0]*pts[i][1] for i in range(n))
        front=tuple(range(n)) if area>0 else tuple(reversed(range(n)))
        back=tuple(i+n for i in reversed(front))
        sides=[(front[i],front[i]+n,front[(i+1)%n]+n,front[(i+1)%n]) for i in range(n)]
        self.mesh(mat,vs,[front,back]+sides)
    def lathe(self,mat,x,y,profile,seg=24,flutes=0):
        vs=[]; fs=[]
        for z,r in profile:
            for i in range(seg):
                a=2*math.pi*i/seg; rr=r*(1+flutes*math.cos(a*12))
                vs.append((x+rr*math.cos(a),y+rr*math.sin(a),z))
        for j in range(len(profile)-1):
            for i in range(seg):
                k=j*seg+i; q=j*seg+(i+1)%seg
                fs.append((k,q,q+seg,k+seg))
        fs.extend([tuple(reversed(range(seg))),tuple((len(profile)-1)*seg+i for i in range(seg))])
        self.mesh(mat,vs,fs,True)
    def ball(self,mat,c,r,seg=16,rings=8):
        seg=max(8,round(seg*.9)); rings=max(4,round(rings*.9))
        x,y,z=c; a,b,h=r; vs=[(x,y,z-h)]; fs=[]
        for j in range(1,rings):
            p=-math.pi/2+math.pi*j/rings
            for i in range(seg):
                t=2*math.pi*i/seg; vs.append((x+a*math.cos(p)*math.cos(t),y+b*math.cos(p)*math.sin(t),z+h*math.sin(p)))
        vs.append((x,y,z+h)); top=len(vs)-1
        for i in range(seg): fs.append((0,1+(i+1)%seg,1+i))
        for j in range(rings-2):
            for i in range(seg):
                k=1+j*seg+i; q=1+j*seg+(i+1)%seg; fs.append((k,q,q+seg,k+seg))
        for i in range(seg): fs.append((top,1+(rings-2)*seg+i,1+(rings-2)*seg+(i+1)%seg))
        self.mesh(mat,vs,fs,True)
    def tube(self,mat,points,r=.009,seg=6):
        points=list(points)
        for a,b in zip(points,points[1:]):
            a,b=Vector(a),Vector(b); d=b-a
            if d.length<1e-6: continue
            d.normalize(); u=d.cross(Vector((0,0,1)))
            if u.length<.01: u=d.cross(Vector((0,1,0)))
            u.normalize(); v=d.cross(u); vs=[]
            for c in (a,b):
                for i in range(seg):
                    t=2*math.pi*i/seg; vs.append(tuple(c+r*(u*math.cos(t)+v*math.sin(t))))
            fs=[(i,(i+1)%seg,(i+1)%seg+seg,i+seg) for i in range(seg)]
            fs.extend([tuple(reversed(range(seg))),tuple(range(seg,2*seg))]); self.mesh(mat,vs,fs,True)
    def ring(self,mat,c,r,th=.008,plane='xy',n=24):
        x,y,z=c; vs=[]; fs=[]; sides=6
        for i in range(n):
            t=2*math.pi*i/n
            for j in range(sides):
                p=2*math.pi*j/sides; a=(r+th*math.cos(p))*math.cos(t); b=(r+th*math.cos(p))*math.sin(t)
                vs.append((x+a,y+b,z+th*math.sin(p)) if plane=='xy' else (x+a,y-th*math.sin(p),z+b))
        for i in range(n):
            for j in range(sides):
                fs.append((i*sides+j,((i+1)%n)*sides+j,((i+1)%n)*sides+(j+1)%sides,i*sides+(j+1)%sides))
        self.mesh(mat,vs,fs,True)
    def flower(self,x,z,r,mat='pink',y=-.012,petals=5):
        for i in range(petals):
            t=2*math.pi*i/petals
            pts=[]
            for k in range(12):
                a=2*math.pi*k/12; u=r*(.51+.46*math.cos(a)); v=r*.27*math.sin(a)
                pts.append((x+u*math.cos(t)-v*math.sin(t),z+u*math.sin(t)+v*math.cos(t)))
            self.panel(mat,pts,y,.005)
        self.ball('gold',(x,y-.006,z),(r*.16,.009,r*.16),10,5)
    def emit(self):
        objs=[]
        for mat,(verts,faces,smooth) in self.parts.items():
            mesh=bpy.data.meshes.new(mat); mesh.from_pydata(verts,[],faces); mesh.update()
            for p,s in zip(mesh.polygons,smooth): p.use_smooth=s
            uv=mesh.uv_layers.new(name='UVMap')
            for poly in mesh.polygons:
                axis=max(range(3),key=lambda i:abs(poly.normal[i]))
                for li in poly.loop_indices:
                    v=mesh.vertices[mesh.loops[li].vertex_index].co
                    uv.data[li].uv=((v.x,v.y) if axis==2 else (v.x,v.z) if axis==1 else (v.y,v.z))
            obj=bpy.data.objects.new('Festival '+mat,mesh); scene.collection.objects.link(obj)
            obj.data.materials.append(M[mat]); objs.append(obj)
        return objs

def tassel(b,x,y,z,l=.18):
    b.ball('gold',(x,y,z),(.027,.027,.027),12,6)
    b.lathe('silk',x,y,[(z-l,.041),(z-l*.7,.035),(z-.045,.018)],12)
    b.ring('gold',(x,y,z-.045),.02,.005,n=12)

def plaque(b,style,idx):
    if style=='couplet':
        lines=(('春回大地','福满人间'),('家和万事兴','岁丰五谷登'))[idx%2]
        for side,x in enumerate((-.44,.44)):
            b.box('red',(x,0,.62),(.19,.018,1.24))
            for j,ch in enumerate(lines[side]): glyph(b,ch,x,1.1-j*(.95/(len(lines[side])-1)),.14,-.014)
        b.box('red',(0,0,1.19),(.65,.018,.16)); glyph(b,'迎春' if idx==0 else '万象更新',0,1.19,.13,-.014)
    elif style=='fu':
        b.panel('red',[(0,.02),(.39,.41),(0,.8),(-.39,.41)])
        b.ring('gold',(0,-.014,.41),.24,.006,'xz')
        glyph(b,'福',0,.41,.36,-.025)
        if idx%2:
            for x,z in ((0,.73),(0,.09),(-.32,.41),(.32,.41)):
                b.flower(x,z,.045,'gold',-.02)
    elif style=='banner':
        b.panel('silk',[(-.23,.12),(0,0),(.23,.12),(.23,.82),(-.23,.82)])
        b.tube('wood',[(-.3,0,.83),(.3,0,.83)],.022)
        glyph(b,('吉祥','如意','纳福','团圆')[idx%4],0,.49,.18,-.02)
        tassel(b,0,0,.04,.12)
    elif style=='window':
        b.ring('red',(0,0,.4),.36,.016,'xz',32)
        b.ring('red',(0,0,.4),.30,.007,'xz',28)
        if idx==6:
            for i in range(5):
                t=2*math.pi*i/5; b.flower(.17*math.cos(t),.4+.17*math.sin(t),.105,'red',-.012)
        elif idx==7:
            fish(b,-.09,.49,.31,'red',-.01); fish(b,.09,.30,-.31,'red',-.01)
        elif idx==8:
            glyph(b,'春',0,.4,.39,-.018)
        elif idx==9:
            for j in range(7):
                t=math.pi*(j/6); x=.22*math.cos(t); z=.29+.20*math.sin(t)
                b.flower(x,z,.085,'red',-.014,5)
            b.tube('red',[(-.25,0,.26),(0,0,.19),(.25,0,.26)],.012)
        elif idx==10:
            fish(b,0,.4,.52,'red',-.01)
            for j in range(3): b.tube('red',[(-.2+j*.14,0,.21),(-.16+j*.14,0,.16)],.009)
        else: glyph(b,'福',0,.4,.41,-.018)
    elif style=='door':
        for x in (-.23,.23):
            b.panel('red',[(x-.19,.03),(x+.19,.03),(x+.19,.72),(x,.82),(x-.19,.72)])
            b.ring('gold',(x,-.012,.52),.12,.008,'xz',16)
            glyph(b,'吉' if x<0 else '祥',x,.52,.14,-.023)
            for z in (.14,.19): b.box('gold',(x,-.014,z),(.24,.009,.009))
    else:
        b.box('red',(0,0,.37),(.82,.018,.66))
        b.box('gold',(0,-.013,.37),(.76,.009,.60))
        b.box('red',(0,-.021,.37),(.73,.009,.57))
        b.flower(-.23,.5,.13,'pink',-.03)
        glyph(b,('年年有余','花开富贵','阖家欢乐')[idx%3],.08,.34,.15,-.035)

FONT=bpy.data.fonts.load('C:/Windows/Fonts/simhei.ttf')
GLYPHS={}
def glyph(b,word,x,z,size,y):
    if word not in GLYPHS:
        cu=bpy.data.curves.new('Lettering','FONT'); cu.body=word; cu.font=FONT; cu.size=1; cu.resolution_u=2
        ob=bpy.data.objects.new('Lettering',cu); scene.collection.objects.link(ob)
        bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); ev=ob.evaluated_get(dg); me=ev.to_mesh()
        vs=[tuple(v.co) for v in me.vertices]; fs=[tuple(p.vertices) for p in me.polygons]
        ev.to_mesh_clear(); bpy.data.objects.remove(ob,do_unlink=True); bpy.data.curves.remove(cu)
        if not vs: return
        lo=[min(v[i] for v in vs) for i in range(2)]; hi=[max(v[i] for v in vs) for i in range(2)]
        GLYPHS[word]=(vs,fs,lo,hi)
    vs,fs,lo,hi=GLYPHS[word]; scale=min(size/max(hi[0]-lo[0],.01),size/max(hi[1]-lo[1],.01))
    b.mesh('gold',[(x+(v[0]-(lo[0]+hi[0])/2)*scale,y-v[2]*scale,z+(v[1]-(lo[1]+hi[1])/2)*scale) for v in vs],fs)

def fish(b,x,z,w,mat,y):
    b.panel(mat,[(x-w*.35,z),(x-w*.12,z+w*.17),(x+w*.2,z+w*.13),(x+w*.34,z),
                 (x+w*.2,z-w*.13),(x-w*.12,z-w*.17)],y)
    b.panel(mat,[(x-w*.32,z),(x-w*.54,z+w*.18),(x-w*.51,z),(x-w*.54,z-w*.18)],y)
    b.ball('gold',(x+w*.2,y-.006,z+w*.04),(.014,.008,.014),10,5)

def lantern(b,kind,i):
    r=.23+(i%3)*.025; h=.42+(i%4)*.045; z=.26
    color=('red','red','orange','pink','orange','cream','blue','pink','red','red','orange','red','jade','blue')[i%14]
    b.tube('gold',[(0,0,z+h+.1),(0,0,z+h+.24)],.009)
    b.ring('gold',(0,0,z+h+.26),.045,.008,'xz',16)
    if kind=='hex':
        b.lathe(color,0,0,[(z,r*.64),(z+.045,r),(z+h-.045,r),(z+h,r*.64)],6)
        for j in range(6):
            t=2*math.pi*j/6; b.tube('gold',[(r*.64*math.cos(t),r*.64*math.sin(t),z),(r*math.cos(t),r*math.sin(t),z+.045),
                                          (r*math.cos(t),r*math.sin(t),z+h-.045),(r*.64*math.cos(t),r*.64*math.sin(t),z+h)],.009)
    elif kind=='pagoda':
        b.lathe(color,0,0,[(z,r*.52),(z+.07,r*.8),(z+h*.65,r*.8),(z+h,r*.45)],8)
        for zz,rr in [(z+h*.65,r*1.1),(z+h,r*.7)]:
            b.lathe('gold',0,0,[(zz-.025,rr),(zz,rr*1.06),(zz+.075,rr*.57)],8)
    elif kind=='lotus':
        b.lathe('glow',0,0,[(z,.06),(z+.08,r*.58),(z+h*.72,r*.58),(z+h,.05)],16)
        for j in range(10):
            t=2*math.pi*j/10; x=r*.62*math.cos(t); y=r*.62*math.sin(t)
            b.ball('pink' if i%2 else 'red',(x,y,z+h*.43),(r*.30,r*.30,h*.44),12,7)
    elif kind=='fish':
        b.ball(color,(0,0,z+h*.5),(r*1.18,r*.68,h*.48),20,10)
        b.panel(color,[(-r*.8,z+h*.5),(-r*1.7,z+h*.9),(-r*1.55,z+h*.5),(-r*1.7,z+h*.15)],0,.045)
        b.ball('gold',(r*.78,-r*.48,z+h*.62),(.034,.022,.034),12,6)
        b.ball('ink',(r*.79,-r*.50,z+h*.62),(.014,.012,.014),10,5)
    elif kind=='rabbit':
        b.ball(color,(0,0,z+h*.44),(r,r*.75,h*.44),20,10)
        for x in (-r*.42,r*.42):
            b.ball(color,(x,0,z+h*.94),(r*.22,r*.24,h*.29),12,8)
            b.ball('pink',(x,-r*.18,z+h*.96),(r*.11,r*.08,h*.19),10,6)
            b.ball('ink',(x,-r*.69,z+h*.56),(.022,.015,.022),10,5)
    elif kind=='ice':
        b.lathe('blue',0,0,[(z,r*.55),(z+.07,r),(z+h-.05,r*.88),(z+h,r*.55)],6)
        for j in range(6):
            t=j*math.pi/3; b.tube('glow',[(r*.75*math.cos(t),r*.75*math.sin(t),z+.06),(r*.75*math.cos(t),r*.75*math.sin(t),z+h-.04)],.012)
    else:
        prof=[(z+h*j/10,r*(.55+.45*math.sin(math.pi*j/10))) for j in range(11)]
        b.lathe(color,0,0,prof,48,.035)
        for j in range(8):
            t=2*math.pi*j/8
            b.tube('gold',[(rr*1.035*math.cos(t),rr*1.035*math.sin(t),zz) for zz,rr in prof],.005)
        # Fine bands and a front medallion evoke stitched silk lantern panels.
        for zz in (z+.08,z+h-.08):
            b.ring('gold',(0,0,zz),r*.91,.006,n=32)
        b.ball('gold',(0,-r*1.02,z+h*.5),(.055,.008,.065),14,7)
    b.lathe('gold',0,0,[(z-.035,r*.48),(z,r*.62)],16)
    tassel(b,0,0,z-.04,.16)

def vase(b,x,y,z,r=.15,h=.4,mat='jade'):
    b.lathe(mat,x,y,[(z,r*.6),(z+h*.08,r*.73),(z+h*.33,r),(z+h*.62,r*.76),(z+h*.84,r*.43),(z+h,r*.49)],20)
    b.ring('gold',(x,y,z+h),r*.49,.007,n=16)

def arrangement(b,kind,i):
    if kind=='narcissus':
        b.lathe('jade',0,0,[(0,.18),(.025,.22),(.12,.24),(.15,.23)],24)
        b.ring('gold',(0,0,.14),.23,.008)
        for j in range(6):
            a=j*2.4; x=.13*math.cos(a); y=.13*math.sin(a); z=.42+.09*(j%3)
            b.tube('leaf',[(x*.4,y*.4,.12),(x,y,z)],.01)
            b.ball('leaf',(x*.8,y*.8,.29),(.025,.025,.16),10,6)
            for k in range(6):
                t=k*math.pi/3
                b.ball('white',(x+.042*math.cos(t),y+.042*math.sin(t),z),(.035,.035,.018),10,5)
            b.ball('orange',(x,y,z+.018),(.024,.024,.026),10,5)
        return
    if kind=='citrus':
        b.lathe('red',0,0,[(0,.15),(.03,.18),(.20,.23),(.24,.25)],24)
        b.ring('gold',(0,0,.23),.245,.012)
        b.tube('wood',[(0,0,.18),(.015,0,.48),(-.03,0,.68)],.023)
        for j in range(9):
            a=j*2.4; x=.21*math.cos(a); y=.20*math.sin(a); z=.48+.07*(j%4)
            b.tube('wood',[(0,0,.40),(x,y,z)],.009)
            b.ball('orange',(x,y,z),(.065,.065,.063),14,7)
            b.ball('leaf',(x+.035,y,z+.055),(.055,.018,.017),10,5)
        return
    vase(b,0,0,0,.13,.34,'jade' if kind=='peach' else 'cream')
    for j in range(3 if kind=='plum' else 5):
        a=j*2.4; x=math.cos(a)*(.10+.045*j); y=math.sin(a)*.14; z=.57+.08*(j%3)
        b.tube('wood',[(0,0,.29),(x*.55,y*.55,z*.78),(x,y,z)],.012)
        for q in range(2 if kind=='plum' else 1):
            xx=x*(1-.25*q); yy=y*(1-.25*q); zz=z-.09*q
            for k in range(5):
                t=2*math.pi*k/5
                b.ball('pink' if kind=='peach' else 'red',(xx+.039*math.cos(t),yy+.039*math.sin(t),zz),(.035,.035,.025),10,5)
            b.ball('gold',(xx,yy,zz+.018),(.02,.02,.02),10,5)

def food(b,kind,i):
    b.lathe('wood',0,0,[(0,.22),(.025,.25),(.07,.26),(.09,.245)],24)
    b.ring('gold',(0,0,.075),.25,.008,n=24)
    if kind=='tangyuan':
        b.lathe('cream',0,0,[(.08,.13),(.11,.19),(.21,.25),(.23,.25)],24)
        for j in range(7):
            a=2*math.pi*j/6; x=0 if j==6 else .13*math.cos(a); y=0 if j==6 else .13*math.sin(a)
            b.ball('white',(x,y,.22),(.063,.063,.063),14,7)
    elif kind=='skewer':
        for j in range(5):
            x=(j-2)*.085
            b.tube('wood',[(x,0,.09),(x,0,.61)],.008)
            for k in range(4): b.ball('red',(x,0,.24+k*.095),(.052,.052,.05),12,6)
    elif kind=='bun':
        for j in range(5):
            a=j*2*math.pi/5; x=.14*math.cos(a); y=.14*math.sin(a)
            b.ball('cream',(x,y,.16),(.10,.10,.075),14,7)
            for k in range(5):
                t=k*2*math.pi/5
                b.ball('pink',(x+.025*math.cos(t),y+.025*math.sin(t),.23),(.022,.022,.012),8,5)
    elif kind=='fruit':
        for j in range(7):
            a=j*2*math.pi/6; x=0 if j==6 else .15*math.cos(a); y=0 if j==6 else .15*math.sin(a)
            b.ball('orange',(x,y,.16 if j<6 else .22),(.085,.085,.075),14,7)
            b.ball('leaf',(x,y,.23 if j<6 else .29),(.04,.018,.014),10,5)
    else:
        for j in range(4):
            x=(j%2-.5)*.19; y=(j//2-.5)*.19
            b.box('cream' if j%2 else 'pink',(x,y,.15),(.17,.17,.12))
            b.ball('gold',(x,y,.215),(.03,.03,.012),10,5)

def ornament(b,kind,i):
    if kind in ('citrus','plum','narcissus','peach'): arrangement(b,'citrus' if kind=='citrus' else 'flower',i)
    elif kind in ('tangyuan','skewer','bun','fruit','cake'): food(b,kind,i)
    elif kind=='ingot':
        b.lathe('wood',0,0,[(0,.22),(.035,.23),(.055,.2)],20)
        for j in range(3):
            x=(j-1)*.13; z=.10+(j%2)*.08
            b.ball('gold',(x,0,z),(.12,.075,.05),14,7)
            b.ball('gold',(x,0,z+.04),(.048,.048,.04),12,6)
    elif kind=='drum':
        b.lathe('red',0,0,[(0,.16),(.05,.2),(.3,.22),(.35,.18)],20)
        for z in (.04,.31): b.ring('gold',(0,0,z),.2,.018,n=20)
        b.lathe('cream',0,0,[(.35,.18),(.36,.18)],20)
        for j in range(10):
            t=2*math.pi*j/10; b.ball('gold',(.205*math.cos(t),.205*math.sin(t),.29),(.017,.017,.017),8,4)
    elif kind=='lion':
        b.box('wood',(0,0,.035),(.48,.35,.07))
        b.ball('red',(0,0,.24),(.20,.15,.19),20,10)
        for x in (-.09,.09):
            b.ball('cream',(x,-.13,.29),(.078,.045,.078),12,7)
            b.ball('ink',(x,-.17,.29),(.035,.025,.035),10,5)
            b.ball('gold',(x,.0,.41),(.045,.045,.05),10,5)
        b.ball('gold',(0,-.16,.19),(.06,.035,.035),12,6)
    elif kind=='knot':
        b.ring('red',(0,0,.38),.19,.025,'xz',20)
        for x in (-.19,.19): b.ring('red',(x,0,.38),.11,.02,'xz',16)
        b.tube('red',[(0,0,.2),(0,0,.07)],.018); tassel(b,0,0,.09,.08)
    elif kind=='tray':
        b.box('wood',(0,0,.05),(.46,.34,.1))
        for j in range(6):
            x=(j%3-1)*.13; y=(j//3-.5)*.14
            b.ball('red',(x,y,.14),(.06,.06,.045),12,6)
    else:
        # Freestanding lantern on a timber stand.
        b.lathe('wood',0,0,[(0,.22),(.05,.22),(.08,.15)],20)
        b.tube('wood',[(0,0,.06),(0,0,.72)],.035)
        b.lathe('red',0,0,[(.55,.12),(.62,.2),(.78,.2),(.85,.12)],24,.03)
        b.ring('gold',(0,0,.55),.12,.012,n=20); b.ring('gold',(0,0,.85),.12,.012,n=20)

# Each entry has its own model, placement rule and regional design reference.
WALL=[
 ('couplet_spring','迎春对联','couplet'),('couplet_home','阖家春联','couplet'),
 ('fu_diamond','金福斗方','fu'),('fu_brocade','锦纹福字','fu'),
 ('banner_auspicious','吉祥挂幅','banner'),('banner_reunion','团圆挂幅','banner'),
 ('cut_plum','梅花窗花','window'),('cut_fish','双鱼窗花','window'),
 ('cut_spring','迎春窗花','window'),('cut_lotus','莲花窗花','window'),
 ('cut_goldfish','金鱼剪纸','window'),('cut_blessing','春字剪纸','window'),
 ('door_pair','双幅门笺','door'),('nianhua','彩绘年画框','picture'),
]
LIGHTS=[
 ('lantern_round','红绸圆灯','round'),('lantern_gold','金边宫灯','hex'),
 ('lantern_tower','宝塔花灯','pagoda'),('lantern_lotus','莲瓣花灯','lotus'),
 ('lantern_fish','鲤鱼花灯','fish'),('lantern_rabbit','兔子花灯','rabbit'),
 ('lantern_ice','北地冰灯','ice'),('lantern_pink','海棠纱灯','round'),
 ('lantern_quanzhou','泉州八角灯','hex'),('lantern_hall','双檐走马灯','pagoda'),
 ('lantern_lotus_gold','金莲提灯','lotus'),('lantern_fish_pair','锦鲤灯彩','fish'),
 ('lantern_jade','碧色宫灯','hex'),('lantern_ice_tower','冰雕宝塔灯','ice'),
]
TABLE=[
 ('bowl_tangyuan','团圆汤圆碗','tangyuan'),('plate_buns','北方面花盘','bun'),
 ('bowl_citrus','年橘果盘','fruit'),('tray_cakes','年糕拼盘','cake'),
 ('skewer_haw','糖葫芦架','skewer'),('vase_plum','红梅清供','plum'),
 ('vase_narcissus','水仙盆景','narcissus'),('vase_citrus','金桔盆景','citrus'),
 ('vase_peach','桃枝清供','peach'),('ingots','元宝托盘','ingot'),
 ('red_drum','桌面红鼓','drum'),('lion_head','醒狮头摆件','lion'),
 ('knot_table','盘长结摆件','knot'),('candy_box','八宝糖盒','tray'),
]
FLOOR=[
 ('stand_round','落地红灯架','round'),('stand_tower','宝塔灯架','pagoda'),
 ('stand_lotus','莲花灯架','lotus'),('stand_fish','鱼灯座','fish'),
 ('stand_rabbit','兔灯座','rabbit'),('stand_ice','北方冰灯柱','ice'),
 ('stand_hex','闽南宫灯架','hex'),('floor_citrus','岭南年桔盆','citrus'),
 ('floor_plum','北地红梅盆','plum'),('floor_narcissus','水仙花篮','narcissus'),
 ('floor_peach','岭南桃花盆','peach'),('floor_drum','落地鼓架','drum'),
 ('floor_lion','醒狮陈列台','lion'),('floor_skewers','年集糖葫芦架','skewer'),
]

def mounted_lamp(b,kind,i,large):
    # Lamp body sits on a timber display stand, allowing floor or table placement.
    b.lathe('wood',0,0,[(0,.20),(.025,.23),(.065,.23),(.09,.17)],20)
    b.ring('gold',(0,0,.055),.22,.009,n=20)
    b.lathe('wood',0,0,[(.08,.055),(.13,.04),(.26,.04),(.28,.07)],16)
    lamp=Builder(); lantern(lamp,kind,i)
    for mat,(verts,faces,smooth) in lamp.parts.items():
        v,f,s=b.parts.setdefault(mat,([],[],[])); n=len(v)
        v.extend((x,y,z+.15) for x,y,z in verts); f.extend(tuple(n+k for k in face) for face in faces); s.extend(smooth)
    if large: scale_builder(b,1.65)

def scale_builder(b,factor):
    for mat,(vs,fs,sm) in list(b.parts.items()):
        b.parts[mat]=([(x*factor,y*factor,z*factor) for x,y,z in vs],fs,sm)

def floor_ornament(b,kind,i):
    if kind in ('round','pagoda','lotus','fish','rabbit','ice','hex'):
        # A tall timber gantry suspends the lantern from a curved arm.
        b.lathe('wood',-.25,0,[(0,.26),(.045,.28),(.09,.23),(.13,.12)],24)
        b.ring('gold',(-.25,0,.07),.24,.01,n=20)
        b.tube('wood',[(-.25,0,.1),(-.25,0,1.55),(-.19,0,1.70),(.18,0,1.70),(.25,0,1.61)],.032,8)
        b.tube('gold',[(.25,0,1.61),(.25,0,1.52)],.009)
        lamp=Builder(); lantern(lamp,kind,i)
        top=.26+(.42+(i%4)*.045)+.305
        for mat,(verts,faces,smooth) in lamp.parts.items():
            v,f,s=b.parts.setdefault(mat,([],[],[])); n=len(v)
            v.extend((x+.25,y,z+1.52-top) for x,y,z in verts)
            f.extend(tuple(n+k for k in face) for face in faces); s.extend(smooth)
        return
    if kind in ('citrus','plum','narcissus','peach'):
        # Woven basket, with a distinct planted arrangement inside.
        b.lathe('wood',0,0,[(0,.24),(.04,.28),(.10,.30),(.28,.37),(.30,.37)],24)
        for z in (.08,.14,.20,.27):
            b.ring('gold' if z==.27 else 'wood',(0,0,z),.28+(z-.08)*.43,.012,n=24)
        sub=Builder(); arrangement(sub,kind,i)
        for mat,(verts,faces,smooth) in sub.parts.items():
            v,f,s=b.parts.setdefault(mat,([],[],[])); n=len(v)
            v.extend((x*1.5,y*1.5,z*1.65+.21) for x,y,z in verts)
            f.extend(tuple(n+k for k in face) for face in faces); s.extend(smooth)
        return
    # Raised timber bases give the display pieces a stable, visible floor contact.
    b.lathe('wood',0,0,[(0,.30),(.035,.33),(.075,.33),(.10,.27)],24)
    b.ring('gold',(0,0,.065),.32,.01,n=24)
    sub=Builder(); ornament(sub,kind,i)
    for mat,(verts,faces,smooth) in sub.parts.items():
        v,f,s=b.parts.setdefault(mat,([],[],[])); n=len(v)
        v.extend((x,y,z+.095) for x,y,z in verts); f.extend(tuple(n+k for k in face) for face in faces); s.extend(smooth)
    scale_builder(b,1.65 if kind in ('citrus','plum','narcissus','peach','drum','lion') else 1.35)

def normalize(b,wall=False):
    # The game uses the bounds center for wall snapping and bottom center for props.
    allv=[v for vs,fs,sm in b.parts.values() for v in vs]
    xmin=min(v[0] for v in allv); xmax=max(v[0] for v in allv)
    ymin=min(v[1] for v in allv); ymax=max(v[1] for v in allv); zmin=min(v[2] for v in allv)
    for mat,(vs,fs,sm) in list(b.parts.items()):
        b.parts[mat]=([(x-(xmin+xmax)/2,y-(ymin+ymax)/2,z-zmin) for x,y,z in vs],fs,sm)

def render_thumb(objects,path,wall):
    pts=[o.matrix_world @ v.co for o in objects for v in o.data.vertices]
    lo=Vector(tuple(min(p[i] for p in pts) for i in range(3))); hi=Vector(tuple(max(p[i] for p in pts) for i in range(3)))
    center=(lo+hi)/2; size=hi-lo
    direction=Vector((.45,-1,.34) if wall else (1.1,-1.6,1.0)).normalized()
    camera.location=center+direction*8
    camera.rotation_euler=(-direction).to_track_quat('-Z','Y').to_euler()
    rot=camera.rotation_euler.to_matrix().transposed()
    projected=[rot@(p-center) for p in pts]
    camera.data.ortho_scale=max(max(p.x for p in projected)-min(p.x for p in projected),max(p.y for p in projected)-min(p.y for p in projected))*1.22
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)

meta=[]; saved=[]
for group,entries in [('wall',WALL),('light',LIGHTS),('table',TABLE),('floor',FLOOR)]:
    for i,(suffix,name,kind) in enumerate(entries):
        cid='festival_'+suffix; b=Builder()
        if group=='wall': plaque(b,kind,i)
        elif group=='light': mounted_lamp(b,kind,i,False)
        elif group=='table': ornament(b,kind,i)
        else: floor_ornament(b,kind,i)
        normalize(b,group=='wall'); objects=b.emit()
        bpy.context.view_layer.update()
        pts=[v.co for o in objects for v in o.data.vertices]
        dims=[round(max(v[k] for v in pts)-min(v[k] for v in pts),3) for k in range(3)]
        tris=sum(len(p.vertices)-2 for o in objects for p in o.data.polygons)
        bpy.ops.object.select_all(action='DESELECT')
        for o in objects: o.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        bpy.ops.export_scene.gltf(filepath=str(OUT/(cid+'.glb')),export_format='GLB',export_yup=True,
            use_selection=True,export_cameras=False,export_lights=False,export_animations=False,
            export_materials='EXPORT',export_normals=True,export_texcoords=True)
        render_thumb(objects,TH/(cid+'.png'),group=='wall')
        meta.append(dict(id=cid,name=name,group=group,dimensions_xyz=dims,triangles=tris,
                         bytes=(OUT/(cid+'.glb')).stat().st_size))
        # Retain the editable meshes in a grid in the source .blend.
        coll=bpy.data.collections.new(cid); scene.collection.children.link(coll)
        for o in objects:
            for c in list(o.users_collection): c.objects.unlink(o)
            coll.objects.link(o); o.location.x=(len(saved)%8)*3; o.location.y=(len(saved)//8)*3
        coll.hide_render=True; coll.hide_viewport=True; saved.append(coll)
        print('FESTIVAL_ASSET',cid,dims,tris,flush=True)

# These four refined 福 pendants were authored in the saved collection scene.
# Bring their editable collections into a clean build so the main pipeline
# regenerates all 60 catalog GLBs and thumbnails instead of silently stopping at 56.
PENDANT_SOURCE=ROOT/'blender'/'festival-pendants-source.blend'
PENDANTS=[
    ('festival_fu_pendant_diamond','菱形福字挂饰'),
    ('festival_fu_pendant_moon','月牙福字挂饰'),
    ('festival_fu_pendant_octagon','八角福字挂饰'),
    ('festival_fu_pendant_scroll','卷轴福字挂饰'),
]
if not PENDANT_SOURCE.is_file():
    raise FileNotFoundError(f'Missing editable pendant source scene: {PENDANT_SOURCE}')
with bpy.data.libraries.load(str(PENDANT_SOURCE),link=False) as (source,data):
    missing=[cid for cid,_ in PENDANTS if cid not in source.collections]
    if missing: raise RuntimeError(f'Pendant collections missing from source scene: {missing}')
    data.collections=[cid for cid,_ in PENDANTS]
for cid,name,coll in zip((cid for cid,_ in PENDANTS),(name for _,name in PENDANTS),data.collections):
    if coll is None: raise RuntimeError(f'Could not load editable collection {cid}')
    objects=[o for o in coll.all_objects if o.type=='MESH']
    origins={(round(o.location.x,6),round(o.location.y,6),round(o.location.z,6)) for o in objects}
    if not objects or len(origins)!=1:
        raise RuntimeError(f'{cid}: expected mesh objects with a shared origin, got {origins}')
    scene.collection.children.link(coll)
    offset=objects[0].location.copy()
    for obj in objects:
        obj.location-=offset
        for slot_index,source_material in enumerate(obj.data.materials):
            if source_material is None: continue
            material_name=source_material.name.rsplit('.',1)[0]
            shared=next((candidate for candidate in M.values() if candidate.name==material_name),None)
            if shared is not None: obj.data.materials[slot_index]=shared
    bpy.context.view_layer.update()
    points=[obj.matrix_world@vertex.co for obj in objects for vertex in obj.data.vertices]
    dims=[round(max(v[k] for v in points)-min(v[k] for v in points),3) for k in range(3)]
    tris=sum(len(poly.vertices)-2 for obj in objects for poly in obj.data.polygons)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects: obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    target=OUT/(cid+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_yup=True,
        use_selection=True,export_cameras=False,export_lights=False,export_animations=False,
        export_materials='EXPORT',export_normals=True,export_texcoords=True)
    render_thumb(objects,TH/(cid+'.png'),True)
    meta.append(dict(id=cid,name=name,group='wall',dimensions_xyz=dims,triangles=tris,
                     bytes=target.stat().st_size))
    grid=Vector(((len(saved)%8)*3,(len(saved)//8)*3,0))
    for obj in objects:
        obj.location+=grid
        obj.select_set(False)
    coll.hide_render=True; coll.hide_viewport=True; saved.append(coll)
    print('FESTIVAL_ASSET',cid,dims,tris,flush=True)

camera.hide_viewport=True
camera.hide_render=True
for coll in saved:
    coll.hide_render=False; coll.hide_viewport=False
scene.render.filepath='//'
bpy.context.preferences.filepaths.save_version=0
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_location=(10,9,0.5)
            area.spaces.active.region_3d.view_distance=32
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender/festival-collection.blend'))
(ROOT/'blender/festival-collection.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8')
print('FESTIVAL_COMPLETE',len(meta),flush=True)
