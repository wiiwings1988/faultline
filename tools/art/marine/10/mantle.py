"""Bell castings, cheek plates, wrist seals and riot shield.
All grooves, spacers and lips follow the actual cast hulls on both sides.
"""
import numpy as np
from scipy.interpolate import CubicSpline
from sculpt import surface, sweep, tube, plate, stud, ellipsoid, spow, xyz, unit

tau=2*np.pi
Y=xyz([0,1,0])


class Casting:
    """A closed, swept cross-section with separately profiled crown and return."""
    def __init__(self,name,center,outline,rise,reverse,tilt):
        self.name=name
        self.c=xyz(center)
        ray=xyz(outline)-self.c[:2]
        a=np.arctan2(ray[:,1],ray[:,0])
        idx=np.argsort(a)
        a=a[idx]
        r=np.linalg.norm(ray[idx],axis=1)
        self.radius=CubicSpline(np.r_[a,a[0]+tau],np.r_[r,r[0]],bc_type='periodic')
        self.rise=rise
        self.reverse=reverse
        self.tilt=xyz(tilt)
        self.cast()

    def project(self,xy,addition=0,sign=1):
        xy=xyz(xy)
        d=xy-self.c[:2]
        angle=np.arctan2(d[...,1],d[...,0])
        r=np.linalg.norm(d,axis=-1)/self.radius(angle)
        profile=self.rise if sign>0 else -self.reverse
        z=self.c[2]+profile*np.sqrt(np.maximum(.0001,1-r**2.35))+d@self.tilt+addition
        return np.concatenate([xy,z[...,None]],axis=-1)

    def cast(self):
        a=np.arange(204)*tau/204
        edge=np.stack((np.cos(a),np.sin(a)),axis=-1)*self.radius(a)[:,None]
        lat=np.linspace(-np.pi/2+.00001,np.pi/2-.00001,92)
        d=(np.cos(lat)**(2/2.35))[:,None,None]*edge[None,:,:]
        z=np.where(lat>0,self.rise,self.reverse)*np.sin(lat)
        delta=np.concatenate([d,(z[:,None]+d@self.tilt)[...,None]],axis=-1)
        # A deep cobalt glaze on the descending apron, brighter across the ridge.
        gain=.66+.245*np.tanh((4-d[...,1])/83)+.07*np.cos(a*3)[None,:]**2
        surface(self.name,'blue',self.c+delta,out=delta,shade=gain)

    def seam(self,xy,width=2.1,sign=1):
        line=CubicSpline(np.arange(len(xy)),xy,bc_type='natural')(np.linspace(0,len(xy)-1,len(xy)*10))
        center=self.project(line,.12*sign,sign)
        tube(self.name,'bore',center,width,sides=9)
        along=unit(np.gradient(line,axis=0))
        glint=self.project(line+np.c_[along[:,1],-along[:,0]]*(width+.42),.25*sign,sign)
        tube(self.name,'steel',glint,.63,sides=7,shade=.88)

    def shoe(self,outline,hardware):
        # Perimeter to central crown are all points on a common mould.
        a=xyz(outline)
        c=a.mean(axis=0)
        def ring(scale,lift):
            return self.project(c+(a-c)*scale,lift)
        sweep(self.name,'black',[ring(1.045,-6),ring(1.046,4),ring(1.008,8)],flat=True)
        sweep(self.name,'iron',[ring(1.002,6),ring(1,14)],flat=True)
        surface(self.name,'bright',[ring(1,14),ring(.95,18)],out=[0,0,1],flat=True)
        layers=[ring(s,18.5) for s in np.linspace(.95,.00005,12)]
        surface(self.name,'ivory',layers,out=[0,0,1])
        for x,y,r in hardware:
            p=self.project([x,y],18.5)
            a=self.project([x+1,y])-self.project([x-1,y])
            b=self.project([x,y+1])-self.project([x,y-1])
            n=unit(np.cross(a,b))
            stud(self.name,'black',p-n*2,n,r,3,sides=24)
            stud(self.name,'steel',p+n,n,r*.83,2.2,sides=16)
            stud(self.name,'iron',p+n*2.8,n,r*.67,1.6,sides=6)
            if r>8:
                stud(self.name,'bright',p+n*4,n,r*.46,1.5,sides=6)
                stud(self.name,'black',p+n*5,n,2,1,sides=6)

    def apron(self,xy,scales):
        # Roll silver around the bottom, across the silhouette and onto the back.
        path=CubicSpline(np.arange(len(xy)),xy,bc_type='natural')(np.linspace(0,len(xy)-1,98))
        ray=path-self.c[:2]
        angle=np.arctan2(ray[:,1],ray[:,0])
        edge=unit(ray)*self.radius(angle)[:,None]
        def arc(scale,z,sign):
            uv=self.c[:2]+edge*scale
            return self.project(uv,z*sign,sign)
        for a,b,mat in zip(scales,scales[1:],['bore','steel','bright','steel','iron','steel','navy','iron']):
            p=np.stack([arc(*a),arc(*b)])
            surface(self.name,mat,p,wrap=False,out=p-self.c,shade=.94)


def shoulders():
    near=Casting('PauldronR',[330,225,111],[
        (151,311),(155,282),(169,239),(194,193),(233,144),(283,111),
        (335,94),(386,90),(422,95),(452,127),(481,182),(490,233),
        (484,272),(466,304),(435,323),(399,329),(365,337),(327,357),
        (299,367),(246,350),(199,341),(168,327)],165,135,[-.22,.018])
    near.seam([(159,270),(193,281),(233,291),(250,302),(278,329),(302,356)])
    near.seam([(235,292),(251,258),(268,222),(297,196),(340,176),(389,154),
               (430,145),(447,140),(444,119)])
    near.seam([(303,105),(340,111),(373,134),(393,161),(409,198),(426,241),
               (437,276),(422,306),(409,319)])
    near.seam([(405,203),(432,198),(466,191),(481,213)],2.8)
    near.seam([(309,346),(346,327),(383,312),(420,310),(445,292),(477,250)],3)
    near.seam([(182,245),(235,262),(296,301),(362,320)],2.2,-1)
    near.seam([(338,100),(383,151),(394,235),(414,308)],2.1,-1)
    # Shoulder edge turns into the back instead of ending in a flat tab.
    near.apron([(154,286),(153,308),(178,331),(216,342),(262,354),(294,362),(337,352),(385,336)],
        [(.979,1,1),(.987,3,1),(.996,5,1),(.999,7,-1),(.852,8,-1),(.842,7,-1),
         (.835,6,-1),(.827,3,-1),(.82,0,-1)])
    near.shoe([(268,194),(280,173),(373,146),(389,153),(396,184),(385,195),(294,219),(276,212)],
              [(365,174,13),(287,185,4.3),(297,208,3.8)])
    near.shoe([(297,266),(309,249),(390,219),(410,226),(418,253),(407,268),(322,297),(305,290)],
              [(386,249,13.8),(317,259,4.3),(326,282,3.6)])
    # Steel ring rolls around the corner, with a pointed end on the arm side.
    flange=xyz([[159,272,205,151,312,192],[171,280,225,171,327,218],
                [207,289,249,204,337,247],[242,300,268,240,344,267],
                [269,324,280,269,351,281],[298,354,273,302,361,275]])
    curve=CubicSpline(np.arange(6),flange,bc_type='natural')(np.linspace(0,5,48))
    def hem(t,lift):
        points=(1-t)*curve[:,:3]+t*curve[:,3:]
        z=near.project(points[:,:2])[:,2]
        points[:,2]=np.maximum(points[:,2],z+9)+lift
        if lift<0:
            points[:,:2]+=(near.c[:2]-points[:,:2])*(min(-lift,80)*.0021)
        return points
    for u,v,metal,gain in [((0,-36),(0,0),'black',.9),((0,0),(.068,3),'bright',1.1),
                           ((.068,3),(.915,4),'steel',1.07),((.915,4),(1,0),'iron',.92),
                           ((1,0),(1,-133),'iron',.69)]:
        rows=[hem(*u),hem(*v)]
        if metal=='steel':
            rows=[hem(t,3.7) for t in np.linspace(u[0],v[0],12)]
            rows[0],rows[-1]=hem(*u),hem(*v)
        surface('PauldronR',metal,rows,wrap=False,out=[0,1,1],shade=gain)
    for j in [0,-1]:
        plate('PauldronR','iron',[hem(0,0)[j],hem(1,0)[j],hem(1,-68)[j],hem(0,-45)[j]],[-1.4,0,0])
    for j in [9,30,40]:
        stud('PauldronR','iron',hem(.74,2)[j],[-.25,0,1],3.5,5,sides=12)
    # The far bell retaining band catches a narrow edge of the key light.
    # The far bell is canted forward, so its narrower leading edge is
    # visible over the shielding arm. It has a separate rear casting.
    far=Casting('PauldronL',[732,218,-71],[
        (600,238),(597,200),(624,161),(668,141),(721,136),(764,143),(801,151),
        (839,184),(870,233),(878,271),(869,316),(840,344),(790,326),(752,310),
        (708,307),(666,301),(631,280)],156,155,[-.24,.04])
    far.seam([(694,146),(710,184),(727,209),(739,250),(789,239),(824,255)])
    far.seam([(801,153),(793,196),(813,234),(856,266)])
    far.seam([(667,150),(692,200),(735,256),(809,318)],2.2,-1)
    far.seam([(613,222),(676,243),(769,248),(862,278)],2,-1)
    far.seam([(736,248),(739,202),(757,170),(780,154)],2.5)
    far.seam([(752,183),(791,201),(820,248)],1.9)
    plate('PauldronL','steel',[(786,255,91),(842,270,79),(846,288,83),(810,280,91)],(0,0,38),2.5)
    stud('PauldronL','black',[815,270,91],[0,0,1],4,3)
    far.apron([(731,310),(771,317),(801,332),(844,345),(871,311)],
        [(.74,0,1),(.76,3,1),(.78,6,1),(.82,7,1),(.962,7,1),(.999,5,1),
         (.989,6,-1),(.77,6,-1),(.758,0,-1)])


def sleeve(part,mat,a,b,profile,power=.77,shade=1.0):
    a,b=xyz(a),xyz(b)
    axis=unit(b-a)
    e=unit(np.cross(axis,[0,0,1]))
    f=np.cross(axis,e)
    t=np.arange(36)*tau/36
    rings=[a+(b-a)*u+np.outer(w*spow(np.sin(t),power),e)+np.outer(d*spow(np.cos(t),power),f)
           for u,w,d in profile]
    sweep(part,mat,rings,shade=shade)


def arms():
    for near in [True,False]:
        if near:
            part='BraceR'
            top,elbow,wrist=[319,253,118],[276,409,132],[391,476,335]
        else:
            part='BraceL'
            top,elbow,wrist=[723,231,-105],[741,376,44],[767,518,277]
        ellipsoid(part,'rubber',top,[91,65,87])
        sleeve(part,'black',top,elbow,[(-.04,83,86),(.51,84,85),(.88,86,78),(1.12,47,66)])
        sleeve(part,'iron',top,elbow,[(.27,75,80),(.32,91,89),(.74,84,82),(1,66,69)])
        sleeve(part,'steel',top,elbow,[(.60,79,74),(.63,83,82),(.78,82,80),(.82,71,73)])
        ellipsoid(part,'iron',elbow,[69,66,68])
        sleeve(part,'rubber',elbow,wrist,[(-.15,56,66),(.27,63,63),(.82,60,62),(1.13,44,48)])
        sleeve(part,'iron',elbow,wrist,[(-.23,52,63),(-.13,70,67),(.31,70,68),(.38,65,62),(.87,55,52)])
        for lo,hi,width,mat in [(.31,.36,78,'black'),(.365,.50,76,'steel'),(.505,.56,69,'black'),
                (.56,.74,73,'iron'),(.74,.775,73,'bright'),(.78,.88,72,'steel'),(.88,.92,67,'black'),(.92,1,68,'iron')]:
            sleeve(part,mat,elbow,wrist,[(lo,width-4,width-4),(lo+.014,width,width-1),
                   (hi-.014,width,width-1),(hi,width-4,width-4)],.76)
        if near:
            # Raked, overlapping faces on the dorsal side of the vambrace.
            for m,poly in [
              ('steel',[(208,376,228),(260,346,229),(337,369,243),(288,429,263),(235,409,251)]),
              ('iron',[(214,397,251),(283,433,271),(292,466,267),(245,446,263)]),
              ('bright',[(289,429,264),(339,372,250),(351,385,269),(301,444,283)]),
              ('steel',[(305,449,296),(343,404,309),(374,423,316),(327,477,322)]),
              ('steel',[(339,485,354),(389,425,361),(412,439,369),(358,532,386),(343,522,379)])]:
                plate(part,m,xyz(poly)+[0,0,34],(0,0,99),4.5,shade=.86)
            plate(part,'steel',[(206,373,262),(226,363,277),(295,350,295),
                (336,370,291),(283,433,310),(239,416,289),(209,391,265)],(-12,0,110),4,shade=.72)
            tube(part,'iron',[(217,393,276),(260,423,305),(285,433,314)],2)
            for x,y,z in [(245,410,296),(381,454,413),(352,492,411)]:
                stud(part,'black',[x,y,z-11],[0,0,1],4,12,sides=8)


def shield():
    part='Aegis'
    # Hinged plate. The back lining and kick-out strip remain visible from
    # the hero angle; the blue outside reads in the opposite three-quarter.
    # Sections form a single slab with a clipped top, steel rim and dark
    # recessed lining. The guard bends twice to return round the left wrist.
    sections=[
      # y, rear X, heel Z, lip X, lip Z, width
      (91, 751, -43, 816, 123, 30),
      (98, 746, -62, 821, 151, 33),
      (114,731, -74, 830, 179, 34),
      (129,732, -79, 838, 190, 35),
      (199,773, -84, 871, 225, 36),
      (212,775, -83, 875, 231, 36),
      (223,783, -80, 874, 231, 35),
      (270,810, -72, 851, 229, 52),
      (283,814, -70, 847, 227, 63),
      (306,811, -67, 846, 226, 65),
      (407,809, -41, 840, 210, 61),
      (452,802, -34, 838, 207, 34),
      (489,805,  37, 844, 156, 21)]
    def outline(station):
        y,x,z,u,w,d=station
        a=xyz([x,y,z]); b=xyz([u,y,w]); over=xyz([d,0,-.22*d])
        sweep=(b-a)
        return [a+over*.08,a+sweep*.05,a+sweep*.14,a+sweep*.86,
                b-sweep*.038,b+over*.11,b+over*.21+[0,0,2],
                b+over*.85+[0,0,2],b+over-sweep*.032,a+over+sweep*.04,
                a+over*.87,a+over*.27]
    # The upper hook clears the crown instead of disappearing through it.
    # Only the two pads on the lower half bear against the loading arm.
    sections=xyz([outline((y,x,max(z, 94-1.1*max(0,y-262)),u,w,d))
                  for y,x,z,u,w,d in sections])
    tint=['iron','iron','black','iron','steel','blue','blue','bright','navy','blue','iron','black']
    for i,mat in enumerate(tint):
        p=sections[:,[i,(i+1)%len(tint)],:]
        surface(part,mat,p,wrap=False,out=p-sections.mean(1,keepdims=True),flat=True)
    for index,sign in [(0,-1),(-1,1)]:
        plate(part,'navy',sections[index],Y*sign*6,1.5)
    for j in [1,4,6,8]:
        tube(part,'steel' if j in (1,8) else 'iron',sections[:,j],1.45,sides=8)
    for j in [5,8]:
        tube(part,'bore',sections[j,[0,1,2,3,4,5,6,7,8]],2.3,sides=10)
    plate(part,'navy',[(876,281,232),(902,246,204),(918,283,197),(908,433,188),(871,458,212)],(12,0,32),4.5)
    plate(part,'steel',[(882,301,235),(913,268,221),(916,286,221),(881,325,232)],(4,0,19),2.6)
    plate(part,'iron',[(886,334,232),(909,308,222),(902,421,213),(881,434,220)],(5,0,21),2)
    for i in [2,4]:
        stud(part,'steel',sections[i,2]+[-2,0,0],[-.87,0,.49],5,3,sides=14)
        stud(part,'bore',sections[i,2]+[-4,0,1],[-.87,0,.49],2.8,2,sides=6)
    for i in range(2):
        y=276+i*76
        stud(part,'iron',[779,y,47],[.98,0,-.18],45,58,sides=32,bevel=5)
        stud(part,'black',[798,y,45],[.98,0,-.18],36,38,sides=32,bevel=2)


def build():
    shoulders()
    arms()
    shield()
