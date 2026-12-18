"""The S01-C front, S01-A rear and S01-B overhead share one volume."""
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
import pack
from sculpt import parts, mesh, surface, sweep, stud, tube, ellipsoid, plate, spow, unit, xyz
from forearm import X,Y,Z,panel

MID=627.
tau=np.pi*2


def radiator():
    # Reuse the actual 10 radiator in its own local frame. Remove the old
    # three-quarter orientation, then register the rails against the new yoke.
    pack.build()
    basis=xyz([unit(pack.U)*1.44,Y*1.32,unit(pack.W)*1.24])
    basis[1]-=.037*1.32*unit(pack.U)
    for (name,mat),pieces in parts.items():
        if name not in ('ThermalPack','PackBridgeR','PackBridgeL'):continue
        for i,(p,n,c,f) in enumerate(pieces):
            pieces[i]=((p-pack.BASE)@basis.T+[MID,-25,-16],unit(n@np.linalg.inv(basis)),c,f)


def profile(part,mat,rows,exponent=.72,gain=1):
    a=np.arange(96)*tau/96
    def cross(y,w,d,bend=0):
        return np.stack([MID+w*spow(np.sin(a),exponent),y+bend*np.cos(a),
                         d*spow(np.cos(a),exponent)],-1)
    sweep(part,mat,[cross(*station) for station in rows],shade=gain)


def latch(x,y,s,angle):
    part='Corselet'
    normal=unit([.27*s,-.13,1])
    side=unit(np.cross(Y,normal))
    down=np.cross(normal,side)
    base=xyz([x,y,220-abs(x-MID)*.13])
    a=np.arange(56)*tau/56
    def point(u,v,k):
        return base+np.asarray(u)[...,None]*side+np.asarray(v)[...,None]*down+normal*k
    def ring(mat,rows,shade=1):
        rings=[point(np.cos(a)*r,np.sin(a)*r*1.08,k) for k,r in rows]
        sweep(part,mat,rings,caps=False,shade=shade)
    stud(part,'bore',base,normal,29,15,sides=48)
    ring('iron',[(4,31),(11,33),(17,32),(20,29)])
    ring('steel',[(19,30),(24,28),(25,24),(23,20),(13,19)])
    ring('navy',[(19,19),(17,17),(12,16)])
    stud(part,'black',point(0,0,12),normal,18,6,sides=48)
    def key(u,v):
        return point(u*np.cos(angle)-v*np.sin(angle),u*np.sin(angle)+v*np.cos(angle),24)
    plate(part,'steel',[key(x,y) for x,y in [(-17,-3),(-12,-6),(15,-6),(18,3),(13,6),(-15,6)]],normal*8,1.6)
    for k in (1.3,3.45,5.55):
        stud(part,'iron',point(np.cos(k)*26,np.sin(k)*27,24),normal,2.45,1.9,sides=6)


def breast():
    label='Corselet'
    profile('Abdomen','rubber',[(294,229,162),(414,228,168),(510,192,137),(543,184,147)])
    for i in range(4):
        y=378+36*i; width=227-8*i
        profile('Abdomen','black',[(y,width-5,155),(y+4,width,167),(y+29,width-5,161),(y+34,width-12,151)])
        panel('Abdomen','iron',xyz([MID,y+15,172]),X,Y,Z,110-i*10,28,6,21,3,shade=.76)
    profile(label,'iron',[(128,175,124),(164,222,158),(218,257,179),
                           (316,272,183),(396,249,159),(450,208,145)],.78,.83)
    profile(label,'navy',[(136,183,136),(154,207,171),(197,244,190),(242,260,199),(266,263,193)])
    # Independent left and right cheek armour. One continuous slope from the
    # intake to each socket avoids a flat unbroken panel across the chest.
    for s in [-1,1]:
        def shell(mat,xy,depth,offset=0,bevel=3,shade=1):
            face=[[MID+s*u,y,223-.25*u+offset] for u,y in xy]
            plate(label,mat,face,unit([.25*s,0,1])*depth,bevel,shade=shade)
        shell('black',[(43,246),(120,202),(207,182),(224,305),(200,405),
              (144,435),(92,425),(57,389)],74)
        shell('iron',[(60,260),(152,225),(204,230),(195,335),(153,411),(102,421),(77,401)],49,12,5)
        shell('navy',[(31,239),(97,216),(181,164),(225,188),(214,230),(129,248),(67,286)],36,19,5)
        shell('steel',[(51,232),(126,213),(192,175),(199,183),(131,222),(64,242)],20,25,3)
        shell('steel',[(72,367),(83,393),(112,415),(145,408),(117,425),(78,406)],14,20,2,.76)
        shell('black',[(164,261),(231,241),(241,355),(196,443),(161,473),(141,448)],87,-6,5)
        for y,offset in [(304,193),(354,180),(397,165)]:
            stud(label,'brass',[MID+s*offset,y,182],unit([.27*s,0,1]),5,8,sides=8)
        latch(MID+s*104,295,s,-s*.63)
        latch(MID+s*105,373,s,-s*.98)
    # Deep central grille with a turned lower frame and independently rolled louvres.
    def face(mat,points,z,depth,bevel=2,shade=1):
        plate(label,mat,[[MID+x,y,z] for x,y in points],Z*depth,bevel,shade=shade)
    face('iron',[(-82,236),(82,236),(75,381),(49,403),(-49,403),(-75,381)],227,60,6)
    face('navy',[(-89,233),(89,233),(64,352),(48,382),(-48,382),(-64,352)],239,33,5)
    face('bore',[(-56,275),(-47,265),(47,265),(56,275),(45,338),(23,361),(-23,361),(-45,338)],243,13,3)
    for y,w in [(278,52),(305,47),(331,39)]:
        face('iron',[(-w,y),(w,y),(w-7,y+15),(-w+7,y+15)],254,16,2.4)
        face('steel',[(-w,y-1),(w,y-1),(w-4,y+3),(-w+4,y+3)],256,9,1)
    for sign in (-1,1):
        face('navy',[(sign*x,y) for x,y in [(0,354),(36,335),(31,350),(7,366)]],259,23,1.8)
    face('steel',[(-76,364),(-50,375),(50,375),(76,364),(65,390),(-65,390)],248,34,3,.89)
    for sign in (-1,1):
        face('iron',[(sign*x,y) for x,y in [(63,365),(86,348),(81,405),(62,417),(55,383)]],251,34,3)


def helmet():
    label='Visor'
    origin=xyz([MID,165,76])
    ellipsoid(label,'navy',origin,[121,120,143],rows=70,cols=108)
    a=np.arange(144)*tau/144
    def rim(mat,steps,shade=1):
        g=np.array([origin+np.stack([np.cos(a)*w,np.sin(a)*h,np.full_like(a,z)],-1) for z,w,h in steps])
        surface(label,mat,g,out=g-[MID,165,24],shade=shade)
    rim('black',[(10,124,121),(30,132,117),(54,128,113),(66,112,100)])
    rim('blue',[(38,128,116),(44,133,117),(66,125,112),(75,115,100)],.66)
    rim('bright',[(72,117,103),(76,115,102),(79,113,100)],.84)
    rim('navy',[(77,113,100),(88,115,98),(106,107,94),(109,97,88)])
    rim('steel',[(104,108,96),(113,103,91),(117,98,87)])
    rim('bore',[(116,98,87),(121,95,84),(115,88,80)])
    phi,t=np.meshgrid(np.linspace(0,np.pi*.51,59),a,indexing='ij')
    offset=np.stack([93*np.sin(phi)*np.cos(t),83*np.sin(phi)*np.sin(t),87*np.cos(phi)],-1)
    p=origin+[0,0,119]+offset
    # Graded amber coating. Keep highlights in the live lighting and avoid
    # the repeating check pattern that was visible through the gold dome.
    horizon=p[...,1]-159+.0017*(p[...,0]-MID)**2
    light=.155+.98/(1+np.exp(horizon/15))
    light*=1-.17*np.sin(phi)**5
    surface(label,'gold',p,out=offset,shade=light)
    # Padding and two sealing beads at the rear of the cranial ring.
    ellipsoid('HelmetSeat','rubber',[MID,160,-8],[132,92,132],rows=38,cols=68)
    for zz in [4,19]:
        t=np.linspace(np.pi*1.035,np.pi*1.965,54)
        tube(label,'iron',origin+np.stack([np.cos(t)*122,np.sin(t)*119,np.full_like(t,zz)],-1),3.3,sides=10)
    for s in [-1,1]:
        stud(label,'black',origin+X*s*103,X*s,44,32,sides=48,bevel=4)
        stud(label,'iron',origin+X*s*132,X*s,31,8,sides=40,bevel=3)
        stud(label,'steel',origin+X*s*139,X*s,20,4,sides=24)
    # An actual hollow aperture. The visor continues down inside the seal.
    def collar(mat,rows):
        profile=[]
        for w,d,y in rows:
            profile.append([MID,y,64]+np.stack([w*spow(np.sin(a),.87),-73*np.cos(a),-d*spow(np.cos(a),.88)],-1))
        g=xyz(profile)
        surface('Gorget',mat,g,out=g-[MID,245,50])
    collar('rubber',[(136,175,180),(125,180,146),(126,189,141)])
    collar('navy',[(125,181,147),(132,195,140),(151,208,145),(170,210,151)])
    collar('steel',[(170,210,151),(173,212,155),(173,212,161)])
    collar('navy',[(173,212,161),(177,207,168),(185,174,185),(190,154,195)])
    collar('iron',[(129,189,141),(130,190,144),(131,191,146)])
    for s in [-1,1]:
        for y,z in [(164,104),(190,127)]:
            stud('Gorget','steel',[MID+s*150,y,z],Z,5,6,sides=8)


def build():
    radiator()
    breast()
    helmet()
    import shoulders
    shoulders.build()
