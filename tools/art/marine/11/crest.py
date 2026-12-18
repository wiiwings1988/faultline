"""Cast the shared human insignia directly onto the left pauldron."""
import json
from pathlib import Path
import subprocess

import numpy as np
from sculpt import mesh, surface, unit


def outlines():
    # The drawing and the HUD have one owner. Earcut preserves the deep
    # concavity of the central plate, which a fan from its centre would fill.
    script = """
        import {humanCrest} from './src/presentation/human-crest.mjs'
        import {ShapeUtils, Vector2} from 'three'
        const plates = humanCrest.plates.map(points => {
            const ring = points.map(([x, y]) => new Vector2(x, y))
            if (ShapeUtils.isClockWise(ring)) ring.reverse()
            const triangles = ShapeUtils.triangulateShape(ring, [])
            return [ring.map(p => p.toArray()), triangles]
        })
        process.stdout.write(JSON.stringify(plates))
    """
    result = subprocess.run(['node', '--input-type=module', '--eval', script],
                            cwd=Path(__file__).resolve().parents[4],
                            check=True, stdout=subprocess.PIPE, text=True)
    return json.loads(result.stdout)


def refine(xy, faces, steps=4):
    # Carry the miter vectors through the same splits as the planar mesh.
    # Adjacent triangles and the walls share identical edge samples.
    edge = unit(np.roll(xy, -1, axis=0)-xy)
    inward = np.stack([-edge[:, 1], edge[:, 0]], axis=1)
    bisector = unit(inward+np.roll(inward, 1, axis=0))
    miter = bisector/np.maximum(.4, np.sum(bisector*inward, axis=1, keepdims=True))
    data = np.column_stack((xy, miter))
    ring = np.arange(len(xy))
    for _ in range(steps):
        mids = {}
        points = list(data)

        def midpoint(a, b):
            key = (min(a, b), max(a, b))
            if key not in mids:
                mids[key] = len(points)
                points.append(.5*(data[a]+data[b]))
            return mids[key]

        split = []
        for a, b, c in faces:
            u, v, w = midpoint(a, b), midpoint(b, c), midpoint(c, a)
            split.extend([(a, u, w), (u, b, v), (w, v, c), (u, v, w)])
        ring = np.array([(a, midpoint(a, b)) for a, b in zip(ring, np.roll(ring, -1))]).ravel()
        faces = split
        data = np.asarray(points)
    return data[:, :2], data[:, 2:], np.asarray(faces), ring


def crest(bell):
    for outline, triangles in outlines():
        xy, miter, faces, rim = refine(np.asarray(outline)*2.96, triangles)

        def layer(inset, height):
            # The left Bell already reflects pattern X. Compensate here so
            # both wings and the diagonal stroke read correctly from the front.
            u, v = (xy+inset*miter).T
            x, y = 315.-u, 207.-v
            dx = bell.skin(x-.25, y)-bell.skin(x+.25, y)
            dy = bell.skin(x, y+.25)-bell.skin(x, y-.25)
            normal = unit(np.cross(dx, dy))
            return bell.skin(x, y)+height*normal, normal

        # The foot of the dark seat is recessed into the paint. The fine
        # metal return meets the matte insert 3.6 pattern units above it.
        bottom, normal = layer(-.92, -1.1)
        mesh(bell.part, 'bore', bottom, faces, out=-normal)
        spans = np.split(rim, len(outline))
        previous = bottom
        for material, inset, lift in [
            ('bore', -.92, 1.12), ('iron', -.1, 1.72),
            ('iron', 0., 2.86), ('bright', .53, 3.6)
        ]:
            current, normal = layer(inset, lift)
            # Split at the original corners, smooth within each curved edge.
            for span, after in zip(spans, spans[1:]+spans[:1]):
                idx = np.r_[span, after[0]]
                tangent = np.gradient(current[idx], axis=0)
                out = unit(np.cross(normal[idx], tangent))
                surface(bell.part, material, [previous[idx], current[idx]],
                        out=out, wrap=False)
            previous = current
        mesh(bell.part, 'ivory', previous, faces, out=normal)
