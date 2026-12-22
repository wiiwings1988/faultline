"""PLACEHOLDER_SC2. Bake one unsigned visibility byte per SM_Firebat vertex."""

import json
import math
from pathlib import Path
import sys

from mathutils import Vector
from mathutils.bvhtree import BVHTree


work = Path(sys.argv[sys.argv.index("--") + 1])
mesh = json.loads((work / "surface.json").read_text())
tree = BVHTree.FromPolygons(mesh["points"], mesh["faces"], all_triangles=True)
directions = []
for k in range(144):
    z = (k + 0.5) / 72 - 1
    a = k * 2.399963
    r = math.sqrt(1 - z * z)
    directions.append(Vector((r * math.cos(a), r * math.sin(a), z)))

visibility = bytearray()
radius = 0.15
for point, normal in zip(mesh["points"], mesh["normals"]):
    n = Vector(normal).normalized()
    origin = Vector(point) + 0.00115 * n
    near = full = 0.0
    for direction in directions:
        weight = direction.dot(n)
        if weight <= 0:
            continue
        full += weight
        distance = tree.ray_cast(origin, direction, radius)[3]
        if distance is not None:
            near += weight * (1 - distance / radius) ** 1.72
    visibility.append(round(255 * (1 - near / max(0.0001, full))))

(work / "firebat-ao.bin").write_bytes(visibility)
(work / "firebat-parts.json").write_text(json.dumps(mesh["parts"]))
