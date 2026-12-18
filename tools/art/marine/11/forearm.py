"""S01-E. Draw one fixed chain per arm and place both gloves on the gun.
Coordinates are in 1/500 metre, anatomical left is positive X.
"""
import numpy as np
from sculpt import surface, sweep, tube, plate, stud, ellipsoid, spow, xyz, unit

X,Y,Z=np.eye(3)
HUMERUS,RADIUS=220.,268.
SHOULDER={'L':xyz((942,274,-45)), 'R':xyz((312,274,118))}
WRIST={'L':xyz((935,611,288)), 'R':xyz((286,607,451))}
CENTRE=118.
PITCH=58.
PAD=89.
SEAT=114.
BACK=131.
PINS=(-PITCH/2,PITCH/2)


def elbow(side):
    """Sphere intersection with an outward elbow pole. Neither link stretches."""
    a,b=SHOULDER[side],WRIST[side]
    d=np.linalg.norm(b-a)
    if not abs(HUMERUS-RADIUS)<d<HUMERUS+RADIUS:
        raise ValueError('Move the weapon back inside the reach of both hands')
    axis=unit(b-a)
    t=(HUMERUS**2-RADIUS**2+d**2)/(2*d)
    guide=(1 if side=='L' else -1)*X+.165*Y-.08*Z
    pole=unit(guide-axis*np.dot(axis,guide))
    return a+axis*t+pole*np.sqrt(HUMERUS**2-t*t)


class Arm:
    def __init__(self,side):
        self.side=side
        self.top=SHOULDER[side]
        self.pivot=elbow(side)
        self.end=WRIST[side]
        self.axis=unit(self.end-self.pivot)
        x=X if side=='L' else -X
        self.out=unit(x-self.axis*np.dot(self.axis,x))
        self.cross=unit(np.cross(self.axis,self.out))
        self.base=self.pivot+self.axis*CENTRE
        self.part='L1' if side=='L' else 'R1'

    def ring(self,t,r,power=.82,n=56,skew=0):
        a=np.arange(n)*2*np.pi/n
        return (self.pivot+np.outer(t+skew*np.cos(a),self.axis)
                +np.outer(spow(np.cos(a),power)*r,self.out)
                +np.outer(spow(np.sin(a),power)*r*.978,self.cross))

    def sleeve(self,material,profile,power=.82,shade=1):
        rings=[self.ring(t,r,power,skew=k) for t,r,k in profile]
        sweep(self.part,material,rings,shade=shade)

    def build(self):
        # Inner seals are separate from the flared plates at both joints.
        self.sleeve('rubber',[(0,62,0),(12,73,0),(71,67,0),(168,63,0),(236,54,0),(268,48,0)],.92)
        self.sleeve('black',[(7,72,0),(13,81,0),(20,84,0),(37,82,1),(44,77,2)])
        self.sleeve('bright',[(17,82,0),(19,85,0),(22,85,0),(23,81,0)],shade=.84)
        self.sleeve('steel',[(27,79,1),(32,88,3),(40,89,4),(77,82,3),(83,78,4),(84,73,4)],.72,.91)
        self.sleeve('iron',[(80,75,5),(86,79,5),(92,77,4),(99,71,1)])
        self.sleeve('steel',[(91,76,3),(97,81,4),(122,78,2),(174,69,-4),(185,65,-3)],.73)
        self.sleeve('iron',[(176,65,-2),(184,70,-3),(197,67,-2),(200,61,0)])
        self.sleeve('black',[(195,59,0),(199,64,0),(213,61,0),(215,56,0)])
        self.sleeve('bright',[(198,62,0),(200,65,0),(203,65,0),(204,61,0)],shade=.79)
        self.sleeve('steel',[(211,58,0),(214,67,2),(220,71,3),(250,70,7),(255,68,7),(258,58,6)],.71,.83)
        self.sleeve('black',[(251,57,0),(258,61,0),(261,61,0),(267,52,0)])
        # Four sloped armoured leaves taper towards the wrist. Each has a
        # machined shoulder return, fine perimeter lip and captive fasteners.
        for i in range(4):
            if self.side=='L' and i==0:continue
            angle=i*np.pi/2
            normal=np.cos(angle)*self.out+np.sin(angle)*self.cross
            def leaf(t,r,w):
                a=angle+np.linspace(-w,w,18)
                k=np.linspace(-1,1,18)
                return (self.pivot+np.outer(t+np.abs(k)**6*(9 if t<116 else -6),self.axis)
                         +np.outer(spow(np.cos(a),.78)*r,self.out)
                         +np.outer(spow(np.sin(a),.78)*r*.978,self.cross))
            a=[leaf(*row) for row in [(41,79,.44),(45,91,.45),(50,92,.40),
                (83,86,.40),(91,84,.57),(99,84,.58),(170,72,.49),(177,70,.5),(181,65,.5)]]
            surface(self.part,'steel',a,wrap=False,out=normal,shade=[.63,.96,.93,.84,.68,.93,.80,.92,.67])
            a=xyz(a)
            for edge in (a[:,0],a[:,-1]):
                surface(self.part,'iron',[edge,edge-12*normal],wrap=False,out=normal+.2*self.axis)
            for row in (2,6):
                p=a[row,9]
                stud(self.part,'iron',p-normal*1.2,normal,5.2,3,sides=12)
                stud(self.part,'black',p+normal*1.5,normal,2.5,1,sides=6)
        if self.side=='L':self.installation_flat()

    def installation_flat(self):
        # Both holes belong to the same keyed hard plate. Neither reaches
        # the black wrist ring or has to pass through the hinge.
        base=self.base
        normal=self.out
        panel('L1','iron',base+self.out*(PAD-6),self.cross,self.axis,normal,78,126,17,20,3)
        panel('L1','steel',base+self.out*PAD,self.cross,self.axis,normal,69,114,13,16,3)
        for offset in PINS:
            p=base+self.axis*offset
            socket('L1',p+normal*PAD,normal,16)

    def upper_arm(self):
        label='UpperArm'+self.side
        axis=unit(self.pivot-self.top)
        for finish,stations in [
            ('rubber',[(0,87),(82,98),(167,76),(212,62)]),
            ('iron',[(35,89),(52,102),(129,98),(152,88),(181,73)]),
            ('steel',[(112,95),(120,101),(129,101),(136,95)]),
            ('black',[(156,81),(161,87),(173,87),(177,80)])]:
            tube(label,finish,[self.top+axis*k for k,r in stations],[r for k,r in stations],sides=52)
        ellipsoid(label,'iron',self.pivot,[72,72,72])
        for start,finish,r,h in [(48,'black',45,15),(59,'steel',43,15),(69,'iron',32,9),(76,'steel',19,4)]:
            stud(label,finish,self.pivot+start*self.out,self.out,r,h,sides=36,bevel=2.6)


def panel(part,mat,front,u,v,n,w,h,clip,depth,bevel,shade=1):
    a,b=w/2,h/2
    xy=[(-a+clip,-b),(a-clip,-b),(a,-b+clip),(a,b-clip),
        (a-clip,b),(-a+clip,b),(-a,b-clip),(-a,-b+clip)]
    plate(part,mat,[front+u*x+v*y for x,y in xy],n*depth,bevel,shade=shade)


def socket(name,p,n,r):
    for shift,mat,k,depth,sides in [(-2,'bore',1.,3,40),(1,'bright',.84,2,32),
              (2.7,'iron',.68,1.1,26),(3.8,'bore',.47,.55,6)]:
        stud(name,mat,p+n*shift,n,r*k,depth,sides=sides,bevel=.5)


def bracket(arm):
    n,v,u=arm.out,arm.axis,arm.cross
    base=arm.base
    panel('L2','black',base+n*(PAD+9),u,v,n,52,102,10,5,2)
    panel('L2','iron',base+n*(SEAT-3),u,v,n,44,94,7,14,2)
    panel('L2','steel',base+n*SEAT,u,v,n,50,100,10,6,1.6)
    for t in PINS:
        axis=base+t*v
        stud('L2','steel',axis+n*(PAD+3.8),n,14.5,8,sides=32,bevel=1)
        stud('L2','iron',axis+n*SEAT,n,13.8,5,sides=32,bevel=1)
        for sign in (-1,1):
            m=sign*u
            stud('L2','black',axis+n*(PAD+16)+m*20,m,7,4,sides=16)
            stud('L2','bright',axis+n*(PAD+16)+m*23,m,4.8,2,sides=6)
    panel('L2','navy',base+n*(PAD+17)+u*21,n,v,u,14,30,3,4,1)
