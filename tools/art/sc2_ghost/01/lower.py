"""01A lower-body field assembly. +X forward, +Y wearer left, +Z up; metres.
The belt follows the existing upper rig. Calf, knee shell and toe are independent.
"""
from math import sin, cos, pi, sqrt, atan2, degrees
from mathutils import Vector as V, Matrix, Quaternion
from limbs import Parts, link

THIGH=.382
CALF=.370
BALL=.079
SOLE=.086
Z=V((0,0,1))
X=V((1,0,0))
Y=V((0,1,0))

def clamp(a,lo=0,hi=1):
    return max(lo,min(hi,a))

def smooth(a,b,t):
    x=clamp((t-a)/(b-a))
    return x*x*(3-2*x)

def lerp(a,b,t):
    return a+t*(b-a)

def rot(axis,deg):
    return Quaternion(axis,deg*pi/180)

def joint(obj,pos,q):
    obj.location=pos
    if obj.rotation_quaternion.dot(q)<0:q=-q
    obj.rotation_quaternion=q

def section(p,profile,tag,n=10):
    """Rounded rectangular fabric or shell along local Z. Profiles are top to bottom."""
    def sp(x):
        return abs(x)**.78*(1 if x>0 else -1)
    p.solid([[(dx+rx*sp(cos(i*2*pi/n)),ry*sp(sin(i*2*pi/n)),z)
              for i in range(n)] for z,dx,rx,ry in profile],tag)

def cap(p,outline,face,up,skin,thickness=0.009,trim='steel'):
    """Rolled lip with facet strips baked into the base geometry."""
    u=V(up);normal=V(face);v=normal.cross(u)
    count=len(outline)
    mid=sum((V(a) for a in outline),V((0,0)))/count
    rows=[]
    for inset,depth in [(1,-thickness),(1,-.0025),(.93,0)]:
        rows.append(p.row([normal*depth+u*a.x+v*a.y for pt in outline
                           for a in [mid.lerp(V(pt),inset)]]))
    p.face(rows[0][::-1],trim)
    for i in range(count):
        for a,b,tag in [(rows[0],rows[1],'iron'),(rows[1],rows[2],trim)]:
            p.face([a[i-1],a[i],b[i],b[i-1]],tag)
    p.face(rows[-1],skin)

def offset_cap(p,origin,normal,across,points,color,depth=.018,edge='steel'):
    i=len(p.v)
    cap(p,points,normal,across,color,depth,edge)
    p.v[i:]=[tuple(V(origin)+V(x)) for x in p.v[i:]]

def rivet(p,point,n):
    c=V(point); axis=V(n)
    p.barrel(c-axis*.001,c+axis*.0018,[(0,.0038,.0038),(1,.0031,.0031)],'brass',6)

def hips(parent,mat):
    p=Parts()
    section(p,[(.125,0,.073,.131),(.087,0,.088,.143),(.037,-.003,.099,.152),
               (-.021,-.008,.093,.149),(-.078,0,.071,.118),(-.103,0,.048,.076)],'cloth',14)
    for s in (1,-1):
        # Rear hip and side waist pads, fitted below the existing belt.
        offset_cap(p,(-.094,s*.056,.037),(-1,0,0),(0,s,0),
                   [(-.044,-s*.036),(-.045,s*.039),(.027,s*.041),(.051,s*.023),
                    (.046,-s*.046),(.004,-s*.058)],'iron',.027)
        p.box((-.001,s*.138,.054),(.112,.036,.055),'iron',.012)
        p.box((.005,s*.159,.053),(.068,.009,.032),'steel')
    offset_cap(p,(.093,0,.018),X,Y,[(-.046,.056),(.046,.056),(.048,.017),
               (.024,-.069),(0,-.081),(-.027,-.064),(-.047,.014)],'iron',.023)
    offset_cap(p,(.097,0,.041),X,Y,[(-.032,.021),(.032,.021),(.026,-.021),
               (-.022,-.021)],'steel',.006,'iron')
    p.finish(parent,mat,0)

def thigh(parent,mat,s):
    p=Parts()
    section(p,[(.073,-.006,.042,.052),(.040,-.004,.081,.078),(0,0,.094,.088),
        (-.069,0,.095,.088),(-.154,.005,.089,.080),(-.237,.006,.076,.070),
        (-.292,.004,.067,.064),(-.344,0,.056,.060),(-.384,0,.045,.047)],'cloth',12)
    for z,r in [(-.103,.095),(-.224,.084)]:
        section(p,[(z+.019,.003,r-.004,r-.008),(z+.012,.003,r,r-.003),
                   (z-.013,.003,r,r-.003),(z-.017,.003,r-.003,r-.006)],'rubber')
    # Outer lateral thigh shingle, buckled across the darker fabric section.
    n=(.53,s*.848,0)
    u=(-s*.848,.53,0)
    offset_cap(p,(.055,s*.074,-.175),n,u,[(-.062,.072),(.015,.114),(.069,.076),
                   (.053,-.065),(.009,-.122),(-.045,-.103)],'iron',.032,'steel')
    offset_cap(p,(.059,s*.082,-.157),n,u,[(-.05,.062),(.008,.094),(.056,.064),
                   (.049,-.058),(-.037,-.087)],'steel',.014,'edge')
    offset_cap(p,(.061,s*.084,-.157),n,u,[(-.045,.059),(.008,.089),(.052,.061),
                   (.048,.022),(-.044,.033)],'ivory',.005)
    for z in (-.105,-.211):rivet(p,(.061,s*.084,z),n)
    # One hard pouch on the anatomical RIGHT thigh. It never changes sides.
    if s==-1:
        p.box((-.024,-.086,-.164),(.100,.046,.177),'rubber',.014)
        offset_cap(p,(-.024,-.113,-.162),-Y,X,[(-.049,.072),(-.041,.087),(.038,.087),
                   (.049,.075),(.049,-.076),(.035,-.086),(-.036,-.086),(-.049,-.071)],'iron')
        p.box((-.025,-.119,-.133),(.075,.012,.083),'cloth')
        p.box((-.025,-.128,-.145),(.049,.010,.031),'steel')
        p.box((-.025,-.136,-.145),(.029,.006,.013),'black')
        p.box((-.025,-.120,-.211),(.072,.012,.035),'cloth')
    p.finish(parent,mat,0)

def knee(parent,mat):
    p=Parts()
    # Soft bellows remain visible from the back when prone.
    section(p,[(.089,-.002,.046,.057),(.063,0,.056,.059),(.037,0,.066,.062),
               (0,-.003,.063,.064),(-.037,0,.056,.059),(-.076,0,.047,.051)],'cloth')
    for z in [-.041,-.012,.017,.046]:
        section(p,[(z+.009,0,.062,.063),(z,-.003,.068,.065),(z-.010,0,.062,.063)],'rubber',8)
    ring=[(-.038,.087),(.038,.087),(.061,.039),(.053,-.055),
          (.033,-.085),(-.033,-.085),(-.053,-.055),(-.061,.039)]
    offset_cap(p,(.066,0,.003),X,Y,ring,'iron',.028,'rubber')
    # Dome with ivory face and inset corners.
    rows=[]
    for dx,w in [(.065,.94),(.074,.914),(.087,.62)]:
        rows.append(p.row([(dx,y*w,z*w+.004) for y,z in ring]))
    p.face(rows[0][::-1],'steel')
    for a,b in zip(rows,rows[1:]):
        for i in range(len(a)):
            p.face([a[i-1],a[i],b[i],b[i-1]],'ivory')
    p.face(rows[-1],'ivory')
    for y in (-.018,.018):rivet(p,(.087,y,.047),X)
    p.finish(parent,mat,0)

def shin(parent,mat,s):
    p=Parts()
    section(p,[(.011,0,.048,.050),(-.045,-.002,.058,.061),(-.112,-.010,.064,.065),
                (-.165,-.008,.061,.061),(-.253,-.006,.047,.049),(-.327,0,.044,.045),
                (-.37,0,.042,.042)],'cloth')
    # Rear wrap and shin cover. Distinct front facets avoid a round tube.
    section(p,[(-.092,-.011,.063,.065),(-.102,-.011,.069,.069),(-.159,-.012,.064,.064),
               (-.248,-.006,.055,.056),(-.264,-.004,.051,.054)],'iron')
    ring=[(-.017,-.093),(.045,-.075),(.074,-.144),(.054,-.259),
          (.031,-.291),(-.007,-.272),(-.045,-.132),(-.042,-.110)]
    offset_cap(p,(0,.063*s,0),Y*s,-s*X,[(-x*s,z) for x,z in ring],'steel',.025)
    offset_cap(p,(.075,0,0),X,Y,[(-.032,-.096),(.032,-.096),(.042,-.143),
               (.022,-.239),(0,-.26),(-.022,-.239),(-.042,-.143)],'iron',.026)
    for z in [-.14,-.206]:rivet(p,(.031,.063*s,z),Y*s)
    for z in [-.280,-.301]:
        section(p,[(z+.008,0,.049,.046),(z,0,.052,.05),(z-.008,0,.049,.046)],'rubber',8)
    p.finish(parent,mat,0)

def boot(heel,toe,mat,s):
    p=Parts()
    # The heel and instep share a pivot at the ankle.
    section(p,[(.082,-.002,.051,.05),(.068,-.002,.060,.057),
               (.022,-.010,.063,.058),(-.022,-.008,.069,.062),
               (-.046,0,.078,.064),(-.067,0,.078,.065)],'rubber')
    section(p,[(.076,-.004,.055,.055),(.066,-.004,.063,.06),
               (.042,-.005,.060,.060)],'steel',8)
    p.box((0,0,-.067),(.156,.129,.019),'steel',.012)
    p.box((-.025,0,-.078),(.10,.123,.016),'rubber')
    p.box((.060,0,-.077),(.038,.126,.018),'rubber')
    offset_cap(p,(0,.062*s,0),s*Y,-s*X,[(-s*x,z) for x,z in [
               (-.069,.022),(-.018,.043),(.043,.014),(.075,-.05),(-.069,-.053)]],
               'iron',.024)
    p.box((.048,0,-.022),(.062,.113,.040),'iron',.008)
    p.box((.056,0,-.003),(.033,.10,.022),'steel')
    rivet(p,(0,s*.063,.012),s*Y)
    p.finish(heel,mat,0)
    p=Parts()
    # The toe's origin is the tread flex line, on the ground for a flat stance.
    for a,b in ((.001,.028),(.032,.061),(.066,.097)):
        p.box(((a+b)*.5,0,.008),(b-a,.129-(.010 if b>.08 else 0),.016),'rubber')
    p.box((.044,0,.022),(.108,.135,.018),'steel',.013)
    outline=[(-.003,-.060),(.071,-.062),(.094,-.047),(.101,-.026),
             (.101,.027),(.094,.047),(.071,.062),(-.003,.060)]
    p.solid([[(.019+(x-.019)*w,y*w,z) for x,y in outline]
             for w,z in [(1,.030),(.984,.05),(.79,.076)]],'iron')
    p.box((.006,0,.073),(.036,.106,.015),'rubber')
    p.box((.008,0,.079),(.018,.090,.010),'steel')
    p.finish(toe,mat,0)

def ik(hip,foot,s,forward,splay):
    """Two-sphere solution. Rotate the bend outwards rather than through the ground."""
    d=foot-hip
    axis=d.normalized()
    reach=clamp(d.length,.026,THIGH+CALF-.00005)
    along=(THIGH**2-CALF**2+reach**2)/(2*reach)
    radius=sqrt(max(0.,THIGH**2-along**2))
    mid=hip+axis*along
    out=Z.cross(forward)*s
    pole=forward+out*splay-Z*.16
    bend=(pole-axis*pole.dot(axis)).normalized()
    down=(-Z+axis*axis.z).normalized()
    across=axis.cross(down)
    if across.dot(out)<0:across=-across
    ca=clamp((mid.z-.096)/max(.00001,radius*abs(down.z)),-1,1)
    if bend.dot(down)>ca:
        bend=ca*down+sqrt(max(0.,1-ca*ca))*across
    return mid+radius*bend

def leg_frame(up,lateral):
    z=up.normalized()
    x=lateral.cross(z).normalized()
    return Matrix((x,z.cross(x),z)).transposed().to_quaternion()

class Lower:
    def __init__(self,fit,mat):
        self.fit=fit
        def add(key):
            node=link(key)
            fit.bones[key]=node
            return node
        self.pelvis=add('C0 Pelvis')
        hips(self.pelvis,mat)
        self.pairs={}
        for s,side in ((-1,'R'),(1,'L')):
            self.pairs[s]=parts=tuple(add(tag+'.'+side) for tag in
                    ('C1 Thigh','C2 Knee','C2 Shin','C3 Heel','C3 Toe'))
            thigh(parts[0],mat,s)
            knee(parts[1],mat)
            shin(parts[2],mat,s)
            boot(parts[3],parts[4],mat,s)

    def pose(self,t,walk=0.,phase=0.):
        chest=self.fit.chest
        orientation=chest.rotation_quaternion.copy()
        belt=chest.location+orientation@V((0,0,-.442))
        # The pelvis follows the belt cut, but absorbs most of the torso twist.
        spine=orientation@Z
        fall=1-smooth(.10,.45,belt.z)
        pitch=degrees(atan2(sqrt(spine.x**2+spine.y**2),spine.z))
        yaw=degrees(atan2(-(orientation@Y).x,(orientation@Y).y))
        pelvis_yaw=lerp(.50*yaw,-9+.36*(yaw+23),fall)
        pelvis_yaw=lerp(pelvis_yaw,6*cos(2*pi*phase),walk)
        pelvic_q=rot(Z,pelvis_yaw)@rot(Y,lerp(pitch*.54,88,fall))
        center=belt+pelvic_q@V((0,0,-.094))
        center.z=max(.104,center.z)
        joint(self.pelvis,center,pelvic_q)
        forward=rot(Z,pelvis_yaw)@X
        left=Z.cross(forward)
        for s,(upper,guard,lower,heel,toe) in self.pairs.items():
            hip=center+pelvic_q@V((0,.088*s,-.006))
            # Anatomical right knee comes down first. On recovery the right
            # foot comes under the body while the other knee stays on the floor.
            front=(s==1 and t<6.) or (s==-1 and t>=6.)
            if front:
                stretch=smooth(2.95,3.89,t) if t<6 else 1-smooth(8.12,8.93,t)
            else:
                stretch=smooth(1.98,3.72,t) if t<6 else 1-smooth(8.56,9.87,t)
            crouch=1-smooth(.32,.76,hip.z)
            lift=sin(pi*stretch)
            toeout=lerp(s*7.,s*15.,stretch)
            roll=clamp(1.9*stretch)
            heel_pitch=lerp(0,72,roll)
            toe_pitch=lerp(0,52,smooth(.32,1.,stretch))
            # After extension, the soles settle into a splayed stance. Wall-clock
            # changes in sighting angle do not rotate both trailing legs as a unit.
            home=V((-.325+s*.073,.025+s*.149,0))
            front_target=V((-.266,.143+s*.202,0))
            foot=home.lerp(front_target,crouch if front else 0.)
            rear=V((-1.214,.252+s*.227,0))
            foot=foot.lerp(rear,stretch)
            foot.y+=s*.095*lift
            # Stagger toe-off: as the lead leg draws back the other foot stays down.
            extra=.044*lift**2 if front else 0.
            if walk>0.:
                p=(phase+(.5 if s>0 else 0))%1.
                airborne=clamp((p-.32)/.68)
                if p<.32:
                    dx=.352-2.2*p
                else:
                    dx=lerp(-.352,.352,smooth(0,1,airborne))-.062*sin(2*pi*airborne)
                foot=foot.lerp(V((-.323+dx,.027+s*(.108+.022*sin(pi*airborne)),0)),walk)
                heel_pitch=lerp(heel_pitch,-8*(1-smooth(0,.08,p))+
                      47*(smooth(.22,.49,p)-smooth(.49,.89,p))-8*smooth(.82,1,p),walk)
                toe_pitch=lerp(toe_pitch,-8*(1-smooth(0,.08,p))+
                      25*(smooth(.32,.54,p)-smooth(.54,.84,p))-8*smooth(.82,1,p),walk)
                extra=lerp(extra,.141*sin(pi*airborne)**1.35,walk)
                toeout=lerp(toeout,3*s,walk)
            hq=rot(Z,toeout)@rot(Y,heel_pitch)
            tq=rot(Z,toeout)@rot(Y,toe_pitch)
            ball=hq@V((BALL,0,-SOLE))
            height=max(-(hq@V((-.076,0,-SOLE))).z,-ball.z,
                       -ball.z-(tq@V((.097,0,0))).z)
            foot.z=height+extra
            # A high hip shortens the arc rather than lengthening the leg.
            max_span=sqrt(max(.00001,(THIGH+CALF-.0002)**2-(foot.z-hip.z)**2))
            flat=V((foot.x-hip.x,foot.y-hip.y,0.))
            if flat.length>max_span:foot=hip+flat.normalized()*max_span+Z*(foot.z-hip.z)
            k=ik(hip,foot,s,forward,.18+.57*lift+.13*crouch)
            uq=leg_frame(hip-k,left)
            lq=leg_frame(k-foot,left)
            kq=uq.slerp(lq,.50)
            joint(upper,hip,uq)
            joint(lower,k,lq)
            joint(guard,k,kq)
            joint(heel,foot,hq)
            joint(toe,foot+ball,tq)
