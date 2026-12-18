"""B suit lower assembly. Joint coordinates are in millimetres, Y up, Z forward."""
import numpy as np
from scipy.interpolate import CubicSpline

from sculpt import xyz, unit, spow, mesh, surface, sweep, plate, stud, tube, ellipsoid


X, Y, Z = np.eye(3)
TAU = np.pi * 2
FLOOR = 20.3


def lug(part, centre, normal, radius=8, sides=8):
    n = unit(normal)
    u = unit(np.cross(n,Y if abs(n[1])<.9 else Z))
    v = np.cross(n,u)
    angle = np.arange(sides)[:,None]*TAU/sides
    radial = np.cos(angle)*u+np.sin(angle)*v
    seat = centre+radius*radial-5*n
    crown = centre+.83*radius*radial+2*n
    recess = centre+.52*radius*radial+2*n
    surface(part,'steel',[seat,crown],out=radial,flat=True,shade=.86)
    surface(part,'steel',[crown,recess],out=n,shade=.78)
    i = np.arange(sides)
    mesh(part,'black',np.vstack((recess,centre-2*n)),
         np.c_[i,(i+1)%sides,0*i+sides],out=n,flat=True)


def cut_box(part, mat, centre, u, v, n, w, h, clip, depth, bevel, shade=1):
    a, b = w*.5, h*.5
    outline = [(-a+clip,-b), (a-clip,-b), (a,-b+clip), (a,b-clip),
               (a-clip,b), (-a+clip,b), (-a,b-clip), (-a,-b+clip)]
    plate(part, mat, [centre+x*u+y*v for x,y in outline], depth*n, bevel, shade=shade)


def surround(part, mat, centre, u, v, n, shape, rows, shade=1):
    """Sweep a bevelled frame over a convex panel. Depth is measured outwards."""
    outline = np.array([x*u+y*v for x,y in shape])
    rings = np.array([centre+outline*scale+n*offset for scale,offset in rows])
    sweep(part, mat, rings, flat=True, shade=shade)


def waist(j):
    origin = j['BoneWaist']
    hips, belt = 'BoneWaist:hips', 'BoneWaist:belt'
    a = np.arange(32)*TAU/32
    def ring(y, w, d):
        return origin+np.stack([spow(np.sin(a),.79)*w, a*0+y, spow(np.cos(a),.79)*d], -1)
    sweep(hips, 'rubber', [ring(*row) for row in [
        (-342,93,133), (-311,136,158), (-231,202,182), (-134,266,199),
        (-66,284,193), (44,265,184), (119,252,177)]])
    for y in (22,56,89):
        sweep(hips, 'iron', [ring(y-6,258,178), ring(y,271,193), ring(y+15,269,190),
                             ring(y+20,262,179)], caps=False)
    sweep(belt, 'iron', [ring(*row) for row in
                        [(-104,280,194), (-94,299,206), (1,299,206), (12,278,193)]])

    # Separate cast links on a flexible band. The front buckle and rear
    # regulator replace the two central links.
    for i in range(14):
        if i in (0,7):
            continue
        theta = TAU*i/14
        p = origin+[303*spow(np.sin(theta),.79), -46, 214*spow(np.cos(theta),.79)]
        n = unit([spow(np.sin(theta),1.21)/303, 0, spow(np.cos(theta),1.21)/214])
        u = np.cross(Y,n)
        w = 86 if i in (3,4,10,11) else 103
        cut_box(belt, 'iron', p, u,Y,n, w,111,13,42,5)
        cut_box(belt, 'armor', p+n*6, u,Y,n, w-9,94,10,12,4, .74)
        if i in (1,6,8,13):
            cut_box(belt,'brass',p+n*13,u,Y,n,44,98,8,14,4)
            cut_box(belt,'iron',p+n*16,u,Y,n,23,69,6,8,2)
            cut_box(belt,'brass',p+n*21,u,Y,n,12,55,3,10,2)
        else:
            for y in (-25,25):
                lug(belt,p+n*6+Y*y,n,6,6)
    for f in (1,-1):
        n = f*Z
        p = origin+225*n-44*Y
        cut_box(belt,'black',p,X,Y,n,223,119,21,64,6)
        cut_box(belt,'armor',p+10*n,X,Y,n,207,108,18,18,6)
        cut_box(belt,'steel',p+12*n,X,Y,n,138,45,8,6,2)
        cut_box(belt,'black',p+13*n,X,Y,n,127,34,7,5,2)
        cut_box(belt,'iron',p+15*n,X,Y,n,111,20,4,5,2)
        for x in (-79,79):
            for y in (-32,32):
                lug(belt,p+10*n+x*X+y*Y,n,6.5)

    # The groin plate remains on the pelvis. The short side aprons ride
    # their own hip links so the two thigh cylinders can swing independently.
    shape = [(-135,53), (-99,105), (99,105), (135,53), (68,-97),
             (49,-111), (-49,-111), (-68,-97)]
    for f in (1,-1):
        n = unit([0,-.145,f])
        v = unit([0,1,.145*f])
        p = origin-216*Y+185*f*Z
        surround(hips,'iron',p,X,v,n,shape,[(.85,-52),(1.05,-19),(1.05,3),(.98,12)])
        surround(hips,'armor',p,X,v,n,shape,[(1,9),(.93,23),(.79,25),(.71,31)])
        surround(hips,'steel',p,X,v,n,shape,[(.65,29),(.61,38)],.86)
        for x,y in ((-64,53),(64,53),(-37,-45),(37,-45)):
            lug(hips,p+x*X+y*v+38*n,n,6)
    for side,k in (('L',1),('R',-1)):
        part = 'BoneHip'+side+':hip'+side
        p = j['BoneLeg'+side]
        ellipsoid(part,'black',p,[122,125,146],rows=10,cols=20)
        face = unit(k*.56*X+Z)
        outer = unit(X*k-.56*Z)
        c = p+face*175-55*Y
        surround(part,'armor',c,outer,Y,face,
                 [(-75,40),(62,49),(88,-24),(56,-49),(-57,-51)],
                 [(.95,-52),(1,-13),(.93,1)],.85)
        cut_box(part,'iron',c+3*face,outer,Y,face,61,76,9,11,3)
        cut_box(part,'brass',c+8*face,outer,Y,face,22,56,4,9,3)


class Segment:
    """Frame along a single segment, with its own lateral bearing on each side."""
    def __init__(self, name, origin, end, sign):
        self.name = name
        self.origin = origin
        self.length = np.linalg.norm(end-origin)
        self.down = unit(end-origin)
        self.out = unit((X-X.dot(self.down)*self.down)*sign)
        self.front = unit(np.cross(self.down,self.out))*sign

    def at(self, x, t, z):
        return (self.origin+np.asarray(x)[...,None]*self.out+
                np.asarray(t)[...,None]*self.down+np.asarray(z)[...,None]*self.front)

    def core(self, mat, rows, power=.93, count=20, shade=1, offset=0):
        a = np.arange(count)*TAU/count
        rings = [self.at(w*spow(np.sin(a),power), t, offset+d*spow(np.cos(a),power))
                 for t,w,d in rows]
        sweep(self.name,mat,rings,shade=shade)

    def folds(self, start, end, count, radius):
        # Rounded concertina pleats run into the smooth hinge socket.
        t = np.linspace(start,end,3*count+1)
        r = radius-7*np.cos(np.arange(len(t))*TAU/3)
        self.core('rubber',zip(t,r,.98*r),count=14)

    def panels(self, cuts, shape, top, hem):
        # Both longitudinal edges turn back into the liner. The end facets
        # follow the asymmetric cut of the plate rather than a level band.
        for a,b,n in cuts:
            angles = np.r_[a+.008,np.linspace(a+.038,b-.038,n),b-.008]
            recess = np.zeros_like(angles)
            recess[[0,-1]] = 9
            x,z = np.sin(angles),np.cos(angles)
            first, last = top(x,z), hem(x,z)
            rows = [self.at(spow(x,.79)*(w-recess), first+(last-first)*t,
                            spow(z,.77)*(d-recess)) for t,w,d in shape]
            for i in range(len(rows)-1):
                pair = np.array(rows[i:i+2])
                radial = pair-self.origin
                radial -= (radial@self.down)[...,None]*self.down
                edge = i in (0,len(rows)-2)
                mat = 'steel' if edge else 'armor'
                surface(self.name,mat,pair,wrap=False,out=radial,
                        shade=.87 if edge else 1)
            for index in (0,-1):
                line = np.array(rows)[:,index]
                inward = -unit(self.out*x[index]+self.front*z[index])
                tangent = unit(self.out*z[index]-self.front*x[index])
                surface(self.name,'iron',[line,line+inward*24],wrap=False,
                        out=tangent*(-1 if index==0 else 1))


def thigh(b):
    n = b.name
    b.core('black',[(-46,107,113),(22,151,153),(148,147,149),(335,151,157),
                    (374,133,137),(390,114,114),(b.length,111,115)])
    b.folds(37,235,7,160)
    b.folds(373,b.length-11,7,125)
    # The high outer cheek wraps the hip. The much deeper scallop inside
    # the leg exposes the soft folds and leaves room when running.
    cuts = [(-.91,-.11,6),(-.11,.89,7),(.89,2.43,9),(2.43,4.05,9),
            (4.05,TAU-.91,7)]
    b.panels(cuts, [(0,153,153),(.042,182,187),(.10,189,194),(.74,183,189),
                    (.922,171,174),(.969,169,171),(1,150,151)],
             lambda x,z:138-67*x+56*np.maximum(0,-x)+26*np.maximum(0,-z),
             lambda x,z:438-34*z+18*np.maximum(0,-x))
    cheek = [(-96,-75),(-60,-111),(78,-112),(108,-82),(117,88),
             (77,120),(-78,104),(-103,74)]
    p = b.at(195,223,-4)
    surround(n,'iron',p,b.front,b.down,b.out,cheek,[(.98,-55),(1.02,-9),(1,3)])
    surround(n,'armor',p,b.front,b.down,b.out,cheek,[(1,2),(.93,15),(.85,21)])
    surround(n,'steel',p,b.front,b.down,b.out,cheek,[(.8,17),(.73,31)],.86)
    for z in (-52,54):
        for t in (-62,61):
            lug(n,p+t*b.down+z*b.front+31*b.out,b.out,7)
    for x in (-.49,-.19,.23,.62):
        d = unit(b.front*np.cos(x)+b.out*np.sin(x))
        # Pins at the returned front edge, with the offset of the toe cut.
        t = 345-14*np.cos(x)
        lug(n,b.at(177*spow(np.sin(x),.79),t,182*spow(np.cos(x),.77)),d,7)
    for k in (-1,1):
        tube(n,'iron',[b.at(k*113,t,34) for t in (397,428,481,532)],
             [25,24,22,20],sides=10)


def knee(b):
    n = b.name
    ellipsoid(n,'rubber',b.origin,[126,121,125],rows=12,cols=20)
    for sign in (-1,1):
        axis = sign*b.out
        for x,r,h,mat in [(96,73,35,'iron'),(125,60,21,'steel'),(141,46,9,'black'),
                          (147,38,10,'iron')]:
            stud(n,mat,b.origin+x*axis,axis,r,h,sides=16,bevel=4)
        lug(n,b.origin+157*axis,axis,12)
    # A raised, inverted triangle with two folded cheeks and a pronounced
    # central ridge. Use individual facets so the knee catches the key light.
    shape = [(-163,-38),(-119,-84),(-82,-150),(82,-150),(119,-84),
             (163,-38),(119,-5),(18,102),(-18,102),(-119,-5)]
    p = b.at(0,0,169)
    surround(n,'black',p,b.out,b.down,b.front,shape,
             [(.84,-85),(1.055,-54),(1.06,-4),(.98,4)])
    surround(n,'steel',p,b.out,b.down,b.front,shape,
             [(1.04,-12),(1.01,1),(.935,14)],.91)
    ridge = np.array([p+.935*(x*b.out+t*b.down)+b.front*14 for x,t in shape])
    crest = np.vstack([ridge, b.at(0,-67,212),b.at(0,-2,236),b.at(0,79,194)])
    faces = [(0,1,11),(1,2,10),(2,3,10),(3,4,10),(4,5,11),(4,10,11),
             (10,1,11),(0,11,9),(5,6,11),(6,7,12),(9,12,8),(9,11,12),
             (11,6,12),(8,12,7)]
    mesh(n,'armor',crest,faces,out=b.front,flat=True,shade=1.07)
    for sign in (-1,1):
        lug(n,b.at(sign*57,-82,200),b.front,6.5)


def shin(b):
    n = b.name
    b.core('iron',[(-13,127,127),(80,155,151),(221,149,154),(364,132,134),
                   (456,128,132),(519,127,131),(b.length,111,119)],power=.82)
    b.folds(477,b.length-11,5,119)
    b.panels([(-.72,.72,9),(.72,2.2,9),(2.2,4.07,11),(4.07,TAU-.72,9)],
             [(0,139,138),(.059,168,179),(.165,169,179),(.32,157,173),
              (.704,142,155),(.89,145,155),(.946,155,166),(1,134,138)],
             lambda x,z:62+74*np.maximum(z,0)**8-29*np.abs(x),
             lambda x,z:493-42*np.maximum(z,0)**2+12*np.maximum(-z,0))
    # Open-backed shin channel with flanking rails and a recessed vent.
    for sign in (1,-1):
        axis = b.out*sign
        p = b.at(156*sign,163,18)
        face = [(-103,-77),(-69,-106),(62,-101),(94,-63),(85,32),
                (31,111),(-66,88),(-99,36)]
        surround(n,'iron',p,b.front,b.down,axis,face,[(.92,-58),(1,2),(.95,17)])
        surround(n,'armor',p,b.front,b.down,axis,face,[(.98,11),(.92,26),(.73,37)])
        lug(n,p+axis*37+b.front*26-b.down*38,axis,21,14)
        cut_box(n,'black',b.at(148*sign,320,51),b.front,b.down,axis,54,150,9,32,6)
        cut_box(n,'iron',b.at(154*sign,321,51),b.front,b.down,axis,30,132,6,12,3)
        for t,r in [(275,9),(369,8)]:
            lug(n,b.at(154*sign,t,52),axis,r)
    p = b.at(0,380,156)
    cut_box(n,'steel',p,b.out,b.down,b.front,110,39,5,13,3)
    cut_box(n,'bore',p+2*b.front,b.out,b.down,b.front,96,28,3,4,2)
    cut_box(n,'iron',p+3*b.front+6*b.down,b.out,b.down,b.front,91,9,2,3,1)
    b.core('armor',[(80,156,136),(96,170,161),(171,165,158),(185,152,136)],
           power=.76,shade=.93,offset=-24)
    p = b.at(0,132,-185)
    cut_box(n,'steel',p,b.out,b.down,-b.front,179,48,8,24,4)
    cut_box(n,'black',p-2*b.front,b.out,b.down,-b.front,146,26,4,6,2)
    for x in (-79,79):
        lug(n,p+x*b.out,-b.front,7)


def boot(j, side, sign):
    n = 'BoneFoot'+side+':boot'+side
    ankle = j['BoneFoot'+side]
    origin = ankle.copy()
    origin[1] = FLOOR
    out = X*sign
    def at(x, h, z):
        return origin+np.asarray(x)[...,None]*out+np.asarray(z)[...,None]*Z+np.asarray(h)[...,None]*Y

    # Wide toe, pinched arch and straight heel. Each tread block has a
    # real flat contact face, with the recess midway between toe and heel.
    profile = np.array([(0,457),(79,448),(127,425),(156,387),(172,313),
                        (175,232),(163,140),(151,64),(156,-67),(137,-143),
                        (74,-186),(0,-192)],float)
    perimeter = np.vstack((profile,profile[-2::-1]*[-1,1]))
    curve = CubicSpline(np.linspace(0,1,len(perimeter)),perimeter,bc_type='periodic')
    theta = np.arange(42)/42
    x,z = curve(theta).T
    def rim(h, scale):
        return at(x*scale,h+14*np.exp(-((z-55)/78)**2),z*scale)
    sweep(n,'rubber',[rim(14,.97),rim(22,1.012),rim(59,1),rim(83,.94)])
    sweep(n,'steel',[rim(54,1),rim(61,1.021),rim(75,1.017),rim(84,.977),
                     rim(88,.949)],shade=.88,caps=False)
    for k in range(18):
        a,b = curve((k+np.linspace(-.46,.46,5))/18).T
        arch = 11*np.exp(-((b-56)/80)**2)
        shell = [at(a*w,arch+h,b*w) for h,w in
                 [(1,.82),(0,1.04),(7,1.064),(50,1.064),(59,1.018),(59,.89)]]
        sweep(n,'iron',np.swapaxes(shell,0,1),flat=True,shade=.89)
    # Chevron tread, plus two independent bearing pads along the sides.
    for i in range(7):
        level = -125+i*81
        for k in (-1,1):
            pts = [(4,level+16),(103,level-13),(108,level+29),(7,level+58)]
            plate(n,'black',[at(k*x,0,z) for x,z in pts],-Y*24,3,shade=.91)

    # Continuous midsole beneath the segmented toe casting.
    sweep(n,'iron',[rim(68,.965),rim(103,.937),rim(132,.871),rim(149,.765)])
    for k in (-1,1):
        axis = k*out
        p = ankle+axis*116
        for mat,offset,r,h in [('black',-20,78,64),('armor',31,74,30),
                               ('steel',55,61,13),('iron',65,47,9)]:
            stud(n,mat,p+axis*offset,axis,r,h,sides=16,bevel=5)
        stud(n,'black',p+axis*73,axis,23,5,sides=10,bevel=2)
        stud(n,'steel',p+axis*78,axis,11,2,sides=8,bevel=1)

    def arch_ring(centre, width, spring, rise, tilt=0):
        a = np.linspace(-np.pi/2,np.pi/2,20)
        return at(width*spow(np.sin(a),.77),spring+rise*np.cos(a)**.77,centre+tilt*np.cos(a))

    def arch_skin(mat,rows,shade=1):
        p = np.array([arch_ring(*r) for r in rows])
        normals = p-at(0,0,p[...,2]-origin[2])
        surface(n,mat,p,out=normals,wrap=False,shade=shade)
        for i in (0,-1):
            surface(n,'iron',[p[:,i],p[:,i]-Y*32],wrap=False,out=-out*np.sign(i+.5))

    # Bellows below the rolled blue metatarsal guard. The arch is carried
    # around the whole ankle and has a return where it meets both hinge pins.
    h = ankle[1]-FLOOR
    ellipsoid(n,'rubber',ankle,[126,124,146],rows=10,cols=18)
    arch_skin('iron',[(-159,125,101,132),(-52,145,124,159),
                      (52,156,114,163),(174,152,96,136),(317,144,92,82)])
    for z0 in (218,251,282):
        arch_skin('black',[(z0-4,153,92,131-(z0-208)*.45),
                           (z0+4,153,92,147-(z0-208)*.45)],.83)
    toe = [(265,144,88,103),(281,155,84,111),(352,159,84,101),
           (402,137,84,84),(432,109,83,69),(443,81,78,46),(443,75,73,11)]
    arch_skin('armor',toe,1.05)
    for sign_x in (-1,1):
        tube(n,'iron',[at(74*sign_x,y,z) for y,z in
                      [(191,279),(175,352),(154,401),(133,429),(102,443)]],
             3,sides=7)
        lug(n,at(90*sign_x,138,421),unit(.6*Y+Z),7)
    arch_skin('iron',[(14,157,h-96,175),(36,160,h-111,191),
                      (214,164,106,151),(232,150,104,127)])
    arch_skin('blue',[(17,156,h-82,185),(27,160,h-92,198),
                      (63,164,h-110,192),(171,168,129,159,-9),
                      (210,169,114,154,-13),(217,163,108,137,-12)])
    arch_skin('steel',[(205,170,115,154,-13),(210,171,114,155,-13),
                       (218,164,108,137,-12)],.89)
    cut_box(n,'iron',at(0,131,-157),out,Y,-Z,229,91,18,74,7)
    cut_box(n,'armor',at(0,143,-165),out,Y,-Z,182,65,14,14,4)
    for sign_x in (-1,1):
        lug(n,at(75*sign_x,139,-165),-Z,7)


def build(j, shin_builder=shin):
    waist(j)
    for side,sign in (('R',-1),('L',1)):
        hip, pivot, ankle = (j[key+side] for key in ('BoneLeg','BoneCalf','BoneFoot'))
        thigh(Segment('BoneLeg'+side+':thigh'+side,hip,pivot,sign))
        lower = Segment('BoneCalf'+side+':shin'+side,pivot,ankle,sign)
        knee(lower)
        shin_builder(lower)
        boot(j,side,sign)
