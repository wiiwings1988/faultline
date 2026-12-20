"""Original 01K shoulder fixture. +X pilot's right, +Y forward, +Z up.
All dimensions and object translations use 1000 units per standing body height.
Only the three direction vectors at each of the two high points reference
measurements of the project's PLACEHOLDER_SC2 Spell. No mesh or clip is imported.
"""
import bpy
from mathutils import Vector, Matrix
from math import pi, sin, cos
import random

V = Vector
X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))


def node(name, root):
    ob=bpy.data.objects.new('Fixture.R.'+name,None)
    bpy.context.collection.objects.link(ob)
    ob.empty_display_size=9
    ob.parent=root
    ob.rotation_mode='QUATERNION'
    return ob


def basis(n):
    n=V(n).normalized()
    ref=(-X if n.y>.92 else X) if abs(n.x)<.92 else Y
    v=n.cross(ref).normalized()
    return v.cross(n),v,n


def rect(w,h,corner):
    a,b=w/2,h/2
    d=min(corner,a*.95,b*.95)
    return [(-a+d,-b),(a-d,-b),(a,-b+d),(a,b-d),
            (a-d,b),(-a+d,b),(-a,b-d),(-a,-b+d)]


class Batch:
    """Rigid surfaces stay batched by pivot. Bevels are explicit geometry."""
    def __init__(self,parent,mats):
        self.parent,self.mats=parent,mats
        self.vertices,self.faces,self.names,self.indices=[],[],[],[]
        self.rand=random.Random(107)

    def face(self,indices,paint):
        if paint not in self.names:self.names.append(paint)
        self.faces.append(indices)
        self.indices.append(self.names.index(paint))

    def shell(self,loops,paint,bevels=()):
        k=len(self.vertices)
        n=len(loops[0])
        for lp in loops:self.vertices.extend(lp)
        self.face([k+i for i in reversed(range(n))],paint)
        for j in range(len(loops)-1):
            for i in range(n):
                a=k+i
                b=k+(i+1)%n
                self.face([a,b,b+n,a+n],'edge' if j in bevels else paint)
            k+=n
        self.face([k+i for i in range(n)],paint)

    def loft(self,layers,paint,bevels=()):
        # z, x, y, width, depth, corner radius
        self.shell([[(x+a,y+b,z) for a,b in rect(w,d,c)] for z,x,y,w,d,c in layers],paint,bevels)

    def panel(self,center,n,outline,t,paint,b=0,trim=False):
        u,v,w=basis(n)
        p=V(center)
        mid=sum((V(q) for q in outline),V((0,0)))/len(outline)
        def loop(z,shrink):
            pts=[]
            for s in outline:
                d=V(s)-mid
                a,b=V(s)-d.normalized()*shrink
                pts.append(p+u*a+v*b+w*z)
            return pts
        if b:
            d=min(t*.42,b)
            self.shell([loop(-t/2,b),loop(d-t/2,0),loop(t/2-d,0),loop(t/2,b)],paint,(2,) if trim else ())
        else:self.shell([loop(-t/2,0),loop(t/2,0)],paint)

    def block(self,p,size,paint,b=1,trim=False):
        x,y,z=size
        self.panel(p,Z,rect(x,y,max(.1,min(x,y)*.13)),z,paint,b,trim)

    def can(self,center,axis,r,h,paint,b=0,n=16,trim=False):
        u,v,w=basis(axis)
        c=V(center)
        def loop(z,a):
            return [c+w*z+a*(u*cos(2*pi*i/n)+v*sin(2*pi*i/n)) for i in range(n)]
        if b:
            d=min(h*.4,b,r*.45)
            self.shell([loop(-h/2,r-d),loop(-h/2+d,r),loop(h/2-d,r),loop(h/2,r-d)],paint,(2,) if trim else ())
        else:self.shell([loop(-h/2,r),loop(h/2,r)],paint)

    def bolt(self,p,n,r=3.5):
        p=V(p)
        n=V(n)
        self.can(p,n,r*1.3,1.5,'black',n=10)
        self.can(p+n*.9,n,r,1.7,'brass',.45,8)
        self.can(p+n*1.8,n,r*.46,.25,'dark',n=6)

    def rub(self,p,n,length,slant=0):
        # Broken bright slivers on contact edges, on the surface rather than floating outside.
        u,v,w=basis(n)
        p=V(p)
        for i in range(4):
            x=self.rand.uniform(-.5,.5)*length
            y=self.rand.uniform(-1,1)+x*slant
            size=self.rand.uniform(.5,2.4)
            k=len(self.vertices)
            for a,b in ((-size,0),(.8,-.7),(size*1.4,slant*size*2),(.1,.52)):
                self.vertices.append(p+u*(a+x)+v*(b+y))
            self.face([k,k+1,k+2,k+3],'edge')

    def finish(self):
        name=self.parent.name+'.Panels'
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices,[],self.faces)
        for key in self.names:mesh.materials.append(self.mats[key])
        mesh.polygons.foreach_set('material_index',self.indices)
        mesh.update()
        ob=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(ob)
        ob.parent=self.parent
        return ob


def torso(b):
    # The medial cut exposes a narrow structural spine. Nothing crosses the rear mount plane.
    b.loft([(447,28,-1,128,105,25),(461,28,-2,151,130,32),(523,29,0,155,140,31),
            (592,27,0,129,122,25),(664,33,-3,148,134,28),(723,40,-1,163,155,32),
            (793,40,-5,170,155,36),(833,36,0,159,123,34)],'rubber')
    for z in (577,607,637,667):
        b.loft([(z,31,-2,138,135,31),(z+7,31,-2,145,141,30),(z+24,31,-2,141,133,31)],'dark')
        b.panel((18,70,z+12),Y,[(-44,-8),(20,-10),(36,4),(27,13),(-29,12),(-44,6)],8,'iron',2)
    b.loft([(658,39,1,142,141,32),(699,41,2,161,177,33),(779,43,0,171,186,36),
            (803,42,-3,170,166,29),(838,35,0,150,135,32)],'dark')
    # Pectoral plates, sternum service hatch and narrow status lamps.
    b.panel((34,86,754),Y,[(-93,-11),(-58,-48),(-30,-36),(14,-26),(33,-52),(74,-20),(74,26),(41,59),(-40,53),(-74,41)],22,'iron',5,True)
    b.panel((38,99,772),Y,[(-67,-16),(-37,-25),(47,-23),(66,8),(42,31),(-36,28),(-58,18)],8,'light',2)
    for x,z in [(90,775),(1,760),(34,790)]:b.bolt((x,103.2,z),Y,2.7)
    for z in (770,779):b.panel((65,104,z),Y,rect(23,4,1),2,'amber',.3)
    b.panel((17,96,713),Y,rect(64,45,9),15,'dark',3)
    b.panel((17,104,713),Y,rect(58,39,8),6,'steel',2,True)
    for z in (703,713,723):
        b.panel((17,107,z),Y,rect(42,5,1),2,'black')
        b.panel((17,108,z-2.5),Y,rect(39,1.1,.4),1.3,'dark')
    # Neck termination on the fit fixture. No dummy head.
    for z,r,h,m in [(830,69,18,'iron'),(841,64,9,'edge'),(850,52,12,'dark'),(857,47,4,'rubber')]:
        b.can((7,-2,z),Z,r,h,m,1.6,16)
    # Ribbed back shell, four keyed rail segments and attachment seats.
    b.panel((37,-84,741),-Y,[(-62,-49),(-16,-103),(25,-82),(75,-18),(71,46),(32,80),(-43,61)],19,'iron',5)
    b.panel((41,-97,747),-Y,[(-45,-29),(-12,-69),(41,-36),(59,12),(42,50),(-32,63)],10,'steel',3,True)
    for z in (741,753,765):b.panel((78,-102,z),-Y,rect(27,5,1),3,'black',.5)
    b.block((0,-97,702),(53,34,252),'dark',4)
    for j,z in enumerate((596,643,690,737,784,825)):
        b.panel((0,-110,z),-Y,rect(45,41 if j<5 else 30,7),15,'steel' if j%2 else 'iron',3,True)
        if j==3:b.panel((0,-118,z),-Y,rect(27,6,1),2,'amber')
        else:
            for x in (-14,14):b.bolt((x,-117.6,z),-Y,1.85)
    for z in (705,800):
        b.can((40,-100,z),-Y,22,33,'dark',3)
        b.can((40,-117,z),-Y,18,4,'brass',1,12)
    # Hip seal, belt blocks, and only the anatomical right carries a KD8.
    b.loft([(475,23,3,125,116,30),(486,26,7,135,123,26),(522,30,5,153,144,26)],'dark')
    b.loft([(521,25,0,161,144,29),(527,25,0,169,152,26),(561,25,0,167,152,24),(568,25,0,155,141,28)],'iron')
    for x in (-26,8,42,76):
        b.block((x,-75,546),(28,17,33),'steel',2)
        b.bolt((x,-83.6,548),-Y,2)
    b.block((45,77,545),(56,17,34),'steel',2,True)
    b.block((106,34,538),(28,52,41),'dark',3)
    b.can((115,45,540),X,14,28,'brass',1,10)
    anchor=V((106,52,548))
    axis=V((29,20,-96)).normalized()
    for start,end,r,mat in [
        (0,15,15,'steel'),(12,25,22,'iron'),(23,29,24,'dark'),(29,36,22,'steel'),
        (36,52,22,'orange'),(52,63,22,'iron'),(63,79,22,'orange'),(79,89,22,'steel'),
        (89,97,24,'dark'),(96,103,19,'brass')]:
        b.can(anchor+axis*((start+end)/2),axis,r,end-start,mat,1.2,16)
    b.can(anchor+axis*103,axis,11,1.5,'black',n=10)


def pauldron(b,mark):
    # Stacked split cap over a ribbed actuator; the crest has a flat independent field.
    b.can((0,0,0),X,49,62,'rubber',5,14)
    b.loft([(-70,3,0,91,105,23),(-52,5,0,103,128,29),
            (6,4,0,105,137,30),(40,8,0,86,110,26),(56,12,0,58,84,18)],'dark')
    b.loft([(-50,9,0,98,135,31),(-43,10,0,104,139,33),
            (15,9,0,102,136,35),(42,9,0,88,115,32),
            (61,7,0,59,80,18),(64,7,0,52,72,16)],'iron',(0,4))
    b.loft([(19,-6,1,59,131,18),(47,-6,0,54,111,13),
            (67,2,0,40,81,9),(71,2,0,34,75,8)],'steel',(2,))
    b.panel((53,0,0),X,[(-68,-35),(-57,-57),(31,-58),(67,-30),(63,14),
                           (35,46),(-34,46),(-66,16)],18,'steel',4,True)
    b.panel((62,0,-5),X,rect(103,88,19),8,'black',2)
    b.panel((66,0,-5),X,rect(97,82,17),6,'dark',2,True)
    mark(b.parent,(69.2,0,-5),(1,0,0),(0,0,1),66)
    for s in (-1,1):
        for t in (-1,1):b.bolt((69.15,37*s,27*t-5),X,2.4)
        b.panel((22,s*67,-16),Y*s,rect(40,36,6),6,'steel',1.2)
        b.bolt((22,s*70,-17),Y*s,3.5)
        b.rub((66,37*s,37),X,7,.2)
        for k in range(3):
            b.panel((7+k*8,s*57,33),Y*s,rect(4,15,1),3,'black',.5)
    b.rub((62.08,-9,-54),X,25,.02)
    b.rub((66.05,11,35),X,18,-.02)
    # Bellows and two independent lower-arm collar plates.
    b.can((0,0,-111),Z,36,117,'rubber',4,14)
    for z in [-69,-75,-82,-89,-127,-133,-139,-145,-151]:
        b.can((0,0,z),Z,38,4,'dark',1.1,16)
    for z,w,h,m in [(-95,43,8,'dark'),(-109,45,23,'steel'),(-122,44,5,'edge')]:
        b.can((0,0,z),Z,w,h,m,2,12)
    b.panel((43,0,-109),X,rect(29,24,5),5,'iron',1.2)
    b.bolt((46,0,-109),X,3.4)
    b.loft([(-180,7,-9,53,66,17),(-165,6,-12,66,75,12),(-142,6,-12,65,68,13)],'dark')


def bracer(b):
    b.can((0,0,0),X,36,80,'rubber',3,16)
    for s in (-1,1):
        for x,r,h,m in [(39,28,8,'iron'),(44,22,5,'black'),(47,16,5,'brass'),(50,12,4,'dark')]:
            b.can((x*s,0,0),X*s,r,h,m,1.5,12)
        b.bolt((53*s,0,0),X*s,5.5)
    b.loft([(-100,0,0,55,54,17),(-69,0,0,62,62,16),(-8,0,0,75,75,17)],'rubber')
    b.loft([(-86,2,0,66,72,15),(-80,2,0,77,84,16),
            (-39,3,0,88,91,16),(-21,0,0,79,87,11)],'iron',(0,))
    b.panel((42,0,-52),X,[(-41,-13),(-27,-36),(11,-34),(41,-5),(28,27),
                           (1,32),(-37,16)],10,'steel',3,True)
    b.panel((48,0,-55),X,rect(38,42,10),6,'dark',1.5)
    for i in (-1,0,1):b.panel((51.2,0,-55+8*i),X,rect(24,4,1),1,'black')
    for s in (-1,1):
        b.bolt((47.1,26*s,-51),X,2.6)
        b.panel((2,42*s,-52),Y*s,rect(45,38,6),7,'iron',1.5)
        b.bolt((2,46*s,-52),Y*s,3.2)
    b.rub((47.15,-20,-75),X,8,.3)
    for z,r,h,m in [(-87,37,8,'steel'),(-93,34,6,'black'),(-99,32,7,'iron')]:
        b.can((0,0,z),Z,r,h,m,1,14)


def glove(b):
    b.can((0,0,0),X,28,52,'rubber',4,12)
    b.loft([(-64,0,6,52,39,9),(-56,0,6,61,54,13),(-23,0,5,64,53,17),(-7,0,1,49,47,9)],'rubber')
    b.panel((28,-3,-33),X,rect(43,45,8),10,'iron',2.4,True)
    b.panel((33,-3,-33),X,rect(32,34,7),5,'dark',1.1)
    b.bolt((36,-1,-34),X,3)
    # Individual curled digits straddle the grip. The trigger finger extends farther forward.
    for i in range(4):
        y=-17+i*14
        z=-55-3*sin(i)
        b.block((11,y,z),(36,12,22),'dark',2)
        b.block((-12,y,z-5),(22,12,19),'rubber',1.5)
        b.block((20,y,z-7),(19,11,11),'steel',1)
        b.block((-24,y,z+2),(11,10,24 if i<3 else 40),'dark',1.8)
    b.block((-25,21,-28),(17,37,20),'iron',3)
    b.block((-24,18,-57),(14,11,22),'rubber',2)


def pistol(b):
    # Gun origin is the grasp center. Its barrel aims along local -Z.
    b.block((0,4,0),(34,92,31),'dark',3)
    b.block((0,-43,0),(39,10,39),'steel',2)
    b.block((0,38,-21),(34,29,95),'dark',3)
    b.block((0,23,-31),(22,26,10),'black',2)
    b.block((0,50,-53),(43,43,173),'black',3)
    b.loft([(-127,0,52,45,52,8),(-122,0,52,51,57,9),
            (-63,0,53,51,57,8),(-49,0,56,53,49,8),
            (16,0,57,53,48,8),(31,0,57,38,43,8)],'steel',(0,4))
    for s in (-1,1):
        b.panel((25*s,53,-47),s*X,rect(36,124,6),8,'iron',1.8,True)
        b.panel((29*s,54,-49),s*X,rect(17,78,5),3,'black',.8)
        b.panel((31*s,54,-50),s*X,rect(7,55,2),2,'amber',.35)
        for z in (-99,4):b.bolt((29.3*s,53,z),X*s,3.4)
        for z in (-84,-75,-66):
            b.panel((29.4*s,39,z),X*s,rect(5,5,1),1.5,'black')
        b.rub((29.15*s,54,-103),X*s,9,.03)
    b.block((0,82,-53),(27,7,119),'dark',1)
    b.block((0,86,-111),(12,8,13),'iron',1)
    b.block((0,86,10),(21,7,16),'iron',1)
    b.block((0,28,-103),(26,15,52),'dark',1.5)
    # Recessed muzzle with an actual open lip around a dark inset.
    b.block((0,51,-135),(48,51,15),'iron',1.5,True)
    b.can((0,51,-144),-Z,19,6,'steel',1,12)
    b.can((0,51,-147),-Z,14,2,'black',n=16)
    for i in range(16):
        a=2*pi*i/16
        c=V((0,51,-147))
        u=V((cos(a),sin(a),0))
        v=V((-sin(a),cos(a),0))
        corners=[u*12-v*2.39,u*16-v*3.19,u*16+v*3.19,u*12+v*2.39]
        b.shell([[c+j+Z*h for j in corners] for h in (-6,0)],'edge')


def build(mats,root,mark):
    mount=node('Harness',root)
    upper=node('Shoulder',root)
    lower=node('Elbow',root)
    hand=node('Wrist',root)
    gun=node('Grip',root)
    for parent,model in ((mount,torso),(upper,lambda b:pauldron(b,mark)),(lower,bracer),(hand,glove),(gun,pistol)):
        b=Batch(parent,mats)
        model(b)
        b.finish()

    shoulder=V((135,0,798))
    arm=V((65,-16,-174))
    fore=V((20,25,-95))
    grasp=V((2,11,-41))
    barrel=V((12,51,-153))
    # Fixture keeps the shoulder fixed. Endpoint directions come from
    # Reaper-01J-Guide and the earlier sampled high point, remapped to +X right.
    # Intermediate motion is original and keeps the elbow in front of the pack.
    keys=[
        (0,arm,fore,barrel),
        (.28,(.36,.44,-.82),(.38,.90,-.19),(.26,.97,.09)),
        (.56,(.34,.91,-.23),(.29,.54,.79),(.10,.35,.93)),
        (.82,(.454,.800,.392),(.222,.482,.847),(-.154,-.016,.988)),
        (1,(.476,.744,.469),(.253,.730,.635),(.018,.268,.963))]
    def orient(direction):
        z=-direction.normalized()
        y=z.cross(X).normalized()
        x=y.cross(z).normalized()
        return Matrix((x,y,z)).transposed().to_quaternion()

    def aim(ob,pos,q):
        if q.dot(ob.rotation_quaternion)<0:q.negate()
        ob.rotation_quaternion=q
        ob.location=pos

    def pose(value):
        t=min(max(value,0),1)
        a,b=next((a,b) for a,b in zip(keys,keys[1:]) if t<=b[0])
        u=(t-a[0])/(b[0]-a[0])
        upper_dir,lower_dir,fire_dir=[V(i).normalized().lerp(V(j).normalized(),u).normalized()
                                      for i,j in zip(a[1:],b[1:])]
        elbow=shoulder+upper_dir*arm.length
        wrist=elbow+lower_dir*fore.length
        q=orient(lower_dir)
        hand_q=q @ orient(fore).inverted()
        grip=wrist+hand_q@grasp
        aim(upper,shoulder,orient(upper_dir))
        aim(lower,elbow,q)
        aim(hand,wrist,hand_q)
        # Muzzle is 51 units above the grip, so compensate its bore offset.
        gun_q=orient(fire_dir) @ orient(V((0,51,-153))).inverted()
        aim(gun,grip,gun_q)

    pose(0)
    return pose
