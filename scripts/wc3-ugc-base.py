#!/usr/bin/env python3
"""Build local-only Classic WC3 Campaign / Creep / Neutral / Doodad model, texture, and icon packs
for built-in Warcraft III UGC maps (PLACEHOLDER_WC3).

Reads referenced non-embedded .mdx/.mdl paths, external .blp skin textures of map-embedded .mdx models,
and non-embedded BTN*.blp command icons from src/presentation/maps/packs/pack-wc3-ugc.ts, extracts them
from 参考/wc3-casc (war3.w3mod:), and writes cached runtime artifacts to .work/wc3/ugc-base/:
- models/<slug>.glb.gz (Classic SD meshes with dynamic ORM alpha team-color mask for field.mjs)
- textures.json (BLP1 Type 1 base64 skin textures for map-embedded custom .mdx rigs)
- icons.json (64x64 WebP data URLs for non-melee command buttons & portraits)
- index.json (versioned manifest mapping normalized model paths & stems -> model slugs)
"""
from __future__ import annotations

import base64
from concurrent.futures import ProcessPoolExecutor
import gzip
import io
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "参考"
CACHE = ROOT / ".work/wc3"
UGC_BASE = CACHE / "ugc-base"
MODELS_OUT = UGC_BASE / "models"
VERSION = 2

sys.path.insert(0, str(REF / "tools"))
import mdx_to_glb as mdx  # noqa: E402


# Exact 1-to-1 melee stems already served by wc3ModelPacks (kept in sync with catalog-ref.ts).
EXACT_MELEE_STEMS = {
    "heropaladin", "heroarchmage", "heromountainking", "herobloodelf",
    "footman", "militia", "knight", "rifleman", "priest",
    "sorceress", "bloodelfspellthief", "spellbreaker", "mortarteam",
    "flyingmachine", "gyrocopter", "gryphonrider", "dragonhawk",
    "siegetank", "steamtank", "peasant", "waterelemental", "phoenix",
    "workshop",
    "heroblademaster", "herofarseer", "herotaurenchieftain", "heroshadowhunter",
    "grunt", "headhunter", "berserker", "shaman", "witchdoctor",
    "spiritwalker", "raider", "wolfrider", "kodobeast", "kotobeast",
    "windrider", "wyvernrider", "trollbatrider", "battroll",
    "tauren", "catapult", "demolisher", "peon",
    "watchtower", "voodoolounge",
    "herodeathknight", "herolich", "herodreadlord", "herocryptlord",
    "acolyte", "ghoul", "cryptfiend", "gargoyle", "abomination",
    "meatwagon", "necromancer", "banshee", "frostwyrm",
    "obsidianstatue", "shade", "skeletonwarrior", "skeleton",
    "skeletalarcher", "skeletonmage", "ziggurat",
    "herodemonhunter", "herokeeperofthegrove", "heromoonpriestess", "herowarden",
    "wisp", "archer", "huntress", "dryad", "druidoftheclaw",
    "druidofthetalon", "mountaingiant", "hippogryph", "chimaera",
    "faeriedragon", "glaivethrower", "treant", "vengeance",
    "treeoflife", "ancientprotector",
    "beastmaster", "pandarenbrewmaster", "stormpandarenbrewmaster",
    "earthpandarenbrewmaster", "firepandarenbrewmaster", "darkranger",
    "nagaseawitch", "heronagaseawitch", "pitlord", "heropitlord",
    "firelord", "heroflamelord", "herotinker", "goblinchemist",
    "herogoblinalchemist", "darktrollshadowpriest", "foresttrollshadowpriest",
    "infernal", "tornado", "goblinzeppelin", "goblinsapper",
}

# Stock neutral buildings that preplaced .doo units spawn without w3u overrides.
STOCK_NEUTRAL_MODEL_PATHS = [
    r"Buildings\Other\WayGate\WayGate.mdl",
    r"Buildings\Other\Tavern\Tavern.mdl",
    r"Buildings\Other\FountainOfLife\FountainOfHealth.mdl",
    r"Buildings\Other\FountainOfMana\FountainOfMana.mdl",
    r"Buildings\Other\Merchant\Merchant.mdl",
    r"Buildings\Other\Marketplace\Marketplace.mdl",
]


class PrivateResolver(mdx.Wc3CascResolver):
    """Extract missing CASC files strictly into .work/wc3/raw, never mutating 参考/."""
    def ensure_extracted(self, paths):
        raw_root = CACHE / "raw"
        raw_root.mkdir(parents=True, exist_ok=True)
        wanted = {p for p in paths if p}
        found = {}
        for key in wanted:
            if (mdx.CACHE_DIR / key).is_file():
                found[key] = mdx.CACHE_DIR / key
            elif (raw_root / key).is_file():
                found[key] = raw_root / key
        missing = sorted(wanted - found.keys())
        if missing:
            with TemporaryDirectory(dir=CACHE) as temp:
                req = Path(temp) / "list.txt"
                req.write_text("\n".join(missing) + "\n")
                subprocess.run(
                    [str(mdx.CASC_TOOL), "batch", str(mdx.CASC_DIR), str(req), temp],
                    check=True,
                    stdout=subprocess.DEVNULL,
                )
                for key in missing:
                    extracted = Path(temp) / key
                    if extracted.is_file():
                        dst = raw_root / key
                        dst.parent.mkdir(parents=True, exist_ok=True)
                        extracted.replace(dst)
                        found[key] = dst
        return found


# Per-worker state for attaching dynamic team-color ORM textures to Classic SD GLBs
_pending_team_orms: dict[bytes, bytes] = {}
_orig_add_png_texture = mdx.GlbBuilder.add_png_texture
_orig_pack_glb = mdx.GlbBuilder.pack_glb


def _build_sd_albedo_with_team_orm(
    diff_path: Path,
    filter_mode: int,
    over_team_color: bool,
    team_color_rgb: np.ndarray | None,
    max_tex_size: int = 0,
) -> tuple[bytes, str, float | None]:
    im = Image.open(diff_path).convert("RGBA")
    if max_tex_size > 0 and max(im.size) > max_tex_size:
        im.thumbnail((max_tex_size, max_tex_size), Image.Resampling.LANCZOS)
    rgba = np.array(im, dtype=np.float32) / 255.0
    rgb = rgba[:, :, :3]
    alpha = rgba[:, :, 3]

    if over_team_color:
        # Neutral mid-luminance ~155/255 in transparent team-color regions so field.mjs
        # dye.mul(light) renders crisp saturated blue/red/gold team color!
        neutral = 155.0 / 255.0
        comp_rgb = rgb * alpha[:, :, None] + neutral * (1.0 - alpha[:, :, None])
        out = np.empty((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
        out[:, :, :3] = np.clip(np.rint(comp_rgb * 255.0), 0, 255).astype(np.uint8)
        out[:, :, 3] = 255
        albedo_png = mdx.image_to_png_bytes(out, "RGBA", 0)

        orm = np.empty_like(out)
        orm[:, :, 0] = 255
        orm[:, :, 1] = 205
        orm[:, :, 2] = 12
        orm[:, :, 3] = np.clip(np.rint((1.0 - alpha) * 255.0), 0, 255).astype(np.uint8)
        orm_png = mdx.image_to_png_bytes(orm, "RGBA", 0)
        _pending_team_orms[albedo_png] = orm_png
        return albedo_png, "OPAQUE", None

    if filter_mode == 0:
        out_a = np.ones_like(alpha)
        alpha_mode, cutoff = "OPAQUE", None
    elif filter_mode == 1:
        out_a = alpha
        alpha_mode, cutoff = "MASK", 0.65
    elif filter_mode in (3, 4):
        out_a = np.clip(np.max(rgb, axis=2), 0.0, 1.0)
        alpha_mode, cutoff = "BLEND", None
    else:
        out_a = alpha
        alpha_mode, cutoff = "BLEND", None

    out = np.empty((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.rint(rgb * 255.0), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.rint(out_a * 255.0), 0, 255).astype(np.uint8)
    return mdx.image_to_png_bytes(out, "RGBA", 0), alpha_mode, cutoff


def _build_solid_team_albedo_with_orm(_rgb: np.ndarray) -> bytes:
    alb = np.zeros((4, 4, 4), dtype=np.uint8)
    alb[:, :, :3] = 185
    alb[:, :, 3] = 255
    albedo_png = mdx.image_to_png_bytes(alb, "RGBA", 0)

    orm = np.zeros((4, 4, 4), dtype=np.uint8)
    orm[:, :, 0] = 255
    orm[:, :, 1] = 200
    orm[:, :, 2] = 12
    orm[:, :, 3] = 255
    orm_png = mdx.image_to_png_bytes(orm, "RGBA", 0)
    _pending_team_orms[albedo_png] = orm_png
    return albedo_png


def _patched_add_png_texture(self: mdx.GlbBuilder, png_bytes: bytes, name: str) -> int:
    tex_idx = _orig_add_png_texture(self, png_bytes, name)
    if png_bytes in _pending_team_orms:
        orms = getattr(self, "_team_orms", None)
        if orms is None:
            orms = {}
            setattr(self, "_team_orms", orms)
        orms[tex_idx] = (_pending_team_orms[png_bytes], f"{name}_orm")
    return tex_idx


def _patched_eval_step_alpha_at(static_a: float, kgao_keys: list[tuple[int, float]] | None, t_ms: int) -> float:
    if not kgao_keys:
        return static_a
    cur = static_a
    for kt, kv in kgao_keys:
        if kt <= t_ms:
            cur = kv
        else:
            break
    return cur


def _patched_clip_mdx_track(
    keys: list[tuple[int, tuple]],
    start_ms: int,
    end_ms: int,
    conv_fn,
    default_rest_val: np.ndarray,
    is_quat: bool = False,
) -> tuple[np.ndarray, np.ndarray] | None:
    if not keys or end_ms <= start_ms:
        return None
    dur_s = max(1e-4, (end_ms - start_ms) / 1000.0)
    inside = [(t, np.asarray(conv_fn(v), dtype=np.float32)) for t, v in keys if start_ms <= t <= end_ms]
    if not inside:
        return None
    out: list[tuple[float, np.ndarray]] = []
    if inside[0][0] > start_ms:
        out.append((0.0, inside[0][1].copy()))
    for t, v in inside:
        ts = round((t - start_ms) / 1000.0, 5)
        if out and abs(out[-1][0] - ts) < 1e-5:
            out[-1] = (ts, v)
        else:
            out.append((ts, v))
    if inside[-1][0] < end_ms:
        out.append((round(dur_s, 5), inside[-1][1].copy()))
    if is_quat:
        for i in range(1, len(out)):
            if float(np.dot(out[i - 1][1], out[i][1])) < 0.0:
                out[i] = (out[i][0], -out[i][1])
    times = np.array([x[0] for x in out], dtype=np.float32)
    vals = np.stack([x[1] for x in out], axis=0).astype(np.float32)
    return times, vals


def _build_radial_team_glow_pngs() -> tuple[bytes, bytes]:
    size = 64
    yy, xx = np.mgrid[0:size, 0:size]
    cx = (size - 1) * 0.5
    nx = (xx - cx) / cx
    ny = (yy - cx) / cx
    r2 = nx * nx + ny * ny
    alpha = np.where(r2 >= 0.92, 0.0, np.exp(-r2 * 5.2) * (1.0 - np.clip(r2 / 0.92, 0.0, 1.0)) * 0.62)
    alb = np.empty((size, size, 4), dtype=np.uint8)
    alb[:, :, :3] = 195
    alb[:, :, 3] = np.clip(np.rint(alpha * 255.0), 0, 255).astype(np.uint8)
    alb[0, :, 3] = alb[-1, :, 3] = alb[:, 0, 3] = alb[:, -1, 3] = 0

    orm = np.empty((size, size, 4), dtype=np.uint8)
    orm[:, :, 0] = 255
    orm[:, :, 1] = 200
    orm[:, :, 2] = 0
    orm[:, :, 3] = 255
    return mdx.image_to_png_bytes(alb, "RGBA", 0), mdx.image_to_png_bytes(orm, "RGBA", 0)


_RADIAL_GLOW_ALB, _RADIAL_GLOW_ORM = _build_radial_team_glow_pngs()


def _patched_pack_glb(self: mdx.GlbBuilder, gltf_dict: dict) -> bytes:
    orms = getattr(self, "_team_orms", None)
    orm_tex_cache: dict[int, int] = {}
    glow_pair: tuple[int, int] | None = None
    for mat in gltf_dict.get("materials", []):
        pbr = mat.get("pbrMetallicRoughness")
        if not pbr:
            continue
        # ReplaceableId == 2 (TeamGlow): replace untextured flat rectangle with soft radial Gaussian glow + dynamic team ORM!
        if mat.get("alphaMode") == "BLEND" and "baseColorTexture" not in pbr and "baseColorFactor" in pbr:
            if glow_pair is None:
                g_alb_idx = _orig_add_png_texture(self, _RADIAL_GLOW_ALB, "TeamGlow_Radial")
                g_orm_idx = _orig_add_png_texture(self, _RADIAL_GLOW_ORM, "TeamGlow_Radial_orm")
                glow_pair = (g_alb_idx, g_orm_idx)
            pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
            pbr["baseColorTexture"] = {"index": glow_pair[0]}
            pbr["metallicRoughnessTexture"] = {"index": glow_pair[1]}
            mat["doubleSided"] = True
            continue
        if orms and "metallicRoughnessTexture" not in pbr:
            b_idx = pbr.get("baseColorTexture", {}).get("index")
            if b_idx in orms:
                if b_idx not in orm_tex_cache:
                    orm_bytes, orm_name = orms[b_idx]
                    orm_tex_cache[b_idx] = _orig_add_png_texture(self, orm_bytes, orm_name)
                pbr["metallicRoughnessTexture"] = {"index": orm_tex_cache[b_idx]}
    return _orig_pack_glb(self, gltf_dict)


_worker_resolver: PrivateResolver | None = None


def _init_worker():
    global _worker_resolver
    mdx.eval_step_alpha_at = _patched_eval_step_alpha_at
    mdx.clip_mdx_track = _patched_clip_mdx_track
    mdx.build_sd_albedo = _build_sd_albedo_with_team_orm
    mdx.build_solid_rgba_png = _build_solid_team_albedo_with_orm
    mdx.GlbBuilder.add_png_texture = _patched_add_png_texture
    mdx.GlbBuilder.pack_glb = _patched_pack_glb
    _worker_resolver = PrivateResolver()


def _convert_one(job: tuple[str, Path, bool]) -> tuple[str, bool, str]:
    slug, mdx_file, is_hd = job
    out_gz = MODELS_OUT / f"{slug}.glb.gz"
    if out_gz.is_file() and out_gz.stat().st_size > 24:
        return slug, True, "cached"
    _pending_team_orms.clear()
    try:
        with TemporaryDirectory(dir=CACHE) as temp:
            glb_path = Path(temp) / f"{slug}.glb"
            tc = np.array([155.0 / 255.0, 155.0 / 255.0, 155.0 / 255.0], dtype=np.float32)
            mdx.convert_mdx_to_glb(
                mdx_path=mdx_file,
                model_label=slug,
                out_glb_path=glb_path,
                resolver=_worker_resolver,
                is_hd=is_hd,
                team_color_rgb=tc,
                unit_scale=0.375,
                target_lod=0,
                include_animations=True,
                max_tex_size=256,
            )
            gz_bytes = gzip.compress(glb_path.read_bytes(), compresslevel=6, mtime=0)
            tmp_gz = glb_path.with_suffix(".glb.gz")
            tmp_gz.write_bytes(gz_bytes)
            tmp_gz.replace(out_gz)
        return slug, True, f"{out_gz.stat().st_size // 1024}KB"
    except Exception as exc:
        # Particle-only spell/missile .mdx files have 0 triangle geosets; skip cleanly.
        return slug, False, str(exc)


def encode_blp1_paletted(im_rgba: Image.Image, max_size: int = 128) -> bytes:
    """Encode an RGBA image into compact Warcraft III BLP1 Type 1 (256-color BGRA palette + optional 8-bit alpha)."""
    im = im_rgba.convert("RGBA")
    if max_size > 0 and max(im.size) > max_size:
        im.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
    w, h = im.size
    arr = np.array(im, dtype=np.uint8)
    alpha = arr[:, :, 3]
    has_alpha = bool(alpha.min() < 250)

    rgb_im = Image.fromarray(arr[:, :, :3], mode="RGB")
    quant = rgb_im.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
    pal_raw = quant.getpalette() or [0] * 768
    if len(pal_raw) < 768:
        pal_raw = pal_raw + [0] * (768 - len(pal_raw))

    palette_bgra = bytearray(1024)
    for i in range(256):
        r = pal_raw[i * 3]
        g = pal_raw[i * 3 + 1]
        b = pal_raw[i * 3 + 2]
        palette_bgra[i * 4 + 0] = b
        palette_bgra[i * 4 + 1] = g
        palette_bgra[i * 4 + 2] = r
        palette_bgra[i * 4 + 3] = 0

    indices_bytes = np.array(quant, dtype=np.uint8).tobytes()
    alpha_bytes = alpha.tobytes() if has_alpha else b""
    mip0_offset = 156 + 1024
    mip0_size = len(indices_bytes) + len(alpha_bytes)

    offsets = [mip0_offset] + [0] * 15
    sizes = [mip0_size] + [0] * 15
    header = struct.pack(
        "<4sIIIIII16I16I",
        b"BLP1",
        1,  # Type 1 = Paletted
        8 if has_alpha else 0,
        w,
        h,
        5,
        1,
        *offsets,
        *sizes,
    )
    return header + bytes(palette_bgra) + indices_bytes + alpha_bytes


def collect_ugc_requirements() -> dict:
    """Invoke Node with --experimental-strip-types to extract exact model/icon/texture queries from pack-wc3-ugc.ts."""
    js = r"""
import WC3_UGC_PACKS from './src/presentation/maps/packs/pack-wc3-ugc.ts'
import {readPackedScenarioMap} from './src/platform/local-map.ts'

const models = new Set()
const icons = new Set()
const extTextures = new Set()

function scanMdxTextures(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.byteLength < 12) return []
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'MDLX') return []
  let off = 4
  const out = []
  while (off + 8 <= bytes.byteLength) {
    const tag = String.fromCharCode(bytes[off], bytes[off+1], bytes[off+2], bytes[off+3])
    const sz = dv.getUint32(off + 4, true)
    off += 8
    if (tag === 'TEXS') {
      for (let p = off; p + 268 <= off + sz; p += 268) {
        const rep = dv.getUint32(p, true)
        let end = p + 4
        while (end < p + 264 && bytes[end] !== 0) end++
        const str = Buffer.from(bytes.subarray(p + 4, end)).toString('utf8').trim()
        if (rep === 0 && str) out.push(str)
      }
    }
    off += sz
  }
  return out
}

for (const b64 of Object.values(WC3_UGC_PACKS)) {
  const data = await readPackedScenarioMap(Uint8Array.from(Buffer.from(b64, 'base64')), () => 0)
  const ugc = data.crosscraft?.ugc
  if (!ugc) continue
  const assetNorms = new Set(Object.keys(ugc.assets ?? {}).map(k => k.replace(/\//g, '\\').toLowerCase()))
  const assetBases = new Set([...assetNorms].map(k => k.split('\\').pop()))
  const hasAsset = p => {
    if (!p) return false
    let n = p.replace(/\//g, '\\').replace(/^\\+/, '').toLowerCase()
    if (n.endsWith('.mdl')) n = n.slice(0, -4) + '.mdx'
    return assetNorms.has(n) || assetBases.has(n.split('\\').pop())
  }
  for (const u of Object.values(ugc.units ?? {})) {
    if (u.modelPath && !hasAsset(u.modelPath)) models.add(u.modelPath)
    if (u.iconPath && !hasAsset(u.iconPath)) icons.add(u.iconPath)
  }
  for (const d of Object.values(ugc.destructables ?? {})) {
    if (d.modelPath && !hasAsset(d.modelPath)) models.add(d.modelPath)
  }
  for (const it of Object.values(ugc.items ?? {})) {
    if (it.iconPath && !hasAsset(it.iconPath)) icons.add(it.iconPath)
  }
  for (const ab of Object.values(ugc.abilities ?? {})) {
    if (ab.iconPath && !hasAsset(ab.iconPath)) icons.add(ab.iconPath)
  }
  for (const up of Object.values(ugc.upgrades ?? {})) {
    if (up.iconPath && !hasAsset(up.iconPath)) icons.add(up.iconPath)
  }
  for (const [apath, bytes] of Object.entries(ugc.assets ?? {})) {
    if (apath.toLowerCase().endsWith('.mdx')) {
      for (const tex of scanMdxTextures(bytes)) {
        if (!hasAsset(tex)) extTextures.add(tex)
      }
    }
  }
}
process.stdout.write(JSON.stringify({
  models: [...models],
  icons: [...icons],
  extTextures: [...extTextures],
}))
"""
    out = subprocess.check_output(
        ["node", "--experimental-strip-types", "-e", js],
        cwd=str(ROOT),
    )
    return json.loads(out.decode("utf-8"))


def normalize_model_key(raw: str) -> str:
    s = raw.strip().replace("/", "\\").lstrip("\\").lower()
    s = re.sub(r"\.(mdx|mdl)$", "", s)
    return s


def slugify(s: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")
    return cleaned or "model"


def main():
    UGC_BASE.mkdir(parents=True, exist_ok=True)
    MODELS_OUT.mkdir(parents=True, exist_ok=True)

    reqs = collect_ugc_requirements()
    resolver = PrivateResolver()

    # 1. Resolve non-melee Campaign / Creep / Neutral / Doodad models
    all_model_queries = list(reqs["models"]) + STOCK_NEUTRAL_MODEL_PATHS
    casc_to_slug: dict[str, str] = {}
    slug_used: set[str] = set()
    query_to_casc: dict[str, str] = {}
    casc_is_hd: dict[str, bool] = {}

    for raw_q in sorted(set(all_model_queries)):
        norm = normalize_model_key(raw_q)
        if not norm or norm in ("_", "none", "."):
            continue
        # Skip pure spell/missile/spawn effect paths and standard terrain trees
        if norm.startswith(("abilities\\", "objects\\spawnmodels\\", "sharedmodels\\", "doodads\\terrain\\")):
            if "outlandmushroomtree01" not in norm:
                continue
        if norm.endswith(("abominationexplosion", "infernalbirth")):
            continue
        stem = norm.rsplit("\\", 1)[-1]
        stem_base = re.sub(r"_v\d+$", "", stem)
        if stem in EXACT_MELEE_STEMS or stem_base in EXACT_MELEE_STEMS:
            continue

        # Try resolving in war3.w3mod: (prefer Classic SD for authentic UGC visual style & tiny pack size)
        target_try = norm.replace("\\", "/") + ".mdx"
        resolved = None
        for cand in (target_try, target_try[:-4] + "0.mdx", stem + ".mdx"):
            try:
                _, _, cp, is_hd = resolver.resolve_mdx_target(cand, prefer_sd=True)
                if cp:
                    resolved = (cp, is_hd)
                    break
            except FileNotFoundError:
                continue
        if not resolved:
            continue

        cp, is_hd = resolved
        if cp not in casc_to_slug:
            base_slug = slugify(Path(cp.split(":")[-1]).stem)
            slug = base_slug
            idx = 2
            while slug in slug_used:
                slug = f"{base_slug}_{idx}"
                idx += 1
            slug_used.add(slug)
            casc_to_slug[cp] = slug
            casc_is_hd[cp] = is_hd
        query_to_casc[norm] = cp

    pulled_mdxs = resolver.ensure_extracted(list(casc_to_slug.keys()))
    jobs = [
        (slug, pulled_mdxs[cp], casc_is_hd[cp])
        for cp, slug in sorted(casc_to_slug.items(), key=lambda kv: kv[1])
        if cp in pulled_mdxs
    ]

    valid_slugs: set[str] = set()
    if jobs:
        with ProcessPoolExecutor(max_workers=min(4, os.cpu_count() or 1), initializer=_init_worker) as pool:
            for slug, ok, msg in pool.map(_convert_one, jobs):
                if ok:
                    valid_slugs.add(slug)
                else:
                    print(f"[wc3-ugc-base] skipped non-mesh MDX {slug}: {msg}", flush=True)

    model_routes: dict[str, str] = {}
    for norm, cp in sorted(query_to_casc.items()):
        slug = casc_to_slug.get(cp)
        if not slug or slug not in valid_slugs:
            continue
        model_routes[norm] = slug
        stem = norm.rsplit("\\", 1)[-1]
        model_routes.setdefault(stem, slug)

    # 2. Extract & pack external war3.w3mod: skin textures referenced by map-embedded custom .mdx rigs
    tex_queries: dict[str, str] = {}
    for raw_tex in sorted(set(reqs["extTextures"])):
        norm_tex = raw_tex.strip().replace("/", "\\").lstrip("\\")
        low = norm_tex.lower()
        if low.startswith(("replaceabletextures\\teamcolor", "replaceabletextures\\teamglow", "replaceabletextures\\weather")):
            continue
        cp = resolver.resolve_texture_casc(norm_tex, prefer_hd=False)
        if cp:
            tex_queries[norm_tex] = cp

    pulled_tex = resolver.ensure_extracted(list(set(tex_queries.values())))
    encoded_by_cp: dict[str, str] = {}
    textures_map: dict[str, str] = {}
    for norm_tex, cp in sorted(tex_queries.items()):
        f = pulled_tex.get(cp)
        if not f or not f.is_file():
            continue
        if cp not in encoded_by_cp:
            try:
                im = Image.open(f).convert("RGBA")
                blp_bytes = encode_blp1_paletted(im, max_size=128)
                encoded_by_cp[cp] = base64.b64encode(blp_bytes).decode("ascii")
            except Exception:
                continue
        textures_map[norm_tex] = encoded_by_cp[cp]

    # 3. Extract & pack non-embedded command button icons (BTN*.blp / PASBTN*.blp -> 64x64 WebP data URLs)
    existing_icons: set[str] = set()
    for jf in ("media.json", "command-icons.json"):
        jp = CACHE / jf
        if jp.is_file():
            data = json.loads(jp.read_text())
            existing_icons.update(k.lower() for k in data.get("icons", {}).keys())

    icon_queries: dict[str, str] = {}
    for raw_icon in sorted(set(reqs["icons"])):
        stem = raw_icon.strip().replace("/", "\\").rsplit("\\", 1)[-1]
        stem = re.sub(r"\.(blp|tga|dds)$", "", stem, flags=re.IGNORECASE).lower()
        if not stem or stem in existing_icons:
            continue
        cp = resolver.resolve_texture_casc(raw_icon, prefer_hd=False)
        if cp:
            icon_queries[stem] = cp

    pulled_icons = resolver.ensure_extracted(list(set(icon_queries.values())))
    icons_map: dict[str, str] = {}
    for stem, cp in sorted(icon_queries.items()):
        f = pulled_icons.get(cp)
        if not f or not f.is_file():
            continue
        try:
            im = Image.open(f).convert("RGB")
            if im.size != (64, 64):
                im = im.resize((64, 64), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, format="WEBP", quality=82, method=4)
            icons_map[stem] = "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
        except Exception:
            continue

    (UGC_BASE / "textures.json").write_text(json.dumps(textures_map, sort_keys=True))
    (UGC_BASE / "icons.json").write_text(json.dumps(icons_map, sort_keys=True))
    (UGC_BASE / "index.json").write_text(
        json.dumps(
            {
                "version": VERSION,
                "slugs": sorted(valid_slugs),
                "routes": model_routes,
                "textureCount": len(textures_map),
                "iconCount": len(icons_map),
            },
            indent=2,
            sort_keys=True,
        )
    )
    print(
        f"PLACEHOLDER_WC3 · UGC base packs: {len(valid_slugs)} Classic SD rigs, "
        f"{len(textures_map)} MDX skin textures, {len(icons_map)} command icons",
        flush=True,
    )


if __name__ == "__main__":
    main()
