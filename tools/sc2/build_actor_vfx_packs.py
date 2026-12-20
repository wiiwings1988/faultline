#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Unified 3-Race (Terran + Zerg + Protoss) CASC & Catalog Asset Builder.

Driven directly by compiled `src/units/sc2-gamedata.generated.ts` (`SC2_GAMEDATA`):
  1. Converts all 116 Terran, Zerg & Protoss primary unit/structure `.m3 -> .glb` lazy packs
     (reusing shared M3 geometry across morph states like Hatchery/Lair/Hive & Gateway/WarpGate).
  2. Converts all 163+ 3-Race `CActorUnit.DeathArray` independent death `.m3 -> .glb` lazy packs.
  3. Extracts CASC VFX `.dds -> .png` sprite sheets + parsed M3 `PAR_` specs (`vfx-terran.ts`).
  4. Syncs all 3-Race unit, building, upgrade & ability UI icons and wireframes (`icons.ts`).
  5. Extracts multi-variant 3-Race weapon launch, impact & death `.wav -> .mp3` pools (`sfx-terran.ts`).
  6. Extracts localized Mandarin (`zh` / `zhtw`) & English (`en` / `enus`) unit voices + death screams
     for Terran, Zerg & Protoss (`SC2_VOICE_PACKS` + `manifest.ts`).
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import io
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
WORKTREE_ROOT = SCRIPT_DIR.parent.parent
MAIN_REPO_ROOT = (
    WORKTREE_ROOT.parent.parent
    if (WORKTREE_ROOT.parent.name == ".work")
    else WORKTREE_ROOT
)
REF_DIR = MAIN_REPO_ROOT / "参考"
SC2_PLACEHOLDER_DIR = REF_DIR / "sc2-placeholder"
CASC_DIR = REF_DIR / "sc2-casc"
CASC_TOOL = REF_DIR / "tools/casc_tool"

sys.path.insert(0, str(REF_DIR / "tools"))
sys.path.insert(0, str(REF_DIR / "tools/m3lib"))
import m3  # type: ignore  # noqa: E402
import m3_to_glb  # type: ignore  # noqa: E402

ASSET_ROOT = WORKTREE_ROOT / "assets/placeholder-sc2/terran"
MODEL_OUT = ASSET_ROOT / "models"
ICON_OUT = ASSET_ROOT / "icons"
WF_OUT = ASSET_ROOT / "wireframes"
VFX_OUT = ASSET_ROOT / "vfx"
SFX_OUT = ASSET_ROOT / "sfx"
VOICE_OUT = ASSET_ROOT / "voices"
PACK_SRC_OUT = WORKTREE_ROOT / "src/presentation/sc2/packs"
SC2_PRES_OUT = WORKTREE_ROOT / "src/presentation/sc2"
MANIFEST_PATH = SC2_PRES_OUT / "manifest.ts"
GAMEDATA_TS_PATH = WORKTREE_ROOT / "src/units/sc2-gamedata.generated.ts"


# --- 1. Team-color & Additive VFX aware M3 -> GLB texture hooks + STC overflow trimmer ---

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


def _custom_base_color_png(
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
    rgb = rgba[:, :, :3] * exposure
    raw_a = rgba[:, :, 3]
    diff_stem = diff_path.stem.lower()

    # SC2 Crystal Jade (MineralField / Crystal carry pod) stores specular/refraction mask in alpha,
    # NOT transparency — mineral crystals must be 100% opaque sapphire-cyan in glTF PBR!
    if "resourcecrystaldiff" in diff_stem:
        out_a = np.ones_like(raw_a)
        alpha_mode, cutoff = "OPAQUE", None
        out = np.empty((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
        out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
        out[:, :, 3] = 255
        return _png_bytes(out, "RGBA", 512), alpha_mode, cutoff

    is_opaque_corpse_or_body = (blend_mode == 0) and (cutout_thresh <= 10)
    has_team_mask = (diff_chan_setting == 1) or (
        ("_diffuse" in diff_stem or "_diff" in diff_stem)
        and "geyser" not in diff_stem
        and "rocks_" not in diff_stem
        and "gasblob" not in diff_stem
        and "terranbuild" not in diff_stem
        and "zergbuildingbirth" not in diff_stem
        and "dronebuilding" not in diff_stem
        and float(raw_a.std()) > 0.02
    )

    if is_opaque_corpse_or_body:
        out_a = raw_a if has_team_mask else np.ones_like(raw_a)
        alpha_mode, cutoff = "OPAQUE", None
    else:
        if "splat_" in diff_stem:
            out_a = raw_a
        elif alpha_mask_path is not None and alpha_mask_path.exists():
            am_img = Image.open(alpha_mask_path).convert("RGBA").resize(
                (rgb.shape[1], rgb.shape[0]), Image.Resampling.BILINEAR
            )
            am = np.array(am_img, dtype=np.float32) / 255.0
            out_a = am[:, :, 3] if alpha_chan_setting == 2 else np.max(am[:, :, :3], axis=2)
            if diff_stem == "green" and "tronsquare" in alpha_mask_path.stem.lower():
                out_a = np.clip(out_a * 0.72 + 0.36, 0.36, 1.0)
        elif blend_mode in (2, 3):
            out_a = np.clip(np.max(rgb, axis=2), 0.0, 1.0)
        else:
            out_a = raw_a

        if "geysersteam" in diff_stem:
            base_wisp = out_a if (alpha_mask_path is not None and alpha_mask_path.exists()) else np.max(rgb, axis=2)
            out_a = np.clip(raw_a * base_wisp * 0.44, 0.0, 0.42)
            alpha_mode, cutoff = "BLEND", None
        elif cutout_thresh > 0 and blend_mode == 0:
            alpha_mode, cutoff = "MASK", round(max(0.05, min(0.95, cutout_thresh / 255.0)), 4)
        else:
            alpha_mode, cutoff = "BLEND", None

    out = np.empty((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.rint(out_a * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(out, "RGBA", 512), alpha_mode, cutoff


def _custom_normal_png(norm_path: Path) -> bytes:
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


def _custom_mr_png(spec_path: Path) -> bytes:
    rgba = np.array(_resize_max(Image.open(spec_path).convert("RGBA"), 256), dtype=np.float32) / 255.0
    spec_lum = np.mean(rgba[:, :, :3], axis=2)
    rough = np.clip(0.88 - spec_lum * 0.62, 0.20, 0.92)
    metal = np.clip(spec_lum * 0.40, 0.0, 0.45)
    out = np.empty((rgba.shape[0], rgba.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = 255
    out[:, :, 1] = np.clip(np.rint(rough * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(np.rint(metal * 255.0), 0, 255).astype(np.uint8)
    return _png_bytes(out, "RGB", 256)


def _custom_emissive_png(emis_path: Path) -> bytes:
    rgb = np.array(_resize_max(Image.open(emis_path).convert("RGB"), 256), dtype=np.uint8)
    return _png_bytes(rgb, "RGB", 256)


def trim_glb_animations_to_m3(glb_path: Path, m3_path: Path) -> int:
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen])
    anims = g.get("animations")
    if not anims:
        return 0
    model = m3.loadModel(str(m3_path))
    if len(model.sequences) != len(model.sequenceTransformationGroups):
        return 0

    seq_durations: dict[str, float] = {}
    used_names: set[str] = set()
    for seq_idx, seq in enumerate(model.sequences):
        start_ms = float(seq.animStartInMS)
        end_ms = float(seq.animEndInMS)
        if end_ms <= start_ms:
            continue
        raw_cname = (seq.name or f"Anim_{seq_idx}").strip()
        cname = raw_cname
        csuf = 1
        while cname in used_names:
            cname = f"{raw_cname}_{csuf}"
            csuf += 1
        used_names.add(cname)
        seq_durations[cname] = (end_ms - start_ms) / 1000.0

    bin_chunk = bytearray(raw[20 + jlen + 8 :])
    accessors = g["accessors"]
    buffer_views = g["bufferViews"]

    def read_acc(idx: int) -> np.ndarray:
        a = accessors[idx]
        bv = buffer_views[a["bufferView"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        cnt = a["count"]
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        arr = np.frombuffer(bin_chunk, dtype=np.float32, count=cnt * width, offset=off).copy()
        return arr.reshape((cnt, width)) if width > 1 else arr

    def append_acc(arr: np.ndarray, acc_type: str, with_minmax: bool = False) -> int:
        arr = np.ascontiguousarray(arr, dtype=np.float32)
        pad = (4 - (len(bin_chunk) % 4)) % 4
        if pad:
            bin_chunk.extend(b"\x00" * pad)
        offset = len(bin_chunk)
        data = arr.tobytes()
        bin_chunk.extend(data)
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data)})
        acc: dict[str, Any] = {
            "bufferView": bv_idx,
            "componentType": 5126,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if with_minmax:
            acc["min"] = [float(np.min(arr))]
            acc["max"] = [float(np.max(arr))]
        acc_idx = len(accessors)
        accessors.append(acc)
        return acc_idx

    trimmed = 0
    for anim in anims:
        dur = seq_durations.get(anim["name"])
        if dur is None or dur <= 0:
            continue
        sampler_paths = {ch["sampler"]: ch["target"]["path"] for ch in anim.get("channels", [])}
        for s_idx, s in enumerate(anim.get("samplers", [])):
            times = read_acc(s["input"])
            if times.shape[0] == 0 or float(times[-1]) <= dur + 1e-3:
                continue
            vals = read_acc(s["output"])
            out_type = accessors[s["output"]]["type"]
            is_quat = sampler_paths.get(s_idx) == "rotation"

            keep = times < dur - 1e-5
            kept_t = times[keep]
            kept_v = vals[keep]
            idx_after = int(np.searchsorted(times, dur))
            if idx_after == 0:
                end_v = vals[0].copy()
            elif idx_after >= len(times):
                end_v = vals[-1].copy()
            else:
                t0, t1 = float(times[idx_after - 1]), float(times[idx_after])
                v0, v1 = vals[idx_after - 1].astype(np.float64), vals[idx_after].astype(np.float64)
                alpha = 0.0 if t1 <= t0 else (dur - t0) / (t1 - t0)
                if is_quat:
                    if float(np.dot(v0, v1)) < 0.0:
                        v1 = -v1
                    q = (1.0 - alpha) * v0 + alpha * v1
                    n = float(np.linalg.norm(q))
                    end_v = (q / n if n > 1e-9 else np.array([0.0, 0.0, 0.0, 1.0])).astype(np.float32)
                else:
                    end_v = ((1.0 - alpha) * v0 + alpha * v1).astype(np.float32)

            if len(kept_t) == 0:
                new_t = np.array([0.0, dur], dtype=np.float32)
                new_v = np.stack([vals[0], end_v], axis=0)
            else:
                new_t = np.concatenate([kept_t, np.array([dur], dtype=np.float32)])
                new_v = np.concatenate([kept_v, end_v[None, ...]], axis=0)

            s["input"] = append_acc(new_t, "SCALAR", with_minmax=True)
            s["output"] = append_acc(new_v, out_type, with_minmax=False)
            trimmed += 1

    if trimmed == 0:
        return 0
    pad = (4 - (len(bin_chunk) % 4)) % 4
    if pad:
        bin_chunk.extend(b"\x00" * pad)
    g["buffers"][0]["byteLength"] = len(bin_chunk)
    json_bytes = json.dumps(g, separators=(",", ":")).encode("utf-8")
    jpad = (4 - (len(json_bytes) % 4)) % 4
    if jpad:
        json_bytes += b" " * jpad
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunk)
    out = bytearray()
    out.extend(struct.pack("<4sII", b"glTF", 2, total_len))
    out.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack("<II", len(bin_chunk), 0x004E4942))
    out.extend(bin_chunk)
    glb_path.write_bytes(bytes(out))
    return trimmed


def glb_summary(glb_path: Path) -> dict[str, Any]:
    raw = glb_path.read_bytes()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen])
    anims = [a["name"] for a in g.get("animations", [])]
    min_y = 0.0
    max_y = 0.9
    for mesh in g.get("meshes", []):
        for prim in mesh.get("primitives", []):
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is not None:
                acc = g["accessors"][pos_idx]
                if "min" in acc and "max" in acc:
                    min_y = min(min_y, float(acc["min"][1]))
                    max_y = max(max_y, float(acc["max"][1]))
    return {
        "minY": round(min_y, 3),
        "maxY": round(max_y, 3),
        "animations": anims,
    }


def extract_casc_file(casc_path: str, tmp_dir: Path) -> Path:
    dst = tmp_dir / casc_path
    if dst.exists():
        return dst
    subprocess.run(
        [str(CASC_TOOL), "extract", str(CASC_DIR), casc_path, str(tmp_dir)],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    return dst


def save_resized_png(src: Path, dst: Path, max_side: int) -> None:
    if dst.exists() and dst.stat().st_size > 80:
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    img = _resize_max(Image.open(src).convert("RGBA"), max_side)
    img.save(dst, format="PNG", compress_level=6)


def transcode_audio_mp3(src: Path, dst: Path, volume_db: float = -4.0, pitch_rate: float = 1.0) -> None:
    if dst.exists() and dst.stat().st_size > 80:
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    af_filters = [f"volume={volume_db}dB"]
    if abs(pitch_rate - 1.0) > 0.01:
        af_filters.insert(0, f"asetrate=44100*{pitch_rate:.4f},aresample=44100")
    subprocess.run(
        [
            "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
            "-i", str(src),
            "-af", ",".join(af_filters),
            "-ac", "1", "-ar", "44100",
            "-c:a", "libmp3lame", "-b:a", "48k",
            str(dst),
        ],
        check=True,
    )


def _extract_m3_mask_channel(arr: np.ndarray, chan_setting: int) -> np.ndarray:
    a = arr[:, :, 3]
    if chan_setting == 2:
        return a if float(a.std()) > 0.005 else np.max(arr[:, :, :3], axis=2)
    if chan_setting == 3:
        return arr[:, :, 0]
    if chan_setting == 4:
        return arr[:, :, 1]
    if chan_setting == 5:
        return arr[:, :, 2]
    return a if float(a.std()) > 0.01 else np.max(arr[:, :, :3], axis=2)


def convert_vfx_dds_to_png(
    src_dds: Path,
    dst_png: Path,
    additive_luma_alpha: bool,
    max_side: int = 256,
    mask_specs: list[tuple[Path, int]] | None = None,
) -> None:
    dst_png.parent.mkdir(parents=True, exist_ok=True)
    im = _resize_max(Image.open(src_dds).convert("RGBA"), max_side)
    arr = np.array(im, dtype=np.float32) / 255.0
    rgb = arr[:, :, :3]
    a = arr[:, :, 3]
    if additive_luma_alpha:
        luma = np.max(rgb, axis=2)
        out_a = np.clip(luma * 1.15, 0.0, 1.0) if float(a.min()) > 0.95 else np.clip(a * luma * 1.15, 0.0, 1.0)
    else:
        out_a = a if float(a.std()) > 0.01 else np.clip(np.max(rgb, axis=2), 0.0, 1.0)

    # Bake M3 alphaMaskLayer / alphaMask2Layer silhouette masks onto tileable noise/splat sheets
    # whose raw borders are non-transparent (e.g. SmokeWetAlpha + SmokeWetSilhouetteAlpha, bloodTerranTile + gen_splat3).
    if mask_specs:
        border_max = max(
            float(out_a[0, :].mean()),
            float(out_a[-1, :].mean()),
            float(out_a[:, 0].mean()),
            float(out_a[:, -1].mean()),
            float(out_a[0, 0]),
            float(out_a[0, -1]),
            float(out_a[-1, 0]),
            float(out_a[-1, -1]),
        )
        if border_max > 0.04:
            h_px, w_px = out_a.shape
            for m_path, m_chan in mask_specs:
                if m_path.exists():
                    m_im = Image.open(m_path).convert("RGBA").resize((w_px, h_px), Image.Resampling.BILINEAR)
                    m_arr = np.array(m_im, dtype=np.float32) / 255.0
                    out_a = np.clip(out_a * _extract_m3_mask_channel(m_arr, m_chan), 0.0, 1.0)

    out = np.empty((arr.shape[0], arr.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.rint(out_a * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(out, mode="RGBA").save(dst_png, format="PNG", compress_level=6)


def m3_scalar(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    if hasattr(val, "initValue"):
        val = val.initValue
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def _m3_rgba(col_ref: Any, default_a: int = 255) -> list[int]:
    iv = getattr(col_ref, "initValue", col_ref)
    if iv is None:
        return [255, 255, 255, default_a]
    r = int(max(0, min(255, getattr(iv, "red", 255))))
    g = int(max(0, min(255, getattr(iv, "green", 255))))
    b = int(max(0, min(255, getattr(iv, "blue", 255))))
    a = int(max(0, min(255, getattr(iv, "alpha", default_a))))
    # Some SC2 M3 emitters store RGB=0 in initialColor1 when animated via STC; keep visible white tint fallback
    if r == 0 and g == 0 and b == 0:
        return [255, 255, 255, a if a > 0 else default_a]
    return [r, g, b, a]


def _m3_vec3(vec_ref: Any, default_xyz: tuple[float, float, float] = (0.22, 0.30, 0.12)) -> list[float]:
    iv = getattr(vec_ref, "initValue", vec_ref)
    if iv is None or not hasattr(iv, "x"):
        return [round(x, 3) for x in default_xyz]
    sx = max(0.02, float(getattr(iv, "x", default_xyz[0])))
    sy = max(0.02, float(getattr(iv, "y", sx)))
    sz = max(0.01, float(getattr(iv, "z", sy * 0.5)))
    return [round(sx, 3), round(sy, 3), round(sz, 3)]


def parse_m3_particle_emitters(
    m3_file: Path,
    discovered_dds: dict[str, tuple[str, bool, int]] | None = None,
    mask_registry: dict[str, list[tuple[str, int]]] | None = None,
) -> list[dict[str, Any]]:
    model = m3.loadModel(str(m3_file))
    mats = getattr(model, "standardMaterials", []) or []
    mrefs = getattr(model, "materialReferences", []) or []
    out: list[dict[str, Any]] = []

    for ps in getattr(model, "particles", []) or []:
        mref_idx = int(m3_scalar(getattr(ps, "materialReferenceIndex", 0), 0))
        if mref_idx >= len(mrefs) or mrefs[mref_idx].materialType != 1:
            continue
        mat_idx = int(mrefs[mref_idx].materialIndex)
        smat = mats[mat_idx] if mat_idx < len(mats) else None
        if smat is None:
            continue
        blend_mode = int(m3_scalar(getattr(smat, "blendMode", 0), 0))
        diff_list = getattr(smat, "diffuseLayer", None)
        emis_list = getattr(smat, "emissiveLayer", None)
        am1_list = getattr(smat, "alphaMaskLayer", None)
        am2_list = getattr(smat, "alphaMask2Layer", None)
        diff_l = diff_list[0] if (diff_list and getattr(diff_list[0], "imagePath", "")) else None
        emis_l = emis_list[0] if (emis_list and getattr(emis_list[0], "imagePath", "")) else None
        am1_l = am1_list[0] if (am1_list and getattr(am1_list[0], "imagePath", "")) else None
        am2_l = am2_list[0] if (am2_list and getattr(am2_list[0], "imagePath", "")) else None
        primary_l = diff_l or emis_l
        if primary_l is None:
            continue
        tex_path = str(primary_l.imagePath)
        tex_stem = Path(tex_path.replace("\\", "/")).stem.lower()

        # SC2 M3 ONLY enables sub-cell flipbook UV slicing when layer uvSource == 6 (AnimatedParticleUV);
        # uvSource == 0 maps full [0..1] across the single sprite even if stale cols/rows remain in PAR_.
        uses_flipbook_uv = (
            int(getattr(primary_l, "uvSource", 0) or 0) == 6
            or (emis_l is not None and int(getattr(emis_l, "uvSource", 0) or 0) == 6)
            or (am1_l is not None and int(getattr(am1_l, "uvSource", 0) or 0) == 6)
        )
        cols = max(1, int(m3_scalar(getattr(ps, "numberOfColumns", 1), 1))) if uses_flipbook_uv else 1
        rows = max(1, int(m3_scalar(getattr(ps, "numberOfRows", 1), 1))) if uses_flipbook_uv else 1
        is_add = blend_mode in (2, 3)
        fire_smoke = (blend_mode in (0, 1)) and (diff_l is not None) and (emis_l is not None)

        if discovered_dds is not None:
            max_side = 256 if (cols >= 4 or rows >= 4) else 128
            prev = discovered_dds.get(tex_stem)
            if prev is None or max_side > prev[2]:
                discovered_dds[tex_stem] = (tex_path, is_add, max_side)

        if mask_registry is not None and tex_stem not in mask_registry:
            mspecs: list[tuple[str, int]] = []
            for ml in (am1_l, am2_l):
                if ml is None:
                    continue
                mp = str(ml.imagePath)
                mstem = Path(mp.replace("\\", "/")).stem.lower()
                muv = int(getattr(ml, "uvSource", 0) or 0)
                mchan = int(getattr(ml, "colorChannelSetting", 2) or 2)
                if muv in (0, 6) and (mstem != tex_stem or mchan in (3, 4, 5)):
                    mspecs.append((mp, mchan))
            if mspecs:
                mask_registry[tex_stem] = mspecs

        sizes = _m3_vec3(getattr(ps, "particleSizes1", None))
        c_start = _m3_rgba(getattr(ps, "initialColor1", None), 240)
        c_mid = _m3_rgba(getattr(ps, "middleColor1", None), 220)
        c_end = _m3_rgba(getattr(ps, "finalColor1", None), 0)
        z_acc = m3_scalar(getattr(ps, "zAcceleration", 0.0), 0.0)
        rec: dict[str, Any] = {
            "kind": "par",
            "texture": tex_stem,
            "additive": is_add,
            "cols": cols,
            "rows": rows,
            "speedMin": round(m3_scalar(getattr(ps, "emissionSpeed1", 1.0), 0.6), 3),
            "speedMax": round(max(0.2, m3_scalar(getattr(ps, "emissionSpeed2", 2.0), 1.4)), 3),
            "lifeMin": round(max(0.08, min(3.5, m3_scalar(getattr(ps, "lifespan1", 0.22), 0.18))), 3),
            "lifeMax": round(max(0.12, min(4.0, m3_scalar(getattr(ps, "lifespan2", 0.38), 0.30))), 3),
            "sizes": sizes,
            "colorStart": c_start,
            "colorMid": c_mid,
            "colorEnd": c_end,
            "gravity": round(-z_acc, 3),
            "maxParticles": int(max(3, min(48, m3_scalar(getattr(ps, "maxParticles", 12), 12)))),
        }
        if fire_smoke:
            rec["fireSmoke"] = True
        out.append(rec)

    for rib in getattr(model, "ribbons", []) or []:
        mref_idx = int(m3_scalar(getattr(rib, "materialReferenceIndex", 0), 0))
        mat_idx = int(mrefs[mref_idx].materialIndex) if mref_idx < len(mrefs) else 0
        smat = mats[mat_idx] if mat_idx < len(mats) else None
        tex_path = ""
        blend_mode = 2
        if smat is not None:
            blend_mode = int(m3_scalar(getattr(smat, "blendMode", 2), 2))
            for lyr_name in ("diffuseLayer", "emissiveLayer"):
                lyr = getattr(smat, lyr_name, None)
                if lyr and getattr(lyr[0], "imagePath", ""):
                    tex_path = str(lyr[0].imagePath)
                    break
        if not tex_path:
            continue
        tex_stem = Path(tex_path.replace("\\", "/")).stem.lower()
        is_add = blend_mode in (2, 3)
        if discovered_dds is not None and tex_stem not in discovered_dds:
            discovered_dds[tex_stem] = (tex_path, is_add, 256)
        r_sizes = _m3_vec3(getattr(rib, "size", None), (0.18, 0.18, 0.12))
        out.append({
            "kind": "rib",
            "texture": tex_stem,
            "additive": is_add,
            "cols": 1,
            "rows": 1,
            "width": r_sizes[1],
            "colorStart": _m3_rgba(getattr(rib, "baseColoring", None), 255),
        })
    return out


def build_casc_lookup() -> tuple[dict[tuple[str, str], tuple[int, str]], list[str]]:
    raw_lines = subprocess.check_output(
        [str(CASC_TOOL), "list", str(CASC_DIR)],
        text=True,
    ).splitlines()
    casc_paths = [ln.strip().split()[-1] for ln in raw_lines if ln.strip()]
    mod_rank = {
        "mods/void.sc2mod": 5,
        "mods/swarm.sc2mod": 4,
        "mods/liberty.sc2mod": 3,
        "campaigns/liberty.sc2campaign": 2,
        "mods/core.sc2mod": 1,
    }
    by_rel: dict[tuple[str, str], tuple[int, str]] = {}
    for cp in casc_paths:
        low = cp.lower()
        if "/teen.sc2assets/" in low:
            continue
        for marker in ("/base.sc2assets/", "/zhtw.sc2assets/", "/enus.sc2assets/"):
            if marker in low:
                mod_prefix = cp[: low.index(marker)]
                rel = low[low.index(marker) + len(marker) :]
                rank = max((r for m, r in mod_rank.items() if mod_prefix.lower().startswith(m)), default=0)
                key = (marker.strip("/"), rel)
                if key not in by_rel or rank > by_rel[key][0]:
                    by_rel[key] = (rank, cp)
    return by_rel, casc_paths


def load_compiled_gamedata() -> dict[str, Any]:
    text = GAMEDATA_TS_PATH.read_text(encoding="utf-8")
    m = re.search(
        r"export const SC2_GAMEDATA: Sc2CompiledCatalog = (\{.*\})\n\nconst ENGINE_KIND_TO_UNIT_ID",
        text,
        re.S,
    )
    if not m:
        raise RuntimeError("Could not parse SC2_GAMEDATA from sc2-gamedata.generated.ts")
    return json.loads(m.group(1))


EXTRA_3RACE_ABILITY_UPGRADE_ICONS: dict[str, str] = {
    # Zerg upgrades & abilities
    "zerg_melee_1": "btn-upgrade-zerg-meleeattacks-level1.png",
    "zerg_melee_2": "btn-upgrade-zerg-meleeattacks-level2.png",
    "zerg_melee_3": "btn-upgrade-zerg-meleeattacks-level3.png",
    "zerg_missile_1": "btn-upgrade-zerg-missileattacks-level1.png",
    "zerg_missile_2": "btn-upgrade-zerg-missileattacks-level2.png",
    "zerg_missile_3": "btn-upgrade-zerg-missileattacks-level3.png",
    "zerg_carapace_1": "btn-upgrade-zerg-groundcarapace-level1.png",
    "zerg_carapace_2": "btn-upgrade-zerg-groundcarapace-level2.png",
    "zerg_carapace_3": "btn-upgrade-zerg-groundcarapace-level3.png",
    "zerg_flyer_attack_1": "btn-upgrade-zerg-airattacks-level1.png",
    "zerg_flyer_attack_2": "btn-upgrade-zerg-airattacks-level2.png",
    "zerg_flyer_attack_3": "btn-upgrade-zerg-airattacks-level3.png",
    "zerg_flyer_carapace_1": "btn-upgrade-zerg-flyercarapace-level1.png",
    "zerg_flyer_carapace_2": "btn-upgrade-zerg-flyercarapace-level2.png",
    "zerg_flyer_carapace_3": "btn-upgrade-zerg-flyercarapace-level3.png",
    "metabolic_boost": "btn-upgrade-zerg-metabolicboost.png",
    "adrenal_glands": "btn-upgrade-zerg-adrenalglands.png",
    "centrifugal_hooks": "btn-upgrade-zerg-centrifugalhooks.png",
    "glial_reconstitution": "btn-upgrade-zerg-glialreconstitution.png",
    "grooved_spines": "btn-upgrade-zerg-groovedspines.png",
    "muscular_augments": "btn-upgrade-zerg-muscularaugments.png",
    "chitinous_plating": "btn-upgrade-zerg-chitinousplating.png",
    "pneumatized_carapace": "btn-upgrade-zerg-pneumatizedcarapace.png",
    "spawn_larva": "btn-unit-zerg-larva.png",
    "transfusion": "btn-ability-zerg-transfusion-color.png",
    "build_creep_tumor": "btn-building-zerg-creeptumor.png",
    "corrosive_bile": "btn-ability-zerg-corrosivebile.png",
    "fungal_growth": "btn-ability-zerg-fungalgrowth-color.png",
    "burrow": "btn-ability-zerg-burrow-color.png",
    "unburrow": "btn-ability-zerg-upburrow-color.png",
    "spawn_locusts": "btn-unit-zerg-locust.png",
    "blinding_cloud": "btn-ability-zerg-blindingcloud.png",
    "abduct": "btn-ability-zerg-abduct.png",
    # Protoss upgrades & abilities
    "protoss_ground_weapons_1": "btn-upgrade-protoss-groundweaponslevel1.png",
    "protoss_ground_weapons_2": "btn-upgrade-protoss-groundweaponslevel2.png",
    "protoss_ground_weapons_3": "btn-upgrade-protoss-groundweaponslevel3.png",
    "protoss_ground_armor_1": "btn-upgrade-protoss-groundarmorlevel1.png",
    "protoss_ground_armor_2": "btn-upgrade-protoss-groundarmorlevel2.png",
    "protoss_ground_armor_3": "btn-upgrade-protoss-groundarmorlevel3.png",
    "protoss_shields_1": "btn-upgrade-protoss-shieldslevel1.png",
    "protoss_shields_2": "btn-upgrade-protoss-shieldslevel2.png",
    "protoss_shields_3": "btn-upgrade-protoss-shieldslevel3.png",
    "protoss_air_weapons_1": "btn-upgrade-protoss-airweaponslevel1.png",
    "protoss_air_weapons_2": "btn-upgrade-protoss-airweaponslevel2.png",
    "protoss_air_weapons_3": "btn-upgrade-protoss-airweaponslevel3.png",
    "protoss_air_armor_1": "btn-upgrade-protoss-airarmorlevel1.png",
    "protoss_air_armor_2": "btn-upgrade-protoss-airarmorlevel2.png",
    "protoss_air_armor_3": "btn-upgrade-protoss-airarmorlevel3.png",
    "warpgate_research": "btn-upgrade-protoss-warpgate.png",
    "charge": "btn-ability-protoss-charge-color.png",
    "blink_tech": "btn-ability-protoss-blink-color.png",
    "resonating_glaives": "btn-upgrade-protoss-resonatingglaives.png",
    "extended_thermal_lance": "btn-upgrade-protoss-extendedthermallance.png",
    "psi_storm_tech": "btn-ability-protoss-psistorm-color.png",
    "blink": "btn-ability-protoss-blink-color.png",
    "psi_storm": "btn-ability-protoss-psistorm-color.png",
    "feedback": "btn-ability-protoss-feedback-color.png",
    "chrono_boost": "btn-ability-protoss-chronoboost.png",
    "archon_warp": "btn-unit-protoss-archon.png",
    "purification_nova": "btn-ability-protoss-purificationnova.png",
    "prismatic_alignment": "btn-ability-protoss-prismaticalignment.png",
    "guardian_shield": "btn-ability-protoss-guardianshield-color.png",
    "psionic_transfer": "btn-ability-protoss-psionictransfer.png",
    # Economy & construction commands + neutral resource icons
    "return_cargo": "btn-command-returncargo.png",
    "halt_build": "btn-command-stop.png",
    "mineral_field": "btn-doodad-minerals.png",
    "vespene_geyser": "btn-doodad-vespenegeyser.png",
}

EXTRA_RESOURCE_AND_BUILD_M3_JOBS: dict[str, str] = {
    "mineral_field": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/crystalslow/crystalslow_00.m3",
    "mineral_field_alt1": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/crystalslow/crystalslow_03.m3",
    "mineral_field_alt2": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/crystalslow/crystalslow_07.m3",
    "mineral_field_alt3": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/crystalslow/crystalslow_01.m3",
    "mineral_field_alt4": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/crystalslow/crystalslow_02.m3",
    "vespene_geyser": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/vespenegeyserlow/vespenegeyserlow.m3",
    "carry_mineral": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/crystal/crystal.m3",
    "carry_gas_terran": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/gascanister/gascanister.m3",
    "carry_gas_protoss": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/gascube/gascube.m3",
    "carry_gas_zerg": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/gasblob/gasblob.m3",
    "terran_build": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/terran/terranbuild/terranbuild.m3",
    "zerg_build": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/zerg/zergbuild/zergbuild.m3",
    "protoss_build": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/protossbuild/protossbuild.m3",
    # Dedicated 3D Transformation / Morph Models (Siege Tank, Viking, Hellion/Hellbat)
    "siege_tank_morph": "mods/liberty.sc2mod/base.sc2assets/assets/units/terran/siegetankmorph/siegetankmorph.m3",
    "viking_morph": "mods/liberty.sc2mod/base.sc2assets/assets/units/terran/vikingmorph/vikingmorph.m3",
    "hellion_morph": "mods/swarm.sc2mod/base.sc2assets/assets/units/terran/hellionex1morph/hellionex1morph.m3",
    # 3D Travelling Missiles & Muzzle Launches across Terran, Zerg & Protoss
    "missile_marauder": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/maraudermissile/maraudermissile.m3",
    "missile_banshee": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/bansheemissile/bansheemissile.m3",
    "missile_viking": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/vikingfightermissile/vikingfightermissile.m3",
    "missile_turret": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/missileturretmissile/missileturretmissile.m3",
    "missile_thor_aa": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/thorshouldermissile/thorshouldermissile.m3",
    "missile_cyclone": "mods/void.sc2mod/base.sc2assets/assets/effects/terran/cyclone_missile/cyclone_missile.m3",
    "missile_liberator": "mods/void.sc2mod/base.sc2assets/assets/effects/terran/liberator_missile/liberator_missile.m3",
    "missile_widow_mine": "mods/swarm.sc2mod/base.sc2assets/assets/effects/terran/warhoundhaywiremissile/warhoundhaywiremissile.m3",
    "missile_emp": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/empmissile/empmissile.m3",
    "missile_yamato": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/yamatomissile/yamatomissile.m3",
    "missile_hydralisk": "mods/liberty.sc2mod/base.sc2assets/assets/effects/zerg/hydraliskmissile/hydraliskmissile.m3",
    "missile_mutalisk": "mods/liberty.sc2mod/base.sc2assets/assets/effects/zerg/mutaliskmissile/mutaliskmissile.m3",
    "missile_corruptor": "mods/liberty.sc2mod/base.sc2assets/assets/effects/zerg/corruptormissile/corruptormissile.m3",
    "missile_ravager": "mods/void.sc2mod/base.sc2assets/assets/effects/zerg/ravager_missile/ravager_missile.m3",
    "missile_bile": "mods/void.sc2mod/base.sc2assets/assets/effects/zerg/ravager_artillery_missile/ravager_artillery_missile.m3",
    "missile_fungal": "mods/liberty.sc2mod/base.sc2assets/assets/effects/zerg/fungalgrowthmissile/fungalgrowthmissile.m3",
    "missile_locust": "mods/swarm.sc2mod/base.sc2assets/assets/effects/zerg/swarmhostspawnmissile/swarmhostspawnmissile.m3",
    "missile_adept": "mods/void.sc2mod/base.sc2assets/assets/effects/protoss/adept_missile/adept_missile.m3",
    "missile_tempest_air": "mods/swarm.sc2mod/base.sc2assets/assets/effects/protoss/tempestplasmamissile/tempestplasmamissile.m3",
    "missile_tempest_ground": "mods/swarm.sc2mod/base.sc2assets/assets/effects/protoss/tempestgroundmissile/tempestgroundmissile.m3",
    "tank_attack_launch": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/tankweaponlaunch/tankweaponlaunch.m3",
    "thor_arm_attack_launch": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/thorarmmissilelaunch/thorarmmissilelaunch.m3",
    "auto_turret_attack_launch": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/autoturretweaponlaunch/autoturretweaponlaunch.m3",
    "viking_assault_attack_launch": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/vikingassaultweaponlaunch/vikingassaultweaponlaunch.m3",
}


def main() -> None:
    m3_to_glb.build_base_color_png = _custom_base_color_png
    m3_to_glb.build_normal_png = _custom_normal_png
    m3_to_glb.build_metallic_roughness_png = _custom_mr_png
    m3_to_glb.build_emissive_png = _custom_emissive_png

    resolver = m3_to_glb.CascAssetResolver()
    for d in (MODEL_OUT, ICON_OUT, WF_OUT, VFX_OUT, SFX_OUT, VOICE_OUT, PACK_SRC_OUT):
        d.mkdir(parents=True, exist_ok=True)

    by_rel, casc_paths = build_casc_lookup()
    gamedata = load_compiled_gamedata()
    cat_raw = json.loads((SC2_PLACEHOLDER_DIR / "data/catalog.json").read_text(encoding="utf-8"))
    cat_units_list = list(cat_raw["units"].values()) if isinstance(cat_raw["units"], dict) else cat_raw["units"]
    cat_by_id = {u["id"]: u for u in cat_units_list if isinstance(u, dict) and "id" in u}

    def resolve_m3_single(rel_m3: str) -> str | None:
        norm = rel_m3.replace("\\", "/").lower()
        hit = by_rel.get(("base.sc2assets", norm))
        if hit:
            return hit[1]
        hit0 = by_rel.get(("base.sc2assets", f"{norm[:-3]}_00.m3"))
        return hit0[1] if hit0 else None

    def resolve_m3_variants(rel_m3: str, var_keys: list[str]) -> list[tuple[str, str]]:
        norm = rel_m3.replace("\\", "/").lower()
        out: list[tuple[str, str]] = []
        if len(var_keys) >= 2:
            stem = norm[:-3]
            for idx, vk in enumerate(var_keys):
                cand = f"{stem}_{idx:02d}.m3"
                hit = by_rel.get(("base.sc2assets", cand))
                if hit:
                    out.append((vk, hit[1]))
        else:
            single = resolve_m3_single(rel_m3)
            if single:
                out.append((var_keys[0], single))
        return out

    # 1. Collect ALL 3-Race Primary Unit/Structure M3s + ALL 3-Race Death M3s + Marine Launch M3
    # Map casc_m3 -> canonical glb_stem so shared morph models (Hatchery/Lair/Hive, Gateway/WarpGate, etc.) share one GLB!
    m3_jobs: dict[str, str] = {
        "marine_attack_launch": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/marineweaponlaunch/marineweaponlaunch.m3",
    }
    alias_to_glb_stem: dict[str, str] = {}
    casc_to_canonical_stem: dict[str, str] = {}

    for uid, u in gamedata["units"].items():
        ekind = str(u["engineKind"])
        mkey = ekind[4:] if ekind.startswith("sc2_") else ekind
        act = gamedata["actors"].get(uid, {})
        um3 = act.get("unitModelM3")
        if um3:
            casc_cp = resolve_m3_single(um3)
            if casc_cp:
                # Preserve existing Terran disk GLBs as-is
                if (MODEL_OUT / f"{mkey}.glb").exists():
                    m3_jobs[mkey] = casc_cp
                    alias_to_glb_stem[mkey] = mkey
                    casc_to_canonical_stem.setdefault(casc_cp, mkey)
                elif casc_cp in casc_to_canonical_stem:
                    canon = casc_to_canonical_stem[casc_cp]
                    alias_to_glb_stem[mkey] = canon
                else:
                    m3_jobs[mkey] = casc_cp
                    alias_to_glb_stem[mkey] = mkey
                    casc_to_canonical_stem[casc_cp] = mkey

        for dv in act.get("deaths", {}).values():
            dm3 = dv.get("modelM3")
            dkey = dv.get("modelKey")
            if not dm3 or not dkey:
                continue
            vks = dv.get("variationModelKeys") or [dkey]
            for vk, casc_cp in resolve_m3_variants(dm3, vks):
                if (MODEL_OUT / f"{vk}.glb").exists():
                    m3_jobs[vk] = casc_cp
                    alias_to_glb_stem[vk] = vk
                    casc_to_canonical_stem.setdefault(casc_cp, vk)
                elif casc_cp in casc_to_canonical_stem:
                    alias_to_glb_stem[vk] = casc_to_canonical_stem[casc_cp]
                else:
                    m3_jobs[vk] = casc_cp
                    alias_to_glb_stem[vk] = vk
                    casc_to_canonical_stem[casc_cp] = vk

    def resolve_any_m3(raw_path: str) -> str | None:
        low = raw_path.replace("\\", "/").lower()
        if "/base.sc2assets/" in low:
            low = low.split("/base.sc2assets/", 1)[1]
        return resolve_m3_single(low)

    for rkey, rcasc in EXTRA_RESOURCE_AND_BUILD_M3_JOBS.items():
        resolved_cp = resolve_any_m3(rcasc)
        if resolved_cp and rkey not in m3_jobs:
            m3_jobs[rkey] = resolved_cp
            alias_to_glb_stem[rkey] = rkey
            casc_to_canonical_stem[resolved_cp] = rkey
        else:
            print(f"  [Warn] Missing M3 in CASC: {rkey} -> {rcasc}")

    parsed_vfx_emitters: dict[str, list[dict[str, Any]]] = {}
    new_manifest_entries: dict[str, dict[str, Any]] = {}

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        m3_to_glb.CACHE_DIR = tmp / "m3_cache"
        converted_glb = 0
        cached_glb = 0

        for stem, casc_m3 in sorted(m3_jobs.items()):
            glb_dst = MODEL_OUT / f"{stem}.glb"
            if glb_dst.exists() and glb_dst.stat().st_size > 100:
                cached_glb += 1
            else:
                local_m3 = extract_casc_file(casc_m3, tmp)
                try:
                    m3_to_glb.convert_m3_file_to_glb(
                        m3_path=local_m3,
                        model_label=stem,
                        out_glb_path=glb_dst,
                        resolver=resolver,
                        team_color_rgb=None,
                        exposure=(
                            1.25 if stem == "marine_attack_launch"
                            else 1.48 if (stem.startswith("mineral_field") or stem == "carry_mineral")
                            else 1.85
                        ),
                        include_animations=True,
                        skip_vfx=False,
                    )
                    trim_glb_animations_to_m3(glb_dst, local_m3)
                    converted_glb += 1
                except RuntimeError as exc:
                    if "has no mesh vertices" in str(exc):
                        if glb_dst.exists():
                            glb_dst.unlink()
                        print(f"  [Skip particle-only M3] {stem} ({local_m3.name}): {exc}")
                        continue
                    raise
            if stem in ("marine_attack_launch", "marine_death_fire", "marine_death_acid", "marine_death_eviscerate"):
                local_m3 = extract_casc_file(casc_m3, tmp)
                parsed_vfx_emitters[stem] = parse_m3_particle_emitters(local_m3)

        # Register all canonical stems + morph aliases in SC2_MODEL_PACKS & lazy pack modules
        alias_to_glb_stem["marine_attack_launch"] = "marine_attack_launch"
        for mkey, glb_stem in sorted(alias_to_glb_stem.items()):
            glb_file = MODEL_OUT / f"{glb_stem}.glb"
            if not glb_file.exists():
                continue
            info = glb_summary(glb_file)
            info["pack"] = f"presentation/sc2/packs/model-{mkey}.js"
            new_manifest_entries[mkey] = info
            pack_ts = PACK_SRC_OUT / f"model-{mkey}.ts"
            pack_code = (
                f"// PLACEHOLDER_SC2: Lazy 3D GLB pack for {mkey}\n"
                f"import bytes from '../../../../assets/placeholder-sc2/terran/models/{glb_stem}.glb'\n"
                f"export default bytes\n"
            )
            if not pack_ts.exists() or pack_ts.read_text(encoding="utf-8") != pack_code:
                pack_ts.write_text(pack_code, encoding="utf-8")

        print(
            f"[3-Race GLB] Unique GLBs={len(m3_jobs)} (converted={converted_glb}, cached={cached_glb}), "
            f"manifest keys={len(new_manifest_entries)}"
        )

        # 2. Universal SC2 M3 PAR_/RIB_ VFX Emitter Parser + Flipbook DDS Sprite Sheet Pack
        discovered_dds: dict[str, tuple[str, bool, int]] = {}
        mask_registry: dict[str, list[tuple[str, int]]] = {}
        vfx_m3_registry: dict[str, str] = {
            "marine_attack_launch": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/marineweaponlaunch/marineweaponlaunch.m3",
            "marine_death_fire": "mods/liberty.sc2mod/base.sc2assets/assets/units/terran/marinedeathfire/marinedeathfire.m3",
            "marine_death_acid": "mods/liberty.sc2mod/base.sc2assets/assets/units/terran/marinedeathacid/marinedeathacid.m3",
            "marine_death_eviscerate": "mods/swarm.sc2mod/base.sc2assets/assets/units/terran/marinedeatheviscerate/marinedeatheviscerate_00.m3",
            "marine_attack_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/marineweaponimpact/marineweaponimpact.m3",
            "blood_target_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/other/bloodtargetimpact/bloodtargetimpact.m3",
            "stimpack_start_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/stimpackstartimpact/stimpackstartimpact.m3",
            "stimpack_end_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/stimpackendimpact/stimpackendimpact.m3",
            # Economy: SCV/MULE/Probe/Drone mining & Vespene Geyser / Refinery / Extractor / Assimilator chimney smoke
            "scv_work": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/scvworkattachment/scvworkattachment.m3",
            "probe_beam": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/probebeam/probebeam.m3",
            "probe_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/probeimpact/probeimpact.m3",
            "vespene_geyser_smoke": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/vespenegeyserlow/vespenegeyserlow.m3",
            "refinery_smoke": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/terran/refinery/refinery.m3",
            "extractor_smoke": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/zerg/extractor/extractor.m3",
            "assimilator_smoke": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/assimilator/assimilator.m3",
            # Beams, Energy Bolts & Active Abilities across Terran, Zerg & Protoss
            "hellion_beam": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/hellionbeam/hellionbeam.m3",
            "hellion_beam_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/hellionbeamimpact/hellionbeamimpact.m3",
            "hellion_blue_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/hellionbeamupgradeimpact/hellionbeamupgradeimpact.m3",
            "emp_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/empimpact/empimpact.m3",
            "yamato_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/yamatomissileimpact/yamatomissileimpact.m3",
            "bc_laser_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/battlecruisermissile/battlecruisermissile.m3",
            "stalker_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/stalkermissile/stalkermissile.m3",
            "photon_cannon_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/phasecannonmissile/phasecannonmissile.m3",
            "phoenix_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/phoenixmissile/phoenixmissile.m3",
            "voidray_beam": "mods/swarm.sc2mod/base.sc2assets/assets/effects/protoss/voidraycenterbeam/voidraycenterbeam.m3",
            "colossus_beam": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/colossusbeam/colossusbeam.m3",
            "colossus_beam_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/colossusbeamimpact/colossusbeamimpact.m3",
            "archon_beam": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/archonbeam/archonbeam.m3",
            "psistorm": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/psistorm/psistorm.m3",
            "psistorm_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/psistormimpact/psistormimpact.m3",
            "blink_in": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/blinkin/blinkin.m3",
            "blink_out": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/blinkout/blinkout.m3",
            "purification_nova_impact": "mods/void.sc2mod/base.sc2assets/assets/effects/protoss/disruptor_purificationnova_impact/disruptor_purificationnova_impact.m3",
            "roach_acid_bolt": "mods/swarm.sc2mod/base.sc2assets/assets/effects/zerg/roachmissileex1/roachmissileex1.m3",
            "spore_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/zerg/sporecolonymissile/sporecolonymissile.m3",
            "corrosive_bile_impact": "mods/swarm.sc2mod/base.sc2assets/assets/effects/zerg/corrosivebileimpact/corrosivebileimpact.m3",
            "fungal_growth_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/zerg/fungalgrowthmissileimpact/fungalgrowthmissileimpact.m3",
            # 3-Race Building Collapse & Under-Construction Destruction M3 PAR_ Emitter Groups
            "bdeath_terran_hq": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/terran/commandcenterdeathex1/commandcenterdeathex1.m3",
            "bdeath_terran_med": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/terran/barracksdeathex1/barracksdeathex1.m3",
            "bdeath_terran_uc_lg": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/terran/terranlargebuildingdeathex1/terranlargebuildingdeathex1.m3",
            "bdeath_terran_uc_sm": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/terran/terranbuildingdeathex1/terranbuildingdeathex1.m3",
            "bdeath_protoss_hq": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/nexusdeathex1/nexusdeathex1.m3",
            "bdeath_protoss_med": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/gatewaydeath/gatewaydeath.m3",
            "bdeath_protoss_uc": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/warpindeath/warpindeath.m3",
            "bdeath_zerg_hq": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/zerg/hatcherydeathex1/hatcherydeathex1.m3",
            "bdeath_zerg_med": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/zerg/spawningpooldeathex1/spawningpooldeathex1.m3",
            "bdeath_zerg_uc_lg": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/zerg/zerglargebuildingdeathex1/zerglargebuildingdeathex1.m3",
            "bdeath_zerg_uc_sm": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/zerg/zergbuildingdeathex1/zergbuildingdeathex1.m3",
        }

        # Automatically enroll ALL 60 compiled CActorAction launchModelM3 & impactModelM3 entries!
        for wid, aact in gamedata["attackActors"].items():
            lm3 = aact.get("launchModelM3")
            if lm3:
                cp = resolve_m3_single(lm3)
                if cp:
                    lkey = aact.get("launchModelKey") or f"launch:{wid}"
                    vfx_m3_registry[lkey] = cp
                    vfx_m3_registry[f"launch:{wid}"] = cp
            im3 = aact.get("impactModelM3")
            if im3:
                cp = resolve_m3_single(im3)
                if cp:
                    ikey = aact.get("impactModelKey") or f"impact:{wid}"
                    vfx_m3_registry[ikey] = cp
                    vfx_m3_registry[f"impact:{wid}"] = cp

        # Enroll Mechanical non-structure unit death M3s (`udeath:<engineKind>`, e.g. Siege Tank, Thor, Cyclone, Stalker, Colossus)
        for uid, u in gamedata["units"].items():
            attrs = u.get("attributes", [])
            if "Mechanical" in attrs and "Structure" not in attrs:
                ek = str(u["engineKind"])
                dn = gamedata["actors"].get(uid, {}).get("deaths", {}).get("Normal")
                if dn and dn.get("modelM3"):
                    cp = resolve_m3_single(dn["modelM3"])
                    if cp:
                        vfx_m3_registry[f"udeath:{ek}"] = cp

        parsed_by_casc: dict[str, list[dict[str, Any]]] = {}
        for pkey, raw_pm3 in sorted(vfx_m3_registry.items()):
            pm3 = resolve_any_m3(raw_pm3)
            if not pm3:
                continue
            if pm3 not in parsed_by_casc:
                local_pm3 = extract_casc_file(pm3, tmp)
                parsed_by_casc[pm3] = parse_m3_particle_emitters(local_pm3, discovered_dds, mask_registry)
            if parsed_by_casc[pm3]:
                parsed_vfx_emitters[pkey] = parsed_by_casc[pm3]

        vfx_dds_targets: dict[str, tuple[str, bool, int]] = {
            "fireball_1hot": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/fireball_1hot.dds", True, 128),
            "flame3_r1": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/flame3_r1.dds", True, 256),
            "glow_yellow1": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/glow_yellow1.dds", True, 128),
            "sparks4": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/sparks4.dds", True, 256),
            "smokelit": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/smokelit.dds", False, 128),
            "bloodsquirtrandom_r1": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/bloodsquirtrandom_r1.dds", False, 256),
            "goosplat_3": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/goosplat_3.dds", False, 128),
            "stimboltgreen": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/stimboltgreen.dds", True, 128),
            "stimboltorange": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/stimboltorange.dds", True, 128),
            "smokewispy9green": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/smokewispy9green.dds", False, 192),
            "geysersteam_diffuse": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/geysersteam_diffuse.dds", False, 128),
        }
        for tstem, (raw_tpath, is_add, max_s) in sorted(discovered_dds.items()):
            if tstem in vfx_dds_targets:
                continue
            rel_dds = raw_tpath.replace("\\", "/").lower()
            hit_dds = by_rel.get(("base.sc2assets", rel_dds))
            if hit_dds:
                vfx_dds_targets[tstem] = (hit_dds[1], is_add, max_s)

        for vkey, (raw_casc_dds, is_add, max_s) in sorted(vfx_dds_targets.items()):
            out_png = VFX_OUT / f"{vkey}.png"
            needs_mask_bake = vkey in mask_registry
            if not out_png.exists() or needs_mask_bake:
                low_dds = raw_casc_dds.replace("\\", "/").lower()
                if "/base.sc2assets/" in low_dds:
                    low_dds = low_dds.split("/base.sc2assets/", 1)[1]
                hit_d = by_rel.get(("base.sc2assets", low_dds))
                if not hit_d:
                    continue
                dds_file = extract_casc_file(hit_d[1], tmp)
                resolved_masks: list[tuple[Path, int]] = []
                for raw_mp, m_ch in mask_registry.get(vkey, []):
                    low_m = raw_mp.replace("\\", "/").lower()
                    if "/base.sc2assets/" in low_m:
                        low_m = low_m.split("/base.sc2assets/", 1)[1]
                    hit_m = by_rel.get(("base.sc2assets", low_m))
                    if hit_m:
                        resolved_masks.append((extract_casc_file(hit_m[1], tmp), m_ch))
                convert_vfx_dds_to_png(dds_file, out_png, is_add, max_s, resolved_masks or None)
        print(f"[3-Race VFX] Parsed emitter groups={len(parsed_vfx_emitters)}, CASC VFX textures={len(vfx_dds_targets)}")

        vfx_imports = []
        vfx_map_lines = []
        for idx, vkey in enumerate(sorted(vfx_dds_targets.keys())):
            vfx_imports.append(f"import tex_{idx} from '../../../../assets/placeholder-sc2/terran/vfx/{vkey}.png'")
            vfx_map_lines.append(f"    {json.dumps(vkey)}: tex_{idx},")
        (PACK_SRC_OUT / "vfx-terran.ts").write_text(
            "// PLACEHOLDER_SC2: Authentic SC2 CASC VFX sprite atlases & parsed M3 PAR_ emitter definitions\n"
            + "\n".join(vfx_imports)
            + "\n\nexport default {\n  textures: {\n"
            + "\n".join(vfx_map_lines)
            + "\n  },\n  emitters: "
            + json.dumps(parsed_vfx_emitters, indent=2)
            + ",\n}\n",
            encoding="utf-8",
        )

        # 3. Sync ALL 3-Race Unit, Structure, Upgrade & Ability Icons + Wireframes
        tex_dir = SC2_PLACEHOLDER_DIR / "png/textures"
        for uid, u in gamedata["units"].items():
            ekind = str(u["engineKind"])
            mkey = ekind[4:] if ekind.startswith("sc2_") else ekind
            lookup_uid = (
                "LurkerMP" if uid == "LurkerMPBurrowed"
                else ("CreepTumor" if uid == "CreepTumorBurrowed" else uid)
            )
            cu = cat_by_id.get(lookup_uid)
            if not cu:
                continue
            u_icon = cu.get("assets", {}).get("unitIcon")
            u_wf = cu.get("assets", {}).get("wireframe")
            if u_icon and (SC2_PLACEHOLDER_DIR / u_icon).exists():
                save_resized_png(SC2_PLACEHOLDER_DIR / u_icon, ICON_OUT / f"{mkey}.png", 64)
            if u_wf and (SC2_PLACEHOLDER_DIR / u_wf).exists():
                save_resized_png(SC2_PLACEHOLDER_DIR / u_wf, WF_OUT / f"{mkey}.png", 96)

        for ikey, fname in EXTRA_3RACE_ABILITY_UPGRADE_ICONS.items():
            src = tex_dir / fname
            if not src.exists():
                alt = tex_dir / fname.replace("-color.png", ".png")
                src = alt if alt.exists() else src
            if src.exists():
                save_resized_png(src, ICON_OUT / f"{ikey}.png", 64)

        for wkey, wfname in {
            "mineral_field": "wireframe-general-mineralfield.png",
            "vespene_geyser": "wireframe-general-vespenegeyser.png",
        }.items():
            wsrc = tex_dir / wfname
            if wsrc.exists():
                save_resized_png(wsrc, WF_OUT / f"{wkey}.png", 96)

        all_icon_keys = sorted(p.stem for p in ICON_OUT.glob("*.png"))
        all_wf_keys = sorted(p.stem for p in WF_OUT.glob("*.png"))
        icons_lines = ["// PLACEHOLDER_SC2: SC2 3-Race (Terran, Zerg, Protoss) command/unit icons and wireframes"]
        for i, k in enumerate(all_icon_keys):
            icons_lines.append(f"import icon_{i} from '../../../assets/placeholder-sc2/terran/icons/{k}.png'")
        for i, k in enumerate(all_wf_keys):
            icons_lines.append(f"import wf_{i} from '../../../assets/placeholder-sc2/terran/wireframes/{k}.png'")
        icons_lines.append("\nexport const sc2Icons: Record<string, string> = {")
        for i, k in enumerate(all_icon_keys):
            icons_lines.append(f"  {json.dumps(k)}: icon_{i},")
        icons_lines.append("}\n\nexport const sc2Wireframes: Record<string, string> = {")
        for i, k in enumerate(all_wf_keys):
            icons_lines.append(f"  {json.dumps(k)}: wf_{i},")
        icons_lines.append("}\n")
        (SC2_PRES_OUT / "icons.ts").write_text("\n".join(icons_lines), encoding="utf-8")
        print(f"[3-Race Icons] icons={len(all_icon_keys)}, wireframes={len(all_wf_keys)}")

        # 4. Multi-variant 3-Race Weapon, Impact & Death SFX Pools
        multi_sfx_pools: dict[str, list[tuple[str, float, float]]] = {
            "rifle": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/marine/marine_attacklaunch{i}.wav", -4.0, 1.0)
                for i in range(6)
            ],
            "bullet_impact": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/bulletimpacts/terran_multiplebulletattackimpact{i}.wav", -5.5, 1.0)
                for i in range(5)
            ],
            "stimpack": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/marine/marine_stimpack{i}.wav", -3.5, 1.0)
                for i in range(5)
            ],
            "death_blood": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/explosions/zerg_explosionsmall0.wav", -6.5, 0.92),
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/explosions/zerg_explosionsmall1.wav", -6.0, 1.08),
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/explosions/zerg_explosionsmall2.wav", -5.5, 1.22),
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/explosions/zerg_explosionsmall3.wav", -6.0, 1.15),
            ],
            "death_fire": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/deaths/uni_deathfxfire{i}.wav", -4.5, 1.0)
                for i in range(4)
            ],
            "death_acid": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/deaths/uni_deathfxacid{i}.wav", -4.5, 1.0)
                for i in range(4)
            ],
            "death_eviscerate": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/deaths/uni_deathfxeviscerate{i}.wav", -4.0, 1.0)
                for i in range(3)
            ],
            "death_silent": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/deaths/uni_deathfxsilentkill0.wav", -3.5, 1.0),
            ],
            "death_eat": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/deaths/uni_deathfxeat0.wav", -4.0, 1.0),
            ],
            "siege_morph_to_siege": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/siegetank/siegetank_morphtosiege.wav", -4.0, 1.0),
            ],
            "siege_morph_to_tank": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/siegetank/siegetank_morphtotank.wav", -4.0, 1.0),
            ],
            "viking_morph_to_assault": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/viking/viking_morphtoassault0.wav", -4.5, 1.0),
            ],
            "viking_morph_to_fighter": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/viking/viking_morphtofighter0.wav", -4.5, 1.0),
            ],
            # Economy: Mineral Mining, Welding & Vespene Gas Extraction
            "scv_mine": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/scv/scv_gatherminerals{i}.wav", -5.5, 1.0)
                for i in range(6)
            ],
            "mule_mine": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/mule/mule_gatherminerals{i}.wav", -6.0, 1.0)
                for i in range(3)
            ],
            "drone_mine": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/drone/drone_mine{i}.wav", -5.5, 1.0)
                for i in range(3)
            ],
            "probe_mine": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/probe/probe_gatherminerals{i}.wav", -5.5, 1.0)
                for i in range(3)
            ],
            "scv_weld": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/scv/scv_repair{i}.wav", -5.0, 1.0)
                for i in range(6)
            ],
            "gas_terran": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/doodads/doodad_vespenetank0.wav", -6.5, 1.0),
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/refinery/refinery_what.ogg", -6.5, 1.0),
            ],
            "gas_zerg": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/extractor/extractor_what0.ogg", -6.5, 1.0),
            ],
            "gas_protoss": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/assimilator/assimilator_what.ogg", -6.5, 1.0),
            ],
            # 3-Race Building Placement, Construction Start/Stage & Finish
            "terran_build_place": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/construction/terran_buildingplacement0.wav", -4.5, 1.0),
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/construction/terran_buildingplacementsmall0.wav", -4.5, 1.0),
            ],
            "terran_build_start": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/construction/terran_constructionstart.wav", -5.0, 1.0),
            ],
            "terran_build_stage": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/construction/terran_constructionstage1.wav", -5.5, 1.0),
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/construction/terran_constructionstage2.wav", -5.5, 1.0),
            ],
            "terran_build_end": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/construction/terran_constructionend.wav", -4.5, 1.0),
            ],
            "zerg_build_place": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/construction/zerg_buildingplacement{i}.wav", -4.5, 1.0)
                for i in range(3)
            ],
            "zerg_build_start": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/construction/zerg_buildingmorphstart{i}.wav", -4.5, 1.0)
                for i in range(3)
            ],
            "zerg_build_end": [
                (f"mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/construction/zerg_buildingmorphend{i}.wav", -4.5, 1.0)
                for i in range(3)
            ],
            "protoss_build_place": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sharedeffects/construction/protoss_buildingplacement0.wav", -4.5, 1.0),
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sharedeffects/construction/protoss_buildingplacementsmall0.wav", -4.5, 1.0),
            ],
            "protoss_build_start": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sharedeffects/construction/protoss_buildingwarpstart0.wav", -5.0, 1.0),
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sharedeffects/construction/protoss_buildingwarpin0.wav", -5.0, 1.0),
            ],
            "protoss_build_end": [
                ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sharedeffects/construction/protoss_buildingwarpfinish0.wav", -4.5, 1.0),
            ],
        }

        def register_compiled_sfx(skey: str | None, sfiles: list[str], vol_db: float) -> None:
            if not skey or not skey.startswith("sc2:") or not sfiles:
                return
            pool_key = skey[4:]
            if pool_key == "gauss" or pool_key in multi_sfx_pools:
                return
            entries: list[tuple[str, float, float]] = []
            for sf in sfiles[:2]:
                hit = by_rel.get(("base.sc2assets", sf.replace("\\", "/").lower()))
                if hit:
                    entries.append((hit[1], vol_db, 1.0))
            if entries:
                multi_sfx_pools[pool_key] = entries

        for act in gamedata["actors"].values():
            for dv in act.get("deaths", {}).values():
                register_compiled_sfx(dv.get("soundKey"), dv.get("soundFiles") or [], -4.5)
        for aact in gamedata["attackActors"].values():
            register_compiled_sfx(aact.get("launchSoundKey"), aact.get("launchSoundFiles") or [], -4.5)
            register_compiled_sfx(aact.get("impactSoundKey"), aact.get("impactSoundFiles") or [], -5.5)

        pool_files: dict[str, list[str]] = {k: [] for k in multi_sfx_pools}
        casc_audio_jobs: list[tuple[str, Path, float, float]] = []
        for pkey, items in multi_sfx_pools.items():
            for idx, (casc_wav, vol_db, prate) in enumerate(items):
                mp3_name = f"{pkey}_{idx}.mp3"
                pool_files[pkey].append(mp3_name)
                mp3_dst = SFX_OUT / mp3_name
                if not (mp3_dst.exists() and mp3_dst.stat().st_size > 80):
                    casc_audio_jobs.append((casc_wav, mp3_dst, vol_db, prate))

        # 5. Build Dual-Language (zh & en) Voice Packs for ALL Zerg & Protoss mobile units + Death Screams
        local_audio_jobs: list[tuple[Path, Path, float]] = []
        cue_limits = [
            ("ready", "ready", 1),
            ("select", "what", 3),
            ("move", "yes", 3),
            ("attack", "attack", 3),
            ("repeat", "pissed", 2),
            ("death", "death", 3),
        ]

        # Index CASC localized VO files by (lang, folder_name) for LotV units & death screams
        casc_vo_by_folder: dict[tuple[str, str], list[str]] = {}
        for cp in casc_paths:
            low = cp.lower()
            if not (low.endswith(".wav") or low.endswith(".ogg")):
                continue
            for lang, loc in [("zh", "/zhtw.sc2assets/"), ("en", "/enus.sc2assets/")]:
                if loc in low and "/sounds/" in low:
                    folder = cp.split("/")[-2].lower()
                    casc_vo_by_folder.setdefault((lang, folder), []).append(cp)

        casc_vo_folder_aliases = {
            "marine": "marine", "marauder": "marauder", "firebat": "firebat",
            "reaper": "reaper", "ghost": "ghost", "scv": "scv",
            "hellion": "hellion", "hellbat": "hellion", "siege_tank": "siegetank",
            "thor": "thor", "viking": "viking", "medivac": "medivac",
            "banshee": "banshee", "battlecruiser": "battlecruiser",
            "drone": "drone", "overlord": "overlord", "overseer": "overseer",
            "zergling": "zergling", "baneling": "baneling", "queen": "queen",
            "roach": "roach", "ravager": "ravager", "hydralisk": "hydralisk",
            "lurker": "lurker", "mutalisk": "mutalisk", "corruptor": "corruptor",
            "brood_lord": "broodlord", "swarm_host": "swarmhost", "infestor": "infestor",
            "viper": "viper", "ultralisk": "ultralisk",
            "probe": "probe", "zealot": "zealot", "stalker": "stalker",
            "sentry": "sentry", "adept": "adept", "high_templar": "hightemplar",
            "dark_templar": "darktemplar", "archon": "archon", "observer": "observer",
            "warp_prism": "warpprism", "immortal": "immortal", "colossus": "colossus",
            "disruptor": "disruptor", "phoenix": "phoenix", "void_ray": "voidray",
            "oracle": "oracle", "tempest": "tempest", "carrier": "carrier",
            "mothership": "mothership",
        }

        new_zp_voice_packs: dict[tuple[str, str], dict[str, list[str]]] = {}
        for uid, u in gamedata["units"].items():
            if u["race"] == "Terr":
                continue
            if float(u["speed"]) <= 0 and uid not in ("WarpPrismPhasing", "LurkerMPBurrowed"):
                continue
            if uid in ("Larva", "Egg", "Broodling", "LocustMP", "Interceptor", "WarpPrismPhasing", "LurkerMPBurrowed"):
                continue
            ekind = str(u["engineKind"])
            vkey = ekind[4:] if ekind.startswith("sc2_") else ekind
            cu = cat_by_id.get(uid)
            casc_folder = casc_vo_folder_aliases.get(vkey, vkey.replace("_", ""))

            for lang, field in [("zh", "soundsZh"), ("en", "soundsEn")]:
                sdict = (cu.get("assets", {}).get(field, {}) if cu else {}) or {}
                cues_out: dict[str, list[str]] = {}
                for target_cue, src_cue, limit in cue_limits:
                    rels = sdict.get(src_cue, [])[:limit]
                    if not rels and target_cue == "attack":
                        rels = sdict.get("yes", [])[:2]
                    if rels:
                        for idx, rel in enumerate(rels):
                            src_p = SC2_PLACEHOLDER_DIR / rel
                            if not src_p.exists():
                                continue
                            dst_p = VOICE_OUT / lang / vkey / f"{target_cue}-{idx + 1:02d}.mp3"
                            local_audio_jobs.append((src_p, dst_p, -3.0))
                            cues_out.setdefault(target_cue, []).append(
                                f"../../../../assets/placeholder-sc2/terran/voices/{lang}/{vkey}/{target_cue}-{idx + 1:02d}.mp3"
                            )
                    else:
                        # Fallback to direct CASC localized folder (for LotV units & death screams)
                        c_list = sorted(set(casc_vo_by_folder.get((lang, casc_folder), [])))
                        matched_cps = [
                            cp for cp in c_list
                            if (
                                (src_cue == "ready" and ("ready" in cp.lower() or cp.lower().endswith("_000.ogg")))
                                or (src_cue != "ready" and src_cue in cp.lower().split("/")[-1])
                            )
                        ][:limit]
                        for idx, cp in enumerate(matched_cps):
                            dst_p = VOICE_OUT / lang / vkey / f"{target_cue}-{idx + 1:02d}.mp3"
                            if not (dst_p.exists() and dst_p.stat().st_size > 80):
                                casc_audio_jobs.append((cp, dst_p, -3.0, 1.0))
                            cues_out.setdefault(target_cue, []).append(
                                f"../../../../assets/placeholder-sc2/terran/voices/{lang}/{vkey}/{target_cue}-{idx + 1:02d}.mp3"
                            )

                if cues_out:
                    if "select" in cues_out:
                        cues_out["stop"] = cues_out["select"][:1]
                        cues_out["hold"] = cues_out["select"][-1:]
                    if "death" in cues_out:
                        cues_out["burnt"] = cues_out["death"]
                        cues_out["exploded"] = cues_out["death"]
                    new_zp_voice_packs[(lang, vkey)] = cues_out

        # Also wire death screams into any existing Terran voice packs that didn't have death yet
        terran_death_patches: list[tuple[Path, str, str, list[str]]] = []
        for lang in ("zh", "en"):
            for pack_unit, casc_folder in casc_vo_folder_aliases.items():
                pack_file = PACK_SRC_OUT / f"voice-{lang}-{pack_unit}.ts"
                if not pack_file.exists():
                    continue
                if "death:" in pack_file.read_text(encoding="utf-8"):
                    continue
                vo_wavs = sorted(
                    set(
                        cp for cp in casc_vo_by_folder.get((lang, casc_folder), [])
                        if "death" in cp.lower().split("/")[-1]
                    )
                )[:5]
                if not vo_wavs:
                    continue
                death_mp3s: list[str] = []
                for idx, cp in enumerate(vo_wavs):
                    out_name = f"death-{idx + 1:02d}.mp3"
                    death_mp3s.append(out_name)
                    dst_vo = VOICE_OUT / lang / pack_unit / out_name
                    if not (dst_vo.exists() and dst_vo.stat().st_size > 80):
                        casc_audio_jobs.append((cp, dst_vo, -3.0, 1.0))
                terran_death_patches.append((pack_file, lang, pack_unit, death_mp3s))

        # Execute all CASC + local audio transcodes in parallel across 8 threads
        for casc_wav, _, _, _ in casc_audio_jobs:
            extract_casc_file(casc_wav, tmp)

        all_transcodes: list[tuple[Path, Path, float, float]] = [
            (tmp / cw, dst, vdb, pr) for cw, dst, vdb, pr in casc_audio_jobs
        ] + [
            (src, dst, vdb, 1.0) for src, dst, vdb in local_audio_jobs
            if not (dst.exists() and dst.stat().st_size > 80)
        ]

        if all_transcodes:
            with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as pool:
                list(pool.map(lambda j: transcode_audio_mp3(j[0], j[1], j[2], j[3]), all_transcodes))
        print(f"[3-Race Audio] SFX pools={len(pool_files)}, newly transcoded={len(all_transcodes)} clips")

        # Write Zerg & Protoss voice pack TypeScript modules
        for (lang, vkey), cues in sorted(new_zp_voice_packs.items()):
            lines = [f"// PLACEHOLDER_SC2: Lazy {lang} voice pack for {vkey}"]
            imports = []
            obj_lines = ["export default {"]
            idx = 0
            for cue, rels in cues.items():
                vars_for_cue = []
                for rel in rels:
                    vname = f"c_{idx}"
                    idx += 1
                    imports.append(f"import {vname} from '{rel}'")
                    vars_for_cue.append(vname)
                obj_lines.append(f"  {cue}: [{', '.join(vars_for_cue)}],")
            obj_lines.append("}")
            (PACK_SRC_OUT / f"voice-{lang}-{vkey}.ts").write_text(
                "\n".join(lines + imports + [""] + obj_lines) + "\n",
                encoding="utf-8",
            )

        # Patch missing death VO onto existing Terran voice packs
        for pack_file, lang, pack_unit, death_mp3s in terran_death_patches:
            old_text = pack_file.read_text(encoding="utf-8")
            if "death:" in old_text:
                continue
            imp_add = "\n".join(
                f"import d_{i} from '../../../../assets/placeholder-sc2/terran/voices/{lang}/{pack_unit}/{fn}'"
                for i, fn in enumerate(death_mp3s)
            )
            d_vars = ", ".join(f"d_{i}" for i in range(len(death_mp3s)))
            updated = old_text.replace("\nexport default {", f"\n{imp_add}\n\nexport default {{")
            close_idx = updated.rfind("\n}")
            if close_idx > 0:
                updated = (
                    updated[:close_idx]
                    + f"\n  death: [{d_vars}],\n  burnt: [{d_vars}],\n  exploded: [{d_vars}],\n}}\n"
                )
                pack_file.write_text(updated, encoding="utf-8")

        # Rebuild sfx-terran.ts preserving single-file legacy SFX + all 3-Race multi-variant pools
        pool_regex = r"^(" + "|".join(re.escape(k) for k in pool_files.keys()) + r")_\d+\.mp3$"
        single_sfx_files = sorted(
            p.name for p in SFX_OUT.glob("*.mp3")
            if not re.match(pool_regex, p.name)
            and p.stem not in pool_files
        )
        all_sfx_groups: dict[str, list[str]] = {Path(fn).stem: [fn] for fn in single_sfx_files}
        all_sfx_groups.update(pool_files)

        sfx_imp_lines = [
            "// PLACEHOLDER_SC2: Lazy SC2 3-Race multi-variant weapon, impact, death, ability & UI SFX pack"
        ]
        sfx_exp_lines = ["export default {"]
        var_counter = 0
        for group_key in sorted(all_sfx_groups.keys()):
            vars_for_group = []
            for fn in all_sfx_groups[group_key]:
                vname = f"sfx_{var_counter}"
                var_counter += 1
                sfx_imp_lines.append(f"import {vname} from '../../../../assets/placeholder-sc2/terran/sfx/{fn}'")
                vars_for_group.append(vname)
            sfx_exp_lines.append(f"  {group_key}: [{', '.join(vars_for_group)}],")
        sfx_exp_lines.append("}\n")
        (PACK_SRC_OUT / "sfx-terran.ts").write_text(
            "\n".join(sfx_imp_lines) + "\n\n" + "\n".join(sfx_exp_lines),
            encoding="utf-8",
        )

    # 6. Update manifest.ts with ALL 3-Race SC2_MODEL_PACKS AND ALL 3-Race SC2_VOICE_PACKS
    old_manifest = MANIFEST_PATH.read_text(encoding="utf-8")
    m_start = old_manifest.index("export const SC2_MODEL_PACKS: Record<string, Sc2ModelPackInfo> = ") + len(
        "export const SC2_MODEL_PACKS: Record<string, Sc2ModelPackInfo> = "
    )
    m_end = old_manifest.index("\n\nexport const SC2_VOICE_PACKS", m_start)
    existing_models = json.loads(old_manifest[m_start:m_end])
    existing_models.update(new_manifest_entries)

    voice_manifest: dict[str, dict[str, str]] = {"zh": {}, "en": {}}
    for lang in ("zh", "en"):
        for pf in sorted(PACK_SRC_OUT.glob(f"voice-{lang}-*.ts")):
            vkey = pf.stem[len(f"voice-{lang}-") :]
            voice_manifest[lang][vkey] = f"presentation/sc2/packs/voice-{lang}-{vkey}.js"

    new_manifest_code = (
        "// PLACEHOLDER_SC2: Generated SC2 3-Race (Terran, Zerg, Protoss) asset pack manifest\n"
        "export interface Sc2ModelPackInfo {\n"
        "  readonly minY: number\n"
        "  readonly maxY: number\n"
        "  readonly animations: readonly string[]\n"
        "  readonly pack: string\n"
        "}\n\n"
        f"export const SC2_MODEL_PACKS: Record<string, Sc2ModelPackInfo> = {json.dumps(existing_models, indent=2, ensure_ascii=False)}\n\n"
        f"export const SC2_VOICE_PACKS: Record<'zh' | 'en', Record<string, string>> = {json.dumps(voice_manifest, indent=2, ensure_ascii=False)}\n"
    )
    MANIFEST_PATH.write_text(new_manifest_code, encoding="utf-8")
    print(
        f"[MANIFEST] Updated manifest.ts: models={len(existing_models)}, "
        f"zh voices={len(voice_manifest['zh'])}, en voices={len(voice_manifest['en'])}"
    )


def rebuild_vfx_only() -> None:
    """Regenerate ONLY CASC VFX PNG sprite sheets + `vfx-terran.ts` without touching GLBs, icons, voices, or manifest.ts."""
    VFX_OUT.mkdir(parents=True, exist_ok=True)
    PACK_SRC_OUT.mkdir(parents=True, exist_ok=True)
    by_rel, _ = build_casc_lookup()
    gamedata = load_compiled_gamedata()

    def resolve_m3_single(rel_m3: str) -> str | None:
        norm = rel_m3.replace("\\", "/").lower()
        hit = by_rel.get(("base.sc2assets", norm))
        if hit:
            return hit[1]
        hit0 = by_rel.get(("base.sc2assets", f"{norm[:-3]}_00.m3"))
        return hit0[1] if hit0 else None

    def resolve_any_m3(raw_path: str) -> str | None:
        low = raw_path.replace("\\", "/").lower()
        if "/base.sc2assets/" in low:
            low = low.split("/base.sc2assets/", 1)[1]
        return resolve_m3_single(low)

    discovered_dds: dict[str, tuple[str, bool, int]] = {}
    mask_registry: dict[str, list[tuple[str, int]]] = {}
    parsed_vfx_emitters: dict[str, list[dict[str, Any]]] = {}
    vfx_m3_registry: dict[str, str] = {
        "marine_attack_launch": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/marineweaponlaunch/marineweaponlaunch.m3",
        "marine_death_fire": "mods/liberty.sc2mod/base.sc2assets/assets/units/terran/marinedeathfire/marinedeathfire.m3",
        "marine_death_acid": "mods/liberty.sc2mod/base.sc2assets/assets/units/terran/marinedeathacid/marinedeathacid.m3",
        "marine_death_eviscerate": "mods/swarm.sc2mod/base.sc2assets/assets/units/terran/marinedeatheviscerate/marinedeatheviscerate_00.m3",
        "marine_attack_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/marineweaponimpact/marineweaponimpact.m3",
        "blood_target_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/other/bloodtargetimpact/bloodtargetimpact.m3",
        "stimpack_start_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/stimpackstartimpact/stimpackstartimpact.m3",
        "stimpack_end_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/stimpackendimpact/stimpackendimpact.m3",
        "scv_work": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/scvworkattachment/scvworkattachment.m3",
        "probe_beam": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/probebeam/probebeam.m3",
        "probe_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/probeimpact/probeimpact.m3",
        "vespene_geyser_smoke": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/resources/vespenegeyserlow/vespenegeyserlow.m3",
        "refinery_smoke": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/terran/refinery/refinery.m3",
        "extractor_smoke": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/zerg/extractor/extractor.m3",
        "assimilator_smoke": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/assimilator/assimilator.m3",
        "hellion_beam": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/hellionbeam/hellionbeam.m3",
        "hellion_beam_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/hellionbeamimpact/hellionbeamimpact.m3",
        "hellion_blue_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/hellionbeamupgradeimpact/hellionbeamupgradeimpact.m3",
        "emp_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/empimpact/empimpact.m3",
        "yamato_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/yamatomissileimpact/yamatomissileimpact.m3",
        "bc_laser_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/terran/battlecruisermissile/battlecruisermissile.m3",
        "stalker_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/stalkermissile/stalkermissile.m3",
        "photon_cannon_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/phasecannonmissile/phasecannonmissile.m3",
        "phoenix_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/phoenixmissile/phoenixmissile.m3",
        "voidray_beam": "mods/swarm.sc2mod/base.sc2assets/assets/effects/protoss/voidraycenterbeam/voidraycenterbeam.m3",
        "colossus_beam": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/colossusbeam/colossusbeam.m3",
        "colossus_beam_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/colossusbeamimpact/colossusbeamimpact.m3",
        "archon_beam": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/archonbeam/archonbeam.m3",
        "psistorm": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/psistorm/psistorm.m3",
        "psistorm_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/psistormimpact/psistormimpact.m3",
        "blink_in": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/blinkin/blinkin.m3",
        "blink_out": "mods/liberty.sc2mod/base.sc2assets/assets/effects/protoss/blinkout/blinkout.m3",
        "purification_nova_impact": "mods/void.sc2mod/base.sc2assets/assets/effects/protoss/disruptor_purificationnova_impact/disruptor_purificationnova_impact.m3",
        "roach_acid_bolt": "mods/swarm.sc2mod/base.sc2assets/assets/effects/zerg/roachmissileex1/roachmissileex1.m3",
        "spore_bolt": "mods/liberty.sc2mod/base.sc2assets/assets/effects/zerg/sporecolonymissile/sporecolonymissile.m3",
        "corrosive_bile_impact": "mods/swarm.sc2mod/base.sc2assets/assets/effects/zerg/corrosivebileimpact/corrosivebileimpact.m3",
        "fungal_growth_impact": "mods/liberty.sc2mod/base.sc2assets/assets/effects/zerg/fungalgrowthmissileimpact/fungalgrowthmissileimpact.m3",
        "bdeath_terran_hq": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/terran/commandcenterdeathex1/commandcenterdeathex1.m3",
        "bdeath_terran_med": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/terran/barracksdeathex1/barracksdeathex1.m3",
        "bdeath_terran_uc_lg": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/terran/terranlargebuildingdeathex1/terranlargebuildingdeathex1.m3",
        "bdeath_terran_uc_sm": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/terran/terranbuildingdeathex1/terranbuildingdeathex1.m3",
        "bdeath_protoss_hq": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/nexusdeathex1/nexusdeathex1.m3",
        "bdeath_protoss_med": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/gatewaydeath/gatewaydeath.m3",
        "bdeath_protoss_uc": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/protoss/warpindeath/warpindeath.m3",
        "bdeath_zerg_hq": "mods/liberty.sc2mod/base.sc2assets/assets/buildings/zerg/hatcherydeathex1/hatcherydeathex1.m3",
        "bdeath_zerg_med": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/zerg/spawningpooldeathex1/spawningpooldeathex1.m3",
        "bdeath_zerg_uc_lg": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/zerg/zerglargebuildingdeathex1/zerglargebuildingdeathex1.m3",
        "bdeath_zerg_uc_sm": "mods/swarm.sc2mod/base.sc2assets/assets/buildings/zerg/zergbuildingdeathex1/zergbuildingdeathex1.m3",
    }
    for wid, aact in gamedata["attackActors"].items():
        lm3 = aact.get("launchModelM3")
        if lm3:
            cp = resolve_m3_single(lm3)
            if cp:
                lkey = aact.get("launchModelKey") or f"launch:{wid}"
                vfx_m3_registry[lkey] = cp
                vfx_m3_registry[f"launch:{wid}"] = cp
        im3 = aact.get("impactModelM3")
        if im3:
            cp = resolve_m3_single(im3)
            if cp:
                ikey = aact.get("impactModelKey") or f"impact:{wid}"
                vfx_m3_registry[ikey] = cp
                vfx_m3_registry[f"impact:{wid}"] = cp

    for uid, u in gamedata["units"].items():
        attrs = u.get("attributes", [])
        if "Mechanical" in attrs and "Structure" not in attrs:
            ek = str(u["engineKind"])
            dn = gamedata["actors"].get(uid, {}).get("deaths", {}).get("Normal")
            if dn and dn.get("modelM3"):
                cp = resolve_m3_single(dn["modelM3"])
                if cp:
                    vfx_m3_registry[f"udeath:{ek}"] = cp

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        parsed_by_casc: dict[str, list[dict[str, Any]]] = {}
        for pkey, raw_pm3 in sorted(vfx_m3_registry.items()):
            pm3 = resolve_any_m3(raw_pm3)
            if not pm3:
                continue
            if pm3 not in parsed_by_casc:
                local_pm3 = extract_casc_file(pm3, tmp)
                parsed_by_casc[pm3] = parse_m3_particle_emitters(local_pm3, discovered_dds, mask_registry)
            if parsed_by_casc[pm3]:
                parsed_vfx_emitters[pkey] = parsed_by_casc[pm3]

        vfx_dds_targets: dict[str, tuple[str, bool, int]] = {
            "fireball_1hot": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/fireball_1hot.dds", True, 128),
            "flame3_r1": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/flame3_r1.dds", True, 256),
            "glow_yellow1": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/glow_yellow1.dds", True, 128),
            "sparks4": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/sparks4.dds", True, 256),
            "smokelit": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/smokelit.dds", False, 128),
            "bloodsquirtrandom_r1": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/bloodsquirtrandom_r1.dds", False, 256),
            "goosplat_3": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/goosplat_3.dds", False, 128),
            "stimboltgreen": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/stimboltgreen.dds", True, 128),
            "stimboltorange": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/stimboltorange.dds", True, 128),
            "smokewispy9green": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/smokewispy9green.dds", False, 192),
            "geysersteam_diffuse": ("mods/liberty.sc2mod/base.sc2assets/assets/textures/geysersteam_diffuse.dds", False, 128),
        }
        for tstem, (raw_tpath, is_add, max_s) in sorted(discovered_dds.items()):
            if tstem in vfx_dds_targets:
                continue
            rel_dds = raw_tpath.replace("\\", "/").lower()
            hit_dds = by_rel.get(("base.sc2assets", rel_dds))
            if hit_dds:
                vfx_dds_targets[tstem] = (hit_dds[1], is_add, max_s)

        baked_masks = 0
        for vkey, (raw_casc_dds, is_add, max_s) in sorted(vfx_dds_targets.items()):
            out_png = VFX_OUT / f"{vkey}.png"
            needs_mask_bake = vkey in mask_registry
            if not out_png.exists() or needs_mask_bake:
                low_dds = raw_casc_dds.replace("\\", "/").lower()
                if "/base.sc2assets/" in low_dds:
                    low_dds = low_dds.split("/base.sc2assets/", 1)[1]
                hit_d = by_rel.get(("base.sc2assets", low_dds))
                if not hit_d:
                    continue
                dds_file = extract_casc_file(hit_d[1], tmp)
                resolved_masks: list[tuple[Path, int]] = []
                for raw_mp, m_ch in mask_registry.get(vkey, []):
                    low_m = raw_mp.replace("\\", "/").lower()
                    if "/base.sc2assets/" in low_m:
                        low_m = low_m.split("/base.sc2assets/", 1)[1]
                    hit_m = by_rel.get(("base.sc2assets", low_m))
                    if hit_m:
                        resolved_masks.append((extract_casc_file(hit_m[1], tmp), m_ch))
                convert_vfx_dds_to_png(dds_file, out_png, is_add, max_s, resolved_masks or None)
                if resolved_masks:
                    baked_masks += 1

    all_vkeys = sorted(p.stem for p in VFX_OUT.glob("*.png"))
    vfx_imports = [
        f"import tex_{idx} from '../../../../assets/placeholder-sc2/terran/vfx/{vkey}.png'"
        for idx, vkey in enumerate(all_vkeys)
    ]
    vfx_map_lines = [f"    {json.dumps(vkey)}: tex_{idx}," for idx, vkey in enumerate(all_vkeys)]
    (PACK_SRC_OUT / "vfx-terran.ts").write_text(
        "// PLACEHOLDER_SC2: Authentic SC2 CASC VFX sprite atlases & parsed M3 PAR_ emitter definitions\n"
        + "\n".join(vfx_imports)
        + "\n\nexport default {\n  textures: {\n"
        + "\n".join(vfx_map_lines)
        + "\n  },\n  emitters: "
        + json.dumps(parsed_vfx_emitters, indent=2)
        + ",\n}\n",
        encoding="utf-8",
    )
    print(
        f"[VFX-Only] Emitter groups={len(parsed_vfx_emitters)}, VFX PNGs={len(all_vkeys)}, "
        f"mask-baked PNGs={baked_masks}"
    )


if __name__ == "__main__":
    if "--vfx-only" in sys.argv:
        rebuild_vfx_only()
    else:
        main()
