#!/usr/bin/env python3
"""PLACEHOLDER_SC2: Upgrade all 376 SC2 placeholder GLBs to instant Mip-0 Streaming:
  - Every texture > 16 KiB (both multi-owner and single-owner) is stored once as Tier-B WebP
    in assets/placeholder-sc2/terran/models/shared-tex/<hash16>.<ext> and grouped into lazy
    packs src/presentation/sc2/packs/shared-tex-*.ts.
  - Inside every .glb, that image slot embeds a crisp 64x64 Micro-WebP (~1-2.5 KiB) directly
    in bufferView (mimeType: 'image/webp') so GLTFLoader parses and renders the full 3D model
    on Frame 0 with ZERO blocking external texture requests, while recording
    image.extras = { hdUri: 'shared-tex/...', hdPack: 'presentation/sc2/packs/shared-tex-XXX.js' }
    for background Worker ImageBitmap decode and frame-budgeted GPU hot-swap.
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import io
import json
import os
import struct
from collections import defaultdict
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "assets/placeholder-sc2/terran/models"
SHARED_TEX_DIR = MODELS_DIR / "shared-tex"
PACKS_DIR = ROOT / "src/presentation/sc2/packs"

MAX_PACK_RAW_BYTES = 2_400_000  # ~2.4 MiB raw per HD texture shard for smooth incremental streaming
MICRO_THRESHOLD_BYTES = 16_384  # Textures <= 16 KiB stay full-res directly inside GLB
MICRO_MAX_SIDE = 64
DATA_NAME_TOKENS = ("normal", "_nm", "norm", "rough", "metal", "mr_", "_mr", "spec", "gloss", "ao", "mask")


def parse_glb(data: bytes) -> tuple[dict[str, Any], bytes]:
    magic, version, total_len = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or total_len != len(data):
        raise ValueError("Invalid GLB header")
    jlen, jtype = struct.unpack_from("<II", data, 12)
    if jtype != 0x4E4F534A:
        raise ValueError("Missing JSON chunk")
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    boff = 20 + jlen
    blen, btype = struct.unpack_from("<II", data, boff)
    if btype != 0x004E4942:
        raise ValueError("Missing BIN chunk")
    bin_chunk = data[boff + 8 : boff + 8 + blen]
    return gltf, bin_chunk


def build_glb(gltf: dict[str, Any], bin_data: bytes) -> bytes:
    pad_bin = (4 - (len(bin_data) % 4)) % 4
    if pad_bin:
        bin_data = bin_data + (b"\x00" * pad_bin)
    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(bin_data)

    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    pad_json = (4 - (len(json_bytes) % 4)) % 4
    if pad_json:
        json_bytes = json_bytes + (b" " * pad_json)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    header = struct.pack("<4sII", b"glTF", 2, total_len)
    jhdr = struct.pack("<II", len(json_bytes), 0x4E4F534A)
    bhdr = struct.pack("<II", len(bin_data), 0x004E4942)
    return header + jhdr + json_bytes + bhdr + bin_data


def collect_data_image_indices(gltf: dict[str, Any]) -> set[int]:
    textures = gltf.get("textures", [])
    data_indices: set[int] = set()

    def mark_tex(tex_info: dict[str, Any] | None) -> None:
        if not tex_info:
            return
        ti = tex_info.get("index")
        if ti is not None and 0 <= ti < len(textures):
            src = textures[ti].get("source")
            if src is not None:
                data_indices.add(src)

    for mat in gltf.get("materials", []):
        mark_tex(mat.get("normalTexture"))
        mark_tex(mat.get("occlusionTexture"))
        pbr = mat.get("pbrMetallicRoughness") or {}
        mark_tex(pbr.get("metallicRoughnessTexture"))
        exts = mat.get("extensions") or {}
        spec_ext = exts.get("KHR_materials_specular") or {}
        mark_tex(spec_ext.get("specularTexture"))
        sheen_ext = exts.get("KHR_materials_sheen") or {}
        mark_tex(sheen_ext.get("sheenRoughnessTexture"))

    return data_indices


def make_micro_webp(raw_hd: bytes, is_data: bool) -> bytes:
    img = Image.open(io.BytesIO(raw_hd))
    has_a = img.mode in ("RGBA", "LA") or ("transparency" in img.info)
    img = img.convert("RGBA" if has_a else "RGB")
    w, h = img.size
    if max(w, h) > MICRO_MAX_SIDE:
        scale = MICRO_MAX_SIDE / float(max(w, h))
        nw = max(4, int(round(w * scale)))
        nh = max(4, int(round(h * scale)))
        if has_a:
            # Resize RGB and A independently so A==0 team-mask pixels keep their underlying RGB shading in Frame-0 mips.
            rgb = img.convert("RGB").resize((nw, nh), Image.Resampling.BILINEAR)
            a = img.getchannel("A").resize((nw, nh), Image.Resampling.BILINEAR)
            r, g, b = rgb.split()
            img = Image.merge("RGBA", (r, g, b, a))
        else:
            img = img.resize((nw, nh), Image.Resampling.BILINEAR)

    buf = io.BytesIO()
    if is_data:
        img.save(buf, format="WEBP", lossless=True, exact=True, method=4)
    else:
        kw: dict[str, Any] = {"format": "WEBP", "quality": 80, "method": 4}
        if has_a:
            kw["alpha_quality"] = 95
            kw["exact"] = True
        img.save(buf, **kw)
    return buf.getvalue()


def process_unique_image(args: tuple[str, bytes, str, bool]) -> tuple[str, bytes, str, str, bytes]:
    """Returns (h16, hd_bytes, hd_mime, hd_ext, micro_webp_bytes)."""
    h16, raw, orig_mime, is_data = args
    if orig_mime == "image/webp":
        hd_bytes, hd_mime, ext = raw, "image/webp", ".webp"
    else:
        img = Image.open(io.BytesIO(raw))
        has_a = img.mode in ("RGBA", "LA") or ("transparency" in img.info)
        img = img.convert("RGBA" if has_a else "RGB")
        buf = io.BytesIO()
        if is_data:
            img.save(buf, format="WEBP", lossless=True, exact=True, method=5)
        else:
            kw: dict[str, Any] = {"format": "WEBP", "quality": 92, "method": 5}
            if has_a:
                kw["alpha_quality"] = 100
                kw["exact"] = True
            img.save(buf, **kw)
        wbytes = buf.getvalue()
        if len(wbytes) < len(raw):
            hd_bytes, hd_mime, ext = wbytes, "image/webp", ".webp"
        else:
            ext = ".jpg" if orig_mime == "image/jpeg" else ".png"
            hd_bytes, hd_mime = raw, orig_mime

    if len(hd_bytes) > MICRO_THRESHOLD_BYTES:
        micro_bytes = make_micro_webp(hd_bytes, is_data)
        if len(micro_bytes) >= len(hd_bytes) * 0.75:
            micro_bytes = b""
    else:
        micro_bytes = b""
    return h16, hd_bytes, hd_mime, ext, micro_bytes


def main() -> None:
    glb_files = sorted(p for p in MODELS_DIR.glob("*.glb") if p.is_file())
    print(f"Scanning {len(glb_files)} SC2 GLB files...")

    # Pre-load existing shared-tex files into memory before rewriting directory
    existing_shared: dict[str, bytes] = {}
    if SHARED_TEX_DIR.exists():
        for p in SHARED_TEX_DIR.iterdir():
            if p.is_file():
                existing_shared[f"shared-tex/{p.name}"] = p.read_bytes()

    raw_by_hash: dict[str, bytes] = {}
    mime_by_hash: dict[str, str] = {}
    is_data_by_hash: dict[str, bool] = defaultdict(bool)
    owners_by_hash: dict[str, set[str]] = defaultdict(set)
    model_image_hashes: dict[str, list[str]] = {}

    for glb_path in glb_files:
        gltf, bin_chunk = parse_glb(glb_path.read_bytes())
        data_idxs = collect_data_image_indices(gltf)
        bvs = gltf.get("bufferViews", [])
        img_hashes: list[str] = []

        for idx, im in enumerate(gltf.get("images", [])):
            ex = im.get("extras") or {}
            if "hdUri" in ex and ex["hdUri"] in existing_shared:
                img_bytes = existing_shared[ex["hdUri"]]
                mime = "image/webp" if ex["hdUri"].endswith(".webp") else ( "image/jpeg" if ex["hdUri"].endswith(".jpg") else "image/png" )
            elif "uri" in im and im["uri"] in existing_shared:
                img_bytes = existing_shared[im["uri"]]
                mime = im.get("mimeType") or ("image/webp" if im["uri"].endswith(".webp") else "image/png")
            elif "bufferView" in im:
                bv = bvs[im["bufferView"]]
                off = bv.get("byteOffset", 0)
                img_bytes = bin_chunk[off : off + bv["byteLength"]]
                mime = im.get("mimeType") or "image/png"
            else:
                raise ValueError(f"Cannot resolve image {idx} in {glb_path.name}: {im}")

            h16 = hashlib.sha1(img_bytes).hexdigest()[:16]
            img_hashes.append(h16)
            owners_by_hash[h16].add(glb_path.name)
            if h16 not in raw_by_hash:
                raw_by_hash[h16] = img_bytes
                mime_by_hash[h16] = mime
            name_lower = (im.get("name") or "").lower()
            if idx in data_idxs or any(tok in name_lower for tok in DATA_NAME_TOKENS):
                is_data_by_hash[h16] = True

        model_image_hashes[glb_path.name] = img_hashes

    total_unique = len(raw_by_hash)
    tasks = [
        (h16, raw_by_hash[h16], mime_by_hash[h16], bool(is_data_by_hash[h16]))
        for h16 in sorted(raw_by_hash.keys())
    ]

    encoded: dict[str, tuple[bytes, str, str, bytes]] = {}
    workers = min(os.cpu_count() or 4, 12)
    with concurrent.futures.ProcessPoolExecutor(max_workers=workers) as pool:
        for h16, hd_bytes, hd_mime, ext, micro_bytes in pool.map(process_unique_image, tasks, chunksize=12):
            encoded[h16] = (hd_bytes, hd_mime, ext, micro_bytes)

    # Clean and write external HD textures + lazy packs for ALL textures that have a micro-mip
    SHARED_TEX_DIR.mkdir(parents=True, exist_ok=True)
    for old_f in SHARED_TEX_DIR.glob("*"):
        if old_f.is_file():
            old_f.unlink()
    for old_p in PACKS_DIR.glob("shared-tex-*.ts"):
        old_p.unlink()

    streamed_hashes = sorted(h for h, (_hd, _m, _e, micro) in encoded.items() if len(micro) > 0)
    eq_groups: dict[frozenset[str], list[str]] = defaultdict(list)
    for h16 in streamed_hashes:
        eq_groups[frozenset(owners_by_hash[h16])].append(h16)

    sorted_groups = sorted(eq_groups.items(), key=lambda kv: (sorted(kv[0])[0], len(kv[0]), kv[1][0]))
    pack_assignments: dict[str, str] = {}
    uri_by_hash: dict[str, str] = {}
    pack_index = 0
    hd_external_bytes = 0

    for _owners_set, h_list in sorted_groups:
        batch: list[str] = []
        batch_bytes = 0
        for h16 in sorted(h_list):
            hd_bytes, _mime, ext, _micro = encoded[h16]
            rel_uri = f"shared-tex/{h16}{ext}"
            uri_by_hash[h16] = rel_uri
            (SHARED_TEX_DIR / f"{h16}{ext}").write_bytes(hd_bytes)
            hd_external_bytes += len(hd_bytes)

            if batch and batch_bytes + len(hd_bytes) > MAX_PACK_RAW_BYTES:
                _write_shared_pack(pack_index, batch, uri_by_hash, pack_assignments)
                pack_index += 1
                batch = []
                batch_bytes = 0
            batch.append(h16)
            batch_bytes += len(hd_bytes)
        if batch:
            _write_shared_pack(pack_index, batch, uri_by_hash, pack_assignments)
            pack_index += 1

    # Rewrite all 376 GLBs with embedded 64x64 micro-WebP mips + hdUri/hdPack extras
    total_glb_bytes = 0
    total_micro_embedded = 0
    for glb_path in glb_files:
        gltf, bin_chunk = parse_glb(glb_path.read_bytes())
        old_bvs = gltf.get("bufferViews", [])
        images = gltf.get("images", [])
        img_hashes = model_image_hashes[glb_path.name]

        image_bvs = {im["bufferView"] for im in images if "bufferView" in im}
        new_bvs: list[dict[str, Any]] = []
        new_bin = bytearray()
        old_to_new_bv: dict[int, int] = {}

        for old_idx, bv in enumerate(old_bvs):
            if old_idx in image_bvs:
                continue
            pad = (4 - (len(new_bin) % 4)) % 4
            if pad:
                new_bin.extend(b"\x00" * pad)
            off = bv.get("byteOffset", 0)
            chunk = bin_chunk[off : off + bv["byteLength"]]
            nbv = dict(bv)
            nbv["buffer"] = 0
            nbv["byteOffset"] = len(new_bin)
            nbv["byteLength"] = len(chunk)
            new_bin.extend(chunk)
            old_to_new_bv[old_idx] = len(new_bvs)
            new_bvs.append(nbv)

        for acc in gltf.get("accessors", []):
            if "bufferView" in acc:
                acc["bufferView"] = old_to_new_bv[acc["bufferView"]]

        needed_hd_packs: set[str] = set()
        embedded_bv_by_hash: dict[str, int] = {}
        new_images: list[dict[str, Any]] = []

        for img_idx, im in enumerate(images):
            h16 = img_hashes[img_idx]
            hd_bytes, hd_mime, _ext, micro_bytes = encoded[h16]
            is_streamed = h16 in pack_assignments
            embed_bytes = micro_bytes if is_streamed else hd_bytes
            embed_mime = "image/webp" if is_streamed else hd_mime

            if h16 in embedded_bv_by_hash:
                bv_idx = embedded_bv_by_hash[h16]
            else:
                pad = (4 - (len(new_bin) % 4)) % 4
                if pad:
                    new_bin.extend(b"\x00" * pad)
                bv_idx = len(new_bvs)
                new_bvs.append({
                    "buffer": 0,
                    "byteOffset": len(new_bin),
                    "byteLength": len(embed_bytes),
                })
                new_bin.extend(embed_bytes)
                total_micro_embedded += len(embed_bytes)
                embedded_bv_by_hash[h16] = bv_idx

            nim: dict[str, Any] = {"bufferView": bv_idx, "mimeType": embed_mime}
            if "name" in im:
                nim["name"] = im["name"]
            ex = dict(im.get("extras") or {})
            if is_streamed:
                ex["hdUri"] = uri_by_hash[h16]
                ex["hdPack"] = pack_assignments[h16]
                needed_hd_packs.add(pack_assignments[h16])
            else:
                ex.pop("hdUri", None)
                ex.pop("hdPack", None)
            if ex:
                nim["extras"] = ex
            new_images.append(nim)

        gltf["bufferViews"] = new_bvs
        gltf["images"] = new_images
        g_extras = dict(gltf.get("extras") or {})
        g_extras.pop("sc2SharedTexPacks", None)  # No longer blocks Frame-0 GLB parse!
        if needed_hd_packs:
            g_extras["sc2HdTexPacks"] = sorted(needed_hd_packs)
        else:
            g_extras.pop("sc2HdTexPacks", None)
        if g_extras:
            gltf["extras"] = g_extras
        elif "extras" in gltf:
            del gltf["extras"]

        rebuilt = build_glb(gltf, bytes(new_bin))
        parse_glb(rebuilt)
        glb_path.write_bytes(rebuilt)
        total_glb_bytes += len(rebuilt)

    print(
        f"Mip-Streaming Bake Complete!\n"
        f"  376 Frame-0 GLBs (mesh + anim + 64px micro-WebP): {total_glb_bytes/1048576:.2f} MiB "
        f"(avg {total_glb_bytes/len(glb_files)/1024:.0f} KiB/model, embedded mips={total_micro_embedded/1048576:.2f} MiB)\n"
        f"  External HD WebP Textures ({len(streamed_hashes)} textures in {pack_index} packs): {hd_external_bytes/1048576:.2f} MiB"
    )


def _write_shared_pack(
    pack_index: int,
    hashes: list[str],
    uri_by_hash: dict[str, str],
    pack_assignments: dict[str, str],
) -> None:
    stem = f"shared-tex-{pack_index:03d}"
    runtime_id = f"presentation/sc2/packs/{stem}.js"
    lines = ["// PLACEHOLDER_SC2: Auto-generated HD WebP texture pack for progressive mip-streaming"]
    entries = []
    for i, h16 in enumerate(hashes):
        rel_uri = uri_by_hash[h16]
        lines.append(f"import t{i} from '../../../../assets/placeholder-sc2/terran/models/{rel_uri}'")
        entries.append(f"  '{rel_uri}': t{i},")
        pack_assignments[h16] = runtime_id
    lines.append("const sharedTextures: Record<string, string> = {")
    lines.extend(entries)
    lines.append("}")
    lines.append("export default sharedTextures")
    (PACKS_DIR / f"{stem}.ts").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
