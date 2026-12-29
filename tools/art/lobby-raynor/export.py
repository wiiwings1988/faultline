"""Build just the seated PLACEHOLDER_SC2 lobby actor and his armory."""
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / "tools/sc2"))
import build_storymode_ui_packs as ui
import m3_to_glb
import pack_shared_textures_webp as packs

ASSETS = ROOT / "assets/placeholder-sc2/lobby"
# Keep outside the top-level shared-tex-*.ts files replaced by the army repacker.
PACKS = ROOT / "src/presentation/sc2/packs/shared-tex-lobby"
TERRAN = "campaigns/liberty.sc2campaign/base.sc2assets/assets/"
RAY = "mods/core.sc2mod/base.sc2assets/assets/storymodecharacters/terran/sm_raynormarine"
CRATES = TERRAN + "storymodeprops/terran/sm_armory"
SOURCES = {
    "marine": RAY + "/sm_raynormarine.m3",
    "rifle": TERRAN + "storymodecharacters/terran/sm_marinerifle/sm_marinerifle.m3",
    "crates": CRATES + "ghostcrate/sm_armoryghostcrate.m3",
    "right": CRATES + "crategroups/sm_armorycrategroups_05.m3",
    "left": CRATES + "crategroups/sm_armorycrategroups_06.m3",
}


def extract(work):
    ui.MODEL_OUT_DIR = ui.PACK_OUT_DIR = work
    ui.resize_max = partial(ui.resize_max, max_side=2048)
    m3_to_glb.CACHE_DIR = work / "source"
    resolver = ui.CascAssetResolver()
    for tag, model in SOURCES.items():
        clip = "Stand A" if tag == "rifle" else "Stand"
        actor = tag in ("marine", "rifle")
        spec = dict(id=tag, race="terran", slot="left", title=tag,
                    m3=model, m3a=RAY + "_requiredanims/sm_raynormarine_requiredanims.m3a" if tag == "marine" else None,
                    primary_clip=clip, keep_clips=[clip], align_yaw=0, target_height=24,
                    skip_materials={"eyeOcclusion", "Glow1", "Glow2", "Glow3"},
                    keep_blend_materials={"beard", "RAY_Hair01"}, diffuse_overrides={},
                    team_color="#3a424d" if actor else "#35445b", target_p95=.56 if actor else .48,
                    max_gain=1.17 if actor else 1.1, saturation=.99 if actor else .9)
        ui.convert_storymode_hero(spec, resolver)
    subprocess.run(["node", HERE / "seat.mjs", work], check=True)


def pack(work):
    doc, raw = packs.parse_glb((work / "pose.glb").read_bytes())
    data = bytearray(raw)
    doc["images"], doc["textures"] = [], []
    doc["asset"]["generator"] = "PLACEHOLDER_SC2 · tools/art/lobby-raynor"
    sources = {tag: packs.parse_glb((work / (tag + ".glb")).read_bytes()) for tag in SOURCES}
    groups, seen = {}, {}
    packs.MICRO_MAX_SIDE = 384

    def append(block):
        doc["bufferViews"].append(dict(buffer=0, byteOffset=len(data), byteLength=len(block)))
        data.extend(block)
        data.extend(bytes(-len(data) % 4))
        return len(doc["bufferViews"]) - 1

    def texture(tag, info):
        source, pixels = sources[tag]
        image = source["images"][source["textures"][info["index"]]["source"]].copy()
        view = source["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        block = pixels[start:start + view["byteLength"]]
        if block in seen:
            return seen[block]
        name = image["name"].lower()
        idx = len(doc["images"])
        seen[block] = idx
        if len(block) > 100_000:
            _, hd, mime, ext, preview = packs.process_unique_image(
                (name, block, image["mimeType"], "normal" in name))
            if preview:
                section = ("armor" if name.startswith("sm_") and "body" in name else "face") if tag == "marine" else "armory"
                group = "raynor-" + section
                filename = f"{idx:02d}-{name}{ext}"
                uri = "lobby/raynor/" + filename
                (work / filename).write_bytes(hd)
                groups.setdefault(group, []).append(uri)
                image.update(mimeType="image/webp", extras=dict(hdUri=uri, hdPack="presentation/sc2/packs/shared-tex-lobby/" + group + ".js"))
                block = preview
        image["bufferView"] = append(block)
        doc["images"].append(image)
        doc["textures"].append(dict(source=idx))
        return idx

    for mat in doc["materials"]:
        tag, name = mat["name"].split("_", 1)
        original = next(m for m in sources[tag][0]["materials"] if m["name"] == name)
        pbr = mat["pbrMetallicRoughness"] = {}
        for prop in ("alphaCutoff", "alphaMode", "doubleSided", "emissiveFactor"):
            if prop in original:
                mat[prop] = original[prop]
        # The approved still uses constant roughness and metalness per surface.
        for prop in ("baseColorTexture", "normalTexture", "emissiveTexture"):
            info = original.get(prop) or original["pbrMetallicRoughness"].get(prop)
            if info:
                output = pbr if prop == "baseColorTexture" else mat
                output[prop] = dict(index=texture(tag, info))

    # M3 uvSource 9 selects the third coordinate set, missing from the general
    # converter. Pack it as uv1 on this material so only the chest LEDs glow.
    model = ui.m3.loadModel(str(m3_to_glb.CACHE_DIR / SOURCES["marine"]))
    div = model.divisions[0]
    name = "RMR_OuterBody_SubMat1"
    obj = next(o for o in div.objects if ui.resolve_standard_material(model, o.materialReferenceIndex).name == name)
    layer = ui.resolve_standard_material(model, obj.materialReferenceIndex).emissiveLayer[0]
    region = div.regions[obj.regionIndex]
    desc = ui.m3.structures["VertexFormat" + hex(model.vFlags)].getVersion(0)
    vertices = desc.createInstances(buffer=model.vertices, count=len(model.vertices)//desc.size)
    first = region.firstVertexIndex
    uv = np.asarray([[v.uv2.x, v.uv2.y] for v in vertices[first:first + region.numberOfVertices]], dtype="<f4") / 2048
    prim = next(p for mesh in doc["meshes"] for p in mesh["primitives"]
                if doc["materials"][p["material"]]["name"] == "marine_" + name)
    if layer.uvSource != 9 or doc["accessors"][prim["attributes"]["POSITION"]]["count"] != len(uv):
        raise ValueError("Raynor armor UV layout changed")
    prim["attributes"]["TEXCOORD_1"] = len(doc["accessors"])
    doc["accessors"].append(dict(bufferView=append(uv.tobytes()), componentType=5126, count=len(uv), type="VEC2"))
    doc["materials"][prim["material"]]["emissiveTexture"]["texCoord"] = 1
    for group, uris in groups.items():
        lines = ["// PLACEHOLDER_SC2. Generated by tools/art/lobby-raynor/export.py"]
        lines.extend(f"import t{i} from '../../../../../assets/placeholder-sc2/{uri}'" for i, uri in enumerate(uris))
        lines.append("export default {")
        lines.extend(f"  '{uri}': t{i}," for i, uri in enumerate(uris))
        (work / (group + ".ts")).write_text("\n".join(lines) + "\n}\n")
    return packs.build_glb(doc, bytes(data))


if __name__ == "__main__":
    with TemporaryDirectory(dir=HERE, prefix=".export-") as temp:
        work = Path(temp)
        extract(work)
        model = pack(work)
        folder = ASSETS / "raynor"
        folder.mkdir(parents=True, exist_ok=True)
        PACKS.mkdir(parents=True, exist_ok=True)
        for file in work.glob("raynor-*.ts"):
            file.replace(PACKS / file.name)
        for file in work.glob("[0-9][0-9]-*"):
            file.replace(folder / file.name)
        (ASSETS / "sm_raynormarine.glb").write_bytes(model)
        print("Raynor + armory", len(model), "bytes")
