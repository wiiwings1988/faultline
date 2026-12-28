#!/usr/bin/env python3
"""PLACEHOLDER_SC2. Export the unupgraded, wingless StoryMode zergling for the tavern only."""

import json
import struct
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
import build_storymode_ui_packs as story
import m3_to_glb

OUTPUT = story.ROOT / ".work/tavern-hd/zergling"
SOURCE = "mods/liberty.sc2mod/base.sc2assets/assets/storymodecharacters/zerg"
SPEC = {
    "id": "zergling",
    "race": "zerg",
    "title": "跳虫",
    "m3": f"{SOURCE}/smx1_zerglingt1/smx1_zerglingt1.m3",
    "m3a": f"{SOURCE}/smx1_zerglingt1_requiredanims/smx1_zerglingt1_requiredanims.m3a",
    # Use the ground idle and full gallop. The Cover idle is raised;
    # Walk Simple drives the rear feet substantially below floor level.
    "keep_clips": ["Stand", "Walk"],
    "primary_clip": "Stand",
    "skip_materials": set(),
    "keep_blend_materials": set(),
    "diffuse_overrides": {},
    "target_p95": 0.72,
    "max_gain": 1.50,
    "saturation": 0.88,
    # Required by the lobby converter. The tavern chooses its own placement.
    "slot": "left",
    "target_height": 1.0,
    "align_yaw": 0.0,
}


# Vertical offsets in unscaled T1 space, measured on the skinned toe tips.
# These IK targets are siblings of the pelvis under the identity Dummy01.
STAND_SOLES = {"IK Chain01": -.0073, "IK Chain02": .0034,
               "IK Chain03": .0413, "IK Chain04": .0178}
# The native 30 Hz gallop repeats four 15-frame bounds. Lift the body and
# all four IK targets together through compression, releasing at takeoff.
BOUND_LIFT = (.004, .020, .020, .029, .045, .038, .031, .022,
              .005, 0, 0, .032, .039, .016, .002)
# The folded rear toes dip lower than the body at push-off. Correct only
# their IK targets so the pelvis and head never inherit that sharp motion.
REAR_LIFT = {"IK Chain01": {6: .066, 7: .072, 8: .005, 12: .021, 13: .010},
             "IK Chain02": {6: .032, 7: .041}}


def ground_clips(glb: Path):
    """Adjust Y on existing linear keys, retaining the authored X/Z, rotations and timing."""
    data = bytearray(glb.read_bytes())
    end = 20 + struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:end])
    for clip in doc["animations"]:
        idle = clip["name"] == "Stand"
        for channel in clip["channels"]:
            target = channel["target"]
            name = doc["nodes"][target["node"]]["name"]
            if target["path"] != "translation" or not (
                name in STAND_SOLES or (not idle and name == "Bone_Pelvis")
            ):
                continue
            sampler = clip["samplers"][channel["sampler"]]
            acc = doc["accessors"][sampler["output"]]
            view = doc["bufferViews"][acc["bufferView"]]
            # The converter stores tightly packed VEC3 floats in a dedicated view.
            start = end + 8 + view["byteOffset"] + acc.get("byteOffset", 0)
            if not idle and acc["count"] != 4 * len(BOUND_LIFT) + 1:
                raise ValueError(f"Unexpected T1 gallop timing on {name}")
            for i in range(acc["count"]):
                frame = i % len(BOUND_LIFT)  # identical lift at both ends of the loop
                lift = STAND_SOLES[name] if idle else (
                    BOUND_LIFT[frame] + REAR_LIFT.get(name, {}).get(frame, 0)
                )
                offset = start + 12 * i + 4
                y, = struct.unpack_from("<f", data, offset)
                struct.pack_into("<f", data, offset, y + lift)
    glb.write_bytes(data)


def build():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    m3_to_glb.CACHE_DIR = OUTPUT / "source"
    with TemporaryDirectory(dir=OUTPUT) as stage:
        # Keep the converter's campaign TS stub out of the lobby packs.
        story.MODEL_OUT_DIR = story.PACK_OUT_DIR = Path(stage)
        resolver = story.CascAssetResolver()
        result = story.convert_storymode_hero(SPEC, resolver)
        if result["clips"] != SPEC["keep_clips"]:
            raise RuntimeError(f'Incomplete StoryMode animation set: {result["clips"]}')
        glb = Path(stage) / "zergling.glb"
        ground_clips(glb)
        glb.replace(OUTPUT / glb.name)
        print("PLACEHOLDER_SC2", {key: result[key] for key in (
            "id", "triangles", "vertices", "sizeKB", "clips", "alignYaw"
        )})


if __name__ == "__main__":
    build()
