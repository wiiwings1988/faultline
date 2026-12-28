"""Small indexed glTF modeller. World axes are Three.js XYZ, +Y up, +Z front."""
import json, math, random, struct
from collections import defaultdict
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
import numpy as np
from grain import FINISH, bake
from weathering import finish as weather

PI=math.pi
TAU=2*PI
sin,cos=math.sin,math.cos
def V(x=0.,y=0.,z=0.): return np.array((x,y,z),float)
X,Y,Z,O=V(1),V(0,1),V(0,0,1),V()
def unit(v): return v/max(float(np.linalg.norm(v)),1e-12)
def ray(a): return V(cos(a),0,-sin(a))
def lerp(a,b,t): return a+(b-a)*t
@lru_cache(None)
def C(rgb):
    return np.array(list(bytes.fromhex(rgb)),float)
def rgb(col): return C(col) if isinstance(col,str) else np.asarray(col,dtype=float)

randomizer=random.Random()
R=randomizer.uniform
pick=randomizer.choice

@lru_cache(None)
def grid(h,w):
    i=(np.arange(h-1)[:,None]*w+np.arange(w-1)).ravel()
    return (i[:,None]+np.array([0,1,w,1,w+1,w])).reshape(-1,3)

def soften_lip(pos,normal):
    """Bridge UV splits at worn crowns without rounding a sheared face."""
    # A cap has planar UVs and the wall wraps around the stone. Only their
    # shared positions should exchange normals, never their texture coordinates.
    _,key,count=np.unique(pos,axis=0,return_inverse=True,return_counts=True)
    key=key.reshape(-1)
    shared=np.flatnonzero(count[key]>1)
    if not len(shared):return
    sums=np.zeros((len(count),3))
    np.add.at(sums,key[shared],normal[shared])
    mean=sums[key[shared]]
    mean/=np.maximum(1e-9,np.linalg.norm(mean,axis=1,keepdims=True))
    old=normal[shared]
    agreement=np.sum(mean*old,axis=1,keepdims=True)
    wear=np.clip((agreement-.65)*2.7,0.,.72)*np.clip(mean[:,1:2]*2,0.,1.)
    smooth=old+wear*(mean-old)
    normal[shared]=smooth/np.maximum(1e-9,np.linalg.norm(smooth,axis=1,keepdims=True))

class Model:
    def __init__(self,key):
        self.key=key
        self.parts=defaultdict(list)
        self.joints={}
        self.sockets=[]
        self.mount=None
        randomizer.seed(49119+100*int(key[1:3])+int(key[-2:]))

    @contextmanager
    def pivot(self,label,point,slot,kind=None,axis=Y,amount=1):
        """Group geometry at one authored anchor. All inputs stay in model space."""
        name=f'{label}_{slot:02d}'
        if self.mount is not None or name in self.joints:
            raise ValueError(f'{self.key}: overlapping joint {name}')
        self.joints[name]=(point,slot,kind,axis,amount)
        self.mount=name
        try:
            yield
        finally:
            self.mount=None

    def outlet(self,kind,point,axis,slot):
        if self.mount is not None and self.joints[self.mount][1]!=slot:
            raise ValueError(f'{self.key}: outlet slot differs from its anchor')
        self.sockets.append((self.mount,kind,point,axis,slot))

    def patch(self,points,colors,mat,uv=None,closed=False,reverse=False):
        """Adjacent sections; optional perimeter seam with coincident normals."""
        p=np.asarray(points,float)
        h,w=p.shape[:2]
        c=rgb(colors)
        if c.ndim==2: c=c[:,None,:]
        c=np.broadcast_to(c,p.shape)
        if closed:
            p=np.concatenate((p,p[:,:1]),axis=1)
            c=np.concatenate((c,c[:,:1]),axis=1)
            w+=1
        if uv is None:
            uv=p[:,:,(0,2)]/45.
        elif isinstance(uv,tuple):
            s,t=uv
            uv=np.stack(np.broadcast_arrays(np.linspace(0,s,w),np.asarray(t)[:,None]),axis=-1)
        f=grid(h,w)
        self.raw(p,c,mat,f[:,::-1] if reverse else f,uv,w if closed else 0)

    def raw(self,p,c,m,f,uv=None,seam=0):
        p=np.asarray(p,float).reshape(-1,3)
        c=np.broadcast_to(rgb(c).reshape(-1,3),p.shape)
        if uv is None: uv=p[:,(0,2)]/45
        batch=(self.mount,m) if self.mount else m
        self.parts[batch].append((p,c,np.asarray(uv).reshape(-1,2),np.asarray(f,dtype=int).reshape(-1,3),seam))

    def cap(self,ring,col,mat,reverse=False,bump=O):
        p=np.array(ring)
        n=len(p)
        i=np.arange(n)
        f=np.column_stack((i,(i+1)%n,np.full(n,n)))
        top=p.mean(axis=0)+bump
        pts=np.vstack((p,top))
        side=unit(p[0]-top)
        front=unit(np.cross(side,p[n//4]-top))
        up=np.cross(front,side)
        uv=(pts-top)@np.stack((side,up),axis=1)/37.
        self.raw(pts,col,mat,f[:,::-1] if reverse else f,uv)

    def sweep(self,path,radii,col,m='bark',n=7,*,basis=None,squash=1.,flute=0.,twist=0.,cap=True):
        """Parallel-transport section frame with anisotropic width and running UV."""
        path=np.asarray(path)
        axis=unit(path[1]-path[0])
        side=basis if basis is not None else (X if abs(axis[0])<.91 else Z)
        rings=[]
        a=np.arange(n)*TAU/n
        k=1+flute*np.cos(a*(n//2))
        for i,pt in enumerate(path):
            tangent=unit(path[min(i+1,len(path)-1)]-path[max(0,i-1)])
            side=unit(side-np.dot(side,tangent)*tangent)
            other=np.cross(tangent,side)
            t=a+i*twist
            radii_i=np.asarray(radii[i])
            section=np.cos(t)[:,None]*side+np.sin(t)[:,None]*other*squash
            rings.append(pt+section*(k*radii_i)[:,None])
        vf=np.r_[0,np.linalg.norm(np.diff(path,axis=0),axis=1)].cumsum()/43.
        self.patch(rings,col,m,(max(1,round(max(radii)*TAU/34.)),vf),True)
        if cap:
            c=rgb(col)
            self.cap(rings[-1],c if c.ndim==1 else c[-1],m)
            self.cap(rings[0],c if c.ndim==1 else c[0],m,True)
        return np.asarray(rings)

    def pod(self,p,size,col,m='wax',n=7,rings=5,axis=Y,tilt=0.,pinch=0.):
        axis=unit(axis)
        side=unit(np.cross(axis,Z if abs(axis[2])<.92 else X))
        across=np.cross(axis,side)
        theta=np.linspace(-PI*.489,PI*.489,rings)
        h=np.sin(theta)
        a=np.arange(n)*TAU/n
        sx,sy,sz=size
        pos=p+h[:,None]*sy*axis+h[:,None]**2*tilt*side
        pts=pos[:,None,:]+(np.cos(theta)*(1-pinch*h))[:,None,None]*(
            sx*np.cos(a)[:,None]*side+sz*np.sin(a)[:,None]*across)
        self.patch(pts,(.95+.22*h[:,None])*rgb(col),m,(1,theta/PI+.5),True)
        return pts

    def arrays(self,mat):
        parts=self.parts[mat]
        p,c,uv,f,seam=zip(*parts)
        offsets=np.r_[0,np.cumsum([len(q) for q in p])[:-1]]
        faces=np.concatenate([a+b for a,b in zip(f,offsets)])
        pos=np.concatenate(p)
        tri=pos[faces]
        cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        mag=np.linalg.norm(cross,axis=1)
        valid=mag>1.e-7
        cross=cross[valid]/np.sqrt(mag[valid])[:,None]
        faces=faces[valid]
        normal=np.zeros_like(pos)
        for i in range(3):
            for j in range(3):
                normal[:,i]+=np.bincount(faces[:,j],weights=cross[:,i],minlength=len(pos))
        for points,start,w in zip(p,offsets,seam):
            if w:
                a=normal[start:start+len(points)].reshape(-1,w,3)
                a[:,0]+=a[:,-1]
                a[:,-1]=a[:,0]
        length=np.linalg.norm(normal,axis=1)
        normal/=np.maximum(length[:,None],1.e-8)
        normal[length<1.e-8]=Y
        if self.key[:3] in {'D08','D09','D10','D11','D12','D17','D20','D21'} and mat in ('rock','reef','shale','cinder'):
            soften_lip(pos,normal)
        pigment=np.concatenate(c)
        # Slight colour occlusion near buried contacts, never a baked ground disk.
        pigment=np.clip(pigment/255.,0,1)
        if self.key[:3] not in {'D17','D18','D19'}:
            pigment*=np.clip(.73+.043*pos[:,1,None],.62,1.)
        pigment=np.where(pigment<=.04045,pigment/12.92,((pigment+.055)/1.055)**2.4)
        return pos,normal,np.concatenate(uv),pigment,faces

class Glb:
    def __init__(self):
        self.data=bytearray()
        self.materials={}
        self.surface={}
        self.doc={k:[] for k in ('accessors','bufferViews','materials','textures','images','meshes','nodes')}
        self.doc.update(asset={'version':'2.0','generator':'Faultline / Natural forms 01'},
                        scene=0,scenes=[{'nodes':[]}],samplers=[{'wrapS':10497,'wrapT':10497,
                            'magFilter':9729,'minFilter':9987}])

    def add(self,k,value):
        dst=self.doc[k]
        dst.append(value)
        return len(dst)-1

    def segment(self,buf,**kw):
        start=len(self.data)
        self.data.extend(buf)
        self.data.extend(bytes(-len(buf)%4))
        return self.add('bufferViews',dict(buffer=0,byteOffset=start,byteLength=len(buf),**kw))

    def texture(self,name,raw):
        im=self.add('images',dict(name=name,bufferView=self.segment(raw),mimeType='image/jpeg'))
        return self.add('textures',dict(source=im,sampler=0))

    def finish(self,mat):
        if mat in self.materials:return self.materials[mat]
        surf,rough,metal,gain,glow=FINISH[mat]
        if surf not in self.surface:
            self.surface[surf]=[self.texture(surf+'_'+name,b) for name,b in zip(('albedo','normal','orm'),bake(surf))]
        alb,nor,orm=self.surface[surf]
        pbr=dict(baseColorTexture=dict(index=alb),metallicFactor=metal,
                 roughnessFactor=rough,metallicRoughnessTexture=dict(index=orm))
        info=dict(name='Nature_'+mat,pbrMetallicRoughness=pbr,doubleSided=True,
                  normalTexture=dict(index=nor,scale=gain),occlusionTexture=dict(index=orm,strength=.74))
        if glow:info.update(emissiveFactor=glow,emissiveTexture=dict(index=alb))
        idx=self.materials[mat]=self.add('materials',info)
        return idx

    def attr(self,arr,fmt,kind,**kw):
        a=np.asarray(arr,dtype=fmt)
        view=self.segment(a.tobytes(),target=34963 if kind=='SCALAR' else 34962)
        return self.add('accessors',dict(bufferView=view,componentType={'<f4':5126,'<u2':5123,'u1':5121}[fmt],
                                          count=len(a),type=kind,**kw))

    def emit(self,model,title):
        parts={mat:model.arrays(mat) for mat in model.parts}
        whole=np.concatenate([v[0] for v in parts.values()])
        lo,hi=whole.min(0),whole.max(0)
        weather(parts,lo,hi)
        offset=(lo+hi)*.5
        offset[1]=0
        factor=np.clip(np.max(hi-lo),46,155)/np.max(hi-lo)
        root=self.add('nodes',dict(name=model.key,children=[],extras={'nameZH':title,'surface':'Y0'}))
        self.doc['scenes'][0]['nodes'].append(root)
        # Preserve author-space UV, colour and normals. Apply the same atlas
        # scale once to points, pivots and sockets. Only translations are local.
        nodes=self.doc['nodes']
        def ambient(kind,axis,amount,slot):
            return dict(ambient=dict(kind=kind,axis=unit(axis).tolist(),amount=float(amount),slot=int(slot)))
        anchors={None:(root,offset)}
        for joint,(point,slot,kind,axis,amount) in model.joints.items():
            node=dict(name=f'{model.key}_{joint}',children=[],translation=((point-offset)*factor).tolist())
            if kind:node['extras']=ambient(kind,axis,amount,slot)
            index=self.add('nodes',node)
            nodes[root]['children'].append(index)
            anchors[joint]=(index,point)
        count=0
        for batch,(p,n,uv,c,f) in parts.items():
            joint,mat=batch if isinstance(batch,tuple) else (None,batch)
            parent,origin=anchors[joint]
            name=nodes[parent]['name']+'_'+mat
            node=dict(name=name)
            if joint and FINISH[mat][-1]:
                center=(p.min(0)+p.max(0))*.5
                node['translation']=((center-origin)*factor).tolist()
                node['extras']=ambient('glow',Y,1,model.joints[joint][1])
                origin=center
            p=((p-origin)*factor).astype('<f4')
            if len(p)>65535:raise ValueError('Split oversize material '+mat)
            color=np.column_stack((c,np.ones(len(p))))
            attrs=dict(POSITION=self.attr(p,'<f4','VEC3',min=p.min(0).tolist(),max=p.max(0).tolist()),
                       NORMAL=self.attr(n,'<f4','VEC3'),
                       TEXCOORD_0=self.attr(uv,'<f4','VEC2'),
                       COLOR_0=self.attr(np.rint(color*255),'u1','VEC4',normalized=True))
            prim=dict(attributes=attrs,indices=self.attr(f.ravel(),'<u2','SCALAR'),material=self.finish(mat))
            node['mesh']=self.add('meshes',dict(name=name,primitives=[prim]))
            nodes[parent]['children'].append(self.add('nodes',node))
            count+=len(f)
        for joint,kind,point,axis,slot in model.sockets:
            parent,origin=anchors[joint]
            node=dict(name=f'{model.key}_{kind}_{slot:02d}',translation=((point-origin)*factor).tolist(),
                      extras=ambient(kind,axis,1,slot))
            nodes[parent]['children'].append(self.add('nodes',node))
        print(model.key,title,count,'faces',len(parts),'batches',np.round((hi-lo)*factor,1),flush=True)
        if model.joints or model.sockets:
            from collections import Counter
            clips=[node['extras']['ambient'] for node in nodes[root:] if 'ambient' in node.get('extras',{})]
            print(model.key,'ambient',dict(Counter(a['kind'] for a in clips)),
                  len({a['slot'] for a in clips}),'slots',flush=True)

    def save(self,path):
        self.doc['buffers']=[dict(byteLength=len(self.data))]
        meta=json.dumps(self.doc,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
        meta+=b' '*(-len(meta)%4)
        data=struct.pack('<4s4I',b'glTF',2,28+len(meta)+len(self.data),len(meta),0x4E4F534A)
        data+=meta+struct.pack('<2I',len(self.data),0x004E4942)+self.data
        path.parent.mkdir(parents=True,exist_ok=True)
        temp=path.with_suffix('.glb.tmp')
        temp.write_bytes(data)
        temp.replace(path)
        print('wrote',len(self.doc['scenes'][0]['nodes']),'forms',len(data),'bytes')
