"""PLACEHOLDER_SC2. Preserve the portrait M3 masks in three linear UV0 sheets."""
import argparse
import io
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / "assets/placeholder-sc2/campaign-surfaces"
BASE = "mods/liberty.sc2mod/base.sc2assets/assets/"
PORTRAITS = {
    "marine": "terran/marineportrait/marineportrait.m3",
    "hydra": "zerg/hydraliskportrait/hydraliskportrait.m3",
    "templar": "protoss/hightemplarportrait/hightemplarportrait.m3",
}
SHEETS = ("marineportrait_diff", "marineportrait_emiss",
          "hydraliskportrait_diffuse", "hydraliskportrait_normal", "hightemplarportrait_spec")

sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "参考/tools"))
import m3_to_glb as adapter


def material(root, portrait, name):
    model = adapter.m3.loadModel(str(root / "portraits" / PORTRAITS[portrait]))
    matches = [m for m in model.standardMaterials if m.name == name]
    if len(matches) != 1:
        raise ValueError(f"Expected one portrait material named {name}")
    return matches[0]


def check_layer(mat, field, sheet, channel):
    layer = adapter.layer_first(mat, field)
    if not layer:
        raise ValueError(f"Missing {mat.name}.{field}")
    path = layer.imagePath.replace("\\", "/").lower()
    if (path.split("/")[-1], layer.uvSource, layer.colorChannelSetting) != (sheet + ".dds", 0, channel):
        raise ValueError(f"Check mask source or UV mapping for {mat.name}.{field}")


def fold_visibility(normal_path):
    """Estimate concavity from opposing normals on either side of a fold."""
    with Image.open(io.BytesIO(adapter.build_normal_png(normal_path))) as normal:
        # The unpacked glTF map is +Y up, while pixel rows grow down.
        xy = np.asarray(normal, dtype=np.float32)[:, :, :2] / 127.5 - 1
    h, w = xy.shape[:2]
    crease = np.zeros((h, w), dtype=np.float32)
    for dx, dy in ((1, 0), (0, 1), (1, 1), (1, -1)):
        along = (dx * xy[:, :, 0] - dy * xy[:, :, 1]) / np.hypot(dx, dy)
        padded = np.pad(along, 6, mode="edge")
        bend = np.zeros_like(crease)
        for radius, weight in ((1, .20), (2, .30), (4, .30), (6, .20)):
            x, y = dx * radius, dy * radius
            left = padded[6-y:6-y+h, 6-x:6-x+w]
            right = padded[6+y:6+y+h, 6+x:6+x+w]
            bend += (left - right) * (.5 * weight)
        # A flat slope cancels, and a convex crest does not occlude itself.
        crease += np.maximum(bend, 0) * .25
    occlusion = np.clip((crease - .022) * 2.1, 0, 1)
    return Image.fromarray(np.rint((1 - occlusion) * 255).astype(np.uint8))


def pack(root):
    # M3 channel 2 is the independent alpha mask. Channel 0 uses RGB.
    for name in ("MarineMain_mat", "MarineMain_matff"):
        shell = material(root, "marine", name)
        check_layer(shell, "ambientOcclussionLayer", "marineportrait_emiss", 2)
        check_layer(shell, "specularLayer", "marineportrait_diff", 2)
    eye = material(root, "marine", "Marine_eye_mat")
    check_layer(eye, "ambientOcclussionLayer", "marineportrait_emiss", 2)
    check_layer(eye, "specularLayer", "marineportrait_spec", 0)
    insect = material(root, "hydra", "BodyTeeth")
    check_layer(insect, "specularLayer", "hydraliskportrait_diffuse", 2)
    check_layer(insect, "evioMaskLayer", "hydraliskportrait_diffuse", 2)
    gold = material(root, "templar", "12 - Default")
    check_layer(gold, "specularLayer", "hightemplarportrait_spec", 0)
    check_layer(gold, "evioMaskLayer", "hightemplarportrait_spec", 2)

    def sheet(name):
        with Image.open(root / "textures" / (name + ".dds")) as src:
            if src.mode != "RGBA":
                raise ValueError("Missing packed alpha in " + name)
            return src.copy()

    size = (1024, 1024)
    white = Image.new("L", size, 255)
    # Downsample the 2K mask in isolation. RGB is diffuse colour and must
    # never premultiply or otherwise tint the linear scalar data.
    marine = sheet("marineportrait_diff").getchannel("A").resize(size, Image.Resampling.BOX)
    occlusion = sheet("marineportrait_emiss").getchannel("A")
    chitin = sheet("hydraliskportrait_diffuse").getchannel("A")
    folds = fold_visibility(root / "textures/hydraliskportrait_normal.dds")
    spec = sheet("hightemplarportrait_spec")
    # Same scalar reduction as the GLB exporter, prior to mapping to roughness.
    mean = np.asarray(spec, dtype=np.uint16)[:, :, :3].sum(axis=2)
    intensity = Image.fromarray(((mean + 1) // 3).astype(np.uint8))
    return {
        "marine": Image.merge("RGB", (occlusion, marine, marine)),
        "hydra": Image.merge("RGB", (folds, chitin, chitin)),
        "templar": Image.merge("RGB", (white, intensity, spec.getchannel("A"))),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-cache", type=Path, help="Read an existing extracted CASC cache")
    args = parser.parse_args()
    if args.source_cache:
        images = pack(args.source_cache / BASE)
    else:
        # Keep the shared extraction cache unchanged.
        with TemporaryDirectory(prefix=".extract-", dir=HERE) as temporary:
            adapter.CACHE_DIR = Path(temporary)
            paths = [BASE + "portraits/" + path for path in PORTRAITS.values()]
            paths.extend(BASE + "textures/" + name + ".dds" for name in SHEETS)
            adapter.CascAssetResolver().ensure_extracted(paths)
            images = pack(adapter.CACHE_DIR / BASE)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, image in images.items():
        data = io.BytesIO()
        image.save(data, format="WEBP", lossless=True, quality=100, method=6)
        size = (OUT / (name + ".webp")).write_bytes(data.getvalue())
        print(name, image.size, size, "bytes")


if __name__ == "__main__":
    main()
