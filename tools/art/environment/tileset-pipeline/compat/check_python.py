#!/usr/bin/env python3
"""Report the installed Python stack and exercise a lossless WebP round trip."""

import importlib
import io
import json
import platform
import sys
import zlib


def main():
    report = {
        "python": platform.python_version(),
        "platform": platform.machine(),
        "venv": sys.prefix != sys.base_prefix,
        "zlib": {"build": zlib.ZLIB_VERSION, "runtime": zlib.ZLIB_RUNTIME_VERSION},
        "versions": {},
        "checks": {},
        "errors": [],
    }
    modules = {}
    for name in ("numpy", "scipy", "PIL"):
        try:
            module = importlib.import_module(name)
            report["versions"][name] = module.__version__
            modules[name] = module
        except Exception as error:
            report["errors"].append(f"{name}: {error}")

    try:
        if "numpy" in modules:
            import numpy as np

            np.testing.assert_array_equal(np.arange(3) * 2, [0, 2, 4])
            report["checks"]["numpy"] = True
        if "scipy" in modules:
            from scipy import ndimage

            np.testing.assert_array_equal(ndimage.maximum_filter(np.arange(3), size=3), [1, 2, 2])
            report["checks"]["scipy_ndimage"] = True
    except Exception as error:
        report["errors"].append(f"numeric check: {error}")

    if "PIL" in modules:
        try:
            from PIL import Image, features

            codec_names = features.get_supported_codecs() + [
                "webp", "libjpeg_turbo", "libimagequant", "zlib_ng", "avif"
            ]
            report["pillow_codecs"] = {
                name: {"enabled": features.check(name), "version": features.version(name)}
                for name in dict.fromkeys(codec_names)
            }
            payload = io.BytesIO()
            original = Image.new("RGB", (2, 2), (31, 71, 211))
            original.save(payload, format="WEBP", lossless=True)
            payload.seek(0)
            with Image.open(payload) as decoded:
                if decoded.format != "WEBP" or decoded.size != original.size:
                    raise ValueError("unexpected WebP format or dimensions")
                if decoded.convert("RGB").tobytes() != original.tobytes():
                    raise ValueError("WebP lossless round trip changed pixels")
            report["checks"]["webp_lossless_roundtrip"] = True
        except Exception as error:
            report["errors"].append(f"Pillow codec check: {error}")

    print(json.dumps(report, indent=2))
    return int(bool(report["errors"]))


if __name__ == "__main__":
    sys.exit(main())
