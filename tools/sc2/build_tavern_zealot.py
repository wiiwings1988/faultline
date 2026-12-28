#!/usr/bin/env python3
"""PLACEHOLDER_SC2. Export a local StoryMode Zealot rig for the tavern."""

import json
import struct
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

sys.dont_write_bytecode = True
import build_storymode_ui_packs as story
import m3_to_glb


OUTPUT = story.ROOT / ".work/tavern-hd/zealot"
SOURCE = "mods/liberty.sc2mod/base.sc2assets/assets/storymodecharacters/protoss"
SPEC = {
    "id": "zealot", "race": "protoss", "title": "狂热者",
    "m3": f"{SOURCE}/smx2_zealot_t1/smx2_zealot_t1.m3",
    "m3a": f"{SOURCE}/smx2_zealot_t1_requiredanims/smx2_zealot_t1_requiredanims.m3a",
    "primary_clip": "Stand", "keep_clips": ["Stand", "Walk"],
    "skip_materials": {"Material #0"},  # Two lens-flare cards for the cutscene camera
    "keep_blend_materials": set(), "diffuse_overrides": {},
    "target_p95": .78, "max_gain": 1.38, "saturation": .90,
    "slot": "left", "target_height": 1.0, "align_yaw": 0.0,
}

# Both animations already face +Z. Centre the ankle midpoint (cycle mean for
# Walk) and lift to the planted sole, preserving weight shift and toe roll.
# Planted ankle travel per cycle is 0.80 in model space: 1.97 m at 2.18 m tall.
ROOT_SHIFT = {
    "Stand": (-.023555, .000438, .042725),
    "Walk": (0, .00465, .00342),
}


def prepare_rig(glb: bytes) -> bytes:
    end = 20 + struct.unpack_from("<I", glb, 12)[0]
    doc = json.loads(glb[20:end])
    binary = bytearray(glb[end + 8:])
    nodes = doc["nodes"]
    materials = {m["name"]: m for m in doc["materials"]}
    # The lobby converter suppresses emissive textures for human skin. This
    # rig's Head explicitly samples the same UV1 emission atlas as its armor.
    for key in ("emissiveTexture", "emissiveFactor"):
        materials["Head"][key] = materials["Chest"][key]
    if len(doc["images"]) != 13:
        raise ValueError("Incomplete Zealot armor, face, braid or emission textures")

    # No default arm-spread pose while waiting for the animation mixer.
    # Root translations are offset once, independently for the two clips.
    for clip in doc["animations"]:
        for channel in clip["channels"]:
            target = channel["target"]
            node = nodes[target["node"]]
            path = target["path"]
            sampler = clip["samplers"][channel["sampler"]]
            accessor = doc["accessors"][sampler["output"]]
            view = doc["bufferViews"][accessor["bufferView"]]
            offset = view["byteOffset"] + accessor.get("byteOffset", 0)
            width = 4 if path == "rotation" else 3
            keys = np.frombuffer(binary, "<f4", accessor["count"] * width, offset).reshape(-1, width)
            if node["name"] == "Bone_Root" and path == "translation":
                keys += ROOT_SHIFT[clip["name"]]
            if clip["name"] == "Stand":
                node[path] = keys[0].tolist()

    # Multiple top-level M3 nodes share the single GLB skin.
    doc["skins"][0]["skeleton"] = 0
    header = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    header += b" " * (-len(header) % 4)
    total = 28 + len(header) + len(binary)
    return (struct.pack("<4sIII4s", b"glTF", 2, total, len(header), b"JSON") +
            header + struct.pack("<I4s", len(binary), b"BIN\0") + binary)


def build():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    m3_to_glb.CACHE_DIR = OUTPUT / "source"
    with TemporaryDirectory(dir=OUTPUT) as stage:
        story.MODEL_OUT_DIR = story.PACK_OUT_DIR = Path(stage)
        result = story.convert_storymode_hero(SPEC, story.CascAssetResolver())
        if result["clips"] != SPEC["keep_clips"]:
            raise ValueError(f'Incomplete Zealot animation set: {result["clips"]}')
        glb = Path(stage) / "zealot.glb"
        glb.write_bytes(prepare_rig(glb.read_bytes()))
        size = glb.stat().st_size
        glb.replace(OUTPUT / glb.name)
        print("PLACEHOLDER_SC2", result["id"], result["triangles"], "triangles",
              result["vertices"], "vertices", result["clips"], size, "bytes")


if __name__ == "__main__":
    build()
