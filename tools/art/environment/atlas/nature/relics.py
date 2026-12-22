"""D14-D16. Exposed skeletons, burrow rims and branching alien colonies."""
from kit import C,V,X,Y,Z,O,PI,TAU,sin,cos,ray,unit,lerp,R,pick,np
from strata import talus,crater,rock

BONE=C('d6be90')
SPLIT=C('f3dca6')
MARROW=C('7e6246')
RIND=C('825041')
PITH=C('dc9353')
LAGOON=C('51897c')
GLOW=C('96d8bd')
HONEY=C('efac52')
INK=C('4e3142')

def cup(g,center,axis,width,height,sections,col,mat='ivory',n=13):
    # Loft with continuous outside, lip and recessed inner surfaces. The
    # passage ends on a separate rear disk, leaving the opening unbridged.
    axis=unit(axis)
    right=unit(np.cross(Y if abs(axis[1])<.95 else -Z,axis))
    up=np.cross(axis,right)
    section=np.array([(right*cos(a)*width+up*sin(a)*height)*R(.94,1.07)
                     for a in np.arange(n)*TAU/n])
    lobes=np.array([R(-.07,.07)*width for _ in section])[:,None]*axis
    points=[]
    colors=[]
    for depth,r,tint in sections:
        points.append(center+axis*depth+r*(section+lobes))
        colors.append(col*tint)
    g.patch(points,colors,mat,(1,np.linspace(0,1,len(points))),closed=True)
    g.cap(points[-1],colors[-1]*.68,mat)
    return np.asarray(points)

def skull(g):
    # An elongated desert grazer. Tilt the muzzle forward and the orbits
    # slightly outwards so their bony ridges remain visible from above.
    g.pod(V(0,19,-9),(22,20,23),BONE,'ivory',15,10)
    g.pod(V(0,12,14),(13,12,22),BONE*.89,'ivory',11,7)
    g.pod(V(0,7,2),(19,9,18),MARROW,'ivory',10,7)
    crown=[V(0,33,-15),V(0,40,-2),V(0,34,12),V(0,24,21),V(0,16,34)]
    g.sweep(crown,[5,4,3.1,2.5,1.4],BONE*1.05,'ivory',8,flute=.09)
    for s in (-1,1):
        origin=V(s*14.9,26,10)
        normal=unit(V(s*.47,.55,.83))
        cup(g,origin,normal,10.1,8.4,
            [(-9,1,.66),(.8,1.25,.93),(4,1.08,1.14),(5,.87,1.16),
             (3.2,.77,.53),(.7,.69,.24),(-2,.43,.18)],BONE,n=16)
        # A deep brow sweeps continuously into the horn base.
        brow=[V(s*3,33,14),V(s*12,37,8),V(s*22,32,3),V(s*19,31,-5)]
        g.sweep(brow,[2.8,4.3,3.2,4.1],BONE*1.04,'ivory',9)
        cheek=[V(s*19,24,-13),V(s*26,17,-5),V(s*25,13,11),V(s*15,9,20),V(s*10,11,31)]
        g.sweep(cheek,[4.1,3.4,2.6,2.7,2],BONE,'ivory',8)
        g.sweep([V(s*16,14,-10),V(s*18,4,3),V(s*11,1,27),V(s*5,3,35)],
                [4.6,3.3,2.5,1.1],BONE*.86,'ivory',7)
        cup(g,V(s*5.1,16,31),V(s*.31,.59,.87),4.25,6.67,
            [(-2,1.21,.67),(3,1,1.12),(3.4,.66,.7),(1,.54,.23)],BONE,n=10)
        horn=[V(s*15,29,-9),V(s*22,32,-13),V(s*32,36,-14),
              V(s*41,42,-17),V(s*48,48,-26),V(s*51,49,-35)]
        widths=[7,8,5.36,4.17,2.14,.18]
        if s<0:
            horn=horn[:-2]
            widths=widths[:-2]
        g.sweep(horn,widths,[lerp(MARROW,BONE,i/(len(horn)-1)) for i in range(len(horn))],
                'ivory',10,flute=.06)
        for j in range(3):
            p=lerp(horn[1],horn[2],j/3)
            d=unit(horn[2]-horn[1])
            g.sweep([p,p+d*.86,p+d*1.51],[8.1-j*.84,8.64-j*.84,7.88-j*.84],BONE*.82,'ivory',9)
        for j in range(5):
            p=V(s*(12.8-j*1.07),9,15+j*4.3)
            g.sweep([p,p-Y*2.4,p-Y*R(4,6.5)+Z],[1.64,1.57,.78],SPLIT,'ivory',6)
        tusk=V(s*10.5,9,29)
        g.sweep([tusk,tusk+V(s*3,-5,7),tusk+V(s*4,-5.7,12),tusk+V(s*6,-1,16)],
                [2.13,1.69,.91,.17],SPLIT,'ivory',7)
    talus(g,O,43,15,4,MARROW,'soil')

def vertebra(g,p,direction,w):
    axis=unit(direction)
    side=unit(np.cross(axis,Y))
    up=np.cross(side,axis)
    path=[p+t*w*axis for t in (-.53,-.42,-.31,0,.34,.46,.52)]
    g.sweep(path,np.array([.52,.61,.45,.39,.49,.57,.49])*w,
            [BONE*.7,BONE,BONE*.95,BONE*.88,BONE,BONE*1.11,BONE*.87],'ivory',8,basis=up,squash=1.24)
    g.sweep([p+axis*w*.39,p+axis*w*.59],[w*.35,w*.31],MARROW,'ivory',7)
    # Neural spine and transverse processes.
    g.sweep([p,p+up*w*.69,p+up*w*1.31-axis*w*.47],[w*.39,w*.24,w*.11],BONE,'ivory',6)
    for s in (-1,1):
        g.sweep([p,p+s*side*w*.69+up*w*.25,p+s*side*w*1.11+axis*w*.18+up*w*.14],
                [w*.33,w*.24,w*.137],BONE,'ivory',6)
        g.pod(p+s*side*w*.49+up*w*.29,(w*.23,w*.25,w*.22),BONE*1.13,'ivory',6,4)

def spine(g,ribs=False):
    length=10 if ribs else 14
    path=[V((j-(length-1)*.5)*9.4,18+14*sin(j*.32) if ribs else 5.2+2.6*cos(j*.47),
           3*sin(j*.6) if ribs else 12*sin(j*.54-.93)) for j in range(length)]
    for j,p in enumerate(path):
        axis=unit(path[min(j+1,length-1)]-path[max(j-1,0)])
        width=(9.73 if ribs else 10.48)-j*.21
        vertebra(g,p,axis,width)
        if ribs and 0<j<9:
            for side in [-1,1]:
                w=side*(15+17*sin(j*.37))
                stations=[p+Z*side*4,p+V(-3,1,w*.53),p+V(-5,-5,w*.88),
                          V(p[0]-5,p[1]*.52,p[2]+w),V(p[0]-3,4,p[2]+w*.87),V(p[0]+3,-.74,p[2]+w*.55)]
                widths=[2.39,2.56,2.11,1.95,1.26,.72]
                if (j,side) in {(3,1),(7,-1)}:
                    stations=stations[:4]
                    widths=widths[:4]
                g.sweep(stations,widths,BONE*R(.87,1.08),'ivory',7,squash=.72)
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
        g.sweep(body,np.array([1.65,1.14,.81,.83,1,1.29])*w,BONE,'ivory',8)
        for s in (-1,1):
            point=body[0 if s<0 else -1]
            if i in (1,4) and s>0:
                cup(g,point,d,w*1.31,w*1.27,[(-1.2,1,1),(1.8,1,1.06),(2,.68,.77),(.6,.66,.32)],BONE)
            else:
                for sign in (-1,1):
                    g.pod(point+ray(a+PI/2)*w*sign*.76,(w*1.18,w*1.32,w*1.18),BONE*1.06,'ivory')
    for i in range(4):
        vertebra(g,V(15+5*i,3,-21+R(-7,7)),unit(X-Z*.4),4.5)
    talus(g,O,45,19,3.5,MARROW,'soil',.76)

def bone(g,k):
    [skull,spine,lambda m:spine(m,True),remains][k-1](g)

def burrow(g,k):
    if k==1:
        crater(g,O,48,[(1,-2,.58),(.79,7,.94),(.69,13,1.18),(.62,12,.91),(.53,7,.77),(.31,.43,.3)],RIND,'hive')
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
                    g.sweep([p-d*5-Y,p+d*4+Y*5,mid,end],[7,6,4.73,.26],
                            [RIND*.69,RIND,PITH,PITH*1.25],'hive',8,flute=.1)
                    g.sweep([p+d*6+Y*4,p+d*12+Y*2,p+d*R(14,24)-Y],
                            [2.85,1.42,.17],C('ba6a44'),'hive',6)
                    if i%3==0:
                        rim=cup(g,p+d*8+Y*8,Y+d*.3,4.2,4.5,
                            [(-5,1,.6),(2,1,.94),(3,.8,1.27),(1,.55,.36),(-1,.39,.22)],RIND,'hive')
                        g.outlet('vent',rim[2].mean(axis=0),Y+d*.3,slot)
        g.pod(Y*.42,(12,1.1,11),INK*.55,'wax',14,4)
        talus(g,O,51,19,4.5,RIND,'soil')
    elif k==2:
        crater(g,O,43,[(1,-2,.43),(.82,7,.74),(.72,11,1.24),(.65,10,1),(.48,2,.46),(.27,.61,.35)],INK,'hive')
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
            skin=[lerp(INK,C('d97859'),t*.94) for t in np.linspace(0,1,11)]
            with g.pivot('tendril',path[0],j,'swing',side,3.1+.44*sin(j)):
                ribs=g.sweep(path,widths,skin,'wax',8,flute=.058,twist=.029)
                for l in (3,4,5,6,7):
                    q=ribs[l,(j+5)%8]
                    axis=unit(q-path[l])
                    cup(g,q,axis,1.54,1.61,[(-.6,1,.79),(.86,1,1.23),(.92,.68,.43),(.4,.48,.28)],PITH,'wax',7)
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
                    g.sweep(rim[:6,t],[1.81,1.53,1.02,.84,1.08,.41],PITH*.81,'hive',5)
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
            g.sweep([p-Y,p+Y*h*.43,end],[w*.54,w*.23,w*.42],LAGOON,'stem',8,flute=.12)
            with g.pivot('bladder',end,j,'breathe',Y,.042):
                skin=g.pod(end,(w,w*1.34,w*.92),C('cd8553')*R(.83,1.18),'wax',12,9,pinch=.26)
                for index in (0,3,6,9):
                    g.sweep(skin[:,index],np.linspace(1.1,.28,9),HONEY,'amber',5)
                crown=g.pod(end+Y*w*1.31,(w*.33,w*.24,w*.33),PITH,'wax',7,4)
                g.outlet('pollen',crown[-1].mean(axis=0),Y+d*.16,j)
            for i in range(6):
                u=ray(i*1.05)
                tip=p+u*w*1.35+Y*w*.77
                g.sweep([p,p+u*w*.81+Y*w*.39,tip],[w*.3,w*.22,.13],LAGOON*R(.79,1.22),'stem',6,squash=.57)
    if k==2:
        def limb(start,direction,length,w,steps,base):
            axis=unit(direction)
            mid=start+axis*length*.51+ray(length)*length*.093
            tip=start+axis*length
            upper=lerp(base,C('f38f65'),.39)
            g.sweep([start,mid,tip],[w,w*.84,w*.61],[base,base*1.13,upper],'hive',7,flute=.07)
            g.pod(tip,[w*.76,w*.89,w*.71],upper,'hive',7,4)
            if steps:
                limb(tip,axis*.77+ray(R(0,TAU))*.51+Y*.16,length*.77,w*.71,steps-1,upper)
                limb(mid,axis*.52+ray(R(0,TAU))*.74+Y*.33,length*.71,w*.59,steps-1,upper)
            else:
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
                cap=[(.21,-7,C('765243')),(.85,-3,C('957963')),(1,-1,C('bea572')),
                     (.98,2,C('84a887')),(.62,w*.56,C('448379')),
                     (.33,w*.74,C('588f78')),(.09,w*.81,C('8eb194'))]
                rows=crater(g,top,w,cap,R(.84,1.23),'wax',19,variation=.047)
                for i in range(0,18,2):
                    g.sweep([top-Y*6,rows[1,i],rows[2,i]],[.63,.74,.32],C('d7b486'),'wax',4)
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
