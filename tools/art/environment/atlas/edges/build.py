"""Rebuild all E transitions and D52-01. World Y up, +Z toward camera."""
import sys,json
from pathlib import Path
from math import atan2,hypot,exp
here=Path(__file__).resolve().parent
root=here.parents[4]
sys.path.insert(0,str(here.parent/'nature'))
sys.dont_write_bytecode=True
from flora import crown
from kit import Model,Glb,np,V,lerp,ray,X,Y,Z,unit,C,rgb,cos,sin,TAU,R,pick,randomizer

catalog=json.loads((root/'docs/maps/terrain-art/production/catalog.json').read_text())
names={k:v for g in catalog for k,v in g['variants'].items() if k[0]=='E' or k=='D52-01'}
steel='5e707d'; ledge='869498'; shadow='263039'; ink='14212a'; rust='a76645'; gold='d49940'
slate=['505464','615f60','545866','74716c','4e5860']
pine=['4b6f32','687c3c','909832','b2a247']
tau=TAU

def roof(m,base,h,c,mat='iron',bevel=.7):
    # Polygons run counterclockwise in the top-down (X,-Z) plane.
    q=np.array(base,float)
    if sum(np.cross(a,b)[1] for a,b in zip(q,np.roll(q,-1,axis=0)))<0:q=q[::-1]
    n=len(q);b=min(h*.36,bevel)
    center=q.mean(axis=0)
    shrink=(q-center)/np.maximum(.0001,np.max(np.abs(q-center),axis=0))
    lip=q+Y*(h-b); cap=q+Y*h-b*shrink
    m.cap(cap,c,mat);m.cap(q,rgb(c)*.57,mat,True)
    for i in range(n):
        j=(i+1)%n
        pts=np.array([[q[i],q[j]],[lip[i],lip[j]],[cap[i],cap[j]]])
        m.patch(pts,np.array([.54,.77,1.1])[:,None]*rgb(c),mat,(1,[0,.91,1]),reverse=False)

def box(m,x,y,z,w,h,d,c=steel,mat='iron',cut=.8,yaw=0):
    a=w/2;b=d/2;t=min(a*.83,b*.83,cut)
    ring=[(-a+t,b),(a-t,b),(a,b-t),(a,-b+t),(a-t,-b),(-a+t,-b),(-a,-b+t),(-a,b-t)]
    roof(m,[V(x,y,z)+ray(yaw)*u+ray(yaw-tau/4)*v for u,v in ring],h,c,mat,min(t,.69))

def spar(m,p,q,r,c=ledge,mat='iron',n=8):
    m.sweep([V(*p),V(*q)],[r,r],c,mat,n=n)

def point(m,x,z,r,h,c='665f51',mat='rock',y=-.35,aspect=.7,tilt=0,n=8):
    t=np.arange(n)*tau/n+R(0,1)
    ring=np.array([V(r*cos(a)*R(.77,1.13),0,-r*sin(a)*aspect*R(.76,1.18)) for a in t])
    q=V(x,y,z)
    rows=[]
    mineral=mat in ('rock','shale','reef')
    if mineral:
        strata=np.sin(.16*(x+ring[:,0])-.09*(z+ring[:,2]))[:,None]
    for f,k in ((0,.94),(.35,1),(.83,.79),(1,.54)):
        chip=np.array([R(-.074,.074) for _ in t])[:,None]
        if mineral:
            chip=.45*chip+.093*f*strata
            k=k*(1-f*.092*np.maximum(0,strata))
        rows.append(q+V(f*tilt,0,0)+k*ring+Y*h*(f+chip))
    m.patch(rows,rgb(c)*np.array([.60,.79,.92,1.08])[:,None],mat,(1,[0,.38,.72,1]),True)
    m.cap(rows[-1],c,mat,bump=Y*h*.067)
    m.cap(rows[0],c,mat,True)

def pebbles(m,count,edge,colors=slate,mat='rock',y=0,r=3,spread=12):
    for i in range(count):
        x=R(-71,71);z=edge(x)+R(-2,spread)
        size=.42+r*R(0,1)**2
        point(m,x,z,size,size*R(.45,1.15),pick(colors),mat,y=y-.33,n=5)

def ground(m,a,b,h,col,mat='soil',rows=10):
    pts=[];cols=[]
    for j in range(rows+1):
        data=[];dye=[]
        for x in np.linspace(-74,74,75):
            f=j/rows;z=a(x)*(1-f)+b(x)*f
            data.append(V(x,h(x,z,f),z))
            dye.append(rgb(col)*R(.76,1.18)*(.9+.09*cos(.18*z+.06*x)))
        pts.append(data);cols.append(dye)
    m.patch(pts,cols,mat,reverse=True)

def strip(m,a,b,c,mat='soil',h=0):
    ground(m,a,b,lambda x,z,f:h+(.09+.1*sin(.6*x))*sin(tau*f/2),c,mat,5)

def fan(m,p,size,tone=None,n=11):
    for i in range(n):
        a=i*2.4+R(-.2,.2);dr=ray(a);cross=np.cross(Y,dr)
        w=R(.05,.15)*size;length=size*R(.55,1.17);s=R(.26,.78)
        t=np.linspace(0,1,6)
        mid=p+t[:,None]*length*dr+Y*length*(s*t+.3*np.sin(t*3.8))[:,None]
        mid+=cross*w*(sin(3*a)*np.sin(t*3.14)*.81)[:,None]
        width=w*(.04+np.sin(t**1.4*3.14))[:,None]
        q=np.stack([mid-cross*width,mid+Y*width*.38,mid+cross*width],1)
        m.patch(q,(.46+.63*t[:,None])*rgb(tone or pick(pine)),'leaf',(1,t))

def soft(m,v):
    edge=lambda x:10*sin(.062*x)+3*sin(.31*x)+1.7*sin(1.23*x)
    ground(m,lambda x:-39,lambda x:38,lambda x,z,f:-.27+.2*cos(.1*x+.33*z),'937557')
    ground(m,lambda x:-39,edge,lambda x,z,f:.37+.19*sin(.34*x+.42*z),'466443','leaf')
    for i in range(112 if v==1 else 181):
        x=R(-72,72);z=edge(x)+R(-20,16 if v==1 else 31)
        a=(edge(x)-z+31)/52
        if v==1 and sin(.19*x+.2*z)<-.31:continue
        fan(m,V(x,.23,z),R(3.1,8.3)*(max(.14,a) if v==2 else 1),n=6)
    pebbles(m,86,edge,y=0,r=1.94)

def erosion(m,v):
    edge=lambda x:7*cos(x*.089)+4*sin(x*.18)
    ground(m,lambda x:-32,lambda x:31,lambda x,z,f:.1*sin(z*.41),'917353')
    if v==1:
        for i in range(81):
            x=R(-70,70);z=edge(x)+R(-20,11)
            r=R(1,9)*(1.12-(z-edge(x))/42)
            point(m,x,z,r,r*.49,pick(slate),'shale',aspect=.63,tilt=1)
    else:
        for j in range(3):
            for x in range(-57,70,29):
                point(m,x,edge(x)-8*j,21,3.8+j*2.5,pick(slate),'shale',aspect=.64,tilt=R(-5,3))
    pebbles(m,140,edge,r=2.4,spread=18)

def cliff(m,v,shore=False,tree=False):
    # Fracture lines continue through the section and fold around the corner.
    def uv(x,z):
        if v in (2,3):
            k=1 if v==2 else -1;u=x*.0095
            return V((104+k*z)*sin(u),0,k*((104+k*z)*cos(u)-88))
        return V(x,0,z)
    def back(x):return 2.8*sin(x*.073)+2*cos(x*.17)
    height=47 if shore else 65
    def shelf(x):
        if v==4:return .74+.26*min(1,max(0,(abs(x)-17)/24))
        return .93+.045*cos(x*.064)
    # Ledge with a level back and a rough lip. The end faces share the datum.
    for a,b in [(-74,-17),(17,74)] if v==4 else [(-74,74)]:
        xs=np.linspace(a,b,int((b-a)/2)+1)
        pos=[];color=[]
        for t in np.linspace(0,1,12):
            pos.append([uv(x,-40+(29+back(x))*t)+Y*(height*shelf(x)-1.7*t) for x in xs])
            color.append([C('696e51' if not shore else '625b4e')*R(.82,1.16) for _ in xs])
        m.patch(pos,color,'soil',reverse=True)
        levels=[(-.094,14),(.09,11),(.22,7),(.32,9),(.34,3),(.45,2),(.52,8),(.55,4),(.71,2),(.85,4),(.87,-2),(.98,-4),(1,-11)]
        rows=[];dye=[]
        for j,(f,d) in enumerate(levels):
            pts=[];colors=[]
            for x in xs:
                bank=1 if v!=4 else shelf(x)
                z=d+back(x)+2.8*sin(x*.13+f*8)+R(-1.1,1.1)
                y=height*bank*f + (3.18*cos(.084*x+2*f)+1.42*sin(.3*x)+R(-.47,.47))*bank
                if j==len(levels)-1:z=-11+back(x);y=height*bank-1.7
                if not j:y=-3.
                pts.append(uv(x,z)+Y*y)
                tone=rgb('4a5051' if shore else '68615b')*(.73+.23*f+.15*sin(x*.11+f))
                if j in (3,6,9):tone*=1.32
                if j in (4,5,10):tone*=.69
                if j>=11:tone*=V(.85,1.05,.74)
                colors.append(tone*R(.86,1.21))
            rows.append(pts);dye.append(colors)
        m.patch(rows,dye,'reef' if shore else 'shale',(3,[f for f,_ in levels]))
        # Close the exposed section behind and underneath the shelf.
        m.patch([pos[0],[uv(x,-40)-Y*3 for x in xs]],'403a37','rock',(2,[1,0]))
        for i in [0,-1]:
            section=[row[i] for row in rows]+[pos[0][i],uv(xs[i],-40)-Y*3]
            m.cap(section,'5d5951','shale',i==0)
    if v==4:
        # Ramp lies entirely in the open interval between the two shoulders.
        for j in range(17):
            z=51-j*5.5
            y=height*j/16
            for side in (-1,1):
                point(m,19*side,z,4.8,4.6,pick(slate),'shale',y=y-2)
        a=np.linspace(-18,18,17)
        rows=[[V(x,65*t+.4*sin(x*.3)*sin(t*14),51-91*t) for x in a] for t in np.linspace(0,1,28)]
        m.patch(rows,'9a7e5f','shale')
        for side in [-1,1]:
            wall=[]
            for j,row in enumerate(rows):
                p=row[0 if side<0 else -1]
                wall.append([p+X*side*.04,p+X*side*(6.7+R(-1,1))-Y*2.4,
                             p+X*side*9-Y*(p[1]+2)])
            m.patch(wall,'71665a','shale',(1,np.linspace(0,3,len(rows))),reverse=side<0)
        m.patch([rows[-1],[V(x,-3,-40) for x in a]],'504539','rock',(2,[1,0]))
    for j in range(28):
        x=R(-69,69)
        if v==4 and abs(x)<30:continue
        p=uv(x,back(x)+R(9,18))
        point(m,p[0],p[2],R(2,10),R(2,9),pick(slate),'reef' if shore else 'shale',y=-1)
    for i in range(21):
        x=R(-69,69)
        if v==4 and abs(x)<35:continue
        fan(m,uv(x,back(x)-14)+Y*(height*shelf(x)-2),R(3,10),n=6)
    if shore:
        strip(m,lambda x:6+back(x),lambda x:37,'387877','reef',1)
        pebbles(m,36,lambda x:16+back(x),['838377','46585c'],'reef',1,5)
    if tree:ridgeTree(m)

def ridgeTree(m):
    # Lopsided tree leaning off the cliff, deliberately unlike the tall fork.
    start=V(-18,61,-12)
    for j in range(9):
        x=R(-49,45);reach=R(20,41);dx=x+18
        m.sweep([start+Y*6,start+V(.25*dx,1,6),V(x*.61,58,1),V(x,48,6),
                 V(x+R(-4,5),29,10),V(x+4,reach*.43,13)],
                [4,3,2.4,1.66,.72,.14],'826041','bark',8,flute=.13)
    m.sweep([start,start+V(9,13,4),start+V(23,22,9),start+V(46,25,11),
             start+V(68,33,11)],[8.5,6.6,5.1,3.7,2.75],'785639','bark',11,flute=.15,twist=.21)
    for j in range(13):
        p=start+V(30+j*2.6,23+j*.63,10)
        end=p+V(R(-27,31),R(5,19),R(-23,23))
        m.sweep([p,lerp(p,end,.65)+Y*3,end],[2.2,1.27,.42],'765137','bark',7)
        for k in range(6):
            q=end+V(R(-11,11),R(-3,4),R(-9,9))
            m.sweep([end,q],[.64,.23],'665237','bark',5)
            crown(m,q,R(5.2,10.7),[C(c) for c in pine],wide=True,habit='broad')

def bank(m):
    edge=lambda x:5*sin(x*.18)+7*cos(x*.064)
    ground(m,lambda x:-41,edge,lambda x,z,t:(1-t)**1.4*14+.5*sin(x*.08+z*.18),'706049')
    strip(m,lambda x:edge(x)-2,lambda x:40,'427872','reef')
    pebbles(m,72,lambda x:edge(x)-2,['5a5449','5d6450','868060'],'reef',.1,2.7)
    for j in range(30):
        x=R(-70,70);z=edge(x)+R(-4,6)
        fan(m,V(x,1,z),R(5,14),'879650',10)

def border(m,v):
    for i in range(6):
        x=-60+i*24
        d=R(-5,3) if v==2 else 0
        box(m,x,-1,d-11,23.65,3,28,pick(['767074','686563','858076']),'shale',2.3)
        if v==1:
            box(m,x,-1,5,23.5,4,4,'a5977e','rock',.5)
        else:
            for k in range(4):
                point(m,x+R(-9,9),4+d,4.3,3.6,pick(slate),'rock',tilt=2,n=6)
    pebbles(m,95,lambda _:5,['746959','817464'],'soil',-.12,1.9)

def panel(m,v):
    for s in (-1,1):
        for i in (-1,0,1):
            box(m,i*48,-1,(20 if v==1 else 23)*s,47.76,2.6,39.64,steel,cut=2.3)
            for d in (-1,1):
                x=i*48+d*19
                box(m,x,1.52,4*s if v==1 else 6*s,3.1,.32,3.1,shadow)
                spar(m,(x,1.72,4*s if v==1 else 6*s),(x,2.07,4*s if v==1 else 6*s),1.2)
        box(m,0,1.63,s*1.4,143,.29,.51,ledge)
    if v==2:
        box(m,0,-2.6,0,144,1.8,10,ink)
        for x in range(-70,71,4):box(m,x,-1,0,1.9,1.95,7.4,ledge,cut=.23)
        for x in (-54,-20,0,31,50):box(m,x,1.65,-7,9,.24,1.3,gold)

def wall(m,v,platform=False):
    bays=[(V(-72,0,0),V(72,0,0))]
    if v==2:bays=[(V(-60,0,20),V(5,0,20)),(V(5,0,20),V(59,0,-34))]
    h=36 if platform else 48
    if v==2:
        spar(m,(1,0,14),(1,h+3,14),17.2,shadow,'iron',8)
        spar(m,(1,h+3,14),(1,h+4.4,14),15.6,steel,'iron',8)
        spar(m,(1,h+4.4,14),(1,h+4.7,14),10.2,ledge,'iron',8)
        for j in range(6):
            box(m,1,h+4.7,8+j*2.4,11,.6,.79,ink,cut=.2)
    for p,q in bays:
        direction=unit(q-p);front=np.cross(direction,Y)
        yaw=atan2(-direction[2],direction[0]);w=np.linalg.norm(q-p);n=4 if v!=2 else 2
        def place(u,y,z,sx,sy,sz,col=steel,t=.6,mat='iron'):
            pt=p+direction*u+front*z
            box(m,pt[0],y,pt[2],sx,sy,sz,col,mat,t,yaw)
        for i in range(n):
            x=(i+.5)*w/n
            if v==3 and i in [1,2]:
                place(x,-1,-7,w/n-.3,4,32,shadow)
                place(x,1,-12,w/n-.8,h-4,9,ink)
                for j in range(9):
                    place(x,4+j*3.8,-5,w/n-2.4,3.52,5,steel)
                place(x,h-9,-1,w/n-.2,10,19,shadow)
                place(x,h-6,9,13,1.25,2,'f3b56b',.2,'amber')
                continue
            place(x,-2,-3,w/n-.12,h+2,23,shadow)
            place(x,1,8,w/n-1.65,h-4,3,steel,1.3)
            place(x,5,10,w/n-9,h-16,2,ink,1.6)
            if platform:
                for k in [1,-1]:
                    a=p+x*direction+front*11;d=direction*k*(w/n-13)*.45
                    spar(m,a+d+Y*6,a-d+Y*(h-12),2.35,ledge,'iron',6)
            else:
                for j in range(7):place(x,6.4+j*4.1,12,w/n-12,2.7,2,steel)
            for k in (-1,1):place(x+k*9,h-7,11,4,1.8,1.5,'e49831',.34,'amber')
            place(x,h-1,-6,w/n-.24,3,29,ledge)
            place(x,h+2,4,w/n-6,.31,1.63,gold)
        for i in range(n+1):
            if v==3 and i==2:continue
            x=i*w/n
            place(x,-2,12,4.9,h+3,5.8,shadow)
            place(x,4,14.4,2.45,h-9,2.4,ledge)
            place(x,0,14,8,9,9,steel)

def well(m):
    for i in range(8):
        a=tau*i/8
        def band(r,y,w,h,d,c,mat='iron'):
            p=ray(a)*r
            box(m,p[0],y,p[2],d,h,w,c,mat,.55,a)
        band(41,0,33.72,36,9,shadow)
        band(36.7,3,28,30,4,steel)
        band(43.9,35,34.5,4,16,ledge)
        band(39.4,39,29,.54,2,gold)
        for y in (8,14,20,26):band(34,y,29,2.2,1.6,ink)
        if i%2:
            for d in [-6,0,6]:
                p=ray(a)*30+ray(a+tau/4)*d
                spar(m,p,p+Y*34,2.45,rust)
        else:band(32,30,20,1.27,2,'f08b36','ember')
    spar(m,(0,-2,0),(0,1,0),40,ink,'iron',8)
    for i in range(7):
        p=ray(tau*i/7)*15
        spar(m,p,p+Y*2,4,steel,'iron',10)
    spar(m,(0,1,0),(0,3,0),8,'7aeaee','lumen',14)

def dock(m,v):
    if v==1:
        box(m,0,0,0,132,10,24,shadow)
        for i in range(-3,4):
            box(m,i*18,9,0,17.45,2.5,23,steel)
            box(m,i*18,11.5,7,12,.4,1.6,gold)
        for i in range(-4,5):box(m,i*16,8,-8,2.45,18,3,ledge)
        for y in (18,25):spar(m,(-65,y,-8),(65,y,-8),1.35,steel)
    else:
        wall(m,1,True)
        for i in [-1,0,1]:
            x=42*i
            for sign in [-1,1]:
                a=V(x-9*sign,28,12);b=V(x+4*sign,12,23)
                m.sweep([a,b,b+X*5],[2]*3,rust,'iron',9)
            spar(m,(x,18,17),(x,18,30),7.2,ink,'iron',14)
            spar(m,(x,18,30),(x,18,31),5.4,'84dcfa','lumen',14)

def trestle(m,v):
    if v==1:
        box(m,0,0,0,87,9,24,shadow)
        for s in [-1,1]:
            box(m,s*35,2,7,12,11,40,steel)
            box(m,s*35,13,6,6,.6,27,gold)
        for j in range(-2,3):
            box(m,j*11.2,5,7,10.8,5,34,ledge)
            box(m,j*11.2,10,16,8,.2,1.3,ink)
    else:
        for s in [-1,1]:
            box(m,s*28,-2,0,21,8,36,steel)
            spar(m,(s*28,5,0),(s*28,65,0),7.3,steel,'iron',8)
            for y in [8,52,60]:spar(m,(s*28,y,0),(s*28,y+3,0),8.8,gold if y==52 else shadow)
            for z in [-5,5]:spar(m,(s*28,8,z),(-s*28,53,z),2.1,ledge,'iron',6)
        box(m,0,63,0,86,9,31,shadow)
        box(m,0,70,0,89,5,34,steel)

def ramp(m):
    for i in range(12):
        z=45-i*8
        box(m,0,-.7,z,69,3.8+i*2.41,7.8,steel)
        for s in [-1,1]:
            box(m,36*s,-2,z,6,8+i*2.41,7.9,shadow)
            box(m,36*s,5.99+i*2.41,z,4,.27,6.8,gold if i%2 else steel)
    for s in [-1,1]:
        spar(m,(37*s,10,48),(37*s,38,-46),1.7,ledge)

def hot(m,v):
    edge=lambda x:7*cos(.13*x)+2.7*cos(.48*x)
    if v==1:
        ground(m,lambda x:-34,edge,lambda x,z,f:-.12+.18*cos(.32*x+z),'312832','cinder')
        ground(m,edge,lambda x:34,lambda x,z,f:.42*sin(x*.4+z*.4),'b13712','ember')
        for _ in range(70):
            x=R(-68,68)
            point(m,x,edge(x)+R(4,19),R(1,6),R(.45,2),'403536','cinder',-.25)
    else:
        strip(m,lambda x:-26,lambda x:23,'ff4507','ember')
        for i in range(4):
            for j in range(10):
                x=(j-4.5)*14.2
                point(m,x,edge(x)*.23+(i-1.5)*11,8.7,3.4,pick(['484040','302938','433536']),'cinder',.33,n=6)
    for i in range(22):
        x=R(-70,70)
        point(m,x,edge(x)-R(5,23),R(6,14),R(6,23),'493b3a','cinder',-1,tilt=2)
    for i in range(40):
        x=R(-70,70)
        point(m,x,edge(x)+1,R(.6,2.3),R(.4,1.5),'ff7c17','ember',.63)

def fold(m,v):
    a=np.arange(92)*tau/92
    rnd=1+.04*np.sin(4*a)+.06*np.cos(9*a+.4)+.023*np.sin(23*a)
    radii=[.21,.4,.53,.61,.72,.83,.92,1.]
    levels=[.11,.08,.14,.42,.96,1,.46,.0] if v==1 else [1.,.96,.81,.58,.3,.13,.05,0.]
    rows=[];dye=[]
    for f,h in zip(radii,levels):
        r=f*rnd
        rows.append(np.stack([r*70*np.cos(a),h*29+np.sin(6*a)*h*3,-r*51*np.sin(a)],1))
        dye.append(C('997358')*(.66+.29*h+.12*np.cos(a*12))[:,None])
    m.patch(rows,dye,'shale',closed=True,reverse=True)
    m.cap(rows[0],'715846' if v==1 else 'a37d55','soil')

def tar(m):
    edge=lambda x:6*cos(.1*x)+3*sin(.24*x)+.78*sin(1.1*x)
    ground(m,lambda x:-33,edge,lambda x,z,t:6-6*t,'86674b','soil')
    strip(m,edge,lambda x:36,'262230','wax',.07)
    for i in range(76):
        x=R(-71,71);z=edge(x)+R(-3,6)
        point(m,x,z,R(.73,5),R(1.4,3),'392c30','wax')
    for j in range(10):
        c=V(R(-67,67),.17,R(12,29));r=R(1.6,5)
        m.pod(c,(r,r*.49,r),'38333a','wax')
        for i in range(12):
            a=i*tau/12
            spar(m,c+ray(a)*r,c+ray(a+tau/12)*r,.29,'84684c','reef',5)

def glacier(m,v):
    edge=lambda x:8*sin(.09*x)+2*cos(x*.42)
    if v==1:
        strip(m,lambda x:-28,lambda x:34,'285471','reef',.27)
        for j in range(38):
            x=R(-68,68);z=edge(x)+R(-20,12)
            point(m,x,z,R(4,15),R(3,11),'73bed9','ice',.25,n=6,tilt=1.8)
        pebbles(m,56,edge,['b1e6ef','bee2eb','a9cfe1'],'ice',1,4,spread=24)
    else:
        ground(m,lambda x:-32,edge,lambda x,z,f:3+14*(1-f*f)+2*sin(.23*x+.08*z),'c9def1','snow')
        strip(m,edge,lambda x:35,'74a7b9','ice')
        for i in range(42):
            x=R(-68,68);r=R(4,15)
            m.pod(V(x,r*.18,edge(x)),(r,r*.46,r*.77),'d1e7ef','snow',9,7)
        pebbles(m,29,edge,['dae5ef','c2d6e3'],'snow',.12,3,spread=13)

def make(key):
    m=Model(key)
    a=int(key[1:3]);v=int(key[-2:])
    if a==1:soft(m,v)
    elif a==2:erosion(m,v)
    elif a==3:cliff(m,v)
    elif a==4:cliff(m,1,True) if v==1 else bank(m)
    elif a==5:border(m,v)
    elif a==6:wall(m,v)
    elif a==7:panel(m,v)
    elif a==8:
        if v==3:well(m)
        elif v==4:ramp(m)
        else:wall(m,v,True)
    elif a==9:dock(m,v)
    elif a==10:trestle(m,v)
    elif a==11:hot(m,v)
    elif a==12:fold(m,v)
    elif a==13:tar(m)
    elif a==14:glacier(m,v)
    elif key=='D52-01':cliff(m,1,tree=True)
    else:raise ValueError(key)
    return m

if __name__=='__main__':
    glb=Glb()
    glb.doc['asset']['generator']='Faultline / Escarpments & transitions 01'
    for key,title in names.items():glb.emit(make(key),title)
    glb.save(root/'assets/environment/atlas/01/edges.glb')
