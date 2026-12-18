"""Build the static Marine 10 GLB. Requires Python, numpy, scipy, Pillow and C++17."""
from pathlib import Path
import json, struct
import numpy as np
import hull, mantle, weapon, pack, legs
from sculpt import unit, parts
from finish import maps, pigment, surfaces, visibility, wear

dest=Path(__file__).resolve().parents[4]/'assets/units/marine/10'
# Lift the orthographic pattern off the drawing table. Floor is y=889+.082z
# in pattern coordinates, the reference view is 4.69 degrees above horizontal.
basis=np.array([[1.,0.,0.],[0.,-1.,.082],[0.,0.,1.]])


def assemble(pieces):
    xyz,n,c,tri=zip(*pieces)
    offsets=np.cumsum([0]+[len(a) for a in xyz[:-1]])
    pos=(np.vstack(xyz)-[515.,889.,0.])@basis.T
    normal=unit(np.vstack(n)@np.linalg.inv(basis))
    faces=np.vstack([t+o for t,o in zip(tri,offsets)])[:,[0,2,1]]
    return pos,normal,np.concatenate(c),faces


class GLB:
    def __init__(self):
        self.views=[]; self.arrays=[]; self.data=bytearray()
        self.obj={'asset':{'version':'2.0','generator':'Faultline | Marine 10 | sculpt'},
                  'scene':0,'scenes':[{'name':'Marine-10','nodes':[]}],
                  'nodes':[],'meshes':[],'accessors':self.arrays,'bufferViews':self.views,
                  'images':[],'textures':[],'materials':[]}
        self.nodes={};self.materials={}

    def view(self,data):
        while len(self.data)%4:self.data.append(0)
        self.views.append({'buffer':0,'byteOffset':len(self.data),'byteLength':len(data)})
        self.data.extend(data)
        return len(self.views)-1

    def accessor(self,data,kind,point=False):
        a=np.ascontiguousarray(data,dtype='<u4' if kind=='SCALAR' else '<f4')
        info={'bufferView':self.view(a.tobytes()),'componentType':5125 if kind=='SCALAR' else 5126,
              'count':len(a),'type':kind}
        if point:
            info.update(min=a.min(0).tolist(),max=a.max(0).tolist())
        self.arrays.append(info)
        return len(self.arrays)-1

    def texture(self,png,label):
        idx=len(self.obj['images'])
        self.obj['images'].append({'name':label,'mimeType':'image/png','bufferView':self.view(png)})
        self.obj['textures'].append({'source':idx})

    def material(self,name):
        if name not in self.materials:
            self.materials[name]=len(self.materials)
            _,metal,rough=surfaces[name]
            brdf={'metallicFactor':metal,'roughnessFactor':rough}
            m={'name':name,'pbrMetallicRoughness':brdf,'doubleSided':True}
            if name=='gold':
                m['emissiveFactor']=[.011,.003,.0003]
            elif name!='nick':
                brdf['baseColorTexture']={'index':0}
                brdf['metallicRoughnessTexture']={'index':1}
                m['normalTexture']={'index':2,'scale':.84 if name=='blue' else .61}
            self.obj['materials'].append(m)
        return self.materials[name]

    def primitive(self,name,mat,p,n,c,f):
        if name not in self.nodes:
            index=len(self.nodes)
            self.obj['scenes'][0]['nodes'].append(index)
            self.obj['nodes'].append({'name':name,'mesh':index})
            self.nodes[name]={'name':name,'primitives':[]}
            self.obj['meshes'].append(self.nodes[name])
        # Six projection charts. Only split at chart boundaries, preserving
        # continuous vertex normals across seams and the rolled shoulder lip.
        a,b,d=p[f[:,0]],p[f[:,1]],p[f[:,2]]
        axis=np.abs(np.cross(b-a,d-a)).argmax(1)
        order,ids=np.unique((f*3+axis[:,None]).ravel(),return_inverse=True)
        index=order//3; face=order%3
        u=p[index,(face+1)%3];v=p[index,(face+2)%3]
        uv=np.stack([u*.89-v*.455,u*.455+v*.89],1)/418.
        attributes={'POSITION':self.accessor(p[index]/370.,'VEC3',True),
                    'NORMAL':self.accessor(n[index],'VEC3'),
                    'TEXCOORD_0':self.accessor(uv,'VEC2'),
                    'COLOR_0':self.accessor(c[index],'VEC3')}
        self.nodes[name]['primitives'].append({'attributes':attributes,'mode':4,
          'indices':self.accessor(ids.ravel(),'SCALAR'),'material':self.material(mat)})

    def write(self,path):
        while len(self.data)%4:self.data.append(0)
        self.obj['buffers']=[{'byteLength':len(self.data)}]
        raw=json.dumps(self.obj,separators=(',',':'),allow_nan=False).encode()
        raw+=b' '*(-len(raw)%4)
        file=struct.pack('<4sII',b'glTF',2,28+len(raw)+len(self.data))
        file+=struct.pack('<I4s',len(raw),b'JSON')+raw+struct.pack('<I4s',len(self.data),b'BIN\x00')
        path.parent.mkdir(parents=True,exist_ok=True)
        tmp=path.with_suffix('.glb.part')
        tmp.write_bytes(file+self.data);tmp.replace(path)


def build():
    for component in (pack,hull,mantle,legs,weapon):
        component.build()
    batches={key:assemble(group) for key,group in parts.items()}
    points,normals,_,indices=zip(*batches.values())
    offsets=np.cumsum([0]+[len(p) for p in points[:-1]])
    f=np.vstack([tris+offset for offset,tris in zip(offsets,indices)])
    print('Baking',len(f),'triangles',flush=True)
    ao=visibility(np.vstack(points),np.vstack(normals),f)
    glb=GLB()
    for label,png in zip(['Alloy','Roughness-Metallic','Casting grain'],maps()):
        glb.texture(png,label)
    for start,((name,mat),(p,n,shade,idx)) in zip(offsets,batches.items()):
        c=pigment(mat,p,n,shade,ao[start:start+len(p)])
        glb.primitive(name,mat,p,n,c,idx)
    count=len(f)
    for part,(p,n,shade,idx) in wear(batches):
        glb.primitive(part,'nick',p,n,pigment('nick',p,n,shade,np.ones(len(p))),idx)
        count+=len(idx)
    print('Total:',count,'triangles')
    path=dest/'Marine-10-High.glb'
    glb.write(path)
    print(path,len(glb.nodes),'parts',len(glb.materials),'materials',path.stat().st_size,'bytes')


if __name__=='__main__':
    build()
