#!/usr/bin/env python3
"""Build modern ultra-thin LCD TV GLB (replaces CRT Television_01 asset).

Model units: width 0.62, height 0.45, panel depth 0.028 (x1.7 in game
=> ~105cm wide 16:9 panel, ~5cm thick). Front faces -Z (catalog rotY=PI).
Screen texture: deep-blue gradient with diagonal reflection band.
Writes assets/furniture/tv.glb; run blender/repack_plain_glb.py after.
"""
import io, json, os, struct
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def screen_texture():
    w, h = 512, 288
    img = Image.new('RGB', (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = (x / w) * 0.55 + (1 - y / h) * 0.45
            r = int(6 + 22 * t); g = int(24 + 52 * t); b = int(48 + 78 * t)
            # diagonal reflection band
            d = abs((x * 0.62 + y) - w * 0.52) / w
            if d < 0.16:
                k = (1 - d / 0.16) * 0.38
                r += int((190 - r) * k); g += int((215 - g) * k); b += int((235 - b) * k)
            px[x, y] = (r, g, b)
    d = ImageDraw.Draw(img)
    d.ellipse([w*0.72, h*0.16, w*0.86, h*0.42], fill=(38, 92, 128))  # soft glow blob
    buf = io.BytesIO(); img.save(buf, 'JPEG', quality=88)
    return buf.getvalue()

# box: center, dims, material index
BOXES = [
    ((0, 0.270, 0),        (0.620, 0.360, 0.028), 0),  # thin panel / bezel
    ((0, 0.272, -0.016),   (0.588, 0.328, 0.006), 1),  # screen (front -Z)
    ((0, 0.245, 0.020),    (0.300, 0.180, 0.012), 0),  # rear electronics bump
    ((0, 0.058, 0.012),    (0.085, 0.085, 0.030), 2),  # neck
    ((0, 0.009, -0.010),   (0.430, 0.018, 0.175), 2),  # blade base
    ((0.265, 0.098, -0.016), (0.010, 0.006, 0.004), 3),  # power LED
]
MATERIALS = [
    {"name": "tvframe", "pbrMetallicRoughness": {"baseColorFactor": [0.045, 0.036, 0.030, 1], "metallicFactor": 0.1, "roughnessFactor": 0.45}},
    {"name": "screen", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": 0.18},
     "emissiveFactor": [0.05, 0.10, 0.16]},
    {"name": "tvstand", "pbrMetallicRoughness": {"baseColorFactor": [0.10, 0.075, 0.055, 1], "metallicFactor": 0.35, "roughnessFactor": 0.4}},
    {"name": "led", "pbrMetallicRoughness": {"baseColorFactor": [0.1, 0.5, 0.35, 1], "roughnessFactor": 0.4},
     "emissiveFactor": [0.1, 0.7, 0.45]},
]

def box_geom(c, d):
    x, y, z = c; dx, dy, dz = d[0]/2, d[1]/2, d[2]/2
    # 24 verts, faces: -Z front, +Z back, -X, +X, +Y, -Y
    faces = [
        ((0,0,-1), [(-dx,-dy,-dz),(dx,-dy,-dz),(dx,dy,-dz),(-dx,dy,-dz)]),
        ((0,0, 1), [(dx,-dy,dz),(-dx,-dy,dz),(-dx,dy,dz),(dx,dy,dz)]),
        ((-1,0,0), [(-dx,-dy,dz),(-dx,-dy,-dz),(-dx,dy,-dz),(-dx,dy,dz)]),
        ((1,0, 0), [(dx,-dy,-dz),(dx,-dy,dz),(dx,dy,dz),(dx,dy,-dz)]),
        ((0,1, 0), [(-dx,dy,-dz),(dx,dy,-dz),(dx,dy,dz),(-dx,dy,dz)]),
        ((0,-1,0), [(-dx,-dy,dz),(dx,-dy,dz),(dx,-dy,-dz),(-dx,-dy,-dz)]),
    ]
    pos, nor, uv, idx = [], [], [], []
    for fi, (n, vs) in enumerate(faces):
        base = len(pos) // 3
        for j, v in enumerate(vs):
            pos += [x+v[0], y+v[1], z+v[2]]; nor += list(n)
            uv += [(0,1),(1,1),(1,0),(0,0)][j]
        idx += [base, base+1, base+2, base, base+2, base+3]
    return pos, nor, uv, idx

def main():
    binb = bytearray(); views = []; accessors = []
    def add(data, target=None):
        while len(binb) % 4: binb.append(0)
        off = len(binb); binb.extend(data)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), **({"target": target} if target else {})})
        return len(views) - 1
    prims = []
    for c, d, mat in BOXES:
        pos, nor, uv, idx = box_geom(c, d)
        pv = add(struct.pack('<%df' % len(pos), *pos), 34962)
        nv = add(struct.pack('<%df' % len(nor), *nor), 34962)
        tv = add(struct.pack('<%df' % len(uv), *uv), 34962)
        iv = add(struct.pack('<%dH' % len(idx), *idx), 34963)
        xs, ys, zs = pos[0::3], pos[1::3], pos[2::3]
        accessors += [
            {"bufferView": pv, "componentType": 5126, "count": len(pos)//3, "type": "VEC3",
             "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]},
            {"bufferView": nv, "componentType": 5126, "count": len(nor)//3, "type": "VEC3"},
            {"bufferView": tv, "componentType": 5126, "count": len(uv)//2, "type": "VEC2"},
            {"bufferView": iv, "componentType": 5123, "count": len(idx), "type": "SCALAR"},
        ]
        a = len(accessors) - 4
        prims.append({"attributes": {"POSITION": a, "NORMAL": a+1, "TEXCOORD_0": a+2},
                      "indices": a+3, "material": mat})
    tex = screen_texture()
    tv_ = add(tex)
    g = {"asset": {"version": "2.0", "generator": "maopi lcd tv"},
         "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": "tv_lcd"}],
         "meshes": [{"name": "tv_lcd", "primitives": prims}],
         "materials": MATERIALS,
         "textures": [{"source": 0}], "images": [{"bufferView": tv_, "mimeType": "image/jpeg"}],
         "accessors": accessors, "bufferViews": views,
         "buffers": [{"byteLength": len(binb)}]}
    js = json.dumps(g, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    while len(binb) % 4: binb.append(0)
    total = 12 + 8 + len(js) + 8 + len(binb)
    out = (struct.pack('<III', 0x46546C67, 2, total)
           + struct.pack('<II', len(js), 0x4E4F534A) + js
           + struct.pack('<II', len(binb), 0x004E4942) + bytes(binb))
    path = os.path.join(ROOT, 'assets/furniture/tv.glb')
    open(path, 'wb').write(out)
    print('tv.glb', len(out), 'bytes; panel 0.62x0.36x0.028')

if __name__ == '__main__':
    main()
