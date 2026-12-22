"""An offline planting study, not a replacement for map height or navigation."""
from random import Random
from math import sin,cos
import numpy as np
from brush import Brush,Surface,rosette,fern,chip
from ridge import attach
import bake
from stone import noise,fade,tint

def cover(x,z):
    # An open, well-trodden mineral strip in front of the cliff.
    path=83+np.sin(.026*x+.1)*11+np.sin(.08*x)*4
    band=fade(12,40,abs(z-path))
    lo=noise(x*.030,z*.033,z*.008,7)
    med=noise(x*.073,z*.109,z*.017,9)
    grain=noise(x*.36,z*.26,z*.33,13)
    field=.44*band+.48*lo+.265*med+.145*grain
    return field

def atlas(folder,size):
    folder.mkdir(exist_ok=True,parents=True)
    width=size
    height=size
    rgb=np.zeros((height,width,3),'f')
    rough=np.zeros((height,width,3),'f')
    detail=np.empty((height,width),'f')
    for i in range(0,height,64):
        u,v=np.meshgrid((np.arange(width,dtype='f')+.5)/width,
                        (np.arange(i,i+64,dtype='f')+.5)/height)
        u=u.ravel();v=v.ravel()
        x=492*u-224
        z=np.where(v>.5,(v-.5)*554-250,v*460-53)
        # The two charts use the same world-space functions.
        f=cover(x,z);ax=x*.73+z*.37
        broad=noise(x*.019,z*.018,x*.023,21)
        grit=noise(3.29*x,2.86*z,ax*1.28,14)
        earth=noise(x*.58,z*.42,ax*.37,51)
        crystal=noise(x*1.43,z*1.66,x*.76,41)
        vein=noise(x*.093,z*.11,ax*.046,443)
        hue=noise(x*.63,z*.79,ax*.51,131)
        n=15*broad+14*earth+24*grit+14*crystal+11*vein
        soil=np.column_stack([108+n+7*vein,85+.88*n,65+.67*n+6*crystal])
        pebbles=fade(.63,.8,crystal+.35*grit-.22*earth)
        soil=tint(soil,np.column_stack([132+n*.4,126+.5*n,113+n*.54]),pebbles)
        growth=fade(.127,.396,f+.122*hue+.188*grit+.055*crystal)
        sun=fade(.26,.91,f+.31*earth)
        grass=42+29*sun+15*earth+29*hue+19*grit+12*crystal+11*broad
        green=np.column_stack((grass+2,grass+12+15*vein,22+.29*grass+.54*n))
        colour=tint(soil,green,growth)
        # Break compacted soil into directional rusty ribbons and sandy edges.
        paths=fade(.31,.03,f)*fade(22,6,abs(z-86-11*np.sin(x*.026)))
        colour+=paths[:,None]*np.array([17,13,9])
        dep=.21*earth+.092*grit+.1*crystal+.28*pebbles+.45*growth+.22*growth*hue
        rgb[i:i+64]=np.clip(colour.reshape(64,width,3)/255,.03,.89)
        rough[i:i+64,:,0]=1.
        rough[i:i+64,:,1]=np.clip((.739+growth*.111+.055*grit).reshape(64,width),.59,.94)
        detail[i:i+64]=dep.reshape(64,width)
    dz,dx=np.gradient(detail,460/size,492/size)
    dz[size//2:]*=460/554
    normals=np.stack((-dx,-dz,np.ones_like(dx)),axis=2)
    bake.png(folder/'verge-normal.png',bake.norm(normals)*.5+.5)
    bake.png(folder/'verge-orm.png',rough)
    bake.png(folder/'verge-base.png',rgb)
    return bake.shader('verge',folder)

def ground(col,host,folder,res):
    ground=Surface(host)
    mat=atlas(folder,res)
    xline=np.linspace(-222,266,291)
    heights=[];start=[]
    for x in xline:
        q=None
        for z in np.arange(-62,16,1.5):
            q=ground.hit(x,z,109,30,.48)
            if q:break
        heights.append(q.y if q else np.nan)
        start.append(q.z if q else np.nan)
    pick=np.isfinite(heights)
    back_y=np.interp(xline,xline[pick],np.array(heights)[pick])
    back_z=np.interp(xline,xline[pick],np.array(start)[pick])
    objects=[]
    for top in (False,True):
        x,t=np.meshgrid(xline,np.linspace(0,1,106))
        if top:
            z=-247+(back_z+7+247)*t
            heal=fade(4,-36,z-back_z)
            y=(1-heal)*(back_y+.15)+heal*(81+np.sin(.027*x)*4.7-10*fade(102,206,x)+np.cos(z*.041)*2.53)
        else:
            z=-50+224*t
            y=-.43+.28*np.cos(.062*x+.08*z)+.28*np.cos(.031*x-.11*z)
            heal=fade(29,66,z)
        y+=(.27+.68*heal)*(2.25*noise(x*.035,z*.041,z*.024,81)+
           .92*noise(x*.124,z*.129,x*.08,73)+.52*noise(x*.49,z*.48,x*.24,85))
        y+=.24*fade(.2,.62,cover(x,z))
        if not top:y-=.42*fade(51,80,z)
        pos=np.stack([x,y,z],axis=2).reshape(-1,3)
        ids=np.arange(len(pos)).reshape(x.shape)
        fs=np.stack((ids[:-1,:-1],ids[1:,:-1],ids[1:,1:],ids[:-1,1:]),axis=2).reshape(-1,4)
        ob=attach('Shelf upper' if top else 'Shelf lower',pos,fs.tolist(),col)
        me=ob.data
        uv=me.uv_layers.new(name='UVMap')
        tex_y=.5+(z+250)/554 if top else (z+53)/460
        coords=np.stack([(x+224)/492,tex_y],axis=2).reshape(-1,2).astype('f')
        uv.data.foreach_set('uv',coords[fs.ravel()].ravel())
        me.polygons.foreach_set('use_smooth',np.ones(len(fs),dtype=bool))
        me.materials.append(mat)
        objects.append(ob)
    return objects

def banks(col,host,grounds):
    # Restrict larger foliage to the verge. Crops remain readable at both
    # the original in-game elevation and the closer root study camera.
    shrubs=Brush();scree=Brush()
    rng=Random(50273)
    rr=rng.uniform
    land=Surface(host+grounds)
    for i in range(385):
        up=i%2
        x=rr(-165,215)
        zone=rr(-151,-26) if up else rr(27,60)
        top=112 if up else 12
        point=land.hit(x,zone,top,33 if up else -4,.59)
        if not point:continue
        if abs(x-17)<71 and -29<zone<49:continue
        n=rr(0,1)
        if n<.085 and (up or zone<60):
            fern(shrubs,point,rr(4.5,11.7),rng.randint(6,10),i*77)
        if n>.65:chip(scree,point,rr(.77,4.38),rng)
        for j in range(7 if n<.2 else 4):
            dx=x+rr(-7,7);dz=zone+rr(-6,6)
            p=land.hit(dx,dz,point.y+3.7,point.y-4,.61)
            if p is None:continue
            if rng.random()<.45:chip(scree,p,rr(.3,1.67),rng)
            else:rosette(shrubs,p,rr(1.11,3.26),rng)
    # Eroded flank and the short grass tongues along the edge of the path.
    xz=np.array([[rr(-179,220),rr(42,141)] for _ in range(1350)],'f')
    for (x,z),grass in zip(xz,cover(*xz.T)):
        if grass<.3:continue
        p=land.hit(float(x),float(z),5,-3,.63)
        if p is not None:
            if rng.random()<.23:chip(scree,p,rr(.49,1.11),rng)
            else:rosette(shrubs,p,rr(.85,2.41),rng)
    return [a for a in (shrubs.finish('Verge growth',col,leaf=True),
        scree.finish('Verge chips',col,stone=True)) if a]

