"""D45–51. Lifting gear, machinery, utility rails and return pipework."""
from forge import *

def hook(x,y,z):
    B(x,y-11,z,14,12,9,'paint',2,.55)
    stripe(x,y-5,z+5,11,6,3)
    rod((x,y-10,z),(x,y-15,z),1.9,'iron')
    arc(x,y-21,z,7,2.65,3.6,85,362,'bronze',14)

def build45(v):
    if v==1:
        pad(46,51,x=-38)
        C(-38,6,0,19,7,'iron',n=16)
        R(-38,12,0,19,3,4,'edge')
        bolts(-38,15,0,16,8)
        C(-38,13,0,12,14,'lead')
        for s in sides:
            B(-38,24,s*9,24,22,5,'paint',3)
            bar((-50,30,s*10),(-36,72,s*10),3,'lead')
            bar((-57,44,s*10),(57,59,s*10),5,'paint')
            bar((-57,32,s*10),(57,49,s*10),4,'bronze')
            rod((-36,72,s*10),(53,59,s*10),.88,'iron')
            rod((-36,72,s*10),(-64,40,s*10),.88,'iron')
            for j in range(9):
                a=j*11-45;b=a+11
                bar((a,40+1.5*j+(6 if j%2 else -5),s*10),
                    (b,41.5+1.5*j+(-5 if j%2 else 6),s*10),2,'paint')
        for j in range(8):
            B(-30+j*11,37+j*1.7,0,2,3,22,'iron')
        B(-63,28,0,25,19,27,'navy',3,1)
        drip(-63,38,14,18,12)
        rod((-36,72,-12),(-36,72,12),3,'bronze')
        rod((53,54,-13),(53,54,13),6,'lead')
        with joint('sling','swing',(53,54,0),Z,6):
            for s in sides:rod((53,54,s*4),(53,31,s*3),.85,'black',n=5)
            hook(53,32,0)
    else:
        for s in sides:
            B(54*s,0,0,18,6,88,'lead',2)
            B(54*s,6,0,5,2,88,'edge')
            for j in sides:
                bar((54*s,8,32*j),(54*s,72,10*j),7,'paint')
                B(54*s,6,31*j,14,11,15,'navy',2)
                stripe(54*s,12,31*j+8,11,4)
            rod((54*s,29,-25),(54*s,29,25),2.2,'iron')
            B(0,68,s*10,127,11,8,'paint',1.2,.64)
            B(0,78,s*10,128,3,10,'lead')
        with joint('trolley','slide',(9,77,0),X,18):
            B(9,77,0,28,14,30,'navy',4,.72)
            B(9,88,0,21,4,25,'edge',2)
            drip(9,84,16,16,8)
            for s in sides:rod((9,77,s*4),(9,46,s*4),.85,'black',n=6)
            hook(9,46,0)
        for s in sides:B(s*56,80,0,6,5,9,'ruby',1)

def gear(x,y,z,r,teeth,col,solid=False):
    with pose(x,y,z):
        R(0,0,0,r,10,r*.22,col,teeth*2)
        R(0,9.9,0,r*.94,1.1,1.4,'edge',teeth*2)
        for i in range(teeth):
            with pose(a=i*360/teeth):
                B(0,.25,r+1,3.2*r/teeth,9.5,r*.21,'iron' if solid else 'bronze',.8,.44)
        if solid:C(0,1,0,r*.795,6,'oxide',n=teeth*2)
        for a in range(6):
            with pose(a=a*60):
                B(0,2,r*.52,r*.2,6,r*.68,col,1)
                C(0,8,r*.62,1.37,1.14,'chrome',n=6)
        C(0,-1,0,r*.32,13,'lead')
        R(0,11,0,r*.27,3,2.5,'edge',12)
        C(0,12,0,r*.16,2,'seal',n=8)

def build46(v):
    if v==1:
        pad(93,69,4)
        with joint('driver','turn',(-17,6,0),Y,36):gear(-17,6,0,26,14,'copper')
        with joint('idler','turn',(27,6,0),Y,-56):gear(27,6,0,15,9,'iron')
        for x in [-17,27]:C(x,16,0,3,9,'edge',n=6)
    else:
        pad(105,55,5)
        for x in [-31,31]:
            with joint('sprocket'+str(x),'swing',(x,7,0),Y,2.5):
                gear(x,7,0,16,11,'plate',True)
        for s in sides:
            for j in range(11):B(j*6-30,11,s*19,5.8,5,5,'iron' if j%2 else 'lead',1)
            for j in range(9):
                with pose(31*s,0,0,a=s*(j+1)*18):
                    B(0,11,19,5.7,5,5,'iron' if j%2 else 'lead',1)
        B(0,5,0,14,7,17,'navy',2)
        stripe(0,12,9,13,4)

def build47(v):
    pad(92,62,6)
    for i in sides:
        for j in sides:
            x=40*i;z=27*j
            jack(x,z,9,9)
            C(x,8,z,5,14,'paint')
            rod((x,17,z),(x*.52,11,z*.55),4,'iron')
    B(-25,6,0,32,23,38,'teal',5,1)
    B(-25,28,0,28,3,33,'plate',3)
    drip(-25,18,20,20,13)
    if v==1:
        for x in (0,27):
            for s in sides:rod((x,6,s*14),(x,105,s*14),2.3,'iron')
            for i in range(6):
                a=14 if i%2 else -14
                bar((x,6+i*16,a),(x,22+i*16,-a),2.6,'paint')
        B(13,99,0,40,10,42,'lead',4,1)
        stripe(13,104,22,30,6,6)
        C(13,107,0,10,8,'paint')
        B(13,72,0,35,17,34,'bronze',3,1)
        rod((13,76,0),(13,104,0),4,'edge')
        with joint('auger','spin',(13,72,0),Y,360):
            rev(13,6,0,[(1,0),(10,15),(8,18),(8,56),(12,57),(12,66)],'iron',12)
            def helix(t,r):return (13+r*cos(t),18+2.24*t,r*sin(t))
            skin([[helix(i*.3,r) for r in [7,13]] for i in range(68)],'edge',False,False)
        cable([(-25,29,0),(-25,89,0),(-8,111,0),(0,111,0)],2.2,'coal')
    else:
        C(12,6,0,18,12,'lead')
        for s in sides:
            bar((10,16,s*7),(0,76,s*7),9,'paint')
            bar((0,76,s*7),(59,65,s*7),7,'copper')
            bar((59,65,s*7),(74,37,s*7),6,'iron')
            rod((22,20,s*12),(33,51,s*12),3,'lead')
            rod((33,50,s*12),(39,68,s*7),2.1,'chrome')
            rod((5,88,s*7),(50,74,s*7),2,'edge')
        for x,y in [(10,19),(0,76),(59,65),(74,37)]:
            rod((x,y,-14),(x,y,14),7,'iron')
            rod((x,y,14),(x,y,16),4,'paint')
        bar((0,76,0),(5,88,0),5,'bronze')
        register('scoop','turn',(74,37,0),Z,14)
        for s in sides:
            with attach('scoop'):
                bar((74,37,s*7),(84,26,s*8),5,'iron')
            bar((59,65,s*9),(79,34,s*9),2.4,'edge')
        with attach('scoop'),pose(70,16,0,r=-18):
            B(0,0,0,26,5,29,'iron',3)
            B(10,2,0,6,19,30,'bronze')
            for s in sides:B(1,4,14*s,21,11,3,'lead')
            for i in range(4):B(-13,0,i*7-11,10,4,4,'edge')

def build48(v):
    q=randoms()
    for i in range(8):
        t=tau*i/8
        with pose(39*cos(t),0,29*sin(t),a=23*i):
            B(0,0,0,23,q.uniform(5,16),19,q.choice(['soot','ash','basalt'] if v==2 else ['oxide','lead']),3,1)
    if v==1:
        B(-23,0,0,28,23,35,'oxide',5,1)
        B(21,0,0,22,12,39,'soot',5)
        with pose(0,18,0,a=-18,r=-15):
            B(0,0,0,84,6,32,'iron',3)
            for j in range(6):
                with pose(-37+j*14,5,(-3,0,2,3,-3,1)[j],a=(-14,0,0,5,0,12)[j],b=(8,0,-4,0,-11,3)[j]):
                    B(0,0,0,12,2,45,'green' if j%2 else 'navy',1)
                    bar((0,2,22),(0,2,-22),1.6,'rust')
            Face(-18,12,-13,47,15,4,'oxide')
            stripe(-16,12,-10,36,6,8)
        for i in range(6):
            x=q.uniform(-43,-10)
            cable([(x,19,0),(x+6,q.uniform(26,48),6),(x+16,q.uniform(32,48),5)],1.32,'copper')
    else:
        for j in range(8):
            with pose(26*cos(j*2.4),7,19*sin(j*2.4),a=j*66,r=q.uniform(-28,28)):
                h=q.uniform(18,39)
                taper(0,0,0,22,h,18,8,12,'slate' if j%2 else 'patina',4,3)
                B(0,7,8,6,h*.68,3,'bronze')
                Face(0,15,10,2,8,2,'cool')
        with pose(0,10,-13,r=35):
            arc(0,13,0,27,7,10,20,177,'bronze')
            arc(0,13,0,22,2,12,22,167,'teal')

def build49(v):
    if v==1:
        for i in range(5):
            x=i*31-62
            B(x,0,0,12,4,16,'seal',1)
            B(x,3,0,5,26,7,'iron',1)
            B(x,26,0,5,5,8,'paint',1)
        for j in [13,27]:
            rod((-67,j,0),(67,j,0),2.3,'edge')
        for x in [-46,46]:stripe(x,20,2,23,9,5)
    elif v==2:
        B(0,0,0,125,8,37,'seal',4,1)
        for s in sides:
            taper(30*s,6,0,59,23,29,56,16,'iron',0,3)
            B(30*s,29,0,57,15,17,'green',3,1)
            Face(30*s,36,9,47,9,2,'lead',1)
            stripe(30*s,36,11,34,5,7)
        for x in [-60,0,60]:
            B(x,5,0,7,40,26,'navy',1)
            B(x,44,0,7,3,23,'signal')
    else:
        for x in [-57,0,57]:
            for s in sides:
                B(x,0,s*17,13,5,15,'lead',2)
                B(x,3,s*17,6,57,7,'iron',1)
            for j in (19,44,59):B(x,j,0,9,5,42,'plate',1)
        for j in range(3):
            y=13+j*14
            rod((-68,y,0),(68,y,0),5.8,'oxide' if j<2 else 'teal',n=12)
            for x in [-65,-31,31,65]:rod((x-2,y,0),(x+2,y,0),7,'edge',n=10)
        for s in sides:bar((53*s,52,18),(3*s,9,18),4,'paint')

def build50(v):
    pad(88,90,4)
    C(0,4,0,37,2,'black',n=20)
    R(0,5,0,37,4,6,'iron',20)
    bolts(0,9,0,34,10)
    for j in range(6):
        with pose(a=60*j):
            # Sliding petals leave the dark centre open.
            skin([[(x,y,z) for x,z in [(-4,9),(6,8),(15,23),(9,29),(-11,27)]] for y in [6,8]],'plate')
            B(1,8,22,2,1,8,'navy')
            B(1,9,26,3,.6,3,'signal',.4)
    for x in sides:
        for z in sides:
            B(32*x,4.4,32*z,13,3,13,'lead',2)
            B(32*x,7,32*z,8,1.3,4,'paint')

def build51(v):
    def flange(x,h,z):
        with pose(x,h,z,r=-90):
            C(0,-2,0,16,4,'lead',n=14)
            R(0,2,0,16,1.3,4.5,'copper',14)
            bolts(0,3,0,14,8,1)
    def support(x,z):
        B(x,0,z,15,7,32,'seal',2)
        B(x,6,z,12,9,26,'iron',2)
        with pose(x,20,z,r=-90):R(0,-3,0,13,6,2.5,'plate',14)
    if v==1:
        rod((-66,20,0),(66,20,0),11,'rust',n=16)
        for x in (-62,-6,62):flange(x,20,0)
        for x in [-38,38]:support(x,0)
        for i in [-1,1]:rod((-63,20+i*6,9),(63,20+i*6,9),1.7,'oxide')
        valve(20,20,13,8)
        nozzle('packing',(20,20,16.2),(0,.33,1))
    elif v==2:
        for s in sides:
            rod((-49,20,22*s),(17,20,22*s),11,'rust',n=16)
            flange(-46,20,22*s)
            support(-15,22*s)
            flange(16,20,22*s)
        skin([[(17+(22+11*cos(b))*cos(a),20+11*sin(b),(22+11*cos(b))*sin(a)) for b in reversed(loop(14))]
              for a in [-pi*.5+pi*j/16 for j in range(17)]],'copper',False)
        with pose(39,20,0,b=90):R(0,-4,0,13,8,2.5,'iron',14)
        nozzle('flange',(16,36.2,22),(.12,1,.23))
    else:
        for x in sides:
            B(x*40,0,0,33,5,45,'lead',4,1)
            C(x*40,5,0,16,5,'plate')
            C(x*40,10,0,10,10,'rust')
            bolts(x*40,10,0,13)
            with pose(x*26,19,0,a=0 if x>0 else 180):
                skin([[[(14+10*cos(b))*cos(a),(14+10*cos(b))*sin(a),10*sin(b)] for b in loop(14)]
                      for a in [pi*.5*j/10 for j in range(11)]],'rust',False)
        rod((-26,33,0),(26,33,0),10,'oxide',n=16)
        flange(0,33,0)
        valve(-15,33,12,6)
        nozzle('packing',(-15,33,15.2),(0,.45,1))

