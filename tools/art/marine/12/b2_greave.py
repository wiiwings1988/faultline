"""B2 greaves. Original folded plates in the B knee frame, dimensions in mm.

The five measured stations come from the section drawing. The outline at
the knee and the overlapping toe return are free design. The two sides use
their own measurements; the positive local lateral is always outboard.
"""
import numpy as np

from lower import cut_box, lug
from sculpt import mesh, stud, surface, sweep, unit, xyz

# Distance from knee / outboard / inboard / posterior / anterior.
# Only scalar design dimensions enter the sculpt, never reference faces.
CONTROL = {
    'R': [(20,216.61,193.83,268.19,162.19),
          (40,242.35,200.88,300.34,158.97),
          (50,233.07,204.40,286.11,167.44),
          (60,208.97,178.33,271.89,179.69),
          (70,184.87,148.28,218.20,273.97)],
    'L': [(20,222.53,187.90,257.95,162.41),
          (40,247.97,195.24,300.18,159.16),
          (50,238.85,198.92,285.92,167.61),
          (60,214.60,172.70,271.67,180.27),
          (70,190.35,142.80,218.10,272.19)]
}


class Casting:
    def __init__(self,bone):
        self.b=bone
        self.part=bone.name
        p=[(pct*bone.length/100,*dims) for pct,*dims in CONTROL[self.part[-1]]]
        # The tallest edge is nested under the existing patella. The frontal
        # return continues downwards over the boot but leaves its hinge open.
        self.rows=xyz([
            (18,132,126,131,112),(30,166,155,163,138),
            (39,178,164,180,147),(65,194,177,216,152),
            (87,203,184,246,157),p[0],
            (150,231,199,280,159),(190,241,201,296,158),
            p[1],p[2],p[3],
            (374,202,167,260,207),(388,197,158,247,234),
            (405,191,150,232,262),p[4],
            (431,180,150,205,273),(441,178,151,197,271),
            (454,175,153,186,259),(466,172,154,178,221),
            (480,157,146,168,166),(490,145,137,158,138),
            (499,133,128,141,121)
        ])

    def dims(self,t):
        axis=self.rows[:,0]
        return [np.interp(t,axis,col) for col in self.rows.T[1:]]

    def rim(self,t,uv,relief=0):
        o,i,r,f=self.dims(t)
        u,z=xyz(uv).T
        # Leave a socket below each cheek plate. Across the front ankle,
        # carry the long lip only down the centre, tapering into the flanks.
        seat=np.interp(t,[40,115,238,315,385,442,458],[0,19,26,24,9,3,0])
        x=(o-i)/2+u*((o+i)/2+relief-seat*np.abs(u)**3)
        toe=np.interp(t,[357,416,442,490],[0,68,57,0])
        depth=(f-r)/2+z*((f+r)/2+relief)-toe*u**2*np.maximum(0,z)
        return self.b.at(x,t,depth)

    def panels(self):
        # Each profile is a cross section in its own right. The front
        # face has a broad central plane. The side rails fold back to a
        # separate radiator housing, all fitted inside the outer measures.
        face=[(-.65,.734),(-.60,.855),(-.48,.947),(-.28,.99),
              (0,1),(.28,.99),(.48,.947),(.60,.855),(.65,.734)]
        back=[(.65,-.704),(.58,-.88),(.46,-.972),(.26,-1),
              (-.26,-1),(-.46,-.972),(-.58,-.88),(-.65,-.704)]
        side=[(.675,.712),(.84,.52),(.923,.392),(.96,.305),
              (.959,.108),(.958,-.171),(.952,-.403),(.804,-.60),(.67,-.684)]
        other=[(-u,z) for u,z in reversed(side)]
        sections=[face,side,back,other]
        liner=np.vstack(sections)
        b=self.b
        # Underlap closes both bevel returns and the longitudinal joints.
        sweep(self.part,'iron',[self.rim(t,liner,-15) for t in self.rows[:,0]],shade=.75)
        for index,shape in enumerate(sections):
            shape=xyz(shape)
            lateral=shape[:,0,None]*b.out+shape[:,1,None]*b.front
            rings=np.array([self.rim(t,shape) for t in self.rows[:,0]])
            # Break a hard normal only at a fold. This preserves long,
            # readable highlights on the centre plate when viewed at 1x.
            seams=([0,2,4,6,8],[0,2,3,6,8],[0,2,5,7],[0,2,5,6,8])[index]
            for start,end in zip(seams,seams[1:]):
                span=slice(start,end+1)
                for a,d,mat,shade in [(0,1,'iron',.74),(1,2,'steel',1.02),
                                      (2,10,'armor',.84 if index%2 else 1.),
                                      (10,11,'iron',.9),(11,12,'steel',.95),
                                      (12,16,'armor',.94),(16,17,'steel',1),
                                      (17,19,'iron',.91),(19,21,'rubber',.8)]:
                    surface(self.part,mat,rings[a:d+1,span],out=lateral[span],
                            wrap=False,shade=shade)
            for j in [0,-1]:
                pts=rings[:,j]
                inward=unit(lateral[j])
                surface(self.part,'steel',[pts-18*inward,pts],wrap=False,
                        out=lateral[j]-lateral[1 if j==0 else -2],flat=True,shade=.82)
            for j,s in [(0,-1),(-1,1)]:
                surface(self.part,'iron',[rings[j],self.rim(self.rows[j,0],shape,-18)],
                        wrap=False,out=s*b.down,flat=True)

    def flank(self,sign):
        # The brow of the outboard cheek follows the taper, including its
        # cut-back beside the foot. Its recorded maximum is at the rail.
        b=self.b
        n=b.out*sign
        def point(t,z,depth=0.):
            o,i,r,f=self.dims(t)
            return b.at(sign*((o if sign==1 else i)+depth),t,z)
        profile=[(52,-46,31),(65,-58,47),(87,-52,79),
                 (self.rows[5,0],-37,109),(150,-39,122),(190,-53,128),
                 (self.rows[8,0],-65,133),(self.rows[9,0],-64,122),
                 (326,-56,92),(self.rows[10,0],-43,71),
                 (398,8,88),(self.rows[14,0],32,72),(437,44,54),(451,43,23)]
        edge=[(-1,-53),(-.90,-24),(-.77,-13),(-.68,-12),(-.34,0),
              (.22,0),(.61,-5),(.68,-13),(.89,-19),(1,-56)]
        rows=np.array([[point(t,z+w*u,d) for u,d in edge] for t,z,w in profile])
        for i in range(len(edge)-1):
            section=rows[:,i:i+2]
            mat='iron' if i in (0,8) else 'steel' if i in (1,6) else 'armor'
            surface(self.part,mat,section,out=n,wrap=False,
                    shade=.77 if i in (2,5,7) else .94)
        for j,dir_ in ((0,-b.front),(-1,b.front)):
            p=rows[:,j]
            surface(self.part,'iron',[p,p-32*n],out=dir_,wrap=False,shade=.75)
        for j,d in ((0,-b.down),(-1,b.down)):
            p=rows[j]
            surface(self.part,'iron',[p,p-34*n],out=d,wrap=False)
        # Recessed bearing set in a bevelled forward cheek. Keep the outer
        # rim within its local envelope, away from the inner knee crossing.
        c=point(171,13,-9)
        normal=unit(n-.19*b.down+.26*b.front)
        for mat,r,z,h in [('iron',42,-21,26),('steel',37,5,6),('black',28,11,3),('armor',20,14,5)]:
            stud(self.part,mat,c+normal*z,normal,r,h,sides=18,bevel=2)
        lug(self.part,c+normal*19,normal,9)
        for t,z in ((217,-85),(270,-64),(332,-52),(429,38)):
            lug(self.part,point(t,z,-2),n,6.4)

    def slot(self,t,w,h,front,louvres=False):
        # Locate on a tangent of the actual casting. The back grille has
        # three separate horizontal vanes, the two lower slots are narrow.
        b=self.b
        k=3 if front else 2
        sign=1 if front else -1
        o,i,r,f=self.dims(t)
        slope=(self.dims(t+1)[k]-self.dims(t-1)[k])/2
        normal=unit(sign*b.front-slope*b.down)
        along=unit(b.down+slope*sign*b.front)
        c=b.at((o-i)/2,t,f if front else -r)
        cut_box(self.part,'iron',c+normal*3,b.out,along,normal,w+14,h+14,9,19,4)
        cut_box(self.part,'steel',c+normal*6,b.out,along,normal,w+6,h+6,7,9,3)
        cut_box(self.part,'bore',c+normal*7,b.out,along,normal,w,h,5,5,1)
        for d in ([-16,0,16] if louvres else [h*.22]):
            cut_box(self.part,'brass' if louvres else 'iron',c+along*d+normal*9,
                    b.out,along,normal,w-13,6 if louvres else 4,1,5,1,.8)
        for s in [-1,1]:
            lug(self.part,c+b.out*s*(w*.5+13),normal,6.2)

    def details(self):
        self.slot(157,174,62,False,True)
        self.slot(382,113,26,False)
        self.slot(327,105,24,True)
        for t in (143,266,429):
            o,i,r,f=self.dims(t)
            for sign in (-1,1):
                s=(o-i)/2+sign*(o+i)*.177
                slope=(self.dims(t+1)[3]-self.dims(t-1)[3])/2
                n=unit(self.b.front-slope*self.b.down)
                lug(self.part,self.b.at(s,t,f-3),n,5.5)


def greave(b):
    # Keep the original knee cap, bellows, ankle pivot and blue boot intact.
    b.core('iron',[(-13,127,127),(80,155,151),(221,149,154),(364,132,134),
                   (456,128,132),(519,127,131),(b.length,111,119)],power=.82)
    b.folds(477,b.length-11,5,119)
    shell=Casting(b)
    shell.panels()
    for sign in (-1,1):
        shell.flank(sign)
    shell.details()
