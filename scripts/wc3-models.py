"""Build local-only Reforged field model packs from the supplied cache and converter."""
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import gzip
import importlib.util
import json
import os
import subprocess
import sys
from tempfile import TemporaryDirectory

from PIL import Image
import io

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "参考"
CACHE = ROOT / ".work/wc3"
PACKS = CACHE / "models"
sys.path.insert(0, str(REF / "tools"))
import mdx_to_glb as mdx

catalog_spec = importlib.util.spec_from_file_location("wc3_catalog", ROOT / "scripts/wc3-catalog.py")
catalog = importlib.util.module_from_spec(catalog_spec)
catalog_spec.loader.exec_module(catalog)


class PrivateResolver(mdx.Wc3CascResolver):
    """Keep extraction requests and all new raw assets out of the shared source directory."""
    def ensure_extracted(self, paths):
        root = CACHE / "raw"
        paths = {p for p in paths if p}
        found = {}
        for key in paths:
            if (mdx.CACHE_DIR / key).is_file():
                found[key] = mdx.CACHE_DIR / key
            elif (root / key).is_file():
                found[key] = root / key
        missing = sorted(paths - found.keys())
        if missing:
            with TemporaryDirectory(dir=CACHE) as temp:
                request = Path(temp) / "list.txt"
                request.write_text("\n".join(missing) + "\n")
                subprocess.run([mdx.CASC_TOOL, "batch", mdx.CASC_DIR, request, temp],
                               check=True, stdout=subprocess.DEVNULL)
                for key in missing:
                    path = Path(temp) / key
                    if path.is_file():
                        (root / key).parent.mkdir(exist_ok=True, parents=True)
                        path.replace(root / key)
                        found[key] = root / key
        return found


original_pack = mdx.build_hd_albedo_and_orm


def keep_team_mask(diffuse, orm, mode, color, size):
    # The stock converter bakes a single tint and strips the mask. Save it in
    # ORM alpha instead. This lets one GLB instance serve either side.
    albedo, _, alpha, cutoff = original_pack(diffuse, None, mode, None, size)
    out = None
    if orm is not None and orm.is_file():
        image = Image.open(orm).convert("RGBA")
        image.thumbnail((size, size), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        image.save(buf, format="PNG")
        out = buf.getvalue()
    return albedo, out, alpha, cutoff


def init_worker():
    global resolver
    mdx.build_hd_albedo_and_orm = keep_team_mask
    resolver = PrivateResolver()


def convert(pair):
    code, path = pair
    file = PACKS / (code + ".glb.gz")
    if file.is_file():
        return
    with TemporaryDirectory(dir=CACHE) as temp:
        glb = Path(temp) / (code + ".glb")
        mdx.convert_mdx_to_glb(path, code, glb, resolver, True, None,
                               unit_scale=0.375, target_lod=0, max_tex_size=512)
        packed = glb.with_suffix(".gz")
        packed.write_bytes(gzip.compress(glb.read_bytes(), compresslevel=3, mtime=0))
        packed.replace(file)
    print(f"{code} {file.stat().st_size // 1024} KB", flush=True)


def main():
    PACKS.mkdir(parents=True, exist_ok=True)
    models = {}
    mapping = {}
    for code, u in catalog.melee_units().items():
        # Plague cloud is a particle emitter with no triangle geometry.
        if code == "uplg":
            continue
        source = u["assets"]["modelHdMdxCasc"]
        if source is None:
            raise ValueError("Missing HD asset for " + code)
        mapping[code] = models.setdefault(source, code)
    requests = [path for path, code in models.items() if not (PACKS / (code + ".glb.gz")).exists()]
    if requests:
        files = PrivateResolver().ensure_extracted(requests)
        with ProcessPoolExecutor(max_workers=min(3, os.cpu_count() or 1), initializer=init_worker) as pool:
            results = {path: pool.submit(convert, (models[path], files[path])) for path in requests}
            errors = []
            for path, future in results.items():
                try:
                    future.result()
                except Exception as error:
                    errors.append(f"{path}: {error}")
            if errors:
                raise RuntimeError("\n".join(errors))
    (CACHE / "models.json").write_text(json.dumps(mapping, sort_keys=True))
    print(f"PLACEHOLDER_WC3: {len(models)} Reforged HD meshes for {len(mapping)} variants")


if __name__ == "__main__":
    main()
