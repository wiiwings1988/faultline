"""Small surface modeller. Pattern coordinates: right, down, towards viewer.
One unit is 1/370 metre. The datum and projection are defined in export.py.
"""
from collections import defaultdict
import numpy as np
from scipy.interpolate import CubicSpline

parts = defaultdict(list)
xyz = lambda p: np.asarray(p, dtype=float)


def spow(x, p):
    return np.sign(x) * np.abs(x) ** p


def unit(a):
    a = xyz(a)
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def basis(normal, guide=None):
    n = unit(normal)
    if guide is None or abs(np.dot(unit(guide), n)) > .988:
        guide = np.eye(3)[np.argmin(np.abs(n))]
    x = unit(np.cross(n, guide))
    return x, np.cross(n, x)


def mesh(part, mat, p, f, *, out=None, flat=False, shade=1.0):
    p, f = xyz(p).reshape(-1, 3), np.asarray(f, np.int32).reshape(-1,3)
    c = np.broadcast_to(np.squeeze(xyz(shade)), (len(p),)).copy()
    tri = p[f]
    area = np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0])
    valid = (area*area).sum(axis=1) > 1e-14
    f, area = f[valid], area[valid]
    if not len(f):
        return
    if out is not None:
        ref = xyz(out).reshape(-1,3)
        ref = ref if len(ref)==1 else ref[f].mean(axis=1)
        flip = (area*ref).sum(axis=1)<0
        f[flip] = f[flip][:,[0,2,1]]
        area[flip] *= -1
    if flat:
        p,c = p[f.ravel()],c[f.ravel()]
        normals = np.repeat(unit(area),3,axis=0)
        f = np.arange(len(p),dtype=np.int32).reshape(-1,3)
    else:
        # Equal face weighting preserves bevels on very long plates.
        used, remap = np.unique(f.ravel(), return_inverse=True)
        p,c = p[used],c[used]
        f = remap.reshape(-1,3).astype(np.int32)
        n = unit(area)
        normals = np.zeros_like(p)
        for k in range(3):
            np.add.at(normals,f[:,k],n)
        zero = np.linalg.norm(normals,axis=1)<1e-8
        if zero.any():
            alt=np.zeros_like(p)
            for k in range(3):
                alt[f[:,k]]=n
            normals[zero]=alt[zero]
        normals=unit(normals)
    parts[part,mat].append((p,normals,c,f))


def surface(part, mat, p, *, wrap=True, out=None, flat=False, shade=1.0):
    p=xyz(p)
    h,w=p.shape[:2]
    ids=np.arange(h*w).reshape(h,w)
    a=ids[:-1]
    b=np.roll(a,-1,axis=1)
    if not wrap:
        a,b=a[:,:-1],b[:,:-1]
    f=np.stack([a,b,b+w,a,b+w,a+w],axis=-1).reshape(-1,3)
    shade=xyz(shade)
    if shade.shape==(h,): shade=shade[:,None]
    if out is not None:
        out=np.broadcast_to(xyz(out),p.shape)
    mesh(part,mat,p,f,out=out,flat=flat,shade=np.broadcast_to(shade,(h,w)).ravel())


def cap(part,mat,rim,n,shade=1.):
    count=len(rim)
    k=np.arange(count)
    mesh(part,mat,np.vstack([rim,np.mean(rim,axis=0)]),
         np.c_[k,(k+1)%count,np.full(count,count)],out=n,shade=shade)


def sweep(part,mat,rings,*,center=None,flat=False,shade=1.0,caps=True):
    p=xyz(rings)
    centers=p.mean(1) if center is None else np.broadcast_to(xyz(center),(len(p),3))
    surface(part,mat,p,out=p-centers[:,None,:],flat=flat,shade=shade)
    if caps:
        c=p.mean(1)
        for i,k in [(0,1),(-1,-2)]:
            hue=shade if np.ndim(shade)==0 else np.mean(xyz(shade)[i])
            cap(part,mat,p[i],c[i]-c[k],hue)


def tube(part,mat,points,radius,*,sides=16,steps=0,guide=None,flat=False,caps=True,shade=1.0):
    pts=xyz(points)
    curve=np.linspace(0,1,len(pts))
    if steps:
        pts=CubicSpline(curve,pts,bc_type='natural')(np.linspace(0,1,steps))
    tangent=unit(np.gradient(pts,axis=0))
    x=basis(tangent[0],guide)[0]
    xx=[]
    for t in tangent:
        x=unit(x-np.dot(t,x)*t)
        xx.append(x)
    xx=np.array(xx); yy=np.cross(tangent,xx)
    a=np.arange(sides)*2*np.pi/sides
    r=np.atleast_1d(xyz(radius))
    r=np.interp(np.linspace(0,1,len(pts)),np.linspace(0,1,len(r)),r)
    points=pts[:,None,:]+(np.cos(a)[None,:,None]*xx[:,None,:]+np.sin(a)[None,:,None]*yy[:,None,:])*r[:,None,None]
    sweep(part,mat,points,center=pts,flat=flat,shade=shade,caps=caps)


def stud(part,mat,center,normal,radius,height,*,sides=20,bevel=1,shade=1.0):
    n=unit(normal)
    b=min(.42*height,.42*radius,bevel)
    depths=[0,height-b,height] if b>0 else [0,height]
    r=[radius,radius,radius-b] if b>0 else radius
    tube(part,mat,xyz(center)+np.outer(depths,n),r,sides=sides,flat=sides<=8,shade=shade)


def inset(outline,amount):
    pts=xyz(outline)
    a=unit(np.roll(pts,-1,axis=0)-pts)
    n=unit(np.cross(pts-pts.mean(0),np.roll(pts,-1,axis=0)-pts.mean(0)).sum(0))
    inner=unit(np.cross(n,a))
    along=unit(inner+np.roll(inner,1,axis=0))
    length=np.maximum((along*inner).sum(1),.54)
    return pts+along*(amount/length[:,None])


def plate(part,mat,outline,depth,bevel=0,*,shade=1.0):
    front=xyz(outline)
    d=xyz(depth); n=unit(d); b=min(bevel,np.linalg.norm(d)*.42)
    back=front-d
    if b>.0001:
        lip=inset(front,b)
        surface(part,mat,[back,front-b*n],out=front-front.mean(0),flat=True,shade=shade*.83)
        surface(part,mat,[front-b*n,lip],out=n,flat=True,shade=shade*1.14)
        front=lip
    else:
        surface(part,mat,[back,front],out=front-front.mean(0),flat=True,shade=shade*.85)
    cap(part,mat,front,n,shade)
    cap(part,mat,back,-n,shade*.78)


def ellipsoid(part,mat,center,radii,*,axes=None,rows=30,cols=48,shade=1.0):
    a,b=np.meshgrid(np.linspace(-np.pi/2,np.pi/2,rows),np.arange(cols)*2*np.pi/cols,indexing='ij')
    d=np.stack((np.cos(a)*np.sin(b),np.sin(a),np.cos(a)*np.cos(b)),-1)*xyz(radii)
    if axes is not None:
        d=d@xyz(axes)
    surface(part,mat,xyz(center)+d,out=d,shade=shade)
