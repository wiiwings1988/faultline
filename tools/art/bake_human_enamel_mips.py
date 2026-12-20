#!/usr/bin/env python3
"""Extract the 3 shared 2048x2048 Human Enamel PBR textures used identically across
Firebat-07-Low.glb, Medic-01C-Low.glb, SCV-01-Low.glb, and Reaper-01M-Field.glb into:
  - assets/units/human-enamel-hd/{base.webp, mr.webp, normal.webp} (shared HD WebP pack)
  - assets/units/human-enamel-hd/micro-{0,1,2}.webp (128x128 micro-WebP mips injected by build.mjs)
  - src/presentation/models/human-enamel-hd.ts (lazy HD texture pack module)

Leaves the 4 authored .glb files on disk 100% untouched so scripts/check-soldier.mjs
embedded-PNG & High/Low SHA-256 signature gates remain strictly intact.
"""

from __future__ import annotations

import io
import json
import struct
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC_GLB = ROOT / "assets/units/firebat/07/Firebat-07-Low.glb"
OUT_DIR = ROOT / "assets/units/human-enamel-hd"
PACK_TS = ROOT / "src/presentation/models/human-enamel-hd.ts"


def main() -> None:
    data = SRC_GLB.read_bytes()
    jlen = struct.unpack_from("<I", data, 12)[0]
    g = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    boff = 20 + jlen + 8

    atlas_mat = next(m for m in g["materials"] if m.get("pbrMetallicRoughness", {}).get("baseColorTexture"))
    pbr = atlas_mat["pbrMetallicRoughness"]
    roles = [
        ("base", g["textures"][pbr["baseColorTexture"]["index"]]["source"], False),
        ("mr", g["textures"][pbr["metallicRoughnessTexture"]["index"]]["source"], True),
        ("normal", g["textures"][atlas_mat["normalTexture"]["index"]]["source"], True),
    ]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    total_png = 0
    total_hd = 0
    total_micro = 0

    for name, src_idx, lossless in roles:
        bv = g["bufferViews"][g["images"][src_idx]["bufferView"]]
        off = boff + bv.get("byteOffset", 0)
        raw = data[off : off + bv["byteLength"]]
        total_png += len(raw)

        img = Image.open(io.BytesIO(raw))
        has_a = img.mode in ("RGBA", "LA")
        img = img.convert("RGBA" if has_a else "RGB")

        # 1. HD 2048x2048 WebP
        hd_buf = io.BytesIO()
        if lossless:
            img.save(hd_buf, format="WEBP", lossless=True, exact=True, method=6)
        else:
            kw = {"format": "WEBP", "quality": 93, "method": 6}
            if has_a:
                kw["alpha_quality"] = 100
                kw["exact"] = True
            img.save(hd_buf, **kw)
        hd_bytes = hd_buf.getvalue()
        (OUT_DIR / f"{name}.webp").write_bytes(hd_bytes)
        total_hd += len(hd_bytes)

        # 2. 128x128 Micro-WebP mip (indexed by image index src_idx in GLB)
        micro_img = img.resize((128, 128), Image.Resampling.BILINEAR)
        m_buf = io.BytesIO()
        if lossless:
            micro_img.save(m_buf, format="WEBP", lossless=True, exact=True, method=6)
        else:
            micro_img.save(m_buf, format="WEBP", quality=86, method=6)
        m_bytes = m_buf.getvalue()
        (OUT_DIR / f"micro-{src_idx}.webp").write_bytes(m_bytes)
        total_micro += len(m_bytes)
        print(f"  [{src_idx}] {name}: PNG {len(raw)/1024:.1f} KiB -> HD WebP {len(hd_bytes)/1024:.1f} KiB | 128px Micro {len(m_bytes)/1024:.1f} KiB")

    PACK_TS.write_text(
        "// Shared 2048x2048 HD PBR enamel textures for Firebat, Medic, SCV, and Reaper\n"
        "import baseUrl from '../../../assets/units/human-enamel-hd/base.webp'\n"
        "import mrUrl from '../../../assets/units/human-enamel-hd/mr.webp'\n"
        "import normalUrl from '../../../assets/units/human-enamel-hd/normal.webp'\n"
        "export default { base: baseUrl, mr: mrUrl, normal: normalUrl }\n",
        encoding="utf-8",
    )
    print(
        f"Summary: 4x duplicate PNGs = {total_png*4/1048576:.2f} MiB -> "
        f"1x shared HD WebP = {total_hd/1048576:.2f} MiB + {total_micro/1024:.1f} KiB micro-mips per unit!"
    )


if __name__ == "__main__":
    main()
