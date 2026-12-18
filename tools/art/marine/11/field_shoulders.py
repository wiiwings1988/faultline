"""Low LOD shoulder topology. Keep the crown, lip and insignia independent."""
import numpy as np
from shoulders import Bell, curve
from sculpt import surface, mesh, parts, xyz
from crest import outlines, refine
from build import assemble


class FieldPaint(Bell):
    """Project each tapered stroke onto the actual low-poly triangles."""
    def __init__(self,bell,caps):
        super().__init__(bell.s)
        self.planes=[]
        for grid in caps:
            p=np.stack([grid[:-1,:-1],grid[:-1,1:],grid[1:,1:],grid[1:,:-1]],2)
            triangles=p.reshape(-1,4,3)[:,[0,1,2,0,2,3]].reshape(-1,3,3)
            a,b,c=triangles.transpose(1,0,2)
            edges=np.stack([b-a,c-a],axis=1)
            self.planes.append((a,edges,np.linalg.inv(edges[:,:,:2])))

    def skin(self,x,y,offset=0,back=False):
        xy=self.point(x,y,0)[:,:2]
        a,edges,inv=self.planes[0 if back else 1]
        uv=np.einsum('ijk,jkl->ijl',xy[:,None]-a[None,:,:2],inv)
        index=np.minimum(uv.min(2),1-uv.sum(2)).argmax(1)
        z=a[index,2]+np.sum(uv[np.arange(len(x)),index]*edges[index,:,2],axis=1)
        return np.c_[xy,z+(-offset if back else offset)]

    def score(self,start,end,width,back=False):
        super().score(start,end,width*1.32,back,step=12)


def casting(b):
    # Explicit section lines prevent the dense silver trim from consuming
    # the entire budget of the smooth circular crown during edge collapse.
    x=xyz([141,151,164,178,201,229,257,273,298,321,345,376,406,432,454,477,486,490])
    top,bottom,fore,aft=curve(x).T
    center=b.point(321,357,0)
    t=1-np.cos(np.linspace(0,np.pi/2,8)[:,None])
    caps=[]
    for back in (True,False):
        high=np.maximum(top+6,bottom-(44 if back else 17+29*np.clip((301-x)/61,0,1)))
        rings=b.skin(x,top+t*(high-top),0,back)
        caps.append(rings)
    shell=np.vstack([caps[0][::-1],caps[1][1:]])
    surface(b.part,'blue',shell,wrap=False,out=shell-center)
    FieldPaint(b,caps).damage()
    lower=[]
    for back,rings in zip((True,False),caps):
        high=rings[-1]
        xx=x if back else np.interp(x,[141,257,490],[141,286,490])
        edge=b.skin(xx,curve(xx)[:,1],3,back)
        upper=b.skin(x,high[:,1]+1,4,back)
        surface(b.part,'bright',[high,upper],wrap=False,out=high-center)
        if back:
            surface(b.part,'steel',[upper,edge],wrap=False,out=upper-center)
        else:
            for span,mat in [(slice(0,7),'steel'),(slice(6,None),'blue')]:
                surface(b.part,mat,[upper[span],edge[span]],wrap=False,out=upper[span]-center)
        lower.append(edge)
    surface(b.part,'black',lower,wrap=False,out=[0,1,0])
    for k in (0,-1):
        cap=np.vstack([lower[0][k],shell[:,k],lower[1][k]])
        i=np.arange(len(cap))
        mesh(b.part,'iron',np.vstack([cap,cap.mean(0)]),
             np.c_[i,(i+1)%len(i),i*0+len(i)],out=cap.mean(0)-center)


def shoe(b,outline,bolt):
    outline=xyz(outline)
    pts=np.vstack([np.linspace(a,c,2,endpoint=False) for a,c in zip(outline,np.roll(outline,-1,0))])
    center=pts.mean(0)
    def face(scale,z):
        return b.skin(*(center+(pts-center)*scale).T,z)
    surface(b.part,'iron',[face(1,-8),face(1,19)],flat=True,wrap=True,out=face(1,18)-b.skin(*center,-60))
    surface(b.part,'bright',[face(1,19),face(.93,26)],wrap=True,out=[0,0,1])
    surface(b.part,'ivory',[face(.93,26),face(.43,26),face(0,26)],out=[0,0,1])
    a=np.arange(8)*np.pi/4
    def ring(r):
        return b.skin(bolt[0]+r*np.cos(a),bolt[1]+r*np.sin(a),28)
    surface(b.part,'bore',[ring(14),ring(10)],out=[0,0,1])
    surface(b.part,'steel',[ring(10),ring(0)],out=[0,0,1])


def insignia(b):
    for outline,tri in outlines():
        xy,_,faces,ring=refine(xyz(outline)*2.96,tri,steps=1)
        x,y=315-xy[:,0],207-xy[:,1]
        top=b.skin(x,y,6)
        mesh(b.part,'ivory',top,faces,out=[0,0,1])
        base=b.skin(x,y,-6)
        surface(b.part,'iron',[base[ring],top[ring]],flat=True,
                out=np.cross(np.roll(top[ring],-1,axis=0)-top[ring],top[ring]-base[ring]))


def shoulders():
    right,left=Bell(-1),Bell(1)
    for b in (right,left):casting(b)
    shoe(right,[(232,227),(246,211),(353,169),(377,177),(391,212),(381,231),(266,273),(240,262)],(343,201))
    shoe(right,[(225,320),(243,302),(363,264),(383,272),(392,307),(379,324),(253,363),(235,357)],(354,298))
    insignia(left)
    return {key:assemble(pieces) for key,pieces in parts.items() if key[0] in (right.part,left.part)}
