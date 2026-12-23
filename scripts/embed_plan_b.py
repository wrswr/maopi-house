from pathlib import Path
import base64,json,io,struct
from PIL import Image
p=Path('src/index.html')
s=p.read_text(encoding='utf8')
def b64(b):return base64.b64encode(b).decode()
def packed(f):
    d=f.read_bytes()
    ln=struct.unpack_from('<I',d,12)[0]
    g=json.loads(d[20:20+ln]);data=d[28+ln:];chunk=bytearray()
    imgs={im['bufferView']:im for im in g.get('images',[])}
    for i,v in enumerate(g['bufferViews']):
        k=v.get('byteOffset',0);raw=data[k:k+v['byteLength']]
        if i in imgs and len(raw)>65000:
            im=Image.open(io.BytesIO(raw))
            if 'A' not in im.getbands() or im.getchannel('A').getextrema()==(255,255):
                out=io.BytesIO();im.convert('RGB').save(out,'JPEG',quality=91,optimize=True,subsampling=0)
                if len(out.getvalue())<len(raw):raw=out.getvalue();imgs[i]['mimeType']='image/jpeg'
        v['byteOffset']=len(chunk);v['byteLength']=len(raw);chunk+=raw;chunk+=bytes(-len(chunk)%4)
    g['buffers'][0]['byteLength']=len(chunk)
    meta=json.dumps(g,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4)
    return b64(struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(chunk),len(meta),b'JSON')+meta+struct.pack('<I4s',len(chunk),b'BIN\0')+chunk)
folder=Path('blender/fixtures')
goods=json.loads((folder/'goods.json').read_text(encoding='utf8'))
data={g['id']:dict(glb=packed(folder/(g['id']+'.glb')),thumb='data:image/png;base64,'+b64((folder/(g['id']+'.png')).read_bytes())) for g in goods}
assets='// PLAN_B_ASSETS\nconst PLAN_B_GLB="'+packed(Path('blender/plan-b-complete.glb'))+'";\nObject.assign(ASSETS,'+json.dumps(data)+');\nCATALOG.push(...'+json.dumps(goods,ensure_ascii=False)+');\n// END_PLAN_B_ASSETS\n'
if '// PLAN_B_ASSETS' in s:s=s[:s.index('// PLAN_B_ASSETS')]+s[s.index('// END_PLAN_B_ASSETS')+len('// END_PLAN_B_ASSETS\n'):]
s=s.replace('const META={sofa:',assets+'const META={sofa:')
p.write_bytes(s.encode())
print(len(assets))
