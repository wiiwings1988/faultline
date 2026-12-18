"""Pigment, casting grain and occlusion for the stationary armour maquette."""
import ctypes
import io
from pathlib import Path
import subprocess
import tempfile
import numpy as np
from scipy.ndimage import gaussian_filter, zoom
from PIL import Image, ImageDraw

# sRGB base, metallic, roughness. The visor uses a separate smooth finish.
surfaces = {
    'blue':('254692',.54,.52), 'navy':('212e47',.55,.49),
    'black':('32333b',.40,.54),'bore':('17161b',.22,.69),
    'iron':('65625f',.6,.54),'steel':('a59f96',.62,.47),
    'bright':('c9c3b5',.72,.43),'ivory':('e1cfad',.31,.61),
    'brass':('ad7843',.72,.49),'rubber':('363338',.09,.78),
    'nick':('ddb67d',.68,.36), 'gold':('ffb53d',.72,.255)
}


def visibility(points,normals,faces):
    source=Path(__file__).with_name('occlusion.cpp')
    with tempfile.TemporaryDirectory() as tmp:
        lib=str(Path(tmp)/'bake.so')
        subprocess.run(['c++','-O3','-std=c++17','-shared','-fPIC',str(source),'-o',lib],check=True)
        bake=ctypes.CDLL(lib).visibility
        ptr=ctypes.c_void_p
        bake.argtypes=[ctypes.c_int,ctypes.c_int,ptr,ptr,ptr,ptr,ctypes.c_int]
        bake.restype=None
        result=np.empty(len(points),np.float32)
        args=[np.ascontiguousarray(x,t) for x,t in zip((points,normals,faces),('f','f','i'))]
        bake(len(points),len(faces),*[a.ctypes.data for a in args],result.ctypes.data,52)
        return result


def linear(rgb):
    return np.where(rgb>.04045,((rgb+.055)/1.055)**2.4,rgb/12.92)


def pigment(name,p,n,shade,ao):
    rgb=np.frombuffer(bytes.fromhex(surfaces[name][0]),np.uint8).astype(float)/255
    x,y,z=p.T
    if name=='gold':
        return linear(np.clip(shade[:,None]*rgb,0,1))
    # Slight colour shift along the forged grain. No highlights or camera
    # shadows copied from the painting. Environment response remains live.
    patina=np.sin(x*.018+np.cos(y*.026)+z*.021)*np.sin(z*.029+x*.008-y*.007)
    fleck=np.cos(.38*x+.245*y)*np.sin(.59*z-.043*x)
    level=shade*(.54+.46*ao**.72)*(.96+.059*n[:,1]+.058*patina+.017*fleck)
    rgb=level[:,None]*rgb
    if name in ('blue','navy'):
        edge=np.maximum(0.,(np.sin(x*.225+y*.14)*np.cos(z*.19)+.48*fleck)-.965)
        rgb=rgb+edge[:,None]*np.array([.14,.095,.053])
    return linear(np.clip(rgb,.008,1))


def maps():
    # Tileable mineral grain, machining scratches and isolated enamel pits.
    # UV projections are spatial and the broad pigment varies across parts.
    size=1024
    rng=np.random.default_rng(41727)
    def noise(step):
        side=size//step
        return zoom(rng.normal(0,1,(side,side)).astype('f'),step,grid_mode=True,mode='grid-wrap',order=1)
    wide=noise(128)*.48+noise(32)*.42+noise(4)*.2
    grain=noise(1)
    dust=noise(4)*.49+noise(2)*.41+grain*.32+noise(8)*.32
    scour=Image.new('L',(size,size))
    draw=ImageDraw.Draw(scour)
    for _ in range(940):
        x,y=rng.integers(0,size,size=2)
        a=rng.uniform(0,6.28); l=2+rng.exponential(13)
        draw.line([(x,y),(x+np.cos(a)*l,y+np.sin(a)*l)],fill=int(rng.integers(35,184)),width=int(rng.choice([1,1,1,2])))
    scratches=gaussian_filter(np.asarray(scour,dtype=np.float32)/255,.48,mode='wrap')
    pits=np.clip((dust+wide*.58-1.17)*1.8,0,1)
    height=.017*wide+.108*dust+.018*grain-.36*pits-.31*scratches
    u=np.roll(height,1,1)-np.roll(height,-1,1)
    v=np.roll(height,-1,0)-np.roll(height,1,0)
    normal=np.stack([u*.67,v*.67,np.ones_like(v)],axis=-1)
    normal=normal/np.linalg.norm(normal,axis=-1,keepdims=True)
    oxide=114*pits+69*scratches
    value=225+wide*20+dust*17+grain*9-oxide
    albedo=np.stack([value+pits*32,value,value-pits*15],axis=-1)
    orm=np.stack([np.full_like(grain,255),223+wide*28+dust*26-oxide*.56,232+grain*9-oxide*.4],axis=-1)
    def png(a):
        img=Image.fromarray(np.clip(a,0,255).astype('uint8'))
        buffer=io.BytesIO()
        img.save(buffer,format='PNG',compress_level=4)
        return buffer.getvalue()
    return [png(m) for m in [albedo,orm,127.5+127.5*normal]]


def wear(parts):
    """Break up long machining edges with short, irregular exposed-metal
    slivers. Restrict wear to existing sharp folds. No wireframe outline."""
    rng=np.random.default_rng(462085)
    for (part,mat),(p,n,shade,f) in parts.items():
        if mat not in ('blue','navy','steel','ivory','iron','bright'):continue
        # Find sharp edges through normal/UV splits by welding positions only.
        _,weld=np.unique(np.round(p,3),axis=0,return_inverse=True)
        ids=weld.ravel()[f]
        edges=np.stack([ids[:,[0,1]],ids[:,[1,2]],ids[:,[2,0]]],axis=1).reshape(-1,2)
        ordered=np.sort(edges,axis=1)
        key=ordered[:,0].astype('int64')*len(p)+ordered[:,1]
        order=key.argsort(); mask=(np.diff(key[order])==0)
        left,right=order[:-1][mask],order[1:][mask]
        tri=p[f]
        cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        normal=cross/np.maximum(np.linalg.norm(cross,axis=1,keepdims=True),1.e-9)
        angle=(normal[left//3]*normal[right//3]).sum(1)
        folds=left[(angle<.928)&(angle>-.45)]
        if not len(folds):continue
        # A sparse subset of corners carry clusters of chips on one flank.
        corners=(folds[:,None]%3+[0,1,2])%3
        a,b,c=np.moveaxis(tri[folds[:,None]//3,corners],1,0)
        length=np.linalg.norm(b-a,axis=1)
        selected=np.where((length>6)&(rng.random(len(length))<.48))[0]
        spots=[];colours=[];axes=[]
        for i in selected:
            axis=(b[i]-a[i])/length[i]
            nrm=normal[folds[i]//3]
            tangent=np.cross(nrm,axis)
            span=(c[i]-a[i])@tangent
            if span<.6:continue
            for _ in range(1+int(length[i]/39)):
                at=rng.uniform(.06,.92)
                center=a[i]+at*(b[i]-a[i])+nrm*.23
                edge=rng.uniform(.4,1.65)*min(1,span*.38)
                size=min(.16*length[i],rng.uniform(1.2,6.8))
                for k in range(rng.integers(1,5)):
                    pos=center+axis*size*rng.uniform(-1.8,1.8)+tangent*edge*rng.uniform(-.12,1.65)
                    d=size*rng.uniform(.16,1.24)
                    h=edge*rng.uniform(.34,1.48)
                    spots.extend([pos-axis*d,pos+axis*d,pos+axis*d*.34+tangent*h,pos-axis*d*.47+tangent*h*.78])
                    colours.extend([rng.uniform(.23,1.05)]*4)
                    axes.extend([nrm]*4)
        if spots:
            idx=np.arange(len(spots)).reshape(-1,4)[:,[0,1,2,0,2,3]].reshape(-1,3)
            yield part,(np.array(spots),np.array(axes),np.array(colours),idx)
