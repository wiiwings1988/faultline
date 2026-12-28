#!/usr/bin/env python3
"""PLACEHOLDER_SC2. Offline curved armour for the tavern, retaining skin and clips."""
import json
import struct
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

sys.dont_write_bytecode = True
from build_storymode_ui_packs import ROOT, CascAssetResolver, GlbBuilder
import m3_to_glb as source

OUTPUT = ROOT / ".work/tavern-hd/detail"


def unit(vec):
    return vec / np.maximum(np.linalg.norm(vec, axis=1, keepdims=True), 1e-8)


def smooth_field(points, normals):
    # UV cuts duplicate vertices. Give each physical corner one curvature
    # normal, suppressing displacement at sharp folds and two-sided panels.
    _, idx = np.unique(points.round(6), axis=0, return_inverse=True)
    idx = idx.reshape(-1)
    sums = np.zeros_like(normals)
    np.add.at(sums, idx, normals)
    field = unit(sums)[idx]
    crease = np.zeros(len(points), dtype=bool)
    np.logical_or.at(crease, idx, np.sum(field * normals, axis=1) < .94)
    return np.where(crease[idx, None], 0., field)


def mid_skin(attrs, a, b):
    # Blend by bone ID. The same bone may occupy different weight lanes
    # on opposite ends of the edge. Keep the four strongest contributors.
    joints, weights = attrs["JOINTS_0"], attrs["WEIGHTS_0"]
    both = np.column_stack((joints[a], joints[b]))
    values = np.column_stack((weights[a], weights[b]))
    for i in range(1, 8):
        matches = both[:, :i] == both[:, i:i+1]
        values[:, :i] += matches * values[:, i:i+1]
        values[matches.any(axis=1), i] = 0
    order = np.argsort(-values, axis=1, kind="stable")[:, :4]
    active = np.take_along_axis(values, order, axis=1)
    return np.take_along_axis(both, order, axis=1), active / active.sum(axis=1, keepdims=True).clip(min=1e-8)


def subdivide(attrs, faces):
    points, normals = attrs["POSITION"], attrs["NORMAL"]
    raw = np.stack((faces, np.roll(faces, -1, axis=1)), axis=-1).reshape(-1, 2)
    edges, inverse = np.unique(np.sort(raw, axis=1), axis=0, return_inverse=True)
    a, b = edges.T
    # Edge midpoints of the cubic point-normal patch. Flat enamel retains
    # the original plane. Rounded shells bow out to meet the end tangents.
    field = smooth_field(points, normals)
    edge = points[b] - points[a]
    tangent = lambda n: (edge * n).sum(axis=1, keepdims=True) * n
    curved = (tangent(field[b]) - tangent(field[a])) * .125
    continuous = (field[a] * field[b]).sum(axis=1) > .35
    mid = {key: (arr[a] + arr[b]) * .5 for key, arr in attrs.items() if key.startswith("TEXCOORD_")}
    mid["POSITION"] = (points[a] + points[b]) * .5 + curved * continuous[:, None]
    mid["NORMAL"] = unit(normals[a] + normals[b])
    mid["JOINTS_0"], mid["WEIGHTS_0"] = mid_skin(attrs, a, b)
    i, j, k = faces.T
    u, v, w = inverse.reshape(-1, 3).T + len(points)
    next_faces = np.vstack([np.column_stack(tri) for tri in ((i,u,w), (u,j,v), (w,v,k), (u,v,w))])
    return {name: np.vstack((arr, mid[name])).astype(arr.dtype) for name, arr in attrs.items()}, next_faces


def refine(path, name, levels):
    data = path.read_bytes()
    n, = struct.unpack_from("<I", data, 12)
    gltf = json.loads(data[20:20+n])
    binary = memoryview(data)[28+n:]
    views, accessors = gltf["bufferViews"], gltf["accessors"]
    sizes = {"SCALAR":1, "VEC2":2, "VEC3":3, "VEC4":4}
    changed = {}

    def read(index):
        acc = accessors[index]
        view = views[acc["bufferView"]]
        kind = {5126:"<f4", 5123:"<u2", 5125:"<u4", 5121:"u1"}[acc["componentType"]]
        offset = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        width = sizes[acc["type"]]
        return np.frombuffer(binary, kind, acc["count"]*width, offset).reshape(-1, width)

    def replace(index, arr):
        acc = accessors[index]
        acc["count"] = len(arr)
        if "min" in acc or "max" in acc:
            acc["min"], acc["max"] = arr.min(axis=0).tolist(), arr.max(axis=0).tolist()
        changed[acc["bufferView"]] = arr.tobytes()

    total = 0
    for prim in gltf["meshes"][0]["primitives"]:
        attrs = {key:read(index) for key,index in prim["attributes"].items()}
        faces = read(prim["indices"]).reshape(-1, 3)
        # Leave tiny eye lenses and emissive cards at their authored size.
        for _ in range(levels if len(faces) > 96 else 0):
            attrs, faces = subdivide(attrs, faces)
        for key, arr in attrs.items():
            replace(prim["attributes"][key], arr)
        wide = len(attrs["POSITION"]) > 65535
        accessors[prim["indices"]]["componentType"] = 5125 if wide else 5123
        replace(prim["indices"], faces.astype("<u4" if wide else "<u2").reshape(-1, 1))
        total += len(faces)

    builder = GlbBuilder()
    builder.accessors = accessors
    for index, view in enumerate(views):
        offset = view.get("byteOffset", 0)
        builder.add_bytes(changed.get(index, bytes(binary[offset:offset+view["byteLength"]])), view.get("target"))
    out = path.parent / (name + "-detail.glb")
    out.write_bytes(builder.pack_glb(gltf))
    out.replace(OUTPUT / (name + ".glb"))
    print("PLACEHOLDER_SC2", name, total, "triangles", [a["name"] for a in gltf["animations"]])


def build():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    source.CACHE_DIR = OUTPUT / "source"
    library = CascAssetResolver()
    with TemporaryDirectory(dir=OUTPUT) as tmp:
        for alias, mod, name in [("reaver","void","reaver"), ("high_templar","liberty","hightemplar")]:
            key = f"mods/{mod}.sc2mod/base.sc2assets/assets/units/protoss/{name}/{name}.m3"
            target = Path(tmp) / (alias + ".glb")
            source.convert_m3_file_to_glb(library.ensure_extracted([key])[key], alias, target, library,
                team_color_rgb=source.parse_hex_color("#308ade" if alias == "reaver" else "#36a7da"),
                exposure=1.65, skip_vfx=True, anim_filter={"stand","walk"}, max_tex_size=1024)
            refine(target, alias, 2)
        ling = OUTPUT.parent / "zergling/zergling.glb"
        refine(ling, "zergling", 1)


if __name__ == "__main__":
    build()
