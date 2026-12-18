"""Bake six outside projections per rigid assembly into standard glTF PBR maps."""
import ctypes
import io
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, maximum_filter, zoom

from export import GLB
from finish import linear
from sculpt import unit

# sRGB / metal / rough / normal strength. The team coat uses a neutral
# pigment in COLOR_0. Only its glTF baseColorFactor carries the player hue.
coats={
    'blue':  ('1265ff',.5,.52,.59),
    'navy':  ('243148',.64,.53,.57),
    'black': ('393b42',.53,.56,.45),
    'bore':  ('151518',.24,.78,.39),
    'iron':  ('736f69',.71,.58,.57),
    'steel': ('aea9a2',.76,.49,.43),
    'bright':('d4cfc4',.83,.44,.36),
    'ivory': ('eddbbb',.28,.62,.46),
    'brass': ('bb8449',.78,.48,.76),
    'rubber':('333237',.04,.88,.25),
    'nick':  ('e2d7bf',.79,.35,0),
    'gold':  ('ffae35',.78,.244,0),
}
slots={k:v for v,k in enumerate(coats,1)}
def srgb(name):
    return np.frombuffer(bytes.fromhex(coats[name][0]),np.uint8)/255.


def pigment(name,p,n,shade,ao):
    if name in ('gold','nick'):
        return linear(np.clip(shade[:,None]*srgb(name),0,1))
    x,y,z=p.T
    patina=np.sin(.018*x+np.cos(.026*y)+.021*z)*np.sin(.029*z+.008*x-.007*y)
    # Preserve occlusion at the sockets and underneath the curled steel lips.
    value=shade*(.42+.58*ao**.73)*(.98+.055*n[:,1]+.048*patina)
    rgb=np.full(3,.688) if name=='blue' else srgb(name)
    return linear(np.clip(value[:,None]*rgb,.006,1))


# Each piece keeps its own projections even if two pieces overlap at rest.
# The shoulder, shield and gun need additional texels in the hero views.
def layout(data,size):
    limits={}
    for name,mat,p,*_ in data:
        if mat in ('gold','nick'):continue
        low,high=limits.get(name,(np.inf,-np.inf))
        limits[name]=(np.minimum(low,p.min(0)),np.maximum(high,p.max(0)))
    gutter=5
    for density in np.arange(2.6,.25,-.025):
        charts={}
        for name,(start,end) in limits.items():
            weight=1.35 if name.startswith(('Mantle','Shroud','L3')) else (
                1.15 if name in ('L1','R1','Corselet','Receiver','Visor') else
                .80 if name.startswith(('M11_Thigh','M11_Boot','UpperArm','Abdomen')) else 1)
            for face in range(6):
                k=face//2
                axes=[(k+1)%3,(k+2)%3,k]
                scale=weight*density
                w,h=np.ceil(((end-start)*scale)[axes[:2]]).astype(int)+gutter*2+1
                charts[name,face]=[w,h,axes,scale,start[axes]]
        x=y=row=0
        for chart in sorted(charts.values(),key=lambda t:-t[1]):
            w,h,axes,d,start=chart
            if x+w>size:x=0;y+=row;row=0
            if w>size:break
            chart.append(np.array([x+gutter,y+gutter,0.])-start*d)
            x+=w;row=max(row,h)
        else:
            if y+row<=size:return charts
    raise ValueError("No room for marine armour projection charts")


def project(data,charts,size):
    depth=np.full((size,size),-1e6,np.float32)
    labels=np.zeros((size,size),np.uint8)
    with tempfile.TemporaryDirectory() as tmp:
        lib=str(Path(tmp)/'imprint.so')
        subprocess.run(['c++','-O3','-std=c++17','-shared','-fPIC',
                        str(Path(__file__).with_name('imprint.cpp')),'-o',lib],check=True)
        draw=ctypes.CDLL(lib).imprint
        ptr=ctypes.c_void_p
        draw.argtypes=[ctypes.c_int,ptr,ptr,ctypes.c_int,ptr,ptr,ctypes.c_uint8]
        draw.restype=None
        for name,mat,p,n,c,f in data:
            if mat in ('nick','gold'):continue
            triangles=np.ascontiguousarray(f,dtype=np.int32)
            for face in range(6):
                _,_,axes,d,_,offset=charts[name,face]
                pts=np.ascontiguousarray(p[:,axes]*d+offset,dtype=np.float32)
                if face%2:pts[:,2]*=-1
                draw(size,depth.ctypes.data,labels.ctypes.data,len(f),
                     pts.ctypes.data,triangles.ctypes.data,slots[mat])
    return depth,labels


def sat(x):
    return np.clip(x,0,1)


def boundaries(z,label):
    rim=np.zeros_like(z);crack=rim.copy()
    for axis in (0,1):
        for step in (1,-1):
            delta=z-np.roll(z,step,axis)
            fold=delta+z-np.roll(z,-step,axis)
            seam=label!=np.roll(label,step,axis)
            rim=np.maximum(rim,np.maximum(sat((fold-.22)*1.35),.78*seam*(delta>=0)))
            crack=np.maximum(crack,np.maximum(sat((-delta-1.22)*.66),.60*seam*(delta<0)))
    return rim.astype('f')*(label!=0),crack.astype('f')*(label!=0)


def scoring(size,rng):
    # Short paired cuts. Taper both ends and let the tool skip over the grain.
    marks=np.zeros((size,size),np.float32)
    for _ in range(size*size//3100):
        x,y=rng.uniform(0,size,2)
        angle=rng.uniform(-1.3,1.3)
        length=min(48.,rng.exponential(8.)+3.)
        t=np.arange(-1,1,.42/length)
        for _ in range(rng.choice([1,1,1,2,3])):
            x+=rng.normal()*2;y+=rng.normal()*2
            angle+=rng.normal()*.038
            i=np.rint(x+t*length*np.cos(angle)).astype(int)
            j=np.rint(y+t*length*np.sin(angle)+.37*np.sin(4*t)).astype(int)
            good=(i>=0)&(j>=0)&(i<size)&(j<size)
            strength=rng.uniform(.43,1.07)*(1-t*t)*rng.uniform(.56,1.2,len(t))
            np.maximum.at(marks,(j[good],i[good]),strength[good])
    return gaussian_filter(marks,.42)


def png(a):
    stream=io.BytesIO()
    Image.fromarray(np.clip(a,0,255).astype('uint8')).save(stream,format='PNG',compress_level=4)
    return stream.getvalue()


def microfinish():
    # Separate, much denser UV scale for oxide, peening and hairline scoring.
    # This is monochrome even on the metal so the player's colour can change.
    rng=np.random.default_rng(3501)
    side=1024
    def band(step):
        seed=rng.standard_normal((side//step,)*2,dtype=np.float32)
        return zoom(seed,step,order=1,mode='grid-wrap',grid_mode=True)
    grain=band(1);dots=band(4)*.54+band(2)*.44+grain*.45
    fog=band(64)*.52+band(16)*.43+band(8)*.3
    grit=sat((dots+fog*.61-1.41)*2.2)
    cuts=scoring(side,rng)
    polished=maximum_filter(grit+cuts,3,mode='wrap')-grit-cuts
    return png(229+14*fog+19*dots+12*grain-88*grit-118*cuts+24*polished)


def maps(z,labels):
    size=len(z)
    rng=np.random.default_rng(112317)
    def noise(step):
        return zoom(rng.standard_normal((size//step,)*2,dtype=np.float32),step,order=1)
    rim,groove=boundaries(z,labels)
    wide=noise(64)*.52+noise(16)*.39+noise(8)*.24
    fine=noise(1)
    grain=noise(4)*.42+noise(2)*.41+fine*.38
    cuts=scoring(size,rng)
    # Polish convex returns, leave dark residue on the low side of a seam.
    roll=.62*rim+.38*gaussian_filter(rim,.91)
    grime=.40*groove+.76*gaussian_filter(groove,1.13)
    rub=roll*sat(.82+.42*grain+.33*wide)
    pit=sat((grain+.63*wide+.56*maximum_filter(rim,3)-1.39)*2.6)
    hit=np.maximum(cuts,pit)
    burr=sat(maximum_filter(hit,3)-hit)
    steel=(labels==slots['steel'])|(labels==slots['iron'])|(labels==slots['bright'])
    # Machining along broad metal faces is finer than the cast enamel.
    lines=gaussian_filter(fine,(.29,4.7))*steel
    grit=grain*(1-.29*steel)+lines*.70
    # The red channel handles local shadows at the curled edge. The two
    # other channels still polish exposed corners under direct light.
    occlusion=249+wide*12+56*rub-168*grime-148*hit
    rough=217+32*wide+21*grit+62*grime-93*rub-29*hit-38*burr
    metal=229+9*grit-98*grime+45*rub+22*burr
    packed=np.stack([occlusion,rough,metal],-1)
    height=.029*wide+.06*grit+.055*fine+.24*roll-.26*groove-.67*hit+.12*burr
    # glTF normal maps use +Y up, while PNG rows and UV v go down.
    x=(np.roll(height,1,1)-np.roll(height,-1,1))*.73
    y=(np.roll(height,-1,0)-np.roll(height,1,0))*.73
    normal=np.stack([x,y,np.ones_like(z)],-1)
    normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    # Keep a filter margin. Blank unused chart space compresses cheaply.
    empty=maximum_filter(labels,9)==0
    packed[empty]=[255,217,229];normal[empty]=[0,0,1]
    # A few closely-spaced exposed chips alongside seams, with mostly
    # undisturbed enamel away from the joints.
    contact=maximum_filter(rim,5)*sat(.45*wide+.65*grain+.26)
    damage=sat(.68*hit+.32*rub+.20*grime+.36*contact)
    return (microfinish(),png(packed),png(127.5+127.5*normal)),damage


def spalls(charts,z,labels,damage):
    """Small islands of bare alloy on the paint. Reconstruct the tangent
    plane from the outside projection, rejecting occlusions and steep facets.
    The alloy is a separate, untinted surface attached to the same joint."""
    rng=np.random.default_rng(4722)
    for (name,face),(w,h,axes,d,start,offset) in charts.items():
        x,y=np.rint(start[:2]*d+offset[:2]).astype(int)
        sub=np.s_[y:y+h-10,x:x+w-10]
        v,u=np.where((labels[sub]==slots['blue'])&(damage[sub]>.29))
        if not len(u):continue
        u+=x;v+=y
        z0=z[v,u]
        dx=z[v,u+1]-z[v,u-1]
        dy=z[v+1,u]-z[v-1,u]
        curve=np.abs(z[v,u+1]+z[v,u-1]-2*z0)+np.abs(z[v+1,u]+z[v-1,u]-2*z0)
        chance=(damage[v,u]-.25)*.34
        keep=(rng.random(len(u))<chance)&(dx*dx+dy*dy<4)&(curve<.6)
        count=int(keep.sum())
        if not count:continue
        sign=1-2*(face%2)
        order=np.argsort(axes)
        centers=((np.c_[u[keep],v[keep],z0[keep]*sign]-offset)/d)[:,order]
        normal=unit(np.c_[-dx[keep]*.5,-dy[keep]*.5,np.full(count,sign)][:,order])
        angle=rng.normal(0,.55,count)
        major=np.c_[np.cos(angle),np.sin(angle),np.zeros(count)][:,order]
        minor=unit(np.cross(normal,major))
        major=np.cross(minor,normal)*rng.uniform(.48,3.1,(count,1))
        minor*=rng.uniform(.22,.99,(count,1))
        a=centers+normal*.12
        p=np.stack([a-major,a-.35*major-.75*minor,a+major,a+.18*major+minor,a-.73*major+.59*minor],1)
        idx=np.arange(count)[:,None,None]*5+np.array([[0,1,4],[1,2,3],[1,3,4]])
        rgb=linear(rng.uniform(.46,1.,(count,1))*srgb('nick'))
        yield name,'nick',p.reshape(-1,3),normal.repeat(5,0),rgb.repeat(5,0),idx.reshape(-1,3)


class Finish:
    def __init__(self,records,size):
        self.size=size
        self.charts=layout(records,size)
        depth,labels=project(records,self.charts,size)
        self.maps,damage=maps(depth,labels)
        # Retain the projected chip field for the tactical atlas, where the
        # exposed flecks must survive without the inspection model's extra faces.
        self.enamel_wear=(labels==slots['blue'])*sat((damage-.47)*3.65)
        self.chips=list(spalls(self.charts,depth,labels,damage))

    def unwrap(self,name,p,n,f):
        a,b,c=p[f.T]
        cross=np.cross(b-a,c-a)
        cross[(cross*n[f].sum(1)).sum(1)<0]*=-1
        axis=np.abs(cross).argmax(1)
        face=2*axis+(cross[np.arange(len(f)),axis]<0)
        keys,indices=np.unique((f*6+face[:,None]).ravel(),return_inverse=True)
        src=keys//6
        uv=np.empty((len(src),2),np.float32)
        grain_uv=np.empty_like(uv)
        for side in np.unique(face):
            mask=keys%6==side
            w,h,axes,d,_,offset=self.charts[name,side]
            xy=p[src[mask]][:,axes[:2]]
            uv[mask]=(xy*d+offset[:2]+.5)/self.size
            grain_uv[mask]=xy@np.array([[.956,.293],[-.293,.956]])/387.+offset[:2]/self.size
        return src,uv,grain_uv,indices.ravel()


class MarineGLB(GLB):
    def __init__(self,finish):
        super().__init__()
        self.finish=finish
        for label,texture in zip(('Oxide','Occlusion-Roughness-Metallic','Cast and machined relief'),finish.maps):
            self.texture(texture,label)

    def material(self,name):
        if name in self.materials:return self.materials[name]
        index=len(self.materials)
        self.materials[name]=index
        _,metal,rough,bump=coats[name]
        pbr={'metallicFactor':metal,'roughnessFactor':rough}
        info={'name':name,'pbrMetallicRoughness':pbr,'doubleSided':True}
        if name=='blue':
            info.update(name='team',extras={'playerColor':True})
            pbr['baseColorFactor']=[*linear(srgb(name)).tolist(),1.]
        if name=='gold':info['emissiveFactor']=[.011,.003,.0003]
        if bump:
            pbr['baseColorTexture']={'index':0,'texCoord':1}
            info['occlusionTexture']={'index':1}
            pbr['metallicRoughnessTexture']={'index':1}
            info['normalTexture']={'index':2,'scale':bump}
        self.obj['materials'].append(info)
        return index

    def primitive(self,name,mat,p,n,c,f):
        if name not in self.nodes:
            index=len(self.nodes)
            self.obj['scenes'][0]['nodes'].append(index)
            self.obj['nodes'].append({'name':name,'mesh':index})
            self.nodes[name]={'name':name,'primitives':[]}
            self.obj['meshes'].append(self.nodes[name])
        attrs={}
        if coats[mat][-1]:
            ids,uv,grain,faces=self.finish.unwrap(name,p,n,f)
            attrs['TEXCOORD_1']=self.accessor(grain,'VEC2')
            attrs['TEXCOORD_0']=self.accessor(uv,'VEC2')
        else:
            ids,faces=slice(None),f.ravel()
        attrs['POSITION']=self.accessor(p[ids]/370.,'VEC3',True)
        attrs['NORMAL']=self.accessor(n[ids],'VEC3')
        attrs['COLOR_0']=self.accessor(c[ids],'VEC3')
        self.nodes[name]['primitives'].append({'attributes':attrs,'mode':4,
          'indices':self.accessor(faces,'SCALAR'),'material':self.material(mat)})
