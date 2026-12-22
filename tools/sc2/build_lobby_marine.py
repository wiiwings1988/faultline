"""PLACEHOLDER_SC2. Rebuild just the command-room Marine from local StoryMode data."""
from build_storymode_ui_packs import CascAssetResolver, convert_storymode_hero

SOURCE = "mods/liberty.sc2mod/base.sc2assets/assets/storymodecharacters/terran"
MARINE = {
    "id": "sm_marine03", "race": "terran", "title": "机枪兵", "slot": "left",
    "m3": f"{SOURCE}/sm_marine03/sm_marine03.m3",
    "m3a": f"{SOURCE}/sm_marine03_charanims/sm_marine03_charanims.m3a",
    "primary_clip": "Stand A 06", "keep_clips": ["Stand A 06"],
    "skip_materials": {"Shell_Casing"}, "keep_blend_materials": set(),
    # Same body UVs, original blue campaign sheets in place of Dominion red.
    "diffuse_overrides": {
        f"sm_dommarinebody{i}_diffuse.dds": f"sm_marinebody{i}_diffuse.dds"
        for i in (1, 2)
    },
    "target_p95": .59, "max_gain": 1.25, "saturation": .96,
    "align_yaw": -.78, "target_height": 24.1,
}

if __name__ == "__main__":
    print(convert_storymode_hero(MARINE, CascAssetResolver()))
