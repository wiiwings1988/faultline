"""PLACEHOLDER_SC2. Bake cosine-weighted local visibility for three independent portraits."""
import json
import math
from pathlib import Path
import sys

from mathutils import Vector
from mathutils.bvhtree import BVHTree


def fibonacci_sphere(samples):
    for k in range(samples):
        z = (2 * k + 1) / samples - 1
        a = k * math.pi * (3 - math.sqrt(5))
        r = math.sqrt(1 - z * z)
        yield Vector((r * math.cos(a), r * math.sin(a), z))


def bake(mesh, rays):
    points = mesh["points"]
    tree = BVHTree.FromPolygons(points, mesh["faces"], all_triangles=True)
    # Authored units differ by an order of magnitude. Bound contact length by
    # the portrait framing so an extended carapace cannot darken the whole face.
    size = max(max(axis) - min(axis) for axis in zip(*points))
    radius = min(0.055 * size, 0.09 * mesh["span"])
    result = bytearray()
    for point, normal in zip(points, mesh["normals"]):
        n = Vector(normal).normalized()
        origin = Vector(point) + (radius * 0.008) * n
        blocked = total = 0.0
        for ray in rays:
            cosine = ray.dot(n)
            if cosine <= 0:
                continue
            total += cosine
            distance = tree.ray_cast(origin, ray, radius)[3]
            if distance is not None:
                blocked += cosine * (1 - distance / radius) ** 1.72
        result.append(round(255 * (1 - blocked / max(total, 0.0001))))
    print(f"{mesh['id']}  radius {radius:.5f}  {len(result)} bytes")
    return result


work = Path(sys.argv[sys.argv.index("--") + 1])
rays = list(fibonacci_sphere(288))
output = bytearray()
table = {}
for mesh in json.loads((work / "surfaces.json").read_text()):
    base = len(output)
    output.extend(bake(mesh, rays))
    table[mesh["id"]] = [[name, base + offset, count] for name, offset, count in mesh["parts"]]
(work / "portrait-ao.bin").write_bytes(output)
(work / "portrait-parts.json").write_text(json.dumps(table, indent=2) + "\n")
