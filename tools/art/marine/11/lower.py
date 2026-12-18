"""S01 lower suit. One front-pattern unit equals two millimetres.

The two leg assemblies use reflected hard parts. The waist, crotch and
lumbar belt are continuous across the central plane of the character.
"""
import numpy as np
from scipy.interpolate import CubicSpline
from sculpt import parts, surface, mesh, sweep, tube, plate, stud, spow, unit
from legs import chamfered, lock, sockets


MID, FLOOR = 627., 1221.
FRONT = np.array([0., 0., 1.])
DOWN = np.array([0., 1., 0.])
BOOT_YAW = -.102
ANKLE = np.array([365., 1093., 14.])


def section(x, y, z, w, d, n=48, power=.82, tilt=0.):
    a = np.arange(n)*2*np.pi/n
    side = w*spow(np.sin(a), power)
    return np.stack([x+side, y+tilt*side, z+d*spow(np.cos(a), power)], axis=-1)


def shell(part, mat, rows, n=48, power=.82, tilt=0., shade=1.):
    sweep(part, mat, [section(*r, n=n, power=power, tilt=tilt) for r in rows], shade=shade)


def box_plate(part, mat, centre, normal, w, h, cut, thickness, bevel, shade=1.):
    normal = unit(normal)
    u = unit(np.cross(DOWN, normal))
    v = np.cross(normal, u)
    plate(part, mat, [centre+x*u+y*v for x, y in chamfered(w, h, cut)],
          normal*thickness, bevel, shade=shade)


def course(row, scale, lift=0.):
    centre = np.mean(row, axis=0)
    return centre+(row-centre)*[scale, 1., scale]+[0., lift, 0.]


def forming(part, mat, rows, shade=1.):
    """Press vertical facets with independent normals at each lateral bend."""
    rows = np.array(rows)
    outward = rows-rows.mean(axis=1, keepdims=True)
    outward[:, :, 1] = 0
    for j in range(rows.shape[1]):
        edge = [j, (j+1) % rows.shape[1]]
        surface(part, mat, rows[:, edge], out=outward[:, edge], wrap=False, shade=shade)


def waist():
    part = 'M11_Pelvis'
    shell(part, 'black', [(627, 469, -4, 186, 142), (627, 519, -5, 213, 152),
          (627, 574, -6, 214, 157), (627, 615, -8, 203, 151),
          (627, 682, -7, 162, 140), (627, 737, -1, 111, 120),
          (627, 779, 0, 65, 84), (627, 793, 0, 39, 72)], power=.68)
    for y, w in [(579, 201), (603, 194), (627, 187)]:
        shell(part, 'iron', [(627, y-8, -7, w, 148), (627, y, -7, w+8, 155),
              (627, y+13, -7, w, 152)], power=.74, shade=.67)
    # Both sides of the pelvic keel have a separate cover. The back is
    # broader beneath the pack, with a short guard overlapping the seal.
    for s in [-1, 1]:
        n = FRONT*s
        plate(part, 'iron', [(MID+x, y, z*s) for x, y, z in [
              (-112, 571, 154), (112, 571, 154), (88, 687, 170),
              (49, 768, 150), (-49, 768, 150), (-88, 687, 170)]], n*72, 6)
        plate(part, 'black', [(MID+x, y, z*s) for x, y, z in [
              (-81, 586, 172), (81, 586, 172), (66, 693, 183),
              (43, 756, 153), (-43, 756, 153), (-66, 693, 183)]], n*21, 4)
        plate(part, 'iron', [(MID+x, y, z*s) for x, y, z in [
              (-67, 588, 179), (67, 588, 179), (51, 688, 190),
              (33, 740, 165), (-33, 740, 165), (-51, 688, 190)]], n*16, 6, shade=.86)
        sockets(part, [np.array([MID+d*45, 674., s*188.]) for d in [-1, 1]], n, 5)

    part = 'M11_Belt'
    shell(part, 'black', [(627, 506, -5, 211, 161), (627, 526, -5, 216, 153),
          (627, 560, -6, 220, 156), (627, 575, -6, 203, 155)], n=52, power=.61)
    # Three stepped sections continue from the buckle all the way around
    # each hip. The lower edge flares out as it rounds the lateral bearing.
    stations = np.array([[74, 516, 171], [113, 515, 163], [143, 510, 153],
        [183, 505, 132], [208, 502, 101], [218, 499, 62], [222, 499, -5],
        [218, 499, -73], [208, 502, -112], [179, 507, -140],
        [138, 514, -166], [99, 515, -179]], float)
    for s in [-1, 1]:
        for k, (a, b) in enumerate([(0, 2), (2, 5), (5, 8), (8, 11)]):
            top = stations[a:b+1].copy()
            top[0] += (top[1]-top[0])*.042
            top[-1] += (top[-2]-top[-1])*.042
            upper = top*[s, 1, 1]+[MID, 0, 0]
            lower = upper+[s*12, 62, 0]
            def row(t, offset):
                p = upper*(1-t)+lower*t
                return p+unit((p-[MID, 0, 0])*[1, 0, 1])*offset
            rows = np.stack([row(.03, -28), row(0, -6), row(.085, 0),
                             row(.88, 1), row(1, -6), row(.97, -28)], axis=1)
            sweep(part, 'iron' if k == 0 else 'steel', rows, flat=True,
                  shade=.74 if k in (0, 2) else .86)
            for point in [row(.21, 0)[1], row(.81, 0)[1]]:
                sockets(part, [point], unit((point-[MID, 0, 0])*[1, 0, 1]), 3.8)
    # Raised jaws either side of the recess where the abdomen slides in.
    box_plate(part, 'iron', np.array([627., 550., 181.]), FRONT, 90, 32, 11, 51, 4)
    box_plate(part, 'steel', np.array([627., 553., 192.]), FRONT, 65, 22, 5, 26, 3)
    box_plate(part, 'iron', np.array([627., 550., -190.]), -FRONT, 134, 45, 15, 66, 5)
    box_plate(part, 'steel', np.array([627., 550., -200.]), -FRONT, 82, 34, 9, 34, 5, .9)
    for s in [-1, 1]:
        plate(part, 'steel', [(MID+s*x, y, z) for x, y, z in [
            (52, 511, 182), (77, 511, 176), (88, 521, 172),
            (88, 571, 172), (67, 584, 183), (61, 571, 185), (52, 532, 190)
        ]], FRONT*37, 3, shade=.81)
        sockets(part, [np.array([MID+s*51, 569., 192.])], FRONT, 5.8)
        box_plate(part, 'steel', np.array([MID+s*105, 549., -206.]), -FRONT,
                  21, 43, 9, 37, 4)
        sockets(part, [np.array([MID+s*105, y, -206.]) for y in [520, 578]], -FRONT, 4.6)
        sockets(part, [np.array([MID+s*65, 576., -200.])], -FRONT, 5)


def right_thigh():
    part = 'M11_Thigh_R'
    shell(part, 'rubber', [(466, 556, -8, 76, 102), (465, 608, -4, 100, 104),
        (457, 684, 4, 107, 110), (439, 747, 21, 105, 115),
        (424, 810, 33, 108, 124)], tilt=.24)
    # Front and rear edges terminate higher than the flanks so that the
    # inset knee seal is visible from both sides of the suit.
    top = np.array([(363, 593, 1), (372, 589, 52), (397, 583, 95),
        (411, 595, 133), (459, 627, 156), (512, 661, 149),
        (535, 685, 109), (559, 710, 68), (571, 731, 28),
        (575, 738, -11), (564, 703, -78), (532, 677, -133),
        (479, 640, -156), (419, 600, -141), (390, 583, -111),
        (369, 586, -61)], float)
    hem = np.array([(297, 812, 16), (312, 832, 87), (327, 835, 132),
        (371, 807, 166), (412, 811, 175), (457, 821, 166),
        (493, 854, 148), (518, 875, 94), (538, 869, 48),
        (562, 803, -12), (548, 842, -58), (509, 863, -99),
        (462, 822, -126), (390, 807, -124), (343, 826, -109),
        (307, 832, -63)], float)
    body = top*.47+hem*.53
    forming(part, 'iron', [course(top, .91, -6), top, course(body, 1.044),
            course(hem, 1., -11), course(hem, .96, -1)], .99)
    forming(part, 'steel', [course(hem, .998, -12), course(hem, 1.004, -8),
            course(hem, .972, 0), course(hem, .796, -5)], .8)
    forming(part, 'steel', [course(top, .789, 5), course(top, .918, -6),
            course(top, 1.003, 1), course(top, 1., 8)], .75)
    # Broad central wear pads, bevelled to follow the canted thigh. Their
    # shoulders stop at the side creases instead of spanning the entire leg.
    for s in [-1, 1]:
        n = unit([-.08, -.08, s])
        z = 1 if s > 0 else -1
        points = [(380, 631, 146), (405, 623, 154), (502, 682, 168),
                  (492, 726, 179), (454, 819, 170), (371, 805, 171), (346, 787, 156)]
        p = np.array([[x, y, d*z+(7 if s > 0 else -10)] for x, y, d in points])
        plate(part, 'steel', p, n*33, 4, shade=.77)
        sockets(part, [p[k]*.914+p.mean(0)*.086 for k in [1, 2, 4, 5]], n, 4.)
    # Rear flexor runs well inside the rigid thigh cup, under the belt.
    n=unit([0.,-.14,-1.])
    box_plate(part,'iron',np.array([460.,603.,-154.]),n,75,42,12,55,4)
    box_plate(part,'black',np.array([460.,601.,-161.]),n,58,23,7,18,2)
    side = unit([-1, -.32, -.03])
    centre = np.array([332., 694., -6.])
    box_plate(part, 'iron', centre, side, 64, 113, 26, 29, 6)
    box_plate(part, 'steel', centre+5*side, side, 48, 105, 16, 16, 5, .83)


def joint(part, centre, radius, depth, tilt, height):
    """Rubber pressure seal with overlapping links and axial breaks."""
    cx, cy, cz = centre
    def at(a, t, r):
        x = (radius+r)*np.sin(a)
        z = (depth+r)*np.cos(a)
        return np.stack([cx+x-.16*t, cy+t+tilt*x, cz+z], axis=-1)

    a = np.arange(48)*np.pi/24
    sweep(part, 'rubber', [at(a, h*height, r) for h, r in
          [(-.61, -18), (-.4, -3), (0, 0), (.43, -3), (.61, -15)]])
    for k in range(16):
        arc = (k+np.linspace(-.465, .465, 6))*np.pi/8
        for row in (-.32, -.01, .3):
            curve = [(row-.139, -9), (row-.135, 0), (row-.105, 4),
                     (row+.111, 4), (row+.137, 0), (row+.137, -9)]
            sweep(part, 'black', np.stack([at(arc, h*height, r) for h, r in curve], axis=1),
                  flat=True, shade=.91)


def right_knee():
    part = 'M11_Knee_R'
    joint(part, (414, 855, 41), 110, 109, .196, 159)
    joint(part, (378, 1014, 10), 99, 105, .106, 182)
    # Across the front and down each side the guard descends over the shin.
    # At the back the opening under the casting rises into a shallow arch.
    upper = np.array([(286, 856, 34), (298, 855, 95), (315, 880, 144),
        (362, 866, 161), (416, 871, 163), (464, 890, 152),
        (507, 896, 122), (527, 900, 71), (527, 905, 20),
        (509, 904, -42), (470, 889, -88), (418, 875, -103),
        (366, 871, -102), (318, 867, -74), (290, 864, -17)], float)
    widest = np.array([(247, 925, 21), (260, 919, 97), (291, 919, 153),
        (350, 930, 190), (404, 945, 194), (466, 933, 172),
        (505, 919, 127), (530, 929, 73), (534, 927, -1),
        (509, 932, -80), (462, 934, -121), (407, 930, -134),
        (355, 926, -133), (293, 921, -110), (258, 922, -56)], float)
    lower = np.array([(265, 1015, 19), (276, 1033, 103), (312, 1015, 157),
        (339, 1010, 177), (395, 1015, 174), (438, 1025, 151),
        (475, 1050, 121), (487, 1043, 80), (493, 1025, 6),
        (479, 1002, -67), (433, 975, -97), (395, 970, -109),
        (348, 969, -108), (298, 983, -86), (267, 1012, -36)], float)
    forming(part, 'iron', [course(upper, .88, -3), upper,
            course(widest, 1., -5), course(widest, 1., 4), lower], 1.12)
    forming(part, 'steel', [course(upper, .715, 8), course(upper, .93, -3),
            course(upper, 1.003, 1), course(upper, 1., 7)], .8)
    forming(part, 'iron', [lower, course(lower, .925, 6), course(lower, .67, -5)])
    # The turned lower lip follows the front half of the guard only.
    strip = lower[:9]
    rows = []
    for offset, t in [(-6, -16), (3, -14), (9, -9), (9, 5), (5, 9), (-8, 12), (-16, 6)]:
        radial = unit((strip-[377., 0., 12.])*[1, 0, 1])
        rows.append(strip+radial*offset+t*DOWN)
    sweep(part, 'steel', np.stack(rows, axis=1), flat=True)
    # Side cheeks are small separate castings sharing the original rim.
    for ix, normal in [([0, 1, 2], [-1., 0., .43]), ([6, 7, 8], [1., 0., .36])]:
        n = unit(normal)
        poly = np.vstack((upper[ix], widest[ix[-1]], lower[ix[::-1]], widest[ix[0]]))
        plate(part, 'iron', poly+n*3, n*20, 3, shade=1.12)
    # Far-side rear shield. The centre joint remains visible below this band.
    rear = np.array([(288, 908, -114), (327, 883, -136), (433, 888, -145),
                     (482, 904, -121), (468, 962, -119), (434, 975, -133),
                     (347, 968, -138), (301, 987, -111)], float)
    rear[:,2]-=22
    plate(part, 'steel', rear, -FRONT*44, 5, shade=.76)
    sockets(part, [rear[i]*.8+rear.mean(axis=0)*.2 for i in [1, 2, 4, 7]], -FRONT, 4.8)

    # Triangular shield with a pronounced brow and recessed folded centre.
    # A raised ventral edge narrows to the low point below the patella.
    outline = np.array([(307, 878, 158), (325, 863, 179),
        (369, 847, 190), (408, 852, 193), (445, 860, 188),
        (481, 883, 174), (501, 904, 150), (487, 924, 165),
        (438, 958, 193), (388, 985, 203), (374, 981, 200),
        (340, 947, 187), (317, 908, 170)], float)
    apex = np.array([390., 936., 247.])
    def edge(k, lift):
        return outline*(1-k)+apex*k+FRONT*lift
    sweep(part, 'black', [edge(.04, -53), edge(-.02, -7), edge(0, 0)], flat=True)
    for mat, rings, light in [
        ('bright', [edge(0, 0), edge(.056, 8)], .88),
        ('steel', [edge(.056, 8), edge(.197, 9), edge(.236, 5)], 1.),
        ('black', [edge(.236, 5), edge(.246, -6), edge(.292, -7)], 1.),
        ('steel', [edge(.292, -7), edge(.309, -4)], .86)
    ]:
        surface(part, mat, rings, out=FRONT, flat=True, shade=light)
    # Folds in the central dish converge on the single load-bearing ridge.
    rim = edge(.309, -4)
    count = len(rim)
    mesh(part, 'steel', np.vstack((rim, apex)),
         [(k, (k+1) % count, count) for k in range(count)], out=FRONT, flat=True, shade=.77)


def right_cuff():
    part = 'M11_Gaiter_R'
    shell(part, 'rubber', [(375, 1001, 17, 95, 110), (370, 1045, 10, 111, 130),
          (367, 1089, 14, 120, 166), (365, 1113, 15, 122, 169),
          (365, 1138, 14, 108, 142)], power=.75)
    shell(part, 'iron', [(367, 1094, 15, 118, 166), (366, 1099, 16, 121, 172),
          (365, 1108, 17, 121, 171), (365, 1112, 17, 120, 165)], shade=.68)
    # The bulging front apron and silver back strap meet at two flush
    # pivot bosses. The instep rises in the middle to clear the toe cap.
    upper = np.array([(255, 1011, 15), (267, 1026, 94), (316, 1011, 146),
        (365, 1009, 153), (436, 1024, 142), (472, 1051, 92), (485, 1035, 14)], float)
    foot = np.array([(229, 1124, 22), (246, 1119, 128), (293, 1089, 171),
        (346, 1082, 194), (423, 1088, 182), (466, 1114, 124), (495, 1138, 35)], float)
    # A rounded cubic section keeps the team-colour highlight continuous.
    ts = np.arange(len(foot))
    mids = np.linspace(0, len(foot)-1, 37)
    upper = CubicSpline(ts, upper, bc_type='natural')(mids)
    foot = CubicSpline(ts, foot, bc_type='natural')(mids)
    outward = unit((foot-[362, 0, 12])*[1, 0, 1])
    def band(t, relief):
        return upper*(1-t)+foot*t+outward*relief
    sweep(part, 'black', np.stack([band(.03, -30), band(.04, -3), band(.233, 2),
          band(.898, -4), band(1.17, -9), band(1.16, -31)], axis=1))
    sweep(part, 'blue', np.stack([band(.159, -14), band(.169, -1), band(.318, 1),
          band(.58, 7), band(.93, 9), band(1., 7), band(1.034, 1), band(.953, -16)], axis=1))
    sweep(part, 'iron', np.stack([band(.981, 2), band(1.009, 7),
          band(1.052, 4), band(1.075, -11)], axis=1), shade=.8)

    # The heel strap is one returned casting with a deeper middle panel.
    rear = np.array([(232, 1084, 25), (228, 1081, -48), (239, 1077, -103),
        (284, 1071, -140), (366, 1068, -151), (444, 1073, -138),
        (491, 1084, -94), (501, 1089, -26), (497, 1093, 36)], float)
    normal = unit((rear-[364., 0., -12.])*[1, 0, 1])
    layers = [(h*DOWN+rear+r*normal) for h, r in [
        (-38, -36), (-40, -4), (-36, 3), (-29, 6), (17, 10),
        (24, 5), (27, -26), (13, -36)]]
    sweep(part, 'steel', np.stack(layers, axis=1), flat=True, shade=.85)
    for i in [2, 3, 5, 6]:
        sockets(part, [rear[i]+normal[i]*8-DOWN*8], normal[i], 4.4)
    for p, n in [((239, 1086, 60), (-.944, -.088, .32)),
                 ((486, 1099, 61), (.928, -.087, .365))]:
        lock(part, p, n, 39)


def right_boot():
    part = 'M11_Boot_R'
    # Local (width, length) plan. The last has two distinct lobes and a
    # shallow waist under the arch. Heel and toe share the same level datum.
    half = np.array([(0, 290), (60, 282), (111, 254), (141, 199),
        (155, 130), (153, 59), (144, 1), (150, -64),
        (145, -111), (121, -151), (67, -178), (0, -183)], float)
    outline = np.vstack((half, half[-2::-1]*[-1., 1.]))
    curve = CubicSpline(np.linspace(0, 1, len(outline)), outline, bc_type='periodic')
    yaw = BOOT_YAW
    side = np.array([np.cos(yaw), 0., -np.sin(yaw)])
    fore = np.array([np.sin(yaw), 0., np.cos(yaw)])
    origin = np.array([365., FLOOR, 0.])

    def sole(uv, height):
        return origin+np.asarray(uv) @ np.stack((side, fore))-np.asarray(height)[..., None]*DOWN

    plan = curve(np.arange(88)/88)
    def row(h, w, d, advance=0):
        return sole(plan*[w, d]+[0, advance], h)

    sweep(part, 'rubber', [row(18, .912, .917), row(21, .997, .973),
                           row(36, .99, .98), row(44, .93, .93)])
    sweep(part, 'steel', [row(29, .972, .972), row(33, 1., .999),
        row(50, .975, .99), row(65, .941, .963), row(68, .903, .949)], shade=.86)

    def segment(start, stop, profile, material, shade):
        heights = [h for h, d in profile]
        scales = np.array([d for h, d in profile])
        sections = []
        for k in [0., .068, .21, .39, .61, .79, .932, 1.]:
            p = curve(start+k*(stop-start))
            wear = .016 if k in (0., 1.) else 0
            sections.append(sole((scales-wear)[:, None]*p, heights))
        sweep(part, material, sections, flat=True, shade=shade)

    # Continuous stepped shoes around the perimeter; the flat returns on
    # the underside leave real recesses between the individual tread blocks.
    tread = [(0, .831), (0, 1.012), (3, 1.047), (25, 1.047),
             (31, 1.03), (31, .955), (19, .90), (17, .819)]
    for k in range(18):
        segment((k-.473)/18, (k+.473)/18, tread, 'iron' if k % 3 == 0 else 'black', .93)
        if k % 2 == 0:
            spot = sole(curve(k/18)*.911, 0.)
            stud(part, 'black', spot-1.6*DOWN, DOWN, 5., 1.6, sides=10)
    rim = [(31, .94), (31, 1.008), (35, 1.019), (49, 1.006),
           (62, .97), (65, .952), (65, .9)]
    for k in range(14):
        segment((k-.485)/14, (k+.485)/14, rim, 'steel', .99)
    for t in [-.131, -.049, .049, .131, .343, .448, .552, .657]:
        tangent = curve(t, 1) @ np.stack((side, fore))
        n = unit(np.cross(tangent, DOWN))
        sockets(part, [sole(curve(t)*1.006, 46.)], n, 4.6)

    # Individual bottom pads follow the front, arch and heel groupings
    # on S01-B. A raised centre block leaves the arch open between them.
    pad = [(0, 246), (48, 241), (42, 174), (-42, 174), (-48, 241)]
    plate(part, 'iron', sole(pad, 0), 22*DOWN, 4)
    for s in [-1, 1]:
        for points in [
            [(51, 175), (59, 233), (88, 213), (111, 162), (94, 158)],
            [(71, 98), (123, 86), (123, 140), (66, 149)],
            [(66, 42), (115, 27), (121, 76), (69, 84)],
            [(62, -18), (117, -25), (116, 16), (62, 29)],
            [(66, -91), (120, -105), (122, -38), (67, -33)],
            [(54, -100), (113, -117), (78, -141), (44, -114)],
            [(10, 157), (55, 155), (58, 88), (14, 87)]
        ]:
            plate(part, 'black', sole(np.array(points)*[s, 1], 0), 24*DOWN, 4)
    for y, w, d, recess in [(63, 51, 16, 1), (7, 53, 30, 6), (-65, 57, 22, 0),
                             (-125, 42, 25, 0)]:
        foot = sole(np.asarray(chamfered(w, d, 5))+[0, y], recess)
        plate(part, 'iron', foot, 24*DOWN, 4, shade=.84)

    # One rounded instep from the toe rim to the ankle, bounded by a
    # small returned heel plate. The two toe seams follow that same curve.
    levels = [(55, .867, .88, 0), (66, .875, .89, 0), (78, .856, .875, -1),
              (87, .83, .82, -2), (99, .792, .743, -3), (107, .756, .656, -5),
              (116, .735, .55, -8), (155, .681, .474, -7)]
    sweep(part, 'iron', [row(*k) for k in levels], shade=1.2)
    for t in [-.039, .039]:
        seam = [sole(curve(t)*[w+.003, d+.003]+[0, z], h) for h, w, d, z in levels[1:]]
        tube(part, 'black', seam, 1.5, sides=8)
    segment(.352, .648, [(61, .846), (62, .911), (67, .924), (88, .864),
                         (96, .814), (98, .71)], 'iron', 1.06)


def fit_boot(p, normal, left):
    """Fit a finished boot in pattern space around the unchanged ankle.
    Carry the tread, toe seams, cuff pivots and small wear chips together.
    """
    c, s = np.cos(BOOT_YAW), np.sin(BOOT_YAW)
    axes = np.array([[c, 0., -s], DOWN, [s, 0., c]])
    pivot = ANKLE.copy()
    if left:
        axes[:, 0] *= -1
        pivot[0] = 2*MID-pivot[0]
    local = (p-pivot) @ axes.T
    width, height, length = local.T
    # Full fit below the instep; fade to zero where the cuff meets the shin.
    u = np.clip((height+68.)/130., 0., 1.)
    amount = u*u*(3.-2.*u)
    slope = 6.*u*(1.-u)/130.
    trim = np.where(length >= 0., .15, .06)
    across, along = 1.-.10*amount, 1.-trim*amount
    # Inverse transpose of the varying fit, including the taper.
    n = normal @ axes.T
    n[:, 0] /= across
    n[:, 2] /= along
    n[:, 1] += slope*(.10*width*n[:, 0]+trim*length*n[:, 2])
    local[:, 0] *= across
    local[:, 2] *= along
    return local @ axes+pivot, unit(n @ axes)


def build():
    waist()
    right_thigh()
    right_knee()
    right_cuff()
    right_boot()
    # The character's right is screen left. Reflect only the four complete
    # limb groups; reverse triangle winding along with the X normal.
    source = ('M11_Thigh_R', 'M11_Knee_R', 'M11_Gaiter_R', 'M11_Boot_R')
    for (part, mat), pieces in list(parts.items()):
        if part not in source:
            continue
        target = parts[part[:-1]+'L', mat]
        for p, n, c, f in pieces:
            target.append((p*[-1., 1., 1.]+[2*MID, 0., 0.],
                           n*[-1., 1., 1.], c.copy(), f[:, [0, 2, 1]]))
