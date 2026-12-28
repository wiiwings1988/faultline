"""PLACEHOLDER_WC3. Local LWw0 meshes, KMTF water frames and KGTR motion."""
import base64
import importlib.util
import io
import json
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
module = importlib.util.spec_from_file_location("wc3_models", Path(__file__).with_name("wc3-models.py"))
models = importlib.util.module_from_spec(module)
module.loader.exec_module(models)
mdx = models.mdx

HD = "war3.w3mod:_hd.w3mod:"
MODEL = HD + "doodads/terrain/cliffdoodad/waterfall/waterfall.mdx"
LAYERS = ("spray", "curtain", "fade", "mist", "base")
COLS = 10


def sequence(mdl, parsed):
    # This HD material contains animated texture slot IDs, including two
    # references to the very same 50-frame waterfall normal map.
    keys = {}
    offset = 0
    while (offset := mdl.find(b"KMTF", offset)) != -1:
        count, interpolation, global_id = struct.unpack_from("<IIi", mdl, offset + 4)
        if count != 50 or interpolation or global_id:
            raise ValueError("Unexpected LWw0 texture animation")
        frames = [struct.unpack_from("<II", mdl, offset + 16 + i*8) for i in range(count)]
        keys[frames[0][1]] = frames
        offset += 16 + count * 8
    duration = struct.unpack_from("<I", mdl, mdl.index(b"GLBS") + 8)[0]
    channels = {}
    times = [t for t, _ in keys[6]]
    for slot, layer in ((0,"spray"),(6,"curtain"),(7,"normal"),(8,"fade"),(9,"mist"),(11,"base")):
        entries = keys[slot] if layer != "base" else [(0, 11)]
        if len(entries) > 1 and [t for t, _ in entries] != times:
            raise ValueError("Unsynchronized LWw0 texture tracks")
        base = HD if layer == "normal" else HD + "_tilesets/z.w3mod:"
        channels[layer] = [base + str(Path(parsed["textures"][i]["path"]).with_suffix(".dds")).lower()
                           for _, i in entries]
    if duration != times[-1] or duration != parsed["sequences"][0]["endMs"]:
        raise ValueError("LWw0 animation period mismatch")
    return duration, times, channels


def atlas(files, paths, normal):
    width, height = Image.open(files[paths[0]]).size
    cols = min(COLS, len(paths))
    rows = (len(paths)+cols-1)//cols
    sheet = Image.new("RGB" if normal else "RGBA", (width*cols,height*rows))
    for i,path in enumerate(paths):
        image = Image.open(io.BytesIO(mdx.build_normal_png(files[path]))) if normal else Image.open(files[path])
        if image.size != (width,height):
            raise ValueError(f"Frame size changed: {path}")
        sheet.paste(image,(width*(i%cols),height*(i//cols)))
    out = io.BytesIO()
    sheet.save(out,format="WEBP",quality=93)
    return dict(width=width,height=height,cols=cols,rows=rows,
                url="data:image/webp;base64," + base64.b64encode(out.getvalue()).decode())


def bake_geosets(parsed,times):
    # All animated joints in the supplied waterfall have only X translation.
    # Weight it in model space before adapting the fall to the map's waterline.
    joints = np.zeros((len(parsed["nodesByOid"]),len(times)))
    for idx,node in parsed["nodesByOid"].items():
        if not node["tracks"]:
            continue
        if set(node["tracks"]) != {"KGTR"} or node["parentId"] != 0:
            raise ValueError("Unsupported LWw0 transform")
        keys = node["tracks"]["KGTR"][2]
        if any(abs(v[1]) + abs(v[2]) > .001 for _,v in keys):
            raise ValueError("Unexpected LWw0 translation axis")
        joints[idx] = np.interp(times,[t for t,_ in keys],[v[0] for _,v in keys])
    result = []
    for index,g in enumerate(parsed["geosets"]):
        if g["materialId"] != index or g["lod"] != 0:
            raise ValueError("Unexpected LWw0 mesh order")
        weights = g["skinWeights"] / 255
        offsets = (joints[g["skinJoints"]] * weights[:,:,None]).sum(axis=1).T
        motion = np.rint(offsets * 100).astype("<i2")
        result.append(dict(
            name=LAYERS[index], opacity=round(parsed["materials"][index]["layers"][0]["alpha"],3),
            position=np.round(g["vertices"].astype(float),4).ravel().tolist(),
            uv=np.round(g["uvs"].astype(float),6).ravel().tolist(),
            index=g["indices"].tolist(),
            displacements=base64.b64encode(motion.tobytes()).decode() if motion.any() else None))
    return result


def main():
    cache = models.CACHE
    cache.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=cache) as tmp:
        models.CACHE = Path(tmp)
        resolver = models.PrivateResolver()
        binary = resolver.ensure_extracted([MODEL])[MODEL].read_bytes()
        parsed = mdx.parse_mdx(binary)
        duration, times, channels = sequence(binary,parsed)
        files = resolver.ensure_extracted([p for paths in channels.values() for p in paths])
        pack = dict(version=1,periodMs=duration,frames=times,
                    meshes=bake_geosets(parsed,times),
                    sheets={key:atlas(files,paths,key=="normal") for key,paths in channels.items()})
        dest = cache/"falls.json"
        temporary = Path(tmp)/"falls.json"
        temporary.write_text(json.dumps(pack,separators=(",",":"),allow_nan=False))
        temporary.replace(dest)
        print("PLACEHOLDER_WC3 · LWw0",len(pack["meshes"]),"meshes,",len(files),"DDS,",duration,"ms,",dest.stat().st_size,"bytes")


if __name__ == "__main__":
    main()
