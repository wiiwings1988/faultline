"""D22–29. Wet works, quarry entrances and twin-crescent shrines."""
from forge import *

def seated_skin(rows,col,plate=False):
    """Convex fitting embedded in a solid seat. Keep its top and all sides."""
    n=len(rows[0])
    faces=[]
    for j in range(len(rows)-1):
        for i in range(n):
            p=j*n+i;q=j*n+(i+1)%n
            faces.extend(((p,p+n,q),(q,p+n,q+n)))
    k=(len(rows)-1)*n
    faces.extend((k,k+i+1,k+i) for i in range(1,n-1))
    emit([p for row in rows for p in row],faces,col,plate)

def seated_plate(x,y,z,w,h,d,col,cut=0,bev=0):
    rows=[outline(x,y,z,w,d,cut),outline(x,y+h-bev,z,w,d,cut)]
    if bev:rows.append(outline(x,y+h,z,w-2*bev,d-2*bev,cut))
    seated_skin(rows,col,True)

def seated_head(x,y,z,r,h,col,n=6):
    seated_skin([[(x+r*cos(t),v,z+r*sin(t)) for t in loop(n)] for v in (y,y+h)],col)

def grate_bar(x,y,z,w,h,d,col,e,back=False):
    # Extrude the two long bevels as a single section. The end faces
    # remain visible where a drain tooth has broken away from the frame.
    u=w/2
    section=[(-u,0),(-u,h-e),(-u+e,h),(u-e,h),(u,h-e),(u,0)]
    skin([[(x+a,y+b,z+c) for a,b in section] for c in (-d/2,d/2)],col,True,back,True)

def bent_lead(points,r,col):
    # A continuous hexagonal jacket. Carry the section round each bend
    # so only the two cut ends, not every span, need end caps.
    path=np.asarray(points,dtype=float)
    span=np.diff(path,axis=0)
    span/=np.linalg.norm(span,axis=1)[:,None]
    rows=[];axis=np.array(X,dtype=float)
    for i,p in enumerate(path):
        tangent=span[max(i-1,0)]+span[min(i,len(span)-1)]
        tangent/=np.linalg.norm(tangent)
        if abs(tangent@axis)>.97:axis=np.eye(3)[np.argmin(abs(tangent))]
        side=np.cross(axis,tangent)
        side/=np.linalg.norm(side)
        axis=np.cross(tangent,side)
        rows.append([p+r*(axis*cos(a)+side*sin(a)) for a in loop(6)])
    skin(rows,col)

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
            # A pair of cracked slats has lost a tooth at the right seat.
            if i in (4,5):
                edge=16 if i==4 else 10
                with pose((edge-26)*.5,5,z,a=90):grate_bar(0,0,0,2.8,4,edge+26,'iron',.4)
                with pose(24,5,z,a=90):grate_bar(0,0,0,2.8,3.1,4,'oxide',.4)
                B(edge,5.3,z,2,2.8,2.1,'rust',.4)
            else:
                with pose(0,5,z,a=90):grate_bar(0,0,0,2.8,4,52,'iron',.4)
        for x in [-28,0,28]:
            grate_bar(x,5,0,3.1,5,104,'edge',.33,True)
            for z in (-48,0,48):seated_head(x,9.9,z,1.12,.9,'coal')
        for i in sides:
            B(i*21,8.6,0,5,2,5,'paint',1)
            B(i*15,5.9,0,2.7,1.2,99,'oxide')
            for z in [-46,46]:
                B(i*24,8.8,z,5.8,1.35,8,'lead',1)
                B(i*24,10,z,3,.42,4,'sand')
            B(0,5.4,i*51,52,2.5,2.5,'lead',.7,.39)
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
            # Continuous bore. The back two collars need no inner wall
            # where they sit in the pipe's solid jacket.
            R(0,1,0,r+2,18,6,'oxide')
            for z in (2,15):
                rev(0,z,0,[(r+1,0),(r+4,0),(r+4,4),(r+.9,4)],'copper' if z==15 else 'iron',16,False)
            R(0,22,0,r+4,4,7,'iron')
            # Continue the bore across the exposed gap between the two
            # flanges. The recessed strainer has its own seat and crossbar.
            R(0,18.8,0,r+1.2,3.5,4.5,'lead')
            R(0,16.8,0,r-3,2.5,2.3,'seal')
            B(0,17.3,0,2*r-7,1.8,2.4,'rust',.5)
            rev(0,25.9,0,[(r+2,0),(r+2,1.2),(r+1.35,1.9),(r-2.6,1.9),
                         (r-3.6,1.15),(r-3.6,0),(r-2.8,0)],'edge',16,False)
            for t in loop(10,pi/10):seated_head((r-.55)*cos(t),27.7,(r-.55)*sin(t),1.38,1,'lead')
            for i in range(-2,3):
                h=((r-3)**2-(4*i)**2)**.5
                grate_bar(4*i,18,0,1.75,2.3,2*h,'oxide' if i==1 else 'iron',.22,True)
        # Split yellow shroud, bolted pipe feet and an oxide tide mark.
        arc(x,29,25.95,r+3.75,1.4,.8,39,87,'paint',4)
        arc(x,29,25.95,r+3.75,1.4,.8,97,128,'paint',3)
        arc(x,29,27.9,r-2.5,1.4,.48,229,300,'rust',6)
        for i in sides:
            B(x+i*12,4,25,3,8,21,'seal')
            seated_plate(x+i*12,4.35,26,6.8,2.9,13,'lead',1.2,.45)
            seated_head(x+i*12,7.15,31,1.55,1.2,'bronze')
            bar((x+i*12,6,27),(x+i*(r-4),18,16),3.6,'iron')
        nozzle('pipe'+str(x),(x,29,28),(0,.12,1))
    B(0,54,-16,w+3,3.8,30,'plate',3,.7)
    for s in sides:
        seated_plate(s*w*.235,57.65,-16,w*.44,1.35,22,'iron',2,.4)
        Face(s*(w*.5-4),31,1.8,4,31,3,'lead',1)
        B(s*w*.235,58.8,-11,w*.29,.18,1.5,'seal')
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
    # Broken jambs and the inset load path from the header to its shoes.
    # Add these after the seeded masonry and rubble so every fracture in
    # the existing silhouette stays in the same place.
    B(0,70.5,8,72,2.8,21,'seal',2)
    for s in sides:
        taper(s*39,2,16,15,16,16,10,11,'lead',-s*2,2.5)
        Face(s*36,60,21.4,10,21,4.2,'lead',2)
        Face(s*36,52,23.6,9,3,1.6,'bronze')
        Face(s*31,78,20.6,10,9,3,'navy',1.6)
        rod((s*31,78,22),(s*31,78,24),2.6,'edge',n=6)
        # Sheared rock scales on two different bedding planes.
        with pose(52*s,17 if s>0 else 37,22,r=-s*12):
            taper(0,0,0,19,12,5,10,3,'ash',s*3,1.5)
            taper(-s*5,11,0,9,6,4,4,2,'slate',s*2,1)
        if v==1:
            Face(s*29,12,14,12,11,3,'lead',2)
            Face(s*29,62,14,12,11,3,'iron',2)
            for y in (12,62):rod((s*29,y,15),(s*29,y,18),2.4,'rust',n=6)
            bar((s*9,3,8),(s*9,20 if s<0 else 13,8),2.8,'rust')
        else:
            # Armoured door leaves overlap the centre seal. Keep their
            # illuminated slit and the original clearance to the lintel.
            Face(s*29,35,14,4.6,54,3.5,'iron',1.3)
            for y in (18,51):
                Face(s*30,y,17,9,7,5,'bronze',1)
                rod((s*30,y-4,19),(s*30,y+4,19),2,'lead',n=6)
            Face(s*14,10,11,23,7,3,'oxide',1)
            Face(s*13,63,12,20,3,2,'edge')
    if v==2:
        Face(0,36,11,3,65,4,'seal')
        Face(0,41,18,16,12,4,'iron',2)
        Face(0,41,20,9,7,2,'coal',1)
        bar((-3,39,21),(3,43,21),2.3,'paint')

def build26(v):
    if v==1:
        ruin(0,0,0,60,10,60)
        C(0,8,0,27,6,'ash',24,10)
        rev(0,12,0,[(20,0),(21,5),(17,8),(15,50)],'granite',12)
        for t in loop(12):rod((18*cos(t),20,18*sin(t)),(15*cos(t),62,15*sin(t)),1.8,'lime',1.3,5)
        R(0,29,0,19,4,3,'bronze',12)
        ruin(0,60,0,29,16,30,'ash',.85)
        rubble(0,0,8,34)
        # One missing sector in the cornice exposes the shaft beneath.
        with pose(0,18,0,b=90):
            arc(0,0,0,22,4,3,12,198,'slate',10)
            arc(0,0,0,21,4,3,212,331,'lime',7)
        R(0,27,0,19.7,2.4,3,'basalt',12)
        R(0,33,0,19.3,1.7,3,'patina',12)
        with pose(0,58,0,b=90):
            arc(0,0,0,17.5,4,4,-32,90,'ash',5)
            arc(0,0,0,18,4,6,105,273,'granite',7)
        taper(-8,53,12,10,9,5,6,3,'slate',3,1.2)
        taper(7,7,19,13,8,9,8,6,'ash',-2,2)
    elif v==2:
        for i,n in enumerate([4,2,2,1]):
            for j in range(n):
                ruin(i*24-38+j*3,j*16,0,25,17,31,['granite','slate','ash'][(i+j)%3])
        ruin(-36,64,0,41,10,40,'lime',.3)
        Face(-33,33,14,23,8,6,'slate',1)
        for i in range(3):B(-41+8*i,31,17,4,4,2,'bronze')
        rubble(38,2,6,22)
        for x,y in [(-38,14),(-32,46),(-13,14),(10,14)]:
            taper(x,y,14,19,3.5,3,16,2,'basalt',-1,1)
        taper(-27,3,15,20,9,7,14,4,'slate',2,1.4)
        with pose(-8,18,14,r=-26):B(0,0,0,5,12,4,'lime',1.5,.6)
    else:
        with pose(-43,20,0,b=90,r=-75):
            C(0,0,0,17,88,'granite',13,10)
            for y in [0,9,51,78]:C(0,y,0,21 if y<10 else 17,6,'ash',n=10)
        rubble(-27,-7,7,26)
        ruin(37,0,17,24,21,23,'slate',.26)
        with pose(-43,20,0,b=90,r=-75):
            # The surviving flutes lie along the fallen column's own axis.
            # Vary the broken ends independently of the angular stone bed.
            for a,end in [(-20,46),(-55,38),(-92,44),(-128,30),(-164,47)]:
                t=radians(a)
                rod((16*cos(t),14,16*sin(t)),(15*cos(t),end,15*sin(t)),2.5,'lime',1.2,5)
            R(0,48.8,0,16.9,2.5,3,'basalt',10)
            R(0,56.8,0,16.2,2.3,2.5,'patina',10)
            with pose(0,74,0,b=90):arc(0,0,0,16,4,5,20,152,'slate',7)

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
        B(0,33,0,26,.55,26,'basalt',5)
        # A recessed broken seal on the top step. The stone keys stand
        # just proud of the centre, within the surviving corner caps.
        with pose(0,33.65,0,b=90):
            arc(0,0,0,11,2.7,.7,18,143,'bronze',7)
            arc(0,0,0,11,2.7,.7,192,303,'patina',6)
        with pose(0,33.4,0,a=45):B(0,0,0,7,.6,7,'lime',1)
        for s in sides:
            B(s*22,31.4,0,6,1.35,35,'ash',1.5,.38)
            for z in sides:
                B(s*34,25,z*31,13,2.8,13,'basalt',2)
                B(s*34,28,z*31,13,2,13,'granite',2)
                B(s*18,15,z*34,17,1.5,4,'slate',1)
            B(s*9,23,28,16,2.3,5,'ash',1.3,.42)
            B(s*10,15,35,18,2.1,6,'granite',1,.42)
            B(s*11,7,42,20,2.2,6,'ash',1.2,.4)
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

