#!/usr/bin/env python3
"""Repack furniture GLBs as the plainest possible glTF 2.0.

Why: the user preview sandbox fails to load every textured furniture item
(1% / load-failed) while untextured items load fine. The compressed assets
required EXT_meshopt_compression + KHR_mesh_quantization and the loader's
ImageBitmapLoader fetch(blob:) texture path. To maximise compatibility we
ship core-spec-only GLBs:

  * no extensionsUsed / extensionsRequired at all (material extensions
    such as emissive-strength / ior / specular are baked or dropped)
  * POSITION float32, NORMAL int8 normalized, TEXCOORD_0 uint16 normalized
    (all core glTF accessor types, no quantization extension)
  * indices at the smallest unsigned width that fits
  * TEXCOORD_0 dropped on primitives whose material has no texture
  * textures resized to <=256px JPEG (PNG only when real alpha exists)
  * exact-duplicate vertices welded after attribute quantization

Usage: python3 blender/repack_plain_glb.py
Reads  assets/furniture/<id>.glb
Writes assets/furniture/plain/<id>.glb and re-embeds base64 into
src/index.html ASSETS (thumbs untouched).
"""
import base64
import io
import json
import os
import re
import struct

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IDS = ['sofa', 'coffee_table', 'armchair', 'rug', 'floor_lamp', 'plant',
       'bed', 'wardrobe', 'bookshelf', 'dining_table', 'dining_chair',
       'tv', 'tv_console', 'side_table', 'pillows', 'basket', 'desk',
       'drawer', 'duck', 'football', 'cat_tree',
       'boombox','ukulele','cat_statue','vase','desk_lamp','console',
       'wall_clock','mirror','books','trash_can','aircon','laptop','bowl',
       'alarm_clock','wardrobe2','rocking_chair','stove','suitcase','photo_frame',
       'fridge','washer','dumbbell','yoga_mat','cat_bed','mug','plush','shoe_cabinet',
       'wind_chime','wall_sticker','mosquito_net','hula_hoop','keychain','car_model','fish_tank','pillow_doll','desk_calendar','aroma','succulent','headphones','figure','trophy','jump_rope','pet_bowl','cat_scratcher','poster','led_strip','basketball','tissue_box','slippers','hanging_chair','vanity','cosmetics','clothes_rack',
       'robot_vacuum','air_purifier','floor_fan','sideboard','nightstand','pillow','blanket','humidifier','rice_cooker','air_fryer','microwave','coffee_machine','knife_block','spice_rack','storage_box','shelf_rack','hanger_set','makeup_box','key_holder','shoe_rack','ceiling_lamp','pendant_lamp','bedside_lamp','night_light','sensor_light','eye_lamp','sunset_lamp','wall_lamp','string_lights','mirror_light','wall_art','flower_bouquet','dog_bed','pet_mat','auto_feeder','litter_box','pet_toy','leash','resistance_band','massage_gun','foam_roller','badminton','table_tennis','exercise_bike','keyboard','mouse','monitor','gaming_chair','speaker','webcam','headset_stand','aircon_floor','desktop_pc','sofa2','sofa_l','bed_single','bunk_bed','fridge_single','fridge_double','washer_top','round_table','lounge_chair',
       'linen_curtain','sheer_curtain','blackout_curtain','roman_blind','roller_blind','venetian_blind','quilt_cotton','down_quilt','summer_quilt','bed_sheet_set','pillowcase_set','mattress_pad','knit_throw','bath_towel_set','cotton_towel','bathrobe','pajama_set','shirt_hanging','dress_hanging','coat_hanging','jacket_hanging','pants_hanger','skirt_hanging','scarf_rack','hat_stand','laundry_basket','ironing_board','garment_steamer','rice_bag','flour_jar','noodle_tin','egg_tray','milk_cartons','juice_bottles','tea_set','coffee_cups','wine_glasses','dinner_plates','soup_pot','frying_pan','wok','steamer_pot','kettle','toaster','blender','juicer','fruit_bowl','bread_box','cookie_jar','spice_jars','oil_bottles','cutting_board','dish_rack','chopstick_holder','lunch_box','thermos','shoe_rack_tier','shoe_bench','umbrella_stand','coat_rack','towel_rack','paper_stand','detergent_set','cleaning_caddy','mop_bucket','broom_dustpan','vacuum_stick','drying_rack','woven_basket','drawer_organizer','underbed_box','vacuum_bags','first_aid_box','sewing_kit','tool_box','step_ladder','desk_fan','heater','dehumidifier','water_dispenser','makeup_mirror','hair_dryer','toothbrush_set','body_scale','bookends','desk_organizer','cable_box','door_mat','sneakers','leather_shoes','boots','sandals','high_heels','backpack','tote_bag','handbag','crossbody_bag','wallet','folding_umbrella','long_umbrella','sunglasses_case','travel_pouch','packing_cubes','neck_pillow','travel_mug','bike_helmet','kick_scooter','skateboard','luggage_tags','key_tray','picnic_basket','travel_blanket']

CT = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def parse_glb(raw):
    assert raw[:4] == b'glTF'
    ln = struct.unpack('<I', raw[12:16])[0]
    g = json.loads(raw[20:20 + ln])
    off = 20 + ln
    bln = struct.unpack('<I', raw[off:off + 4])[0]
    return g, raw[off + 8:off + 8 + bln]


def acc_data(g, binchunk, ai):
    a = g['accessors'][ai]
    bv = g['bufferViews'][a['bufferView']]
    dt = np.dtype(CT[a['componentType']])
    n = NC[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', dt.itemsize * n)
    raw = np.frombuffer(binchunk, dtype=np.uint8, offset=off,
                        count=stride * a['count'])
    arr = raw.reshape(a['count'], stride)[:, :dt.itemsize * n]
    return arr.copy().view(dt).reshape(a['count'], n)


def material_has_texture(mat):
    if not mat:
        return False
    pbr = mat.get('pbrMetallicRoughness', {})
    slots = [pbr.get('baseColorTexture'), pbr.get('metallicRoughnessTexture'),
             mat.get('normalTexture'), mat.get('occlusionTexture'),
             mat.get('emissiveTexture')]
    return any(slots)


def clean_material(mat):
    mat = json.loads(json.dumps(mat))
    ext = mat.pop('extensions', {})
    # Bake emissive strength into emissiveFactor (clamped to spec range).
    strength = ext.get('KHR_materials_emissive_strength', {}).get('emissiveStrength')
    if strength and 'emissiveFactor' in mat:
        mat['emissiveFactor'] = [min(1.0, c * strength)
                                 for c in mat['emissiveFactor']]
    return mat


class Builder:
    def __init__(self):
        self.bin = bytearray()
        self.buffer_views = []
        self.accessors = []

    def add_view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        bv = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            bv['target'] = target
        self.bin += data
        self.buffer_views.append(bv)
        return len(self.buffer_views) - 1

    def add_accessor(self, arr, comp_type, acc_type, normalized=False,
                     target=None, minmax=False):
        view = self.add_view(arr.tobytes(), target)
        acc = {'bufferView': view, 'componentType': comp_type,
               'count': int(arr.shape[0]), 'type': acc_type}
        if normalized:
            acc['normalized'] = True
        if minmax:
            acc['min'] = [float(x) for x in arr.min(axis=0)]
            acc['max'] = [float(x) for x in arr.max(axis=0)]
        self.accessors.append(acc)
        return len(self.accessors) - 1


def repack(g, binchunk):
    b = Builder()
    out = {k: json.loads(json.dumps(g[k])) for k in
           ('asset', 'scene', 'scenes', 'nodes') if k in g}
    out['asset'] = {'version': '2.0', 'generator': 'maopi plain repack'}
    if 'materials' in g:
        out['materials'] = [clean_material(m) for m in g['materials']]
    if 'samplers' in g:
        out['samplers'] = g['samplers']
    if 'textures' in g:
        out['textures'] = g['textures']

    # Images first (bufferView indices are referenced from images).
    if 'images' in g:
        images = []
        for im in g['images']:
            bv = g['bufferViews'][im['bufferView']]
            data = binchunk[bv.get('byteOffset', 0):
                            bv.get('byteOffset', 0) + bv['byteLength']]
            img = Image.open(io.BytesIO(data))
            has_alpha = img.mode in ('RGBA', 'LA') and \
                img.getchannel('A').getextrema()[0] < 255
            img.thumbnail((160, 160), Image.LANCZOS)
            buf = io.BytesIO()
            if has_alpha:
                img.convert('RGBA').save(buf, 'PNG', optimize=True)
                mime = 'image/png'
            else:
                img.convert('RGB').save(buf, 'JPEG', quality=58,
                                        optimize=True, progressive=False)
                mime = 'image/jpeg'
            view = b.add_view(buf.getvalue())
            entry = {'bufferView': view, 'mimeType': mime}
            if im.get('name'):
                entry['name'] = im['name']
            images.append(entry)
        out['images'] = images

    meshes = []
    for mesh in g.get('meshes', []):
        prims = []
        for p in mesh['primitives']:
            mat = g['materials'][p['material']] if 'material' in p else None
            pos = acc_data(g, binchunk, p['attributes']['POSITION']).astype(np.float32)
            cols = {'POSITION': pos}
            if 'NORMAL' in p['attributes']:
                n = acc_data(g, binchunk, p['attributes']['NORMAL']).astype(np.float64)
                n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
                cols['NORMAL'] = np.clip(np.round(n * 127), -127, 127).astype(np.int8)
            if 'TEXCOORD_0' in p['attributes'] and material_has_texture(mat):
                uv = acc_data(g, binchunk, p['attributes']['TEXCOORD_0']).astype(np.float64)
                uv = uv - np.floor(uv)  # default wrap is repeat
                cols['TEXCOORD_0'] = np.clip(np.round(uv * 65535), 0, 65535).astype(np.uint16)
            if 'COLOR_0' in p['attributes']:
                c = acc_data(g, binchunk, p['attributes']['COLOR_0']).astype(np.float64)
                if c.max() > 1.0:
                    c = c / 255.0
                cols['COLOR_0'] = np.clip(np.round(c * 255), 0, 255).astype(np.uint8)
            if 'indices' in p:
                idx = acc_data(g, binchunk, p['indices']).reshape(-1).astype(np.int64)
            else:
                idx = np.arange(len(pos), dtype=np.int64)

            # Weld near-duplicates: 8mm position grid + coarse normal/uv in
            # the key so shading and texture seams survive. Representative
            # attributes are cluster averages; degenerate triangles dropped.
            cell = 0.016
            key_cols = [np.floor(pos.astype(np.float64) / cell)]
            if 'NORMAL' in cols:
                key_cols.append(np.round(cols['NORMAL'].astype(np.float64) / 127 * 7))
            if 'TEXCOORD_0' in cols:
                key_cols.append(np.round(cols['TEXCOORD_0'].astype(np.float64) / 65535 * 48))
            if 'COLOR_0' in cols:
                key_cols.append(np.round(cols['COLOR_0'].astype(np.float64) / 255 * 15))
            key = np.hstack(key_cols)
            _, inverse = np.unique(key, axis=0, return_inverse=True)
            ncl = int(inverse.max()) + 1 if len(inverse) else 0
            counts = np.bincount(inverse, minlength=ncl).astype(np.float64)
            avg = {}
            for name, arr in cols.items():
                a = arr.astype(np.float64)
                s = np.zeros((ncl, a.shape[1]))
                np.add.at(s, inverse, a)
                avg[name] = s / counts[:, None]
            cols['POSITION'] = avg['POSITION'].astype(np.float32)
            if 'NORMAL' in cols:
                n = avg['NORMAL']
                n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
                cols['NORMAL'] = np.clip(np.round(n * 127), -127, 127).astype(np.int8)
            if 'TEXCOORD_0' in cols:
                cols['TEXCOORD_0'] = np.clip(np.round(avg['TEXCOORD_0']),
                                             0, 65535).astype(np.uint16)
            if 'COLOR_0' in cols:
                cols['COLOR_0'] = np.clip(np.round(avg['COLOR_0']),
                                          0, 255).astype(np.uint8)
            keep = np.arange(ncl)
            idx = inverse[idx]
            if p.get('mode', 4) == 4 and len(idx) % 3 == 0:
                tris = idx.reshape(-1, 3)
                ok = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) \
                    & (tris[:, 0] != tris[:, 2])
                idx = tris[ok].reshape(-1)

            attrs = {}
            attrs['POSITION'] = b.add_accessor(
                cols['POSITION'][keep], 5126, 'VEC3', target=34962, minmax=True)
            if 'NORMAL' in cols:
                attrs['NORMAL'] = b.add_accessor(
                    cols['NORMAL'][keep], 5120, 'VEC3', normalized=True, target=34962)
            if 'TEXCOORD_0' in cols:
                attrs['TEXCOORD_0'] = b.add_accessor(
                    cols['TEXCOORD_0'][keep], 5123, 'VEC2', normalized=True, target=34962)
            if 'COLOR_0' in cols:
                ncomp = cols['COLOR_0'].shape[1]
                attrs['COLOR_0'] = b.add_accessor(
                    cols['COLOR_0'][keep], 5121,
                    'VEC4' if ncomp == 4 else 'VEC3', normalized=True, target=34962)
            prim = {'attributes': attrs}
            if 'material' in p:
                prim['material'] = p['material']
            if p.get('mode', 4) != 4:
                prim['mode'] = p['mode']
            vmax = int(idx.max()) if len(idx) else 0
            if vmax < 256:
                idx_arr, ct = idx.astype(np.uint8), 5121
            elif vmax < 65536:
                idx_arr, ct = idx.astype(np.uint16), 5123
            else:
                idx_arr, ct = idx.astype(np.uint32), 5125
            prim['indices'] = b.add_accessor(
                idx_arr.reshape(-1, 1), ct, 'SCALAR', target=34963)
            prims.append(prim)
        m = {'primitives': prims}
        if mesh.get('name'):
            m['name'] = mesh['name']
        meshes.append(m)
    out['meshes'] = meshes
    out['accessors'] = b.accessors
    out['bufferViews'] = b.buffer_views
    while len(b.bin) % 4:
        b.bin.append(0)
    out['buffers'] = [{'byteLength': len(b.bin)}]

    js = json.dumps(out, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    total = 12 + 8 + len(js) + 8 + len(b.bin)
    return (struct.pack('<III', 0x46546C67, 2, total)
            + struct.pack('<II', len(js), 0x4E4F534A) + js
            + struct.pack('<II', len(b.bin), 0x004E4942) + bytes(b.bin))


def main():
    plain_dir = os.path.join(ROOT, 'assets/furniture/plain')
    os.makedirs(plain_dir, exist_ok=True)
    html_path = os.path.join(ROOT, 'src/index.html')
    html = open(html_path).read()
    total_old = total_new = 0
    for fid in IDS:
        raw = open(os.path.join(ROOT, 'assets/furniture', fid + '.glb'), 'rb').read()
        g, binchunk = parse_glb(raw)
        packed = repack(g, binchunk)
        # sanity: no extensions anywhere in the JSON chunk
        ln = struct.unpack('<I', packed[12:16])[0]
        js = packed[20:20 + ln].decode()
        assert 'extensionsRequired' not in js and 'extensionsUsed' not in js, fid
        assert 'EXT_meshopt' not in js and 'KHR_mesh_quantization' not in js, fid
        assert 'EXT_texture_webp' not in js and 'image/webp' not in js, fid
        open(os.path.join(plain_dir, fid + '.glb'), 'wb').write(packed)
        b64 = base64.b64encode(packed).decode()
        html, n = re.subn(r'("%s":\{"glb":")[A-Za-z0-9+/=]+(")' % fid,
                          lambda m: m.group(1) + b64 + m.group(2), html)
        assert n == 1, fid
        total_old += len(raw)
        total_new += len(packed)
        print(f'{fid:14s} {len(raw):7d} -> {len(packed):7d}')
    open(html_path, 'w').write(html)
    print(f'TOTAL glb {total_old} -> {total_new} bytes; '
          f'index.html {len(html)} bytes')


if __name__ == '__main__':
    main()
