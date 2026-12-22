"""D38–44. Receivers, hinged arrays, containment shells and access panels."""
from forge import *

def dish(x,y,z,k,yaw,tilt):
    with pose(x,y,z,a=yaw,k=k):
        C(0,0,0,15,5,'coal')
        C(0,5,0,13,4,'edge',10)
        taper(0,8,0,16,29,13,10,10,'iron',cut=1)
        rod((-14,35,0),(14,35,0),5.5,'bronze')
        for s in sides:
            rod((s*11,13,0),(s*11,36,0),2.6,'lead')
            rod((s*14,35,0),(s*17,35,0),3,'paint')
        with joint('dish'+str(x),'turn',(0,35,0),X,-19 if k>1 else -14),pose(0,35,0,b=tilt):
            C(0,0,0,7,9,'iron',10)
            rev(0,6,0,[(1.1,0),(12,1),(24,4.5),(32,9),(32,11),(24,6),(12,3),(1.1,2)],'ivory',20)
            for t in loop(10):
                with pose(a=t*180/pi):
                    rod((0,6,2),(0,10,23),1.1,'navy',1.4,5)
                    rod((0,10,23),(0,15,32),1.4,'navy',1,5)
            R(0,15,0,33,2,2,'edge',20)
            for t in loop(3):rod((27*cos(t),14,27*sin(t)),(0,34,0),.83,'lead',n=6)
            C(0,30,0,3.7,9,'copper',2.7,8)
            C(0,38,0,2.5,2,'signal',n=8)

def build38(v):
    if v==1:
        pad(54,61,8)
        C(0,8,0,23,9,'lead',16)
        dish(0,17,0,1.16,-23,48)
        drip(0,11,21,22,6)
    else:
        pad(125,62,5)
        for i in range(3):
            x=(i-1)*41
            C(x,5,0,15,10+i*9,'iron',11,10)
            dish(x,15+i*9,0,.57,-22+i*7,36+6*i)
        B(0,5,21,89,5,5,'coal')
        for x in [-41,0,41]:
            B(x,8,21,9,4,8,'bronze',2)
            B(x,12,21,7,1,3,'cool')

def build39(v):
    if v==1:
        pad(59,57)
        for i in sides:
            for j in sides:
                rod((i*22,5,j*22),(i*7,102,j*7),2.6,'iron',1.8,6)
        for a in range(4):
            with pose(a=90*a):
                for j in range(4):
                    h=6+j*24;r=22-3.73*j
                    bar((-r,h,r),(r,h,r),2,'paint' if j%2 else 'edge')
                    bar((-r,h,r),(r-3.73,h+24,r-3.73),1.7,'plate')
                    bar((r,h,r),(-r+3.73,h+24,r-3.73),1.7,'plate')
        C(0,102,0,15,6,'lead',n=8)
        with joint('aerial','swing',(0,106,0),Z,3.5):
            rod((0,106,0),(0,148,0),3.3,'edge',1)
            for s in sides:
                rod((0,114,0),(9*s,114,0),1,'coal')
                B(s*9,109,0,4,17,5,'ivory',1)
            C(0,147,0,1.8,4,'ruby')
        with pose(0,67,16,b=74):
            rev(0,0,0,[(6,0),(15,5),(13,7),(3,3)],'sand',12)
            C(0,1,0,1.5,13,'iron')
    elif v==2:
        pad(48,41)
        B(0,5,0,36,14,29,'teal',4,1)
        C(-5,17,0,9,12,'lead',6,10)
        with joint('aerial','swing',(-5,29,0),Z,3):
            rod((-5,29,0),(-5,69,0),1.8,'chrome',.6)
            for j in range(6):
                w=21-j*2.4
                bar((-5-w,36+j*5,0),(-5+w,36+j*5,0),1.5,'edge')
        rod((13,19,-6),(13,51,-6),1,'copper')
        C(13,18,-6,3,5,'lead',n=8)
        drip(0,13,15,24,9)
    else:
        C(0,0,0,30,9,'seal',n=8)
        C(0,8,0,27,13,'bronze',17,8)
        rev(0,20,0,[(17,0),(16,13),(10,23),(8,79),(2,115)],'teal',8)
        for a in (0,90,180,270):
            with pose(a=a):
                rod((0,11,18),(0,102,9),7,'iron',1,5)
                rod((0,35,22),(0,86,13),1.4,'cool',.85,5)
        R(0,88,0,10,4,4,'bronze',12)
        C(0,132,0,2,8,'cool',.6,8)

def globe(y):
    sphere(0,y,0,24,24,24,'teal',18,12)
    R(0,y-2,0,25,4,3,'bronze',24)
    for i in [-1,1]:R(0,y+i*7,0,24,1.2,2,'cool',24)
    for j in range(3):
        with pose(0,y,0,a=j*60,b=90):
            R(0,-1.2,0,26,2.4,2,'iron',24)
    C(0,y+22,0,8,5,'edge',n=8)
    C(0,y+27,0,5,1.7,'cool',n=8)

def build40(v):
    if v==1:
        rev(0,0,0,[(41,0),(40,6),(32,10),(32,15),(22,21)],'lead',12)
        for j in range(6):
            with pose(a=60*j):
                taper(0,5,31,13,27,11,7,7,'bronze',cut=2)
                B(0,17,35,4,10,3,'cool')
                rod((0,30,32),(0,37,24),3,'iron')
        globe(43)
    else:
        pad(99,46)
        for s in sides:
            taper(s*40,5,0,18,82,30,12,18,'navy',-s*5,3)
            rod((s*40,9,11),(s*34,70,10),2,'bronze')
            B(s*36,68,9,6,11,4,'cool')
        B(0,83,0,87,11,21,'iron',3,1.6)
        for x in [-25,25]:B(x,90,0,7,7,26,'paint',1)
        rod((0,63,0),(0,84,0),5,'edge')
        C(0,76,0,10,4,'seal')
        globe(42)
        C(0,5,0,18,4,'seal')
        R(0,9,0,16,2,2,'cool')

def solar(x,y,z,b):
    with pose(x,y,z,b=b):
        B(0,-3,0,42,4,64,'iron',2,.43)
        B(0,1,0,40,1,62,'edge',1)
        for j in range(4):
            for i in range(3):
                B((i-1)*12.8,2,(j-1.5)*14.8,12.1,1.1,14.2,'blue' if (i+j)%3 else 'glass',.9)
        for i in range(6):B((i-2.5)*6.4,3.11,0,.32,.19,58,'plate')
        for sign in sides:
            rod((sign*20,-4,-31),(sign*20,-4,31),1.4,'edge',n=6)
            B(sign*20,-2,0,4,6,6,'paint',1)
        for t in sides:bar((t*18,-4,-28),(-t*18,-4,28),2,'lead')

def build41(v):
    pad(60,44,6)
    C(0,6,0,19,7,'iron',15)
    taper(0,12,0,21,31,17,11,12,'teal',cut=2)
    rod((-32,42,0),(32,42,0),4.3,'lead')
    if v==1:
        # All three panels, their rear braces and the driveline ride on
        # the same spindle. The pedestal and the outer bearing stay fixed.
        with joint('trackingRack','turn',(0,42,0),X,15):
            for x in (-44,0,44):
                solar(x,48,0,27)
                rod((x-3,41,1),(x+4,41,1),4,'bronze')
            rod((-60,41,0),(60,41,0),2.4,'lead')
    else:
        with joint('foldedRack','turn',(0,42,0),X,-9):
            for z in [-9,9]:solar(0,44,z,76)
        for i in sides:
            rod((i*25,7,0),(i*25,45,0),3,'iron')
            rod((i*25,44,-15),(i*25,44,15),3,'bronze')
        with attach('foldedRack'):
            B(0,39,17,46,6,4,'paint',1.4)

def build42(v):
    if v==1:
        C(0,0,0,36,11,'lead',31,8)
        C(0,10,0,24,42,'iron',19,8)
        for t in range(8):
            with pose(a=45*t):
                bar((0,6,30),(0,42,18),6,'plate')
                B(0,45,21,9,5,2,'paint')
        C(0,50,0,29,8,'navy',n=12)
        R(0,57,0,28,4,7,'edge',12)
        bolts(0,61,0,24,12)
    elif v==2:
        pad(64,56)
        B(0,6,0,48,14,42,'bronze',5,1)
        C(0,20,0,18,5,'edge')
        C(0,25,0,9,13,'lead')
        with joint('viewHead','turn',(0,38,0),Y,24),pose(0,43,0,b=-12):
            B(0,-8,0,42,20,27,'navy',3,1)
            for s in sides:
                rod((s*10,3,12),(s*10,3,18),7,'iron',n=12)
                rod((s*10,3,18),(s*10,3,19),5,'glass',n=12)
                rod((s*10,3,19),(s*10,3,19.5),2.7,'cool',n=10)
        stripe(0,13,22,33,6,8)
    else:
        pad(76,39)
        B(0,5,0,66,23,29,'green',4,1)
        drip(0,15,15,48,15)
        for i in [-1,0,1]:
            for j in range(4):
                C(i*21,27+j*6,0,6,6,'ivory',4,9)
                C(i*21,31+j*6,0,7,1.7,'lead',n=9)
            C(i*21,51,0,4,7,'copper',n=9)
        rod((-21,57,0),(21,57,0),1.3,'edge')

def build43(v):
    if v==1:
        pad(88,39)
        Face(0,43,0,78,80,20,'lead',8)
        Face(0,42,11,65,74,5,'seal',6)
        for s in sides:
            Face(15*s,41,15,28.6,66,4,'plate',5)
            Face(16*s,46,17.5,18,39,2,'iron',3)
            Face(16*s,57,19,15,7,1.7,'glass',1.7)
            Face(s*5,34,20,3,13,2,'chrome')
            Face(36*s,57,11,4,20,2,'signal')
            stripe(16*s,15,18,23,6)
    elif v==2:
        pad(82,92)
        for s in sides:
            B(18*s,6,0,35,4,82,'iron',5,.6)
            B(18*s,10,0,25,1.5,68,'navy',3)
            for j in [-25,0,25]:
                B(33*s,10,j,11,4,12,'edge',2)
                B(33*s,14,j,6,1,7,'lead')
            for j in range(6):B(8*s,11.5,8*j-20,5,.8,3,'paint')
    else:
        C(0,0,0,36,6,'seal',n=20)
        R(0,5,0,35,7,7,'plate',20)
        bolts(0,12,0,31,12)
        C(0,6,0,26,3.5,'iron',n=20)
        R(0,9,0,22,2,3,'navy',20)
        R(0,12,0,13,3,2,'red')
        for a in loop(3):rod((0,14,0),(cos(a)*12,14,sin(a)*12),1.2,'bronze')
        C(0,9,0,3,8,'edge')
        rod((-10,11,-29),(10,11,-29),3,'bronze')

def build44(v):
    if v==1:
        B(0,0,0,38,5,26,'lead',4,1)
        B(0,4,-4,13,15,8,'iron',2)
        with pose(0,37,0,b=-13):
            Face(0,0,0,68,43,9,'navy',6)
            Face(0,0,5,60,36,2,'iron',3)
            Face(0,0,6,54,31,2,'glass',3)
            for i,w in enumerate([13,18,12,20,14]):Face(11,10-5*i,7.35,w,1.2,.5,'cool' if i!=2 else 'signal')
            arc(-12,0,7.5,10,1.4,1,-60,240,'cool',12)
            for a in [-3,0,4]:Face(-12+a,2,8,1.5,9+a,1,'teal')
            for i in [-26,-21,-16]:Face(i,-19,6,2,1,1,'signal')
    else:
        B(0,0,0,82,11,13,'navy',3,1)
        Face(0,6,7,73,7,2,'black',2)
        for i in range(6):
            Face((i-2.5)*11.6,6,8.3,10.6,4.9,1.8,'signal',1)
            B((i-2.5)*11.6,11,2,10,.6,7,'edge',1)
        for s in sides:
            Face(s*37,6,7,6,12,5,'lead',1)
            rod((s*37,6,9),(s*37,6,11),1.5,'edge')

