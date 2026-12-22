"""Bake the industrial and archaeological terrain kits into one GLB."""
import sys
sys.dont_write_bytecode=True
from pathlib import Path
import json,struct
import numpy as np
from patina import texture_maps
import forge
import stoneworks,settlements,instruments,infrastructure

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
SHEETS=ROOT/'docs/maps/terrain-art'
TARGET=ROOT/'assets/environment/atlas/01/structures.glb'
def read(p):return json.loads((SHEETS/p).read_text())
catalog={k:name for entry in read('production/catalog.json') if 'D22'<=entry['group']<='D51' for k,name in entry['variants'].items()}
# Runtime recipes list the stock variants. Preserve the more specific
# installation names of the authored corridor instead of renaming its parts.
aliases={k:name for entry in read('sets/catalog.json') if not entry.get('source') for k,name in entry['members'].items()}
metadata={k:aliases.get(k,name) for k,name in catalog.items()}
(HERE/'items.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n')

data=bytearray()
doc={'asset':{'version':'2.0','generator':'Faultline / Structures 01'},'scene':0,'scenes':[{'nodes':[]}],
     'materials':[],'meshes':[],'nodes':[],'textures':[],'images':[],
     'bufferViews':[],'accessors':[],'samplers':[{'wrapS':33071,'wrapT':33071,'magFilter':9729,'minFilter':9987}]}
def append(name,record):
    idx=len(doc[name]);doc[name].append(record)
    return idx
def view(raw,target=None):
    while len(data)%4:data.append(0)
    record={'buffer':0,'byteOffset':len(data),'byteLength':len(raw)}
    if target:record['target']=target
    data.extend(raw)
    return append('bufferViews',record)
def accessor(array,kind,code,components,normalize=False,bounds=False):
    record={'componentType':code,'type':components,'count':len(array)}
    if normalize:record['normalized']=True
    if bounds:record.update(min=array.min(0).tolist(),max=array.max(0).tolist())
    a=array.astype(kind)
    if components!='SCALAR':
        stride=(a.itemsize*a.shape[1]+3)//4*4
        if stride!=a.itemsize*a.shape[1]:
            a=np.pad(a,((0,0),(0,1)))
        rec=view(a.tobytes(),34962)
        doc['bufferViews'][rec]['byteStride']=stride
    else:rec=view(a.tobytes(),34963)
    record['bufferView']=rec
    return append('accessors',record)

def materials():
    for stone in (False,True):
        name='Votive sandstone & canvas' if stone else 'Gunmetal & enamel'
        ids=[]
        for tag,buf in zip(['base','normal','rough-metal'],texture_maps(stone)):
            k=append('images',{'name':name+' / '+tag,'mimeType':'image/jpeg','bufferView':view(buf)})
            ids.append(append('textures',{'source':k,'sampler':0}))
        append('materials',{'name':name,'doubleSided':True,
              'pbrMetallicRoughness':{'baseColorTexture':{'index':ids[0]},'metallicRoughnessTexture':{'index':ids[2]}},
              'normalTexture':{'index':ids[1],'scale':1.22 if stone else 1.16}})
    for name,glow in [('Navigation amber',[.85,.39,.058]),('Pulse glass',[.043,.68,.72]),('Signal red',[.88,.086,.032])]:
        append('materials',{'name':name,'emissiveFactor':glow,'doubleSided':True,
                             'pbrMetallicRoughness':{'roughnessFactor':.38,'metallicFactor':.085}})

def geometry(name,parts):
    meshes=[];tri=0
    for material,(v,ix) in parts.items():
        attrib={'POSITION':accessor(v[:,:3],'<f4',5126,'VEC3',bounds=True),
                'NORMAL':accessor(v[:,3:6],'i1',5120,'VEC3',True),
                'TEXCOORD_0':accessor(v[:,6:8],'<u2',5123,'VEC2',True),
                'COLOR_0':accessor(np.column_stack((v[:,8:],np.full(len(v),255))),'u1',5121,'VEC4',True)}
        indices=accessor(ix,'<u2',5123,'SCALAR') if len(v)<65535 else accessor(ix,'<u4',5125,'SCALAR')
        meshes.append({'material':material,'attributes':attrib,'indices':indices})
        tri+=len(ix)//3
    return append('meshes',{'name':name+'-assembly','primitives':meshes}),tri

def produce(code):
    group=int(code[1:3]);variant=int(code[-2:])
    forge.begin(code)
    kit=stoneworks if group<=29 else settlements if group<=37 else instruments if group<=44 else infrastructure
    getattr(kit,'build'+str(group))(variant)
    parts=forge.finish()
    nodes={};tri=0
    for key,part in parts.items():
        name=code if key is None else code+'-'+key
        node={'name':name}
        if part['geometry']:
            node['mesh'],count=geometry(name,part['geometry'])
            tri+=count
        nodes[key]=append('nodes',node)
        if key is None:
            node['extras']={'nameZh':catalog[code],'detailZh':metadata[code]}
            doc['scenes'][0]['nodes'].append(nodes[key])
        else:
            node['translation']=part['translation']
            node['extras']={'ambient':part['ambient']}
            parent=doc['nodes'][nodes[part['parent']]]
            parent.setdefault('children',[]).append(nodes[key])
    print(code,metadata[code],tri,','.join(k for k in parts if k))
    return tri

def chunk(fmt,content,pad):
    content+=pad*((-len(content))%4)
    return struct.pack('<I4s',len(content),fmt)+content

if __name__=='__main__':
    materials()
    total=sum(produce(code) for code in catalog)
    doc['buffers']=[{'byteLength':len(data)}]
    raw=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode('utf8')
    payload=chunk(b'JSON',raw,b' ')+chunk(b'BIN\0',data,b'\0')
    TARGET.parent.mkdir(exist_ok=True,parents=True)
    TARGET.write_bytes(struct.pack('<4sII',b'glTF',2,len(payload)+12)+payload)
    print(TARGET,len(catalog),'items',total,'triangles',TARGET.stat().st_size,'bytes')

