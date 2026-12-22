"""D22–29. Wet works, quarry entrances and twin-crescent shrines."""
from forge import *

def ruin(x,y,z,w,h,d,stone='granite',damage=.11):
    rng=randoms()
    rows=[]
    # Carry the profile of a broken top through the shoulder so the end
    # does not fold back through itself at large fracture depths.
    shear=[h*(1-min(damage,.7)*rng.uniform(.075,.75)) for _ in range(8)]
    for t,edge in [(0,.92),(.14,1),(.82,.99),(1,.91)]:
        outline1=outline(x,y+h*t,z,w*edge,d*edge,min(w,d)*.16)
        rows.append([(px+rng.uniform(-1,1)*min(w,d)*damage*.12,
            y+t*shear[i],pz+rng.uniform(-1,1)*min(w,d)*damage*.12) for i,(px,_,pz) in enumerate(outline1)])
    skin(rows,stone)

def rubble(x,z,n=5,r=18):
    q=randoms()
    for t in loop(n):
        s=q.uniform(3,10)
        ruin(x+r*cos(t),0,z+.73*r*sin(t),s,s*q.uniform(.3,1.2),s*.83,q.choice(['ash','slate','basalt','granite']),.43)

def build22(v):
    if v==3:
        pad(66,112,4)
        B(0,4,0,57,2,105,'black',4)
        for i in range(17):
            z=i*6-48
            B(0,5,z,52,4,2.8,'iron',.55,.4)
        for x in [-28,0,28]:
            B(x,5,0,3.1,5,104,'edge',1,.33)
            for z in (-48,0,48):C(x,10,z,1.12,.8,'coal',n=6)
        for i in sides:
            B(i*21,8.6,0,5,2,5,'paint',1)
        nozzle('drain',(12,9.25,9))
        return
    w=87 if v==2 else 68
    pad(w+10,67,4)
    B(0,3,-15,w,53,28,'iron',6,2)
    Face(0,32,.3,w-6,43,3,'navy',5)
    for x in ([0] if v==1 else [-20,20]):
        r=21 if v==1 else 16
        with pose(x,29,0,b=90):
            C(0,1,0,r,2,'black')
            R(0,1,0,r+2,18,6,'oxide')
            for z in [2,15,22]:R(0,z,0,r+4,4,7,'copper' if z==15 else 'iron')
            R(0,26,0,r+2,1.8,5,'edge')
            bolts(0,26,0,r+2,10,1.15)
            for i in range(-2,3):
                h=((r-3)**2-(4*i)**2)**.5
                B(4*i,18,0,1.45,2,2*h,'lead')
        for i in sides:B(x+i*12,4,25,3,8,21,'seal')
        nozzle('pipe'+str(x),(x,29,28),(0,.12,1))
    B(0,54,-16,w+3,5,30,'plate',3,.7)
    for i in sides:Face(i*(w*.5-5),49,3.5,3,4,3,'signal')

def build23(v):
    if v==1:
        B(0,10,0,93,7,174,'seal')
        for i in range(8):
            z=(i-3.5)*21.75
            B(0,17,z,74,5,21.22,'plate',2,.45)
            for x in sides:
                B(x*29,21.91,z,1.5,.35,14,'ivory')
                B(x*42,17,z,10,9,21,'iron',1)
        for x in sides:
            B(x*44,0,0,6,8,174,'lead')
            for y in (26,36):B(x*44,y,0,2,1.6,174,'edge')
            for i in range(7):
                B(x*44,17,i*28-84,4,21,4,'iron')
                if i%3==0:B(x*44,38,i*28-84,4,1.5,4,'signal')
                if i<6:bar((x*46,4 if i%2 else 17,i*28-84),(x*46,17 if i%2 else 4,i*28-56),4,'paint')
    elif v==2:
        B(0,29,0,81,8,164,'slate')
        for i in range(10):
            z=(i-4.5)*16.4
            for x in [-25,0,25]:ruin(x,36,z,25,5,16,'granite' if (i+x)%4 else 'lime',.04)
        for sign in sides:
            with pose(36*sign,0,0,a=90):
                for j in range(13):arc(0,-11,0,54,11,11,j*180/13+.23,(j+1)*180/13-.23,'granite' if j%2 else 'ash',3)
                for i in range(8):ruin(i*20-70,40,0,20,11,9,'slate',.14)
            ruin(0,0,sign*65,83,31,33,'ash',.055)
    else:
        B(0,0,0,119,15,64,'lead',7,1)
        for j in range(7):B((j-3)*12,15,0,11.6,5,58,'plate',1,.4)
        for s in sides:
            B(s*50,14,0,17,23,61,'navy',4,1)
            B(s*50,35,0,18,4,58,'edge',3)
            stripe(s*50,28,31,14,6,3)
            B(s*50,39,-18,11,5,18,'signal',2)
            B(s*36,19,0,1,.8,50,'paint')

def build24(v):
    for i in range(7):
        z=41-i*13
        h=(i+1)*5
        if v==1:
            B(0,0,z,79,h,13,'lead')
            B(0,h,z,83,2,12.3,'iron',1,.42)
            for j in (-3,1):B(0,h+2,z+j,74,.45,1,'edge')
            for s in sides:B(s*34,h+2,z+4,9,.5,2,'paint')
        else:
            for j in [-1,0,1]:
                ruin(j*28,0,z,28,h,13,'granite' if (i+j)%3 else 'ash',.042)
    for s in sides:
        if v==1:
            for i in (0,3,6):B(s*42,0,41-i*13,4,27+5*i,4,'iron')
            bar((s*42,27,41),(s*42,57,-37),3,'paint')
        else:
            for i in range(4):ruin(s*48,0,36-23*i,13,15+i*9,24,'slate')

def build25(v):
    B(0,0,-17,114,85,22,'soot',6)
    for s in sides:
        for i in range(4):ruin(53*s,i*21,0,32,22,48,'slate' if i%2 else 'basalt',.18)
        B(s*36,0,16,7,79,14,'iron',2)
        B(s*36,14,23,4,36,3,'copper')
        Face(s*36,64,24,3,10,3,'signal')
    if v==1:
        for j in range(7):B(11*(j-3),0,0,10,74,11,'oxide',1)
        for s in sides:bar((s*35,8,10),(-s*35,67,10),7,'bronze')
        Face(0,38,15,28,17,4,'iron',4)
        stripe(0,38,18,23,8)
        rubble(0,18,8,36)
    else:
        for s in sides:
            Face(s*18.5,35,3,36,70,15,'plate',4)
            Face(s*18,39,11.7,29,45,3,'lead',5)
            Face(s*18,40,14,19,36,3,'navy',3)
            for i in range(4):Face(s*18,23+i*6,16,16,2,2,'iron')
            Face(s*4,39,17,4,28,2,'edge')
            Face(s*18,56,17,16,2,2,'cool')
    B(0,72,6,88,12,28,'iron',5,1)
    stripe(0,78,21,46,6,7)

def build26(v):
    if v==1:
        ruin(0,0,0,60,10,60)
        C(0,8,0,27,6,'ash',24,10)
        rev(0,12,0,[(20,0),(21,5),(17,8),(15,50)],'granite',12)
        for t in loop(12):rod((18*cos(t),20,18*sin(t)),(15*cos(t),62,15*sin(t)),1.8,'lime',1.3,5)
        R(0,29,0,19,4,3,'bronze',12)
        ruin(0,60,0,29,16,30,'ash',.85)
        rubble(0,0,8,34)
    elif v==2:
        for i,n in enumerate([4,2,2,1]):
            for j in range(n):
                ruin(i*24-38+j*3,j*16,0,25,17,31,['granite','slate','ash'][(i+j)%3])
        ruin(-36,64,0,41,10,40,'lime',.3)
        Face(-33,33,14,23,8,6,'slate',1)
        for i in range(3):B(-41+8*i,31,17,4,4,2,'bronze')
        rubble(38,2,6,22)
    else:
        with pose(-43,20,0,b=90,r=-75):
            C(0,0,0,17,88,'granite',13,10)
            for y in [0,9,51,78]:C(0,y,0,21 if y<10 else 17,6,'ash',n=10)
        rubble(-27,-7,7,26)
        ruin(37,0,17,24,21,23,'slate',.26)

def build27(v):
    if v==1:
        for i in range(4):C(0,6*i,0,52-i*6,6,['slate','ash','granite','lime'][i],n=20)
        for r in (16,29):R(0,24,0,r,.75,1.5,'bronze',24)
        for t in loop(8):
            with pose(0,24,0,a=t*180/pi):B(0,0,23,5,1,8,'patina',1)
    elif v==2:
        for i in range(4):ruin(0,i*8,0,100-13*i,8.6,92-13*i,'slate' if i%2==0 else 'granite',.052)
        for x in sides:
            for z in sides:
                B(x*34,13,z*31,12,17,12,'ash',2)
                B(x*34,30,z*31,10,3,10,'bronze',2)
        B(0,32,0,34,1.2,34,'patina',6)
        B(0,33,0,26,1,26,'slate',5)
    else:
        for x in [-24,23]:
            ruin(x,0,0,47,12,65,'slate')
            ruin(x,10,0,32,28,43,'basalt')
            ruin(x,34,0,45,10,55,'granite',.35)
            for j in range(3):B(x+j*6-6,15,21,2,15,3,'bronze')
        ruin(-27,42,-3,26,22,37,'ash',.75)
        rubble(14,23,7,35)

def build28(v):
    if v==1:
        ruin(0,0,0,48,14,46,'slate')
        taper(0,12,0,32,52,25,24,19,'granite',cut=4)
        for s in sides:
            for i in range(5):
                a=(s*(12+i*2),35+i*6,-4)
                b=(s*(43+i*3),50+i*13,-11)
                rod(a,b,8,'granite' if i%2 else 'ash',2.6,5)
                rod((a[0],a[1],2),(b[0],b[1]-4,-7),2,'lime',1,5)
            rod((4*s,25,11),(11*s,58,10),4,'bronze',6,5)
        sphere(0,67,0,12,17,11,'ash',8,5)
        with pose(0,65,12,r=45):Face(0,0,0,10,10,6,'bronze',1)
        Face(0,67,15,10,2,3,'cool')
    else:
        C(0,0,0,37,10,'navy',30,8)
        C(0,10,0,28,6,'bronze',21,8)
        for s in sides:
            with pose(0,0,0,a=0 if s>0 else 180):
                arc(35,60,0,57,12,17,124,244,'bronze',13)
                arc(35,60,0,54,2,19,130,236,'cool',13)
        rod((0,12,0),(0,95,0),15,'iron',3,6)
        sphere(0,72,0,13,19,13,'teal',10,7)
        R(0,70,0,16,3,3,'cool')

def build29(v):
    if v==1:
        for s in sides:
            x=53*s
            B(x,0,0,34,14,48,'basalt',6,2)
            taper(x,14,0,25,39,27,16,23,'teal',0,6)
            B(x,19,13,4,28,3,'cool')
        arc(0,50,0,63,19,22,0,180,'lead',20)
        arc(0,50,0,57,4,25,3,177,'bronze',20)
        for j in range(8):arc(0,50,0,49,2.5,24,22.5*j+3,22.5*j+20,'cool',4)
        with pose(0,109,0,r=45):Face(0,0,0,17,17,29,'bronze',2)
    elif v==2:
        pad(94,31)
        Face(0,53,0,82,91,19,'lead',10)
        Face(0,53,10,70,76,5,'patina',8)
        for s in sides:
            for j in range(4):
                bar((s*(15+5*j),22,15),(s*(7+6*j),69+j*4,15),3,'bronze')
            rod((s*30,47,17),(0,19,17),2.3,'granite')
        arc(0,64,17,23,6,8,-45,225,'lime')
        sphere(0,62,19,12,15,7,'teal',8,5)
        Face(0,62,26,4,14,2,'cool')
    else:
        rev(0,0,0,[(49,0),(45,9),(38,12),(38,24),(31,27)],'slate',10)
        for t in loop(10):
            with pose(a=t*180/pi):
                B(0,7,41,14,13,9,'patina',3)
                B(0,18,46,8,2,2,'cool')
        R(0,27,0,31,9,12,'bronze')
        C(0,27,0,17,3,'black')
        for s in sides:rod((s*24,27,0),(s*34,50,-10),10,'iron',7,6)

