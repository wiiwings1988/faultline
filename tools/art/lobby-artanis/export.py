"""PLACEHOLDER_SC2. Repack only the approved versus-room Artanis rig and its maps."""
from pathlib import Path
import json
import sys
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(ROOT / "参考/tools"), str(ROOT / "tools/sc2")]
import m3_to_glb as m3
import pack_shared_textures_webp as packs

ASSETS = ROOT / "assets/placeholder-sc2/lobby"
PACKS = ROOT / "src/presentation/sc2/packs/shared-tex-lobby"
ACTOR = "smx2_artanis"
SOURCE = ("mods/liberty.sc2mod/base.sc2assets/assets/storymodecharacters/protoss/"
          "smx2_artanis_t1_withbraids/smx2_artanis_t1_withbraids.m3")


def apply_pose(doc):
    # The bind matrices still refer to the original mesh. Only change the local
    # defaults of the actual joints, retaining all skin weights and attachments.
    pose = json.loads((HERE / "pose.json").read_text())
    nodes = doc["nodes"]
    for i in doc["skins"][0]["joints"]:
        joint = nodes[i]
        for prop in ("translation", "rotation", "scale"):
            joint.pop(prop, None)
        joint["matrix"] = pose.pop(joint["name"])
        if joint["name"] == "Ref_Weapon Left":
            joint.setdefault("children", []).append(len(nodes))
            nodes.append({"name": "BladeEmitter", "matrix": pose.pop("BladeEmitter")})
    if pose:
        raise ValueError(f"Unbound pose entries: {list(pose)}")


def surfaces(doc, raw, builder):
    mats = doc["materials"]
    bones = [doc["nodes"][i]["name"] for i in doc["skins"][0]["joints"]]
    eyes = [bones.index("Bone_Eye_LookAt_" + side) for side in "LR"]
    halo = [i for i, name in enumerate(bones) if name.startswith("Bone_Plate") and "_Back_" in name]

    def read(idx):
        acc = doc["accessors"][idx]
        view = doc["bufferViews"][acc["bufferView"]]
        dtype = {5123: "<u2", 5125: "<u4", 5126: "<f4"}[acc["componentType"]]
        return np.frombuffer(raw, dtype, offset=view["byteOffset"],
                             count=view["byteLength"] // np.dtype(dtype).itemsize).reshape(acc["count"], -1)

    def copy(idx):
        acc = doc["accessors"][idx]
        return builder.add_accessor(read(idx), acc["type"], acc["componentType"], target=34962,
                                    with_minmax="min" in acc)

    skin = doc["skins"][0]
    skin["inverseBindMatrices"] = builder.add_accessor(read(skin["inverseBindMatrices"]), "MAT4", 5126)
    out = []
    names = []
    # One of the two braid variants is hidden in the approved shot. Lens flare
    # planes, refractive overlays and the M3 particle helpers are not opaque skin.
    for prim in doc["meshes"][0]["primitives"]:
        name = mats[prim["material"]]["name"]
        attrs = prim["attributes"]
        if name not in ("NewHead", "ChestArmor", "ChestArmorGlow", "LegsArmor", "Braids"):
            continue
        if name == "Braids" and doc["accessors"][attrs["POSITION"]]["count"] != 683:
            continue
        kept = {k: copy(idx) for k, idx in attrs.items() if k != "TEXCOORD_1"}
        faces = read(prim["indices"]).reshape(-1, 3)

        def emit(label, triangles):
            if not len(triangles):
                return
            if label not in names:
                names.append(label)
            idx = builder.add_accessor(triangles.flatten(), "SCALAR", 5123, target=34963)
            out.append({"attributes": kept, "indices": idx, "material": names.index(label)})

        if name in ("NewHead", "ChestArmor"):
            selected = eyes if name == "NewHead" else halo
            mask = np.isin(read(attrs["JOINTS_0"]), selected)
            weight = (read(attrs["WEIGHTS_0"]) * mask).sum(axis=1)
            part = weight[faces].mean(axis=1) > .55
            emit("Eyes" if name == "NewHead" else "BackPlates", faces[part])
            faces = faces[~part]
        emit(name, faces)
    if set(names) != {"Eyes", "NewHead", "BackPlates", "ChestArmor", "ChestArmorGlow", "LegsArmor", "Braids"}:
        raise ValueError(f"Unexpected Artanis surfaces: {names}")
    doc["meshes"][0]["primitives"] = out
    return names


def materials(builder, resolver, names, work):
    # Each group streams independently; the 256px previews remain usable offline.
    packs.MICRO_MAX_SIDE = 256
    sheets = {}
    for sheet in ("head", "chest", "legs"):
        uris = []
        pack = "artanis-" + sheet
        layers = {}
        for kind in ("diff", "norm", "spec", "emis"):
            stem = "smx2_artanis_" + sheet + "_" + kind
            key = resolver.resolve_texture_casc(stem + ".dds")
            path = resolver.ensure_extracted([key])[key]
            if kind == "norm":
                raw = m3.build_normal_png(path)
            elif kind == "spec":
                # Match the two linear specular ramps used in the Cycles look.
                srgb = np.asarray(Image.open(path).convert("RGB"), dtype=float) / 255
                rgb = np.where(srgb <= .04045, srgb/12.92, ((srgb+.055)/1.055)**2.4)
                luma = rgb @ [.2126, .7152, .0722]
                rough = np.interp(luma, [0, .4, .9], [.61, .32, .23])
                metal = np.interp(luma, [0, .36, .72], [.01, .42, .8])
                pixels = np.stack([np.ones_like(luma), rough, metal], axis=-1)
                raw = m3.image_to_png_bytes(np.rint(pixels*255).astype("u1"), "RGB")
            else:
                raw = m3.build_emissive_png(path)  # opaque RGB, no team tint
            _, hd, mime, ext, preview = packs.process_unique_image(
                (stem, raw, "image/png", kind in ("norm", "spec")))
            idx = builder.add_png_texture(preview or hd, stem)
            image = builder.images[idx]
            image["mimeType"] = "image/webp" if preview else mime
            if preview:
                filename = sheet + "-" + kind + ext
                uri = "lobby/artanis/" + filename
                (work / filename).write_bytes(hd)
                image["extras"] = {"hdUri": uri, "hdPack": f"presentation/sc2/packs/{PACKS.name}/{pack}.js"}
                uris.append(uri)
            layers[kind] = {"index": idx}
        sheets[sheet] = layers
        lines = ["// PLACEHOLDER_SC2. Generated by tools/art/lobby-artanis/export.py"]
        lines += [f"import t{i} from '../../../../../assets/placeholder-sc2/{u}'" for i, u in enumerate(uris)]
        lines += ["export default {", *(f"  '{u}': t{i}," for i, u in enumerate(uris)), "}"]
        (work / (pack + ".ts")).write_text("\n".join(lines) + "\n")

    result = []
    for name in names:
        if name == "Eyes":
            result.append({"name": name, "emissiveFactor": [1, 1, 1]})
            continue
        sheet = "head" if name in ("NewHead", "Braids") else "legs" if name == "LegsArmor" else "chest"
        maps = sheets[sheet]
        mat = {"name": name, "doubleSided": True, "normalTexture": maps["norm"],
               "pbrMetallicRoughness": {"baseColorTexture": maps["diff"], "metallicRoughnessTexture": maps["spec"]}}
        if name != "Braids":
            mat.update(emissiveTexture=maps["emis"], emissiveFactor=[1, 1, 1])
        result.append(mat)
    return result


def main():
    with TemporaryDirectory(dir=HERE, prefix=".export-") as tmp:
        work = Path(tmp)
        m3.CACHE_DIR = work / "input"
        resolver = m3.CascAssetResolver()
        source = resolver.ensure_extracted([SOURCE])[SOURCE]
        raw_mesh = work / "raw.glb"
        m3.convert_m3_file_to_glb(source, ACTOR, raw_mesh, resolver, None, exposure=1,
                                  include_animations=False, skip_vfx=True)
        doc, raw = packs.parse_glb(raw_mesh.read_bytes())
        apply_pose(doc)
        builder = m3.GlbBuilder()
        names = surfaces(doc, raw, builder)
        doc["materials"] = materials(builder, resolver, names, work)
        data = builder.pack_glb(doc)
        with Image.open(HERE / "aiur.png") as plate:
            plate.save(work / "aiur-01.webp", quality=94, method=6)
        (ASSETS / "artanis").mkdir(parents=True, exist_ok=True)
        PACKS.mkdir(parents=True, exist_ok=True)
        (work / "aiur-01.webp").replace(ROOT / "assets/ui/versus/05/aiur-01.webp")
        for file in work.glob("artanis-*.ts"):
            file.replace(PACKS / file.name)
        for file in work.glob("*-*.*"):
            if file.suffix in {".webp", ".jpg", ".png"}:
                file.replace(ASSETS / "artanis" / file.name)
        (ASSETS / (ACTOR + ".glb")).write_bytes(data)
        triangles = sum(doc["accessors"][p["indices"]]["count"]//3 for p in doc["meshes"][0]["primitives"])
        print(f"Artanis: {triangles} triangles, {len(doc['skins'][0]['joints'])} joints, {len(data)/1048576:.2f} MiB")


if __name__ == "__main__":
    main()
