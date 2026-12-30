"""Embed the Blender festival collection in the single-file game. Idempotent."""
import base64, io, json, re, struct
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
page=ROOT/'src/index.html'
s=page.read_text(encoding='utf-8')
meta=json.loads((ROOT/'blender/festival-collection.json').read_text(encoding='utf-8'))
assert len(meta)>=50 and len({m['id'] for m in meta})==len(meta)

def inline_glb(raw):
    """Drop unused UV streams for textureless catalog copies. Keep author GLBs intact."""
    size=struct.unpack_from('<I',raw,12)[0]
    g=json.loads(raw[20:20+size])
    assert not g.get('images') and not g.get('animations')
    bin_start=20+size+8; binary=raw[bin_start:]
    used=set()
    for mesh in g['meshes']:
        for p in mesh['primitives']:
            p['attributes'].pop('TEXCOORD_0',None)
            used.update(p['attributes'].values())
            if 'indices' in p: used.add(p['indices'])
    acc_map={old:new for new,old in enumerate(sorted(used))}
    accessors=[g['accessors'][i] for i in sorted(used)]
    views_used=sorted({a['bufferView'] for a in accessors})
    view_map={old:new for new,old in enumerate(views_used)}
    out=bytearray(); views=[]
    for i in views_used:
        v=dict(g['bufferViews'][i]); start=v.get('byteOffset',0)
        while len(out)%4: out.append(0)
        v['byteOffset']=len(out); out.extend(binary[start:start+v['byteLength']]); views.append(v)
    for a in accessors: a['bufferView']=view_map[a['bufferView']]
    for mesh in g['meshes']:
        for p in mesh['primitives']:
            p['attributes']={k:acc_map[v] for k,v in p['attributes'].items()}
            if 'indices' in p: p['indices']=acc_map[p['indices']]
    g['accessors']=accessors;g['bufferViews']=views;g['buffers']=[{'byteLength':len(out)}]
    while len(out)%4: out.append(0)
    js=json.dumps(g,separators=(',',':')).encode()
    while len(js)%4: js+=b' '
    return (struct.pack('<III',0x46546c67,2,12+8+len(js)+8+len(out))
            +struct.pack('<II',len(js),0x4e4f534a)+js
            +struct.pack('<II',len(out),0x004e4942)+out)

# Remove our previous registrations only.
s=re.sub(r'/\* FESTIVAL_ASSETS_BEGIN \*/.*?/\* FESTIVAL_ASSETS_END \*/', '', s, flags=re.S)
s=re.sub(r'/\* FESTIVAL_CATALOG_BEGIN \*/.*?/\* FESTIVAL_CATALOG_END \*/', '', s, flags=re.S)
s=re.sub(r'/\* FESTIVAL_PHYS_BEGIN \*/.*?/\* FESTIVAL_PHYS_END \*/', '', s, flags=re.S)
s=re.sub(r'/\* FESTIVAL_WALL_BEGIN \*/.*?/\* FESTIVAL_WALL_END \*/', '', s, flags=re.S)
s=re.sub(r'/\* FESTIVAL_NEW_BEGIN \*/.*?/\* FESTIVAL_NEW_END \*/', '', s, flags=re.S)
assets=[]; catalog=[]; phys=[]; wall=[]
for m in meta:
    cid=m['id']; raw=(ROOT/'assets/furniture'/(cid+'.glb')).read_bytes()
    assert raw[:4]==b'glTF' and len(raw)<=200*1024, (cid,len(raw))
    im=Image.open(ROOT/'blender/festival-thumbs'/(cid+'.png')).convert('RGB')
    buf=io.BytesIO(); im.save(buf,format='JPEG',quality=80,optimize=True)
    enc=lambda v:base64.b64encode(v).decode('ascii')
    assets.append(json.dumps(cid)+':'+json.dumps({'glb':enc(inline_glb(raw)),'thumb':'data:image/jpeg;base64,'+enc(buf.getvalue())},separators=(',',':')))
    cost=8 if m['group']=='wall' else 14 if m['group']=='light' else 12 if m['group']=='table' else 22
    catalog.append("{id:'%s',name:'%s',cat:'春节元宵',cost:%d,coin:%d,scale:1,hp:3}"%(cid,m['name'],cost,cost*19))
    x,y,z=m['dimensions_xyz']
    phys.append('%s:{foot:[%.3f,%.3f],sup:null}'%(cid,max(.05,x),max(.025,y)))
    if m['group']=='wall': wall.append('%s:%.2f'%(cid,1.05 if 'couplet' in cid else 1.35))

def insert(anchor,addition):
    global s
    assert s.count(anchor)==1, (anchor,s.count(anchor))
    s=s.replace(anchor,anchor+addition,1)

# Prefixes include trailing commas so the existing entries remain untouched.
insert('};\nconst CATALOG=[', '/* FESTIVAL_CATALOG_BEGIN */'+','.join(catalog)+',/* FESTIVAL_CATALOG_END */')
# Assets must be inside the ASSETS object, immediately before its closing brace.
anchor='};\nconst CATALOG=['
pos=s.index(anchor)
s=s[:pos]+'/* FESTIVAL_ASSETS_BEGIN */,'+','.join(assets)+'/* FESTIVAL_ASSETS_END */'+s[pos:]
insert('const PHYS={','/* FESTIVAL_PHYS_BEGIN */'+','.join(phys)+',/* FESTIVAL_PHYS_END */')
insert('const WALL_ITEMS={','/* FESTIVAL_WALL_BEGIN */'+','.join(wall)+',/* FESTIVAL_WALL_END */')
insert('const NEW_IDS=[','/* FESTIVAL_NEW_BEGIN */'+','.join("'%s'"%m['id'] for m in meta)+',/* FESTIVAL_NEW_END */')
if "'春节元宵'" not in re.search(r'const HALL_CATS=\[[^\]]+\]',s).group():
    s=s.replace("const HALL_CATS=['全部',","const HALL_CATS=['全部','春节元宵',",1)
page.write_text(s,encoding='utf-8',newline='\n')
print('Registered',len(meta),'festival items. HTML bytes',len(s.encode('utf-8')))
