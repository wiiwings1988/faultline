"""S01-C. Orthographic drawing coordinates, 500 units per metre."""
import numpy as np
from scipy.interpolate import CubicSpline

from sculpt import plate, stud, surface, sweep, tube
from weapon import sleeve


TRIGGER_WRIST = (286, 607, 451)
SUPPORT_WRIST = (935, 611, 288)
MUZZLE = (1154, 653, 412)
AXIS = MUZZLE[2]


def body(part, mat, outline, half, bevel=2, shade=1):
    plate(part, mat, [(x, y, AXIS+half) for x, y in outline],
          (0, 0, 2*half), bevel, shade=shade)


def sides(part, mat, outline, depth, thickness, bevel=1, shade=1):
    for sign in (-1, 1):
        plate(part, mat, [(x, y, AXIS+sign*depth) for x, y in outline],
              (0, 0, sign*thickness), bevel, shade=shade)


def screw(part, x, y, depth, r):
    for side in (-1, 1):
        n = np.array([0, 0, side])
        p = np.array([x, y, AXIS+side*depth])
        stud(part, 'black', p-n, n, r, 1.7, bevel=.5)
        stud(part, 'bright', p+.6*n, n, r*.81, 1.6, bevel=.65)
        stud(part, 'iron', p+2*n, n, r*.59, .65, sides=8, bevel=.15)
        stud(part, 'bore', p+2.6*n, n, r*.34, .25, sides=6, bevel=.1)


def stock():
    # Two butt pads and a wraparound heel. The middle is an open frame:
    # the trigger, grip and the guard each have their own depth.
    part = 'Stock'
    body(part, 'iron', [(212, 673), (221, 656), (307, 656), (315, 719),
                        (285, 782), (217, 782), (210, 768)], 41, 4, .75)
    for top, bottom in [(657, 718), (718, 785)]:
        body(part, 'black', [(207, top+12), (216, top), (234, top),
                             (235, bottom), (215, bottom), (207, bottom-10)], 45, 2)
        sides(part, 'iron', [(208, top+13), (228, top+13), (228, bottom-6),
                             (208, bottom-6)], 47, 5, 2, .84)
    sides(part, 'steel', [(232, 666), (288, 666), (282, 742), (263, 767),
                          (232, 767)], 44, 9, 2, .69)
    screw(part, 247, 753, 44, 7.7)
    body(part, 'rubber', [(317, 636), (375, 647), (372, 675),
                         (331, 758), (275, 754), (281, 707)], 27, 5)
    for i in range(4):
        x, y = 303-7*i, 685+16*i
        sides(part, 'iron', [(x, y), (x+44, y+2), (x+40, y+12),
                             (x-3, y+10)], 29, 5, 1.8, .78)
    frame = np.array([
        [(278, 645), (433, 645), (453, 662), (453, 720),
         (426, 768), (417, 772), (282, 772), (258, 747)],
        [(304, 670), (416, 670), (428, 679), (428, 713),
         (409, 744), (402, 746), (298, 746), (281, 733)]], dtype=float)
    outer, inner = frame
    rings = []
    for fraction, depth in ((0, -34), (.12, -37), (.88, -37), (1, -33),
                            (1, 33), (.88, 37), (.12, 37), (0, 34), (0, -34)):
        xy = outer+(inner-outer)*fraction
        rings.append(np.column_stack((xy, np.full(len(xy), AXIS+depth))))
    surface(part, 'iron', np.asarray(rings)[:, ::-1], flat=True, shade=.89)
    screw(part, 415, 761, 37, 3.7)
    tube(part, 'iron', [(397, 655, 413), (406, 684, 413),
                       (401, 708, 413), (387, 720, 413)],
         [9, 7, 6, 4], steps=18, sides=12, shade=.83)


def shroud():
    part = 'Shroud'
    # The three vents cut through the bevel as well as the side. The open
    # bridge intervals are specified at the upper and lower edges.
    bridges = [(367, 996, 382, 962), (1018, 1037, 984, 1003),
               (1060, 1079, 1026, 1045), (1101, 1113, 1067, 1113)]
    courses = [(614, 41), (615.6, 45), (626, 59), (629, 60), (656, 60)]
    body(part, 'bore', [(363, 615), (1119, 615), (1119, 676),
                        (940, 676), (377, 651)], 39, 1)
    sides(part, 'bore', [(952, 616), (1106, 616), (1106, 657), (952, 657)],
          41, 5, .8, .72)
    body(part, 'steel', [(377, 599), (1128, 599), (1135, 613),
                         (1110, 618), (368, 616)], 41, 2, .86)

    def strip(mat, left, right, out, shade=1):
        surface(part, mat, np.stack((left, right), axis=1), wrap=False,
                flat=True, out=out, shade=shade)

    for s in (1, -1):
        def rail(a, b, shift=0, recess=0, inside=False):
            return [(a+(b-a)*(y-614)/42+shift, y, AXIS+s*(38 if inside else z-recess))
                    for y, z in courses]

        for i, (a, b, c, d) in enumerate(bridges):
            strip('steel', rail(a, c), rail(b, d), (0, -.28, s), .92)
            for start, stop, sign in ((a, c, -1), (b, d, 1)):
                edge = rail(start, stop)
                bevel = rail(start, stop, 1.4*sign, 1.6)
                strip('bright', edge, bevel, (sign, 0, s), .95)
                strip('iron', bevel, rail(start, stop, 1.4*sign, inside=True),
                      (sign, 0, 0), .61)
            if i < 3:
                e = bridges[i+1][2]
                sill = [(d, 656, AXIS+s*60), (e, 656, AXIS+s*60)]
                turn = [(d+2, 653, AXIS+s*57), (e-2, 653, AXIS+s*57)]
                back = [(x, y, AXIS+s*38) for x, y, _ in turn]
                strip('bright', sill, turn, (0, -1, s))
                strip('steel', turn, back, (0, -1, 0), .62)

    sides(part, 'steel', [(381, 655.5), (920, 655.5), (920, 663),
                          (452, 663), (439, 659)], 59.9, 24, 1.2, .83)
    sides(part, 'steel', [(914, 655.5), (1111, 655.5), (1111, 691),
                          (940, 691), (929, 685)], 60, 24, 1.7, .91)
    sides(part, 'steel', [(436, 652), (479, 652), (469, 670),
                          (451, 670)], 61, 10, 1.75, .85)
    sides(part, 'iron', [(1084, 666), (1107, 666), (1107, 698),
                         (1078, 696), (1077, 681)], 62, 10, 1.5)
    for x, y, z, r in [(456, 653, 61, 6), (945, 683, 60, 5.8), (1091, 684, 62, 8)]:
        screw(part, x, y, z, r)


def muzzle():
    # The axis remains horizontal. The raked end of the collar exposes
    # the black inner throat even from a strictly orthographic side view.
    part = 'Muzzle'
    a = np.linspace(0, np.pi*2, 80, endpoint=False)
    c, s = np.cos(a), np.sin(a)

    def ring(x, height, width, cut, rake=0):
        radius = 1/np.maximum.reduce((abs(c), abs(s), (abs(c)+abs(s))/(2-cut)))
        y, z = height*c*radius, width*s*radius
        return np.stack((x-rake*z, MUZZLE[1]+y, AXIS+z), axis=-1)

    def casing(mat, rows, light=1):
        sweep(part, mat, [ring(*r) for r in rows], flat=True, shade=light, caps=False)

    def lip(mat, a, b, shade=1):
        surface(part, mat, [ring(*a), ring(*b)], out=(1, 0, .21), flat=True, shade=shade)

    casing('steel', [(1105, 51, 56, .26), (1111, 54, 62, .28),
                     (1125, 54, 62, .28), (1136, 44, 51, .29)], .92)
    lip('iron', (1136, 44, 51, .29), (1136, 39, 38, .26))
    casing('iron', [(1133, 41, 40, .24), (1141, 41, 40, .24)])
    casing('steel', [(1138, 39, 39, .24), (1143, 41, 39, .25, .10),
                     (1151, 41, 39, .25, .21), (1154, 38, 36, .25, .21)])
    lip('bright', (1154, 38, 36, .25, .21), (1154, 35, 33, .25, .21))
    lip('steel', (1154, 35, 33, .25, .21), (1154, 28, 26, .36, .21), .78)
    lip('iron', (1154, 28, 26, .36, .21), (1151, 25, 23, .36, .21), .75)
    wall = np.array([ring(*p) for p in [(1151, 25, 23, .36, .21), (1144, 25, 23, .36),
                                         (1142, 23, 21, .45), (1137, 23, 21, .45),
                                         (1136, 22, 20, .49), (1121, 22, 20, .49)]])
    surface(part, 'bore', wall, out=wall.mean(axis=1, keepdims=True)-wall, shade=.52)
    stud(part, 'bore', [1118, 653, AXIS], [1, 0, 0], 30, 3, shade=.3)


def sight():
    part = 'Sight'
    body(part, 'iron', [(375, 613), (386, 601), (756, 601), (762, 614)], 44, 2.5, .9)
    body(part, 'iron', [(463, 612), (476, 593), (485, 589),
                        (678, 589), (700, 613)], 37, 2.2)
    body(part, 'black', [(584, 596), (617, 581), (748, 581),
                         (781, 598), (769, 614), (594, 614)], 34, 2)
    sides(part, 'steel', [(587, 597), (617, 582), (674, 582), (668, 611),
                          (597, 611)], 40, 11, 2, .67)
    sides(part, 'iron', [(675, 582), (737, 582), (762, 599), (757, 612),
                         (669, 612)], 41, 12, 2.2)
    for x in (623, 655):
        sides(part, 'black', [(x, 582), (x+17, 582), (x+14, 599),
                              (x-4, 599)], 42, 6, 1)
        body(part, 'steel', [(x+1, 580), (x+15, 580), (x+12, 595),
                             (x-1, 595)], 43, 1.4, .77)
    sides(part, 'iron', [(469, 609), (480, 594), (583, 595),
                         (586, 610)], 44, 10, 1.4, .84)
    sides(part, 'steel', [(777, 601), (1109, 600), (1106, 614),
                          (768, 614)], 44, 9, 1.6, .82)


def receiver():
    part = 'Receiver'
    body(part, 'iron', [(356, 623), (1117, 624), (1117, 702),
                        (446, 703), (365, 656)], 40, 4, .82)
    body(part, 'black', [(448, 676), (1109, 676), (1127, 710),
                         (1108, 734), (450, 730)], 34, 4)
    sides(part, 'bore', [(454, 660), (915, 660), (927, 682),
                         (458, 686)], 47, 12, 1.7)
    sides(part, 'steel', [(470, 664), (916, 664), (915, 674),
                          (462, 674)], 51, 11, 1.4, .63)
    sides(part, 'iron', [(451, 674), (920, 674), (932, 693),
                         (455, 693)], 54, 16, 2, .94)
    sides(part, 'steel', [(510, 666), (713, 666), (705, 680),
                          (517, 680)], 56, 11, 1.8, .68)
    sides(part, 'iron', [(925, 690), (1105, 690), (1114, 706),
                         (940, 706)], 52, 15, 2)
    sides(part, 'iron', [(1047, 700), (1114, 700), (1107, 733),
                         (1067, 733)], 45, 15, 2.5, .86)
    for x in (461, 497, 718, 755, 791, 984, 1020):
        sides(part, 'iron', [(x, 705), (x+32, 705), (x+28, 724),
                             (x-3, 724)], 38, 8, 1.6, .68)
    # A slimmer section directly under the hand allows four gauntlet
    # fingers to curl up around the front without piercing the upper rail.
    body(part, 'rubber', [(804, 693), (951, 693), (966, 727),
                          (950, 736), (815, 736)], 38, 4)

    part = 'Magazine'
    body(part, 'black', [(483, 696), (757, 696), (726, 762),
                         (673, 799), (567, 799), (520, 759)], 38, 5, .92)
    body(part, 'iron', [(534, 690), (543, 675), (696, 675), (706, 690),
                        (663, 783), (577, 783)], 52, 3, .93)
    sides(part, 'steel', [(538, 691), (547, 676), (692, 676), (701, 691),
                          (659, 777), (581, 777)], 58, 13, 3, .72)
    sides(part, 'iron', [(575, 692), (665, 692), (652, 754),
                         (587, 754)], 59.2, 7, 2.2, .73)
    sides(part, 'steel', [(597, 702), (644, 702), (638, 754),
                          (601, 754)], 61, 7, 2.1, .77)
    sides(part, 'iron', [(600, 720), (641, 720), (637, 757), (603, 757)],
          61.5, 4, 1.3, .87)
    for x in (550, 689):
        screw(part, x, 685, 58, 5.6)
    for x in (559, 680):
        screw(part, x, 703, 58, 4.3)
    body(part, 'iron', [(575, 777), (665, 777), (657, 793),
                        (583, 793)], 50, 2, .77)


def finger(part, joints, span, radius, exposure, support=False):
    # Natural splines preserve the four specified contacts. Each articulated
    # plate has a short bevel at its two ends and a flexible knuckle between.
    curve = CubicSpline(np.arange(4), joints, bc_type='natural')
    t = np.linspace(0, 3, 23)
    core = radius*np.interp(t, [0, 1, 2, 2.77, 3], [.88, .89, .87, .77, .47])
    sleeve(part, 'rubber', curve(t), span, core, core, .7, .78)
    for j in range(3):
        joint = 2-j if support else j
        length = [.045, .09, .15, .41, .72, .85, .915, .97]
        widths = np.array([.78, .92, .98, 1, .99, .975, .92, .74])
        if j == 2:
            widths[-3:] = [.89, .73, .45]
        radius_j = radius*widths*(1-.045*joint)
        sleeve(part, 'steel' if joint == 0 else 'iron', curve(j+np.array(length)),
               span, radius_j, radius_j*1.04, .55, exposure*(1-.04*joint), True)


def trigger_hand():
    part = 'TriggerGlove'
    span = [.84, -.54, 0]
    # The wrist bearing is on the forearm. This underglove starts inside
    # its opening and closes behind the four separate knuckle plates.
    sleeve(part, 'rubber', [TRIGGER_WRIST, (291, 623, 465), (300, 644, 476),
                            (310, 665, 478), (318, 680, 473)],
           span, [49, 57, 63, 66, 60], [36, 38, 38, 34, 29], .61)
    sleeve(part, 'iron', [(281, 602, 457), (287, 613, 467), (296, 632, 475),
                          (306, 653, 478), (310, 659, 478)],
           span, [45, 58, 64, 67, 65], [31, 40, 43, 42, 37], .52, .91, True)
    plate(part, 'steel', [(241, 648, 524), (307, 601, 524), (322, 599, 524),
                          (348, 637, 524), (342, 649, 524), (263, 694, 524),
                          (250, 688, 524)], [-1, 2, 43], 4, shade=.69)
    for i, joints in enumerate([
        [(344, 640, 488), (371, 678, 495), (396, 704, 474), (397, 707, 422)],
        [(318, 661, 490), (341, 701, 498), (370, 729, 473), (370, 729, 422)],
        [(291, 679, 489), (315, 719, 494), (341, 742, 478), (342, 723, 446)],
        [(269, 692, 481), (287, 734, 487), (309, 751, 475), (323, 734, 448)]
    ]):
        finger(part, joints, span, [16, 16.7, 16, 14.8][i], .81-.046*i)
    finger(part, [(307, 622, 437), (329, 600, 393), (357, 614, 355),
                  (373, 655, 352)], [0, 1, -.1], 18.5, .74)


def support_hand():
    part = 'SupportGlove'
    span = [1, -.08, 0]
    # Follow the back of the receiver first. The palm turns forward only
    # below the handguard. The left wrist stays on its own side of the body.
    sleeve(part, 'rubber', [SUPPORT_WRIST, (927, 640, 300), (912, 677, 310),
                            (900, 714, 325), (896, 742, 350), (894, 753, 383),
                            (892, 754, 405)], span, [48, 56, 64, 72, 76, 74, 68],
           [40, 42, 40, 37, 29, 25, 20], .61, .94)
    sleeve(part, 'iron', [(931, 624, 287), (919, 653, 296), (902, 690, 308),
                          (897, 717, 321), (897, 731, 336)],
           span, [52, 61, 69, 73, 69], [41, 46, 45, 42, 36], .56, .9, True)
    for i, (x, offset, shift, r) in enumerate([
        (830, 4, 6, 14.4), (860, 0, 9, 15.8),
        (892, -1, 14, 16.7), (928, 4, 20, 17.3)
    ]):
        joints = [(x+shift+5, 752, 364), (x+shift, 762, 417),
                  (x+shift*.41, 744, 462), (x, 705+offset, 467)]
        finger(part, joints, span, r, .73-.024*i, support=True)
    finger(part, [(884, 672, 313), (856, 654, 326), (829, 644, 329),
                  (801, 651, 332)], [0, 1, 0], 17.5, .73)


def build():
    stock()
    receiver()
    shroud()
    sight()
    muzzle()
    trigger_hand()
    support_hand()
