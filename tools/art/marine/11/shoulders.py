"""A pair of swept pauldron castings with separate returns and bolted wear pads."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from sculpt import xyz, surface, stud, unit, mesh, ellipsoid
from crest import crest

# Projected silhouette of the right shoulder. Each section also sets the
# depth of the front and back surfaces, and the taper at the armpit.
stations=xyz([
    # x    ridge y   lower edge   front extent  rear extent
    [141,345,370,29,34],[151,320,381,65,72],[164,280,389,101,110],
    [178,251,394,138,135],[203,203,398,175,165],[235,163,407,196,191],
    [263,138,425,214,199],[298,118,409,224,204],[342,106,389,230,209],
    [379,106,378,224,210],[417,116,374,192,198],[454,129,353,164,172],
    [477,163,332,131,139],[486,209,305,77,96],[490,244,269,45,47]])
curve=PchipInterpolator(stations[:,0],stations[:,1:])


class Bell:
    def __init__(self,s):
        self.part='Mantle_'+('R' if s<0 else 'L')
        self.s=s
        # Recess the supporting shoulder so the cuff and receiver can pass
        # in front of the lower lip when the rifle is carried across the body.
        self.z=112 if s<0 else -44

    def point(self,x,y,z):
        x,y,z=np.broadcast_arrays(x,y,z)
        return np.stack([627+self.s*(627-x),y,z+self.z],-1)

    def skin(self,x,y,offset=0,back=False):
        top,bottom,fore,aft=np.moveaxis(curve(x),-1,0)
        r=np.clip((bottom-y)/(bottom-top),0,1)
        depth=(aft if back else fore)*np.maximum(0,1-r**2.23)**.45
        return self.point(x,y,(-1 if back else 1)*(depth+offset))

    def score(self,start,end,width,back=False,step=3):
        # Follow the paint with a tapered cut and a torn, one-sided burr.
        # A short skip in the bright edge breaks the glint as the suit turns.
        a,b=xyz(start),xyz(end)
        normal=unit((b-a)[::-1]*[1,-1])
        t=np.linspace(0,1,max(6,int(np.ceil(np.linalg.norm(b-a)/step))))[:,None]
        phase=.17*a[0]+.31*b[1]
        flare=np.sin(np.pi*t)**.73*(1.24-.64*t)
        path=a+(b-a)*t+normal*flare*(.49*np.sin(4*t+phase)+.18*np.sin(26*t))
        span=width*flare*(.89+.11*np.cos(15*t+phase)+.12*np.sin(31*t))+.008
        bite=np.clip(.64+.32*np.sin(13*t+phase)+.24*np.cos(27*t),.04,1.)
        def edge(k,z):
            return self.skin(*(path+normal*k*span).T,z,back)
        floor=edge(-.11,.25)
        out=[0,0,-1 if back else 1]
        surface(self.part,'bore',[edge(-.69,.46),floor],out=out,wrap=False)
        surface(self.part,'bright',[floor,edge(-.11+.54*bite,.6)],out=out,wrap=False,
                shade=(.55+.45*bite).T)

    def damage(self):
        # Distinct glancing strikes on each side, clear of the wear pads,
        # raised crest and lower metal return. All coordinates are on Bell.
        if self.s<0:
            front=[((227,269),(189,318),3.4),((224,283),(204,311),1.7),
                   ((420,225),(401,247),1.9)]
            rear=[((281,188),(337,230),3.1),((300,194),(323,210),1.55),
                  ((340,233),(348,238),1.7)]
        else:
            front=[((259,266),(316,313),3.6),((275,270),(305,296),2.1),
                   ((320,316),(332,324),1.5),((416,179),(435,201),1.7)]
            rear=[((231,300),(266,252),2.85),((244,293),(262,269),1.5),
                  ((405,188),(418,166),1.9)]
        for start,end,width in front:
            self.score(start,end,width)
        for start,end,width in rear:
            self.score(start,end,width,back=True)

    def shell(self):
        x=np.unique(np.r_[np.linspace(141,490,125),stations[:,0]])
        top,bottom,fore,aft=curve(x).T
        t=np.linspace(-np.pi/2,np.pi/2,94)[:,None]
        y=bottom-(bottom-top)*np.cos(t)**(2/2.23)
        depth=np.where(t>0,fore,aft)*np.sign(t)*abs(np.sin(t))**.90
        p=self.point(x,y,depth)
        center=self.point(321,357,0)
        shade=.60+.35*np.clip((370-y)/228,0,1)+.03*np.sin(x*.04)
        surface(self.part,'blue',p,out=p-center,wrap=False,shade=shade)
        # Front and rear skirt segments change metal at different stations.
        # This gives the silver band its diagonal terminating cut.
        for j,sign in [(0,-1),(-1,1)]:
            edge=p[j]
            high=bottom-17-29*np.clip((301-x)/61,0,1) if sign==1 else bottom-44
            high=np.maximum(high,top+7)
            def ring(dx,dy,z):
                X=np.clip(x+dx,141,490)
                return self.skin(X,dy,z,sign==-1)
            layers=[ring(0,high-5,-1),ring(0,high-4,3),ring(0,high,5),
                    ring(0,bottom-7,6),ring(0,bottom-2,3),
                    edge, self.point(317+(x-317)*.88,bottom+2,sign*(fore if sign==1 else aft)*.81)]
            for k,mat in enumerate(['bore','bright','steel','iron','black','iron']):
                sections=xyz([layers[k],layers[k+1]])
                # Follow the shoulder radius across the full width of the
                # silver return. A straight chord exposes two small spots of
                # player paint through the trim near the tip of the casting.
                if k==2:
                    sections=xyz([ring(0,high+(bottom-7-high)*t,5+t)
                                  for t in np.linspace(0,1,6)])
                if sign==1 and k in (1,2):
                    cut=np.searchsorted(x,257)
                    ends=np.searchsorted(x,286)
                    # The lower end extends farther inboard than the top.
                    for lane,t in enumerate(np.linspace(0,1,len(sections))):
                        join=x[cut]+(x[ends]-x[cut])*t if k==2 else x[cut]
                        u=np.interp(x,[141,x[cut],490],[141,join,490])
                        row=sections[lane]
                        sections[lane]=np.stack([np.interp(u,x,col) for col in row.T],axis=-1)
                    for sl,label in [(slice(0,cut+1),mat),(slice(cut,None),'navy' if k==1 else 'blue')]:
                        segment=sections[:,sl]
                        surface(self.part,label,segment,out=segment-center,wrap=False)
                else:
                    surface(self.part,mat,sections,wrap=False,out=sections-center)
        under=np.stack([p[0],self.point(x,bottom+3,0),p[-1]])
        surface(self.part,'black',under,wrap=False,out=[0,1,0])
        for j in (0,-1):
            outline=p[:,j]
            a=np.arange(len(outline))
            mesh(self.part,'iron',np.vstack([outline,outline.mean(0)]),
                 np.c_[a,(a+1)%len(a),a*0+len(a)],out=outline.mean(0)-center)
        self.damage()
        for u in (171,220):
            y=float(curve(u)[1])-18
            stud(self.part,'iron',self.skin(u,y,5),[-.23,.03,1],4,4,sides=10)
        ellipsoid(self.part,'rubber',self.point(318,335,0),[118,78,130],rows=22,cols=40)

    def shoe(self,outline,bolts):
        pts=xyz(outline);c=pts.mean(0)
        samples=np.vstack([np.linspace(a,b,8,endpoint=False) for a,b in zip(pts,np.roll(pts,-1,0))])
        def band(scale,z):
            return self.skin(*(c+(samples-c)*scale).T,z)
        layers=[(1.04,-9),(1.045,7),(1,10),(1,21),(.939,26)]
        for (old,new),mat in zip(zip(layers,layers[1:]),['black','iron','iron','bright']):
            shell=xyz([band(*old),band(*new)])
            surface(self.part,mat,shell,out=shell-self.skin(*c,-80),flat=True)
        panels=[band(t,26.2) for t in np.linspace(.939,0,18)]
        surface(self.part,'ivory',panels,out=[0,0,1])
        for x,y,r in bolts:
            p=self.skin(x,y,26)
            a=self.skin(x+1,y)-self.skin(x-1,y)
            b=self.skin(x,y+1)-self.skin(x,y-1)
            n=unit(np.cross(a,b))
            stud(self.part,'bore',p-3*n,n,r,4,sides=32)
            stud(self.part,'steel',p+n,n,r*.84,3,sides=18)
            stud(self.part,'iron',p+3.6*n,n,r*.68,1.7,sides=6)
            if r>7:
                stud(self.part,'bright',p+5*n,n,r*.47,2,sides=6)
                stud(self.part,'black',p+6.8*n,n,2.5,1,sides=8)


def build():
    right=Bell(-1);right.shell()
    right.shoe([(232,227),(246,211),(353,169),(377,177),(391,212),(381,231),(266,273),(240,262)],
               [(343,201,14),(260,230,4.3),(271,249,4)])
    right.shoe([(225,320),(243,302),(363,264),(383,272),(392,307),(379,324),(253,363),(235,357)],
               [(354,298,14),(254,317,4.2),(265,341,4.2)])
    left=Bell(1)
    left.shell()
    crest(left)
