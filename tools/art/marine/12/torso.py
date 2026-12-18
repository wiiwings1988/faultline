"""12 B. Closed pressure helmet and the upper chassis in bind space.

All measurements are millimetres, +Y up and +Z forward. The head's axis is
near the opening at the base of the helmet. The seat, louvres and rear arches
remain with the upper spine when that independent dome turns.
"""
import numpy as np
from sculpt import xyz, unit, spow, surface, sweep, plate, stud, tube

X, Y, Z = np.eye(3)
HELMET = 'BoneHead:helmet'
CHEST = 'BoneSpine02:breast'
SEAT = 'BoneSpine02:collar'
PACK = 'BoneSpine02:pack'


def angles(n):
    return np.arange(n) * (2*np.pi/n)


def cut_rect(w, h, cut):
    return xyz([[-w+cut, -h], [w-cut, -h], [w, -h+cut], [w, h-cut],
                [w-cut, h], [-w+cut, h], [-w, h-cut], [-w, -h+cut]])


def flat(part, mat, center, right, up, normal, outline, depth, bevel, gain=1.):
    face = center + xyz(outline) @ np.stack([right, up])
    plate(part, mat, face, normal*depth, bevel, shade=gain)


def pin(part, p, n, r, metal='steel'):
    stud(part, 'black', p-2*n, n, r*1.15, 2.9, sides=10, bevel=.45)
    stud(part, metal, p+.6*n, n, r, 2.6, sides=8, bevel=.84)
    stud(part, 'iron', p+3*n, n, r*.47, .54, sides=6, bevel=0)


def turned(part, center, right, up, normal, start, steps, n):
    """Annular profile. Keep the normals discontinuous at the turned lips."""
    a = angles(n)
    radial = np.outer(np.cos(a), right)+np.outer(np.sin(a), up)
    r, z = start
    for label, r1, z1 in steps:
        # In the radius / axial plane the path runs up the outer cylinder,
        # in over the bezel and down into the socket.
        ref = (z1-z)*radial+(r-r1)*normal
        surface(part, label, [center+r*radial+z*normal,
                              center+r1*radial+z1*normal], out=ref)
        r, z = r1, z1


def pressure_dome(j):
    pivot = xyz(j['BoneHead'])
    # Tip the opening slightly skyward. The brow, not the chin seal, is
    # the highest point. The crown is indexed by its real outside diameter.
    forward = unit([0., .106, 1.])
    up = unit(np.cross(forward, X))
    center = pivot + xyz([0., 2350.-pivot[1]-169., 27.])
    a = angles(64)
    x = spow(np.cos(a), .95)
    y = spow(np.sin(a), .96)

    def section(d, w, h):
        return center+forward*d+np.outer(x*w, X)+np.outer(y*h, up)

    # Blue pressure shell continues around the rear. The pole is recessed in
    # a dark machined plug, with a metal return at the front aperture.
    shell = [(-227, 23, 19), (-224, 43, 38), (-211, 76, 67),
             (-194, 104, 95), (-170, 129, 119), (-143, 147, 136),
             (-114, 160, 149), (-84, 167, 158), (-55, 171, 164),
             (-30, 172, 167), (-12, 172, 168), (9, 171, 167)]
    sweep(HELMET, 'blue', [section(*q) for q in shell], caps=False, shade=.91)
    stud(HELMET, 'iron', center-forward*220, -forward, 26, 9, sides=24, bevel=2)
    bands = [
        ('iron', 10, 175, 168), ('steel', 18, 177, 168),
        ('armor', 38, 176, 165), ('steel', 46, 169, 157),
        ('black', 47, 161, 149), ('iron', 57, 161, 149),
        ('steel', 65, 154, 141), ('iron', 69, 150, 137),
        ('black', 70, 143, 132), ('rubber', 67, 136, 124),
        ('black', 58, 135, 121)]
    last = section(*shell[-1])
    for mat, d, w, h in bands:
        edge = section(d, w, h)
        # The centre of the deep return points toward the glass rather
        # than away from it. The rolled edge has a separate polished face.
        if d <= 67 and w <= 136:
            out = center+forward*280-edge
        else:
            out = edge-center
        surface(HELMET, mat, [last, edge], out=out)
        last = edge

    # The visor is a continuous convex lens. Keep the specular reflection
    # live, modulating only the darker lower portion of the gold substrate.
    phi = np.linspace(-.043, np.pi/2, 22)[:, None, None]
    radial = np.outer(x*142., X)+np.outer(y*132., up)
    local = np.cos(phi)*radial+np.sin(phi)*forward*146.
    lens = center+forward*61.+local
    light = .47+.67/(1.+np.exp(-(local[..., 1]+23.)/32.))
    surface(HELMET, 'gold', lens, out=local, shade=light)

    # Trunnions and ear sockets belong to the helmet, not the fixed white
    # arches behind them. A narrow black washer separates the two metals.
    for side in (-1, 1):
        n = X*side
        base = center+side*153*X-43*up+11*forward
        stud(HELMET, 'black', base-n*9, n, 56, 28, sides=30, bevel=5)
        turned(HELMET, base, Y, Z, n, (46, 10), [
            ('iron', 51, 17), ('armor', 51, 33), ('steel', 47, 37),
            ('brass', 37, 40), ('iron', 32, 36), ('black', 31, 22)], 28)
        stud(HELMET, 'armor', base+16*n, n, 29, 19, sides=20, bevel=3)
        pin(HELMET, base+35*n, n, 11, 'brass')
        # Short visible facets of the rim, spaced along the brow.
        for t in (.41, 1.02):
            normal = unit(np.cos(t)*n+np.sin(t)*up)
            tip = center+27*forward+176*np.cos(t)*n+167*np.sin(t)*up
            stud(HELMET, 'iron', tip-5*normal, normal, 4.4, 7, sides=8, bevel=1.1)


def seat(base):
    # The fixed race descends under the front of the chin. The rear arc
    # bears on the pressure case, the outer flanks rise toward the ears.
    def ring(a, width, depth, floor):
        lift = 46*(1-np.cos(a))+44*np.sin(a)**2
        return base+np.stack([width*np.sin(a), floor+lift, 84+depth*np.cos(a)], axis=-1)

    a = angles(64)
    def shell(mat, rows, gain=1.):
        sweep(SEAT, mat, [ring(a, *r) for r in rows], caps=False, shade=gain)

    # Neck seal is the flexible volume between the low collar and the
    # moving helmet. Its cross sections are deliberately inside the race.
    sweep(SEAT, 'rubber', [base+np.stack([w*np.sin(a), y+16*np.sin(a)**2,
          106+d*np.cos(a)], axis=-1) for y, w, d in [
          (1880, 156, 166), (1946, 172, 170), (1993, 167, 170),
          (2031, 164, 159), (2077, 134, 131)]], shade=.85)
    shell('iron', [(191, 179, 1896), (239, 206, 1914), (259, 222, 1933),
                   (257, 227, 1970), (237, 212, 1983)])
    shell('steel', [(237, 212, 1983), (228, 203, 1992)])
    shell('black', [(228, 203, 1992), (202, 187, 1992), (199, 186, 2007)])
    shell('armor', [(199, 186, 2007), (187, 180, 2013)])
    # Close the return against the inner throat.
    steps = [(187, 180, 2013), (164, 163, 2013), (156, 153, 2004),
             (150, 155, 1920), (191, 179, 1896)]
    for p, q in zip(steps, steps[1:]):
        rows = np.array([ring(a, *p), ring(a, *q)])
        outward = np.stack([-np.sin(a), np.ones_like(a)*.18, -np.cos(a)], axis=1)
        surface(SEAT, 'iron', rows, out=-Y if q == steps[-1] else outward)

    # Individual replaceable segments on the upper edge of the seat. These
    # are curved blocks with side walls, not overlapping ribs or painted lines.
    for k in range(14):
        t = (k+np.linspace(-.481, .481, 6))*(2*np.pi/14)
        rows = [ring(t, *q) for q in [
            (165, 165, 1996), (194, 188, 1997), (200, 190, 2002),
            (201, 189, 2020), (196, 185, 2026), (177, 166, 2026),
            (171, 161, 2021), (169, 162, 2006)]]
        sweep(SEAT, 'steel' if k % 3 else 'armor', np.stack(rows, axis=1), flat=True, shade=.87)
    for side in [-1, 1]:
        # Armoured clasp sweeps from the low centre to the lateral return.
        t = side*np.linspace(.398, 1.495, 13)
        profile = [(213, 194, 1918), (255, 226, 1925), (269, 233, 1939),
                   (269, 232, 1982), (254, 219, 1995), (225, 195, 1994),
                   (213, 190, 1984), (207, 183, 1937)]
        sweep(SEAT, 'armor', np.stack([ring(t, *q) for q in profile], axis=1), flat=True)
        t = .642*side
        n = unit([np.sin(t), -.1, np.cos(t)])
        right = unit(np.cross(Y, n))
        up = unit(np.cross(n, right)+.26*side*right)
        center = ring(t, 270, 234, 1957)
        flat(SEAT, 'black', center+3*n, right, up, n, cut_rect(32, 13, 6), 11, 3)
        flat(SEAT, 'brass', center+5*n, right, up, n, cut_rect(21, 5, 2), 5, 1.2, .9)


def latch(center, side):
    # Flush steel plug inside a deep, stepped counterbore. The screwdriver
    # slot is a gap in the cap, showing the dark washer behind both halves.
    n = unit([side*.31, .042, 1.])
    u = unit(np.cross(Y, n))
    v = np.cross(n, u)
    stud(CHEST, 'black', center-6*n, n, 51, 20, sides=32, bevel=4)
    turned(CHEST, center, u, v, n, (46, 7), [
        ('iron', 48, 11), ('armor', 48, 18), ('steel', 44, 22),
        ('steel', 40, 23), ('iron', 36, 19), ('black', 36, 12)
    ], 32)
    u, v = .9928*u+.1197*side*v, -.1197*side*u+.9928*v
    for s in (-1, 1):
        t = np.linspace(.12, np.pi-.12, 16)
        half = np.outer(np.cos(t)*33., v)+s*np.outer(np.sin(t)*33., u)
        plate(CHEST, 'steel', center+22*n+half, n*12, 3.1)
    for s in (-1, 1):
        stud(CHEST, 'iron', center+20*n+42*s*u, n, 3.7, 4, sides=6, bevel=.8)


def breast(base):
    a = angles(32)
    # Wide upper bearing, scalloped arm wells, narrow stepped return at the
    # waist. Keep the lower lip clear of the belt as the upper spine pitches.
    def hull(y, width, front, rear, raise_side, taper):
        q = spow(np.cos(a), taper)
        return base+np.stack([width*spow(np.sin(a), taper),
                             y+raise_side*np.sin(a)**2,
                             np.where(q >= 0, front, rear)*q], axis=1)

    rows = [(1527, 283, 211, 186, 18, .72), (1535, 304, 218, 196, 16, .71),
            (1568, 315, 224, 212, 17, .7), (1622, 315, 233, 223, 24, .72),
            (1681, 328, 241, 235, 25, .71), (1756, 331, 250, 239, 19, .67),
            (1847, 313, 257, 225, 26, .69), (1910, 290, 267, 217, 20, .75),
            (1970, 272, 255, 200, 12, .77), (2022, 222, 211, 196, 7, .79),
            (2041, 182, 185, 171, 3, .82)]
    sweep(CHEST, 'iron', [hull(*row) for row in rows], shade=.82)
    # Two black seals are exposed between the lower cast ribs.
    for i, y in enumerate([1544, 1590]):
        w, d = 320+i*5, 229+i*10
        sweep(CHEST, 'black', [hull(y+t, w+k, d+k, 209+i*9+k, 17, .7)
                               for t, k in [(-10, -17), (0, 1), (25, 2), (30, -7)]])
        sweep(CHEST, 'iron', [hull(y+t, w+k, d+k, 209+i*9+k, 17, .7)
                              for t, k in [(0, -11), (4, 2), (12, 3), (15, -3)]])
        flat(CHEST, 'armor', base+[0., y+5, d+13], X, Y, Z, cut_rect(76+i*13, 16, 8), 23, 4, .86)

    # Inner rib and recessed rack between the two fastened breast plates.
    def middle(mat, points, z, thickness, bevel, shade=1.):
        flat(CHEST, mat, base+z*Z, X, Y, Z, points, thickness, bevel, shade)
    middle('armor', [(-150, 1954), (150, 1954), (111, 1738), (78, 1644),
                     (-78, 1644), (-111, 1738)], 280, 74, 10)
    middle('iron', [(-126, 1924), (126, 1924), (82, 1670), (59, 1649),
                    (-59, 1649), (-82, 1670)], 305, 38, 7)
    middle('black', [(-111, 1910), (111, 1910), (64, 1681), (48, 1671),
                     (-48, 1671), (-64, 1681)], 309, 21, 4)
    for y, width in [(1869, 103), (1817, 93), (1765, 82), (1713, 70)]:
        # The back of every louvre terminates within the black recess.
        def edge(t):
            return base+[t*width, y, 0.]
        yz = xyz([[-20, 302], [9, 303], [14, 310], [5, 337], [-3, 339], [-17, 319]])
        plate(CHEST, 'iron', edge(1)+yz @ np.stack([Y, Z]), 2*width*X, 2.6, shade=1.08)
        middle('steel', [(-width, y+5), (width, y+5), (width-8, y-2),
                         (-width+8, y-2)], 341, 12, 1.65)
    middle('armor', [(-131, 1959), (131, 1959), (141, 1935),
                     (111, 1903), (-111, 1903), (-141, 1935)], 328, 63, 7)
    middle('iron', [(-114, 1947), (114, 1947), (101, 1923),
                    (-101, 1923)], 330, 12, 3)
    middle('steel', [(-105, 1922), (105, 1922), (95, 1914),
                     (-95, 1914)], 333, 12, 2, .89)
    middle('iron', [(-93, 1668), (93, 1668), (75, 1621),
                    (0, 1601), (-75, 1621)], 275, 67, 8)
    middle('steel', [(-75, 1651), (75, 1651), (61, 1638),
                     (-61, 1638)], 277, 14, 2.6, .86)

    for side in (-1, 1):
        # The two large triangular faces share one true seating plane with
        # the plugs. Subordinate plates wrap around the two arm wells.
        def point(x, y, dz=0.):
            return base+[x*side, y, 359.-x*.31-(y-1800)*.042+dz]

        n = unit([side*.31, .042, 1.])
        cheek = [(67, 1695), (115, 1886), (161, 1941), (218, 1957),
                 (270, 1902), (314, 1815), (233, 1661),
                 (202, 1639), (152, 1645), (114, 1680)]
        center = point(187, 1790)
        front = xyz([point(x, y) for x, y in cheek])
        for scale, offset, thickness, mat, bevel, gain in [
                (1.106, -57, 123, 'black', 12, 1.),
                (1.064, -30, 88, 'iron', 12, 1.),
                (1.0, 0, 76, 'armor', 13, 1.13)]:
            plate(CHEST, mat, center+scale*(front-center)+offset*n, n*thickness, bevel, shade=gain)
        for y in [1870, 1751]:
            latch(point(184, y), side)
        for x, y in [(105, 1709), (167, 1919), (241, 1900),
                     (285, 1814), (226, 1689), (179, 1666)]:
            pin(CHEST, point(x, y), n, 5.4, 'brass')
        # Angled underarm reinforcement, progressively darker toward the
        # flexible connection at the bottom of the torso.
        diagonal = unit([side*.79, 0., .613])
        across = unit(np.cross(Y, diagonal))
        cheek_root = base+[side*286, 1747, 135]
        for mat, depth, offset, poly, gain in [
            ('black', 87, 0, [(-110, 84), (-86, 152), (70, 114),
                (123, -60), (85, -142), (-66, -101)], 1.),
            ('iron', 72, 18, [(-101, 78), (-71, 139), (66, 106),
                (109, -53), (86, -122), (-60, -87)], 1.),
            ('armor', 46, 27, [(-76, 21), (17, 44), (97, -41),
                (69, -96), (-31, -76)], .9)]:
            # Mirror the across axis without changing outward extrusion.
            flat(CHEST, mat, cheek_root+offset*diagonal, side*across, Y,
                 diagonal, poly, depth, 8, gain)
        for x, y in [(-31, -52), (58, -55)]:
            pin(CHEST, cheek_root+27*diagonal+side*across*x+y*Y, diagonal, 6.1)
        # Bearing for the inner end of the upper arm and a short seal collar.
        hub = base+[side*259, 1928, 11]
        stud(CHEST, 'rubber', hub-42*side*X, side*X, 126, 131, sides=24, bevel=14)
        stud(CHEST, 'iron', hub+29*side*X, side*X, 131, 27, sides=24, bevel=6)
        stud(CHEST, 'black', hub+70*side*X, side*X, 117, 25, sides=24, bevel=6)


def bridge(base, side):
    # The white strap goes over a circular bearing and returns into the
    # front shoulder saddle. Its underside and end faces remain solid.
    n = side*X
    # The original upper spine pitches forward in Stand. Seat the rear
    # bridge below the crown in that pose as well as in the upright bind.
    center = base+xyz([side*220, 2084, -67])
    t = np.linspace(-.47, np.pi+.73, 39)
    arc = np.outer(np.sin(t), Y)+np.outer(np.cos(t), Z)
    axis = center+np.outer(132*np.sin(t), Y)+np.outer(156*np.cos(t), Z)
    # Eight facets in the structural rail and a separate radiused cover.
    def rail(mat, profile, gain):
        rows = np.stack([axis+outer*n+r*arc for outer, r in profile], axis=1)
        # Hard longitudinal chamfers, smooth around the bend.
        for i in range(len(profile)):
            slab = rows[:, [i, (i+1) % len(profile)]]
            surface(PACK, mat, slab, out=slab-rows.mean(axis=1, keepdims=True),
                    wrap=False, shade=gain)
        for end, adjacent in [(0, 1), (-1, -2)]:
            normal = unit(axis[end]-axis[adjacent])
            plate(PACK, mat, rows[end]+normal*.6, normal*2.5, .5, shade=gain)
    rail('iron', [(-31, -20), (-26, -30), (26, -30), (32, -21),
                  (32, 13), (23, 21), (-26, 21), (-31, 15)], .97)
    rail('white', [(-36, 6), (-31, 0), (32, 0), (37, 5),
                   (37, 25), (27, 33), (-28, 33), (-36, 26)], .96)
    # The round visible recess receives the fore and aft feet of the arch.
    stud(PACK, 'black', center-41*n, n, 117, 57, sides=36, bevel=9)
    turned(PACK, center, Y, Z, n, (111, 10), [
        ('iron', 116, 19), ('armor', 114, 27),
        ('steel', 105, 31), ('iron', 94, 27), ('black', 88, 14)
    ], 36)
    stud(PACK, 'iron', center+14*n, n, 65, 11, sides=24, bevel=5)
    stud(PACK, 'armor', center+24*n, n, 47, 10, sides=24, bevel=5)
    stud(PACK, 'black', center+33*n, n, 33, 4, sides=18, bevel=1)
    pin(PACK, center+36*n, n, 22, 'brass')
    for a in [.15, .94, 1.76, 2.61, 3.25]:
        u = Y*np.sin(a)+Z*np.cos(a)
        p = center+(132+33)*np.sin(a)*Y+(156+33)*np.cos(a)*Z
        pin(PACK, p, u, 5.6, 'armor')
    # Each foot has a separate mechanical through-pin.
    for p in [axis[2], axis[-3]]:
        stud(PACK, 'iron', p+22*n, n, 30, 18, sides=18, bevel=4)
        pin(PACK, p+39*n, n, 17, 'brass')


def pack(base):
    def panel(mat, x, y, depth, w, h, cut, thick, bevel, gain=1.):
        flat(PACK, mat, base+[x, y, -depth], X, Y, -Z, cut_rect(w, h, cut), thick, bevel, gain)
    # A low equipment case recessed into the back. No forward face is
    # allowed to cross the visible louvre recesses.
    panel('rubber', 0, 1852, 259, 282, 237, 65, 138, 13)
    panel('iron', 0, 1865, 319, 303, 201, 49, 132, 14)
    panel('armor', 0, 1896, 336, 288, 175, 34, 88, 12)
    panel('iron', 0, 2064, 321, 242, 41, 15, 146, 7)
    panel('armor', 0, 2060, 344, 84, 40, 13, 82, 6)
    panel('steel', 0, 1894, 387, 28, 151, 12, 73, 6, .88)
    for y in [1762, 2022]:
        pin(PACK, base+[0, y, -387], -Z, 8)
    for side in (-1, 1):
        x = side*150
        n = side*X
        # The rear throat is a stepped octagonal casting. Build walls
        # between matching profiles, preserving the actual depth of the well.
        def section(z, w, h, cut):
            p = cut_rect(w, h, cut)
            return base+np.c_[x+p[:, 0], 1882+p[:, 1], np.full(8, -z)]
        outer = [(314, 133, 155, 26), (356, 138, 155, 30),
                 (391, 135, 151, 29), (402, 125, 141, 25)]
        sweep(PACK, 'armor', [section(*q) for q in outer], caps=False, flat=True)
        lip = section(*outer[-1])
        for mat, row in [('steel', (406, 120, 137, 24)),
                         ('iron', (406, 100, 116, 19)),
                         ('steel', (401, 95, 110, 16))]:
            nxt = section(*row)
            surface(PACK, mat, [lip, nxt], out=-Z, flat=True)
            lip = nxt
        well = section(346, 90, 104, 17)
        sides = np.array([lip, well])
        surface(PACK, 'iron', sides, out=sides.mean(axis=1, keepdims=True)-sides,
                flat=True, shade=[.86, .55])
        panel('black', x, 1882, 348, 94, 107, 16, 18, 3, .55)
        # Four distinct blades. The warm edge is bare brass, with no
        # dedicated light source or flame port.
        for i in range(4):
            y = 1882+(i-1.5)*46
            w = 91 if i in (1, 2) else 87
            blade = [[-14, 0], [15, 0], [8, 34], [3, 43], [-6, 42]]
            flat(PACK, 'iron', base+[x+w, y, -344], Y, -Z, X, blade, 2*w, 2.5)
            panel('brass', x, y+2, 389, w-6, 7, 3, 20, 2.2, .93)
        for dx, dy in [(-106, 92), (106, 92), (-106, -92), (106, -92)]:
            pin(PACK, base+[x+dx, 1882+dy, -406], -Z, 6.2, 'armor')
        # Reinforced taper below the exchanger, and a folded side plate.
        panel('iron', x, 1697, 331, 106, 58, 23, 142, 10)
        panel('armor', x, 1683, 349, 89, 44, 20, 71, 6)
        panel('steel', x, 1701, 350, 68, 8, 4, 10, 2, .82)
        side_mount = base+[side*292, 1881, -250]
        flat(PACK, 'iron', side_mount, Z, Y, n, cut_rect(93, 152, 34), 62, 9)
        flat(PACK, 'steel', side_mount+6*n, Z, Y, n, cut_rect(53, 123, 19), 25, 7, .86)
        for y in (-97, 97):
            pin(PACK, side_mount+6*n+y*Y, n, 8.4, 'armor')
        bridge(base, side)


def build(j):
    # Bind pivots are supplied by the owner. Layout offsets are measured
    # from the upper spine; the helmet turns about its own lower opening.
    base = xyz(j['BoneSpine02'])-xyz([0., 1634., 0.])
    breast(base)
    pack(base)
    seat(base)
    pressure_dome(j)
