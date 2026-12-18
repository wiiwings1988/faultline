"""The service rifle and both gauntlets, posed in the study's camera frame."""
import numpy as np
from scipy.interpolate import CubicSpline

from sculpt import surface, sweep, plate, stud, spow


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


# Coordinates on the receiver's near elevation. The depth axis points out
# of the right side of the weapon. Its front centre lands at (975,467,444).
def gun(x, y, d=0):
    return np.array([x + .27*(47-d), y - .18*(47-d), 299 + .28*(x-444.31) + d])


across = gun(0, 0, 1) - gun(0, 0)
forward = unit(gun(1, 0) - gun(0, 0))


def casting(mat, shape, half, bevel=2, light=1):
    plate('Receiver', mat, [gun(x, y, half) for x, y in shape],
          across*(2*half), bevel, shade=light)


def cheeks(mat, shape, outer, depth, bevel=1, light=1):
    for side in (1, -1):
        plate('Receiver', mat, [gun(x, y, side*outer) for x, y in shape],
              side*depth*across, bevel, shade=light)


def socket(x, y, z, r):
    for side in (1, -1):
        n = unit(across)*side
        p = gun(x, y, side*z)
        stud('Receiver', 'black', p-n, n, r, 2, bevel=.7)
        stud('Receiver', 'bright', p+n, n, .82*r, 1.7, sides=12, bevel=.5)
        stud('Receiver', 'bore', p+2.6*n, n, .52*r, .35, sides=6, bevel=.1)


def vented_shroud():
    # The outer wall and the upper chamfer share an edge. Cut three raked
    # slots through both, with a turned lip, dark inner walls and a lower sill.
    # Each interval is one solid bridge, specified at its top and bottom.
    bridges = [(426, 833, 419, 803), (850, 869, 820, 839),
               (886, 906, 856, 876), (923, 934, 893, 934)]

    def level(x, t):
        return 419 + .023*(x-422) + t*(46 - .013*(x-422))

    def strip(mat, a, b, out, shade):
        surface('Shroud', mat, np.stack([a, b], axis=1), wrap=False,
                out=out, flat=True, shade=shade)

    for side in (1, -1):
        normal = side*across
        for i, (l0, r0, l1, r1) in enumerate(bridges):
            def rail(a, b, shift=0, inset=0, floor=False):
                line = []
                for t, z in ((0, 30), (.045, 34), (.29, 47), (.35, 49), (1, 49)):
                    x = a + (b-a)*t + shift
                    line.append(gun(x, level(x, t), side*(29 if floor else z-inset)))
                return np.array(line)

            left, right = rail(l0, l1), rail(r0, r1)
            strip('steel', left, right, normal, .88)
            for a, b, sign, slot in ((l0, l1, -1, i > 0), (r0, r1, 1, i < 3)):
                edge = rail(a, b)
                bevel = rail(a, b, 1.6*sign, 1.2)
                strip('bright', edge, bevel, normal+sign*forward, .95)
                strip('iron' if slot else 'steel', bevel, rail(a, b, 1.6*sign, floor=True),
                      sign*forward, .67 if slot else .92)
            if i < 3:
                end = bridges[i+1][2]
                lip = [gun(x, level(x, 1), side*49) for x in (r1, end)]
                turn = [gun(x, level(x, 1)-2, side*46) for x in (r1+2, end-2)]
                seat = [gun(x, level(x, 1)-2, side*29) for x in (r1+2, end-2)]
                strip('bright', lip, turn, normal+[0, -1, 0], .88)
                strip('steel', turn, seat, [0, -1, 0], .69)

    # Dark barrel visible down each slot. The top spine is continuous.
    casting('bore', [(415, 425), (931, 436), (931, 498),
                     (780, 498), (421, 469)], 30, 2)
    casting('steel', [(427, 419), (934, 430.78), (934, 437),
                      (421, 426)], 30, 1.35, .91)
    cheeks('steel', [(420, 464.8), (774, 468.52), (773, 475),
                     (488, 470), (436, 468)], 48.9, 20, 1.3, .82)
    cheeks('steel', [(769, 468.47), (934, 470.12), (934, 508),
                     (789, 505), (782, 500)], 49, 21, 1.7, .87)
    cheeks('iron', [(900, 482), (923, 482), (924, 508),
                    (903, 508), (898, 503)], 51, 4, 1.7)
    socket(912, 496, 51, 7.6)
    socket(792, 495, 49, 4.2)


def muzzle():
    # An octagonal breech sleeve steps down to a smaller muzzle block.
    # The throat has a deep counterbore and several turning marks inside.
    a = np.linspace(0, 2*np.pi, 64, endpoint=False)
    c, s = np.cos(a), np.sin(a)

    def ring(x, half_y, half_z, corner):
        # Only the block is milled flat. Inside the seat the bore is turned.
        radius = (np.ones_like(c) if corner is None else
                  1/np.maximum.reduce((abs(c), abs(s), (abs(c)+abs(s))/(2-corner))))
        return np.array([gun(x, 475.46+half_y*r*j, half_z*r*k)
                         for j, k, r in zip(c, s, radius)])

    def jacket(mat, profile, shade=1):
        rings = np.array([ring(*p) for p in profile])
        sweep('Muzzle', mat, rings, flat=True, shade=shade, caps=False)

    def lip(mat, outer, inner, shade=1):
        surface('Muzzle', mat, np.array([ring(*outer), ring(*inner)]),
                out=forward, flat=True, shade=shade)

    jacket('steel', [(927, 44, 45, .28), (933, 47, 49, .26),
                     (938, 47, 49, .26), (941, 43, 45, .26)], .91)
    lip('iron', (941, 43, 45, .26), (941, 37, 36, .26))
    jacket('black', [(939, 38, 37, .24), (946, 38, 37, .24)])
    jacket('steel', [(944, 35, 34, .2), (947, 36, 35, .2),
                     (959, 36, 35, .2), (962.31, 33, 32, .2)])
    lip('bright', (962.31, 33, 32, .2), (962.31, 31.6, 30.6, .19))
    lip('steel', (962.31, 31.6, 30.6, .19), (962.31, 24.5, 24.5, None), .83)
    lip('iron', (962.31, 24.5, 24.5, None), (959, 22, 22, None))
    wall = np.array([ring(x, r, r, None) for x, r in
                     [(959, 22), (955, 22), (954, 20), (950, 20), (949, 21),
                      (946, 21), (945, 19), (936, 19)]])
    surface('Muzzle', 'bore', wall, out=wall.mean(axis=1, keepdims=True)-wall, shade=.56)
    stud('Muzzle', 'bore', gun(934, 475.46), forward, 23, 2.2,
         sides=48, bevel=.25, shade=.23)


def sight():
    # Low iron sight with protective ears and a sliding lock at its heel.
    casting('black', [(436, 413), (700, 418), (710, 426), (426, 421)], 26, 1.6)
    casting('iron', [(542, 421), (591, 400), (676, 401),
                     (710, 418), (704, 427), (548, 424)], 24, 2)
    for x in (598, 614, 630):
        casting('steel', [(x, 403), (x+4, 397), (x+14, 397),
                          (x+13, 409), (x, 409)], 21, 1.35, .68)
    cheeks('iron', [(639, 425), (642, 396), (679, 397), (703, 414),
                    (699, 426)], 31, 11, 2.2, .92)
    cheeks('steel', [(562, 419), (593, 401), (601, 402), (594, 417),
                     (579, 421)], 27, 8, 1.6, .58)
    cheeks('black', [(599, 410), (612, 410), (607, 417), (596, 417)], 27.5, 6, .8)
    casting('steel', [(711, 425), (721, 420), (920, 424), (933, 430)], 17, .7, .77)


def receiver():
    # Main lower rail, trigger guard and rear grip.
    casting('iron', [(416, 450), (765, 457), (791, 510),
                     (491, 505), (417, 477)], 35, 3, .86)
    casting('black', [(423, 472), (487, 478), (463, 577),
                      (435, 583), (389, 554)], 24, 4)
    casting('iron', [(455, 557), (522, 558), (517, 569), (454, 569)], 18, 2.2)
    casting('black', [(533, 495), (543, 502), (523, 565), (513, 561)], 16, 2)
    casting('iron', [(492, 494), (507, 495), (493, 530), (488, 518)], 8, 1)
    casting('black', [(762, 479), (931, 487), (932, 531), (920, 554),
                      (803, 548), (783, 541)], 37, 4)
    cheeks('iron', [(781, 505), (933, 510), (925, 522),
                    (788, 518)], 44, 13, 1.5, .9)
    cheeks('iron', [(790, 518), (917, 521), (925, 553),
                    (804, 547)], 40, 10, 2.1, .61)
    cheeks('black', [(803, 523), (887, 525), (893, 541), (813, 538)], 41.4, 3, 1.1)
    cheeks('steel', [(532, 479), (659, 481), (652, 492), (533, 489)], 40, 12, 1.7, .62)
    cheeks('steel', [(660, 487), (772, 489), (777, 503),
                     (656, 499), (654, 494)], 41, 10, 1.8, .58)
    socket(541, 485, 40, 3.6)

    # Recessed hand stop behind the nose block. The palm curls under the
    # heel and the fingertips close against the outer side of the ribs.
    casting('black', [(651, 499), (786, 500), (798, 530),
                      (785, 551), (669, 550), (656, 538)], 32, 3.8)
    cheeks('iron', [(650, 500), (781, 503), (788, 517), (659, 514)],
           38, 10, 1.1, .68)
    for x in (675, 700, 725, 750, 775):
        cheeks('rubber', [(x-6, 517), (x+8, 517), (x+13, 547),
                          (x-1, 546)], 35, 6, 1.6, .71)

    # Tapered magazine well, a flared foot and two recessed ribs.
    casting('iron', [(530, 491), (663, 494), (631, 581), (574, 580)],
            38, 3.5, .67)
    cheeks('black', [(563, 502), (638, 503), (624, 555), (578, 552)], 39, 4, 2)
    for x in (571, 608):
        dx = 9 if x == 571 else -4
        cheeks('iron', [(x, 506), (x+25, 507), (x+21+dx, 546),
                        (x+6+dx, 545)], 42, 4.5, 1.5, .82)
        cheeks('steel', [(x, 506), (x+25, 507), (x+24, 516),
                         (x+3, 515)], 43, 3, 1, .58)
    casting('black', [(566, 573), (636, 575), (635, 586), (572, 584)], 41, 2.2)


# Each glove is swept in its own frame. The articulated metal tiles have
# squarer sections than the continuous undersuit and independent rolled ends.
def sleeve(part, mat, path, span, widths, heights, power, light=1, flat=False):
    path = np.array(path, dtype=float)
    axis = unit(np.gradient(path, axis=0))
    normal = unit(np.cross(axis, np.asarray(span)))
    cross = np.cross(normal, axis)
    a = np.linspace(0, 2*np.pi, 16 if flat else 24, endpoint=False)
    u, v = spow(np.cos(a), power), spow(np.sin(a), power)
    wide = cross*np.asarray(widths).reshape(-1, 1)
    deep = normal*np.asarray(heights).reshape(-1, 1)
    rings = path[:, None] + wide[:, None]*u[None, :, None] + deep[:, None]*v[None, :, None]
    sweep(part, mat, rings, flat=flat, shade=light)


def digit(part, joints, span, radius, light, thumb=False):
    # Piecewise cubic centreline, with metal rounds held clear of each fold.
    spline = CubicSpline(np.arange(4), joints, bc_type='natural')
    t = np.linspace(0, 3, 19)
    core = radius*np.interp(t, [0, 1, 2, 2.85, 3], [.91, .88, .85, .78, .57])
    sleeve(part, 'rubber', spline(t), span, core, core, .79, .86)
    for j in range(3):
        t = j+np.array([.042, .118, .20, .69, .84, .923])
        width = radius*(1-.065*j)*np.array([.85, .988, 1, .985, .956, .79])
        shell = 'steel' if thumb or j == 0 else 'iron'
        sleeve(part, shell, spline(t), span, width, 1.05*width,
               .52, light*(1-.06*j), flat=True)


def trigger_hand():
    part = 'TriggerGlove'
    across_palm = np.array([.54, -.84, .04])
    wrist = np.array([387, 471, 348])
    axis = unit(np.array([.84, .54, .11]))
    stations = np.array([-32, -25, -13, 5, 31, 49, 66, 75])
    sleeve(part, 'iron', wrist+stations[:, None]*axis, across_palm,
           [42, 51, 57, 64, 64, 60, 54, 41], [34, 39, 42, 45, 43, 39, 32, 23],
           .56, .86)
    cuff = np.array([-25, -21, -14, 4, 10, 13])
    sleeve(part, 'steel', wrist+cuff[:, None]*axis, across_palm,
           [56, 63, 66, 67, 65, 59], [42, 45, 50, 51, 49, 42], .47, .95, True)
    stud(part, 'iron', [400, 451, 395], [-.11, -.06, 1], 4.8, 3, sides=8)
    for i, joints in enumerate([
        [(411, 451, 375), (466, 485, 390), (500, 510, 366), (506, 523, 331)],
        [(397, 477, 382), (449, 508, 395), (483, 533, 369), (488, 538, 333)],
        [(384, 500, 380), (431, 531, 392), (467, 551, 365), (471, 551, 328)],
        [(369, 523, 369), (412, 551, 376), (444, 566, 355), (449, 567, 320)]
    ]):
        digit(part, joints, across_palm, [14.8, 14.8, 14.1, 12.5][i], .79-.05*i)
    digit(part, [(399, 448, 339), (435, 431, 354), (466, 440, 356), (486, 464, 340)],
          [0, 0, 1], 14.7, .91, True)


def support_hand():
    part = 'SupportGlove'
    span = [1, -.05, 0]
    sleeve(part, 'iron', [(764, 518, 277), (757, 539, 302), (749, 557, 323),
                          (742, 566, 351), (738, 567, 370)],
           span, [44, 55, 63, 60, 48], [34, 34, 32, 25, 18], .61, .8)
    for i, x in enumerate((687, 710, 734, 764)):
        offset = (0, 2, 2, -3)[i]
        joints = [(x+19, 560+offset, 326+i*6), (x+14, 580+offset, 366+i*6),
                  (x+6, 574+offset, 405+i*6), (x-2, 542+offset, 413+i*6)]
        digit(part, joints, span, [11.7, 12.5, 13.2, 13.7][i], .78)
    digit(part, [(794, 539, 299), (805, 551, 334), (805, 545, 375), (793, 513, 400)],
          span, 14, .67, True)


def build():
    receiver()
    vented_shroud()
    sight()
    muzzle()
    trigger_hand()
    support_hand()
