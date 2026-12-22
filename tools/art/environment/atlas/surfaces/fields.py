"""Toroidal material fields. Heights are in texels, albedo in sRGB byte units."""
from __future__ import annotations
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

S = 496
Y, X = np.mgrid[:S, :S].astype('f') + .5
TAU = np.float32(np.pi*2)
F = np.float32


def clamp(q):
    return np.clip(q, 0., 1.)


def ramp(a, b, q):
    t = clamp((q-a)/(b-a))
    return t*t*(3-2*t)


def band(d, wide, bevel=.8):
    return ramp(wide+bevel, wide-bevel, np.abs(d))


def mix(a,b,t):
    return a+(b-a)*t


def rgb(a,b,t):
    return mix(np.asarray(a,'f'),np.asarray(b,'f'),np.asarray(t,'f')[...,None])


def light(c,q):
    return np.asarray(c,'f')+np.asarray(q,'f')[...,None]


def signed(x,p):
    """Distance to closest lattice point on a periodic axis."""
    return (x+p*.5)%p-p*.5


def bevel(x,y,w,h,cut):
    a,b=np.abs(x)-w,np.abs(y)-h
    return np.maximum(np.maximum(a,b),(a+b+cut)*.707107)


def skew(x,y,ax,ay):
    """Whole cycles in both axes keep diagonal striations seamless."""
    return TAU*(x*ax+y*ay)/S


def normal(height, gain=1.):
    h=gaussian_filter(np.asarray(height,'f'),.51,mode='wrap')
    a,b=[(np.roll(h,1,i)-np.roll(h,-1,i))*(.5*gain) for i in (1,0)]
    scale=127.5/np.sqrt(1+a*a+b*b)
    return np.stack((a*scale,b*scale,scale),axis=2)+127.5


def pack(c,height,rough,metal=0.,emission=0.,gain=1.):
    masks=np.stack(np.broadcast_arrays(rough,metal,emission,X)[:3],axis=2)
    return [np.rint(np.clip(channel,0.,255.)).astype('uint8') for channel in
            (c,normal(height,gain),masks*255.)]


class Field:
    def __init__(self,key):
        self.rng=np.random.default_rng(27611+100*int(key[1:3])+int(key[4:]))
        self.wide=self.noise(5,7)
        self.cluster=self.noise(13,16)
        self.stain=self.noise(29,33)
        self.grain=self.noise(89,99)
        self.dust=self.noise(199,217)
        self.fines=self.rng.random((S,S),dtype='f')*2-1
        self.strata=.43*self.wide+.34*self.cluster+.23*self.stain
        self.detail=.44*self.grain+.33*self.dust+.23*self.fines

    def noise(self, nx, ny=None, x=X, y=Y):
        """Jittered gradients interpolated on a square torus."""
        ny=ny or nx
        a=self.rng.random((ny,nx),dtype='f')*2-1
        u,v=(x*(nx/S))%nx,(y*(ny/S))%ny
        i,j=u.astype('int32')%nx,v.astype('int32')%ny
        i1,j1=(i+1)%nx,(j+1)%ny
        tu,tv=ramp(0,1,u-i),ramp(0,1,v-j)
        return mix(mix(a[j,i],a[j,i1],tu),mix(a[j1,i],a[j1,i1],tu),tv).astype('f')

    def cells(self, nx, ny=None, warp=0., jitter=.85, tilt=0):
        """Distance to a Voronoi edge, per-face random pigment and local coordinates.

        Scale space before solving the cells to get slate and elongated shards.
        The integer shear preserves both tile edges.
        """
        ny=ny or nx
        y,x=np.mgrid[:ny,:nx].astype('f')
        centers=np.stack((x+.5,y+.5),axis=2).reshape(-1,2)
        centers+=(self.rng.random(centers.shape,dtype='f')-.5)*jitter
        p=(X+warp*(self.cluster+.4*self.grain+.16*self.dust))*(nx/S)
        q=(Y+tilt*X+warp*(self.stain+.34*self.grain+.12*self.fines))*(ny/S)
        xy=np.stack((p,q),axis=2).reshape(-1,2)
        xy%=np.array([nx,ny],'f')
        d,ii=cKDTree(centers,boxsize=[nx,ny]).query(xy,k=3)
        first=ii[:,0]
        edge=np.full(first.shape,np.inf,dtype='f')
        for j in (1,2):
            delta=centers[ii[:,j]]-centers[first]
            dist=np.hypot(signed(delta[:,0],nx),signed(delta[:,1],ny))
            edge=np.minimum(edge,((d[:,j]**2-d[:,0]**2)/np.maximum(.01,2*dist)).astype('f'))
        local=xy-centers[first]
        pigment=self.rng.random(nx*ny,dtype='f')*2-1
        return tuple(a.reshape(S,S) for a in (
            edge*(S/np.sqrt(F(nx*ny))),pigment[first],
            signed(local[:,0],nx),signed(local[:,1],ny)))

    def stamps(self,count,lo,hi):
        """Crop work to each stamp. Writes wrap around both edges."""
        for cx,cy,r in zip(self.rng.uniform(0,S,count),self.rng.uniform(0,S,count),
                            self.rng.uniform(lo,hi,count)):
            d=np.arange(-int(r)-2,int(r)+3)
            x,y=int(cx)+d,int(cy)+d[:,None]
            yield (y%S,x%S), (x+.5-cx).astype('f'),(y+.5-cy).astype('f'),float(r)
