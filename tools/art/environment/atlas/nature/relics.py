"""D14-D16. Exposed skeletons, burrow rims and branching alien colonies."""
from kit import C,V,X,Y,Z,O,PI,TAU,sin,cos,ray,unit,lerp,R,np
from strata import talus,crater

BONE=C('d6be90')
SPLIT=C('f3dca6')
MARROW=C('7e6246')
CAVITY=C('39282a')
RIND=C('825041')
PITH=C('dc9353')
LAGOON=C('51897c')
GLOW=C('96d8bd')
HONEY=C('efac52')
INK=C('4e3142')

def ridge(g,rings,index,rise,spread,edge,peak,mat):
    """A tapered fold following three adjacent columns of an existing loft."""
    rail=rings[:,index]
    normals=np.array([unit(v) for v in rail-rings.mean(axis=1)])
    taper=np.sin(np.linspace(.06,PI-.06,len(rail)))[:,None]
    roll=spread*(.28+.72*taper)
    left=lerp(rail,rings[:,index-1],roll)
    right=lerp(rail,rings[:,(index+1)%rings.shape[1]],roll)
    rows=np.stack((left,rail+normals*rise*taper,right),axis=1)
    g.patch(rows,np.array([[edge,peak,edge]]),mat,(.17,np.linspace(0,1,len(rail))))

def snapped(g,ring,axis,depth):
    # Keep the cut inside the shaft envelope. A chipped cortex surrounds
    # porous cancellous bone, with a second, much darker marrow channel.
    center=ring.mean(axis=0)
    a=np.arange(len(ring))*TAU/len(ring)
    notch=(.31+.17*np.cos(3*a)+.11*np.sin(5*a))[:,None]
    section=ring-center
    inner=center+section*(.68+.09*np.sin(4*a))[:,None]
    rows=[ring,center+section*.92+axis*depth*notch,
          inner+axis*depth*notch,inner-axis*depth*.16,
          center+section*.38-axis*depth*.53]
    g.patch(rows,[BONE,SPLIT,BONE,MARROW,CAVITY],'ivory',(1,[0,.18,.32,.54,.95]),True)
    g.cap(rows[-1],CAVITY*.65,'ivory',bump=-axis*depth*.22)

def cup(g,center,axis,width,height,sections,col,mat='ivory',n=13,*,shape='',side=1):
    # Loft with continuous outside, lip and recessed inner surfaces. The
    # passage ends on a separate rear disk, leaving the opening unbridged.
    axis=unit(axis)
    right=unit(np.cross(Y if abs(axis[1])<.95 else -Z,axis))
    up=np.cross(axis,right)
    angles=np.arange(n)*TAU/n
    section=np.array([(right*cos(a)*width+up*sin(a)*height)*R(.94,1.07)
                     for a in angles])
    lobes=np.array([R(-.07,.07)*width for _ in section])[:,None]*axis
    x,y=np.cos(angles)[:,None],np.sin(angles)[:,None]
    if shape=='orbit':
        # A pitched orbital roof and pinched inner corner break the round
        # goggle outline. Both sides face up as well as forward.
        section+=up*height*(.19*x*side+.12*x*x-.12*y*y)+right*width*.11*y*side
        lobes+=axis*height*(.14*y-.08*x*side)
    elif shape=='nasal':
        section+=right*width*(.32*x*y+.22*y*side)
    elif shape=='fracture':
        lobes+=axis*width*(.19*np.sin(3*angles)+.14*np.cos(5*angles))[:,None]
    points=[]
    colors=[]
    for i,(depth,r,tint) in enumerate(sections):
        points.append(center+axis*depth+r*(section+lobes))
        shade=1+.14*y+.06*np.cos(3*angles)[:,None]
        if mat=='hive' and i>=len(sections)-3:
            shade=shade*(.9+.18*np.cos(4*angles)[:,None])
        colors.append(col*tint*shade)
    g.patch(points,colors,mat,(1,np.linspace(0,1,len(points))),closed=True)
    g.cap(points[-1],colors[-1].mean(axis=0)*.56,mat)
    return np.asarray(points)

def skull(g):
    # An elongated desert grazer. Tilt the muzzle forward and the orbits
    # slightly outwards so their bony ridges remain visible from above.
    vault=g.pod(V(0,19,-9),(22,20,23),BONE*.91,'ivory',15,10)
    g.pod(V(0,12,14),(13,12,22),BONE*.82,'ivory',11,7)
    g.pod(V(0,7,2),(19,9,18),MARROW,'ivory',10,7)
    crown=[V(0,33,-15),V(0,40,-2),V(0,34,12),V(0,24,21),V(0,16,34)]
    keel=g.sweep(crown,[5,4,3.1,2.5,1.4],[MARROW,BONE,SPLIT,BONE,SPLIT],
                 'ivory',8,flute=.09)
    # The dorsal suture splits into two short ridges above the temples.
    ridge(g,keel,2,.32,.32,SPLIT,MARROW,'ivory')
    for index in (1,6):
        ridge(g,vault[4:9],index,1.26,.53,MARROW,BONE,'ivory')
    for s in (-1,1):
        origin=V(s*14.9,26,10)
        normal=unit(V(s*.47,.55,.83))
        orbit=cup(g,origin,normal,10.1,8.4,
            [(-9,1,.54),(.8,1.25,.86),(4,1.09,1.03),(5,.94,1.18),
             (3.4,.83,.42),(.7,.76,.19),(-1.6,.53,.13)],BONE,n=16,shape='orbit',side=s)
        # A deep brow sweeps continuously into the horn base.
        brow=[V(s*3,33,14),V(s*12,37,8),V(s*22,32,3),V(s*19,31,-5)]
        g.sweep(brow,[2.8,4.3,3.2,4.1],[BONE,SPLIT,BONE,MARROW],'ivory',9,squash=.83)
        cheek=[V(s*19,24,-13),V(s*26,17,-5),V(s*25,13,11),V(s*15,9,20),V(s*10,11,31)]
        g.sweep(cheek,[4.1,3.4,2.6,2.7,2],[MARROW,BONE,BONE,SPLIT,BONE],'ivory',8)
        # The jugal plate ties the outer eye rim to the jaw. Keep the
        # triangular opening behind it so it reads separately from the skull.
        rim=orbit[2,0 if s>0 else 8]
        g.sweep([rim,lerp(rim,cheek[2],.56)+X*s*1.7,cheek[2]],
                [2.5,1.74,2.24],[SPLIT,BONE,MARROW],'ivory',6,squash=.72,cap=False)
        g.sweep([V(s*16,14,-10),V(s*18,4,3),V(s*11,1,27),V(s*5,3,35)],
                [4.6,3.3,2.5,1.1],BONE*.86,'ivory',7)
        cup(g,V(s*5.1,16,31),V(s*.31,.59,.87),4.25,6.67,
            [(-2,1.21,.67),(3,1,1.12),(3.4,.74,.93),(2.4,.66,.32),(.8,.48,.16)],
            BONE,n=10,shape='nasal',side=s)
        horn=[V(s*15,29,-9),V(s*22,32,-13),V(s*32,36,-14),
              V(s*41,42,-17),V(s*48,48,-26),V(s*51,49,-35)]
        widths=[7,8,5.36,4.17,2.14,.18]
        if s<0:
            horn=horn[:-2]
            widths=widths[:-2]
        axis=unit(horn[-1]-horn[-2])
        if s<0: horn[-1]=horn[-1]-.91*axis
        core=g.sweep(horn,widths,[lerp(MARROW,BONE,i/(len(horn)-1)) for i in range(len(horn))],
                     'ivory',10,flute=.06,cap=False)
        if s<0: snapped(g,core[-1],axis,1.58)
        else: g.cap(core[-1],SPLIT,'ivory')
        # One annulated sheath follows the flare and roots of the horn.
        # Lower dark bands remain legible even when the ridges are subpixel.
        d=unit(horn[2]-horn[1])
        collar=[horn[1]+d*t for t in (-1.6,0,1.2,2.2,3.7,5.2,6.7,7.7,9.5)]
        g.sweep(collar,[7.5,8.64,8.3,7.4,7.93,6.64,7.05,6.69,5.3],
                [MARROW,BONE,SPLIT,MARROW,BONE,MARROW,BONE,BONE*.85,MARROW],
                'ivory',10,twist=.064,cap=False)
        for j in range(5):
            p=V(s*(12.8-j*1.07),9,15+j*4.3)
            height=R(4,6.5)
            if not (s<0 and j==3):
                g.sweep([p,p-Y*2.4,p-Y*height+Z],[1.64,1.57,.78],
                        [MARROW,BONE,SPLIT],'ivory',6)
        tusk=V(s*10.5,9,29)
        g.sweep([tusk,tusk+V(s*3,-5,7),tusk+V(s*4,-5.7,12),tusk+V(s*6,-1,16)],
                [2.13,1.69,.91,.17],SPLIT,'ivory',7)
    talus(g,O,43,15,4,MARROW,'soil')

def vertebra(g,p,direction,w,next_center=None):
    axis=unit(direction)
    side=unit(np.cross(axis,Y))
    up=np.cross(side,axis)
    path=[p+t*w*axis for t in (-.53,-.42,-.31,0,.34,.46,.52)]
    g.sweep(path,np.array([.52,.61,.45,.39,.49,.57,.49])*w,
            [MARROW,SPLIT,BONE*.87,BONE*.73,BONE,SPLIT,MARROW],'ivory',8,basis=up,squash=1.24)
    if next_center is None:
        g.sweep([p+axis*w*.39,p+axis*w*.59],[w*.35,w*.31],MARROW,'ivory',7)
    else:
        # Follow the true chord. The gaps are widest at the bends of the tail.
        g.sweep([lerp(p,next_center,t) for t in (.31,.5,.71)],
                [w*.39,w*.34,w*.41],[MARROW,CAVITY,MARROW],'ivory',6,cap=False)
    # The neural arch bridges a dark canal. Its thin blade rises from the
    # arch rather than filling the canal or intersecting the vertebral body.
    arch=[p+side*w*x+up*w*y for x,y in ((-.52,.26),(-.36,.66),(0,.85),(.36,.66),(.52,.26))]
    g.sweep(arch,np.array([.2,.16,.17,.16,.2])*w,[MARROW,BONE,SPLIT,BONE,MARROW],
            'ivory',6,basis=axis,squash=.79,cap=False)
    g.sweep([arch[2],p+up*w*1.04-axis*w*.18,p+up*w*1.31-axis*w*.47],
            [w*.26,w*.22,w*.11],[BONE*.84,BONE,SPLIT],'ivory',6,basis=axis,squash=.64)
    roots={}
    for s in (-1,1):
        root=p+s*side*w*.69+up*w*.25
        roots[s]=root
        g.sweep([p+s*side*w*.25,root,p+s*side*w*.93+axis*w*.1+up*w*.18,
                 p+s*side*w*1.11+axis*w*.18+up*w*.14],
                [w*.33,w*.24,w*.15,w*.137],[MARROW,SPLIT,BONE*.85,BONE],'ivory',6)
    return roots

def spine(g,ribs=False):
    length=10 if ribs else 14
    path=[V((j-(length-1)*.5)*9.4,18+14*sin(j*.32) if ribs else 5.2+2.6*cos(j*.47),
           3*sin(j*.6) if ribs else 12*sin(j*.54-.93)) for j in range(length)]
    for j,p in enumerate(path):
        axis=unit(path[min(j+1,length-1)]-path[max(j-1,0)])
        width=(9.73 if ribs else 10.48)-j*.21
        roots=vertebra(g,p,axis,width,path[j+1] if j+1<length else None)
        if ribs and 0<j<9:
            for side in [-1,1]:
                w=side*(15+17*sin(j*.37))
                stations=[roots[side],p+V(-3,1,w*.53),p+V(-5,-5,w*.88),
                          V(p[0]-5,p[1]*.52,p[2]+w),V(p[0]-3,4,p[2]+w*.87),V(p[0]+3,-.74,p[2]+w*.55)]
                widths=[2.51,2.56,2.11,1.95,1.26,.72]
                tint=R(.87,1.08)
                shades=[MARROW,BONE,SPLIT,BONE,BONE*.86,MARROW]
                broken=(j,side) in {(3,1),(7,-1)}
                if broken:
                    stations=stations[:4]
                    widths=widths[:4]
                ribshell=g.sweep(stations,widths,np.array(shades[:len(stations)])*tint,
                                 'ivory',7,squash=.72,cap=False)
                if broken:
                    snapped(g,ribshell[-1],unit(stations[-1]-stations[-2]),1.08)
                else:
                    ridge(g,ribshell[:5],2,.4,.58,BONE*.83,SPLIT,'ivory')
    if ribs:
        for j in (0,9):
            p=path[j]
            g.sweep([p,p-Y*7,p-Y*13,p-Y*17],[3.42,3.58,2.48,1.14],BONE,'ivory',7)
    talus(g,O,61 if not ribs else 47,23,3.1,MARROW,'soil',.43 if not ribs else .83)

def remains(g):
    for i,(p,a,length) in enumerate([(V(-23,4,-9),.37,48),(V(4,3,21),.72,43),(V(22,3.8,9),1.85,44),
                      (V(-17,2,-27),2.93,21),(V(31,2,-14),1.14,17),(V(-24,2,23),1.53,26)]):
        d=ray(a)
        w=R(2.2,4.2)
        body=[p+d*t*length+Y*sin(PI*(t+.5))*1.7 for t in (-.5,-.33,-.11,.19,.39,.5)]
        broken=i in (1,4)
        shaft=g.sweep(body,np.array([1.65,1.14,.81,.83,1,1.29])*w,
                      [MARROW,BONE*.78,BONE,SPLIT,BONE*.81,MARROW],'ivory',8,cap=False)
        dorsal=int(np.argmax(shaft[2,:,1]))
        ridge(g,shaft[1:5],dorsal,w*.17,.58,BONE*.81,SPLIT,'ivory')
        for s in (-1,1):
            point=body[0 if s<0 else -1]
            if broken and s>0:
                cut=cup(g,point,d+Y*.31,w*1.31,w*1.27,
                        [(-1.2,1,.72),(1.4,1,1),(1.84,.86,1.21),(1.7,.71,.85),
                         (.29,.62,.36),(-1.2,.52,.15)],BONE,shape='fracture')
                for index in (2,5,9):
                    ridge(g,cut[2:],index,-.34,.56,MARROW,BONE,'ivory')
            else:
                # A stained central saddle separates the paired condyles.
                # Their crests blend into the shaft rather than ending on a ball.
                across=ray(a+PI/2)
                for sign in (-1,1):
                    boss=point+across*w*sign*.76
                    g.pod(boss,(w*1.18,w*1.32,w*1.18),BONE*(.96+.09*sign),'ivory')
                    if length>30:
                        neck=body[1 if s<0 else -2]+across*w*sign*.46
                        g.sweep([boss+Y*w*.58,lerp(boss,neck,.52)+Y*w*.89,neck+Y*w*.67],
                                [w*.39,w*.34,w*.14],[SPLIT,BONE,MARROW],'ivory',5,cap=False)
    # Cortical flakes shed from the broken ends, partly lost in the soil.
    for place,heading,size in [(V(14,.45,12),.13,5.3),(V(19,.28,2),1.3,3.4),
                              (V(32,.16,-23),2.8,4.6),(V(27,.25,-26),.49,2.2)]:
        direction=ray(heading)
        g.sweep([place-direction*size*.47,place+Y*.29,place+direction*size*.53],
                [.31,size*.24,.14],[MARROW,SPLIT,BONE],'ivory',4,basis=Y,squash=.71)
    for i in range(4):
        vertebra(g,V(15+5*i,3,-21+R(-7,7)),unit(X-Z*.4),4.5)
    talus(g,O,45,19,3.5,MARROW,'soil',.76)

def bone(g,k):
    [skull,spine,lambda m:spine(m,True),remains][k-1](g)

def burrow(g,k):
    if k==1:
        mouth=crater(g,O,48,[(1,-2,.58),(.79,7,.94),(.69,13,1.18),(.62,12,.91),
                            (.53,7,.6),(.46,3,.37),(.31,.43,.19)],RIND,'hive')
        # Fleshy pleats run down into the throat. They stay on the fixed
        # wall while the five groups of hooked plates flex over them.
        for i in range(0,25,2):
            ridge(g,mouth[3:],i,-2.19,.69,INK*.68,RIND*1.25,'hive')
        # Three adjacent teeth share one valve. Keep the crater stationary.
        for slot in range(5):
            foot=ray((slot*3+1)*TAU/15)*25
            with g.pivot('valve',foot,slot,'breathe',Y,.038):
                for i in range(slot*3,slot*3+3):
                    a=i*TAU/15
                    d=ray(a)
                    p=d*30
                    mid=p+d*2+Y*14
                    end=p-d*R(4,11)+Y*R(19,28)
                    hook=lerp(mid,end,.57)+d*1.46
                    plate=g.sweep([p-d*5-Y,p+d*4+Y*5,mid,hook,end],[7,6,4.73,2.39,.26],
                                  [INK,RIND,PITH*.88,PITH,SPLIT],'hive',8,flute=.1,cap=False)
                    ridge(g,plate[1:],int(np.argmax(plate[2]@d)),.83,.75,RIND,PITH,'hive')
                    g.sweep([p+d*6+Y*4,p+d*12+Y*2,p+d*R(14,24)-Y],
                            [2.85,1.42,.17],[RIND,PITH*.75,INK],'hive',6,squash=.81)
                    if i%3==0:
                        rim=cup(g,p+d*8+Y*8,Y+d*.3,4.2,4.5,
                            [(-5,1,.6),(2,1,.94),(3,.8,1.46),(2.4,.63,1.24),
                             (1,.55,.36),(-1,.39,.18)],RIND,'hive')
                        g.outlet('vent',rim[2].mean(axis=0),Y+d*.3,slot)
        g.pod(Y*.42,(12,1.1,11),INK*.55,'wax',14,4)
        talus(g,O,51,19,4.5,RIND,'soil')
    elif k==2:
        pit=crater(g,O,43,[(1,-2,.43),(.82,7,.74),(.72,11,1.24),(.65,10,1),
                          (.48,2,.46),(.27,.61,.27)],INK,'hive')
        for i in range(1,25,3):
            ridge(g,pit[2:],i,-1.7,.82,INK,RIND*1.24,'hive')
        for j in range(9):
            a=j*2.4
            d=ray(a)
            side=ray(a+PI/2)
            p=d*R(8,17)
            h=R(32,65)
            path=[p+d*(17*sin(PI*t*.91)+18*t*t)+Y*(t*h+sin(PI*t)*12)+side*sin(t*6+j)*9
                  for t in np.linspace(0,1,11)]
            path[-1]+=side*6-Y*3
            widths=[6.33,6,5.72,5,4.46,3.89,3.43,2.87,2.27,1.56,.47]
            skin=[lerp(INK,C('d97859'),t*.94)*(.92+.1*cos(t*5*PI+j)) for t in np.linspace(0,1,11)]
            with g.pivot('tendril',path[0],j,'swing',side,3.1+.44*sin(j)):
                ribs=g.sweep(path,widths,skin,'wax',8,flute=.058,twist=.029)
                # The wide muscle seam opposes the line of suckers. Both
                # follow the same twisting section and move with the arm.
                ridge(g,ribs[1:9],(j+1)%8,.54,.8,INK,C('eb9268'),'wax')
                for l in (3,4,5,6,7):
                    q=ribs[l,(j+5)%8]
                    axis=unit(q-path[l])
                    size=1-.077*(l-3)
                    cup(g,q,axis,1.54*size,1.61*size,[(-.6,.79,.64),(.86,1,1.21),
                        (.92,.68,.87),(.32,.47,.17)],PITH,'wax',7)
        # Assign the rim nodules to the nearest tentacle in angle. They pulse
        # on its event, but must not follow the tentacle away from the wall.
        spots=[ray(j*2.4)*R(28,38)+Y*R(5,9) for j in range(17)]
        by_arm=[[] for _ in range(9)]
        for p in spots:
            by_arm[max(range(9),key=lambda i:ray(i*2.4)@p)].append(p)
        for slot,points in enumerate(by_arm):
            with g.pivot('pit',O,slot):
                for p in points:
                    g.pod(p,(2.24,3.55,2.46),HONEY,'amber',6,4)
    else:
        for j in range(12):
            radius=R(7,14)
            p=ray(j*2.4)*np.sqrt(j)*11
            d=unit(Y+ray(j*2.4)*R(.08,.41))
            h=80-j*4.2+R(-5,5)
            with g.pivot('chimney',p,j,'breathe',d,.036):
                rim=cup(g,p+d*h,d,radius,radius*R(.78,1.),[(-h-4,1.42,.57),(-h*.68,.94,.81),
                       (-h*.26,.74,.87),(-7,.81,.98),(-4,1,1.23),(0,.97,1.24),(1,.74,1.19),
                       (-1,.64,.49),(-13,.5,.24),(-h*.69,.32,.12)],RIND,'hive',12)
                for t in (0,3,6,9):
                    g.sweep(rim[:6,t],[1.81,1.53,1.02,.84,1.08,.41],
                            [INK,RIND,PITH*.78,RIND,PITH,PITH*.91],'hive',5,cap=False)
                    # Inward septa catch the amber light below the rolled rim.
                    ridge(g,rim[6:],t,-radius*.14,.53,INK,PITH*.82,'hive')
                # A few young scales lift off one side of each mature shell.
                for t in ((j+1)%12,(j+5)%12):
                    ridge(g,rim[1:5],t,radius*.11,.84,RIND*.73,PITH,'hive')
                g.pod(p+d*(h-11),(radius*.44,radius*.12,radius*.44),HONEY,'amber',8,4,axis=d)
                g.outlet('vent',rim[6].mean(axis=0),d,j)
        talus(g,O,43,28,5,RIND,'soil')

def alien(g,k):
    if k==1:
        for j in range(10):
            d=ray(j*2.4)
            p=d*R(13,30) if j else O
            w=R(7,14) if j else 18
            h=R(18,33) if j else 49
            end=p+Y*h+d*6
            g.sweep([p-Y,p+Y*h*.43,end],[w*.54,w*.23,w*.42],
                    [INK,LAGOON,LAGOON*.66],'stem',8,flute=.12)
            with g.pivot('bladder',end,j,'breathe',Y,.042):
                skin=g.pod(end,(w,w*1.34,w*.92),C('cd8553')*R(.83,1.18),'wax',12,9,pinch=.26)
                for index in (0,3,6,9):
                    g.sweep(skin[:,index],np.linspace(1.1,.28,9),HONEY,'amber',5,cap=False)
                    # Raised green sepals cup the swollen underside. The dark
                    # upper seams sit between, never on, the luminous veins.
                    ridge(g,skin[1:5],index+1,.57,.86,LAGOON*.7,LAGOON*1.41,'wax')
                    ridge(g,skin[4:8],index+2,.35,.64,PITH,RIND,'wax')
                crown=g.pod(end+Y*w*1.31,(w*.33,w*.24,w*.33),SPLIT,'wax',7,4)
                g.outlet('pollen',crown[-1].mean(axis=0),Y+d*.16,j)
            for i in range(6):
                u=ray(i*1.05)
                tip=p+u*w*1.35+Y*w*.77
                leaf=LAGOON*R(.79,1.22)
                g.sweep([p,p+u*w*.81+Y*w*.39,tip],[w*.3,w*.22,.13],
                        [leaf*.52,leaf,lerp(leaf,GLOW,.35)],'stem',6,squash=.57)
    if k==2:
        def limb(start,direction,length,w,steps,base):
            axis=unit(direction)
            mid=start+axis*length*.51+ray(length)*length*.093
            tip=start+axis*length
            upper=lerp(base,C('f38f65'),.39)
            stem=g.sweep([start,mid,tip],[w,w*.84,w*.61],[base*.8,base*1.13,upper],
                         'hive',7,flute=.07,cap=False)
            if steps:
                g.pod(tip,[w*.76,w*.89,w*.71],upper,'hive',7,4)
                # Fan a pair of fluted buttresses out of the older branches.
                for index in (1,4):
                    ridge(g,stem,index,w*.12,.82,base*.72,upper*1.1,'hive')
                limb(tip,axis*.77+ray(R(0,TAU))*.51+Y*.16,length*.77,w*.71,steps-1,upper)
                limb(mid,axis*.52+ray(R(0,TAU))*.74+Y*.33,length*.71,w*.59,steps-1,upper)
            else:
                # A flared, scalloped calyx shares the branch's last ring.
                # The existing luminous polyp closes it from inside.
                lip=stem[-1]-tip
                buds=tip+lip*1.18+w*axis*(.5+.16*np.cos(np.arange(7)*TAU*3/7))[:,None]
                g.patch([stem[-1],buds,tip+lip*.61+axis*w*.41],
                        [upper,PITH,INK],'hive',(1,[0,.41,.72]),True)
                g.pod(tip+axis*w*.52,(w*.53,w*.45,w*.53),GLOW,'lumen',6,4,axis=axis)
        for j in range(6):
            d=ray(j*2.4)
            base=d*R(3,18)
            with g.pivot('coral',base,j,'swing',np.cross(Y,d),1.45):
                limb(base-Y,d*.68+Y*R(.51,1.78),R(20,32),R(4.1,6.1),3,C('8f4156'))
        talus(g,O,22,14,8,INK,'rock')
    if k==3:
        for j in range(9):
            d=ray(j*2.4)
            p=d*np.sqrt(j)*12
            h=58-j*4.45
            w=22-j*1.39
            top=p+Y*h+d*7
            # Pivot exactly at the stem's Y=0 intersection. The cap, gills,
            # luminous spots and outlet are all local to this one individual.
            with g.pivot('mushroom',p,j,'swing',np.cross(Y,d),2.1+.08*j):
                g.sweep([p-Y,p+Y*h*.22,top-Y*9,top],[w*.52,w*.29,w*.23,w*.38],
                        [INK,C('6b7383'),C('aea497'),C('ead2a3')],'stem',8,flute=.12)
                # Umber gills, a desiccated lip, moss green skin and a pale
                # ring surrounding the pore share the same moving cap.
                cap=[(.21,-7,C('553635')),(.85,-3,C('876550')),(1,-1,C('dfbd86')),
                     (.98,2,C('88a77a')),(.62,w*.56,C('417c67')),
                     (.33,w*.74,C('30625d')),(.09,w*.81,C('a4c49b'))]
                rows=crater(g,top,w,cap,R(.84,1.23),'wax',19,variation=.047)
                for i in range(0,18,2):
                    # Each gill is a thin folded blade attached along both
                    # sides. Its free edge deepens toward the outer third.
                    base=rows[:3,i]
                    blade=base-Y*np.array([.24,.09*w,.14])[:,None]
                    g.patch(np.stack((lerp(base,rows[:3,i-1],.28),blade,
                                      lerp(base,rows[:3,i+1],.28)),axis=1),
                            np.array([[RIND,SPLIT,RIND]]),'wax',(.12,[0,.74,1]))
                    if (j+i)%3==0:
                        ridge(g,rows[3:],i+1,.64,.84,LAGOON*.77,C('a3bd77'),'wax')
                    g.pod(rows[4,i],(w*.081,w*.08,w*.096),GLOW,'lumen',6,4)
                pore=g.pod(top+Y*w*.74,(w*.16,w*.12,w*.16),MILKY,'lumen',8,4)
                tip=pore[-1].mean(axis=0)
                tip[1]=max(tip[1],rows[-1,:,1].mean())+.08
                g.outlet('spore',tip,Y+d*.13,j)
        for j in range(13):
            g.pod(ray(j*2.4)*R(13,34),(3,4,4),LAGOON,'wax',6,4)

MILKY=C('b0f0da')
def build(g,group,k):
    {14:bone,15:burrow,16:alien}[group](g,k)
