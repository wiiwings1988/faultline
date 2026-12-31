"""PLACEHOLDER_SC2. Standalone scenery pack, independent of the hero exporter."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(ROOT / "参考/tools"), str(ROOT / "tools/sc2")]
import m3_to_glb as m3
import pack_shared_textures_webp as packs

TARGET = ROOT / "assets/placeholder-sc2/lobby/aiur_ruins.glb"
DOODADS = "mods/void.sc2mod/base.sc2assets/assets/doodads/"
BANNER = DOODADS + "shakuras_banner_torn/shakuras_banner_torn_00.m3"
# Size caps reflect the projected sizes of the individual props at 2K.
PROPS = {
    "Bust": (DOODADS + "aiur_temple_statue_zealotbust_crumbled/aiur_temple_statue_zealotbust_crumbled_00.m3", 512),
    "Rubble": (DOODADS + "aiur_stone_temple_rubble/aiur_stone_temple_rubble_00.m3", 256),
    "Fragment": (DOODADS + "aiur_temple_statue_zealotbust_crumbled/aiur_temple_statue_zealotbust_crumbled_03.m3", 96),
    "Crystal": (DOODADS + "aiur_powercrystal/aiur_powercrystal.m3", 256),
    "Pillar": (DOODADS + "aiur_city_pillar_destroyed/aiur_city_pillar_destroyed_00.m3", 384),
    "Carrier": (DOODADS + "aiur_destroyed_protoss_carrier/aiur_destroyed_protoss_carrier.m3", 512),
    "Phoenix": ("mods/liberty.sc2mod/base.sc2assets/assets/units/protoss/phoenix/phoenix.m3", 192),
}


def convert(work, resolver, name, path, size):
    output = work / (name + ".glb")
    source = resolver.ensure_extracted([path])[path]
    m3.convert_m3_file_to_glb(source, name, output, resolver, None, exposure=1.15,
                              include_animations=name == "Banner", skip_vfx=True, max_tex_size=size)
    return packs.parse_glb(output.read_bytes())


def read_view(doc, raw, index):
    view = doc["bufferViews"][index]
    start = view.get("byteOffset", 0)
    return raw[start:start+view["byteLength"]]


def append_prop(scene, data, name, doc, raw):
    # All non-banner pieces are rigid. Keep their original common model space,
    # especially the three hull sections. Omit helper bones and unused overlays.
    def copy_view(index):
        view = doc["bufferViews"][index]
        data.extend(bytes(-len(data) % 4))
        scene["bufferViews"].append(dict(view, byteOffset=len(data)))
        data.extend(read_view(doc, raw, index))
        return len(scene["bufferViews"]) - 1

    def copy_attribute(index):
        accessor = doc["accessors"][index]
        scene["accessors"].append(dict(accessor, bufferView=copy_view(accessor["bufferView"])))
        return len(scene["accessors"]) - 1

    def copy_map(slot):
        src = doc["textures"][slot["index"]]
        image = doc["images"][src["source"]]
        scene["images"].append(dict(image, bufferView=copy_view(image["bufferView"])))
        scene["textures"].append(dict(src, source=len(scene["images"])-1))
        return dict(slot, index=len(scene["textures"])-1)

    pieces = []
    for prim in doc["meshes"][0]["primitives"]:
        material = doc["materials"][prim["material"]]
        if name == "Phoenix" and material["name"] != "phoenix_new":
            continue  # the other body is the coincident overload variant
        if not pieces:
            pbr = material["pbrMetallicRoughness"]
            surface = {"name": name, "doubleSided": True, "pbrMetallicRoughness": {
                "baseColorTexture": copy_map(pbr["baseColorTexture"]),
                "metallicFactor": .46 if name in ("Carrier", "Phoenix") else .12,
                "roughnessFactor": .49 if name in ("Carrier", "Phoenix", "Crystal") else .82}}
            if "normalTexture" in material and name != "Phoenix":
                surface["normalTexture"] = copy_map(material["normalTexture"])
            if name in ("Carrier", "Phoenix", "Crystal"):
                surface["emissiveTexture"] = (surface["pbrMetallicRoughness"]["baseColorTexture"]
                                              if name == "Crystal" else copy_map(material["emissiveTexture"]))
                surface["emissiveFactor"] = [1, 1, 1]
            if name == "Phoenix":
                surface.update(alphaMode="MASK", alphaCutoff=.08)
            scene["materials"].append(surface)
        attrs = {k: copy_attribute(prim["attributes"][k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0")}
        pieces.append({"attributes": attrs, "indices": copy_attribute(prim["indices"]),
                       "material": len(scene["materials"])-1})
    if not pieces:
        raise ValueError(f"No surface for {name}")
    scene["scenes"][0]["nodes"].append(len(scene["nodes"]))
    scene["nodes"].append({"name": name, "mesh": len(scene["meshes"])})
    scene["meshes"].append({"name": name, "primitives": pieces})


def compress(doc, raw):
    # Inline maps avoid a second set of network requests when switching races.
    images = {img["bufferView"]: img for img in doc["images"]}
    linear = packs.collect_data_image_indices(doc)
    data_maps = {doc["images"][i]["bufferView"] for i in linear}
    data = bytearray()
    for i, view in enumerate(doc["bufferViews"]):
        block = read_view(doc, raw, i)
        if i in images:
            buffer = BytesIO()
            with Image.open(BytesIO(block)) as image:
                image.save(buffer, format="WEBP", quality=94 if i in data_maps else 90, method=5)
            if len(buffer.getvalue()) < len(block):
                block = buffer.getvalue()
                images[i]["mimeType"] = "image/webp"
        data.extend(bytes(-len(data) % 4))
        view.update(byteOffset=len(data), byteLength=len(block))
        data.extend(block)
    return packs.build_glb(doc, bytes(data))


def main():
    with TemporaryDirectory(dir=HERE, prefix=".props-") as temp:
        work = Path(temp)
        m3.CACHE_DIR = work / "input"
        resolver = m3.CascAssetResolver()
        paths = [BANNER] + [path for path, _ in PROPS.values()]
        resolver.ensure_extracted(paths)
        scene, raw = convert(work, resolver, "Banner", BANNER, 384)
        if "Stand" not in {clip["name"] for clip in scene["animations"]}:
            raise ValueError("Torn banner needs its Stand animation")
        scene["scenes"][0]["name"] = "AiurRuins"
        data = bytearray(raw)
        for name, (path, size) in PROPS.items():
            append_prop(scene, data, name, *convert(work, resolver, name, path, size))
        result = compress(scene, data)
        TARGET.parent.mkdir(parents=True, exist_ok=True)
        # Original tattered strips are M3 ribbon emitters. Keep their alpha
        # and drive the strips from the two animated attachment nodes at runtime.
        flag = m3.m3.loadModel(str(m3.CACHE_DIR / BANNER))
        ribbon = m3.resolve_standard_material(flag, flag.ribbons[0].materialReferenceIndex)
        texture = resolver.resolve_texture_casc(m3.layer_first(ribbon, "diffuseLayer").imagePath)
        with Image.open(resolver.ensure_extracted([texture])[texture]) as image:
            image.save(work / "aiur-streamer.webp", lossless=True)
        (work / "aiur-streamer.webp").replace(TARGET.with_name("aiur-streamer.webp"))
        (work / TARGET.name).write_bytes(result)
        (work / TARGET.name).replace(TARGET)
        print(f"{TARGET.name} · {len(scene['meshes'])} models · {len(result)/1048576:.2f} MiB")


if __name__ == "__main__":
    main()
