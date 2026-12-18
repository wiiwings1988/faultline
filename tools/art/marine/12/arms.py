"""B • rigid sleeve, glove, carbine and shield castings. Stand 1.30 s, mm.

The local PLACEHOLDER_SC2 skeleton supplies joint origins.  The panels and
profiles here are cut in the axes of the B design, not pulled from a mesh.
"""
import numpy as np
from sculpt import xyz, unit, spow, surface, sweep, tube, plate, stud, ellipsoid

X, Y, Z = np.eye(3)
GUN = 'BoneHandR:rifle'
RIGHT = 'BoneHandR:gripR'
LEFT = 'BoneHandL:gripL'
SHIELD = 'BoneForeArmL:shield'
MOUNT = 'BoneForeArmL:mount'


def clipped(width, height, r):
    a, b = width * .5, height * .5
    return xyz([(-a+r, -b), (a-r, -b), (a, -b+r), (a, b-r),
                (a-r, b), (-a+r, b), (-a, b-r), (-a, -b+r)])


def panel(part, mat, centre, u, v, normal, width, height, cut, depth, bevel=2, shade=1):
    rim = centre + clipped(width, height, cut) @ xyz([u, v])
    plate(part, mat, rim, normal*depth, bevel, shade=shade)


def bolt(part, centre, n, r=8):
    stud(part, 'black', centre-2*n, n, r, 3, sides=10, bevel=.8)
    stud(part, 'steel', centre+.8*n, n, r*.78, 3, sides=8, bevel=1)
    stud(part, 'iron', centre+3.6*n, n, r*.38, .8, sides=6, bevel=0)


def ring_axis(a, b, guide):
    d = unit(b-a)
    u = unit(guide-d*np.dot(d, guide))
    return d, u, np.cross(d, u)


def rings(part, mat, origin, frame, rows, power=.8, n=24, shade=1):
    """Elliptical rolled sections with optional rake in the local u axis."""
    d, u, v = frame
    angle = np.arange(n)*np.pi*2/n
    x, y = spow(np.cos(angle), power), spow(np.sin(angle), power)
    sections = []
    for t, width, height, *rake in rows:
        sections.append(origin+t*d+np.outer(x, width*u+(rake[0] if rake else 0)*d)
                        +np.outer(y, height*v))
    sweep(part, mat, sections, shade=shade)


def limb(j, side):
    k = 1 if side == 'L' else -1
    upper = 'BoneArm'+side+':bicep'+side
    cuff = 'BoneForeArm'+side+':cuff'+side
    shoulder, elbow, wrist = [j[p+side] for p in ('BoneArm', 'BoneForeArm', 'BoneHand')]
    a = ring_axis(shoulder, elbow, X*k)
    h = np.linalg.norm(elbow-shoulder)
    rings(upper, 'rubber', shoulder, a, [
        (-56, 112, 119), (41, 149, 153), (h*.5, 139, 138),
        (h-80, 134, 129), (h+18, 109, 112)], .92)
    # Bellows live under the shoulder return, with room at the elbow pit.
    for i in range(5):
        t = h-224+i*31
        r = 155-i*3
        rings(upper, 'rubber' if i<4 else 'black', shoulder, a, [
            (t, r-17, r-19), (t+5, r-2, r-3), (t+13, r, r),
            (t+23, r-6, r-7), (t+29, r-16, r-19)], .91, 20)
    rings(upper, 'iron', shoulder, a, [
        (h-88, 128, 130), (h-82, 144, 145), (h-57, 144, 142), (h-47, 130, 127)])
    ellipsoid(cuff, 'black', elbow, [142, 137, 141], rows=12, cols=20)
    # Machined elbow cup, a flared forearm tube and a separate wrist lock.
    orient = ring_axis(elbow, wrist, X*k)
    d, out, cross = orient
    length = np.linalg.norm(wrist-elbow)
    def section(mat, rows, power=.78, shade=1):
        rings(cuff, mat, elbow, orient, rows, power, 26, shade)
    section('rubber', [(-60, 101, 105), (32, 143, 138), (207, 142, 127),
                       (length-40, 110, 110), (length+19, 98, 101)], .95)
    section('iron', [(-65, 128, 122, -30), (-55, 147, 147, -32),
                     (56, 155, 147, -16), (80, 130, 129)])
    section('armor', [(-59, 141, 139, -33), (-37, 160, 158, -35),
                      (49, 168, 161, -24), (77, 157, 155, -11), (87, 136, 132)])
    section('steel', [(48, 166, 159, -24), (52, 170, 163, -24),
                      (58, 169, 163, -20), (62, 161, 154, -19)], shade=.89)
    section('black', [(73, 147, 136), (91, 154, 151), (115, 149, 141)])
    section('armor', [(102, 143, 142), (115, 162, 154), (137, 158, 152),
                      (275, 135, 134), (288, 124, 123)], .69)
    section('iron', [(278, 129, 124), (288, 138, 133), (305, 136, 131),
                     (312, 120, 115)])
    section('black', [(301, 117, 110), (313, 127, 122), (330, 120, 117)])
    section('armor', [(322, 118, 114), (334, 130, 128),
                      (length-42, 120, 119, 10), (length-32, 112, 111, 10)], .73)
    section('steel', [(334, 131, 129), (342, 131, 128), (346, 127, 123)])
    section('rubber', [(length-40, 109, 104), (length-31, 117, 113),
                       (length-21, 114, 111), (length+9, 97, 95)], .88)
    # Raised facets follow the taper instead of spanning the joint gaps.
    for i in range(4):
        if side == 'L' and i == 0:
            continue
        angle = i*np.pi/2
        normal = np.cos(angle)*out+np.sin(angle)*cross
        def leaf(t, r, half):
            angles = angle+np.linspace(-half, half, 9)
            ends = np.linspace(-1, 1, 9)**6
            return (elbow+np.outer(t+ends*(14 if t < 180 else -14), d)
                    +np.outer(r*spow(np.cos(angles), .69), out)
                    +np.outer((r-2)*spow(np.sin(angles), .69), cross))
        layers = xyz([leaf(*row) for row in [(123, 153, .47), (131, 164, .47),
            (152, 161, .48), (245, 147, .52), (263, 142, .52), (270, 132, .52)]])
        surface(cuff, 'armor', layers, wrap=False, out=normal)
        for sign, edge in [(-1, layers[:, 0]), (1, layers[:, -1])]:
            surface(cuff, 'iron', [edge, edge-normal*14], wrap=False,
                    out=sign*np.cross(d, normal))
        for t in (2, 4):
            bolt(cuff, layers[t, 4], normal, 6.4)
    boss = elbow+out*140-d*23
    stud(cuff, 'iron', boss, out, 75, 34, sides=16, bevel=7)
    stud(cuff, 'armor', boss+out*30, out, 63, 15, sides=16, bevel=4)
    stud(cuff, 'steel', boss+out*44, out, 28, 7, sides=10)
    stud(cuff, 'black', boss+out*51, out, 17, 2, sides=6)
    if side == 'L':
        guard(cuff, elbow, d, out, cross)


def guard(cuff, elbow, d, out, cross):
    # A tangent seat on the middle cuff. The short edge sits clear of the
    # rubber wrist ring. Two sockets remain on the cuff when it is removed.
    n = unit(out*.875+cross*.484)
    u = unit(np.cross(n, d))
    centre = elbow+d*186
    panel(cuff, 'iron', centre+n*166, u, d, n, 102, 147, 16, 42, 4)
    for t in (-42, 42):
        base = centre+t*d
        stud(cuff, 'steel', base+n*162, n, 21, 11, sides=14, bevel=2)
        stud(cuff, 'black', base+n*172, n, 13, 2, sides=10, bevel=.5)
        stud(MOUNT, 'iron', base+n*172, n, 16, 27, sides=12, bevel=2)
    panel(MOUNT, 'steel', centre+n*207, u, d, n, 78, 139, 15, 22, 4)
    panel(MOUNT, 'black', centre+n*212, u, d, n, 68, 123, 10, 8, 2)
    panel(MOUNT, 'iron', centre+n*223, u, d, n, 54, 108, 8, 19, 3)
    for t in (-42,42):
        bolt(MOUNT, centre+d*t+u*39+n*196, u, 8)

    # Armour outline, approximately 0.21 H along the cuff and 0.08 H wide.
    # The folded returns share the same shallow arc as the painted face.
    origin = centre + n*232
    def p(x, y, z):
        return origin+u*x+d*y+n*(z-10*(x/94)**2-9*(y/241)**2)
    def contour(inset, z):
        a, b = 94-inset, 241-inset
        points = xyz([[-a,-b+52],[-a+40,-b],[a-34,-b],[a,-b+45],
                      [a-3,b-57],[a-39,b],[-a+36,b],[-a+3,b-48]])
        return xyz([p(*v,z) for left,right in zip(points, np.roll(points,-1,axis=0))
                    for v in np.linspace(left,right,6,endpoint=False)])
    profile=[(0,-12),(0,12),(4,16),(12,16),(15,13),(17,13),(20,15)]
    for layer, spec in enumerate(zip(profile,profile[1:])):
        a,b=spec
        rings=xyz([contour(*a),contour(*b)])
        ref=(rings-origin) if layer==0 else n
        surface(SHIELD,['iron','steel','steel','iron','black','blue'][layer],
                rings,out=ref,flat=True)
    for size,z,sign,mat in [(20,15,1,'blue'),(0,-12,-1,'iron')]:
        rim=contour(size,z)
        mids=xyz([p(0,0,z)+(rim-p(0,0,z))*f+n*f*(1-f)*(z-np.dot(rim-origin,n))[:,None]
                  for f in (0,.25,.5,.75,1.)])
        surface(SHIELD,mat,mids,out=n*sign)
    # One longitudinal inset and two end bolts distinguish the outer face.
    panel(SHIELD,'iron',p(0,0,19),u,d,n,22,163,7,8,2)
    panel(SHIELD,'black',p(0,0,20),u,d,n,12,148,4,2,.7)
    for sign in (-1,1):
        bolt(SHIELD,p(0,165*sign,15),n,14)
        for s in (-1,1):
            bolt(SHIELD,p(s*56,171*sign,15),n,6.3)


class Rifle:
    """Use Ref_Weapon's native firing direction and barrel roll in the bind
    pose. The positive section axes are muzzle, sight and visible right cheek.
    """
    def __init__(self, j):
        self.x=unit([.922487521,.052846169,.382392535])
        self.z=unit(np.cross(self.x,[.150216395,.863365819,-.481699591]))
        self.y=np.cross(self.z,self.x)
        self.axes=xyz([self.x,self.y,self.z])
        self.muzzle=j['Ref_Weapon']
        self.right=(j['BoneHandR']-self.muzzle)@self.axes.T+[1600,0,0]
        self.left=(j['BoneHandL']-self.muzzle)@self.axes.T+[1600,0,0]

    def p(self,x,y,z):
        return self.muzzle + (x-1600)*self.x+y*self.y+z*self.z

    def slab(self,mat,xy,half,bevel=4,part=GUN,centre=0,shade=1):
        plate(part,mat,[self.p(x,y,centre+half) for x,y in xy],self.z*(2*half),bevel,shade=shade)

    def box(self,mat,x,y,z,w,h,d,cut=5,bevel=2,part=GUN,shade=1):
        panel(part,mat,self.p(x,y,z+d*.5),self.x,self.y,self.z,w,h,cut,d,bevel,shade)

    def stock(self):
        self.slab('iron',[(0,5),(46,45),(132,45),(140,-143),
                          (106,-222),(17,-222),(0,-199)],78,7)
        self.box('rubber',21,-99,0,42,242,164,15,4)
        self.box('armor',101,-114,0,73,201,170,16,6)
        # Open rear hand hole, isolated trigger guard and oblique pistol grip.
        self.slab('black',[(101,-218),(126,-190),(393,-188),(422,-216)],66,4)
        self.slab('steel',[(93,-209),(106,-202),(422,-202),(415,-224),(109,-224)],68,2)
        self.slab('iron',[(384,-194),(412,-208),(514,-40),(449,-32)],72,5)
        self.slab('rubber',[(134,-175),(206,-15),(282,-20),(221,-180)],45,6)
        for i in range(4):
            t=161+17*i
            self.box('iron',t+35,-157+i*33,0,87,13,101,4,1.5)
        tube(GUN,'steel',[self.p(x,y,0) for x,y in
             [(308,-32),(309,-72),(295,-100),(279,-107)]],12,sides=9,steps=9)
        for s in (-1,1):
            bolt(GUN,self.p(57,-161,s*82),s*self.z,9)
            bolt(GUN,self.p(412,-181,s*72),s*self.z,9)

    def housing(self):
        # One continuous graphite receiver with separately returned covers.
        self.slab('iron',[(97,-49),(139,81),(1057,88),(1457,65),
                          (1495,-15),(1470,-103),(419,-86)],85,6)
        self.slab('armor',[(111,-20),(162,91),(546,91),(581,55),(506,-18)],102,6)
        self.slab('steel',[(142,66),(179,94),(531,94),(555,66)],105,3)
        self.slab('armor',[(469,-4),(565,70),(1182,68),(1149,-25),(560,-25)],104,5)
        self.slab('steel',[(521,65),(561,83),(1198,82),(1179,56)],106,4)
        self.slab('iron',[(565,-50),(843,-48),(762,-265),(636,-265)],82,7)
        self.slab('armor',[(599,-58),(805,-56),(738,-231),(666,-231)],93,5)
        self.slab('black',[(633,-75),(775,-73),(729,-201),(678,-201)],97,4)
        self.slab('steel',[(662,-98),(742,-98),(712,-164),(684,-164)],99,2)
        self.box('black',384,99,0,199,24,104,9,3)
        self.box('iron',428,121,0,77,29,83,7,4)
        self.box('steel',564,97,0,99,34,81,7,3)
        self.slab('iron',[(843,-76),(1261,-86),(1238,-132),(843,-127)],89,4)
        for x in range(863,1241,35):
            self.box('black',x,-111,0,15,37,184,3,2)
        for s in (-1,1):
            def badge(mat,x,y,w,h,depth):
                self.box(mat,x,y,s*depth,w,h,10,min(6,h/4),2)
            badge('black',395,25,175,38,106)
            badge('iron',388,26,141,23,110)
            badge('brass',427,26,55,15,115)
            badge('black',683,-54,151,45,96)
            badge('brass',683,-53,106,24,100)
            badge('steel',631,-53,15,15,104)
            for x,y,z in [(181,7,102),(522,31,104),(855,19,104),(1115,29,104)]:
                bolt(GUN,self.p(x,y,s*z),s*self.z,8)
            for x in (1325,1424):
                bolt(GUN,self.p(x,-67,s*102),s*self.z,8)
        # Three slanted relief openings run completely through the bright
        # outer jacket on each side, leaving the recessed dark liner visible.
        self.slab('black',[(1148,-41),(1162,61),(1466,64),(1463,-47)],90,2)
        self.slab('armor',[(1119,-25),(1487,-25),(1496,-82),(1442,-119),
                           (1266,-108),(1175,-72)],102,4)
        self.slab('steel',[(1156,62),(1177,92),(1481,92),(1493,61)],104,3)
        for start,end in [(1120,1170),(1209,1262),(1301,1354),(1393,1480)]:
            left=start+45 if start>1120 else start+18
            right=end+45 if end<1480 else end+9
            self.slab('armor',[(start,-29),(end,-29),(right,65),(left,65)],105,3)

    def barrel(self):
        # Finish the octagonal sleeve at the attachment plane. The dark bore
        # is real recessed geometry and the central axis ends at Ref_Weapon.
        def rim(x,w,h,cut):
            return self.p(x,0,0)+clipped(w,h,cut)@xyz([self.z,self.y])
        sweep(GUN,'iron',[rim(1443,163,174,22),rim(1468,210,212,28),
              rim(1513,214,209,31),rim(1530,170,181,21)],flat=True)
        sweep(GUN,'armor',[rim(1492,212,221,32),rim(1502,228,225,36),
              rim(1549,227,219,33),rim(1559,207,203,31)],flat=True)
        shell=rim(1557,180,178,35)
        face=rim(1590,180,178,35)
        hole=rim(1591,136,132,34)
        surface(GUN,'steel',[shell,face],flat=True,out=face-self.p(1590,0,0))
        surface(GUN,'armor',[face,hole],out=self.x,flat=True)
        a=np.arange(32)*2*np.pi/32
        def barrel(x,r):
            return self.p(x,0,0)+np.outer(np.sin(a)*r,self.z)+np.outer(np.cos(a)*r,self.y)
        # The inner octagon extends slightly under the turned barrel lip.
        surface(GUN,'black',[hole,rim(1595,104,104,25)],out=self.x,flat=True)
        rings=[barrel(x,r) for x,r in [(1561,64),(1594,66),(1600,62),(1600,54)]]
        surface(GUN,'steel',rings,out=self.x+rings[1]-self.p(1594,0,0))
        surface(GUN,'black',[rings[-1],barrel(1594,48),barrel(1560,47)],
                out=self.p(1594,0,0)-rings[-1])
        stud(GUN,'black',self.p(1557,0,0),self.x,51,5,sides=32)

    def gloves(self):
        # The hand sockets are supplied in the native, stationary assembly.
        # Gloves follow their own hand joints and the rifle follows HandR.
        for part,origin,sign in [(RIGHT,self.right,1),(LEFT,self.left,-1)]:
            wrist=self.p(*origin)
            ellipsoid(part,'rubber',wrist,[112,106,104],axes=self.axes,rows=12,cols=20)
            palm = self.p(141,-107,112) if sign==1 else self.p(952,-139,-103)
            tube(part,'rubber',[wrist,wrist*.35+palm*.65,palm],[101,106,84],sides=16)
            ellipsoid(part,'rubber',palm,[119,102,77],axes=self.axes,rows=11,cols=18)
            # The backplate sits on the glove, raked along the palm. A
            # gun-parallel plate would cut through the round wrist coupling.
            if sign==1:
                normal=unit(.49*self.x-.16*self.y+.86*self.z)
            else:
                normal=unit(.12*self.x-.56*self.y-.82*self.z)
            along=unit((palm-wrist)-normal*np.dot(palm-wrist,normal))
            across=np.cross(normal,along)
            seat=wrist+normal*113+along*56
            panel(part,'rubber',seat,along,across,normal,249,185,38,56,9)
            panel(part,'iron',seat+normal*11,along,across,normal,241,176,35,33,9)
            panel(part,'armor',seat+normal*17-along*29,along,across,normal,144,148,28,19,7,.86)
            for k in (-1,1):
                bolt(part,seat+normal*17-along*65+across*k*47,normal,7.8)
            for delta in (60,91):
                panel(part,'steel',seat+normal*16+along*delta,along,across,normal,23,127,9,9,4,.78)
        for i in range(4):
            # The extended right index meets the trigger. The other three
            # bend around the oblique rear grip inside the open stock.
            x=263-i*19
            y=-62-i*34
            finger=[(144-i*13,y+48,176),(x-47,y+17,126),(x,y,87),
                    (296 if i==0 else x+27,y-15,33),(282 if i==0 else x+22,y-9,-19)]
            self.finger(RIGHT,finger,20)
            # Fan the left palm under the ribbed guard and bring the four
            # independent fingertips up its visible side.
            x=879+i*57
            finger=[(x,-135,-139),(x,-174,-79),(x,-165,23),
                    (x,-155,92),(x,-91+abs(1.5-i)*9,115)]
            self.finger(LEFT,finger,28)
        self.finger(RIGHT,[(49,4,172),(121,19,127),(187,2,79),(204,-17,12)],30)
        self.finger(LEFT,[(863,-65,-148),(923,-23,-117),(988,-28,-90),(1047,-53,-86)],30)

    def finger(self,part,points,r):
        path=xyz([self.p(*point) for point in points])
        tube(part,'rubber',path,r*.86,sides=9,steps=11)
        for i,(a,b) in enumerate(zip(path,path[1:])):
            d=b-a
            tube(part,'iron' if i!=1 else 'steel',[a+d*t for t in (.05,.14,.81,.89)],
                 [r*.78,r,r*.96,r*.83],sides=8,flat=True,shade=.82 if i==1 else .94)
        ellipsoid(part,'rubber',path[-1],[r*.88]*3,rows=6,cols=9)


def build(j):
    for side in ('R','L'):
        limb(j, side)
    rifle=Rifle(j)
    rifle.stock()
    rifle.housing()
    rifle.barrel()
    rifle.gloves()
