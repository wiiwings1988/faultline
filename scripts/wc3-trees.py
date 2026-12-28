"""PLACEHOLDER_WC3. Bake local HD melee tree walls into instancing data."""
import base64
import importlib.util
import io
import json
from pathlib import Path
import sys
from hashlib import sha256
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("wc3_models", Path(__file__).with_name("wc3-models.py"))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)

from extract_wc3_casc import parse_slk, parse_wc3_ini_files

PREFIX = "war3.w3mod:_hd.w3mod:"
SCALE = 3 / 8


def encode(array, dtype):
    return base64.b64encode(np.ascontiguousarray(array, dtype=dtype).tobytes()).decode()


def stand_mesh(path, tex_id):
    data = models.mdx.parse_mdx(path.read_bytes())
    if any(layer["replaceableId"] != tex_id for layer in data["textures"][:3]):
        raise ValueError(f"Unexpected tree texture slot: {path}")
    stand = next(s for s in data["sequences"] if s["name"] == "Stand 1")
    parts = []
    for i, part in enumerate(data["geosets"]):
        if part["lod"] != 0:
            continue
        base, keys = data["geosetAlpha"].get(i, (1, []))
        visible = next((alpha for at, alpha in reversed(keys) if at <= stand["startMs"]), base)
        if visible > .5:
            parts.append(part)
    if len(parts) != 2 or [p["materialId"] for p in parts] != [0, 1]:
        raise ValueError(f"Expected one live trunk and one foliage mesh: {path}")
    # Preserve both parts in the same coordinate system. The buried roots
    # extend below the local origin. Grounding on the extreme would lift them.
    pos = np.concatenate([p["vertices"][:, [1, 2, 0]] for p in parts]) * SCALE
    normal = np.concatenate([p["normals"][:, [1, 2, 0]] for p in parts])
    uv = np.concatenate([p["uvs"] for p in parts])
    count = len(parts[0]["vertices"])
    indices = np.concatenate([parts[0]["indices"], parts[1]["indices"] + count])
    if int(indices.max()) >= len(pos) or len(indices) % 3:
        raise ValueError(f"Invalid tree triangles: {path}")
    return dict(position=encode(pos, "<f4"), normal=encode(normal, "<f4"), uv=encode(uv, "<f4"),
                index=encode(indices, "<u2"), crownStart=count)


def texture(path, layer):
    if layer == "normal":
        image = Image.open(io.BytesIO(models.mdx.build_normal_png(path, 1024)))
    else:
        image = Image.open(path).convert("RGBA" if layer == "diffuse" else "RGB")
        if layer == "orm":
            image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    image.save(out, format="WEBP", quality=90)
    return "data:image/webp;base64," + base64.b64encode(out.getvalue()).decode()


def main():
    raw = models.REF / "wc3-placeholder/raw/war3.w3mod:units"
    data = parse_slk(raw / "destructabledata.slk")
    skins = parse_wc3_ini_files([raw / "destructableskin.txt"])
    layers = ("diffuse", "normal", "orm")
    requests = {}
    families = {}
    profiles = {}
    for kind in ("LTlt", "FTtw", "WTtw", "WTst", "VTlt", "JTtw", "ITtw", "BTtw", "ZTtw"):
        entry = skins[kind]
        if data[kind]["targType"] != "tree" or int(entry["numvar"]) != 10:
            raise ValueError(f"Unexpected tree profile: {kind}")
        model = PREFIX + entry.get("file:hd",entry["file"]).lower().replace(chr(92), "/")
        family = model.rsplit("/", 1)[1]
        variants = [f"{model}{i}.mdx" for i in range(int(entry["numvar"]))]
        families[family] = (variants, int(entry["texid"]))
        profiles[kind] = dict(family=family, minScale=float(entry["minscale"]),
                              maxScale=float(entry["maxscale"]), yaw=float(entry["fixedrot"]) * np.pi / 180)
        prefix = PREFIX + entry.get("texfile:hd",entry["texfile"]).lower().replace(chr(92), "/")
        requests[kind] = {state: {layer: f"{prefix}{suffix}_{layer}.dds" for layer in layers}
                          for state, suffix in (("normal",""), ("blight","blight"))}
    cache = models.CACHE
    cache.mkdir(exist_ok=True, parents=True)
    paths = [p for states in requests.values() for group in states.values() for p in group.values()]
    paths.extend(p for group,_ in families.values() for p in group)
    pack = dict(version=3, skins={}, textures=[], families={}, profiles=profiles)
    # Read the existing local cache. Newly unpacked originals are only
    # needed while producing trees.json, and never go into the reference.
    with TemporaryDirectory(dir=cache) as tmp:
        files = {p: cache / "raw" / p for p in paths if (cache / "raw" / p).is_file()}
        try:
            models.CACHE = Path(tmp)
            files.update(models.PrivateResolver().ensure_extracted(set(paths) - files.keys()))
        finally:
            models.CACHE = cache
        for family, (group, tex_id) in families.items():
            pack["families"][family] = [stand_mesh(files[p], tex_id) for p in group]
        bake_textures(pack,requests,files)
        output = cache / "trees.json"
        temporary = Path(tmp) / "trees.json"
        temporary.write_text(json.dumps(pack, separators=(",", ":"), allow_nan=False))
        temporary.replace(output)
    print("PLACEHOLDER_WC3 ·", len(families), "mesh families,", len(requests), "bindings,",
          len(pack["textures"]), "unique textures,", output.stat().st_size, "bytes")


def bake_textures(pack, requests, files):
    # Several separate paths hold identical textures. Preserve their source
    # bindings and store/decode a given image only once.
    images = {}
    for kind, states in requests.items():
        profile = pack["skins"][kind] = {}
        for state, group in states.items():
            material = profile[state] = {}
            for layer, p in group.items():
                key = layer, sha256(files[p].read_bytes()).digest()
                if key not in images:
                    images[key] = len(pack["textures"])
                    pack["textures"].append(texture(files[p], layer))
                material[layer] = images[key]


if __name__ == "__main__":
    main()
