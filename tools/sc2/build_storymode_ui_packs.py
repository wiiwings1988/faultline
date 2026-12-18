#!/usr/bin/env python3
"""PLACEHOLDER_SC2: Offline converter for StarCraft II StoryMode (SM_* / SMX*) high-poly 3D UI hero models.

- Extracts the 6 StoryMode high-poly characters (2 per race: Terran, Zerg, Protoss) from local `参考/sc2-casc`
- Merges external `.m3a` idle (`Stand`) skeletal animations where `.m3` stores geometry only
- Strips scene props (e.g. Armory crate `Standard_6`) and static muzzle-flash / lens-flare billboards
  while preserving iconic glowing Protoss Psi-Blades and bioluminescent eyes
- Calibrates 1024x1024 baseColor, normal, metallicRoughness, and emissive maps to match our project's
  dark-industrial weathered PBR standard (`docs/units/Human-Materials.md` & `Firebat-07`)
- Uses 4:4:4 quality-92 JPEG for opaque color/MR/emissive sheets and lossless PNG for normal/alpha sheets
  so all 6 1K high-poly models load rapidly on demand
- Computes exact recursive forward-kinematics posed `Stand` bounding boxes into
  `src/presentation/sc2/storymode-ui-manifest.ts` and lazy chunks `src/presentation/sc2/packs/model-sm_*.ts`.

All generated files carry PLACEHOLDER_SC2 markers for clean future retirement.
"""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
REF_DIR = ROOT / "参考"

sys.path.insert(0, str(REF_DIR / "tools"))
sys.path.insert(0, str(REF_DIR / "tools/m3lib"))
import m3  # type: ignore  # noqa: E402
from m3_to_glb import (  # type: ignore  # noqa: E402
    C_MAT,
    CascAssetResolver,
    GlbBuilder,
    convert_quat_m3_to_gltf,
    convert_scale_m3_to_gltf,
    convert_vec3_m3_to_gltf,
    parse_hex_color,
    resolve_standard_material,
)

MODEL_OUT_DIR = ROOT / "assets/placeholder-sc2/terran/models"
PACK_OUT_DIR = ROOT / "src/presentation/sc2/packs"
MANIFEST_OUT = ROOT / "src/presentation/sc2/storymode-ui-manifest.ts"

MAX_TEX_SIDE = 1024
# Grounded industrial cobalt blue matching `docs/units/Human-Materials.md`
TEAM_BLUE_RGB = parse_hex_color("#265FB8")


STORYMODE_HERO_SPECS = [
    {
        "id": "sm_armoryviking",
        "race": "terran",
        "slot": "left",
        "title": "维京战机 (双足陆战机甲)",
        "m3": "campaigns/liberty.sc2campaign/base.sc2assets/assets/storymodecharacters/terran/sm_armoryviking/sm_armoryviking.m3",
        "m3a": None,
        "keep_clips": ["Stand", "Stand 01", "Stand Work", "Stand Work 01"],
        "primary_clip": "Stand",
        "skip_materials": {"Shadow"},  # Armory background supply crate prop (`T1_Gcrate_diff.dds`)
        "keep_blend_materials": set(),
        "diffuse_overrides": {},
        "target_p95": 0.58,
        "max_gain": 1.48,
        "saturation": 0.84,
        "align_yaw": -0.10,
        "target_height": 24.4,
        "slot_x": -9.6,
        "slot_z": -1.6,
    },
    {
        "id": "smx3_nova",
        "race": "terran",
        "slot": "right",
        "title": "幽灵特工 (诺娃高模)",
        "m3": "mods/liberty.sc2mod/base.sc2assets/assets/storymodecharacters/terran/smx3_nova/smx3_nova.m3",
        "m3a": "mods/liberty.sc2mod/base.sc2assets/assets/storymodecharacters/terran/smx3_nova_requiredanims/smx3_nova_requiredanims.m3a",
        "keep_clips": ["Stand Z"],
        "primary_clip": "Stand Z",
        "skip_materials": set(),
        "keep_blend_materials": {"Eyelash"},
        "diffuse_overrides": {},
        "team_color": "#2d333b",  # Keep C-20A Ghost sniper rifle & hairtie in dark gunmetal steel
        "target_p95": 0.56,
        "max_gain": 1.12,
        "saturation": 0.88,
        "align_yaw": 0.08,
        "target_height": 28.4,  # Includes shouldered long sniper barrel (human head height ~20.7)
        "slot_x": 12.2,
        "slot_z": 2.4,
    },
    {
        "id": "smx1_hydralisk",
        "race": "zerg",
        "slot": "left",
        "title": "刺蛇 (进化腔高模)",
        "m3": "campaigns/swarm.sc2campaign/base.sc2assets/assets/storymodecharacters/zerg/smx1_hydraliskt1b/smx1_hydraliskt1b.m3",
        "m3a": "mods/liberty.sc2mod/base.sc2assets/assets/storymodecharacters/zerg/smx1_hydraliskt1_requiredanims/smx1_hydraliskt1_requiredanims.m3a",
        "keep_clips": ["Stand", "Stand 01", "Stand 02", "Stand Work"],
        "primary_clip": "Stand",
        "skip_materials": set(),
        "keep_blend_materials": set(),
        "diffuse_overrides": {},
        "target_p95": 0.72,
        "max_gain": 1.88,
        "saturation": 0.88,
        "align_yaw": 0.0,
        "target_height": 26.4,
    },
    {
        "id": "smx1_roach",
        "race": "zerg",
        "slot": "right",
        "title": "蟑螂 (进化腔高模)",
        "m3": "campaigns/swarm.sc2campaign/base.sc2assets/assets/storymodecharacters/zerg/smx1_roacht1a/smx1_roacht1a.m3",
        "m3a": "campaigns/swarm.sc2campaign/base.sc2assets/assets/storymodecharacters/zerg/smx1_roacht1_requiredanims/smx1_roacht1_requiredanims.m3a",
        "keep_clips": ["Stand", "Stand Work"],
        "primary_clip": "Stand",
        "skip_materials": set(),
        "keep_blend_materials": set(),
        "diffuse_overrides": {},
        "target_p95": 0.72,
        "max_gain": 1.50,
        "saturation": 0.88,
        "align_yaw": 0.0,
        "target_height": 18.6,
    },
    {
        "id": "smx2_zealot",
        "race": "protoss",
        "slot": "left",
        "title": "狂热者 (亚顿之矛高模)",
        "m3": "campaigns/void.sc2campaign/base.sc2assets/assets/storymodecharacters/protoss/smx2_zealotupgraded/smx2_zealotupgraded.m3",
        "m3a": None,
        "keep_clips": ["Stand Work Superior", "Stand Work Superior Left", "Stand Work Superior Right"],
        "primary_clip": "Stand Work Superior",
        "skip_materials": {"energy core", "Energy Particle 1"},
        "keep_blend_materials": {"Energy weapon 1", "Energy"},
        "diffuse_overrides": {},
        "target_p95": 0.78,
        "max_gain": 1.38,
        "saturation": 0.90,
        "align_yaw": -0.34,
        "target_height": 22.0,
    },
    {
        "id": "smx2_fenix",
        "race": "protoss",
        "slot": "right",
        "title": "净化者执政官 (塔兰达尔高模)",
        "m3": "campaigns/void.sc2campaign/base.sc2assets/assets/storymodecharacters/protoss/smx2_fenix/smx2_fenix.m3",
        "m3a": "campaigns/void.sc2campaign/base.sc2assets/assets/storymodecharacters/protoss/smx2_fenix_requiredanims/smx2_fenix_requiredanims.m3a",
        "keep_clips": ["Stand", "Stand Talk"],
        "primary_clip": "Stand",
        "skip_materials": set(),
        "keep_blend_materials": set(),
        "diffuse_overrides": {},
        "target_p95": 0.76,
        "max_gain": 1.50,
        "saturation": 0.90,
        "align_yaw": -0.44,
        "target_height": 21.8,
    },
]


def resize_max(img: Image.Image, max_side: int = MAX_TEX_SIDE) -> Image.Image:
    w, h = img.size
    if max(w, h) <= max_side:
        return img
    scale = max_side / float(max(w, h))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    if img.mode == "RGBA":
        # Resize RGB and Alpha independently: SC2 DDS stores independent masks (eyelash/team/spec) in Alpha,
        # whereas Pillow's RGBA resize premultiplies RGB by Alpha and wipes RGB=0 wherever Alpha=0!
        rgb_resized = img.convert("RGB").resize((nw, nh), Image.Resampling.LANCZOS)
        a_resized = img.getchannel("A").resize((nw, nh), Image.Resampling.LANCZOS)
        r, g, b = rgb_resized.split()
        return Image.merge("RGBA", (r, g, b, a_resized))
    return img.resize((nw, nh), Image.Resampling.LANCZOS)


def encode_png(arr_uint8: np.ndarray, mode: str) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr_uint8, mode=mode).save(buf, format="PNG", compress_level=6)
    return buf.getvalue()


def encode_jpeg_444(arr_uint8_rgb: np.ndarray, quality: int = 92) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr_uint8_rgb, mode="RGB").save(buf, format="JPEG", quality=quality, subsampling=0)
    return buf.getvalue()


def add_image_texture(builder: GlbBuilder, raw_bytes: bytes, mime_type: str, name: str) -> int:
    bv_idx = builder.add_bytes(raw_bytes)
    img_idx = len(builder.images)
    builder.images.append({"bufferView": bv_idx, "mimeType": mime_type, "name": name})
    tex_idx = len(builder.textures)
    builder.textures.append({"source": img_idx, "name": name})
    return tex_idx


def extract_channel(rgba: np.ndarray, chan_setting: int) -> np.ndarray:
    """Extract scalar [H, W] channel per SC2 M3 colorChannelSetting convention."""
    if chan_setting == 2:
        return rgba[:, :, 3]
    if chan_setting == 3:
        return rgba[:, :, 0]
    if chan_setting == 4:
        return rgba[:, :, 1]
    if chan_setting == 5:
        return rgba[:, :, 2]
    return np.mean(rgba[:, :, :3], axis=2)


def build_calibrated_base_color(
    diff_path: Path,
    alpha_mask_path: Path | None,
    diff_chan: int,
    alpha_chan: int,
    blend_mode: int,
    cutout_thresh: int,
    team_rgb: np.ndarray | None,
    target_p95: float,
    max_gain: float,
    saturation: float,
    is_pure_emissive: bool = False,
) -> tuple[bytes, str, str, float | None]:
    rgba = np.array(resize_max(Image.open(diff_path).convert("RGBA")), dtype=np.float32) / 255.0
    rgb = rgba[:, :, :3]
    raw_a = rgba[:, :, 3]

    if not is_pure_emissive:
        fn_low = diff_path.name.lower()
        is_skin_or_hair = any(k in fn_low for k in ("head", "hair", "mouth", "face"))
        # Auto-calibrate diffuse exposure into our dark-industrial PBR midtone band (`Human-Materials.md`)
        lum = 0.238 * rgb[:, :, 0] + 0.654 * rgb[:, :, 1] + 0.108 * rgb[:, :, 2]
        p95 = float(np.quantile(lum, 0.95))
        if is_skin_or_hair:
            gain = min(1.04, max(0.94, target_p95 / max(0.22, p95)))
        else:
            gain = min(max_gain, max(1.05, target_p95 / max(0.22, p95)))
        rgb = rgb * gain
        # Temper toy-like saturation into weathered industrial paint/chitin + warm cast-iron neutral balance
        lum_post = (0.238 * rgb[:, :, 0] + 0.654 * rgb[:, :, 1] + 0.108 * rgb[:, :, 2])[:, :, None]
        sat = min(0.96, saturation + 0.06) if is_skin_or_hair else saturation
        rgb = lum_post + (rgb - lum_post) * sat
        if "marinebody" in fn_low:
            rgb = np.stack([rgb[:, :, 0] * 0.88, rgb[:, :, 1] * 0.96, rgb[:, :, 2] * 0.95], axis=2)
        elif not is_skin_or_hair:
            rgb = rgb * np.array([1.01, 1.0, 0.98], dtype=np.float32)[None, None, :]
        # Soft filmic shoulder so bright plates never clip flat white
        rgb = rgb / (1.0 + 0.22 * np.maximum(0.0, rgb - 0.52))

    is_team_alpha = (
        (not is_pure_emissive)
        and (diff_chan == 1)
        and (blend_mode == 0)
        and (cutout_thresh == 0)
        and (alpha_mask_path is None)
    )
    if is_team_alpha and team_rgb is not None:
        team_mask = (1.0 - raw_a)[:, :, None]
        armor_lum = np.maximum(np.mean(rgb, axis=2, keepdims=True), 0.16)
        tinted = armor_lum * (team_rgb[None, None, :] * 1.25)
        rgb = rgb * (1.0 - team_mask) + tinted * team_mask
        out_a = np.ones_like(raw_a)
        alpha_mode, cutoff = "OPAQUE", None
    elif blend_mode == 0 and cutout_thresh == 0:
        out_a = np.ones_like(raw_a)
        alpha_mode, cutoff = "OPAQUE", None
    else:
        if alpha_mask_path is not None and alpha_mask_path.exists():
            am_img = Image.open(alpha_mask_path).convert("RGBA").resize(
                (rgb.shape[1], rgb.shape[0]), Image.Resampling.BILINEAR
            )
            am = np.array(am_img, dtype=np.float32) / 255.0
            out_a = extract_channel(am, alpha_chan)
        elif blend_mode in (1, 2, 3):
            out_a = np.clip(np.max(rgb, axis=2), 0.0, 1.0)
        else:
            out_a = raw_a

        if cutout_thresh > 0 and blend_mode == 0:
            raw_cut = cutout_thresh / 255.0
            if "hair" in diff_path.name.lower():
                raw_cut *= 0.58
            alpha_mode, cutoff = "MASK", round(max(0.04, min(0.92, raw_cut)), 4)
        else:
            alpha_mode, cutoff = "BLEND", None

    rgb_u8 = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
    if alpha_mode == "OPAQUE":
        return encode_jpeg_444(rgb_u8, quality=92), "image/jpeg", alpha_mode, cutoff

    out = np.empty((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = rgb_u8
    out[:, :, 3] = np.clip(np.rint(out_a * 255.0), 0, 255).astype(np.uint8)
    return encode_png(out, "RGBA"), "image/png", alpha_mode, cutoff


def build_calibrated_normal(norm_path: Path) -> bytes:
    rgba = np.array(resize_max(Image.open(norm_path).convert("RGBA")), dtype=np.float32) / 255.0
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
    return encode_jpeg_444(out, quality=94)


def build_calibrated_mr(spec_path: Path, spec_chan: int, race: str, is_organic: bool = False) -> bytes:
    rgba = np.array(resize_max(Image.open(spec_path).convert("RGBA")), dtype=np.float32) / 255.0
    spec = extract_channel(rgba, spec_chan)
    if is_organic:
        # Human skin, eyes & hair: dielectric with natural sheen, zero metallic tinting
        rough = np.clip(0.82 - spec * 0.38, 0.34, 0.86)
        metal = np.full_like(spec, 0.02)
    elif race == "zerg":
        # Organic chitin & wet membranes: dielectric sheen via roughness, low metalness
        rough = np.clip(0.84 - spec * 0.54, 0.24, 0.90)
        metal = np.clip(0.04 + spec * 0.20, 0.02, 0.26)
    else:
        # Weathered cast iron, painted plates & alloy (`docs/units/Human-Materials.md`, Firebat-07 * 0.72 cap)
        rough = np.clip(0.82 - spec * 0.52, 0.24, 0.88)
        metal = np.clip(0.16 + spec * 0.56, 0.14, 0.72)
    out = np.empty((rgba.shape[0], rgba.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = 255
    out[:, :, 1] = np.clip(np.rint(rough * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(np.rint(metal * 255.0), 0, 255).astype(np.uint8)
    return encode_jpeg_444(out, quality=92)


def build_calibrated_emissive(emis_path: Path) -> bytes:
    rgba = np.array(resize_max(Image.open(emis_path).convert("RGBA")), dtype=np.float32) / 255.0
    rgb = np.clip(np.rint(rgba[:, :, :3] * 255.0), 0, 255).astype(np.uint8)
    return encode_jpeg_444(rgb, quality=92)


def quat_to_mat4(q) -> np.ndarray:
    x, y, z, w = q
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0.0],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0.0],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def trs_to_mat4(t, q, s) -> np.ndarray:
    T = np.eye(4, dtype=np.float64)
    T[:3, 3] = t
    return T @ quat_to_mat4(q) @ np.diag([s[0], s[1], s[2], 1.0])


def convert_storymode_hero(spec: dict, resolver: CascAssetResolver) -> dict:
    hero_id: str = spec["id"]
    race: str = spec["race"]
    m3_casc: str = spec["m3"]
    m3a_casc: str | None = spec["m3a"]

    to_extract = [m3_casc] + ([m3a_casc] if m3a_casc else [])
    pulled = resolver.ensure_extracted(to_extract)
    model = m3.loadModel(str(pulled[m3_casc]))

    anim_src = m3.loadModel(str(pulled[m3a_casc])) if m3a_casc else model
    keep_names = list(spec["keep_clips"])
    kept_seqs = []
    kept_stgs = []
    for si, seq in enumerate(getattr(anim_src, "sequences", []) or []):
        if seq.name in keep_names and si < len(anim_src.sequenceTransformationGroups):
            kept_seqs.append(seq)
            kept_stgs.append(anim_src.sequenceTransformationGroups[si])
    kept_pairs = sorted(
        zip(kept_seqs, kept_stgs),
        key=lambda pair: (0 if pair[0].name == spec["primary_clip"] else 1, keep_names.index(pair[0].name)),
    )
    model.sequences = [p[0] for p in kept_pairs]
    model.sequenceTransformationGroups = [p[1] for p in kept_pairs]
    model.sequenceTransformationCollections = anim_src.sequenceTransformationCollections

    v_cls_name = "VertexFormat" + hex(model.vFlags)
    v_desc = m3.structures[v_cls_name].getVersion(0)
    num_verts = len(model.vertices) // v_desc.size
    m3_verts = v_desc.createInstances(buffer=model.vertices, count=num_verts)
    has_uv0 = v_desc.hasField("uv0")
    has_uv1 = v_desc.hasField("uv1")

    used_mat_refs = []
    for div in model.divisions:
        for obj in div.objects:
            if obj.materialReferenceIndex not in used_mat_refs:
                used_mat_refs.append(obj.materialReferenceIndex)

    needed_casc: set[str] = set()
    mat_layer_casc: dict[int, tuple] = {}
    overrides: dict[str, str] = spec["diffuse_overrides"]

    for mref_idx in used_mat_refs:
        smat = resolve_standard_material(model, mref_idx)
        if smat is None:
            continue
        info = {}
        for lkey in ("diffuseLayer", "normalLayer", "specularLayer", "emissiveLayer", "emissive2Layer", "alphaMaskLayer"):
            arr = getattr(smat, lkey, None)
            lay = arr[0] if (arr and len(arr) > 0) else None
            if lay is None:
                continue
            raw_img = (getattr(lay, "imagePath", "") or "").strip()
            if raw_img:
                fn_low = raw_img.replace("\\", "/").rsplit("/", 1)[-1].lower()
                if lkey == "diffuseLayer" and fn_low in overrides:
                    raw_img = overrides[fn_low]
                cp = resolver.resolve_texture_casc(raw_img)
                if cp:
                    needed_casc.add(cp)
                    info[lkey] = (cp, lay)
            elif getattr(lay, "flags", 0) & 0x400:
                info[lkey] = (None, lay)
        mat_layer_casc[mref_idx] = (smat, info)

    extracted_dds = resolver.ensure_extracted(sorted(needed_casc))
    builder = GlbBuilder()
    tex_cache: dict[str, object] = {}

    def get_tex(key: str, fn, mime: str, name: str) -> int:
        if key not in tex_cache:
            tex_cache[key] = add_image_texture(builder, fn(), mime, name)
        return int(tex_cache[key])  # type: ignore[arg-type]

    gltf_materials = []
    mref_to_gltf_mat: dict[int, int] = {}
    skipped_mrefs: set[int] = set()
    all_kept_mrefs: set[int] = set()

    for mref_idx in used_mat_refs:
        if mref_idx not in mat_layer_casc:
            skipped_mrefs.add(mref_idx)
            continue

        smat, linfo = mat_layer_casc[mref_idx]
        mat_name = (smat.name or f"Material_{mref_idx}").replace("\x00", "").strip()
        if mat_name in spec["skip_materials"]:
            skipped_mrefs.add(mref_idx)
            continue
        if smat.blendMode in (1, 2, 3, 4) and mat_name not in spec["keep_blend_materials"]:
            skipped_mrefs.add(mref_idx)
            continue

        all_kept_mrefs.add(mref_idx)

        diff_entry = linfo.get("diffuseLayer")
        amask_entry = linfo.get("alphaMaskLayer")
        emis_entry = linfo.get("emissiveLayer") or linfo.get("emissive2Layer")
        norm_entry = linfo.get("normalLayer")
        spec_entry = linfo.get("specularLayer")

        diff_name_low = (diff_entry[0].lower() if (diff_entry and diff_entry[0]) else "")
        is_organic_mat = any(k in mat_name.lower() or k in diff_name_low for k in ("hair", "head", "mouth", "face", "sclera", "eyelash"))
        pbr: dict[str, object] = {
            "metallicFactor": 0.02 if is_organic_mat else 0.28,
            "roughnessFactor": 0.58 if is_organic_mat else 0.64,
        }
        gmat: dict[str, object] = {"name": mat_name, "pbrMetallicRoughness": pbr}
        if smat.flags & 0x8:
            gmat["doubleSided"] = True

        if is_organic_mat:
            # SC2 stores subsurface-scattering blood tint (flags=0x400) & hair anisotropic shifts in emissiveLayer
            emis_entry = None
        elif emis_entry and emis_entry[0] is not None:
            em_low = emis_entry[0].lower()
            if (
                (diff_entry and emis_entry[0] == diff_entry[0])
                or (spec_entry and emis_entry[0] == spec_entry[0])
                or em_low.endswith("_spec.dds")
                or em_low.endswith("_refl.dds")
            ):
                emis_entry = None

        is_pure_emissive = (diff_entry is None or diff_entry[0] is None) and (emis_entry is not None and emis_entry[0] is not None)
        base_entry = emis_entry if is_pure_emissive else diff_entry
        spec_team_rgb = parse_hex_color(spec["team_color"]) if spec.get("team_color") else TEAM_BLUE_RGB

        if base_entry and base_entry[0] and base_entry[0] in extracted_dds:
            base_path = extracted_dds[base_entry[0]]
            amask_path = extracted_dds.get(amask_entry[0]) if (amask_entry and amask_entry[0]) else None
            diff_chan = base_entry[1].colorChannelSetting if not is_pure_emissive else 0
            amask_chan = amask_entry[1].colorChannelSetting if amask_entry else 0
            ckey = f"base:{base_entry[0]}:{amask_entry[0] if amask_entry else ''}:{diff_chan}:{amask_chan}:{smat.blendMode}:{smat.cutoutThresh}:{is_pure_emissive}:{spec.get('team_color','')}"
            if ckey not in tex_cache:
                img_b, mime, amode, acut = build_calibrated_base_color(
                    base_path,
                    amask_path,
                    diff_chan,
                    amask_chan,
                    smat.blendMode,
                    smat.cutoutThresh,
                    spec_team_rgb if not is_pure_emissive else None,
                    float(spec["target_p95"]),
                    float(spec["max_gain"]),
                    float(spec["saturation"]),
                    is_pure_emissive=is_pure_emissive,
                )
                t_idx = add_image_texture(builder, img_b, mime, Path(base_entry[0]).stem + "_baseColor")
                tex_cache[ckey] = (t_idx, amode, acut)
            t_idx, amode, acut = tex_cache[ckey]  # type: ignore[misc]
            btex: dict[str, int] = {"index": t_idx}
            if getattr(base_entry[1], "uvSource", 0) == 1 and has_uv1:
                btex["texCoord"] = 1
            pbr["baseColorTexture"] = btex
            if amode != "OPAQUE":
                gmat["alphaMode"] = amode
                gmat["doubleSided"] = True
                if acut is not None:
                    gmat["alphaCutoff"] = acut
        elif diff_entry and diff_entry[0] is None:
            col = getattr(getattr(diff_entry[1], "color", None), "initValue", None)
            if col is not None:
                pbr["baseColorFactor"] = [
                    round(col.red / 255.0, 4),
                    round(col.green / 255.0, 4),
                    round(col.blue / 255.0, 4),
                    1.0,
                ]

        if spec_entry and spec_entry[0] and spec_entry[0] in extracted_dds:
            sp_path = extracted_dds[spec_entry[0]]
            sp_chan = spec_entry[1].colorChannelSetting
            mr_idx = get_tex(
                f"mr:{spec_entry[0]}:{sp_chan}:{race}:{is_organic_mat}",
                lambda p=sp_path, ch=sp_chan, r=race, org=is_organic_mat: build_calibrated_mr(p, ch, r, org),
                "image/jpeg",
                Path(spec_entry[0]).stem + "_mr",
            )
            mr_tex: dict[str, int] = {"index": mr_idx}
            if getattr(spec_entry[1], "uvSource", 0) == 1 and has_uv1:
                mr_tex["texCoord"] = 1
            pbr["metallicRoughnessTexture"] = mr_tex
            pbr["metallicFactor"] = 1.0
            pbr["roughnessFactor"] = 1.0

        if norm_entry and norm_entry[0] and norm_entry[0] in extracted_dds:
            nm_path = extracted_dds[norm_entry[0]]
            nm_idx = get_tex(
                f"norm:{norm_entry[0]}",
                lambda p=nm_path: build_calibrated_normal(p),
                "image/jpeg",
                Path(norm_entry[0]).stem + "_normal",
            )
            nm_tex: dict[str, object] = {"index": nm_idx, "scale": 1.0}
            if getattr(norm_entry[1], "uvSource", 0) == 1 and has_uv1:
                nm_tex["texCoord"] = 1
            gmat["normalTexture"] = nm_tex

        if emis_entry:
            if emis_entry[0] and emis_entry[0] in extracted_dds:
                em_path = extracted_dds[emis_entry[0]]
                em_idx = get_tex(
                    f"emis:{emis_entry[0]}",
                    lambda p=em_path: build_calibrated_emissive(p),
                    "image/jpeg",
                    Path(emis_entry[0]).stem + "_emissive",
                )
                em_tex: dict[str, int] = {"index": em_idx}
                if getattr(emis_entry[1], "uvSource", 0) == 1 and has_uv1:
                    em_tex["texCoord"] = 1
                gmat["emissiveTexture"] = em_tex
                gmat["emissiveFactor"] = [1.0, 1.0, 1.0]
            elif emis_entry[0] is None:
                col = getattr(getattr(emis_entry[1], "color", None), "initValue", None)
                if col is not None:
                    gmat["emissiveFactor"] = [
                        round(col.red / 255.0, 4),
                        round(col.green / 255.0, 4),
                        round(col.blue / 255.0, 4),
                    ]

        mat_idx = len(gltf_materials)
        gltf_materials.append(gmat)
        mref_to_gltf_mat[mref_idx] = mat_idx

    pos_all = np.empty((num_verts, 3), dtype=np.float32)
    nrm_all = np.empty((num_verts, 3), dtype=np.float32)
    uv0_all = np.empty((num_verts, 2), dtype=np.float32)
    uv1_all = np.empty((num_verts, 2), dtype=np.float32) if has_uv1 else None
    bl_idx_all = np.empty((num_verts, 4), dtype=np.uint16)
    bw_raw_all = np.empty((num_verts, 4), dtype=np.float32)

    for vi, v in enumerate(m3_verts):
        pos_all[vi] = [v.position.x, v.position.z, -v.position.y]
        nx, ny, nz = v.normal.x, v.normal.z, -v.normal.y
        nl = (nx * nx + ny * ny + nz * nz) ** 0.5
        nrm_all[vi] = [nx / nl, ny / nl, nz / nl] if nl > 1e-6 else [0.0, 1.0, 0.0]
        uv0_all[vi] = [v.uv0.x, v.uv0.y] if has_uv0 else [0.0, 0.0]
        if has_uv1 and uv1_all is not None:
            uv1_all[vi] = [v.uv1.x, v.uv1.y]
        bl_idx_all[vi] = [v.boneLookupIndex0, v.boneLookupIndex1, v.boneLookupIndex2, v.boneLookupIndex3]
        bw_raw_all[vi] = [v.boneWeight0, v.boneWeight1, v.boneWeight2, v.boneWeight3]

    has_bones = len(model.bones) > 0 and len(model.absoluteInverseBoneRestPositions) == len(model.bones)

    primitives = []
    total_verts = 0
    total_tris = 0
    kept_region_slices = []

    for div in model.divisions:
        div_faces = np.asarray(div.faces, dtype=np.uint32)
        for obj in div.objects:
            if obj.materialReferenceIndex in skipped_mrefs:
                continue
            reg = div.regions[obj.regionIndex]
            if reg.numberOfVertices == 0 or reg.numberOfFaceVertexIndices < 3:
                continue

            v_start = reg.firstVertexIndex
            v_end = v_start + reg.numberOfVertices
            f_start = reg.firstFaceVertexIndexIndex
            f_end = f_start + reg.numberOfFaceVertexIndices

            local_indices = div_faces[f_start:f_end].copy()
            if reg.structureDescription.structureVersion <= 2:
                local_indices = local_indices - v_start
            tris = local_indices.reshape(-1, 3)
            valid = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])
            valid &= (tris[:, 0] < reg.numberOfVertices) & (tris[:, 1] < reg.numberOfVertices) & (tris[:, 2] < reg.numberOfVertices)
            tris = tris[valid]
            if len(tris) == 0:
                continue

            sub_pos = pos_all[v_start:v_end]
            sub_nrm = nrm_all[v_start:v_end]
            uvw_mult = float(getattr(reg, "uvwMult", 16.0) or 16.0)
            uvw_off = float(getattr(reg, "uvwOffset", 0.0) or 0.0)
            sub_uv0 = (uv0_all[v_start:v_end] * (uvw_mult / 16.0) / 2048.0 + uvw_off).astype(np.float32)

            attrs = {
                "POSITION": builder.add_accessor(sub_pos, "VEC3", 5126, target=34962, with_minmax=True),
                "NORMAL": builder.add_accessor(sub_nrm, "VEC3", 5126, target=34962),
                "TEXCOORD_0": builder.add_accessor(sub_uv0, "VEC2", 5126, target=34962),
            }
            if has_uv1 and uv1_all is not None:
                sub_uv1 = (uv1_all[v_start:v_end] * (uvw_mult / 16.0) / 2048.0 + uvw_off).astype(np.float32)
                attrs["TEXCOORD_1"] = builder.add_accessor(sub_uv1, "VEC2", 5126, target=34962)

            if has_bones:
                bone_lookup = np.asarray(
                    model.boneLookup[reg.firstBoneLookupIndex : reg.firstBoneLookupIndex + reg.numberOfBoneLookupIndices],
                    dtype=np.uint16,
                )
                sub_bl = bl_idx_all[v_start:v_end]
                sub_bw = bw_raw_all[v_start:v_end].copy()
                if len(bone_lookup) > 0:
                    joints = bone_lookup[np.minimum(sub_bl, len(bone_lookup) - 1)].astype(np.uint16)
                else:
                    joints = np.zeros_like(sub_bl, dtype=np.uint16)
                joints = np.where(sub_bw > 0, joints, 0).astype(np.uint16)
                w_sum = sub_bw.sum(axis=1, keepdims=True)
                no_w = w_sum[:, 0] <= 1e-6
                sub_bw[no_w] = [1.0, 0.0, 0.0, 0.0]
                w_sum[no_w] = 1.0
                weights = (sub_bw / w_sum).astype(np.float32)
                attrs["JOINTS_0"] = builder.add_accessor(joints, "VEC4", 5123, target=34962)
                attrs["WEIGHTS_0"] = builder.add_accessor(weights, "VEC4", 5126, target=34962)
                if obj.materialReferenceIndex in all_kept_mrefs:
                    used_v = np.unique(tris.reshape(-1))
                    kept_region_slices.append((sub_pos[used_v], joints[used_v], weights[used_v]))

            if reg.numberOfVertices <= 65535:
                idx_acc = builder.add_accessor(tris.reshape(-1).astype(np.uint16), "SCALAR", 5123, target=34963)
            else:
                idx_acc = builder.add_accessor(tris.reshape(-1).astype(np.uint32), "SCALAR", 5125, target=34963)

            primitives.append(
                {
                    "attributes": attrs,
                    "indices": idx_acc,
                    "material": mref_to_gltf_mat[obj.materialReferenceIndex],
                    "mode": 4,
                }
            )
            total_verts += reg.numberOfVertices
            total_tris += len(tris)

    nodes: list[dict] = [
        {
            "name": hero_id,
            "children": [1],
            "extras": {
                "source": "StarCraft II 3.1.4 StoryMode M3",
                "placeholder": "PLACEHOLDER_SC2",
                "heightAxis": "+Y",
                "faceAxis": "+Z",
            },
        },
        {"name": f"{hero_id}_Mesh", "mesh": 0},
    ]

    gltf_skins = []
    gltf_animations = []
    ibms_f64 = []

    if has_bones:
        joint_offset = 2
        num_bones = len(model.bones)
        joint_indices = [joint_offset + i for i in range(num_bones)]
        nodes[1]["skin"] = 0

        used_names: set[str] = set()
        bone_names: list[str] = []
        for bi, b in enumerate(model.bones):
            raw = (b.name or f"Bone_{bi}").replace("\x00", "").strip()
            nm = raw
            suf = 1
            while nm in used_names:
                nm = f"{raw}_{suf}"
                suf += 1
            used_names.add(nm)
            bone_names.append(nm)

        bone_children: list[list[int]] = [[] for _ in range(num_bones)]
        root_joints: list[int] = []
        for bi, b in enumerate(model.bones):
            gidx = joint_offset + bi
            if 0 <= b.parent < num_bones and b.parent != bi:
                bone_children[b.parent].append(gidx)
            else:
                root_joints.append(gidx)

        for bi, b in enumerate(model.bones):
            bnode: dict[str, object] = {
                "name": bone_names[bi],
                "translation": convert_vec3_m3_to_gltf(b.location.initValue),
                "rotation": convert_quat_m3_to_gltf(b.rotation.initValue),
                "scale": convert_scale_m3_to_gltf(b.scale.initValue),
            }
            if bone_children[bi]:
                bnode["children"] = list(bone_children[bi])
            nodes.append(bnode)
        nodes[0]["children"].extend(root_joints)

        ibm_col = np.empty((num_bones, 16), dtype=np.float32)
        for bi, iref in enumerate(model.absoluteInverseBoneRestPositions):
            mm = iref.matrix
            M_m3 = np.array(
                [
                    [mm.x.x, mm.y.x, mm.z.x, mm.w.x],
                    [mm.x.y, mm.y.y, mm.z.y, mm.w.y],
                    [mm.x.z, mm.y.z, mm.z.z, mm.w.z],
                    [mm.x.w, mm.y.w, mm.z.w, mm.w.w],
                ],
                dtype=np.float64,
            )
            M_gltf = C_MAT @ M_m3 @ C_MAT.T
            ibms_f64.append(M_gltf)
            ibm_col[bi] = M_gltf.T.reshape(16).astype(np.float32)

        ibm_acc = builder.add_accessor(ibm_col, "MAT4", 5126)
        skin_obj: dict[str, object] = {
            "name": f"{hero_id}_Skin",
            "joints": joint_indices,
            "inverseBindMatrices": ibm_acc,
        }
        if root_joints:
            skin_obj["skeleton"] = root_joints[0]
        gltf_skins.append(skin_obj)

        bone_anim_ids = [
            (b.location.header.animId, b.rotation.header.animId, b.scale.header.animId)
            for b in model.bones
        ]
        used_clips: set[str] = set()
        for seq_idx, seq in enumerate(model.sequences):
            stg = model.sequenceTransformationGroups[seq_idx]
            start_ms = float(seq.animStartInMS)
            end_ms = float(seq.animEndInMS)
            if end_ms <= start_ms:
                continue
            anim_map = {}
            for stc_idx in stg.stcIndices:
                if 0 <= stc_idx < len(model.sequenceTransformationCollections):
                    stc = model.sequenceTransformationCollections[stc_idx]
                    kf_lists = [
                        stc.sdev, stc.sd2v, stc.sd3v, stc.sd4q, stc.sdcc, stc.sdr3,
                        stc.unknownRef8, stc.sds6, stc.sdu6, stc.unknownRef11,
                        stc.sdu3, stc.sdfg, stc.sdmb,
                    ]
                    for ai in range(len(stc.animIds)):
                        aid = stc.animIds[ai]
                        aref = stc.animRefs[ai]
                        atype, aindx = aref >> 16, aref & 0xFFFF
                        if atype in (2, 3) and aindx < len(kf_lists[atype]):
                            entry = kf_lists[atype][aindx]
                            if len(entry.frames) > 0 and len(entry.frames) == len(entry.keys):
                                anim_map[aid] = (entry.frames, entry.keys)

            samplers = []
            channels = []
            for bi, (loc_id, rot_id, sca_id) in enumerate(bone_anim_ids):
                target_node = joint_offset + bi
                if loc_id in anim_map:
                    frames, keys = anim_map[loc_id]
                    pairs = sorted(zip(frames, keys), key=lambda x: x[0])
                    times = np.array([max(0.0, (t - start_ms) / 1000.0) for t, _ in pairs], dtype=np.float32)
                    vals = np.array([convert_vec3_m3_to_gltf(k) for _, k in pairs], dtype=np.float32)
                    s_idx = len(samplers)
                    samplers.append({
                        "input": builder.add_accessor(times, "SCALAR", 5126, with_minmax=True),
                        "output": builder.add_accessor(vals, "VEC3", 5126),
                        "interpolation": "LINEAR",
                    })
                    channels.append({"sampler": s_idx, "target": {"node": target_node, "path": "translation"}})
                if rot_id in anim_map:
                    frames, keys = anim_map[rot_id]
                    pairs = sorted(zip(frames, keys), key=lambda x: x[0])
                    times = np.array([max(0.0, (t - start_ms) / 1000.0) for t, _ in pairs], dtype=np.float32)
                    q_list = []
                    prev_q = None
                    for _, k in pairs:
                        q = np.array(convert_quat_m3_to_gltf(k), dtype=np.float32)
                        if prev_q is not None and float(np.dot(prev_q, q)) < 0.0:
                            q = -q
                        prev_q = q
                        q_list.append(q)
                    s_idx = len(samplers)
                    samplers.append({
                        "input": builder.add_accessor(times, "SCALAR", 5126, with_minmax=True),
                        "output": builder.add_accessor(np.asarray(q_list, dtype=np.float32), "VEC4", 5126),
                        "interpolation": "LINEAR",
                    })
                    channels.append({"sampler": s_idx, "target": {"node": target_node, "path": "rotation"}})
                if sca_id in anim_map:
                    frames, keys = anim_map[sca_id]
                    pairs = sorted(zip(frames, keys), key=lambda x: x[0])
                    times = np.array([max(0.0, (t - start_ms) / 1000.0) for t, _ in pairs], dtype=np.float32)
                    vals = np.array([convert_scale_m3_to_gltf(k) for _, k in pairs], dtype=np.float32)
                    s_idx = len(samplers)
                    samplers.append({
                        "input": builder.add_accessor(times, "SCALAR", 5126, with_minmax=True),
                        "output": builder.add_accessor(vals, "VEC3", 5126),
                        "interpolation": "LINEAR",
                    })
                    channels.append({"sampler": s_idx, "target": {"node": target_node, "path": "scale"}})

            if channels:
                cname = (seq.name or f"Stand_{seq_idx}").strip()
                while cname in used_clips:
                    cname += "_alt"
                used_clips.add(cname)
                gltf_animations.append({"name": cname, "samplers": samplers, "channels": channels})

    # Recursive memoized forward-kinematics evaluation at frame 0 of `primary_clip`
    seq0 = model.sequences[0]
    stg0 = model.sequenceTransformationGroups[0]
    amap0 = {}
    for stc_idx in stg0.stcIndices:
        if 0 <= stc_idx < len(model.sequenceTransformationCollections):
            stc = model.sequenceTransformationCollections[stc_idx]
            kf_lists = [
                stc.sdev, stc.sd2v, stc.sd3v, stc.sd4q, stc.sdcc, stc.sdr3,
                stc.unknownRef8, stc.sds6, stc.sdu6, stc.unknownRef11,
                stc.sdu3, stc.sdfg, stc.sdmb,
            ]
            for ai in range(len(stc.animIds)):
                aid, aref = stc.animIds[ai], stc.animRefs[ai]
                atype, aindx = aref >> 16, aref & 0xFFFF
                if atype in (2, 3) and aindx < len(kf_lists[atype]) and len(kf_lists[atype][aindx].frames) > 0:
                    pairs = sorted(zip(kf_lists[atype][aindx].frames, kf_lists[atype][aindx].keys), key=lambda x: x[0])
                    amap0[aid] = pairs[0][1]

    local_mats = []
    for bi, b in enumerate(model.bones):
        local_mats.append(
            trs_to_mat4(
                convert_vec3_m3_to_gltf(amap0.get(b.location.header.animId, b.location.initValue)),
                convert_quat_m3_to_gltf(amap0.get(b.rotation.header.animId, b.rotation.initValue)),
                convert_scale_m3_to_gltf(amap0.get(b.scale.header.animId, b.scale.initValue)),
            )
        )

    world_cache: dict[int, np.ndarray] = {}

    def get_world(bi: int, visiting: set[int]) -> np.ndarray:
        if bi in world_cache:
            return world_cache[bi]
        p = model.bones[bi].parent
        if 0 <= p < len(model.bones) and p != bi and p not in visiting:
            visiting.add(bi)
            W = get_world(p, visiting) @ local_mats[bi]
        else:
            W = local_mats[bi]
        world_cache[bi] = W
        return W

    skin_mats = np.array([get_world(bi, set()) @ ibms_f64[bi] for bi in range(len(model.bones))])
    posed_chunks = []
    for sub_pos, joints, weights in kept_region_slices:
        sub_p4 = np.hstack([sub_pos.astype(np.float64), np.ones((len(sub_pos), 1), dtype=np.float64)])
        posed = np.zeros((len(sub_pos), 3), dtype=np.float64)
        for k in range(4):
            posed += np.einsum("nij,nj->ni", skin_mats[joints[:, k]], sub_p4)[:, :3] * weights[:, k : k + 1]
        posed_chunks.append(posed)

    P = np.vstack(posed_chunks)
    p_min = P.min(axis=0)
    p_max = P.max(axis=0)
    cx = float((p_min[0] + p_max[0]) * 0.5)
    min_y = float(p_min[1])
    cz = float((p_min[2] + p_max[2]) * 0.5)
    height = float(p_max[1] - p_min[1])
    width = float(p_max[0] - p_min[0])
    depth = float(p_max[2] - p_min[2])

    gltf_root: dict[str, object] = {
        "asset": {
            "version": "2.0",
            "generator": "Faultline StoryMode High-Poly UI Converter (PLACEHOLDER_SC2)",
        },
        "scene": 0,
        "scenes": [{"name": hero_id, "nodes": [0]}],
        "nodes": nodes,
        "meshes": [{"name": hero_id, "primitives": primitives}],
        "materials": gltf_materials,
    }
    if gltf_skins:
        gltf_root["skins"] = gltf_skins
    if gltf_animations:
        gltf_root["animations"] = gltf_animations

    out_glb = MODEL_OUT_DIR / f"{hero_id}.glb"
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    glb_bytes = builder.pack_glb(gltf_root)
    out_glb.write_bytes(glb_bytes)

    pack_ts = PACK_OUT_DIR / f"model-{hero_id}.ts"
    pack_ts.parent.mkdir(parents=True, exist_ok=True)
    pack_ts.write_text(
        f"// PLACEHOLDER_SC2: Lazy StoryMode High-Poly 3D GLB pack for {hero_id}\n"
        f"import bytes from '../../../../assets/placeholder-sc2/terran/models/{hero_id}.glb'\n"
        f"export default bytes\n",
        encoding="utf-8",
    )

    return {
        "id": hero_id,
        "race": race,
        "slot": spec["slot"],
        "title": spec["title"],
        "packPath": f"presentation/sc2/packs/model-{hero_id}.js",
        "primaryClip": gltf_animations[0]["name"] if gltf_animations else seq0.name,
        "clips": [a["name"] for a in gltf_animations],
        "posedOrigin": [round(cx, 4), round(min_y, 4), round(cz, 4)],
        "posedSize": [round(width, 4), round(height, 4), round(depth, 4)],
        "alignYaw": round(float(spec["align_yaw"]), 4),
        "targetHeight": round(float(spec["target_height"]), 2),
        "slotX": round(float(spec.get("slot_x", -11.4 if spec["slot"] == "left" else 11.8)), 2),
        "slotZ": round(float(spec.get("slot_z", 2.4 if spec["slot"] == "left" else -2.2)), 2),
        "triangles": total_tris,
        "vertices": total_verts,
        "sizeKB": round(len(glb_bytes) / 1024.0, 1),
    }


def write_manifest(entries: list[dict]) -> None:
    by_race: dict[str, dict[str, dict]] = {"terran": {}, "zerg": {}, "protoss": {}}
    for e in entries:
        by_race[e["race"]][e["slot"]] = e

    keep_fields = (
        "id",
        "title",
        "packPath",
        "primaryClip",
        "clips",
        "posedOrigin",
        "posedSize",
        "alignYaw",
        "targetHeight",
        "slotX",
        "slotZ",
        "triangles",
    )
    ts_lines = [
        "// PLACEHOLDER_SC2: Auto-generated by tools/sc2/build_storymode_ui_packs.py",
        "// High-poly StarCraft II StoryMode 3D hero manifest for the out-of-game UI stage.",
        "",
        "export type StoryModeHeroSpec = {",
        "  readonly id: string",
        "  readonly title: string",
        "  readonly packPath: string",
        "  readonly primaryClip: string",
        "  readonly clips: readonly string[]",
        "  readonly posedOrigin: readonly [number, number, number]",
        "  readonly posedSize: readonly [number, number, number]",
        "  readonly alignYaw: number",
        "  readonly targetHeight: number",
        "  readonly slotX: number",
        "  readonly slotZ: number",
        "  readonly triangles: number",
        "}",
        "",
        "export const STORYMODE_UI_HEROES: Record<'terran' | 'zerg' | 'protoss', {readonly left: StoryModeHeroSpec, readonly right: StoryModeHeroSpec}> = "
        + json.dumps(
            {
                race: {
                    slot: {k: v for k, v in info.items() if k in keep_fields}
                    for slot, info in slots.items()
                }
                for race, slots in by_race.items()
            },
            ensure_ascii=False,
            indent=2,
        )
        + " as const",
        "",
    ]
    MANIFEST_OUT.write_text("\n".join(ts_lines), encoding="utf-8")


def main() -> None:
    resolver = CascAssetResolver()
    results = []
    for spec in STORYMODE_HERO_SPECS:
        res = convert_storymode_hero(spec, resolver)
        results.append(res)
        print(
            f"[OK] {res['id']:16s} ({res['race']:7s} {res['slot']:5s}) | "
            f"tris={res['triangles']:5d} | size={res['sizeKB']:6.1f} KB | "
            f"origin={res['posedOrigin']} | size={res['posedSize']} | yaw={res['alignYaw']:+.3f} | targetH={res['targetHeight']}"
        )
    write_manifest(results)
    print(f"\nWrote manifest: {MANIFEST_OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
