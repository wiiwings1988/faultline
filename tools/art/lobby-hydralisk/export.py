"""PLACEHOLDER_SC2: export only lobby UVs and occlusion from the local T1B rig."""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "参考/tools"))
from m3_to_glb import m3, resolve_standard_material, convert_vec3_m3_to_gltf

CACHE = ROOT / "参考/sc2-placeholder/raw/m3_cache"
SWARM = CACHE / "campaigns/swarm.sc2campaign/base.sc2assets/assets"
LIBERTY = CACHE / "mods/liberty.sc2mod/base.sc2assets/assets"
SOURCE = SWARM / "storymodecharacters/zerg/smx1_hydraliskt1b/smx1_hydraliskt1b.m3"
GLB = ROOT / "assets/placeholder-sc2/terran/models/smx1_hydralisk.glb"
OUT = ROOT / "assets/placeholder-sc2/lobby"
BODY = "SMX1_HydraliskBody"
PARTS = "SMX1_HydraliskBodydd"


def region(model, name):
    matches = []
    for division in model.divisions:
        for obj in division.objects:
            material = resolve_standard_material(model, obj.materialReferenceIndex)
            if material and material.name == name:
                matches.append((division, division.regions[obj.regionIndex], material))
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one M3 region for {name}")
    return matches[0]


def body_primitive():
    raw = GLB.read_bytes()
    magic, version, size, json_length, chunk = struct.unpack_from("<4sIII4s", raw)
    if (magic, version, size, chunk) != (b"glTF", 2, len(raw), b"JSON"):
        raise ValueError("Unexpected lobby GLB layout")
    doc = json.loads(raw[20:20 + json_length])
    payload = memoryview(raw)[28 + json_length:]
    matches = [p for mesh in doc["meshes"] for p in mesh["primitives"]
               if doc["materials"][p["material"]]["name"] == BODY]
    if len(matches) != 1 or matches[0].get("mode", 4) != 4:
        raise ValueError("Expected one triangulated body in the lobby GLB")
    primitive = matches[0]

    def read(index, kind, components):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        if (a["componentType"], a["type"]) != (kind, components) or "byteStride" in view or "sparse" in a:
            raise ValueError("Unexpected body attribute layout")
        dtype = {5126: "<f4", 5123: "<u2"}[kind]
        dim = {"VEC3": 3, "SCALAR": 1}[components]
        offset = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(payload, dtype=dtype, count=a["count"] * dim, offset=offset)

    return (read(primitive["attributes"]["POSITION"], 5126, "VEC3").reshape(-1, 3),
            read(primitive["indices"], 5123, "SCALAR"))


def body_uv3(model, div, reg, mat):
    layers = (mat.diffuseLayer, mat.normalLayer, mat.specularLayer, mat.ambientOcclussionLayer)
    if any(group[0].uvSource != 10 for group in layers):
        raise ValueError("The T1B body no longer uses the fourth UV set throughout")
    desc = m3.structures["VertexFormat" + hex(model.vFlags)].getVersion(0)
    vertices = desc.createInstances(buffer=model.vertices, count=len(model.vertices) // desc.size)
    start = reg.firstVertexIndex
    body = vertices[start:start + reg.numberOfVertices]
    if len(body) != 9817 or reg.numberOfFaceVertexIndices != 43356:
        raise ValueError("Unexpected T1B body vertex or index count")
    positions, indices = body_primitive()
    points = np.array([convert_vec3_m3_to_gltf(v.position) for v in body], dtype="<f4")
    first = reg.firstFaceVertexIndexIndex
    faces = div.faces[first:first + reg.numberOfFaceVertexIndices]
    if not np.array_equal(points, positions) or not np.array_equal(faces, indices):
        raise ValueError("M3 body and GLB do not share the same vertex and triangle order")
    # Keep the native M3 fixed-point values, with no V inversion.
    return b"".join(struct.pack("<hh", v.uv3.x, v.uv3.y) for v in body)


def occlusion(material, source, channel, uv_source):
    layer = material.ambientOcclussionLayer[0]
    filename = layer.imagePath.replace("\\", "/").split("/")[-1].lower()
    if (filename, layer.colorChannelSetting, layer.uvSource) != (source.name, channel, uv_source):
        raise ValueError("Unexpected AO binding for " + material.name)
    output = io.BytesIO()
    with Image.open(source) as dds:
        if dds.size != (1024, 1024):
            raise ValueError("Unexpected AO dimensions for " + material.name)
        gray = dds.getchannel({4: "G", 5: "B"}[channel])
        gray.save(output, format="WEBP", lossless=True, method=6, quality=100)
    return output.getvalue()


def main():
    model = m3.loadModel(str(SOURCE))
    div, reg, body = region(model, BODY)
    _, _, parts = region(model, PARTS)
    assets = {
        "hydralisk-uv3.bin": body_uv3(model, div, reg, body),
        "hydralisk-body-ao.webp": occlusion(body, LIBERTY / "textures/smx1_hydraliskt1_spec.dds", 5, 10),
        "hydralisk-parts-ao.webp": occlusion(parts, SWARM / "textures/smx1_hydraliskt1_parts_spec.dds", 4, 0),
    }
    OUT.mkdir(exist_ok=True, parents=True)
    for filename, data in assets.items():
        (OUT / filename).write_bytes(data)
        print(filename, len(data), "bytes")


if __name__ == "__main__":
    main()
