"""PLACEHOLDER_SC2. Rebuild only the lobby SM_Firebat, including its baked visibility."""

from functools import partial
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ASSETS = ROOT / "assets/placeholder-sc2"
sys.path.insert(0, str(ROOT / "tools/sc2"))
import build_storymode_ui_packs as ui
import m3_to_glb


FIREBAT = {
    "id": "sm_firebat",
    "race": "terran",
    "slot": "left",
    "title": "sm_firebat",
    "m3": "campaigns/liberty.sc2campaign/base.sc2assets/assets/storymodecharacters/terran/sm_firebat/sm_firebat.m3",
    "m3a": None,
    "keep_clips": ["Stand", "Stand Work", "Stand Work 01", "Stand Work 02", "Stand_01", "Stand 01"],
    "primary_clip": "Stand",
    "skip_materials": {"Standard_6"},  # Armory crate
    "keep_blend_materials": set(),
    "diffuse_overrides": {},
    "target_p95": 0.62,
    "max_gain": 1.32,
    "saturation": 0.93,
    "align_yaw": -0.10,
    "target_height": 24.4,
}

OUTPUTS = {
    "sm_firebat.glb": ASSETS / "terran/models",
    "model-sm_firebat.ts": ROOT / "src/presentation/sc2/packs",
    "firebat-ao.bin": ASSETS / "lobby",
    "firebat-parts.json": ASSETS / "lobby",
}


def main():
    with TemporaryDirectory(dir=HERE, prefix=".export-") as tmp:
        work = Path(tmp)
        # Keep the armory's 2K texture limit local to this converter process.
        # All extracted CASC inputs and intermediate geometry are temporary.
        m3_to_glb.CACHE_DIR = work / "input"
        ui.MODEL_OUT_DIR = ui.PACK_OUT_DIR = work
        ui.resize_max = partial(ui.resize_max, max_side=2048)
        info = ui.convert_storymode_hero(FIREBAT, ui.CascAssetResolver())
        subprocess.run(["node", HERE / "geometry.mjs", work], check=True)
        subprocess.run([
            "blender", "--factory-startup", "--background", "--python-exit-code", "1",
            "--python", HERE / "occlusion.py", "--", work,
        ], check=True)

        # Publish only after both the new rig and its matching AO are ready.
        if (work / "firebat-ao.bin").stat().st_size != info["vertices"]:
            raise ValueError("火蝠遮蔽数据与网格顶点数不一致")
        for name, directory in OUTPUTS.items():
            directory.mkdir(parents=True, exist_ok=True)
            (work / name).replace(directory / name)
        print(f"SM_Firebat: {info['triangles']} triangles, {info['vertices']} vertices, {info['clips']}")


if __name__ == "__main__":
    main()
