"""D08-D13 and D17-D21. Weathered beds, blind holes, fissures and thin overlays."""
from kit import C,V,O,X,Y,Z,PI,TAU,cos,sin,unit,lerp,ray,R,pick,np

BASALT=C('62636a')
SLATE=C('848078')
SAND=C('b8895e')
SHORE=C('536b70')
CLAY=C('ae8057')
ICE=C('8cb8cf')
WHITE=C('e1f4ff')
COAL=C('494049')
IRON=C('62696b')
MILK=C('e4d8ab')
BLOCK=[(-.09,.81),(.18,1),(.69,.89),(.91,.73),(1,.58)]
PLATE=[(-.12,.89),(.22,1),(.83,.97),(1,.88)]
BLADE=[(-.06,.91),(.13,1),(.58,.64),(.95,.26),(1,.19)]

def perimeter(n,irregular=.19):
    return np.array([ray(TAU*(i+R(-.22,.22))/n)*R(1-irregular,1+irregular) for i in range(n)])

def facet(g,p,base,profile,color,m='rock',*,lean=O,slope=O,noise=.085,detail=True,ice=False):
    # Wear follows the two faces of a corner. Keep the sheltered breaks in
    # schist narrow and let surf roll the exposed shoulders farther back.
    mineral=m in ('rock','shale','reef','cinder') and g.key[:3] not in ('D18','D19')
    if detail:
        chamfer={'rock':.22,'shale':.127,'reef':.295,'cinder':.17}.get(m,.086)
        run=np.sin(base[:,0]*.067+base[:,2]*.119+p[0]*.14-p[2]*.073)
        radius=chamfer*(1+.26*run) if mineral else np.full(len(base),.086)
        base=np.array([lerp(pt,base[(i+s)%len(base)],radius[i]) for i,pt in enumerate(base) for s in (-1,1)])
    n=len(base)
    h=sum(abs(b[0]-a[0]) for a,b in zip(profile,profile[1:]))
    length=np.linalg.norm(np.roll(base,1,axis=0)-base,axis=1).sum()
    cross=np.array([R(-1,1) for _ in base])
    palette=np.array([R(.77,1.1) for _ in base])[:,None]
    if mineral:
        # Adjacent bevels share the same erosion rather than changing value
        # at each triangle. Retain a few dark crevices between loaded beds.
        cross=.56*cross+.22*(np.roll(cross,1)+np.roll(cross,-1))
        palette=.48*palette+.26*(np.roll(palette,1,axis=0)+np.roll(palette,-1,axis=0))
        bedding=np.sin(.103*(base[:,0]+p[0])-.081*(base[:,2]+p[2])+cross)
    rings=[]
    shades=[]
    seams=[]
    for i,(y,r) in enumerate(profile):
        rough=R(.36,1.)
        line=p+(r+noise*.51*np.sin(cross[:,None]*3+i))*base+Y*y+lean*(y/max(h,.001))
        line[:,1]+=h*noise*rough*cross+(base@slope)*r
        if mineral and i:
            t=np.clip(y/max(h,.001),0.,1.)
            line[:,1]+=min(h*.055,2.2)*t*bedding
            line-=base*(r*.065*t*np.maximum(bedding,0.)**3)[:,None]
        rings.append(line)
        level=max(.45,min(1.23,.79+.35*y/max(h,.01)))*R(.91,1.07)
        if ice:level=.63+.60*max(0,y/max(h,.01))
        shades.append(palette*color*level)
        seams.append(y/max(38.,h*.48))
    g.patch(rings,shades,m,(max(1,round(length/59)),seams),True)
    if mineral:
        shoulder=shades[-1]*.80+color*.225
        cap=np.vstack((shoulder,color*1.15))
        offset=np.mean(rings[-1],axis=0)-rings[-1][0]
        g.cap(rings[-1],cap,m,bump=offset*.095+Y*min(2.7,h*noise*.49))
    else:
        g.cap(rings[-1],WHITE if ice else color*1.18,m,bump=Y*h*noise*.34)
    g.cap(rings[0],color*.58,m,reverse=True)
    return np.asarray(rings)

def rock(g,p,size,color=SLATE,mat='rock',profile=BLOCK,*,a=0.,lean=O,tilt=O,
         n=8,detail=True,chop=.19,noise=.085,ice=False):
    x,h,z=size
    ring=perimeter(n,chop)
    section=np.outer(ring[:,0],ray(a)*x)+np.outer(ring[:,2],ray(a-PI*.5)*z)
    return facet(g,p,section,[(y*h,w) for y,w in profile],color,mat,
                 lean=lean,slope=tilt,detail=detail,noise=noise,ice=ice)

def talus(g,center,radius,count,size,color=SLATE,m='rock',aspect=1.,angle=None):
    for i in range(count):
        a=i*2.4 if angle is None else angle+R(-.64,.64)
        p=center+ray(a)*R(.51,1.13)*radius*V(1,0,aspect)
        w=size*R(.24,1.26)
        rock(g,p,(w,w*R(.42,1.23),w*R(.54,.96)),color*R(.67,1.17),m,
             [(-.24,.76),(.36,1),(.89,.55)],a=R(0,PI),n=5,detail=False,noise=.126)

def outcrop(g,k):
    if k==1:
        rock(g,O,(37,72,32),C('827d70'),'rock',[(0,.91),(.23,1),(.38,.87),(.65,.91),(.86,.78),(1,.51)],
             lean=V(-8,0,-2),tilt=V(.21,0,.034),chop=.145)
        rock(g,V(-25,0,13),(11,39,19),SLATE*.93,'rock',lean=V(-7),n=6)
        # Offset inclusion follows the same bedding direction on two faces.
        rock(g,V(21,0,17),(13,26,12),C('a59076'),'shale',lean=-5*X,tilt=V(.25))
        talus(g,O,43,18,5)
    if k==2:
        for side,ht in [(-1,99),(1,73)]:
            rock(g,V(side*18,0,side*5),(26,ht,24),SLATE*R(.92,1.1),'rock',
                 [(0,.92),(.22,1),(.47,.82),(.79,.70),(.99,.45+.08*side)],tilt=V(side*.23,0,.12),
                 lean=V(side*9,0,-7),n=7,noise=.061)
            rock(g,V(side*32,0,-12),(17,ht*.45,18),BASALT,'shale',lean=V(side*6))
            for front in (-1,1):
                rock(g,V(side*6,0,front*22),(8,ht*.31,12),SLATE*.95,'rock',lean=V(side*4))
        talus(g,O,52,16,6,aspect=.63)
    if k==3:
        for i in range(16):
            a=i*2.399
            r=8+8*(i**.5)
            p=ray(a)*r
            rock(g,p,(R(12,21),R(18,33)*(1.26-.041*i),R(12,20)),SLATE*R(.83,1.15),
                 'rock',a=.31+.27*sin(a),tilt=V(.12,0,-.12),lean=V(-3,0,2))
        talus(g,O,61,14,4)
    if k==4:
        for i in range(18):
            p=ray(i*2.4)*np.sqrt(i)*14*V(1,0,.68)
            size=R(5,12)*(1.11-.018*i)
            rock(g,p,(size*1.23,size*R(.64,1.42),size*.93),SLATE*R(.68,1.21),a=i*.71,n=7,
                 profile=PLATE if i%3==1 else BLOCK,tilt=ray(i*.71)*.17)
            talus(g,p,size*1.55,3,size*.37)
    # Lichen hugs the ground rather than replacing the moving cast shadow.
    for i in range(7):
        g.pod(ray(2.4*i)*R(26,45),(R(3,7),1.36,R(3,5)),C('787347'),'shale',7,4)

def schist(g,k):
    if k==1:
        # Thin broken foliation, almost parallel, opening towards the front.
        for i in range(8):
            z=i*6-20+1.35*sin(i*1.83)
            rock(g,V(R(-8,8),0,z),(R(24,45),7+2*(7-i),R(8,14)),SLATE*R(.83,1.13),
                 'shale',PLATE,a=.14+i*.026,tilt=V(.08,0,-.31),lean=-Z*1.7,noise=.049)
        talus(g,O,50,13,4,SLATE,'shale',.61)
    elif k==2:
        for i in range(29):
            p=ray(i*2.38)*8*np.sqrt(i)
            y=max(0,17-np.linalg.norm(p)*.66)
            w=R(7,18)
            rock(g,p+Y*y,(w,w*(.57+.13*cos(i)),w*.54),SLATE*R(.71,1.21),'shale',PLATE,a=R(0,PI),
                 tilt=ray(i)*.24,noise=.075,n=6)
        talus(g,O,49,41,6,SLATE,'rock')
    else:
        for i in range(7):
            size=R(21,44)*(1-i*.052)
            p=V(i*8-27,-size*.54,R(-15,15))
            rock(g,p,(size*.43,size,size*.81),SLATE*R(.76,1.12),'shale',PLATE,
                 a=.12+.11*sin(i),lean=V(7,0,-14),tilt=V(.31,0,.26),n=6)
        talus(g,O,43,19,6,CLAY,'soil',.7)

def spires(g,k):
    if k==1:
        rock(g,O,(26,111,24),SAND,'shale',BLADE,lean=V(16,0,9),tilt=V(.5),noise=.046)
        for j in range(4):
            a=j*TAU/4+.21
            rock(g,ray(a)*17,(11,R(23,56),15),SAND*.85,'shale',BLADE,
                 lean=V(13,0,2),n=6)
    elif k==2:
        rock(g,O,(34,43,26),SAND*.9,'rock')
        for s,h in [(-1,73),(1,88)]:
            rock(g,V(s*9,22,-s*3),(19,h,18),SAND*R(.93,1.06),'shale',BLADE,
                 lean=V(s*25,0,5),tilt=V(-s*.53),n=7)
            rock(g,V(s*16,0,12),(14,48,14),SAND*.84,'rock',BLADE,lean=X*s*9)
    else:
        profile=[(-.06,1),(.14,.93),(.24,.76),(.32,.72),(.41,.49),(.55,.54),(.58,.41),(.75,.31),(.93,.61),(1,.72)]
        rock(g,O,(32,81,28),SAND,'shale',profile,lean=V(-5),noise=.018)
        rock(g,V(-5,69),(41,18,31),C('b78562'),'shale',PLATE,tilt=V(.06),chop=.1)
        rock(g,V(-6,80),(48,17,42),C('d7a06c'),'rock',[(0,.85),(.29,1),(.85,.92),(1,.78)],
             tilt=V(.06),chop=.13)
    talus(g,O,39,28,7,SAND,'rock')

def crater(g,p,rad,profile,col,m='cinder',n=25,twist=0.,variation=.11):
    """Outer shoulder, broken scarp, undercut, then a closed recessed floor."""
    base=perimeter(n,variation)
    marks=np.array([R(-1,1) for _ in base])
    # Preserve the floor and soften the exposed bank. Impact fans have a
    # breached side, collapsed basins retain blocks, whirlpools spiral in.
    if g.key.startswith('D17-'):
        azimuth=np.arctan2(-base[:,2],base[:,0])
        if g.key=='D17-01':
            marks=.51*marks-2.45*np.maximum(0,np.cos(azimuth+.82))**12
        elif g.key=='D17-02':
            marks=.63*marks+.74*np.sin(azimuth*4.+.9)
        else:
            marks=.46*marks+.52*np.sin(azimuth*3.)
    rings=[]
    colors=[]
    for i,(r,h,tint) in enumerate(profile):
        a=twist*i
        points=(np.outer(base[:,0],ray(a))+np.outer(base[:,2],ray(a-PI*.5)))*rad*r
        points[:,1]=h+marks*max(.07,abs(h)*.22)
        rings.append(p+points)
        colors.append(col*(tint*(1+marks[:,None]*.13)))
    g.patch(rings,colors,m,(max(1,round(rad*.12)),np.linspace(0,1,len(profile))),True)
    g.cap(rings[-1],col*profile[-1][2]*.78,m)
    return np.asarray(rings)

def volcanic(g,k):
    if k==1:
        for i in range(7):
            a=i*2.4
            p=ray(a)*(20 if i else 0)
            w=R(14,20)
            h=R(28,49) if i else 61
            rows=rock(g,p,(w,h,w),COAL,'cinder',[(0,1),(.26,.92),(.38,.78),(.64,.84),(.93,.65),(1,.55)],
                      lean=ray(a)*10,tilt=V(-.13))
            with g.pivot('veins',p,i):
                for j in (0,2,4,6):
                    chain=[row[(j+t//2)%len(row)] for t,row in enumerate(rows)]
                    g.sweep(chain,[.48,.9,1.21,.53,.73,.11],C('fd8240'),'ember',5)
                g.outlet('ember',chain[-1]+Y*.12,Y+ray(a)*.26,i)
        talus(g,O,42,17,6,COAL,'cinder')
    elif k==2:
        crater(g,O,52,
               [(1,-1,.52),(.87,8,.86),(.74,15,1.07),(.59,17,1.27),(.5,11,.73),(.33,2,.37),(.18,.5,.26)],BASALT,n=32)
        for i in range(11):
            rock(g,ray(i*.58)*35,(R(4,10),R(14,21),R(4,8)),BASALT*R(.82,1.3),'cinder')
        talus(g,O,56,32,6,COAL,'cinder')
    else:
        for i,p in enumerate([O,V(-27,0,-9),V(25,0,12)]):
            size=27 if not i else 16
            h=size*R(1.38,1.93)
            rows=crater(g,p,size,[(1.16,-1,.61),(.86,h*.27,.76),(.65,h*.74,.88),(.73,h,.95),
                (.49,h*1.01,1.45),(.37,h*.82,.62),(.25,h*.62,.21)],COAL,n=15,variation=.15)
            with g.pivot('fumarole',p,i):
                g.pod(p+Y*h*.76,(size*.43,h*.09,size*.44),C('ff8b36'),'ember',13,5)
                for j in range(0,14,3):
                    g.sweep(rows[1:5,j],[.73,1.15,.72,.2],C('f07638'),'ember',5)
                mouth=rows[4].mean(axis=0)
                g.outlet('vent',mouth,Y+ray(i*2.4)*.085,i)
                g.outlet('ember',rows[4,i*3],Y+unit(rows[4,i*3]-mouth)*.24,i)
        talus(g,O,46,21,5,COAL,'cinder',.74)

def reef(g,k):
    if k==1:
        places=[(ray(i*2.37)*np.sqrt(i)*15,R(14,23),R(9,18)) for i in range(8)]
    else:
        places=[(V(-9),21,62),(V(13,0,-9),18,31),(V(8,0,11),10,21)]
    for p,r,h in places:
        rows=rock(g,p,(r,h,r*.79),SHORE*R(.86,1.13),'reef',BLOCK if k==1 else BLADE,
                lean=X*h*.28,n=8,tilt=V(.17,0,.16))
        a=rows[1].copy()
        a[:,1]=2.
        # Salt deposits break at the waterline. The upper limit follows
        # the local overhang rather than a constant painted stripe.
        lick=np.sin(a[:,0]*.32+a[:,2]*.122)[:,None]
        band=np.array([a-V(0,2.25),a+Y*(.21+.39*lick),lerp(a,rows[2],.15)+Y*(.56+.46*lick)])
        band=p+(band-p)*1.041
        g.patch(band,[SHORE*.56,C('617c58'),C('b4a575')],'reef',(3,[0,.21,.49]),True)
        for i in range(5):
            pos=lerp(rows[2,i*2],rows[2,i*2+1],.32)
            size=.86+.22*cos(i*2.21+p[0])
            g.pod(pos,(1.78*size,1.31*size,1.78*size),MILK*.82,'rock',6,4)
            g.pod(pos+V(.36,.86*size),(.94*size,.76,.9*size),MILK,'rock',5,4)
    talus(g,O,44,13,5,SHORE,'reef',.72)

def frost(g,k):
    for i in range([1,13,7][k-1]):
        p=ray(i*2.4)*np.sqrt(i)*(12 if k!=3 else 9)
        if k==1:
            size=(52,11,37)
        elif k==2:
            w=R(12,25)
            size=(w,R(12,25)*(1.29-.049*i),w*.86)
        else:
            size=(R(8,15),R(37,68) if i else 93,R(9,15))
        row=rock(g,p,size,ICE*R(.85,1.09),'ice',PLATE if k!=3 else BLADE,
                 lean=ray(i*2.4+.63)*size[1]*.26,tilt=ray(.2+i)*.19,
                 n=6,detail=True,ice=True,noise=.045)
        # Fracture at a different point on each floe, keep the glassy
        # edges and vary the width of the white stress lines.
        start=lerp(row[-1].mean(axis=0),row[-1,(i*5)%12],.19)+Y*.5
        for j in range(1,11,4):
            mid=lerp(start,row[-1,j],.59)+Y*.45+ray(j+i)*(.058*size[0])
            g.sweep([start,mid,row[-1,j]],[.28,.57 if k==1 else .42,.11],WHITE,'ice',4)
        if k==1:
            for j in (1,2,6,8):
                pt=row[-1,j]
                rock(g,pt-Y*1.04,(9,2.2,5),WHITE*.93,'snow',PLATE,n=6)
    talus(g,O,51 if k==1 else 41,16,6,ICE,'ice',.72)

def impact(g,k):
    if k==1:
        crater(g,O,53,[(1.04,-.68,.64),(.93,.71,.97),(.62,5.1,1.08),
           (.56,6.3,1.2),(.5,4,.72),(.43,1.62,.58),(.17,.34,.32)],CLAY,'soil',39)
        for i in range(34):
            a=i*2.4
            w=R(1,4)
            rock(g,ray(a)*R(32,57),(w*R(1.6,4),w*.56,w*.51),CLAY*R(.67,1.12),'soil',PLATE,a=a,n=5,detail=False)
    if k==2:
        crater(g,O,48,[(1.1,-.1,.66),(.91,2,1.03),(.82,3,1.14),(.69,1,.49),
                      (.52,.22,.31),(.21,.11,.18)],SLATE,'soil',16,variation=.24)
        for i in range(11):
            a=i*TAU/11
            p=ray(a)*37
            rock(g,p,(R(8,15),R(2,6),R(7,14)),SLATE*R(.76,1.1),'shale',PLATE,
                 a=a,tilt=.21*ray(a),n=6)
        talus(g,O,55,20,4,SLATE,'shale')
    if k==3:
        crater(g,O,53,[(1.05,-.2,.63),(.86,1.45,1.1),(.57,3.4,.87),
                      (.41,1.56,.65),(.23,.46,.26),(.08,.37,.14)],SAND,'soil',28,twist=.041)
        for j in range(9):
            rings=[]
            for t in np.linspace(0,1,17):
                ang=j*TAU/9+2.6*t
                p=ray(ang)*(9+42*t)+Y*(.45+sin(t*PI)*3.68)
                w=1.21+sin(t*PI)*2.6
                rings.append([p+ray(ang)*w,p+Y*(.46+sin(t*PI)*1.7),p-ray(ang)*w])
            g.patch(rings,np.broadcast_to(np.stack((SAND*.76,SAND*1.11,SAND*.48)),(17,3,3)),
                    'soil',(1,np.linspace(0,2,17)),reverse=True)
        talus(g,O,52,16,3,SAND,'soil')

def voronoi(points,border):
    # Bisect this small patch directly, retaining each shard's irregular rim.
    for i,pt in enumerate(points):
        poly=list(border)
        for j,other in enumerate(points):
            if i==j:continue
            middle=.5*(pt+other)
            delta=other-pt
            out=[]
            for a,b in zip(poly,poly[1:]+poly[:1]):
                x=(a-middle)@delta
                y=(b-middle)@delta
                if x<0:out.append(a)
                if (x<0)!=(y<0):out.append(lerp(a,b,x/(x-y)))
            poly=out
            if len(poly)<3:break
        if len(poly)>2:
            center=np.mean(poly,axis=0)
            yield center,np.array(poly)-center

def fissure(g,coords,w,color,m='soil',core=None,level=.31):
    stations=[]
    for i,p in enumerate(coords):
        tangent=unit(coords[min(i+1,len(coords)-1)]-coords[max(0,i-1)])
        side=np.cross(tangent,Y)
        z=level+.035*sin(i)
        width=w*(.18+.81*sin(i*PI/(len(coords)-1)))*R(.74,1.19)
        p=p+Y*z
        lip=sin(.24*p[0]-.17*p[2])*.19
        stations.append([p+side*width*2,p+side*width+Y*(.61+lip),p+side*(.49+lip)*width,
                         p-side*(.55-lip)*width,p-side*width+Y*(.49-lip),p-side*width*2])
    stations=np.array(stations)
    shades=np.array([color*.69,color*1.43,color*.21,color*.23,color*1.13,color*.71])
    g.patch(stations,np.broadcast_to(shades,stations.shape),m,reverse=True)
    if core:
        g.patch(stations[:,2:4,:]+Y*.13,C('7bd0ee'),core,reverse=True)

def cracks(g,k):
    if k==1:
        pts=[ray(i*2.4)*9.25*np.sqrt(i) for i in range(31)]
        for p,section in voronoi(pts,np.array([ray(i*TAU/16)*50 for i in range(16)])):
            base=section*(.899+.035*cos(p[2]*.21))
            facet(g,p,base,[(-.5,.86),(.23,1),(1.1,.96),(1.5,.78)],CLAY*R(.83,1.11),'soil',
                  slope=ray(.23*p[0])*.039,noise=.076,detail=False)
        talus(g,O,51,15,1.86,CLAY,'soil')
        return
    base=SLATE if k==2 else ICE
    m='shale' if k==2 else 'ice'
    for j in range(5 if k==2 else 11):
        a=j*2.4
        d=ray(a)
        side=ray(a+PI/2)
        length=R(38,71)
        pts=[d*t*length+side*R(-4,4)*min(1,t*12) for t in np.linspace(0,1,10)]
        fissure(g,pts,R(1.28,2.42) if k==2 else R(.64,1.16),base,m,'lumen' if k==2 else None,.44+j*.038)
        for t in (3,6):
            b=a+(-1)**(t+j)*R(.61,1.2)
            branch=[pts[t],pts[t]+ray(b)*9,pts[t]+ray(b+.2)*14,pts[t]+ray(b)*23]
            fissure(g,branch,R(.37,.96),base,m,None,.25)
            if k==3:
                for r in range(2):
                    point=lerp(pts[t],pts[t+1],r*.6)
                    g.sweep([point+Y*.67,point+Y*.72+ray(b+1.41)*R(6,14)],[.37,.04],WHITE,'ice',4)
    talus(g,O,21,27,2.33,base,m)

def repair(g,k):
    if k==1:
        pts=[V(R(-31,31),0,R(-24,24)) for i in range(15)]
        bounds=np.array([V(-42,0,-27),V(-42,0,27),V(42,0,27),V(42,0,-27)])
        for p,section in voronoi(pts,bounds):
            # An off-centre impact opens the joints toward one end.
            bruising=np.exp(-((p[0]-15)**2+(p[2]+7)**2)/330)
            facet(g,p,section*(.955-.12*bruising),[(-1,.91),(.71,1),(R(1.55,2.41),.96-.08*bruising)],SLATE*R(.8,1.19),
                  'shale',slope=ray(R(0,TAU))*.09,noise=.018)
        talus(g,O,39,21,3,SLATE,'shale',.84)
    if k==2:
        base=[V(-33,0,-24),V(-36,0,15),V(-23,0,26),V(28,0,24),V(36,0,8),V(34,0,-23)]
        facet(g,O,np.array(base),[(-1,.99),(.91,1),(1.24,.94)],BASALT*.84,'cinder',noise=.013)
        for s in (-1,1):
            for row in range(3):
                z=(row-1)*14
                pts=np.array([V(-13,0,-6.6),V(-13,0,6.6),V(13,0,6.6),V(13,0,-6.6)])
                plate=IRON*R(.89,1.16)
                # The replacement plate is cleaner, with a narrower lip.
                new=s>0 and row==1
                facet(g,V(14*s,0,z),pts,[(.37,.94),(1.77,1),(2.17,.97 if new else .92)],
                      plate*1.18 if new else plate*V(.94,.91,.86),'iron',noise=.009)
                for x in (-9,9):
                    p=V(14*s+x,2.08,z-3)
                    g.sweep([p,p+Y*.42],[.97,.82],C('a99877'),'iron',6)
                p=V(14*s,2.28,z+2)
                g.sweep([p-X*8,p+X*8],[.44,.44],C('c7a258'),'iron',5)
        talus(g,O,46,24,2.42,BASALT,'cinder',.73)
    if k==3:
        # Pitted asphalt with remnants of a broken ochre edge marking.
        for j in range(26):
            p=V(R(-42,42),0,R(-26,26))
            w=R(2.53,14)
            rock(g,p,(w*1.3,R(.32,1.23),w),BASALT*R(.57,1.28),'cinder',PLATE,n=7,detail=False)
        for j in range(11):
            p=V(j*7-36,1.21,10+.61*sin(j*.79))
            if j%3!=1:
                rock(g,p,(R(2,5),.44,R(.92,2.11)),C('bf9960')*(.88+.12*cos(j)),'soil',PLATE,
                     n=6,detail=False,a=.13*sin(j))
        fissure(g,[V(x,1.17,R(-5,4)) for x in range(-44,43,6)],.95,SLATE,'soil')
        talus(g,O,42,54,1.79,SLATE,'soil',.67)

def cave(g,k):
    # Blind passage, oriented partly upwards for an oblique RTS lens.
    axis=unit(V(0,.54,1))
    up=np.cross(axis,X)
    w=32 if k==2 else 24
    center=V(0,18,9)
    rings=[]
    colors=[]
    rim=perimeter(24,.102)
    for depth,span,c in [(-46,1.46,.61),(-34,1.91,.74),(-12,1.88,.91),(5,1.48,1.06),
                          (15,1.07,1.17),(11,.84,.68),(-2,.72,.29),
                          (-27 if k==2 else -6,.53,.14 if k==2 else .45)]:
        arr=[]
        for a,_,b in rim:
            wear=sin(3.71*a+2.4*b)*min(1.,max(0.,(depth+28)/30))
            q=center+X*a*w*span+up*(-b*w*span*.83)+axis*(depth+wear*(2.9 if k==2 else 1.6))
            q[1]=max(q[1],-2.2)
            arr.append(q)
        rings.append(np.asarray(arr))
        colors.append(SLATE*c)
    g.patch(rings,colors,'rock',(4,np.arange(len(rings))*.55),closed=True)
    g.cap(rings[-1],BASALT*(.18 if k==2 else .45),'rock')
    for i,a in enumerate(np.linspace(-.23,PI+.23,12)):
        p=center+(X*cos(a)+up*sin(a)*.83)*w*1.14+axis*9
        rock(g,p-Y*7,(R(6,12),R(13,18),R(6,12)),SLATE*R(.8,1.12),'shale',n=7)
        if k==2 and 2<i<10:
            tip=p-up*R(13,24)
            g.sweep([p,p-up*7,tip],[4.7,3.15,.27],C('a18e77'),'rock',7,flute=.13)
    for sign in (-1,1):
        for j in range(3):
            rock(g,V(sign*w*(1.16+.26*j),0,R(-13,24)),(15,R(21,47),19),BASALT*1.25,'rock',n=7)
    talus(g,Z*31,48,25,6,SLATE,'rock',.68)
    if k==1:
        for i in range(6):
            rock(g,V(R(-19,19),0,R(11,21)),(R(4,8),R(7,15),R(5,8)),SAND*.86,'shale',n=6)

def scar(g,k):
    if k==1:
        for row in range(5):
            for col in range(3):
                p=V((col-1)*30+3*sin(row+col),0,-25+row*12+2*cos(col+row))
                rock(g,p,(R(18,24),48-row*9+R(-2,2),R(13,17)),SLATE*R(.8,1.11),'shale',
                     PLATE,a=R(-.09,.09),tilt=V(-.069,0,-.14),n=7,noise=.029)
    elif k==2:
        for j in range(4):
            rock(g,V(j*21-33,0,-23),(17,R(27,59),18),SLATE,'shale',lean=V(-5,0,-4))
        for i in range(15):
            w=R(6,16)
            pos=V(R(-41,41),0,R(-11,37))
            fall=(pos[2]+11)/48
            rock(g,pos,(w,R(9,28)*(1-.38*fall),w*.73),SLATE*R(.74,1.12),'rock',
                 tilt=ray(i*2.4)*.29,a=.36*sin(i),n=6)
        talus(g,Z*29,34,24,4,SLATE,'rock')
    else:
        rock(g,V(0,0,-24),(41,16,13),BASALT,'rock',PLATE)
        for sign in (-1,1):
            for j in range(4):
                p=V(sign*(25+j*4+2*sin(1.82*j)),0,j*13-32)
                rock(g,p,(21,R(33,57)-j*4,17),SLATE*R(.77,1.11),'rock',PLATE,
                     tilt=V(sign*.43,0,-.26),lean=X*sign*7)
        for i in range(6):
            rock(g,V(R(-13,13),0,R(-27,6)),(7,R(8,17),8),SLATE*.9,'shale',n=5)
    talus(g,O,55,20,4,SLATE,'shale',.77)

def build(g,group,k):
    {8:outcrop,9:schist,10:spires,11:volcanic,12:reef,13:frost,
     17:impact,18:cracks,19:repair,20:cave,21:scar}[group](g,k)
