"""PLACEHOLDER_WC3. Resolve UnitSkin building shadows and tileset UberSplats.

All input comes from the local reference library. Export original alpha,
including the off-centre projection, independently of the red origin pixel.
The HD splat has separate diffuse, tangent normal and ORM layers.
"""
import base64
from hashlib import sha256
import importlib.util
import io
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

spec = importlib.util.spec_from_file_location("wc3_models", Path(__file__).with_name("wc3-models.py"))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
cat = models.catalog
out = models.CACHE / "foundations"
raw = cat.RAW.parent
layers = ('diffuse', 'normal', 'orm')


def bindings():
    skins = cat.parse_wc3_ini_files([cat.RAW/'unitskin.txt'])
    splats = cat.parse_slk(raw/'war3.w3mod:splats/ubersplatdata.slk')
    ui = cat.parse_wc3_ini_files([raw/'war3.w3mod:ui/miscdata.txt'])
    strength, red, green, blue = map(int, next(r['shadowimagecolor'] for r in ui.values()
                                              if 'shadowimagecolor' in r).split(','))
    if (red, green, blue) != (0, 0, 0):
        raise ValueError('Unexpected building shadow tint')
    forms = {}
    for code, unit in cat.melee_units().items():
        if not unit['isStructure']:
            continue
        skin = skins[code]
        key = skin['ubersplat']
        row = splats[key]
        if row['BlendMode'] != 0 or row['MiddleA'] != 255 or row['StartA'] or row['EndA']:
            raise ValueError('Unsupported building splat: '+key)
        form = dict(shadow=skin['buildingshadow'], splat=key, sheet=row['file'],
                    radius=row['Scale']*cat.SCALE, birth=row['BirthTime'], decay=row['Decay'])
        if skin.get('unitshadow') == 'Shadow':
            form['mobile'] = [float(skin['shadow'+v])*cat.SCALE for v in 'whxy']
        forms[cat.kind(code)] = form
    return forms, strength/255


def shadows(forms, resolver):
    names = sorted({f['shadow'] for f in forms.values()} | {'Shadow'})
    paths = {key:'war3.w3mod:replaceabletextures/shadows/'+key.lower()+'.dds' for key in names}
    files = resolver.ensure_extracted(paths.values())
    atlas = np.zeros((256, 256), dtype=np.uint8)
    rects = {}
    x = y = 2
    bottom = 0
    for key, path in paths.items():
        with Image.open(files[path]) as im:
            data = np.asarray(im.convert('RGBA'))
        h, w = data.shape[:2]
        if x+w+2 > atlas.shape[1]:
            x, y = 2, bottom+4
        if y+h+2 > atlas.shape[0]:
            raise ValueError('Shadow atlas overflow')
        rect = dict(x=x, y=y, w=w, h=h)
        if key != 'Shadow':
            anchors = np.argwhere(data[:,:,0] > 127)
            if len(anchors) != 1:
                raise ValueError('Expected one red origin pixel: '+key)
            row, col = anchors[0]
            rect['origin'] = [int(col), int(row)]
        atlas[y:y+h,x:x+w] = data[:,:,3]
        rects[key] = rect
        x += w+4
        bottom = max(bottom, y+h)
    return dict(rects=rects, size=atlas.shape[0], alpha=base64.b64encode(atlas.tobytes()).decode())


def encode(file, layer):
    with Image.open(file) as source:
        size = min(source.width, 768 if layer=='diffuse' else 512)
        mode = 'RGB' if layer=='orm' else 'RGBA'
        image = source.convert(mode).resize((size,size), Image.Resampling.LANCZOS)
    if layer == 'normal':
        # Reconstruct BC5 / DXT5nm as in the field rig converter, at runtime resolution.
        rgba = np.asarray(image, dtype=np.float32)/255
        chan = 3 if rgba[:,:,2].mean()<.08 and rgba[:,:,3].std()>.005 else 0
        x, y = rgba[:,:,chan]*2-1, 1-rgba[:,:,1]*2
        normal = np.stack((x,y,np.sqrt(np.maximum(0,1-x*x-y*y))),axis=2)
        normal /= np.maximum(np.linalg.norm(normal,axis=2,keepdims=True),1e-6)
        image = Image.fromarray(np.rint((normal+1)*127.5).clip(0,255).astype(np.uint8))
    buffer = io.BytesIO()
    image.save(buffer,format='WEBP',quality=94,method=3)
    return 'data:image/webp;base64,'+base64.b64encode(buffer.getvalue()).decode()


def main():
    forms, strength = bindings()
    out.mkdir(exist_ok=True, parents=True)
    resolver = models.PrivateResolver()
    atlas = shadows(forms,resolver)
    sheets = sorted({f['sheet'] for f in forms.values()})
    prefix = 'war3.w3mod:_hd.w3mod:_tilesets/'
    tiles = sorted({p[len(prefix)] for p in resolver.by_lower
                    if p.startswith(prefix) and p.endswith('/nightelfubersplat_diffuse.dds')})
    if not tiles or 'l' not in tiles:
        raise ValueError('Missing local WC3 terrain families')
    manifest = {}
    unique = set()
    with TemporaryDirectory(dir=out) as stage:
        for tile in tiles:
            row = manifest[tile.upper()] = {}
            root = prefix+tile+'.w3mod:replaceabletextures/splats/'
            paths = {name:[root+name.lower()+'_'+layer+'.dds' for layer in layers] for name in sheets}
            # Do not retain a second copy of the full resolution tileset archives.
            with TemporaryDirectory(dir=stage) as cache:
                models.CACHE = Path(cache)
                files = resolver.ensure_extracted(p for group in paths.values() for p in group)
                for name, group in paths.items():
                    checksum = sha256()
                    for p in group:
                        checksum.update(files[p].read_bytes())
                    key = row[name] = checksum.hexdigest()[:20]
                    if key in unique:
                        continue
                    unique.add(key)
                    material = {layer:encode(files[p],layer) for layer,p in zip(layers,group)}
                    (Path(stage)/(key+'.json')).write_text(cat.compact(material))
        index = dict(version=1, forms=forms, tiles=manifest, strength=strength, atlas=atlas)
        for key in unique:
            name = key+'.json'
            (Path(stage)/name).replace(out/name)
        temp = Path(stage)/'index.json'
        temp.write_text(cat.compact(index))
        temp.replace(out/temp.name)
    print(f'PLACEHOLDER_WC3 · {len(forms)} buildings, {len(atlas["rects"])-1} building shadows, '
          f'{len(sheets)} splat families, {len(tiles)} tilesets, {len(unique)} unique materials')


if __name__ == '__main__':
    main()
