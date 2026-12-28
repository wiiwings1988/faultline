"""PLACEHOLDER_WC3. Local-only Reforged attack meshes and spell anchors.
The original emitter-only MDX nodes have no triangles; the stage supplies
their time-varying ribbons, glows, showers and area footprints.
"""
import gzip
from PIL import Image
import importlib.util
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("wc3_models", Path(__file__).with_name("wc3-models.py"))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
base = models.CACHE = models.ROOT / ".work/wc3-vfx"
base.mkdir(exist_ok=True)
resolver = models.PrivateResolver()

# abilityskin.txt Missileart, Effectart, Targetart, Specialart and Buffart.
anchors = {
    "AHtb": "stormboltmissile", "AUdc": "deathcoilmissile", "ANab": "bottlemissile",
    "AUfn": "frostnovatarget", "AEer": "entanglingrootstarget", "AOeq": "earthquaketarget",
    "Aens": "ensnaretarget", "Acyc": "cyclonetarget", "Amls": "aerialshacklestarget",
    "AEsh": "shadowstrike", "Aply": "polymorphfallingsheepart",
    "ANst": "stampedemissile", "ANvc": "volcano", "ANvm": "volcanomissile",
}


# The local Reforged VFX folder holds the original alpha masks, runes,
# ribbons and particle flipbooks. One texture slot serves the entire field.
sheets={
"flame":"fire/flame02_bw_2x2",
"blast":"flipbooks/fb_fireexplosion_8x8",
"bat":"flipbooks/fb_bat_4x4",
"cold":"misc/iceshards_2x2_color",
"ice":"ground/iceimpact_bw",
"lightning":"flipbooks/fb_lightning_blue_4x1",
"flash":"flare/flash01_bw",
"leaves":"flipbooks/leaf_green_bw_4x4",
"snow":"organic/snowflakes_bw_2x2",
"fire":"rune/rune_flamestrike_bw",
"spirit":"rune/rune_voodoo_bw",
"elvish":"rune/rune_elvish_bw",
"moon":"rune/rune_magic02_bw",
"whisp":"flipbooks/fb_whisp_bw_8x8",
"dust":"flipbooks/fb_smokeblur_bw_8x8",
"sparks":"electricity/elecsparks01_bw_2x2",
}

def atlas():
    size = 384
    result = Image.new("RGBA", (size*4,size*4))
    keys = ["war3.w3mod:_hd.w3mod:textures/fx/" + n + ".dds" for n in sheets.values()]
    files = resolver.ensure_extracted(keys)
    for i,key in enumerate(keys):
        image = Image.open(files[key]).convert("RGBA")
        result.paste(image.resize((size,size), Image.Resampling.LANCZOS),(i%4*size,i//4*size))
    result.save(base/"effects.webp","WEBP",quality=94)
    (base/"sheets.json").write_text(json.dumps(list(sheets)))


def main():
    sources = {}
    for code, unit in models.catalog.melee_units().items():
        for weapon in unit["weapons"]:
            if weapon["weaponType"] in ("normal", "instant") or weapon["missileSpeed"] <= 0:
                continue
            source = weapon["missileHdMdxCasc"]
            if source and source.endswith(".mdx"):
                sources["u" + code] = source
                break
    # The second slot is disabled in the catalog until Flying Machine Bombs.
    sources["uhgyr"] = "war3.w3mod:_hd.w3mod:abilities/weapons/gyrocopter/gyrocoptermissile.mdx"
    for code, name in anchors.items():
        sources["s" + code] = next(x for x in resolver.by_stem[name]
                                   if "_hd.w3mod:abilities/spells/" in x and x.endswith(".mdx"))
    files = resolver.ensure_extracted(sources.values())
    atlas()
    registry = {}
    for key, source in sorted(sources.items()):
        if source not in files:
            continue
        mesh = files[source]
        name = mesh.stem
        out = base / (name + ".glb.gz")
        if not out.exists():
            parsed = models.mdx.parse_mdx(mesh.read_bytes())
            if not parsed["geosets"]:
                continue
            with TemporaryDirectory(dir=base) as temp:
                path = Path(temp) / (name + ".glb")
                models.mdx.convert_mdx_to_glb(mesh, name, path, resolver, True, None,
                                               unit_scale=.375, target_lod=0, max_tex_size=128)
                packed = path.with_suffix(".gz")
                packed.write_bytes(gzip.compress(path.read_bytes(), compresslevel=3, mtime=0))
                packed.replace(out)
        registry["wcfx_" + key] = name
    if not all("wcfx_s" + code in registry for code in ("AHtb","AUdc","AEer","Aens")):
        raise ValueError("Incomplete local WC3 combat mesh cache")
    (base / "models.json").write_text(json.dumps(registry, sort_keys=True))
    print("PLACEHOLDER_WC3", len(set(registry.values())), "effect meshes for", len(registry), "attack and spell bindings")


if __name__ == "__main__":
    main()
