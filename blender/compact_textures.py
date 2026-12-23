"""Fold identical texture descriptors without changing image data or material bindings."""
import json,struct
from pathlib import Path
def compact(file):
    buf=file.read_bytes()
    length=struct.unpack_from('<I',buf,12)[0]
    scene=json.loads(buf[20:20+length])
    entries=scene['textures']
    unique=[]
    remap={}
    for i,tex in enumerate(entries):
        if tex not in unique:unique.append(tex)
        remap[i]=unique.index(tex)
    def visit(node):
        if isinstance(node,list):
            for child in node:visit(child)
        elif isinstance(node,dict):
            for key,value in node.items():
                if key.endswith('Texture') and isinstance(value,dict) and 'index' in value:
                    value['index']=remap[value['index']]
                else:visit(value)
    visit(scene['materials'])
    scene['textures']=unique
    meta=json.dumps(scene,separators=(',',':')).encode()
    meta+=b' '*(-len(meta)%4)
    payload=buf[20+length:]
    file.write_bytes(struct.pack('<4sIII4s',b'glTF',2,20+len(meta)+len(payload),len(meta),b'JSON')+meta+payload)
if __name__=='__main__':compact(Path(__file__).with_name('apartment-mobile.glb'))
