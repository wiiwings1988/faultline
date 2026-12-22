"""Branch-aligned growth, shallow scars, mineral flecks and patchy lichen."""
import numpy as np
from numpy import sin,cos,sqrt,exp,abs,maximum as mx,minimum as mn
from stone import noise,fade,tint
from roots import curve_samples
from shape import axes,toes
from bake import norm,length

def charts(points):
    # A smoothly transported coordinate frame for each branch. Interpolate
    # its two radial components, never the wrapped angle, across a UV cut.
    frames=[]
    for j,line in enumerate(axes+toes):
        v=np.asarray(list(curve_samples(line)),dtype='f')
        path=v[:,:3]
        path_t=norm(np.gradient(path,axis=0))
        u=np.array([0.,0.,1.])
        axes_u=[]
        for t in path_t:
            u-=np.dot(t,u)*t
            u/=np.linalg.norm(u)
            axes_u.append(u.copy())
        axes_u=np.array(axes_u,'f')
        axes_v=np.cross(path_t,axes_u)
        arc=np.cumsum(np.r_[0,length(np.diff(path,axis=0))])
        # Compute a smooth arclength even on a rounded end cap.
        near=np.full((len(points),),1.e6,dtype='f')
        uvw=np.zeros((len(points),5),'f')
        for i,dt in enumerate(np.diff(path,axis=0)):
            x,y,z,r=v[i]; reach=r+length(dt)+6.
            ids=np.nonzero((abs(points[:,0]-x)<reach)&(abs(points[:,1]-y)<reach)&(abs(points[:,2]-z)<reach))[0]
            if not len(ids):continue
            dp=points[ids]-path[i]
            t=np.clip((dp@dt)/np.dot(dt,dt),0,1)
            off=dp-t[:,None]*dt
            dist=length(off)
            rad=r+(v[i+1,3]-r)*t
            match=dist-rad
            take=match<near[ids]
            if not take.any():continue
            sub=ids[take]
            near[sub]=match[take]
            normal=off[take]/mx(dist[take,None],.001)
            f=t[take,None]
            def in_frame(basis):
                u=basis[i]+(basis[i+1]-basis[i])*f
                return np.sum(normal*u,axis=1)
            uvw[sub,0]=in_frame(axes_u)
            uvw[sub,1]=in_frame(axes_v)
            uvw[sub,2]=arc[i]+(arc[i+1]-arc[i])*t[take]
            uvw[sub,3]=rad[take]
        uvw[:,4]=near
        frames.append(uvw)
    stack=np.stack(frames,axis=1)
    dist=stack[:,:,4]
    weights=mx(0,1-(dist-dist.min(axis=1,keepdims=True))/1.85)**2
    stack[:,:,4]=weights/weights.sum(axis=1,keepdims=True)
    return np.ascontiguousarray(stack.transpose(1,0,2))


def fibres(u,v,s,r,j):
    # Self-terminating furrows along the axis with fine transverse lenticels.
    w=s*.031+j*8.457
    bend=.068*sin(.249*s)+.092*noise(1.31*u,1.31*v,w*1.8,907)
    ca=cos(bend);sa=sin(bend)
    x=(u*ca-v*sa);y=(v*ca+u*sa)
    radius=[6.8,6.1,3.42,3.25,3.15,2.7,2.3,2.8][j] if j<8 else 1.59
    angle=np.arctan2(y,x)
    a=x*radius;b=y*radius;h=s+j*77.04
    ribbon=noise(.33*a,.33*b,h*.055,4905)
    ripple=noise(1.31*a,1.31*b,h*.22,99)
    grit=noise(5.78*a,5.78*b,h*2.96,1697)
    drift=noise(a*.8,b*.8,h*.067,451)
    twist=.36*ribbon+.19*drift+.072*ripple+.033*grit
    c=a+y*twist;d=b-x*twist
    growth=noise(1.21*c,1.21*d,h*.063,176)
    fibre=noise(3.17*c,3.17*d,h*.163,289)
    filament=noise(7.66*c,7.66*d,h*.36,106)
    bark=noise(.64*c,.64*d,h*.125,681)
    base=angle*max(6,round(2*radius))+1.6*ribbon+.4*ripple+.155*grit+.025*h
    # Fissures branch, fade and reappear without closing into full rings.
    vein=fade(.21,.80,cos(base)+.15*growth)*fade(-.27,.43,drift)
    gash=fade(.71,.99,cos(base+.35*growth))*fade(-.2,.52,ripple+.62*ribbon)
    seam=fade(.27,.71,-fibre+.42*ripple+.19*filament)
    rings=noise(.244*c,.244*d,h*.68+1.21*bark+.26*grit,779)
    lenticels=noise(.48*c,.48*d,h*2.83+.77*bark+.47*fibre,832)
    cross=fade(.32,.66,-lenticels+.24*grit)*fade(-.23,.42,rings+.29*ripple)
    # Broad curving cross-cracks where the outer bark has stretched.
    angle2=h*.171+.193*sin(.283*h)+.087*sin(.61*h+drift)+.113*ribbon+.092*bark+.035*growth+.016*grit+.009*filament
    shelter=noise(.302*c,.302*d,h*.177,211)+.39*ripple+.24*ribbon
    lip=abs(angle2-np.round(angle2))
    gate=fade(-.17,.34,shelter)*fade(-.42,.29,.74*rings+.28*ribbon+.38*growth+.13)
    scar=(1-fade(.012,.045,lip))*gate
    split=abs(angle2+.46+.065*drift-np.round(angle2+.46+.065*drift))
    scar+=.45*(1-fade(.006,.028,split))*fade(.1,.48,rings-.45*ribbon)*fade(-.1,.35,-shelter)
    brow=(1-fade(.02,.066,abs(lip-.068)))*gate
    cross=mx(cross,fade(.24,.65,-rings+.18*fibre)*fade(-.04,.67,ripple+drift))
    channel=mx(gash,.73*vein)*.67+.44*seam
    col=(16*ribbon+13*drift+22*growth+17*fibre+14*filament+14*rings+
         14*ripple+12*grit-70*channel-76*scar-42*cross+26*brow)
    height=(.087*growth+.037*fibre+.023*filament+.021*rings+.016*grit
            -.154*channel-.125*scar-.073*cross+.052*brow+.026*ripple)
    peel=fade(-.11,.26,ribbon+.34*drift+.29*growth+.17*ripple)
    return col,height,peel


def sample(p,n,verts,coef,data):
    x,y,z=p.T
    tone=np.zeros(len(p),'f');height=tone.copy();pale=tone.copy()
    for j,chart in enumerate(data):
        # At a fork, each parcel of bark keeps its own grain direction.
        wgt=np.sum(chart[:,4][verts]*coef,axis=1)
        valid=wgt>.001
        if not valid.any():continue
        l=chart[verts[valid]]
        wc=l[:,:,4]*coef[valid]
        u,v,s,r=(np.einsum('ij,ijk->ik',wc,l[:,:,:4])/wgt[valid,None]).T
        col,dep,peel=fibres(u,v,s,r,j)
        tone[valid]+=col*wgt[valid];height[valid]+=dep*wgt[valid]
        pale[valid]+=peel*wgt[valid]
    coarse=noise(x*.115,y*.084,z*.098,383)
    grain=noise(x*3.87,y*3.72,z*3.54,178)
    dot=noise(x*6.8,y*6.7,z*6.3,13)
    pale=np.clip(pale+.18*grain+.26*coarse,0,1)
    tone+=grain*12+dot*11+coarse*12
    tone-=fade(6,.24,y)*20
    colour=np.column_stack([126+50*pale+tone,102+52*pale+tone,75+51*pale+.91*tone])
    colour=tint(colour,[66,47,30],fade(.76,.98,dot+.26*grain))
    rough=np.clip(.661-.142*pale+grain*.071-tone*.0011,.45,.87)
    height+=grain*.016+dot*.013
    # Around a healed branch wound the grain folds back into an oval.
    knot,rim,core=scars(p)
    colour=tint(colour,[73,48,27],knot*.65)
    colour=tint(colour,[182,157,108],rim*.59)
    colour=tint(colour,[51,33,18],core*.79)
    height+=rim*.134-knot*.065-core*.154
    # Thin broken pores collect in small groups, unlike the broad axial grain.
    pores=noise(.72*x,3.23*y,1.12*z,215)
    grainline=fade(.19,.69,pores+.38*grain)*fade(-.14,.49,coarse+dot*.52)
    colour=tint(colour,[71,42,25],.72*grainline)
    height-=.042*grainline
    # Weathered end grain only on the plane where the trunk will attach.
    cut=fade(99.48,99.98,y)
    radial=sqrt((x+.78)**2+1.08*(z-.36)**2)
    rot=np.arctan2(x+.78,z-.36)
    age=radial+.15*sin(3*rot)+.14*noise(.47*x,.01*y,.49*z,771)+.055*grain
    band=cos(age*10.41)
    check=(1-fade(.012,.045,abs(sin(3*rot+.41+age*.035+.031*dot))))*fade(2.3,6,radial)
    ring=11*band-42*fade(.64,.99,band)+17*grain+11*dot-78*check
    colour=tint(colour,np.column_stack([188+ring,148+ring,99+ring]),cut)
    height=height*(1-cut)+cut*(.036*band-.086*check+.02*grain)
    # Fractured islands of lichen, with darker mature cores in protected areas.
    large=noise(.109*x,.101*y,.091*z,542)
    mid=noise(.44*x,.38*y,.42*z,527)
    lobe=noise(1.37*x,1.12*y,1.24*z,328)
    shelter=.48*large+.32*mid+.20*lobe+.13*grain+.122*dot+.145*n[:,1]+.145*fade(11,0,y)
    moss=fade(.29,.428,shelter+.052*coarse)*(1-cut)
    tip=22*mid+31*lobe+19*grain+21*dot+14*fade(.42,.75,shelter)
    colour=tint(colour,np.column_stack([63+tip,72+1.06*tip,26+.6*tip]),moss)
    rough+=moss*(.876-rough)
    height+=moss*(.137+.072*grain+.053*lobe)
    return np.clip(colour/255,.035,.94).astype('f'),rough,height



def scars(p):
    x,y,z=p.T
    knot=np.zeros_like(x);rim=knot.copy();heart=knot.copy()
    for X,Y,w,h,t in [(3.45,69.3,1.11,2.33,-.51),(12.22,51.9,.91,1.57,-.26),
                        (45.6,28.6,1.3,.78,.44),(-4.8,21,1.42,1.12,-.35),
                        (28.56,75.58,1.13,.88,.18),(-17.94,63.32,.9,1.29,-.15),
                        (10.2,28.53,.72,.83,-.84),(-4.4,92.43,.56,1.04,.2),
                        (59.5,7.1,.81,1.55,.48),(54.65,17.2,.68,.81,-.1)]:
        a=x-X;b=y-Y
        u=(cos(t)*a+sin(t)*b)/w
        v=(cos(t)*b-sin(t)*a)/h
        r=sqrt((u+.15*sin(3*v))**2+(v+.14*sin(2*u))**2)
        face=fade(0.,7.,z)
        knot=mx(knot,face*fade(1.08,.83,r))
        rim=mx(rim,face*fade(.19,.04,abs(r-.78)))
        heart=mx(heart,face*fade(.51,.32,r))
    return knot,rim,heart


def carve(p,n):
    # Twist the ridges about the local branch axis instead of pushing them
    # along a common world direction. Avoid the back of the rock contacts.
    frames=charts(p)
    out=np.zeros(len(p),'f')
    for j,ch in enumerate(frames):
        active=ch[:,4]>.002
        u,v,d,r,w=ch[active].T
        theta=np.arctan2(v,u)+.128*sin(.31*d+1.5*j)+.16*cos(d*.089+.7*j)
        wave=sin(6*theta+.15*d)+.55*cos(10*theta+.16*d)+.41*sin(4*theta-.31*d)
        groove=fade(.70,.999,cos(6*theta+.15*d+1.42))
        out[active]+=(.17*wave-.22*groove)*mn(1.35,r*.175)*w
    knot,rim,core=scars(p)
    out+=(.34*knot+.21*rim-.39*core)*fade(.28,.81,n[:,2])
    x,y,z=p.T
    return out*fade(0.,5.,y)*fade(100.,97.,y)*fade(-.5,.38,n[:,2])
