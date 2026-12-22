"""Slate, scree and lichen for the D52-02 study, sampled in 06b coordinates.

The colour is sRGB base colour, not radiance. No cavity or cast shadows.
Height is in the same units as the 100-unit trunk, not texture coordinates.
"""
import numpy as np


def fade(lo, hi, a):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def tint(rgb, target, weight):
    return rgb + (np.asarray(target, 'f') - rgb) * weight[:, None]


def lattice(key):
    k = (key ^ (key >> 16)) * np.uint32(0x7feb352d)
    k = (k ^ (k >> 15)) * np.uint32(0x846ca68b)
    k = k ^ (k >> 16)
    return (k >> 8).astype('f') * (2.0 / 16777216) - 1.0


def noise(x, y, z, seed):
    """Smooth 3D value field. The two ends of a UV seam sample the same rock."""
    a, b, c = np.floor(x), np.floor(y), np.floor(z)
    u, v, w = x-a, y-b, z-c
    u, v, w = u*u*(3-2*u), v*v*(3-2*v), w*w*(3-2*w)
    m, n, p = np.uint32(0x4371126b), np.uint32(0x1538ab11), np.uint32(0x793ddd51)
    k = (a.astype('int32').view('uint32') * m + b.astype('int32').view('uint32') * n
         + c.astype('int32').view('uint32') * p + np.uint32(seed))

    def row(q):
        return (1-u)*lattice(q) + u*lattice(q+m)

    return ((1-w)*((1-v)*row(k) + v*row(k+n))
            + w*((1-v)*row(k+p) + v*row(k+p+n)))


def cleavage(a, b):
    """Broken, elongated plates. Return joint width and per-plate mineral tint."""
    i, j = np.floor(a), np.floor(b)
    near, far = np.full_like(a, 8.), np.full_like(a, 8.)
    value = np.zeros_like(a)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            u, v = i+dx, j+dy
            site = u.astype('int32').view('uint32') * np.uint32(4799) + v.astype('int32').view('uint32') * np.uint32(957073)
            da = a-u-.5-.32*lattice(site)
            db = b-v-.5-.32*lattice(site+np.uint32(659))
            d = da*da + db*db
            value = np.where(d < near, lattice(site+np.uint32(891)), value)
            far, near = np.minimum(far, np.maximum(near, d)), np.minimum(near, d)
    return np.sqrt(far) - np.sqrt(near), value


def sample(p, n):
    """Nx3 float32 xyz, smooth normals -> Nx3 colour, N roughness, N relief."""
    x, y, z = np.asarray(p, 'f').T
    up = np.asarray(n, 'f')[:, 1]
    # Two sets of faults follow the slant of the actual folded beds in slate.py.
    # Include depth in the projection to carry the planes across each shelf.
    warp = noise(x*.081, y*.067, z*.076, 117)
    bed = y-.29*x+.21*z
    across = x-.74*y+.29*z
    grit = noise(5.1*x+1.3*y, 4.7*y-.6*z, 4.9*z-.4*x, 135)
    chip = noise(1.71*x-.45*z, 1.81*y+.77*x, 1.93*z+.21*y, 342)
    stain = noise(.21*x, .22*y, .24*z, 821)
    grain = .54*grit + .46*chip
    a = across + 1.1*warp + .39*stain + .13*grain
    b = bed + 1.35*np.sin(.1*x+.037*y) + .44*np.cos(.16*x+.22*z) + .45*warp
    plate, iron = cleavage(a/5.6, (b-.34*stain)/11.8)
    vein = noise(.46*a, 1.45*b, .38*z, 47)
    flint = noise(2.62*a, .36*b, .73*z, 223)
    mineral = noise(.125*a, .19*b, .16*z, 138)
    # A narrow dark joint, a broken quartz seam on its lip, then short mineral
    # streaks on the faster axis. Neither the gold edge nor the dark bed is lit.
    seam = (1-fade(.006, .051, plate))*fade(-.66, .26, stain+.24*vein)
    split = (1-fade(.025, .12, np.abs(mineral+.075*grain)))*fade(.07, .43, flint+.32*warp)
    rind = (1-fade(.013, .057, np.abs(plate-.052)))*fade(.19, .68, stain+.42*flake(grain, vein))
    thread = (1-fade(.009, .045, np.abs(b-13*np.round(b/13)+.23*stain)*.1))
    rust = np.clip(.75*rind + .49*thread*fade(.17, .62, mineral+.33*chip)
                   + .60*split*fade(.18, .5, stain+.42*warp), 0, 1)
    dry = 7.5*warp + 10.5*iron + 12*mineral + 9*vein + 10*flint + 21*grain
    dry -= 31*seam + 11*split + 8*thread
    colour = np.column_stack((68+dry+6*stain, 81+dry, 95+dry-7*stain))
    colour = tint(colour, [188, 145, 91], rust)
    height = .052*iron + .021*vein + .019*flint + .032*grain - .083*seam - .047*split
    rough = .62 + .075*mineral + .056*grain + .095*seam - .11*rust

    # The apron is a shallow dirt deposit, with individual mineral chips left
    # exposed at the eroded front edge and in the gaps between hummocks.
    shelf = fade(.46, .935, up)
    apron = (1-fade(.85, 4.4, y))*fade(-2.2, -.25, y)*fade(17, 28, z)
    soil = apron*shelf*fade(-.59, -.07, stain+.52*warp+.47*grain+.38)
    dirt = 14*warp + 14*stain + 24*chip + 24*grit
    soil_tone = np.column_stack((104+dirt, 83+.87*dirt, 62+.68*dirt))
    colour = tint(colour, soil_tone, soil)
    pebble = soil*fade(.48, .74, chip+.23*grit+.32*vein)
    colour = tint(colour, np.column_stack((127+dry,129+dry,125+dry)), pebble)
    height += soil*(.051*chip+.041*grit+.048*stain) + .135*pebble
    rough += .18*soil - .18*pebble

    # Moss lodges in joints, creeping over the upper rim in discontinuous
    # cushions. A low, dark lichen population can also occupy vertical facets.
    colony = noise(x*.046, y*.062, z*.073, 57)
    cushion = noise(x*.49, y*.57, z*.42, 170)
    dew = noise(1.2*x, .146*y, .86*z, 561)
    field = .56*colony+.34*stain+.26*cushion+.22*grain+.16*dew
    field += .51*shelf + .19*seam + .12*thread + .20*shelf*fade(61, 78, y)
    field += .13*apron+.10*fade(.08, .75, up)
    moss = fade(.622, .766, field)
    young = fade(.37, .91, field+.36*cushion+.27*grain)
    verdant = 20*young + 17*cushion + 15*dew + 27*grit + 19*chip
    mat = np.column_stack((52+verdant, 67+verdant, 29+.54*verdant))
    colour = tint(colour, mat, moss)
    height += moss*(.112+.065*cushion+.066*grain+.028*dew)
    rough += (.89+.06*grain-rough)*moss
    return (np.clip(colour/255., .036, .925).astype('f'),
            np.clip(rough, .38, .96).astype('f'), height.astype('f'))


def flake(chip, vein):
    return .6*chip + .4*vein
