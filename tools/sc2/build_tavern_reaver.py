"""PLACEHOLDER_SC2. Local tavern appearance, separate from the field roster."""
import base64
import gzip
import json
import subprocess
import tempfile
from pathlib import Path

from build_terran_packs import ROOT, m3_to_glb, transcode_mp3


OUTPUT = ROOT / ".work/tavern-reaver"
ASSETS = "mods/void.sc2mod/base.sc2assets/assets"
MODEL = f"{ASSETS}/units/protoss/reaver/reaver.m3"
FACE = f"{ASSETS}/textures/reaverportrait_static.dds"
ORDERS = [f"campaigns/void.sc2campaign/base.sc2assets/assets/sounds/reaver_yes{i:02}.ogg"
          for i in range(4)]


def encoded(data):
    return base64.b64encode(data).decode("ascii")


def build():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    # Keep the project converter's team masks and compact texture limits.
    # The current M3 reader supplies an additional optional size argument.
    def compact(encode):
        return lambda *args, max_tex_size=0, **kwargs: encode(*args, **kwargs)

    for name in ("build_base_color_png", "build_normal_png",
                 "build_metallic_roughness_png", "build_emissive_png"):
        setattr(m3_to_glb, name, compact(getattr(m3_to_glb, name)))

    with tempfile.TemporaryDirectory(dir=OUTPUT) as tmp:
        folder = Path(tmp)
        m3_to_glb.CACHE_DIR = folder / "source"
        resolver = m3_to_glb.CascAssetResolver()
        raw = resolver.ensure_extracted([MODEL, FACE, *ORDERS])
        glb = folder / "reaver.glb"
        result = m3_to_glb.convert_m3_file_to_glb(
            raw[MODEL], "reaver", glb, resolver, team_color_rgb=None,
            exposure=1.65, anim_filter={"stand", "walk"})
        if not {"Stand", "Walk"}.issubset(result["animations"]) or not result["texturesEmbedded"]:
            raise RuntimeError("金甲虫模型缺少待机、行走动作或贴图")
        face = subprocess.check_output(["magick", raw[FACE], "-define", "webp:lossless=true", "webp:-"])
        moves = []
        for i, path in enumerate(ORDERS):
            mp3 = folder / f"yes{i}.mp3"
            transcode_mp3((raw[path], mp3))
            moves.append("data:audio/mpeg;base64," + encoded(mp3.read_bytes()))
        payload = {
            "model": encoded(gzip.compress(glb.read_bytes(), mtime=0)),
            "portrait": "data:image/webp;base64," + encoded(face),
            "move": moves,
        }
        cache = folder / "reaver-v1.json"
        cache.write_text(json.dumps(payload, separators=(",", ":")))
        cache.replace(OUTPUT / cache.name)
        print("PLACEHOLDER_SC2 · 金甲虫", result["bones"], "bones", result["animations"])


if __name__ == "__main__":
    build()
