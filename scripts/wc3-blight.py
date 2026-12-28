"""Transcode the supplied HD ground atlas into local-only battle textures."""
import base64
import importlib.util
import io
import json
from pathlib import Path
import sys
from PIL import Image

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("wc3_models", Path(__file__).with_name("wc3-models.py"))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)


def main():
    root = models.CACHE
    root.mkdir(exist_ok=True, parents=True)
    prefix = "war3.w3mod:_hd.w3mod:terrainart/blight/g_blight_"
    paths = {layer: prefix + layer + ".dds" for layer in ("diffuse","normal","orm")}
    files = models.PrivateResolver().ensure_extracted(paths.values())
    output = {}
    for layer, key in paths.items():
        if layer == "normal":
            source = Image.open(io.BytesIO(models.mdx.build_normal_png(files[key])))
        else:
            source = Image.open(files[key]).convert("RGB")
        # The left four columns encode cutout transitions. The right four are
        # the complete surface tiles, used with a dynamic in-world feather.
        body = source.crop((source.width // 2, 0, source.width, source.height))
        buf = io.BytesIO()
        body.save(buf, format="WEBP", quality=91)
        output[layer] = "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()
    temp = root / "blight.tmp"
    temp.write_text(json.dumps(output))
    temp.replace(root / "blight.json")


if __name__ == "__main__":
    main()
