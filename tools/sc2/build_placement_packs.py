#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Export all 3-Race (Terran, Zerg, Protoss) CASC *Placement.m3
hologram models into compact lazy-loaded .glb chunks (`placement_<key>.glb`),
create `src/presentation/sc2/packs/model-placement_<key>.ts` wrappers, and
register `placement_<key>` + `SC2_PLACEMENT_MODELS` in `src/presentation/sc2/manifest.ts`.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import io
import json
import re
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
REF_DIR = REPO_ROOT / "参考"

sys.path.insert(0, str(REF_DIR / "tools"))
sys.path.insert(0, str(REF_DIR / "tools/m3lib"))
import m3  # type: ignore  # noqa: E402
import m3_to_glb  # type: ignore  # noqa: E402

MODEL_OUT = REPO_ROOT / "assets/placeholder-sc2/terran/models"
PACK_OUT = REPO_ROOT / "src/presentation/sc2/packs"
MANIFEST_PATH = REPO_ROOT / "src/presentation/sc2/manifest.ts"
TERRAN_TS_PATH = REPO_ROOT / "src/units/sc2-terran.ts"


def _resize_max(img: Image.Image, max_side: int) -> Image.Image:
    w, h = img.size
    if max(w, h) <= max_side:
        return img
    scale = max_side / float(max(w, h))
    return img.resize(
        (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
        Image.Resampling.BILINEAR,
    )


def _png_bytes(arr_uint8: np.ndarray, mode: str, max_side: int) -> bytes:
    img = _resize_max(Image.fromarray(arr_uint8, mode=mode), max_side)
    buf = io.BytesIO()
    img.save(buf, format="PNG", compress_level=6)
    return buf.getvalue()


def _holo_base_color_png(
    diff_path: Path,
    alpha_mask_path: Path | None,
    diff_chan_setting: int,
    alpha_chan_setting: int,
    blend_mode: int,
    cutout_thresh: int,
    team_color_rgb: np.ndarray | None,
    exposure: float,
) -> tuple[bytes, str, float | None]:
    rgba = np.array(_resize_max(Image.open(diff_path).convert("RGBA"), 512), dtype=np.float32) / 255.0
    raw_rgb = rgba[:, :, :3]
    p95_peak = float(np.percentile(raw_rgb, 98))
    r_mean = float(raw_rgb[:, :, 0].mean())
    g_mean = float(raw_rgb[:, :, 1].mean())
    b_mean = float(raw_rgb[:, :, 2].mean())

    # Terran *_Holo.dds / *_Placement*.dds store grayscale armor detail exclusively in Green (R~0, B~0.25*G)
    # because SC2 M3 originally added it over terrain. Reconstruct natural cool steel-grey armor with only
    # a subtle ~16% tactical green tint so NormalBlending matches Zerg's grounded natural building feel!
    if g_mean > max(0.01, r_mean * 2.2) and g_mean > b_mean * 1.5:
        gain = 2.15 if p95_peak < 0.36 else 1.65
        lum = np.clip(raw_rgb[:, :, 1] * gain, 0.0, 1.0)
        rgb = np.stack([lum * 0.69, lum * 0.81, lum * 0.75], axis=2)
    else:
        gain = 2.15 if p95_peak < 0.36 else (1.38 if p95_peak > 0.62 else 1.85)
        rgb = np.clip(raw_rgb * gain, 0.0, 1.0)

    # Uniform solid alpha in baseColorTexture; overall translucency is controlled uniformly by material.opacity!
    out = np.empty((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 3] = 255
    return _png_bytes(out, "RGBA", 512), "BLEND", None


def _holo_normal_png(norm_path: Path) -> bytes:
    rgba = np.array(_resize_max(Image.open(norm_path).convert("RGBA"), 256), dtype=np.float32) / 255.0
    if rgba[:, :, 2].mean() < 0.08 and rgba[:, :, 3].std() > 0.002:
        nx = rgba[:, :, 3] * 2.0 - 1.0
        ny = -(rgba[:, :, 1] * 2.0 - 1.0)
    else:
        nx = rgba[:, :, 0] * 2.0 - 1.0
        ny = -(rgba[:, :, 1] * 2.0 - 1.0)
    nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
    length = np.sqrt(np.maximum(nx * nx + ny * ny + nz * nz, 1e-8))
    nx, ny, nz = nx / length, ny / length, nz / length
    out = np.empty((rgba.shape[0], rgba.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = np.clip(np.rint((nx * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(np.rint((ny * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(np.rint((nz * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(out, "RGB", 256)


def _holo_mr_png(spec_path: Path) -> bytes:
    rgba = np.array(_resize_max(Image.open(spec_path).convert("RGBA"), 128), dtype=np.float32) / 255.0
    spec_lum = np.mean(rgba[:, :, :3], axis=2)
    rough = np.clip(0.88 - spec_lum * 0.62, 0.20, 0.92)
    metal = np.clip(spec_lum * 0.40, 0.0, 0.45)
    out = np.empty((rgba.shape[0], rgba.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = 255
    out[:, :, 1] = np.clip(np.rint(rough * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(np.rint(metal * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(out, "RGB", 128)


def _holo_emis_png(emis_path: Path) -> bytes:
    rgba = np.array(_resize_max(Image.open(emis_path).convert("RGBA"), 256), dtype=np.float32) / 255.0
    rgb = np.clip(np.rint(rgba[:, :, :3] * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(rgb, "RGB", 256)


# Install compact hologram texture hooks into m3_to_glb
m3_to_glb.build_base_color_png = _holo_base_color_png
m3_to_glb.build_normal_png = _holo_normal_png
m3_to_glb.build_metallic_roughness_png = _holo_mr_png
m3_to_glb.build_emissive_png = _holo_emis_png


def read_glb_bounds_and_anims(path: Path) -> tuple[list[float], list[float], list[str]]:
    with open(path, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<I4s", f.read(8))
        gltf = json.loads(f.read(clen).decode("utf-8"))
    mins, maxs = [], []
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is not None:
                acc = gltf["accessors"][pos_idx]
                if "min" in acc and "max" in acc:
                    mins.append(acc["min"])
                    maxs.append(acc["max"])
    bmin = [float(x) for x in np.min(mins, axis=0)] if mins else [0.0, 0.0, 0.0]
    bmax = [float(x) for x in np.max(maxs, axis=0)] if maxs else [0.0, 1.0, 0.0]
    anims = [a.get("name", "") for a in gltf.get("animations", []) if a.get("name")]
    return bmin, bmax, anims


def main() -> None:
    casc_txt = (REF_DIR / "sc2-placeholder/data/casc_all_files.txt").read_text(errors="ignore")
    placement_m3s = []
    for line in casc_txt.splitlines():
        if " [unavailable]" in line:
            continue
        parts = line.strip().split(None, 1)
        if len(parts) == 2 and "placement" in parts[1].lower() and parts[1].lower().endswith(".m3"):
            placement_m3s.append(parts[1])

    alt_map = {
        "templar_archive": ("templar_archive", "templararchivesplacement.m3"),
        "robotics_bay": ("robotics_bay", "roboticssupportbayplacement.m3"),
        "nydus_network": ("nydus_network", "nydusnetworkplacement.m3"),
        "greater_spire": ("spire", "spireplacement.m3"),
        "lair": ("hatchery", "hatcheryplacement.m3"),
        "hive": ("hatchery", "hatcheryplacement.m3"),
        "planetary_fortress": ("command_center", "commandcenterplacement.m3"),
        "warpgate": ("gateway", "gatewayplacement.m3"),
        "supply_depot_lowered": ("supply_depot", "supplydepotplacement.m3"),
        "creep_tumor": ("creep_tumor", "creeptumorplacement.m3"),
    }

    terran_ts = TERRAN_TS_PATH.read_text(encoding="utf-8")
    chunks = terran_ts.split("\n  sc2_")

    # kind -> (placement_pack_key, base_model_key, casc_m3_path | None)
    kind_mapping: dict[str, tuple[str, str, str | None]] = {}
    unique_exports: dict[str, str] = {}

    for ch in chunks[1:]:
        kind = "sc2_" + ch.split(":", 1)[0].strip()
        block = ch.split("\n  },", 1)[0]
        if "building: true" not in block or kind in ("sc2_mineral", "sc2_geyser"):
            continue
        mkm = re.search(r"modelKey:\s*'([^']+)'", block)
        base_mk = mkm.group(1) if mkm else kind[4:]

        if base_mk in alt_map:
            pl_stem, target_fn = alt_map[base_mk]
        else:
            pl_stem = base_mk
            target_fn = base_mk.replace("_", "").lower() + "placement.m3"

        exact = [
            p for p in placement_m3s
            if p.lower().endswith("/" + target_fn) or p.lower().endswith("/" + target_fn[:-3] + "ex1.m3")
        ]
        best = None
        for pfx in ["mods/voidmulti", "mods/void.", "mods/swarmmulti", "mods/swarm.", "mods/libertymulti", "mods/liberty.", "campaigns/"]:
            for c in exact:
                if c.startswith(pfx):
                    best = c
                    break
            if best:
                break

        if best:
            pl_key = f"placement_{pl_stem}"
            unique_exports[pl_key] = best
            kind_mapping[kind] = (pl_key, base_mk, best)
        else:
            # Fallback to base model key (e.g. sc2_lurker_den)
            kind_mapping[kind] = (base_mk, base_mk, None)

    print(f"Found {len(unique_exports)} unique CASC Placement .m3 models covering {len(kind_mapping)} building kinds.")

    resolver = m3_to_glb.CascAssetResolver()
    resolved_map: dict[str, Path] = {}
    casc_to_pull: list[str] = []
    temp_resolved: list[tuple[str, Path | None, str | None]] = []
    for pl_key, casc_path in sorted(unique_exports.items()):
        _, local_p, casc_p = resolver.resolve_m3_target(casc_path)
        temp_resolved.append((pl_key, local_p, casc_p))
        if casc_p:
            casc_to_pull.append(casc_p)
    pulled = resolver.ensure_extracted(casc_to_pull)
    for pl_key, local_p, casc_p in temp_resolved:
        resolved_map[pl_key] = local_p if local_p else pulled[casc_p]

    def export_one(pl_key: str) -> tuple[str, Path, int]:
        out_glb = MODEL_OUT / f"{pl_key}.glb"
        local_m3 = resolved_map[pl_key]
        m3_to_glb.convert_m3_file_to_glb(
            m3_path=local_m3,
            model_label=pl_key,
            out_glb_path=out_glb,
            resolver=resolver,
            team_color_rgb=None,
            exposure=1.4,
            include_animations=True,
            skip_vfx=False,
        )
        pack_ts = PACK_OUT / f"model-{pl_key}.ts"
        pack_ts.write_text(
            f"// PLACEHOLDER_SC2: Lazy GLB chunk for {pl_key}\n"
            f"import bytes from '../../../../assets/placeholder-sc2/terran/models/{pl_key}.glb'\n"
            f"export default bytes\n",
            encoding="utf-8",
        )
        return pl_key, out_glb, out_glb.stat().st_size

    total_bytes = 0
    # Run sequentially or small pool since resolver.ensure_extracted runs casc_tool safely
    results = [export_one(pl_key) for pl_key in sorted(unique_exports.keys())]

    new_pack_entries: dict[str, dict] = {}
    pl_xz_spans: dict[str, float] = {}
    for pl_key, glb_path, sz in results:
        total_bytes += sz
        bmin, bmax, anims = read_glb_bounds_and_anims(glb_path)
        pl_xz_spans[pl_key] = max(bmax[0] - bmin[0], bmax[2] - bmin[2])
        new_pack_entries[pl_key] = {
            "minY": round(bmin[1], 3),
            "maxY": round(bmax[1], 3),
            "animations": anims,
            "pack": f"presentation/sc2/packs/model-{pl_key}.js",
        }

    print(f"Exported {len(results)} placement GLBs, total size = {total_bytes / (1024 * 1024):.2f} MB")

    # Compare XZ spans against base building GLBs to check if any placement model has baked scale difference
    placement_meta: dict[str, dict] = {}
    for kind, (pl_key, base_mk, casc_path) in sorted(kind_mapping.items()):
        scale_ratio = 1.0
        base_glb = MODEL_OUT / f"{base_mk}.glb"
        if casc_path and base_glb.exists() and pl_key in pl_xz_spans:
            bmin, bmax, _ = read_glb_bounds_and_anims(base_glb)
            base_span = max(bmax[0] - bmin[0], bmax[2] - bmin[2])
            pl_span = pl_xz_spans[pl_key]
            if pl_span > 0.1 and base_span > 0.1:
                raw_ratio = base_span / pl_span
                print(f"  {kind:26s}: base_span={base_span:.2f}, pl_span={pl_span:.2f}, ratio={raw_ratio:.3f}")
        placement_meta[kind] = {
            "modelKey": pl_key,
            "dedicated": bool(casc_path),
        }

    # Parse and update src/presentation/sc2/manifest.ts cleanly
    manifest_src = MANIFEST_PATH.read_text(encoding="utf-8")
    # Remove any previously generated SC2_PLACEMENT_MODELS block
    manifest_src = re.sub(
        r"\nexport interface Sc2PlacementModelInfo[\s\S]*$",
        "\n",
        manifest_src,
    )
    m_packs = re.search(
        r"export const SC2_MODEL_PACKS: Record<string, Sc2ModelPackInfo> = (\{[\s\S]*?\n\})\n\nexport const SC2_VOICE_PACKS:",
        manifest_src,
    )
    if not m_packs:
        raise RuntimeError("Could not locate SC2_MODEL_PACKS in manifest.ts")

    packs_dict = json.loads(m_packs.group(1))
    for k, v in new_pack_entries.items():
        packs_dict[k] = v

    updated_packs_json = json.dumps(packs_dict, indent=2, ensure_ascii=False)
    placement_json = json.dumps(placement_meta, indent=2, ensure_ascii=False)

    new_manifest = (
        manifest_src[: m_packs.start(1)]
        + updated_packs_json
        + manifest_src[m_packs.end(1) :].rstrip()
        + "\n\nexport interface Sc2PlacementModelInfo {\n"
        + "  readonly modelKey: string\n"
        + "  readonly dedicated: boolean\n"
        + "}\n\n"
        + f"export const SC2_PLACEMENT_MODELS: Record<string, Sc2PlacementModelInfo> = {placement_json}\n"
    )
    MANIFEST_PATH.write_text(new_manifest, encoding="utf-8")
    print("Updated src/presentation/sc2/manifest.ts successfully.")


if __name__ == "__main__":
    main()
