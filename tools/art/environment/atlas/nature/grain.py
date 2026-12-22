"""Periodic micro-relief for hand-shaped meshes. No external imagery."""
from io import BytesIO
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

# material: surface, roughness, metalness, normal strength, linear glow
FINISH = {
    'bark':   ('fibres', .96, 0, .93, None),
    'stem':   ('stalk', .83, 0, .53, None),
    'leaf':   ('veins', .90, 0, .53, None),
    'rock':   ('ore', .96, 0, .98, None),
    'reef':   ('ore', .74, 0, .83, None),
    'shale':  ('lamina', .94, 0, .91, None),
    'cinder': ('pits', .98, 0, .91, None),
    'ice':    ('frost', .47, 0, .49, None),
    'snow':   ('chalk', .97, 0, .37, None),
    'ivory':  ('chalk', .86, 0, .53, None),
    'soil':   ('pits', .97, 0, .63, None),
    'wax':    ('cells', .81, 0, .57, None),
    'hive':   ('cells', .90, 0, .78, None),
    'iron':   ('brushed', .74, .79, .42, None),
    'ember':  ('pits', .78, 0, .29, [.61,.071,.012]),
    'lumen':  ('cells', .66, 0, .26, [.036,.30,.26]),
    'amber':  ('cells', .68, 0, .25, [.44,.16,.021]),
}

def jpeg(rgb, quality):
    f=BytesIO()
    Image.fromarray(np.clip(np.rint(rgb*255),0,255).astype('u1')).save(
        f, format='JPEG', quality=quality, subsampling=0, optimize=False)
    return f.getvalue()

def bake(kind, n=384):
    rng=np.random.default_rng(4141+sum(map(ord,kind)))
    v,u=np.mgrid[0:n,0:n]/n
    def noise(nx,ny=None,U=u,V=v):
        ny=ny or nx
        return map_coordinates(rng.normal(size=(ny,nx)), (V*ny,U*nx),order=3,mode='grid-wrap')
    low=noise(4)
    mid=noise(16)
    grit=noise(80)
    chip=noise(153)
    pixel=rng.normal(size=u.shape)
    warp=.019*noise(6)+.003*noise(21)
    # Relief and pigment share larger features that survive mip filtering.
    # Keep the hue and roughness responses separate from micro-scale height.
    def ramp(x,lo,hi):
        a=np.clip((x-lo)/(hi-lo),0.,1.)
        return a*a*(3.-2.*a)
    stain=.5*np.tanh(noise(7,6,u+warp,v-warp))
    hue=.028*stain
    tone=.045*np.tanh(low)+.028*np.tanh(mid)
    rough=.89+.08*stain
    metal=np.ones_like(low)
    h=.18*low+.13*mid+.056*grit+.038*chip+.019*pixel
    if kind=='fibres':
        ridge=noise(15,3,u+warp,v)
        grain=noise(79,8,u+warp,v)
        cleft=ramp(-ridge+.22*grain,.29,1.03)
        flake=ramp(noise(12,7,u+warp,v)+.33*grit,.38,1.35)
        h=.37*h+.29*ridge+.12*grain+.054*noise(165,29,u+warp,v)-.25*cleft+.11*flake
        tone+=.078*flake-.097*cleft
        hue+=.034*(flake-cleft)
        rough+=.07*cleft-.086*flake
    elif kind=='stalk':
        vein=noise(22,3,u+.38*warp,v)
        split=np.exp(-((vein+.51)/.26)**2)
        h=.27*h+.14*vein+.055*noise(89,4,u+.37*warp,v)-.082*split
        tone-=.071*split
        hue+=.038*np.tanh(vein)
        rough+=.08*split-.03*vein
    elif kind=='veins':
        d=np.abs(u-.5)
        rib=np.exp(-(d/.022)**2)
        lines=np.sin((v-d*.43-d*d*.35+.53*warp)*np.pi*7)
        veins=np.exp(-(lines/.23)**2)
        margin=ramp(d+.74*warp,.36,.51)
        bruise=margin*ramp(mid+.33*grit,.3,1.25)
        h=.12*h+.059*noise(60,5,u,v-d*.44)+.14*veins+.47*rib-.09*margin
        tone+=.16*rib+.083*veins-.043*margin-.14*bruise
        hue+=.05*margin+.031*veins+.071*bruise
        rough+=.07*margin+.04*bruise-.11*rib-.044*veins
    elif kind=='ore':
        band=v+.65*warp+.004*grit
        fault=np.abs(noise(5,6,u+warp,band)+.15)
        fissure=np.exp(-(fault/.105)**2)
        ridge=np.exp(-((fault-.19)/.089)**2)
        seam=noise(4,12,u,band)
        h+=.126*seam+.074*noise(7,67,u,band)-.39*fissure+.093*ridge
        tone+=.059*seam-.12*fissure+.065*ridge
        hue+=.043*np.tanh(seam)+.024*ridge
        rough+=.12*fissure-.1*ridge
    elif kind=='lamina':
        stripes=noise(7,18,u,v+warp)
        parting=np.exp(-((stripes+.58)/.20)**2)
        h=.61*h+.24*stripes+.072*noise(7,132,u,v+warp)+.08*noise(15,55,u,v+warp)-.28*parting
        tone+=.064*noise(4,8,u,v+warp)-.088*parting
        hue+=.046*np.tanh(stripes)
        rough+=.067*parting
    elif kind=='pits':
        cavities=np.maximum(0,grit-1.15)+.38*np.maximum(0,chip-1)
        shell=noise(6,7,u+warp,v-warp)
        seam=np.exp(-((shell+.14)/.14)**2)
        h+=.106*noise(36)+.037*pixel-.32*cavities-.24*seam
        tone+=.042*shell-.083*seam-.093*cavities
        hue+=.058*seam
        rough+=.09*cavities+.07*seam
    elif kind=='brushed':
        oxide=ramp(low*.51+mid+.3*chip,.91,1.96)
        scratch=noise(3,174,u,v+.053*warp)
        h=.25*h+.042*scratch-.14*oxide
        hue+=.115*oxide
        tone-=.14*oxide
        rough+=.077*scratch+.17*oxide
        metal-=.84*oxide
    elif kind=='frost':
        cracks=np.abs(noise(7,4,u+warp*.18,v+warp))
        h=.41*h+.11*noise(51,4,u+warp*.36,v)+.29*np.exp(-cracks*17)
    elif kind=='cells':
        # Soft, branching skin with scattered pores and pale lichen islands.
        # Rounded forms retain an irregular outline even in the near view.
        vein=np.abs(noise(6,4,u+warp,v-.53*warp))
        web=np.exp(-(vein/.12)**2)
        pore=ramp(grit+.28*mid,1.03,1.93)
        bloom=ramp(noise(8,7,u+.68*warp,v+warp)+.31*mid,.75,1.54)
        h=.38*h+.15*web-.22*pore+.073*bloom
        tone+=.076*web+.131*bloom-.16*pore
        hue+=.091*bloom-.027*web
        rough+=.11*bloom-.104*web-.083*pore
    elif kind=='chalk':
        h=.66*h+.041*noise(31,14,u+warp,v)-.13*np.maximum(0,chip-1.5)
    # The relief is evaluated before encoding. No directional light is painted in.
    dx,dy=[np.roll(h,1,i)-np.roll(h,-1,i) for i in (1,0)]
    normal=np.stack((1.85*dx,-1.85*dy,np.ones_like(h)),axis=2)
    normal/=np.linalg.norm(normal,axis=2,keepdims=True)
    mottling=np.clip(.883+.224*h+tone+.016*grit,.33,1.)
    base=np.stack((mottling+hue,mottling,mottling-hue),axis=2)
    orm=np.stack((np.clip(1+.42*(h+.065),.59,1.),np.clip(rough-.13*h-.025*grit,.61,1.),metal),axis=2)
    return jpeg(base,88),jpeg(normal*.5+.5,89),jpeg(orm,80)
