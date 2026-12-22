"""The slate is a continuous folded strip, independent of root geometry.

Profile station = height and depth, both in the drawing coordinate system.
A pair of sheared cellular fields breaks the lamination into exposed plates.
No texture, painted seam, per-pixel noise, or separate plinth.
"""
import numpy as np
from numpy import sin,cos,abs,minimum as mn, maximum as mx, exp

def sat(a):return np.clip(a,0,1)
def at(x,c,w):return exp(-((x-c)/w)**2)
def hash2(x,y,seed):
    v=sin(x*152.121+y*83.636+seed*12.389)*54178.123
    return v-np.floor(v)

def fault(x,y,seed):
    # Difference between the two nearest joint sites. Facets on opposite
    # sides have independent offsets, and meet in a narrow chipped groove.
    a=np.floor(x);b=np.floor(y)
    low=np.full_like(x,100.)
    high=low.copy();value=low.copy()
    for i in [-1,0,1]:
        for j in [-1,0,1]:
            u=a+i;v=b+j
            dx=x-u-(.11+.78*hash2(u,v,seed))
            dy=y-v-(.11+.78*hash2(u,v,seed+1))
            d=dx**2+dy**2
            change=d<low
            value=np.where(change,(hash2(u,v,seed+2)-.5)*1.25+
                           .55*dx*(hash2(u,v,seed+3)-.5)+.3*dy,value)
            high=mn(high,mx(low,d));low=mn(low,d)
    gap=np.sqrt(high)-np.sqrt(low)
    return value*sat(gap/.057)-.40*sat(1-gap/.105)+.2*gap

def corrugation(x,y,z):
    across=x-.74*y+.29*z
    along=y-.29*x+.21*z
    quake=1.2*sin(.052*x-.111*y)+.46*cos(.18*x+.19*y)+.23*sin(x*.51-y*.15)
    fracture=fault((across+quake)/11.6,(along+quake*.5)/25.1,17)
    flake=fault((across-2*quake)/6.4,(along+quake)/7.6,29)
    bed=along+1.35*sin(.1*x+.037*y)+.44*cos(.16*x+.22*z)+quake*.29
    line=bed/13-np.floor(bed/13)
    cut=mx(.0,1-mn(1-line,line)*15)
    fold=(np.clip(line*2.4-.22,0,1)-.5)*.84 - 1.15*cut
    return fracture*1.78+flake*.59+fold

def terraces(u):
    side=sat((abs(u-9)-13)/25)
    wingL=sat((-u-12)/40)
    wingR=sat((u-41)/38)
    wings=wingL+wingR
    rise=82-mx(0,abs(u)-17)*.094+side*(2.35*sin(.111*u+1.1)+.94*cos(u*.33))-wingL*7.25
    lip=2.6+.00335*(u-3)**2+(16*wingL**2+12*wingR**2)+side*(1.3*sin(.35*u)+1.65*cos(u*.17))
    bench=52+sat((abs(u-16)-5)/24)*(1.77*cos(u*.09)+.086*(u-16)+.66*sin(u*.36))-7.6*wingL
    shoulder=17.21+wingL**1.6*14+wingR**1.4*6+sat((abs(u-16)-5)/16)*(1.4*sin(.153*u)+.95*cos(.261*u))
    return rise,lip,bench,shoulder,wingL,wingR,wings

def outline():
    # Local cross-sections vary along the escarpment. Vertical landing planes
    # stay level at K and S even though the two exposed ends are weathered.
    u=np.linspace(-58,86,378)
    rise,lip,bench,shoulder,wingL,wingR,wings=terraces(u)
    tongue=17.6+9*at(u,22,23)+.113*u+1.7*cos(u*.14)+1.3*sin(.29*u)-3.6*at(u,15,7)-2*wingR
    foot=17.9+3.0*at(u,28,13)-1.6*at(u,11,9)+15*wingL**1.8+4.5*wingR**2+1.3*sin(.19*u)
    apron=46.5+3.1*sin(.115*u)+1.92*sin(.31*u)+.81*cos(.64*u)+6.9*at(u,69,13)-8*(wings**3)
    rear=-28+.0019*(u-10)**2+2.5*sin(.144*u)
    rim=1.45*cos(.15*u)+.8*sin(.27*u)
    # heights, projected depth, relief factor, vertical relief, side inset
    controls=[
        (rise-3.5+rim,rear, .35,.6,8),
        (rise-1+rim,rear+6, .3,.8,6),
        (rise-.5,lip-9, .1,.6,4),
        (rise,lip-2, .2,.65,3),
        (rise-.7,lip,.57,.8,3),
        (rise-4.1+.76*rim,lip-.85,1.1,.5,2),
        (rise-6.4+.62*rim,lip-2,1.3,.22,2.25),
        (rise-7.7+.62*rim,lip-4.85,1.,.22,2.95),
        (rise-8.6+.4*rim,lip-3.2,1.05,.25,2.9),
        (bench+5.2,lip-5.8+rim,1.23,.26,5),
        (bench+.12,lip-5.1+rim,1.15,.1,5.5),
        (bench-.4,.58*lip+.42*shoulder,.35,.44,5.6),
        (bench,shoulder-2,.27,.53,3.2),
        (bench-.24,shoulder,.34,.38,2.6),
        (bench-3.1,shoulder-1.35,1.0,.55,1.25),
        (bench-6.6+.76*rim,shoulder-4.9,1.42,.42,2.1),
        (bench-8.6+.6*rim,shoulder-7.4,1.05,.37,2.9),
        (bench-9.8+.75*rim,shoulder-5.9,1.2,.5,2.35),
        (tongue+3,shoulder-7.6+.75*rim,1.28,.32,4.2),
        (tongue,shoulder-7.1+.79*rim,1.08,.4,3.8),
        (tongue+.25,foot-2,.4,.7,2.9),
        (tongue-1.1,foot,.9,.71,2.5),
        (tongue-4.15,foot-1,1.45,.51,2.1),
        (tongue-5.25,foot-3.6,1.39,.29,1.85),
        (5.2,foot-1.8,1.65,.41,1.3),
        (.32,foot+1.15,1.22,.3,1),
        (0,foot+4.35,.22,.51,.75),
        (0,apron-2.5,.23,.53,1.65),
        (-.56,apron,.95,.4,2),
        (-3.5,apron-1.74,.48,.62,3),
        (-4.6,apron-3.12,.12,0,4)]
    rows=[]
    # All adjacent rows share their vertices, even at the re-entrant lips.
    C=[np.array(np.broadcast_arrays(u,*q))[1:] for q in controls]
    for q,r in zip(C,C[1:]):
        n=round(np.mean(np.hypot(q[0]-r[0],q[1]-r[1]))/.41)+1
        rows.extend(q+(r-q)*t for t in np.arange(n)/n)
    rows.append(C[-1])
    y,z,dz,dy,shrink=np.stack(rows,axis=1)
    tip=sat((abs(u-14)-56)/15)
    x=u-np.sign(u-14)*tip**1.55*(shrink+.069*y+2*sin(.26*y+.19*z)+.71*cos(.68*y-.26*z))
    rel=corrugation(x,y,z)
    # Decrease relief smoothly in the contact areas, including exposed
    # pressure pads and swept-back upper flanks. Keep front shelf widths.
    support=1.-.95*at(x,16,9)*at(y,52,4.5)
    support*=1-.89*at(x,1,18)*at(y,82,3.5)
    support*=1-.83*at(y,0,2.3)*(at(x,-12,10)+at(x,62,13))
    scale=(1.06+.3*sin(.24*y+.1*x))*support
    z+=dz*rel*scale
    y+=dy*rel*scale
    # A continuous ground datum under both toes; never clip the ledge
    # or raise a second invisible plane in front of it.
    pavement=(abs(y)<1.5)&(z>22)&(z<apron-2.35)
    # The two ends are mating faces. The angled arris approaches the
    # adjoining section without making a sharp rectangular block.
    x-=np.sign(u-14)*sat((abs(u-14)-48)/22)**2 * sat((z-5)/22)*2.0
    y[pavement]=0
    # Consolidated toe of the slate. Do not change the two pad locations.
    skirt=sat((y+4.6)/3.8)*sat((1.8-y)/1.5)*sat((z-19)/4)
    skirt*=mx(sat((-u-22)/7.),mx(sat((u+4)/9.)*sat((43-u)/9.),sat((u-78)/7.)))
    y+=skirt*mx(0,rel+.22)*(1.35+.45*sin(u*.45))
    # Clip the outer faces along tilted planar mating faces. The last few
    # columns form a chamfer following the same bedding as the visible wall.
    taper=sat((abs(u-14)-61)/11)
    cut=u-np.sign(u-14)*(1.45+.056*y+.061*z)
    x=x*(1-taper)+cut*taper
    return np.stack((x,y,z),axis=2)

def form():
    shell=outline()
    h,w,_=shell.shape
    ids=np.arange(h*w).reshape(h,w)
    verts=shell.reshape(-1,3).tolist()
    faces=np.stack((ids[:-1,:-1],ids[:-1,1:],ids[1:,1:],ids[1:,:-1]),axis=-1).reshape(-1,4)
    # First station is on the rear rim, last on the underside of the apron.
    # Walk from the back towards the viewer. Reverse to keep the crown up.
    faces=faces[:,::-1].tolist()
    low=[]
    for i,(x,y,z) in enumerate(shell[0]):
        low.append(len(verts));verts.append((x+np.sign(x-14)*.056*(y+4.6),-4.6,z))
    for j in range(w-1):
        i=j+1
        faces.extend([(j,i,low[i],low[j]),(low[j],low[i],int(ids[-1,i]),int(ids[-1,j]))])
    for c in [0,-1]:
        rim=[int(i) for i in ids[:,c]]+[low[c]]
        if c==0:rim.reverse()
        faces.append(rim)
    return verts,faces
