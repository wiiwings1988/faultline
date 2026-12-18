"""Twin radiator cassette and the two structural carry arches, Marine 10."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from sculpt import surface, mesh, sweep, plate, stud


# Horizontal body axes in the drawing. Positive w runs from the grille
# towards the breast. All housing dimensions below are in this frame.
U = np.array([.848, 0., -.530])
Y = np.array([0., 1., 0.])
W = np.array([.530, 0., .848])
BASE = np.array([529., 0., 0.])
PACK = 'ThermalPack'


def point(u, y, w):
    return (BASE + np.asarray(u)[..., None] * U + np.asarray(y)[..., None] * Y
            + np.asarray(w)[..., None] * W)


def octagon(u, y, w, width, height, cut):
    a, b = width * .5, height * .5
    xy = np.array([[-a+cut, -b], [a-cut, -b], [a, -b+cut], [a, b-cut],
                   [a-cut, b], [-a+cut, b], [-a, b-cut], [-a, -b+cut]])
    return point(xy[:, 0] + u, xy[:, 1] + y, w)


def fastener(part, base, n, r):
    """Countersunk hex socket with a narrow, unpainted lip."""
    stud(part, 'black', base - .55*n, n, r, 1.1, sides=16, bevel=.35)
    stud(part, 'steel', base + .48*n, n, .74*r, 1.4, sides=14, bevel=.52)
    stud(part, 'bore', base + 1.84*n, n, .46*r, .16, sides=6, bevel=0)


def exchanger(side):
    """One half of the rear plate. Each vent opens into a real deep well."""
    x = side * 74
    # The two inner edges meet at the centre line. The outer corners
    # register against the chamfer of the surrounding pressure case.
    outline = np.array([[0, 145], [136, 145], [155, 164], [155, 313],
                        [133, 335], [0, 335], [0, 314], [0, 163]])
    edge = point(side * outline[:, 0], outline[:, 1], -249)

    def port(w, width, height, cut):
        ring = octagon(x, 234, w, width, height, cut)
        return ring if side > 0 else ring[[1, 0, 7, 6, 5, 4, 3, 2]]

    aperture = port(-249, 114, 125, 17)
    throat = port(-242, 103, 114, 14)
    base = port(-211, 100, 111, 13)
    surface(PACK, 'iron', [edge, aperture], out=-W, flat=True, shade=1.12)
    surface(PACK, 'steel', [aperture, throat], out=-W, flat=True, shade=.83)
    recess = np.array([throat, base])
    surface(PACK, 'black', recess, out=recess.mean(1, keepdims=True)-recess,
            flat=True, shade=[.86, .38])
    plate(PACK, 'bore', base, -W*4, .7, shade=.47)

    # Five folded blades. The bronze is restricted to the leading roll
    # and reflected light can reach the dull return underneath each fold.
    section = np.array([[-238, -1], [-236, -4], [-218, -10],
                        [-215, -9], [-216, -5], [-234, 4], [-238, 2]])
    for i in range(-2, 3):
        y = 235 + 20*i
        half = 45 if abs(i) == 2 else 51
        plate(PACK, 'iron', point(x+half, section[:, 1]+y, section[:, 0]), U*(2*half), .7)
        plate(PACK, 'brass', octagon(x, y+.5, -239, 2*half-2, 5.4, 1.7),
              -W*5, .8, shade=.88)
        for s in (-1, 1):
            plate(PACK, 'black', octagon(x+s*(half-4), y, -239.8, 6, 9, 1),
                  -W*17, .7)
    for u, y in [(34, 157), (124, 158), (144, 192), (144, 289), (111, 320), (32, 320)]:
        fastener(PACK, point(side*u, y, -249), -W, 4.65)


def cassette():
    # Rubber isolation pad, main pressure case, then the machined frame.
    # No solid cap crosses the rear apertures.
    plate(PACK, 'rubber', octagon(0, 249, -153, 297, 199, 31), -W*56, 6)
    plate(PACK, 'iron', octagon(0, 239, -209, 328, 205, 29), -W*83, 10)
    profile = [(-188, 327, 203, 28), (-195, 332, 208, 29), (-233, 332, 208, 29),
               (-246, 321, 198, 26), (-249, 310, 190, 21)]
    shells = [octagon(0, 240, *row) for row in profile]
    for i, mat in enumerate(('iron', 'steel', 'steel', 'bright')):
        sweep(PACK, mat, shells[i:i+2], flat=True, caps=False,
              shade=(.78, .98, .91, .72)[i])
    for side in (-1, 1):
        exchanger(side)
        # The lower two keys engage the belt-side sockets on the case.
        plate(PACK, 'black', octagon(side*97, 341, -191, 48, 44, 9), -W*58, 4)
        plate(PACK, 'iron', octagon(side*97, 342, -200, 37, 35, 6), -W*17, 3)
        fastener(PACK, point(side*97, 350, -200), -W, 5)
    plate(PACK, 'steel', octagon(0, 167, -253, 31, 45, 7), -W*7, 2, shade=.85)
    fastener(PACK, point(0, 176, -253), -W, 5.5)


# Each station specifies longitudinal position, distance from centre line,
# half width, height of the ridge, and depth of the structural section.
# The front feet turn inward to land on the chassis, clear of the head.
_stations = np.array([
    [-233, 143, 48, 128, 51], [-217, 142, 52, 100, 61],
    [-180, 137, 54,  72, 67], [-137, 131, 55,  51, 69],
    [-108, 128, 54,  43, 69], [ -88, 129, 52,  47, 68],
    [ -62, 132, 50,  68, 64], [ -37, 139, 47, 103, 56],
    [ -18, 143, 44, 138, 43],
], dtype=float)
_section = PchipInterpolator(_stations[:, 0], _stations[:, 1:])


def bridge_point(side, w, lateral, height, offset=0.):
    """Lateral and height are fractions of local half-width and depth."""
    u, half, crown, depth = np.moveaxis(_section(w), -1, 0)
    x = side * (u + half*lateral)
    camber = 7*lateral*lateral + 4*lateral
    return point(x, crown + .037*x + camber + depth*height + offset, w)


def bridge_shell(part, side, steps, section, finishes):
    # Separate longitudinal strips: smooth across the bend, hard across
    # the rails and the two stepped edges of the top wear insert.
    rings = np.stack([bridge_point(side, steps, *v) for v in section], axis=1)
    for j, mat in enumerate(finishes):
        k = (j + 1) % len(section)
        pair = rings[:, [j, k]]
        radial = pair - rings.mean(1, keepdims=True)
        surface(part, mat, pair, wrap=False, out=radial)
    n = len(section)
    faces = [[n, i, (i+1) % n] for i in range(n)]
    for rim, outward in [(rings[0], -W), (rings[-1], W)]:
        mesh(part, finishes[1], np.vstack([rim, rim.mean(0)]), faces, out=outward)


def bridge(side):
    part = 'PackBridgeR' if side < 0 else 'PackBridgeL'
    spans = np.unique(np.r_[np.linspace(-233, -18, 38), _stations[:, 0]])
    section = [(-.82, 0), (-.31, 0), (.31, 0), (.82, 0),
               (1, .12), (1, .82), (.89, .94), (-.89, .94), (-1, .82), (-1, .12)]
    bridge_shell(part, side, spans, section,
                 ['steel', 'steel', 'steel', 'bright', 'steel', 'iron', 'black',
                  'iron', 'steel', 'bright'])
    # Cobalt sacrificial pad over a dark gasket. The narrow unpainted
    # shoulders of the casting stay visible from both overhead views.
    pad = [(-.65, 0, -6), (-.25, 0, -6), (.25, 0, -6), (.65, 0, -6),
           (.73, 0, -4), (.76, 0, 1), (-.76, 0, 1), (-.73, 0, -4)]
    bridge_shell(part, side, np.linspace(-196, -92, 24), pad,
                 ['blue', 'blue', 'blue', 'navy', 'rubber', 'rubber', 'rubber', 'navy'])
    for w in (-177, -111):
        for k in (-.50, .50):
            p = bridge_point(side, w, k, 0, -6)
            tangent = bridge_point(side, w+1, k, 0) - bridge_point(side, w-1, k, 0)
            across = bridge_point(side, w, .55, 0) - bridge_point(side, w, -.55, 0)
            normal = side*np.cross(across, tangent)
            fastener(part, p, normal/np.linalg.norm(normal), 3.5)
    for w in (-185, -69):
        p = bridge_point(side, w, 1, .45)
        fastener(part, p, side*U, 4.4)
    # A short inboard mounting shoe joins each front foot to the hull.
    plate(part, 'iron', octagon(side*134, 158, -32, 84, 88, 14), -W*51, 8)


def build():
    cassette()
    for side in (-1, 1):
        bridge(side)
