"""PLACEHOLDER_WC3. Local-only cliff charts for WC3's private terrain atlas."""
from pathlib import Path
import json
import runpy
import sys
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
ground = runpy.run_path(str(Path(__file__).with_name('wc3-ground.py')))
target = ground['cache'] / 'ground'
channels = ('diffuse', 'normal', 'orm')


def cliff(name, layers):
    # The complete cliff texture wraps around the face. Unlike an ordinary
    # brush DDS, this is not a grid of blend masks with a final painted cell.
    images = []
    for file in layers:
        with Image.open(file) as image:
            images.append(np.asarray(image.convert('RGB').resize((496,496), Image.Resampling.LANCZOS)))
    color, normal, orm = images
    mask = orm[:, :, [1, 2, 0]].copy()
    mask[:, :, 2] = 0  # No emission in the ground atlas.
    packed = ground['packed']
    payload = dict(color=packed(color), normal=packed(normal), mask=packed(mask))
    dest = target / (name + '.json')
    temp = dest.with_suffix('.tmp')
    temp.write_text(json.dumps(payload))
    temp.replace(dest)


def main():
    target.mkdir(parents=True,exist_ok=True)
    resolver = ground['models']['PrivateResolver']()
    assets = {}
    for tileset in 'bgiz':
        for slot in (0,1):
            stem = f'war3.w3mod:_hd.w3mod:_tilesets/{tileset}.w3mod:replaceabletextures/cliff/cliff{slot}_'
            assets[f'wc3cliff-{tileset}-{slot}'] = [stem + c + '.dds' for c in channels]
    files = resolver.ensure_extracted(path for group in assets.values() for path in group)
    for name, group in assets.items():
        cliff(name, [files[path] for path in group])
    print(f'PLACEHOLDER_WC3: {len(assets)} local terrain cliff charts')


if __name__ == '__main__':
    main()
