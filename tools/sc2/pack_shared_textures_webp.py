#!/usr/bin/env python3
"""PLACEHOLDER_SC2: Deduplicate shared textures across SC2 placeholder GLBs and
encode textures with Tier-B hybrid WebP:
  - Normal, metallicRoughness, occlusion, specular & roughness maps: 100% lossless WebP (exact RGBA)
  - BaseColor & emissive maps: WebP q92 + lossless alpha (alpha_quality=100, exact=True)
  - Single-owner textures remain embedded in their GLB bufferView as WebP
  - Multi-owner textures are deduplicated into assets/placeholder-sc2/terran/models/shared-tex/
    and grouped by exact model owner-set into lazy packs src/presentation/sc2/packs/shared-tex-*.ts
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

MAX_PACK_RAW_BYTES = 3_500_000  # ~3.5 MiB raw (~4.7 MiB base64 JS chunk)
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
    data_Indices: set[int] = set()

    def mark_tex(tex_info: dict[str, Any] | None) -> None:
        if not tex_info:
            return
        ti = tex_info.get("index")
        if ti is not None and 0 <= ti < len(textures):
            src = textures[ti].get("source")
            if src is not None:
                data_Indices.add(src)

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

    return data_Indices


def encode_one_image(args: tuple[str, bytes, str, bool]) -> tuple[str, bytes, str, str]:
    """Worker: returns (hash16, encoded_bytes, mime_type, ext)."""
    h16, raw, orig_mime, is_data = args
    img = Image.open(io.BytesIO(raw))
    has_alpha = img.mode in ("RGBA", "LA") or ("transparency" in img.info)
    img = img.convert("RGBA" if has_alpha else "RGB")

    buf = io.BytesIO()
    if is_data:
        img.save(buf, format="WEBP", lossless=True, exact=True, method=5)
    else:
        save_kwargs: dict[str, Any] = {"format": "WEBP", "quality": 92, "method": 5}
        if has_alpha:
            save_kwargs["alpha_quality"] = 100
            save_kwargs["exact"] = True
        img.save(buf, **save_kwargs)

    webp_bytes = buf.getvalue()
    if len(webp_bytes) < len(raw):
        return h16, webp_bytes, "image/webp", ".webp"

    ext = ".jpg" if orig_mime == "image/jpeg" else (".webp" if orig_mime == "image/webp" else ".png")
    return h16, raw, orig_mime, ext


def main() -> None:
    glb_files = sorted(p for p in MODELS_DIR.glob("*.glb") if p.is_file())
    if not glb_files:
        raise SystemExit(f"No .glb files found in {MODELS_DIR}")

    print(f"Scanning {len(glb_files)} GLB files in {MODELS_DIR.relative_to(ROOT)}...")

    raw_by_hash: dict[str, bytes] = {}
    mime_by_hash: dict[str, str] = {}
    is_data_by_hash: dict[str, bool] = defaultdict(bool)
    owners_by_hash: dict[str, set[str]] = defaultdict(set)
    model_image_hashes: dict[str, list[str]] = {}

    orig_total_glb_bytes = 0
    for glb_path in glb_files:
        raw_glb = glb_path.read_bytes()
        orig_total_glb_bytes += len(raw_glb)
        gltf, bin_chunk = parse_glb(raw_glb)
        data_img_idxs = collect_data_image_indices(gltf)
        bvs = gltf.get("bufferViews", [])
        img_hashes: list[str] = []

        for idx, im in enumerate(gltf.get("images", [])):
            if "bufferView" in im:
                bv = bvs[im["bufferView"]]
                off = bv.get("byteOffset", 0)
                img_bytes = bin_chunk[off : off + bv["byteLength"]]
                mime = im.get("mimeType") or "image/png"
            elif "uri" in im and not im["uri"].startswith("data:"):
                ext_path = MODELS_DIR / im["uri"]
                img_bytes = ext_path.read_bytes()
                mime = im.get("mimeType") or ("image/webp" if im["uri"].endswith(".webp") else "image/png")
            else:
                raise ValueError(f"Unsupported image definition in {glb_path.name}: {im}")

            h16 = hashlib.sha1(img_bytes).hexdigest()[:16]
            img_hashes.append(h16)
            owners_by_hash[h16].add(glb_path.name)
            if h16 not in raw_by_hash:
                raw_by_hash[h16] = img_bytes
                mime_by_hash[h16] = mime
            name_lower = (im.get("name") or "").lower()
            if idx in data_img_idxs or any(tok in name_lower for tok in DATA_NAME_TOKENS):
                is_data_by_hash[h16] = True

        model_image_hashes[glb_path.name] = img_hashes

    total_unique = len(raw_by_hash)
    data_count = sum(1 for h in raw_by_hash if is_data_by_hash[h])
    print(
        f"Found {total_unique} unique textures ({data_count} lossless data maps, "
        f"{total_unique - data_count} q92+exactAlpha color maps)."
    )

    # Encode all unique images in parallel across CPU cores
    tasks = [
        (h16, raw_by_hash[h16], mime_by_hash[h16], bool(is_data_by_hash[h16]))
        for h16 in sorted(raw_by_hash.keys())
    ]
    encoded: dict[str, tuple[bytes, str, str]] = {}
    workers = min(os.cpu_count() or 4, 12)
    with concurrent.futures.ProcessPoolExecutor(max_workers=workers) as pool:
        for done_idx, (h16, enc_bytes, enc_mime, ext) in enumerate(pool.map(encode_one_image, tasks, chunksize=8), 1):
            encoded[h16] = (enc_bytes, enc_mime, ext)
            if done_idx % 200 == 0 or done_idx == total_unique:
                print(f"  Encoded {done_idx}/{total_unique} unique textures...")

    # Partition into single-owner (embedded) vs multi-owner (shared-tex + lazy pack)
    SHARED_TEX_DIR.mkdir(parents=True, exist_ok=True)
    for old_tex in SHARED_TEX_DIR.glob("*"):
        if old_tex.is_file():
            old_tex.unlink()
    for old_pack in PACKS_DIR.glob("shared-tex-*.ts"):
        old_pack.unlink()

    multi_hashes = sorted(h for h, ow in owners_by_hash.items() if len(ow) > 1)
    eq_groups: dict[frozenset[str], list[str]] = defaultdict(list)
    for h16 in multi_hashes:
        eq_groups[frozenset(owners_by_hash[h16])].append(h16)

    # Deterministically sort equivalence groups and split oversized groups
    sorted_groups = sorted(eq_groups.items(), key=lambda kv: (sorted(kv[0])[0], len(kv[0]), kv[1][0]))
    pack_assignments: dict[str, str] = {}  # h16 -> pack runtime ID ("presentation/sc2/packs/shared-tex-XXX.js")
    uri_by_hash: dict[str, str] = {}
    pack_index = 0
    shared_raw_total = 0

    for _owners_set, h_list in sorted_groups:
        current_batch: list[str] = []
        current_bytes = 0
        for h16 in sorted(h_list):
            enc_bytes, _mime, ext = encoded[h16]
            rel_uri = f"shared-tex/{h16}{ext}"
            uri_by_hash[h16] = rel_uri
            (SHARED_TEX_DIR / f"{h16}{ext}").write_bytes(enc_bytes)
            shared_raw_total += len(enc_bytes)

            if current_batch and current_bytes + len(enc_bytes) > MAX_PACK_RAW_BYTES:
                _write_shared_pack(pack_index, current_batch, uri_by_hash, pack_assignments)
                pack_index += 1
                current_batch = []
                current_bytes = 0
            current_batch.append(h16)
            current_bytes += len(enc_bytes)

        if current_batch:
            _write_shared_pack(pack_index, current_batch, uri_by_hash, pack_assignments)
            pack_index += 1

    print(f"Wrote {len(multi_hashes)} shared textures ({shared_raw_total / 1048576:.2f} MiB) into {pack_index} lazy packs.")

    # Rewrite all 376 GLBs with compacted bufferViews
    new_total_glb_bytes = 0
    embedded_tex_total = 0
    for glb_path in glb_files:
        gltf, bin_chunk = parse_glb(glb_path.read_bytes())
        old_bvs = gltf.get("bufferViews", [])
        images = gltf.get("images", [])
        img_hashes = model_image_hashes[glb_path.name]

        # Identify which old bufferViews were image bufferViews
        image_bv_to_img_idx: dict[int, int] = {}
        for img_idx, im in enumerate(images):
            if "bufferView" in im:
                image_bv_to_img_idx[im["bufferView"]] = img_idx

        new_bvs: list[dict[str, Any]] = []
        new_bin = bytearray()
        old_to_new_bv: dict[int, int] = {}

        # First preserve all non-image bufferViews (geometry, skinning, animations) byte-for-byte aligned
        for old_idx, bv in enumerate(old_bvs):
            if old_idx in image_bv_to_img_idx:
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

        # Remap accessors
        for acc in gltf.get("accessors", []):
            if "bufferView" in acc:
                acc["bufferView"] = old_to_new_bv[acc["bufferView"]]

        # Process images: single-owner -> embedded WebP bufferView; multi-owner -> shared URI
        needed_packs: set[str] = set()
        new_images: list[dict[str, Any]] = []
        embedded_bv_by_hash: dict[str, int] = {}
        for img_idx, im in enumerate(images):
            h16 = img_hashes[img_idx]
            enc_bytes, enc_mime, _ext = encoded[h16]
            nim: dict[str, Any] = {}
            if "name" in im:
                nim["name"] = im["name"]

            if h16 in pack_assignments:
                nim["uri"] = uri_by_hash[h16]
                nim["mimeType"] = enc_mime
                needed_packs.add(pack_assignments[h16])
            else:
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
                        "byteLength": len(enc_bytes),
                    })
                    new_bin.extend(enc_bytes)
                    embedded_tex_total += len(enc_bytes)
                    embedded_bv_by_hash[h16] = bv_idx
                nim["bufferView"] = bv_idx
                nim["mimeType"] = enc_mime

            if "extras" in im:
                nim["extras"] = im["extras"]
            new_images.append(nim)

        gltf["bufferViews"] = new_bvs
        gltf["images"] = new_images
        extras = dict(gltf.get("extras") or {})
        if needed_packs:
            extras["sc2SharedTexPacks"] = sorted(needed_packs)
        elif "sc2SharedTexPacks" in extras:
            del extras["sc2SharedTexPacks"]
        if extras:
            gltf["extras"] = extras
        elif "extras" in gltf:
            del gltf["extras"]

        rebuilt = build_glb(gltf, bytes(new_bin))
        # Sanity check rebuilt GLB structure
        parse_glb(rebuilt)
        glb_path.write_bytes(rebuilt)
        new_total_glb_bytes += len(rebuilt)

    total_after = new_total_glb_bytes + shared_raw_total
    print(
        f"Done! Models dir before: {orig_total_glb_bytes / 1048576:.2f} MiB -> "
        f"after: {new_total_glb_bytes / 1048576:.2f} MiB GLBs (incl. {embedded_tex_total / 1048576:.2f} MiB single-owner WebP) "
        f"+ {shared_raw_total / 1048576:.2f} MiB shared WebP = {total_after / 1048576:.2f} MiB total "
        f"(saved {(orig_total_glb_bytes - total_after) / 1048576:.2f} MiB)!"
    )


def _write_shared_pack(
    pack_index: int,
    hashes: list[str],
    uri_by_hash: dict[str, str],
    pack_assignments: dict[str, str],
) -> None:
    stem = f"shared-tex-{pack_index:03d}"
    runtime_id = f"presentation/sc2/packs/{stem}.js"
    lines = ["// PLACEHOLDER_SC2: Auto-generated shared WebP texture pack"]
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
