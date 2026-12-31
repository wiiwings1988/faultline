#!/usr/bin/env python3
"""PLACEHOLDER_SC2. Build the local campaign hero rigs for WC-SC, without changing melee assets."""
import sys
import json
import struct
from pathlib import Path

sys.dont_write_bytecode = True
import build_terran_packs as packs
import m3_to_glb as converter

ROOT = packs.ROOT
GLB = ROOT / "assets/placeholder-sc2/crosscraft"
MODULES = ROOT / "src/presentation/sc2"
# Dedicated death variants supplied in separate files are indexed separately.
# For Raynor, Tychus, Kerrigan, Dehaka & Abathur the main rig carries Death.
SOURCES = {
    # Warcraft rules: dedicated altar silhouettes, independent of melee technology buildings.
    "officer_corps": "merccompound",
    "officer_corps_death": "merccompounddeath",
    "brood_cradle": "primaltownhall",
    "brood_cradle_death": "primaltownhalldeath",
    "memory_spire": "obelisk",
    "memory_spire_death": "obeliskdeath",
    "hero_marshal": "marineraynorex1",
    "hero_bastion": "marinetychuschaingun",
    "hero_shade": "novaex1",
    "hero_shade_death": "novadeath",
    "hero_cinder": "militarizedcolonisttransport",
    "hero_cinder_death": "militarizedcolonisttransportdeath",
    "broadcast": "smx1_arcturushologram",
    "hero_thorn": "kerriganinfested",
    "hero_ram": "dehaka",
    "hero_matron": "zagara",
    "hero_matron_death": "zagaradeath",
    "hero_mind": "smx1_evolutionmaster",
    "burrow": "burrowfxlarge",
    "hero_vow": "artanis",
    "hero_vow_death": "artanis_death",
    "hero_flicker": "zeratul",
    "hero_flicker_death": "zeratuldeath",
    "hero_oracle": "tassadar",
    "hero_weaver": "fenix",
    "hero_weaver_death": "fenix_death_00",
    "odin": "odin",
    "odin_death": "odindeath",
    "dragoon": "dragoon_void",
    "dragoon_death": "dragoon_void_death",
    "hyperion": "battlecruiserhyperion",
    "hyperion_death": "battlecruiserhyperiondeath",
    "leviathan": "leviathan",
    "leviathan_death": "leviathandeath",
    "brutalisk": "brutalisk",
    "brutalisk_death": "brutaliskdeath",
}


# The campaign engine toggles whole batches for cinematic-only effects,
# which are not part of the exported skin tracks. Discard only those passes,
# never the primary mesh, psi blades, live rig or its weapon markers.
EXCLUDE = {
    # Warp streaks and engine cards lack the original material event tracks.
    # Leaving them on draws opaque white sails over both wings during Stand.
    "hyperion": {"33333", "Standard_2322", "15 - Default", "wewew", "9 - Defaultaawewew"},
    "hero_mind": {"04 - Default"},  # loose laboratory larvae on the floor
    "hero_weaver": {"techwave"},  # thirty-unit high Spear of Adun projection
    "hero_ram": {"Meat dissolve"},  # hidden interior / cinematic dismemberment
}


def field_rig(path, key):
    raw = path.read_bytes()
    end = 20 + struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:end])
    if key in EXCLUDE:
        for mesh in doc["meshes"]:
            mesh["primitives"] = [
                prim for prim in mesh["primitives"]
                if doc["materials"][prim["material"]]["name"] not in EXCLUDE[key]
            ]
    for mat in doc["materials"]:
        if key == "hero_mind" and mat["name"] == "Eyes":
            mat["emissiveFactor"] = [0.65, 0.95, 0.035]
            mat["pbrMetallicRoughness"]["baseColorFactor"] = [0.1, 0.23, 0.01, 1]
    # GLTFLoader requires a common skin ancestor for rigs with multiple roots.
    for skin in doc.get("skins", []):
        skin["skeleton"] = 0
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    payload = raw[end:]
    path.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 20 + len(header) + len(payload),
                                 len(header), b"JSON") + header + payload)


def altar_footprints():
    """Generate separate, zero-edge contact masks from the campaign base meshes."""
    import numpy as np
    from PIL import Image
    from build_building_splats import _rasterize_glb_ground_silhouette, _border_fade_mask, _blur_mask
    rows = []
    code = ["// PLACEHOLDER_SC2. Derived from the three altar meshes in build_crosscraft_heroes.py."]
    for kind, color in [('scx_officer_corps', (31, 24, 20)), ('scx_brood_cradle', (49, 14, 28)), ('scx_memory_spire', (26, 34, 44))]:
        path = GLB / (kind+'.glb')
        if not path.is_file():
            raise FileNotFoundError(path)
        sil, w, d = _rasterize_glb_ground_silhouette(path)
        if not sil.max() == 1 or (sil == 1).sum() < 150:
            raise ValueError('Missing bottom silhouette for ' + kind)
        edge = _blur_mask(sil, 10)
        rng = np.random.default_rng(0xace)
        grain = _blur_mask(rng.random(sil.shape).astype(np.float32), 1.3)
        opacity = np.clip(.42*_blur_mask(sil, 2) + .22*_blur_mask(sil, 6) +
                          edge*(.09 + .34*grain), 0, .79) * _border_fade_mask(len(sil))
        pixels = np.empty((*sil.shape, 4), dtype=np.uint8)
        pixels[:, :, :3] = np.asarray(color) * (.65 + .6*grain[:, :, None])
        pixels[:, :, 3] = np.rint(opacity*255)
        Image.fromarray(pixels).save(GLB / (kind+'_footprint.png'))
        code.append(f"import {kind} from '../../../assets/placeholder-sc2/crosscraft/{kind}_footprint.png'")
        rows.append(f"  {kind}: {{tex:{kind}, w:{w*32:.2f}, d:{d*32:.2f}}},")
    code.extend(['export const ALTAR_SPLATS = {', *rows, '}'])
    (MODULES / 'altar-splats.generated.ts').write_text('\n'.join(code)+'\n')


def build():
    converter.CACHE_DIR = ROOT / ".work/scx-heroes/casc"
    # The shared pack writer retains the team recolour mask in diffuse alpha.
    # It bakes at its own texture resolution, predating the optional size argument.
    for name in ("build_base_color_png", "build_normal_png", "build_metallic_roughness_png", "build_emissive_png"):
        fn = getattr(converter, name)
        setattr(converter, name, lambda *args, max_tex_size=0, func=fn: func(*args))
    resolver = converter.CascAssetResolver()
    files = {key: resolver.by_filename[stem + '.m3'][0] for key, stem in SOURCES.items()}
    external = resolver.by_filename["smx1_evolutionmaster_requiredanims.m3a"][0]
    raw = resolver.ensure_extracted([*files.values(), external])
    GLB.mkdir(parents=True, exist_ok=True)
    table = {}
    for key, source in files.items():
        model = "scx_" + key
        glb = GLB / (model + ".glb")
        if not glb.exists() or "all" in sys.argv or key in sys.argv:
            converter.convert_m3_file_to_glb(
                m3_path=raw[source], model_label=model, out_glb_path=glb,
                resolver=resolver, team_color_rgb=None, exposure=1.75,
                m3a_path=raw[external] if key == "hero_mind" else None,
                anim_filter={"stand", "attack", "unburrow", "death"} if key == "hero_mind" else None,
            )
            field_rig(glb, key)
        low, high, clips = packs.glb_height_and_anims(glb)
        print(model, round(glb.stat().st_size / 1024), "KiB", low, high, clips, flush=True)
        table[model] = dict(minY=low, maxY=high, animations=clips, pack=f"presentation/sc2/packs/model-{model}.js")
        (MODULES / "packs" / f"model-{model}.ts").write_text(
            f"// PLACEHOLDER_SC2: {source}\n"
            f"import bytes from '../../../../assets/placeholder-sc2/crosscraft/{glb.name}'\n"
            "export default bytes\n")
    altar_footprints()
    (MODULES / "hero-rigs.generated.ts").write_text(
        "// PLACEHOLDER_SC2: Generated by tools/sc2/build_crosscraft_heroes.py\n"
        "import type {Sc2ModelPackInfo} from './manifest.ts'\n"
        "export const HERO_RIGS: Record<string, Sc2ModelPackInfo> = {\n" +
        "".join(f"  {k}: {json.dumps(v, ensure_ascii=False)},\n" for k,v in table.items()) + "}\n")


if __name__ == "__main__":
    build()
