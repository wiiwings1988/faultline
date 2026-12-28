#!/usr/bin/env python3
"""PLACEHOLDER_SC2. Build the stationary tavern Marauder from local campaign art."""

import json
import struct
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
import build_storymode_ui_packs as story
import m3_to_glb


OUTPUT = story.ROOT / ".work/tavern-hd/marauder"
SOURCE = "campaigns/liberty.sc2campaign/base.sc2assets/assets/storymodecharacters/terran"
SPEC = {
    "id": "marauder", "race": "terran", "title": "劫掠者",
    "m3": f"{SOURCE}/sm_marauder/sm_marauder.m3",
    "m3a": None,
    # The other three Stand Work takes interact with the armory set.
    "primary_clip": "Stand", "keep_clips": ["Stand", "Stand 01"],
    "skip_materials": {"Standard_6"},  # T1_Gcrate prop, separate from both armor sheets
    "keep_blend_materials": set(), "diffuse_overrides": {},
    "target_p95": .59, "max_gain": 1.25, "saturation": .96,
    "slot": "left", "target_height": 1.0, "align_yaw": 0.0,
}


def center_stance(glb: bytes) -> bytes:
    """Reparent every armature root, leaving mesh space and animated tracks intact."""
    length, = struct.unpack_from("<I", glb, 12)
    doc = json.loads(glb[20:20 + length])
    binary = glb[20 + length:]
    if len(doc.get("images", [])) != 6:
        raise ValueError("Expected both Marauder base-color, normal and metal/roughness sets")

    nodes = doc["nodes"]
    root = nodes[0]
    skin = doc["skins"][0]
    joint_roots = [i for i in root["children"] if i in skin["joints"]]
    # Stand, frame 0: rotate the shoulder line to +X (yaw +0.765116).
    # Centre the Bone05 / Bone10 ankle midpoint in XZ and raise the sole to Y=0.
    # A common parent handles the separate lower and upper body animation roots.
    skin["skeleton"] = len(nodes)
    root["children"] = [i for i in root["children"] if i not in joint_roots] + [len(nodes)]
    nodes.append({
        "name": "Marauder_TavernStance",
        "children": joint_roots,
        "rotation": [0, .3732945912, 0, .9277128587],
        "translation": [-4.91148134, .00614559, -2.28903620],
    })

    header = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    header += b" " * (-len(header) % 4)
    total = 20 + len(header) + len(binary)
    return struct.pack("<4sIII4s", b"glTF", 2, total, len(header), b"JSON") + header + binary


def build():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    m3_to_glb.CACHE_DIR = OUTPUT / "source"
    with TemporaryDirectory(dir=OUTPUT) as stage:
        # The campaign converter writes a TS stub alongside the GLB. Keep both local.
        story.MODEL_OUT_DIR = story.PACK_OUT_DIR = Path(stage)
        result = story.convert_storymode_hero(SPEC, story.CascAssetResolver())
        if result["clips"] != SPEC["keep_clips"]:
            raise ValueError(f'Incomplete Marauder animation set: {result["clips"]}')
        glb = Path(stage) / "marauder.glb"
        glb.write_bytes(center_stance(glb.read_bytes()))
        size = glb.stat().st_size
        glb.replace(OUTPUT / glb.name)
        print("PLACEHOLDER_SC2", result["id"], result["triangles"], "triangles",
              result["vertices"], "vertices", result["clips"], size, "bytes")


if __name__ == "__main__":
    build()
