#!/usr/bin/env python3
"""Procedural variant models: same category, different forms.
aircon_floor/desktop_pc/sofa2/sofa_l/bed_single/bunk_bed/fridge_single/
fridge_double/washer_top/round_table/lounge_chair.
Front faces -Z. 2026 palette. Writes assets/furniture/<id>.glb.
Run blender/repack_plain_glb.py after (IDS includes variants).
"""
import io, json, math, os, random, struct
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def noise_tex(base, amp=14, seed=7):
    random.seed(seed); w = h = 256
    img = Image.new('RGB', (w, h)); px = img.load()
    for y in range(h):
        for x in range(w):
            n = random.randint(-amp, amp) + int(6 * math.sin(x / 3.1))
            px[x, y] = tuple(max(0, min(255, c + n)) for c in base)
    buf = io.BytesIO(); img.save(buf, 'JPEG', quality=82); return buf.getvalue()

def lin(rgb):  # sRGB 0-255 -> linear factor
    return [round((c / 255) ** 2.2, 4) for c in rgb] + [1]

# material palette (2026: cognac/sage/cloud/khaki/burgundy/wood)
PAL = {
 'cognac': (122, 72, 38), 'sage': (110, 138, 104), 'cloud': (238, 230, 216),
 'khaki': (168, 152, 120), 'burgundy': (122, 46, 60), 'wood': (166, 116, 72),
 'woodl': (205, 164, 112), 'cream': (244, 234, 216), 'terra': (190, 110, 78),
 'slate': (74, 62, 54), 'screen': (18, 42, 66), 'silver': (190, 186, 178),
 'pink': (232, 178, 188), 'sky': (168, 198, 220), 'mint': (150, 196, 168),
 'glass': (140, 175, 195), 'white': (246, 242, 234),
}
MATS = []
def mat(name, rough=0.75, metal=0.0, emit=None, tex=None):
    m = {"name": name, "pbrMetallicRoughness": {"baseColorFactor": lin(PAL[name]),
         "metallicFactor": metal, "roughnessFactor": rough}}
    if tex is not None:
        m["pbrMetallicRoughness"]["baseColorTexture"] = {"index": tex}
    if emit: m["emissiveFactor"] = emit
    MATS.append(m); return len(MATS) - 1

# shapes list per item: ('box',center,dims,mat,rotY?) ('cyl',center,r,h,mat,axis)
def B(x,y,z,dx,dy,dz,m,ry=0,rz=0,rx=0): return ('box',(x,y,z),(dx,dy,dz),m,ry,rz,rx)
def CY(x,y,z,r,h,m,axis='y'): return ('cyl',(x,y,z),r,h,m,axis)

def sofa(w, m_main, m_cush, chaise=0):
    s = [B(0,.28,0,w,.34,.82,m_main), B(0,.62,.33,w,.5,.18,m_main),
         B(-w/2+.11,.5,0,.22,.55,.82,m_main), B(w/2-.11,.5,0,.22,.55,.82,m_main)]
    n = max(1, round(w/0.62))
    for i in range(n):
        x = -w/2 + (i+.5)*w/n
        s.append(B(x,.47,-.06,w/n-.06,.13,.58,m_cush))
        s.append(B(x,.68,.22,w/n-.08,.34,.13,m_cush,rx=-.12))
    for sx in (-1,1):
        for sz in (-1,1): s.append(CY(sx*(w/2-.12),.05,sz*.32,.03,.1,'wood'))
    if chaise:  # L chaise extension forward on right
        s += [B(w/2-.42,.28,-.85,.84,.34,.9,m_main), B(w/2-.42,.47,-.85,.72,.13,.8,m_cush)]
    return s

ITEMS = {}
# 立柜空调 (existing aircon is wall-mounted)
ITEMS['aircon_floor'] = [
    B(0,.85,0,.52,1.7,.34,'cloud'), B(0,1.28,-.175,.42,.62,.02,'sky'),
    B(0,.62,-.175,.4,.5,.02,'cream'), B(0,1.62,-.16,.3,.07,.03,'khaki'),
    CY(.17,.95,-.18,.035,.02,'sage','z')]
for i in range(5): ITEMS['aircon_floor'].append(B(0,1.05+i*.11,-.19,.38,.025,.015,'silver'))
# 台式电脑: tower + monitor + keyboard
ITEMS['desktop_pc'] = [
    B(.42,.24,0,.2,.48,.44,'slate'), B(.42,.24,-.225,.16,.4,.015,'screen'),
    CY(.42,.42,-.235,.025,.015,'mint','z'),
    B(-.08,.42,.06,.62,.38,.035,'slate'), B(-.08,.42,.038,.56,.32,.012,'screen'),
    B(-.2,.46,.03,.2,.12,.008,'sky'), CY(-.08,.14,.08,.025,.2,'silver'),
    B(-.08,.02,.06,.3,.035,.2,'slate'), B(-.08,.035,-.28,.46,.04,.17,'cream')]
for r in range(3):
    for i in range(9):
        ITEMS['desktop_pc'].append(B(-.26+i*.045,.06,-.32+r*.04,.036,.015,.03,
                                     ['white','pink','mint','sky'][(i+r)%4]))
ITEMS['sofa2'] = sofa(1.5, 'sage', 'cream')
ITEMS['sofa_l'] = sofa(2.2, 'cognac', 'terra', chaise=1)
# 单人床
ITEMS['bed_single'] = [
    B(0,.28,0,1.0,.3,2.0,'wood'), B(0,.62,.95,1.0,.85,.09,'wood'),
    B(0,.48,0,.92,.16,1.9,'cream'), B(0,.55,-.25,.94,.09,1.3,'sage'),
    B(0,.58,.72,.6,.13,.38,'white')]
# 上下铺
_bunk = [B(0,.32,0,1.05,.16,2.05,'woodl'), B(0,1.32,0,1.05,.16,2.05,'woodl'),
         B(0,.45,-.1,.95,.13,1.9,'cream'), B(0,1.45,-.1,.95,.13,1.9,'cream'),
         B(0,.52,-.45,.97,.07,1.2,'sky'), B(0,1.52,-.45,.97,.07,1.2,'pink'),
         B(0,.58,.75,.6,.12,.36,'white'), B(0,1.58,.75,.6,.12,.36,'white'),
         B(-.5,1.62,0,.05,.28,2.0,'woodl')]
for sx in (-1,1):
    for sz in (-1,1): _bunk.append(B(sx*.48,.85,sz*.97,.08,1.7,.08,'wood'))
for i in range(4): _bunk.append(B(.56,.35+i*.36,-.8,.05,.05,.4,'wood'))
_bunk += [B(.56,.85,-.98,.05,1.5,.05,'wood'), B(.56,.85,-.62,.05,1.5,.05,'wood')]
ITEMS['bunk_bed'] = _bunk
# 单门冰箱 / 双开门冰箱
ITEMS['fridge_single'] = [
    B(0,.7,0,.55,1.4,.55,'khaki'), B(0,1.08,-.285,.48,.58,.02,'cloud'),
    B(0,.42,-.285,.48,.68,.02,'cloud'), CY(.2,.78,-.31,.015,.3,'silver'),
    B(-.12,1.25,-.3,.14,.08,.015,'screen')]
ITEMS['fridge_double'] = [
    B(0,.9,0,.95,1.8,.68,'cloud'), B(-.24,1.22,-.35,.44,1.1,.02,'khaki'),
    B(.24,1.22,-.35,.44,1.1,.02,'khaki'), B(0,.32,-.35,.9,.55,.02,'khaki'),
    CY(-.05,1.25,-.38,.016,.55,'silver'), CY(.05,1.25,-.38,.016,.55,'silver'),
    B(-.24,1.5,-.365,.16,.22,.015,'screen')]
# 波轮洗衣机 (top load)
ITEMS['washer_top'] = [
    B(0,.45,0,.58,.9,.58,'cloud'), B(0,.92,0,.58,.05,.58,'khaki'),
    CY(0,.95,.02,.21,.03,'glass'), CY(0,.96,.02,.15,.035,'sky'),
    B(0,.86,-.3,.5,.1,.02,'cream'), CY(-.18,.86,-.32,.03,.02,'sage','z'),
    B(.12,.86,-.315,.18,.05,.015,'screen')]
# 圆桌
ITEMS['round_table'] = [CY(0,.74,0,.58,.05,'woodl'), CY(0,.7,0,.5,.04,'wood'),
                        CY(0,.37,0,.07,.68,'wood'), CY(0,.03,0,.34,.06,'wood')]
# 躺椅
ITEMS['lounge_chair'] = [
    B(0,.34,.05,.66,.14,.62,'burgundy',rx=.18), B(0,.68,.38,.66,.72,.14,'burgundy',rx=-.42),
    B(0,.42,-.3,.6,.12,.3,'terra',rx=.35),
    B(-.36,.5,.05,.09,.09,.6,'wood'), B(.36,.5,.05,.09,.09,.6,'wood')]
for sx in (-1,1):
    ITEMS['lounge_chair'] += [CY(sx*.3,.14,-.28,.028,.3,'wood'), CY(sx*.3,.14,.36,.028,.3,'wood')]

def rot(v, ry, rz, rx):
    x, y, z = v
    if rx: y, z = y*math.cos(rx)-z*math.sin(rx), y*math.sin(rx)+z*math.cos(rx)
    if rz: x, y = x*math.cos(rz)-y*math.sin(rz), x*math.sin(rz)+y*math.cos(rz)
    if ry: x, z = x*math.cos(ry)+z*math.sin(ry), -x*math.sin(ry)+z*math.cos(ry)
    return (x, y, z)

def box_geom(c, d, ry, rz, rx):
    dx, dy, dz = d[0]/2, d[1]/2, d[2]/2
    faces = [((0,0,-1),[(-dx,-dy,-dz),(dx,-dy,-dz),(dx,dy,-dz),(-dx,dy,-dz)]),
             ((0,0,1),[(dx,-dy,dz),(-dx,-dy,dz),(-dx,dy,dz),(dx,dy,dz)]),
             ((-1,0,0),[(-dx,-dy,dz),(-dx,-dy,-dz),(-dx,dy,-dz),(-dx,dy,dz)]),
             ((1,0,0),[(dx,-dy,-dz),(dx,-dy,dz),(dx,dy,dz),(dx,dy,-dz)]),
             ((0,1,0),[(-dx,dy,-dz),(dx,dy,-dz),(dx,dy,dz),(-dx,dy,dz)]),
             ((0,-1,0),[(-dx,-dy,dz),(dx,-dy,dz),(dx,-dy,-dz),(-dx,-dy,-dz)])]
    pos, nor, uv, idx = [], [], [], []
    for n, vs in faces:
        base = len(pos)//3; rn = rot(n, ry, rz, rx)
        for j, v in enumerate(vs):
            rv = rot(v, ry, rz, rx)
            pos += [c[0]+rv[0], c[1]+rv[1], c[2]+rv[2]]; nor += list(rn)
            uv += [(0,1),(1,1),(1,0),(0,0)][j]
        idx += [base, base+1, base+2, base, base+2, base+3]
    return pos, nor, uv, idx

def cyl_geom(c, r, h, axis, seg=18):
    pos, nor, uv, idx = [], [], [], []
    def pt(a, t):  # t along axis -h/2..h/2
        ca, sa = math.cos(a)*r, math.sin(a)*r
        if axis == 'y': return (c[0]+ca, c[1]+t, c[2]+sa), (math.cos(a), 0, math.sin(a))
        if axis == 'z': return (c[0]+ca, c[1]+sa, c[2]+t), (math.cos(a), math.sin(a), 0)
        return (c[0]+t, c[1]+ca, c[2]+sa), (0, math.cos(a), math.sin(a))
    for i in range(seg):
        a0, a1 = i/seg*2*math.pi, (i+1)/seg*2*math.pi
        base = len(pos)//3
        for a, t in [(a0,-h/2),(a1,-h/2),(a1,h/2),(a0,h/2)]:
            p, n = pt(a, t); pos += list(p); nor += list(n); uv += [a/6.28, t/h+.5]
        idx += [base, base+1, base+2, base, base+2, base+3]
    for sgn in (-1, 1):  # caps
        base = len(pos)//3
        ctr, _ = pt(0, sgn*h/2)
        # center at axis
        ctr = (c[0], c[1]+sgn*h/2, c[2]) if axis=='y' else (c[0], c[1], c[2]+sgn*h/2) if axis=='z' else (c[0]+sgn*h/2, c[1], c[2])
        n = (0,sgn,0) if axis=='y' else (0,0,sgn) if axis=='z' else (sgn,0,0)
        pos += list(ctr); nor += list(n); uv += [.5,.5]
        for i in range(seg):
            a = i/seg*2*math.pi; p, _ = pt(a, sgn*h/2)
            pos += list(p); nor += list(n); uv += [.5+math.cos(a)/2, .5+math.sin(a)/2]
        for i in range(seg):
            a, b = base+1+i, base+1+(i+1)%seg
            idx += [base, a, b] if sgn > 0 else [base, b, a]
    return pos, nor, uv, idx

def build(cid, shapes):
    global MATS; MATS = []
    tex = noise_tex((248, 246, 242), amp=8)
    mat_ids = {}
    def mid(name):
        if name not in mat_ids:
            rough = 0.25 if name in ('screen','glass') else 0.4 if name=='silver' else 0.78
            metal = 0.5 if name=='silver' else 0.0
            emit = [0.04,0.09,0.15] if name=='screen' else None
            mat_ids[name] = mat(name, rough, metal, emit, tex=0 if name in ('cognac','sage','burgundy','cream','terra') else None)
        return mat_ids[name]
    binb = bytearray(); views = []; accessors = []
    def add(data, target=None):
        while len(binb) % 4: binb.append(0)
        off = len(binb); binb.extend(data)
        views.append({"buffer":0,"byteOffset":off,"byteLength":len(data),**({"target":target} if target else {})})
        return len(views)-1
    prims = []
    for sh in shapes:
        if sh[0] == 'box':
            _, c, d, m, ry, rz, rx = sh
            c = (-c[0], c[1], -c[2]); pos, nor, uv, idx = box_geom(c, d, ry+math.pi, -rz, -rx)
        else:
            _, c, r, h, m, axis = sh; c = (-c[0], c[1], -c[2])
            pos, nor, uv, idx = cyl_geom(c, r, h, axis)
        pv = add(struct.pack('<%df'%len(pos), *pos), 34962)
        nv = add(struct.pack('<%df'%len(nor), *nor), 34962)
        tv = add(struct.pack('<%df'%len(uv), *uv), 34962)
        iv = add(struct.pack('<%dH'%len(idx), *idx), 34963)
        xs, ys, zs = pos[0::3], pos[1::3], pos[2::3]
        accessors += [
            {"bufferView":pv,"componentType":5126,"count":len(pos)//3,"type":"VEC3",
             "min":[min(xs),min(ys),min(zs)],"max":[max(xs),max(ys),max(zs)]},
            {"bufferView":nv,"componentType":5126,"count":len(nor)//3,"type":"VEC3"},
            {"bufferView":tv,"componentType":5126,"count":len(uv)//2,"type":"VEC2"},
            {"bufferView":iv,"componentType":5123,"count":len(idx),"type":"SCALAR"}]
        a = len(accessors)-4
        prims.append({"attributes":{"POSITION":a,"NORMAL":a+1,"TEXCOORD_0":a+2},"indices":a+3,"material":mid(m)})
    tvv = add(tex)
    g = {"asset":{"version":"2.0","generator":"maopi variants"},"scene":0,
         "scenes":[{"nodes":[0]}],"nodes":[{"mesh":0,"name":cid}],
         "meshes":[{"name":cid,"primitives":prims}],"materials":MATS,
         "textures":[{"source":0}],"images":[{"bufferView":tvv,"mimeType":"image/jpeg"}],
         "accessors":accessors,"bufferViews":views,"buffers":[{"byteLength":len(binb)}]}
    js = json.dumps(g, separators=(',',':')).encode()
    while len(js) % 4: js += b' '
    while len(binb) % 4: binb.append(0)
    total = 12+8+len(js)+8+len(binb)
    out = (struct.pack('<III',0x46546C67,2,total)+struct.pack('<II',len(js),0x4E4F534A)+js
           +struct.pack('<II',len(binb),0x004E4942)+bytes(binb))
    open(os.path.join(ROOT,'assets/furniture',cid+'.glb'),'wb').write(out)
    print(cid, len(out))

if __name__ == '__main__':
    for cid, shapes in ITEMS.items(): build(cid, shapes)
