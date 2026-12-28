"""D30–37. Field markets, service buildings, cargo and salvage."""
from forge import *
from stoneworks import seated_plate,seated_head,grate_bar,bent_lead

def emblem(x,y,z,r=10,paint='ivory'):
    # Split horizon insignia, raised paint on the sign face.
    arc(x,y,z,r,r*.2,1,10,145,paint,7)
    arc(x,y,z,r,r*.2,1,190,325,paint,7)
    bar((x-r*.61,y-r*.63,z),(x+r*.57,y+r*.66,z),r*.22,paint,1.25)
    Face(x,y,z+1,r*1.29,r*.17,.7,paint)

def awning(w,y,z,colour):
    with pose(0,y,z,b=15):
        for j in range(9):
            x=(j-4)*w/9
            dye=colour if j%3 else 'linen'
            B(x,0,0,w/9+.12,1.8,28,dye)
            Face(x,-2,14,w/9,6,1.5,dye,1.1)
        for i in sides:
            rod((i*w*.45,-1,-14),(i*w*.45,-1,14),1,'iron')
    for s in sides:
        rod((s*w*.45,y-16,z-14),(s*w*.45,y-4,z+11),1.1,'bronze')

def kiosk_floor(y,h,upper=False):
    B(0,y,0,80,h,49,'green' if upper else 'navy',5,1.35)
    for s in sides:
        B(s*37,y+1,23,5,h,5,'edge',.55)
        with pose(s*40,y+h*.48,0,a=s*90):
            drip(0,0,0,23,h*.58)
    B(0,y+h,0,86,4,55,'lead',6,.9)
    B(0,y+h+4,0,82,1.5,51,'plate',5)
    for x in [-23,0,23]:
        Face(x,y+h*.6,25,20,h*.48,2.5,'bronze',1.6)
        Face(x,y+h*.6,26.4,17,h*.39,1,'glass',1.1)
        Face(x,y+h*.72,27.2,15,1.6,.85,'signal')
        Face(x,y+h*.6,28,1.2,h*.42,1.3,'iron')
    Face(0,y+h*.33,26,69,3.5,7,'sand')

def build30(v):
    if v==3:
        pad(79,50,4)
        B(0,4,5,70,18,34,'bronze',2,.6)
        for j in range(7):Face((j-3)*9,13,22.4,7,14,1.6,'green' if j%2 else 'teal')
        B(0,21,5,77,3,41,'sand',1.1,.55)
        for i in sides:
            for j in sides:rod((i*33,3,j*20),(i*33,47,j*20),1.4,'iron')
        for x in [-24,-8,8,24]:
            B(x,23.8,8,14,5,14,'oxide',1)
            for d in [-3,3]:sphere(x+d,29,7,3,3.5,5,'paint' if x<0 else 'green',7,4)
        awning(87,50,12,'tarp')
        with pose(a=180):awning(87,50,12,'tarp')
        return
    pad(92,67)
    kiosk_floor(5,42)
    awning(85,42,37,'ochre' if v==1 else 'tarp')
    if v==2:
        kiosk_floor(51,33,True)
        B(0,52,34,76,3,22,'copper',2)
        rod((-37,66,44),(37,66,44),1.3,'edge')
        for j in range(7):B((j-3)*12,54,44,1.5,12,1.5,'iron')
        for j in range(3):B(-25+25*j,89,-7,20,4,29,'navy',2)
        with pose(44,73,25,a=-32):
            Face(0,0,0,16,35,7,'seal',3)
            Face(0,0,4,13,31,2,'teal',2)
            emblem(0,5,6,5,'cool')
            Face(0,-9,6,7,2,1,'cool')
    else:
        Face(0,57,21,68,18,6,'seal',3)
        for i in sides:Face(i*21,57,25,19,2,2,'signal')
        emblem(0,57,25,7,'paint')
        for x in [-24,12]:
            B(x,52,-4,22,7,22,'iron',2)
            C(x,59,-4,9,3,'seal')
            R(x,61,-4,9,2,1,'edge',12)

def build31(v):
    if v==1:
        pad(77,24,4)
        for s in sides:
            taper(s*25,4,0,6,51,6,4,4,'iron')
            taper(s*25,4,0,10,11,10,7,8,'oxide',cut=1)
        with pose(0,43,3,b=90):
            taper(0,-3.5,0,80,7,37,78,35,'lead',cut=4)
            seated_plate(0,3,0,75,2,32,'green',3)
        emblem(-20,43,9,13)
        for i,w in enumerate([29,24,18]):Face(1+w/2,50-7*i,9,w,2,1,'sand' if i==2 else 'ivory')
        for s in sides:Face(s*34,31,9,4,2,1,'paint')
    elif v==2:
        # A vertical anchor fits into a wall. The right-hand bracket
        # separates the two-faced sign from the masonry.
        B(-28,0,-4,10,65,12,'iron',2)
        with pose(-28,60,-3,r=-90):taper(0,0,0,5.5,57,5,3.2,3.2,'plate')
        bar((-26,38,-4),(-4,60,-4),2.8,'bronze')
        with joint('sign','swing',(5,60,-3),X,4):
            for x in [-8,18]:
                rod((x,60,-3),(x,38,-3),1.55,'copper',1)
                rod((x,39,-7),(x,39,1),2.1,'lead')
            with pose(5,29,-3,r=45):
                Face(0,0,0,36,36,6,'bronze',3)
                with pose(b=90):seated_plate(0,2.5,0,32,2,32,'ochre',2)
            emblem(5,29,2.4,12,'linen')
        for y in (8,34,56):rod((-28,y,2),(-28,y,4),2,'edge',n=6)
    else:
        pad(39,31)
        taper(0,5,0,33,16,22,26,17,'iron',cut=3)
        B(0,18,0,36,66,18,'navy',4,2)
        for s in sides:Face(s*14,53,10,3.5,53,2,'cool',1)
        emblem(0,65,10,10,'cool')
        for j,w in enumerate([15,11,13]):Face(0,46-j*6,10,w,2,2,'paint' if j==2 else 'ivory')
        taper(0,84,0,38,3,21,34,17,'plate',cut=3)

def vent(x,y,z,r):
    C(x,y,z,r+1,2,'iron',n=16)
    C(x,y+2,z,r,1,'seal',n=16)
    R(x,y+3,z,r,1.4,1.7,'edge')
    for i in range(-3,4):
        a=i*r*.22
        B(x+a,y+3,z,1.1,1.3,2*((r*.87)**2-a*a)**.5,'plate')

def build32(v):
    pad(108,76,7)
    B(0,6,0,94,39,58,('green','navy','teal')[v-1],6,1.8)
    B(0,43,0,98,6,64,'lead',6,1.5)
    B(0,48,0,90,2,57,'plate',5)
    for i in sides:
        for j in sides:
            B(i*43,6,j*27,7,39,7,'iron',1.2)
            B(i*43,6,j*27,9,8,9,'edge',1.6)
        with pose(i*47,25,0,a=i*90):drip(0,0,0,34,24)
    if v!=2:nozzle('louver',(49,25,0),(1,.17,0))
    Face(-19,23,30,25,34,5,'coal',2)
    for i in sides:Face(-19+i*5.5,21,33,10.6,27,3,'iron')
    Face(-19,39,33,18,2.5,2,'signal' if v==1 else 'cool')
    if v==1:
        for x in [6,21,36]:
            rev(x,7,31,[(7,0),(7,25),(5,28),(3,29)],'red',10)
            R(x,19,31,7.4,4,1,'ivory',10)
            C(x,36,31,3,6,'iron')
            valve(x,40,34,3.1)
        for i in [-24,9]:
            rev(i,49,-8,[(15,0),(15,10),(11,15),(9,19),(6,20)],'sand',14)
            R(i,57,-8,16,3,2,'bronze')
        cable([(-24,70,-8),(-24,75,-8),(10,75,-8),(10,69,-8)],2.45,'copper')
    elif v==2:
        drip(17,26,30,38,24)
        for x in [-19,12]:vent(x,50,1,14)
        for z in [-14,10]:
            C(34,49,z,8,8,'iron')
            C(34,56,z,6,21,'oxide')
            R(34,76,z,7,4,2,'edge',12)
            C(34,78,z,5,1,'seal')
            nozzle('stack'+str(z),(34,80.25,z))
        stripe(18,11,31,33,4,7)
    else:
        for j in range(4):Face(1+j*10,30,31,8,13,3,'glass',1)
        Face(16,36,33,34,1.4,1,'cool')
        B(-22,50,-4,34,12,30,'lead',3,1)
        for i in range(5):B(-35+6*i,62,-4,3,2,26,'edge')
        for j in range(3):
            x=2+j*14
            C(x,50,-12,5,8,'iron')
            rod((x,58,-12),(x,100-j*10,-12),2.1,'edge',.62)
        for s in sides:rod((2,87,-12),(2+s*19,52,12),.69,'chrome')
        C(2,98,-12,1.65,4,'ruby')

def build33(v):
    # A sewn tensile canopy. The ridge, corners and centre bay are at
    # different heights and the eaves sag between the supports.
    half=42 if v==1 else 34
    peak=46 if v==1 else 57
    eave=31 if v==1 else 19
    for x in (-half,0,half):
        for z in sides:
            y=peak if not x else eave
            rod((x,0,z*36),(x,y+3,z*36),1.7,'bronze')
            if x:
                rod((x,y,z*36),(x*1.24,1,z*46),.64,'linen',n=5)
                rod((x*1.24,0,z*46),(x*1.24,4,z*46),1.6,'iron')
    for side in sides:
        def fabric(u,v):
            x=side*half*u
            y=peak-(peak-eave)*u-4.1*sin(pi*u)-3.6*sin(pi*v)+.7*sin(5*pi*v)*sin(pi*u)
            return x,y,-36+72*v
        for j in range(6):
            skin([[fabric(i/7,(j+k/2)/6) for i in range(8)] for k in range(3)],
                 'tarp' if v==2 else 'ochre' if j%3 else 'burlap',False,False)
            cable([fabric(i/7,j/6) for i in range(8)],.45,'linen',5)
        if v==2:
            fabric_side=[[(side*(half+3),0,-36+j*12),(side*half,eave-3.6*sin(pi*j/6),-36+j*12)] for j in range(7)]
            skin(fabric_side,'tarp',False,False)
            for d in sides:
                face=[[(side*((37*i/7) if d<0 else 12+25*i/7),0,d*36),fabric(i/7,(d+1)/2)] for i in range(8)]
                skin(face,'green' if d<0 else 'burlap',False,False)
    if v==2:taper(0,0,0,58,40,63,14,63,'soot')
    else:
        for j in range(3):B(-24+24*j,0,-11,21,14,19,'green' if j!=1 else 'bronze',2,1)
    rod((0,peak,-38),(0,peak,38),1.5,'iron')

def tank(x,y,z,r,h,col):
    rev(x,y,z,[(r*.88,0),(r,3),(r,h-6),(r*.84,h-2),(r*.38,h),(r*.25,h+1)],col,16)
    for v in [4,h-10]:R(x,y+v,z,r+1.3,3,2.5,'lead')
    R(x,y+h*.63,z,r+.6,h*.083,2,'ivory')
    C(x,y+h,z,r*.3,3,'iron')
    R(x,y+h+3,z,r*.26,2,1.5,'edge',12)
    for i in sides:
        B(x+i*r*.72,y+5,z+r*.71,1.5,h-11,2,'iron')

def build34(v):
    if v==1:
        pad(67,64)
        tank(0,6,0,25,73,'red')
        for i in sides:rod((i*5,6,27),(i*5,86,27),1.2,'edge')
        for j in range(11):rod((-6,9+j*7,27),(6,9+j*7,27),.82,'iron',n=6)
        cable([(0,80,0),(0,90,0),(-32,90,0),(-32,8,0)],2.7,'copper')
        valve(-32,24,4,6)
        nozzle('relief',(-32,24,7.3),(-.24,.4,1))
    if v==2:
        for t in loop(6):
            x=cos(t);z=sin(t)
            jack(x*32,z*32,7,5)
            rod((x*32,5,z*32),(x*25,46,z*25),3.7,'lead')
        sphere(0,56,0,35,36,35,'ivory',20,12)
        R(0,51,0,36,7,2,'red',20)
        C(0,91,0,9,6,'iron')
        C(0,97,0,5,6,'bronze')
        cable([(0,22,0),(0,8,0),(34,8,0),(34,1,0)],3.8,'oxide')
        valve(25,8,6,6)
        nozzle('bleed',(25,8,9.2),(0,.17,1))
    if v==3:
        pad(98,62)
        for j,x in enumerate([-30,0,30]):
            h=43 if j!=1 else 58
            tank(x,6,0,14,h,'teal' if j!=1 else 'bronze')
            rod((x,13,13),(x,13,24),2.1,'iron')
            valve(x,13,26,4.8)
        rod((-34,13,22),(34,13,22),2,'copper')
        nozzle('relief',(0,69.2,0))

def crate(x,y,z,w=42,colour='teal'):
    with pose(x,y,z,k=w/42):
        B(0,0,0,42,32.4,37,colour,4,1.15)
        # Only the side of the gasket is exposed between the two shells.
        skin([outline(0,y,0,39.5,34.4,4) for y in (32,34)],'seal',False,True,True)
        B(0,33.8,0,42,2.2,37,'iron',3.5,.55)
        seated_plate(0,36,0,35,1,29,colour,2,.38)
        for s in sides:
            B(s*15,0,0,4,38,39,'lead',.8)
            seated_plate(s*15,37.8,0,4,1.2,9,'edge')
            for zed in sides:B(s*17,0,zed*16.5,7,6,6,'iron',1)
            # Separate the rib from the latch so the straps read around
            # the front edge even on the small stores inside a rack.
            seated_plate(0,36.8,s*10,22,1.35,3.1,'plate')
            with pose(s*15,30,18.4,b=90):taper(0,0,0,6.6,1.9,7.7,5.3,6.2,'bronze')
            if w>=30:
                Face(s*15,29,20.2,2.8,5,.5,'lead')
                seated_plate(s*9,37,0,2.4,.85,13,'navy')
                Face(s*13,7,18.7,8,2.6,1.5,'oxide')
        if w>=30:
            seated_plate(0,36.9,0,12,1,6.7,'coal',1.6)
            seated_plate(0,37.8,0,10,.95,2.4,'bronze')
            Face(0,26,18.65,17,2.7,1.5,'iron')
        with pose(0,18,0,b=90):
            seated_plate(0,18.15,0,22,1.5,10,'seal',1)
            for i in (-6,0,6):seated_plate(i,19.5,0,3,1,5,'paint')

def scrap_details():
    # The original tilted casting is still hollow. The retaining ring has
    # sheared off at one ear, leaving a dark seat and a bare copper edge.
    with pose(0,16,0,b=62):
        rev(0,0,0,[(11.4,11),(9.7,11),(9.7,3),(11.4,3)],'seal',12,False)
        rev(0,0,0,[(11.7,11.8),(9.9,11.8),(9.9,10.5)],'rust',12,False)
        with pose(0,12.25,0,b=90):
            arc(0,0,0,14.7,2.2,1.2,11,141,'iron',7)
            arc(0,0,0,14.7,2.2,1.2,179,265,'oxide',5)
        for x,z in [(-13,1),(12,3),(1,13)]:
            seated_head(x,11.7,z,1.6,2.4,'lead')
    # A collapsed motor tray, end plates and a pair of pulled leads sit
    # inside the seeded scatter. No additions to its random draw sequence.
    with pose(-17,11,-6,a=-22,b=16,r=-14):
        B(0,0,0,25,4,18,'iron',2,.8)
        seated_plate(0,3.7,0,20,1,13,'seal',1)
        for i in range(4):
            with pose(i*4.6-7,4,0,a=8 if i==2 else 0):
                grate_bar(0,0,0,2.5,3,11 if i!=2 else 7,'rust' if i==2 else 'plate',.5)
        B(-10,3,0,3,6,14,'oxide',.75)
    with pose(18,11,-10,a=31,r=-11):
        B(0,1,0,19,7,13,'green',2,.75)
        seated_plate(0,7.7,0,13,1.3,10,'lead',1.1)
        seated_plate(2,8.8,0,4,.55,8,'paint')
        for x in (-5,5):C(x,8.7,-3,1.4,2.3,'bronze',n=6)
    bent_lead([(-19,15,-2),(-18,22,3),(-11,25,4),(-3,23,1),(10,12,-10)],1.45,'coal')
    bent_lead([(13,21,-10),(6,26,-14),(2,25,-17),(-2,19,-15)],1.1,'copper')
    bar((-3,6,17),(17,10,22),3.6,'oxide',5)
    bar((17,10,22),(23,12,18),3.6,'plate',5)

def wreck_details():
    # Work in the fuselage frame so the skylight, louvers and damaged
    # wing inherit the same bank and pitch as the original wreck.
    with pose(-4,6,-9,a=24,b=6,r=-10):
        for s in sides:
            bar((s*5.4,22.9,2),(s*5.4,22.9,14),1.38,'plate')
            B(s*6,16,-15,1.5,2.35,17.5,'iron',.45)
            B(s*5.5,15.65,25,3.4,1.2,7,'oxide',.8)
        bar((-6,23.1,9),(6,23.1,9),1.55,'bronze')
        seated_plate(0,15.8,25,5.5,1.25,9,'lead',1.4,.35)
        seated_plate(0,16.9,25,3.2,.67,5.4,'ivory')
        # Restrained bands around the surviving exhaust and the broken
        # spar ends. The torn outer tips and tail fin remain untouched.
        with pose(9,10,-36,b=90):
            rev(0,0,0,[(5.55,0),(7.55,0),(7.55,2),(5.55,2)],'lead',10,False)
            rev(0,9,0,[(5.22,0),(7.22,0),(7.22,2.7),(5.22,2.7)],'bronze',10,False)
        for z in (-7,-2,3):
            bar((-10,10,z),(-20,8+z*.5,z-2),1.8,'plate')
        bent_lead([(-7,14,-6),(-15,17,-6),(-17,12,-3),(-22,8,-1)],1,'copper')
        with pose(25,6,0,a=24):
            B(-2,5.65,0,2,.7,11,'lead')
            B(-10,4.8,0,2,1.4,16,'bronze',.35)
            for z in sides:B(1,4.9,z*7,11,1.2,2.3,'plate',.45)
            B(10,5.66,2,4.2,.45,3,'sand')
    with pose(-32,2.2,3,a=-18,r=-11):
        B(4,4.7,0,6,1.4,11,'lead',1.15)
        B(4,5.96,0,2,.55,8,'rust')
    with pose(18,6,16,a=27,b=90):
        R(0,5,0,4.25,2.3,1.3,'iron',10)
        C(0,3,0,3.85,2,'seal',n=10)
        C(0,5,0,1.7,1.8,'bronze',n=6)

def build35(v):
    q=randoms()
    if v==1:
        B(0,0,0,68,10,32,'soot',4,1)
        with pose(0,9,0,r=9):
            B(0,0,0,91,5,45,'oxide',5)
            for a in sides:
                B(32*a,4,0,19,32,43,'green',3,1)
                drip(32*a,21,22,13,18)
            for x in [-14,0,14]:C(x,5,-3,5,19,'copper')
            for x in [-14,0,14]:
                R(x,21,-3,5.4,3,1.7,'lead',10)
                C(x,24,-3,3.3,1,'black',n=10)
            for x in [-32,32]:
                B(x,35,-4,16,3,26,'lead',1)
                stripe(x,33,22,10,4,3)
            bar((-31,35,-20),(38,24,-4),6,'rust')
            cable([(-22,22,0),(0,15,17),(12,9,29),(21,3,31)],1.4,'black')
    elif v==2:
        for j in range(17):
            t=j*tau/9
            r=33 if j<9 else 13
            with pose(r*cos(t),0 if j<9 else 7,r*sin(t),a=28*j,r=q.uniform(-16,16)):
                B(0,2,0,q.uniform(15,30),q.uniform(4,12),q.uniform(9,18),q.choice(['oxide','rust','lead','iron']),1)
        with pose(0,16,0,b=62):R(0,0,0,16,12,5,'bronze',12)
    elif v==3:
        for s in sides:
            with pose(s*23,15,0,a=13*s,b=90,r=90):
                R(0,-15,0,14,30,2,'rust',14)
                R(0,11*s-2,0,17,4,5,'iron',14)
                for i,t in enumerate(loop(12)):
                    rod((cos(t)*13,-s*12,sin(t)*13),(cos(t)*13,-s*q.uniform(14,23),sin(t)*13),q.uniform(1,3),'copper',.5,5)
    else:
        # Buried nose, torn wing spars and a snapped turbine housing.
        B(0,0,-8,47,6,27,'soot',5)
        with pose(-4,6,-9,a=24,b=6,r=-10):
            B(0,0,0,22,16,65,'green',5,2)
            taper(0,14,9,19,9,24,13,14,'glass',cut=4)
            for s in sides:
                bar((s*9,16,20),(s*7,23,13),1.65,'iron')
                bar((s*9,16,-3),(s*7,23,2),1.65,'iron')
            B(0,23,7,2,1,11,'iron')
            B(0,16,-15,13,1.5,17,'seal',1)
            for j in range(4):B(0,17,-21+4*j,11,1,1.7,'oxide')
            with pose(25,6,0,a=24):
                B(0,0,0,38,5,20,'iron',5,1)
                B(10,4.8,0,4,1,18,'red')
                B(-2,5,0,13,.75,12,'green',2)
            for i in [-7,-2,3]:
                bar((-6,7,i),(-26+i*.4,6+i*.5,i-3),2.1,'oxide')
            rod((9,10,-39),(9,10,-19),7,'oxide',6)
            bar((0,9,-27),(-8,34,-36),7,'lead')
            bar((1,18,-22),(-6,29,-32),3,'red')
        with pose(-32,2.2,3,a=-18,r=-11):
            B(0,0,0,25,5,17,'iron',2,.7)
            B(-3,5,0,5,1,14,'red')
        with pose(18,6,16,a=27,b=90):R(0,-6,0,6,14,2,'oxide',10)
    for i in range(9):
        with pose(q.uniform(-42,42),0,q.uniform(8,29),a=q.uniform(0,180)):B(0,0,0,9,2,4,q.choice(['oxide','lead','iron']))
    if v==2:scrap_details()
    if v==4:wreck_details()

def build36(v):
    if v==1:crate(0,0,0,54,'green')
    elif v==2:
        for s in sides:crate(s*23,0,0,40,'bronze' if s>0 else 'navy')
        with pose(1,37,-2,a=-12):crate(0,0,0,39,'teal')
        for s in sides:
            bar((42*s,2,0),(14*s,71,0),2,'paint')
            B(s*26,36,0,12,2,28,'lead',1.5)
            Face(s*23,34,18,10,4,2,'iron',.85)
    else:
        for x in [-57,0,57]:
            for s in sides:B(x,0,s*19,4,70,4,'iron')
        for y in [2,34,66]:
            B(0,y,0,122,4,44,'lead',2)
            B(0,y+3,0,120,1.3,41,'iron')
        for x in [-40,-13,15,41]:crate(x,7,0,22,'green')
        for x in [-29,26,43]:crate(x,39,0,16,'red')
        for x in [-30,30]:stripe(x,68,22,23,3,6)
        for s in sides:
            bar((s*54,6,-18),(0,34,-18),3.8,'iron')
            bar((0,34,-18),(s*54,65,-18),3.8,'iron')
            for y in (5,36,65):
                B(s*57,y-3,19,7.4,7,5,'plate',.85)
                Face(s*57,y,21.6,4.4,3.5,1,'bronze')

def build37(v):
    if v==2:
        pad(76,76,4)
        B(0,4,0,65,2,65,'black',3)
        for i in range(13):
            grate_bar((i-6)*4.8,6,0,2.2,4,60,'oxide' if i==3 else 'plate',.33)
        for x in (0,-31,31):B(0,9,x,64,2,3,'edge')
        for s in sides:
            B(s*32,6,0,3,5,64,'iron')
            B(0,5.9,16*s,61,1.8,3.8,'lead')
            for z in sides:
                B(s*32,5.6,z*31,7,4,7,'iron',1.5)
                seated_head(s*34,9.3,z*33,1.65,1.5,'bronze')
            B(34*s,5,0,4.6,3,13,'bronze',1.1,.5)
    else:
        C(0,0,0,35,7,'lead',n=24)
        seated_head(0,7,0,32,1,'black',24)
        R(0,6,0,35,6,4,'iron',24)
        bolts(0,12,0,33,12,1.25)
        rev(0,8,0,[(31.6,2.4),(29.6,2.4),(29.6,0)],'oxide',24,False)
        for s in sides:
            with pose(a=s*90):B(0,11.85,33,8,.7,2.4,'sand',.55)
        if v==1:
            for i in range(-5,6):
                x=i*5
                grate_bar(x,8,0,3,3,2*(31**2-x*x)**.5,'iron' if i%3 else 'plate',.44)
            R(0,11,0,22,2,2,'bronze',20)
            for s in sides:B(0,7.8,12*s,53,2,3.8,'rust')
            B(0,10.8,0,44,1.5,3.1,'edge',.65)
        else:
            with joint('fan','spin',(0,8,0),Y,360):
                for t in loop(7):
                    with pose(a=t*180/pi):
                        skin([outline(17,8,0,21,9,2),outline(18,10,4,22,8,2)],'plate')
                        bar((8,10,1),(26,10,4),1.65,'lead')
                        seated_plate(25,9.88,5,3.4,.52,5,'sand')
                C(0,8,0,9,5,'bronze',6,10)
                C(0,13,0,4,.87,'seal')
                C(0,12.7,0,5.65,.85,'edge',n=8)
                C(0,13.45,0,2.7,.55,'iron',n=6)
    outlet={1:(7.5,11.2,5),2:(7.2,10.2,8),3:(13,12.2,4)}
    nozzle('exhaust',outlet[v])

