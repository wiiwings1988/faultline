"""S01-D. A curved shield and a separate two-pin bridge. Only the bridge
sets the distance to the cuff. No wedge-shaped extrusion behind the rim.
"""
import numpy as np
from sculpt import xyz, unit, surface, plate, stud, tube
from forearm import Y, Z, PINS, BACK, SEAT, socket, panel

PART='L3'
HEIGHT=418.
WIDTH=164.
# Distance from the plate centre to the bracket centre measured down the plate.
FIXING=36.
RIM=10.


class Guard:
    def __init__(self,arm):
        self.arm=arm
        self.n=arm.out
        down=Y+.105*Z
        self.v=unit(down-self.n*np.dot(down,self.n))
        self.u=unit(np.cross(self.v,self.n))
        self.centre=arm.base+BACK*self.n-FIXING*self.v

    def point(self,x,y,layer):
        # Sheets and trim share one smooth shallow compound curve. The
        # inner and outer surfaces stay 12 pattern units apart even at the toe.
        x,y=np.broadcast_arrays(np.asarray(x,float),np.asarray(y,float))
        sag=12*(y/(HEIGHT/2))**2+4.2*(x/(WIDTH/2))**2
        return (self.centre+x[...,None]*self.u+y[...,None]*self.v+
                (layer-sag)[...,None]*self.n)

    def perimeter(self,inset,layer):
        a,b=WIDTH/2-inset,HEIGHT/2-inset
        top=a-27+inset*.36; bottom=a-32+inset*.36
        verts=xyz([[-top,-b],[top,-b],[a,-b+34],[a-1,4],[a-7,b-36],
                    [bottom,b],[-bottom,b],[-a+7,b-36],[-a+1,4],[-a,-b+34]])
        points=np.vstack([np.linspace(k,h,12 if abs(k[1]-h[1])<10 else 23,endpoint=False)
                          for k,h in zip(verts,np.roll(verts,-1,axis=0))])
        return self.point(points[:,0],points[:,1],layer)

    def face(self,inset,layer,mat,sign):
        p=self.perimeter(inset,layer)-self.centre
        x,y=p@self.u,p@self.v
        t=np.linspace(1.,0.,24)[:,None]
        surface(PART,mat,self.point(x*t,y*t,layer),out=self.n*sign)

    def case(self):
        profile=[(RIM,-5,'black'),(RIM-1,-6,'bore'),(7,-7,'iron'),(4,-8,'blue'),
                 (1,-7,'steel'),(0,-5,'bright'),(0,7,'iron'),(2,10,'bright'),
                 (4,10,'steel'),(6,10,'steel'),(7,8,'blue'),(8,6,'bore'),
                 (9,6,'bore'),(RIM,7,'blue')]
        for (i,z,_),(j,h,mat) in zip(profile,profile[1:]):
            p=np.array([self.perimeter(i,z),self.perimeter(j,h)])
            radial=p-self.centre
            radial-=np.sum(radial*self.n,axis=-1,keepdims=True)*self.n
            # The normal changes continuously across the bevel, with crisp creases.
            normal=unit(radial)*(h-z)+self.n*(j-i)
            surface(PART,mat,p,out=normal,shade=.93 if mat=='steel' else 1)
        self.face(RIM,-5,'black',-1)
        self.face(RIM,7,'blue',1)
        for y in (-145,134):
            p=self.point(0,y,7)
            normal=unit(self.n+self.v*(24*y/(HEIGHT/2)**2))
            socket(PART,p,normal,11)
        # A rolled, recessed longitudinal rib between the two face fixings.
        a=np.linspace(0,np.pi,28)
        def ridge(r,layer):
            coords=np.vstack([np.c_[r*np.cos(a),99+r*np.sin(a)],
                 np.c_[-r+np.zeros(40),np.linspace(99,-111,42)[1:-1]],
                 np.c_[-r*np.cos(a),-111-r*np.sin(a)],
                 np.c_[r+np.zeros(40),np.linspace(-111,99,42)[1:-1]]])
            return self.point(coords[:,0],coords[:,1],layer)
        for r1,z1,r2,z2,mat in [(10,6,9,8,'navy'),(9,8,7,10,'blue'),
                                  (7,10,5,8,'iron'),(5,8,.05,8,'navy')]:
            surface(PART,mat,[ridge(r1,z1),ridge(r2,z2)],out=self.n)
        for s in (-1,1):
            for y in (-165,152):
                p=self.point(s*(77 if y<0 else 72),y,10)
                stud(PART,'iron',p-self.n*2,self.n,2.8,2.2,sides=12)
                stud(PART,'bore',p,self.n,1.5,.38,sides=6)

    def receiver(self):
        # The outer fasteners above are trim. The actual rear interface is
        # keyed to the forearm axis, distinct from the shield's long axis.
        a=self.arm
        u,v,n=a.cross,a.axis,a.out
        def base(z):return a.base+z*n
        panel(PART,'iron',base(BACK-9),u,v,-n,74,120,17,7,2.9)
        panel(PART,'rubber',base(BACK-11),u,v,-n,68,114,15,3,1.2)
        panel(PART,'steel',base(SEAT+5),u,v,-n,61,105,13,3,1.2,shade=.74)
        for d in PINS:
            p=base(SEAT+5)+d*v
            stud(PART,'iron',p+n*2,-n,16,2.2,sides=40)
            stud(PART,'bore',p,-n,11,.56,sides=32)
            stud(PART,'steel',p-n*.4,-n,8,.67,sides=24)
            stud(PART,'black',p-n*.95,-n,5.8,.43,sides=6)
        for s in (-1,1):
            for y in PINS:
                p=base(BACK-10)+s*34*u+v*y
                panel(PART,'iron',p,u,v,-n,12,19,3,7,1)
                stud(PART,'bright',p,-n,3,1.3,sides=8)

    def build(self):
        self.case()
        self.receiver()
