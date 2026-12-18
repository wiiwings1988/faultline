"""M12 B. Sloping cast shells and conforming fittings in the carry pose, mm."""
import numpy as np
from crest import outlines, refine
from sculpt import surface, unit, spow, stud, mesh, ellipsoid, tube

# The two small shoulder castings use mirrored geometry but distinct fixtures.
# Angle runs from the leading edge towards the outside. The cut edge dips
# over the upper-arm pivot and then rises again over the flexible socket.
class Shell:
    def __init__(self, side, pivot):
        self.sign = -1 if side == 'R' else 1
        self.pivot = pivot
        self.part = f'BoneArm{side}:pauldron{side}'

    def skin(self, angle, height):
        a, h = np.broadcast_arrays(angle, height)
        x, z = spow(np.sin(a), .91), spow(np.cos(a), .91)
        # High inside cheek, broad forward brow, pointed outside corner.
        edge = np.interp(x, [-1, -.82, -.47, .42, .62, .94, 1],
                        [-74, -80, -109, -191, -198, -145, -142])
        edge -= 23 * np.maximum(-z, 0)
        t = h * np.pi/2
        radial = np.cos(t)
        u = 56 - 88*np.sin(t) + 283*radial*x
        v = edge + (170-edge)*np.sin(t)
        w = 12*radial + 310*radial*z
        return self.pivot + np.stack([u*self.sign, v, w], axis=-1)

    def normal(self, a, h):
        tangent = self.skin(a+.0005, h)-self.skin(a-.0005, h)
        slope = self.skin(a, h+.0005)-self.skin(a, h-.0005)
        return self.sign * unit(np.cross(tangent, slope))

    def point(self, a, h, lift=0.):
        return self.skin(a, h)+lift*self.normal(a, h)

    def dome(self):
        key = self.part
        angles = np.arange(56)*(2*np.pi/56)
        # Separate inside shell, rolled metal lip and dark edge gasket.
        def ring(h, offset):
            return self.point(angles, h, offset)
        def strip(material, profile, sense=1, shade=1):
            p = np.stack([ring(h, lift) for h, lift in profile])
            along = np.roll(p, -1, axis=1)-np.roll(p, 1, axis=1)
            out = unit(np.cross(along, np.gradient(p,axis=0))) * self.sign * sense
            surface(key, material, p, out=out, shade=shade)
        strip('blue',[(h,0) for h in np.linspace(.085,.999,18)]+[(1.,0)])
        strip('steel',[(.074,6),(.079,5),(.085,0)], shade=1.12)
        strip('armor',[(.012,6),(.074,6)])
        strip('steel',[(.002,0),(.012,6)])
        strip('iron',[(.002,-22),(.002,0)],shade=.77)
        strip('rubber',[(-.041,-28),(-.035,-17),(.001,-16)])
        strip('iron',[(-.041,-28),(.001,-34),(.16,-36),(.34,-38),
                      (.55,-40),(.74,-42),(.90,-43),(.999,-43)],sense=-1,shade=.67)
        ellipsoid(key,'iron',self.pivot+[self.sign*4,-70,-5],
                  [189,199,203],rows=10,cols=20,shade=.75)
        for a in (-.67,.18,.94,1.88,2.58,3.27,3.88):
            stud(key,'iron',self.point(a,.044,5),self.normal(a,.044),5.6,3.6,sides=8)
        # Short chips, never a black grid across the lacquer.
        for a,h,da,dh in [(.95,.29,.13,.062),(.99,.272,.072,.035),
                          (-.29,.16,.046,.014),(1.79,.41,.098,.065),
                          (2.17,.15,.085,.033),(2.95,.315,.11,-.038)]:
            dots=[self.point(a+da*t,h+dh*t,.7) for t in np.linspace(0,1,6)]
            tube(key,'steel',dots,[.2,1.7,1.2,.16],sides=5)

    def pad(self, height, shift):
        # Two independent curved sacrificial plates. Sample front and return
        # as strips to follow the shell even in the upper half of the dome.
        key = self.part
        def coord(x,y):
            return (.366+shift+x*.00362, height+y*.00199)
        def at(x,y,lift):
            return self.point(*coord(x,y),lift)
        def row(y,w,lift):
            return np.array([at(x,y,lift) for x in np.linspace(-w,w,13)])
        for mat,lo,hi,border in [('iron',-3,9,4),('white',8,24,0)]:
            outline = [(-44-border,84+border),(-26,104+border),(26,104+border),(44+border,84+border)]
            front = np.array([row(y,w,hi) for y,w in outline])
            back = np.array([row(y,w,lo) for y,w in outline])
            surface(key,mat,front,out=front-self.pivot,wrap=False)
            for rim,base in [(front[0],back[0]),(front[-1],back[-1]),
                             (front[:,0],back[:,0]),(front[:,-1],back[:,-1])]:
                surface(key,mat,[base,rim],wrap=False,out=rim-at(0,0,hi),flat=True,shade=.8)
        a,h=coord(-52,0)
        n=self.normal(a,h)
        for material,r,depth,lift,sides in [('iron',28,7,21,20),('steel',22,6,27,16),
                                            ('black',15,4,32,8),('iron',10,3,35,6)]:
            stud(key,material,self.point(a,h,lift),n,r,depth,sides=sides)
        a,h=coord(77,-4)
        stud(key,'steel',self.point(a,h,22),self.normal(a,h),5.8,4.2,sides=8)

    def insignia(self):
        # The common crest triangulation preserves the cutout in the A.
        for outline, index in outlines():
            xy, _, tris, rim = refine(np.asarray(outline), index, steps=2)
            a, h = .435+xy[:,0]*.0164, .355+xy[:,1]*.0093
            vertices = self.point(a,h,7)
            mesh(self.part,'white',vertices,tris,out=self.normal(a,h))
            base = self.point(a[rim],h[rim],-2)
            surface(self.part,'steel',[base,vertices[rim]],
                    out=base-base.mean(0),flat=True,shade=.73)


def build(stand):
    for side in 'RL':
        shell=Shell(side,stand['BoneArm'+side])
        shell.dome()
        if side=='R':
            shell.pad(.455,.058)
            shell.pad(.224,0)
        else:
            shell.insignia()
