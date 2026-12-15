import json,struct,io,os
from PIL import Image
src=os.path.expanduser("~/workspace/proactivity/house-raid-demo/mobile/room-v10-decimated.glb")
dst=os.path.expanduser("~/workspace/proactivity/house-raid-demo/mobile/room-v10-mobile.glb")
d=open(src,'rb').read(); ln=struct.unpack('<I',d[12:16])[0]; g=json.loads(d[20:20+ln])
off=20+ln; bln=struct.unpack('<I',d[off:off+4])[0]; binchunk=d[off+8:off+8+bln]
bvs=g['bufferViews']
# extract each bufferView bytes, replace images
data=[bytearray(binchunk[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']]) for bv in bvs]
big_surfaces=('wood_floor','beige_wall','dirty_carpet','rough_linen','floor')
img_before=img_after=0
for im in g.get('images',[]):
    i=im['bufferView']; raw=bytes(data[i]); img_before+=len(raw)
    name=(im.get('name') or '').lower()
    is_data=any(k in name for k in ('_nor','normal','rough','_arm'))
    cap=256 if is_data else (1024 if any(k in name for k in big_surfaces) else 512)
    img=Image.open(io.BytesIO(raw)); has_alpha=img.mode in ('RGBA','LA') or (img.mode=='P' and 'transparency' in img.info)
    if max(img.size)>cap:
        img.thumbnail((cap,cap),Image.LANCZOS)
    buf=io.BytesIO()
    if has_alpha:
        img.convert('RGBA').save(buf,'PNG',optimize=True); im['mimeType']='image/png'
    else:
        img.convert('RGB').save(buf,'JPEG',quality=74 if is_data else 80,optimize=True,progressive=False); im['mimeType']='image/jpeg'
    data[i]=bytearray(buf.getvalue()); img_after+=len(data[i])
# rebuild binary with 4-byte alignment
newbin=bytearray()
for bv,chunk in zip(bvs,data):
    while len(newbin)%4: newbin.append(0)
    bv['byteOffset']=len(newbin); bv['byteLength']=len(chunk); newbin+=chunk
while len(newbin)%4: newbin.append(0)
g['buffers'][0]['byteLength']=len(newbin)
js=json.dumps(g,separators=(',',':')).encode()
while len(js)%4: js+=b' '
total=12+8+len(js)+8+len(newbin)
with open(dst,'wb') as f:
    f.write(struct.pack('<III',0x46546C67,2,total)); f.write(struct.pack('<II',len(js),0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II',len(newbin),0x004E4942)); f.write(newbin)
print(f"images {img_before/1048576:.2f}MB -> {img_after/1048576:.2f}MB")
print(f"glb {len(d)/1048576:.2f}MB -> {total/1048576:.2f}MB")
