"""Static lower suit. Coordinates are in the front study's image frame."""

import numpy as np
from scipy.interpolate import CubicSpline
from sculpt import surface, mesh, sweep, tube, plate, stud, ellipsoid, spow


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def taper(part, mat, start, end, sections, *, n=32, power=.83, shade=1.):
    """Elliptic sections measured along a canted limb, not world vertical."""
    a, b = np.asarray(start, float), np.asarray(end, float)
    u = unit(np.cross(b-a, [0, 0, 1]))
    v = unit(np.cross(u, b-a))
    t = np.arange(n) * (2*np.pi/n)
    x, z = spow(np.sin(t), power)[:, None], spow(np.cos(t), power)[:, None]
    sweep(part, mat, np.array([
        a + k*(b-a) + w*x*u + d*z*v for k, w, d in sections
    ]), shade=shade)


def cap(part, mat, arc, point, front=True, shade=1.):
    n = len(arc)
    mesh(part, mat, np.vstack((arc, point)),
         np.array([(n, k, (k+1) % n) for k in range(n)]),
         flat=True, out=(0, 0, 1 if front else -1), shade=shade)


def pressing(part, outline, peak, *, depth=(0, 0, 32), face='iron',
             rim='steel', lip=.092, shade=1., recessed=False):
    """Non-planar shell. Lip and recessed land follow the actual sloping edge."""
    a = np.asarray(outline, float)
    peak = np.asarray(peak, float)
    c = np.mean(a, axis=0)
    back = c + (a-c)*[.93, .93, .87] - depth
    seat = a - np.asarray(depth)*.18
    section = np.array([back, seat, a])
    radial = a-c
    radial[:, 2] = 0
    surface(part, 'iron', section, out=np.broadcast_to(radial, section.shape),
            flat=True, shade=.79)
    cap(part, 'iron', back, c-depth, False, .69)

    def land(t, relief):
        return a*(1-t) + peak*t + [0, 0, relief]

    edge = land(lip, 2)
    surface(part, rim, np.array([a, land(lip*.46, 2.3), edge]), out=(0, 0, 1), flat=True)
    if recessed:
        groove = land(lip+.057, -5)
        surface(part, 'black', np.array([edge, groove]), out=(0, 0, 1), flat=True)
        edge = land(lip+.098, -3)
        surface(part, 'steel', np.array([groove, edge]), out=(0, 0, 1), flat=True, shade=.78)
    cap(part, face, edge, peak, shade=shade)


def hip():
    # The belt disappears behind the magazine, leaving a low angular skirt
    # between the thighs. Rear planes support the separate leg castings.
    part = 'Pelvic bridge'
    taper(part, 'black', (524, 462, -39), (541, 626, -27), [
        (0, 139, 111), (.11, 155, 125), (.32, 162, 128),
        (.68, 153, 120), (.92, 128, 95), (1, 101, 77)
    ], n=24, power=.69)
    pressing(part, [(390, 534, 59), (537, 505, 105), (664, 522, 74),
                    (717, 579, 36), (664, 665, 28), (596, 652, 51),
                    (453, 613, 74)], (584, 580, 119), depth=(54, 0, 147),
             face='black', rim='iron', shade=.78, lip=.045)
    pressing(part, [(438, 510, 89), (541, 489, 128), (684, 515, 93),
                    (695, 557, 88), (551, 577, 137), (441, 561, 121)],
             (554, 538, 146), depth=(8, 0, 62), lip=.057, rim='iron', shade=.72)
    for i in range(3):
        tube(part, 'iron', [(478, 576+i*7, 90), (554, 592+i*6, 119),
                            (648, 590+i*6, 85)], 3.5, sides=8, steps=14, shade=.63)


def chamfered(w, h, cut):
    return [(-w+cut, -h), (w-cut, -h), (w, -h+cut), (w, h-cut),
            (w-cut, h), (-w+cut, h), (-w, h-cut), (-w, -h+cut)]


def sockets(part, positions, n, r):
    for p in positions:
        stud(part, 'black', p-.5*n, n, r, 1.7, sides=14, bevel=.4)
        stud(part, 'steel', p+n, n, r*.73, 1.8, sides=10, bevel=.65)
        stud(part, 'bore', p+2.7*n, n, r*.36, .38, sides=6, bevel=0)


def lumbar():
    # Match the line of the two carrying arches. A three-plane saddle
    # bridges the two pelvis bearings, with a recessed rail above the belt.
    part = 'Lumbar saddle'
    u, v, n = np.array([.848, 0, -.53]), np.array([0., 1., 0.]), np.array([-.53, 0., -.848])
    def p(x, y, d):
        return x*u + y*v + d*n + [529., 0., 0.]

    def applique(mat, outline, d, depth, bevel, shade=1.):
        plate(part, mat, [p(x, y, d) for x, y in outline], depth*n, bevel, shade=shade)

    # The lower return narrows between the two leg collars. Each station
    # spans both hips so the corners have real side walls and a closed back.
    for mat, levels in [
        ('iron', [(414, 124, 134), (425, 147, 147), (466, 162, 157),
                  (554, 155, 165), (584, 123, 152), (618, 72, 107)]),
        ('black', [(460, 141, 154), (466, 155, 174), (523, 157, 177), (538, 146, 157)]),
        ('navy', [(539, 143, 166), (546, 146, 177), (568, 131, 169), (581, 117, 149)])
    ]:
        rings = []
        for y, x, d in levels:
            row = [(-1, 39), (-1, d*.67), (-.79, d*.912), (-.55, d),
                   (.55, d), (.79, d*.912), (1, d*.67), (1, 39)]
            rings.append([p(a*x, y, b) for a, b in row])
        sweep(part, mat, rings, flat=True)

    for y, d in [(413, 139), (431, 148), (448, 155)]:
        tube(part, 'black', [p(-117, y+3, d-31), p(-73, y, d),
                             p(73, y, d), p(117, y+3, d-31)], 6, sides=12)
    applique('iron', [(x, y+498) for x, y in chamfered(112, 42, 13)], 187, 46, 6)
    applique('steel', [(x, y+498) for x, y in chamfered(78, 32, 8)], 192, 15, 4, .89)
    sockets(part, [p(k*65, 498+t*20, 192) for k in [-1, 1] for t in [-1, 1]], n, 4.6)
    for k in [-1, 1]:
        applique('steel', [(x+94*k, y+498) for x, y in chamfered(13, 40, 6)], 196, 31, 3)
        applique('iron', [(x+94*k, y+497) for x, y in chamfered(8, 26, 3)], 198, 5, 1.5)
        sockets(part, [p(k*94, 498, 198)], n, 5.6)
        q = unit(k*.51*u+.86*n)
        side = unit(np.cross(q, v))
        base = p(134*k, 499, 157)
        plate(part, 'iron', [base+x*side+y*v for x, y in chamfered(29, 30, 8)], q*34, 4)
        plate(part, 'steel', [base+x*side+y*v+q*3 for x, y in chamfered(19, 19, 6)], q*8, 3)
        sockets(part, [base+q*3], q, 7.8)


def piston(part, start, foot):
    a, b = np.asarray(start), np.asarray(foot)
    def rod(mat, sections):
        tube(part, mat, [a+t*(b-a) for t, r in sections],
             [r for t, r in sections], sides=16)
    rod('bright', [(0, 7.4), (1, 7.4)])
    rod('iron', [(-.07, 10), (-.02, 13), (.34, 13), (.39, 11)])
    rod('steel', [(.31, 12), (.34, 14), (.4, 14), (.425, 10)])
    rod('rubber', [(.41, 10), (.45, 10)])
    rod('black', [(.74, 10), (.76, 13), (1.1, 14)])
    rod('steel', [(.732, 9), (.75, 12), (.789, 12), (.80, 10)])


def rear_leg(near):
    part = 'Near knee linkage' if near else 'Far knee linkage'
    # Axes are independent at the two bent knees. The piston housings sit
    # on the rear flats and extend into solid anchor shoes at both ends.
    if near:
        start, end = [317, 602, -9], [291, 734, -11]
        normal = [-.32, 0., -.948]
        outer = [-.86, -.03, -.51]
        hinge = [228, 694, 68]
        upper = [367, 559, -38]
    else:
        start, end = [646, 610, -158], [683, 736, -179]
        normal = [-.75, 0., -.66]
        outer = [.45, -.11, -.88]
        hinge = [795, 655, -160]
        upper = [646, 563, -166]
    n, down = unit(normal), np.array([0., 1., 0.])
    u = unit(np.cross(n, down))
    a, b = np.array(start, float), np.array(end, float)
    for d in [-27, 27]:
        piston(part, a+d*u, b+d*u)

    for base in [a, b]:
        plate(part, 'iron', [base+x*u+y*down+n*13 for x, y in chamfered(54, 20, 8)], n*50, 4)
        plate(part, 'steel', [base+x*u+y*down+n*16 for x, y in chamfered(46, 12, 5)],
              n*8, 2, shade=.85)
        sockets(part, [base+n*16+d*u for d in [-36, 36]], n, 5)
    # A recessed flexible boot visible in the slot between the two rods.
    taper(part, 'black', a-39*n, b-39*n, [(0, 49, 23), (.49, 46, 26), (1, 47, 22)], n=18)
    for t in [.24, .33, .42, .51, .60, .69]:
        c = a*(1-t)+b*t
        tube(part, 'iron', [c+x*u-n*d for x, d in [(-47, 31), (-32, 17),
             (0, 11), (32, 17), (47, 31)]], 3.4, sides=8, steps=12, shade=.74)

    # The upper return covers the exposed rubber hip cup. Its lateral
    # flange follows the change of angle from pelvis to thigh.
    c = np.array(upper, float)
    q = unit([-.44, -.11, -.89] if near else [-.41, -.14, -.905])
    side = unit(np.cross(q, down))
    fall = unit(np.cross(side, q))
    for mat, w, h, push, depth, bevel in [
        ('black', 87, 60, -6, 51, 6), ('iron', 85, 53, 2, 23, 6),
        ('steel', 71, 40, 7, 13, 4)
    ]:
        plate(part, mat, [c+x*side+y*fall+q*push for x, y in chamfered(w, h, 19)],
              q*depth, bevel, shade=.85)
    sockets(part, [c+x*side+y*fall+q*7 for x in [-50, 50] for y in [-23, 23]], q, 4.5)
    # The side guard wraps past the edge of the frontal shield, while
    # the axle recess and the silver lip keep their own normals.
    q = unit(outer)
    side = unit(np.cross(q, down))
    fall = unit(np.cross(side, q))
    c = np.array(hinge, float)
    polygon = [(-50, -24), (-29, -58), (17, -59), (46, -28),
               (44, 23), (17, 56), (-22, 49), (-47, 26)]
    for mat, scale, push, depth, bev in [
        ('iron', 1.08, 0, 54, 7), ('steel', 1., 8, 17, 5), ('iron', .83, 11, 8, 3)
    ]:
        plate(part, mat, [c+scale*(x*side+y*fall)+push*q for x, y in polygon], q*depth, bev)
    stud(part, 'black', c+10*q, q, 25, 4, sides=24)
    stud(part, 'steel', c+13*q, q, 21, 5, sides=24, bevel=2)
    stud(part, 'iron', c+17*q, q, 15, 3, sides=12)
    sockets(part, [c+20*q], q, 8)


def upper_leg(near):
    part = 'Near thigh' if near else 'Far thigh'
    a, b = ((425, 514, 63), (319, 695, 144)) if near else ((645, 515, -65), (753, 674, -75))
    taper(part, 'rubber', a, b, [
        (-.085, 65, 70), (0, 83, 77), (.31, 78, 78),
        (.63, 71, 68), (.78, 74, 69), (1, 59, 60)
    ])
    # Shallow bellows bridge the oblique cut of the thigh to the knee.
    for i in range(4):
        t = .59 + i*.071
        taper(part, 'iron' if i == 1 else 'black', a, b,
              [(t, 73, 70), (t+.012, 77, 74), (t+.049, 77, 74), (t+.055, 72, 70)],
              n=24, shade=.72)

    if near:
        top = [(309, 545, 61), (325, 514, 100), (366, 486, 144),
               (399, 486, 155), (462, 513, 143), (482, 541, 103),
               (495, 558, 53), (467, 540, -5), (417, 509, -29),
               (374, 499, -23), (332, 510, 7)]
        hem = [(272, 631, 115), (281, 624, 166), (301, 611, 195),
               (337, 594, 222), (393, 617, 204), (404, 662, 162),
               (427, 653, 102), (443, 618, 56), (397, 584, 21),
               (343, 572, 18), (295, 594, 58)]
    else:
        top = [(570, 533, -65), (587, 510, -7), (642, 493, 26),
               (679, 486, 9), (726, 489, -17), (751, 519, -51),
               (745, 544, -107), (701, 573, -150),
               (643, 581, -158), (593, 571, -120)]
        hem = [(657, 622, -70), (666, 618, -20), (713, 590, 13),
               (758, 570, 9), (796, 542, -11), (832, 553, -51),
               (839, 585, -97), (813, 620, -152),
               (759, 650, -159), (699, 651, -129)]
    top, hem = np.asarray(top, float), np.asarray(hem, float)

    def course(k, r):
        row = top*(1-k) + hem*k
        mid = row.mean(axis=0)
        return mid + (row-mid)*r

    sweep(part, 'iron', np.array([course(0, .86), course(.07, .985),
          course(.41, 1.025), course(.92, 1.), course(1, .922)]), flat=True)
    sweep(part, 'steel', np.array([course(.87, 1.002), course(.894, 1.013),
          course(.965, 1.009), course(1, .975), course(1.015, .882)]),
          flat=True, shade=.82)
    if near:
        # The two large faces terminate against the V over the exposed seal.
        pressing(part, [(301, 607, 199), (326, 514, 138), (378, 498, 162),
                        (399, 511, 175), (339, 592, 225)],
                 (347, 559, 212), depth=(9, 2, 19), face='steel', lip=.045, shade=.78)
        pressing(part, [(341, 593, 225), (385, 513, 182), (438, 543, 185),
                        (412, 588, 208), (392, 617, 208)],
                 (388, 573, 220), depth=(9, 3, 32), face='steel', lip=.052, shade=.8)
        tube(part, 'black', [(298, 609, 200), (307, 574, 178), (326, 515, 141)], 1.5, sides=8)


def knee_near():
    part = 'Near poleyn'
    # Three visible planes: the deep side cheek, the angular bridge and the
    # forward crest. Their returns continue around both sides of the joint.
    ellipsoid(part, 'black', (306, 693, 129), (91, 76, 84), rows=18, cols=28)
    pressing(part, [(198, 692, 134), (238, 633, 175), (266, 625, 187),
                    (317, 649, 213), (365, 673, 206), (399, 700, 153),
                    (377, 746, 130), (340, 791, 160), (284, 765, 212),
                    (209, 764, 177), (200, 747, 147)],
             (277, 708, 242), depth=(-8, 6, 101), rim='steel', lip=.063, shade=.95)
    pressing(part, [(198, 690, 159), (239, 633, 183), (261, 631, 198),
                    (255, 665, 212), (232, 727, 212), (215, 744, 195),
                    (202, 738, 172)], (224, 691, 224), depth=(-22, 0, 34),
             face='steel', rim='bright', lip=.06, shade=.67)
    pressing(part, [(249, 661, 214), (267, 639, 213), (310, 646, 240),
                    (358, 667, 236), (384, 690, 201), (393, 706, 185),
                    (357, 731, 216), (294, 752, 247), (276, 730, 244)],
             (309, 694, 269), depth=(16, -2, 44), lip=.185,
             rim='steel', face='iron', recessed=True)
    tube(part, 'steel', [(285, 676, 248), (310, 666, 252),
                         (339, 680, 251)], 1.4, sides=8, shade=.83)
    tube(part, 'iron', [(308, 668, 252), (307, 698, 268),
                        (297, 736, 255)], 1.8, sides=8)
    stud(part, 'iron', (261, 656, 217), (-.42, -.46, .76), 5, 3, sides=8)


def knee_far():
    part = 'Far poleyn'
    ellipsoid(part, 'black', (759, 669, -75), (95, 77, 83), rows=18, cols=28)
    pressing(part, [(659, 700, -18), (660, 665, -3), (680, 651, 8),
                    (748, 625, 24), (810, 574, 4), (844, 552, -27),
                    (866, 566, -57), (851, 697, -44), (829, 726, -12),
                    (757, 763, 28), (697, 766, 13)],
             (765, 687, 53), depth=(34, -7, 113), lip=.07, rim='steel')
    pressing(part, [(658, 702, 0), (662, 668, 4), (674, 657, 13),
                    (731, 633, 35), (748, 642, 44), (755, 704, 58),
                    (734, 748, 46), (700, 755, 29)],
             (685, 707, 44), depth=(-16, -4, 27), face='steel', lip=.066, shade=.7)
    pressing(part, [(771, 620, 47), (828, 560, 8), (842, 554, -2),
                    (861, 565, -18), (867, 596, -22), (856, 647, -9),
                    (843, 677, 11), (801, 648, 39)],
             (846, 610, 49), depth=(35, -13, 45), lip=.183,
             rim='steel', face='iron', recessed=True)
    tube(part, 'iron', [(797, 620, 49), (831, 603, 47),
                        (851, 584, 22)], 1.6, sides=8)
    tube(part, 'black', [(757, 638, 39), (767, 689, 53),
                         (761, 717, 48), (744, 735, 44)], 2.1, sides=8)


# The toe and heel have different lobes, with a shallow waist between.
# The spline describes the edge of the last in local (side, forward).
_last = np.array([(0, 195), (48, 189), (80, 168), (99, 132),
                  (103, 89), (99, 45), (92, 12), (92, -38),
                  (87, -83), (67, -104), (0, -111)], float)
_last = np.vstack((_last, _last[-2::-1]*[-1, 1]))
_contour = CubicSpline(np.linspace(0, 1, len(_last)), _last, bc_type='periodic')


def boot(near):
    part = 'Near boot' if near else 'Far boot'
    alpha = -.189 if near else .872
    f = np.array([np.sin(alpha), np.cos(alpha)])
    side = np.array([f[1], -f[0]])
    heel = np.array([266., 58.]) if near else np.array([773., -132.])
    # Rows laid on this plane have identical ground contact at every tread.
    def world(uv, h):
        x, z = (heel + uv @ np.stack((side, f))).T
        return np.stack((x, 889. + .082*z-h, z), axis=-1)

    s = np.arange(80)/80
    outline = _contour(s)
    def last(height, width, length, shift=0):
        return world(outline*[width, length] + [0, shift], height)

    # Anchored rubber footbed beneath a continuous band of metal tread shoes.
    sweep(part, 'rubber', [last(0, .965, .976), last(3, .985, .982),
          last(19, .989, .985), last(23, .96, .967)])
    tread = [(.943, 0.), (1.005, 0.), (1.035, 2.), (1.035, 15.),
             (1.024, 18.), (1.005, 19.), (.957, 19.)]
    def block(k, profile, t0, t1, material):
        # Short segments share the curvature of the last. Small returns
        # on either side expose the dark bed instead of a painted groove.
        rows = []
        depth = np.array([q[0] for q in profile])[:, None]
        heights = np.array([q[1] for q in profile])
        centre = (t0+t1)*.5
        for t in np.linspace(t0, t1, 6):
            d = abs(t-centre)/(.5*(t1-t0))
            bevel = .014*max(0., (d-.8)*5)
            uv = _contour(t)*(depth-bevel)
            rows.append(world(uv, heights))
        sweep(part, material, rows, flat=True, shade=.87 if k % 3 else .98)

    for k in range(22):
        block(k, tread, (k-.47)/22, (k+.47)/22, 'iron' if k % 3 == 0 else 'black')

    # The turned silver toe band continues all the way to the heel. Broader
    # overlapping segments protect the front and carry the recessed pins.
    sweep(part, 'steel', [last(17.4, .992, .989), last(19., 1.01, 1.006),
          last(31., .995, .992), last(40., .967, .977), last(43., .925, .941)])
    skirt = [(.939, 20), (1.006, 19), (1.019, 21), (1.006, 32),
             (.975, 40), (.957, 42), (.89, 40)]
    for k in range(11):
        block(k, skirt, (k-.49)/11, (k+.49)/11, 'steel')
    for t in [-.132, .132, .34, .66]:
        uv = _contour(t)
        x, z = _contour(t, 1) @ np.stack((side, f))
        normal = unit([-z, -.16*np.hypot(x, z), x])
        pos = world(uv*.989, 28.)
        stud(part, 'iron', pos, normal, 5, 3.4, sides=10)
        stud(part, 'bright', pos+normal*3, normal, 3, 1.7, sides=6)

    # One curved steel upper rather than stacked front armour blocks. Let
    # the instep retreat sharply at the toe and remain upright at the heel.
    sweep(part, 'iron', [last(33, .945, .94), last(43, .917, .935),
          last(51, .894, .914), last(62, .856, .859, -2),
          last(70, .82, .78, -5), last(78, .777, .675, -7),
          last(85, .742, .594, -6), last(104, .687, .548, -4)])
    # Narrow seams cut radially over the curved toe cap.
    for t in [-.056, .056]:
        uv = _contour(t)
        seam = [world(uv*[.92, .94], 43), world(uv*[.903, .919], 51),
                world(uv*[.87, .865]-[0, 2], 62), world(uv*[.84, .785]-[0, 5], 70)]
        tube(part, 'black', seam, 1.13, sides=7, steps=9)
    # The heel counter and ankle bumper share the same last as the sole.
    # Each cross section returns into the upper, even at the two side ends.
    def horseshoe(mat, lo, hi, profile, shade=1.):
        rows = []
        for t in np.linspace(lo, hi, 37):
            edge = abs((2*t-lo-hi)/(hi-lo))
            taper = np.clip((edge-.69)/.31, 0., 1.)
            mid = (profile[0][1]+profile[-1][1])/2
            rise = np.array([h*(1-.31*taper)+.31*taper*mid for r, h in profile])
            scales = np.array([r-.065*taper for r, h in profile])
            rows.append(world(scales[:, None]*_contour(t), rise))
        sweep(part, mat, rows, shade=shade)

    horseshoe('black', .251, .749, [(.83, 30), (.995, 32), (1.01, 37),
              (1.006, 76), (.94, 101), (.71, 109)])
    horseshoe('iron', .267, .733, [(.89, 34), (1.014, 34), (1.045, 40),
              (1.045, 60), (1.027, 65), (.79, 65)])
    horseshoe('steel', .263, .737, [(.97, 57), (1.043, 57), (1.051, 60),
              (1.047, 65), (1.026, 68), (.92, 68)], .85)
    horseshoe('iron', .262, .738, [(.86, 67), (1.025, 66), (1.045, 73),
              (1.02, 96), (.986, 101), (.76, 101)])
    horseshoe('steel', .299, .701, [(.794, 76), (1.04, 75), (1.062, 79),
              (1.041, 93), (1.019, 96), (.754, 96)], .87)
    for t in [.341, .46, .54, .659]:
        x, z = _contour(t, 1) @ np.stack((side, f))
        n = unit([-z, -.045*np.hypot(x, z), x])
        pos = world(_contour(t)*1.031, 85.)
        stud(part, 'iron', pos, n, 5.5, 4, sides=12)
        stud(part, 'bright', pos+3.6*n, n, 3.3, 1.9, sides=6)


def lock(part, base, normal, r):
    """Stepped socket with two half-heads separated by a real diagonal slot."""
    c, n = np.array(base, float), unit(normal)
    u = unit(np.cross([0, 1, 0], n))
    v = unit(np.cross(n, u))
    u, v = .62*u+.785*v, -.785*u+.62*v
    stud(part, 'black', c-n*16, n, r*1.15, 20, sides=32, bevel=3)
    stud(part, 'steel', c, n, r, 9, sides=32, bevel=2.2)
    stud(part, 'bright', c+n*8, n, r*.91, 3, sides=32, bevel=1.1)
    stud(part, 'black', c+n*10, n, r*.792, 2, sides=32, bevel=.8)
    for sign in [-1, 1]:
        arc = np.linspace(.086, np.pi-.086, 16)
        p = c + n*16 + r*.743*(np.cos(arc)[:, None]*u + sign*np.sin(arc)[:, None]*v)
        plate(part, 'steel', p, n*5, 1.2)
        for k in [-1, 1]:
            p = c + n*10 + r*.608*(u*k+v*sign)
            stud(part, 'iron', p, n, 1.8, 1.5, sides=6, bevel=.3)


def gaiter(near):
    part = 'Near greave' if near else 'Far greave'
    a, b = ((319, 695, 144), (266, 825, 58)) if near else ((753, 674, -75), (773, 817, -132))
    taper(part, 'black', a, b, [(-.02, 68, 71), (.24, 78, 77),
          (.6, 71, 74), (.8, 70, 68), (1.1, 61, 69)])
    if near:
        top = [(199, 739, 130), (207, 755, 182), (248, 754, 211),
               (284, 757, 216), (335, 785, 177), (349, 780, 119),
               (374, 749, 74), (358, 720, 20), (303, 700, 2),
               (244, 712, 17), (211, 732, 61)]
        hem = [(173, 821, 92), (181, 811, 157), (225, 806, 204),
               (279, 811, 189), (326, 836, 142), (339, 851, 89),
               (349, 832, 52), (347, 806, -2), (294, 795, -32),
               (230, 795, -24), (187, 804, 22)]
    else:
        top = [(665, 713, -87), (703, 756, 17), (747, 752, 42),
               (773, 734, 36), (826, 697, 15), (840, 694, -12),
               (854, 714, -76), (856, 719, -126), (806, 706, -178),
               (735, 702, -174), (682, 729, -150)]
        hem = [(676, 805, -139), (713, 837, -49), (745, 858, -1),
               (774, 851, 10), (824, 807, 17), (861, 795, -9),
               (876, 799, -63), (855, 789, -125), (797, 790, -206),
               (733, 792, -222), (685, 798, -184)]
    top, hem = np.asarray(top, float), np.asarray(hem, float)
    def row(t, k):
        points = top*(1-t)+hem*t
        middle = points.mean(axis=0)
        return middle + (points-middle)*k

    # Thick upper return, dark clearance line and a flared blue-steel apron.
    sweep(part, 'iron', [row(-.035, .88), row(0, .986), row(.124, 1.008),
          row(.214, .94), row(.84, .88), row(1.03, .891)], flat=True)
    sweep(part, 'steel', [row(.002, .982), row(.031, 1.014),
          row(.125, 1.022), row(.141, .973)], flat=True)
    # Each fold interpolates vertically as a continuous plane. Keep the
    # turns between adjacent faces sharp without a diagonal through them.
    apron = np.array([row(.167, .944), row(.193, .985),
          row(.47, .924), row(.7, .941), row(.935, 1.004),
          row(1., 1.002), row(1.023, .93)])
    radial = apron-apron.mean(axis=1, keepdims=True)
    for j in range(len(hem)):
        k = (j+1) % len(hem)
        surface(part, 'navy', apron[:, [j, k]], wrap=False, out=radial[:, [j, k]])
    sweep(part, 'iron', [row(.973, 1.005), row(1., 1.009),
          row(1.065, .988), row(1.078, .925)], flat=True, shade=.79)
    if near:
        lock(part, (339, 826, 93), (.934, -.015, .357), 20)
        lock(part, (174, 808, 74), (-.982, -.08, -.174), 21)
    else:
        lock(part, (765, 822, 8), (-.61, -.067, .79), 30)
        lock(part, (846, 790, -159), (.61, -.067, -.79), 24)


def build():
    hip()
    lumbar()
    for near in (True, False):
        upper_leg(near)
        rear_leg(near)
        gaiter(near)
        boot(near)
    knee_near()
    knee_far()
