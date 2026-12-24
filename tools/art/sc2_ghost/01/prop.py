"""01A costume prop. Visible game geometry only, in the local frames of the rig.

Profile coordinates follow Ghost-01A-Fit-v2, with the origin at (124,145)
on the upper study. One drawing unit becomes .001 Blender units. +X points
forward, +Y to the wearer's left. No character pose or scene setup lives here.
"""
from math import cos, sin, pi

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon


def _corner(x0, z0, x1, z1, c):
    return [(x0 + c, z0), (x1 - c, z0), (x1, z0 + c), (x1, z1 - c),
            (x1 - c, z1), (x0 + c, z1), (x0, z1 - c), (x0, z0 + c)]


def _slot(x, z, w, h, steps=6):
    a, r = (w - h) / 2, h / 2
    return [(x + side * (a + r * cos(t)), z + side * r * sin(t))
            for side in (1, -1) for i in range(steps + 1)
            for t in [pi * (i / steps - .5)]]


def _winding(loop, positive):
    area = sum(a * d - b * c for (a, b), (c, d) in zip(loop, loop[1:] + loop[:1]))
    return loop if (area > 0) == positive else loop[::-1]


class _Shell:
    """One rigid part with several material islands and a shared chamfer."""
    def __init__(self, owner, mat):
        self.owner, self.mat = owner, mat
        self.v, self.faces, self.paint = [], [], []

    def face(self, color, *indices):
        self.faces.append(indices)
        self.paint.append(color)

    def panel(self, color, outline, width, y=0, holes=(), inside='rubber'):
        # Front face points to -Y. Interior walls run the reverse way.
        loops = [_winding(outline, True)] + [_winding(hole, False) for hole in holes]
        flat = [p for loop in loops for p in loop]
        offset, n = len(self.v), len(flat)
        self.v.extend((x, s, z) for s in (y-width/2, y+width/2) for x, z in flat)
        if holes:
            rings = [[Vector((a, b, 0)) for a, b in loop] for loop in loops]
            ids = {tuple(p): i for i, p in enumerate(p for r in rings for p in r)}
            for tri in tessellate_polygon(rings):
                i, j, k = [p if isinstance(p, int) else ids[tuple(p)] for p in tri]
                a, b = flat[i]
                c, d = flat[j]
                e, f = flat[k]
                signed = (c-a)*(f-b) - (d-b)*(e-a)
                if abs(signed) < 1e-6:
                    continue
                if signed < 0:
                    j, k = k, j
                self.face(color, offset+i, offset+j, offset+k)
                self.face(color, offset+n+k, offset+n+j, offset+n+i)
        else:
            self.face(color, *range(offset, offset+n))
            self.face(color, *reversed(range(offset+n, offset+2*n)))
        for index, loop in enumerate(loops):
            for j in range(len(loop)):
                a, b = offset+j, offset + (j+1) % len(loop)
                self.face(inside if index else color, b, a, a+n, b+n)
            offset += len(loop)

    def box(self, color, x0, z0, x1, z1, width, cut=1, y=0):
        self.panel(color, _corner(x0, z0, x1, z1, cut), width, y)

    def drum(self, color, axis, center, length, r, sides=12):
        # Axis-aligned turned cosmetics. The end rings use right-handed axes.
        a = 'xyz'.index(axis)
        first = len(self.v)
        for h in (-length/2, length/2):
            for j in range(sides):
                t = (j + .5) * 2 * pi / sides
                p = list(center)
                p[a] += h
                p[(a+1) % 3] += r * cos(t)
                p[(a+2) % 3] += r * sin(t)
                self.v.append(p)
        self.face(color, *reversed(range(first, first+sides)))
        self.face(color, *range(first+sides, first+2*sides))
        for j in range(sides):
            s, q = first+j, first+(j+1) % sides
            self.face(color, s, q, q+sides, s+sides)

    def pins(self, points, width, radius=3.4):
        for x, z in points:
            self.drum('black', 'y', (x, 0, z), width+1.4, radius, 8)
            self.drum('brass', 'y', (x, 0, z), width+2.3, radius*.57, 6)

    def finish(self, name, chamfer=0, wear='edge'):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(c*.001 for c in v) for v in self.v], [], self.faces)
        slots = list(dict.fromkeys(self.paint + ([wear] if chamfer else [])))
        for key in slots:
            mesh.materials.append(self.mat[key])
        for poly, color in zip(mesh.polygons, self.paint):
            poly.material_index = slots.index(color)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        collection = self.owner.users_collection[0] if self.owner.users_collection else bpy.context.collection
        collection.objects.link(obj)
        obj.parent = self.owner
        if chamfer:
            mod = obj.modifiers.new('Cast rim', 'BEVEL')
            mod.width = chamfer * .001
            mod.segments = 1
            mod.limit_method = 'ANGLE'
            mod.angle_limit = .35
            mod.material = slots.index(wear)
            mod.harden_normals = True


def build(gun, base, legs, feet, mat):
    """Mount the mesh islands on six independently animated parent frames."""
    rear, grip, shroud = (_Shell(gun, mat) for _ in range(3))
    trim, optic, spine = (_Shell(gun, mat) for _ in range(3))

    # Shoulder contact, recessed cheek panel and the diagonal negative space.
    rear.box('rubber', 0, -86, 51, 64, 60, 10)
    rear.box('iron', 24, -85, 53, 63, 64, 6)
    rear.box('steel', 47, -67, 80, 55, 66, 8)
    rear.box('iron', 68, -63, 115, 39, 48, 5)
    rear.box('rubber', 68, 26, 135, 56, 61, 7)
    rear.panel('steel', [(85,-63),(162,-63),(214,-10),(278,-10),(287,-4),
                         (287,40),(157,40),(150,46),(125,46),(97,16),(97,-37),(85,-49)],
               56, holes=[[(145,-34),(152,-34),(198,6),(187,21),(145,21)]], inside='iron')
    trim.pins([(107,12),(108,-46),(272,13)],56)
    trim.pins([(58,39),(58,-45)],66)
    for z in (-60,-29,2,33):
        trim.box('black', 1,z-4,14,z+4,61,1)
    rear.finish('G1 · butt and cheek',2.2)

    # The glove grips the darker swept stem. Separate team-colored upper cap.
    grip.panel('iron', [(256,-103),(245,-94),(265,-54),(282,-29),(281,-11),
                        (274,-4),(282,24),(438,24),(438,-22),(329,-22),
                        (315,-47),(322,-52),(310,-58),(295,-103)],36)
    grip.panel('rubber',[(243,-96),(248,-91),(299,-97),(297,-108),(250,-105)],40)
    grip.panel('iron',[(304,1),(430,1),(430,-24),(412,-24),(395,-50),
                       (332,-50),(317,-44),(314,-34)],17,
               holes=[_corner(330,-44,390,-7,7)],inside='iron')
    grip.panel('blue',[(294,7),(296,42),(300,48),(451,48),(462,31),
                       (459,8),(341,8),(335,3),(298,3)],65)
    trim.pins([(306,36),(306,15),(444,22)],65)
    grip.finish('G1 · grip and team cap',1.7,'steel')

    # Continuous open bridge, three genuine through-slots in the outer casing.
    shroud.panel('steel',[(412,-1),(420,10),(456,10),(466,32),(842,32),(847,24),
                         (847,-13),(840,-20),(704,-20),(693,-34),(492,-34),
                         (479,-44),(420,-44),(412,-38)],62,
                  holes=[_slot(x,4,83,17) for x in (536,652,772)],inside='black')
    shroud.panel('steel',[(409,48),(437,57),(464,87),(797,87),(806,83),
                          (841,34),(811,30),(788,69),(477,69),(464,51),(471,31),(452,31)],27)
    trim.pins([(430,-21),(429,0),(832,20),(832,-10)],62,4.1)
    trim.pins([(477,78),(798,77)],27,3.2)
    trim.box('rubber',590,72,622,84,28,4)
    trim.box('amber',597,75,615,81,29,2)
    for side in (-1,1):
        trim.box('iron',494,-32,690,-20,1.8,2,side*31.3)
    shroud.finish('G1 · three ports and bridge',1.4)

    spine.drum('iron','x',(994,0,14),308,18,12)
    for a,b,r,c in [(842,854,21,'rubber'),(1139,1161,23,'steel'),
                    (1160,1188,19,'black'),(1165,1182,22,'iron'),(1185,1197,21,'steel')]:
        spine.drum(c,'x',((a+b)/2,0,14),b-a,r,12)
    spine.panel('steel',_corner(1191,-14,1290,43,6),55,
                holes=[_corner(1220,1,1271,28,5)],inside='black')
    # Dark inset at the square nose, framed by four short edge bands.
    trim.box('black',1289,-6,1290.5,35,38,0.35)
    trim.pins([(1202,32),(1202,-4)],55,2.8)
    spine.finish('G1 · long front profile',1.8)

    optic.box('iron',308,46,406,63,41,3)
    optic.box('rubber',329,59,373,81,34,3)
    # Axis height .097, eyecup at .271. Lens colors stay separate from team paint.
    for a,b,r,c in [(271,284,22,'rubber'),(283,296,22,'iron'),(296,324,24,'steel'),
                    (323,329,23,'rubber'),(329,370,22,'iron'),(370,398,24,'steel'),
                    (398,403,23,'black'),(403,426,24,'iron'),(425,432,24,'steel'),
                    (432,433,20,'black'),(433,434,17,'amber')]:
        optic.drum(c,'x',((a+b)/2,0,97),b-a,r,16)
    optic.drum('black','x',(271,0,97),.55,17,16)
    for c,r,h in [('steel',13,50),('black',10,52),('iron',8,53)]:
        optic.drum(c,'y',(347,0,94),h,r)
    optic.drum('rubber','z',(351,0,119),7,16,16)
    optic.drum('steel','z',(351,0,124),5,15,16)
    trim.pins([(317,55),(397,55)],41,3)
    optic.finish('G1 · amber optic',.6,'steel')
    trim.finish('G1 · seams and studs',.26,'iron')

    socket = _Shell(gun, mat)
    socket.panel('iron',[(700,-16),(773,-16),(759,-34),(712,-34)],37)
    socket.drum('steel','z',(735,0,-32),9,20,12)
    socket.finish('G2 · upper saddle',.7,'steel')
    hub = _Shell(base,mat)
    hub.drum('rubber','z',(0,0,6),4,19,12)
    hub.drum('steel','y',(0,0,0),34,17,12)
    hub.finish('G2 · support',.6)
    for sign in (-1,1):
        label = 'L' if sign == 1 else 'R'
        strut = _Shell(legs[sign], mat)
        strut.drum('iron','y',(0,0,0),18,13)
        strut.drum('steel','y',(0,0,0),20,7)
        strut.drum('brass','y',(0,0,0),21,3.4,8)
        strut.box('iron',-10,-176,10,-5,18,2)
        strut.box('steel',-13,-39,13,-13,21,3)
        strut.box('steel',-7,-153,7,-38,19,1)
        strut.box('iron',-13,-171,13,-150,24,3)
        strut.box('rubber',-11,-189,11,-170,20,2)
        strut.drum('steel','y',(0,0,-185),23,8)
        strut.finish('G2 · rail '+label,1.2)
        shoe = _Shell(feet[sign], mat)
        shoe.box('rubber',-26,0,26,8,36,2)
        shoe.panel('steel',[(-25,7),(25,7),(20,18),(-20,18)],35)
        shoe.drum('iron','y',(0,0,13),30,5,10)
        shoe.finish('G2 · foot '+label,1)
