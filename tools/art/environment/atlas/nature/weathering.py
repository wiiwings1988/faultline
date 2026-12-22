"""Ambient shelter and pigment breakup in an assembled prop's rest space."""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates


def shell(parts, origin, spacing, size):
    # Include the interiors of large faces. Counting vertices would darken
    # a fine mesh more than a coarse neighbour with exactly the same shape.
    shape = np.ceil(size/spacing).astype(int)+3
    field = np.zeros(shape, np.float32)
    for p, _, _, _, faces in parts.values():
        tri = ((p-origin)/spacing+1)[faces]
        edge = np.roll(tri, 1, axis=1)-tri
        longest = np.linalg.norm(edge, axis=2).max(axis=1)
        levels = np.ceil(np.log2(np.maximum(1, longest/.85))).astype(int)
        for level in np.unique(levels):
            n = 2**level
            i, j = np.tril_indices(n+1)
            weights = np.stack((n-i, i-j, j), axis=1)/n
            faces_at_level = tri[levels == level]
            batch = max(1, 100000//len(weights))
            for start in range(0, len(faces_at_level), batch):
                q = weights @ faces_at_level[start:start+batch]
                field[tuple(np.rint(q).astype(int).reshape(-1, 3).T)] = 1
    return gaussian_filter(field, .63, mode='constant')


def ambient(parts, origin, size):
    """Estimate short-range occlusion along each vertex's normal hemisphere."""
    spacing = max(float(size.max())/92, .48)
    field = shell(parts, origin, spacing, size)
    points = np.concatenate([part[0] for part in parts.values()])
    normals = np.concatenate([part[1] for part in parts.values()])
    # Step off the surface to avoid self-occlusion at a chamfer. Samples
    # cover a short radius only; large shadows remain the stage's job.
    start = (points-origin)/spacing+1+.78*normals
    blocked = np.zeros(len(points))
    weight = np.zeros(len(points))
    for i in range(24):
        y = (i+.5)/12-1
        azimuth = i*2.39996323
        r = np.sqrt(1-y*y)
        d = np.array([r*np.cos(azimuth), y, r*np.sin(azimuth)])
        cos = normals @ d
        idx = np.flatnonzero(cos > .16)
        rays = start[idx]
        hit = np.zeros(len(idx))
        for dist, gain in ((1.3, 1.), (2.35, .94), (3.8, .76), (5.6, .5), (8., .3)):
            density = map_coordinates(field, (rays+dist*d).T, order=1)
            hit = np.maximum(hit, np.minimum(1., density*1.77)*gain)
        weight[idx] += cos[idx]
        blocked[idx] += hit*cos[idx]
    return blocked/np.maximum(.01, weight)


def finish(parts, low, high):
    """Keep the textures tileable and add larger features across UV islands."""
    ao = ambient(parts, low, high-low)
    offset = 0
    for batch, (p, _, _, linear, _) in parts.items():
        mat = batch[1] if isinstance(batch, tuple) else batch
        cavity = ao[offset:offset+len(p), None]
        offset += len(p)
        if mat in ('ember', 'lumen', 'amber'):
            continue
        x, y, z = p.T
        broad = np.sin(.09*x+.145*y+.064*z+.74*np.sin(.18*z-.12*y))
        fleck = np.sin(.24*x-.169*z+1.3*np.sin(.2*y+.075*x))
        patina = (.57*broad+.43*fleck)[:, None]
        # All gains are in linear reflectance. The lower bound protects dark
        # bark and cinder from losing the last few levels of an 8-bit vertex.
        strength = .42 if mat in ('leaf', 'hive', 'wax') else .55
        linear *= np.maximum(.52, 1.-strength*cavity)
        if mat in ('rock', 'shale', 'reef', 'cinder'):
            # Sediment with a broken edge runs across individual facets.
            seam = np.sin(y*.52+x*.074+z*.06+.6*fleck)
            bedding = np.exp(-((seam+.27)/.21)**2)[:, None]
            linear *= (1.-.21*bedding)*(1.+patina*[.25, .15, .09])
            if mat == 'cinder':
                linear += .019*bedding*np.array([1., .61, .31])
        elif mat in ('bark', 'stem'):
            # Grey flaking bark gives way to a muted moss stain at the foot.
            root = np.clip(1.-y[:, None]/17, 0., 1.)*np.clip(.57+patina, 0., 1.)
            linear *= (1.+patina*[.18, .22, .28])*(1.+root*[-.14, .22, .015])
        elif mat == 'leaf':
            linear *= 1.+patina*[.29, .135, -.087]
        elif mat in ('wax', 'hive', 'ivory'):
            linear *= 1.+patina*[.27, .108, -.075]
        np.clip(linear, 0., 1., out=linear)
