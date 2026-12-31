"""PLACEHOLDER_WC3. Local, one-shot order confirmations, separate from queued flags."""
import base64
import configparser
import importlib.util
import io
import json
from pathlib import Path
import re
import struct
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

spec = importlib.util.spec_from_file_location('wc3_models', Path(__file__).with_name('wc3-models.py'))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
OUT = models.CACHE / 'order-clicks'
UI = models.REF / 'wc3-placeholder/raw/war3.w3mod:ui'
SCALE = .375


def skin(key, cfg):
    # These are generic confirmations in all four skins. A future skin
    # override must be resolved explicitly, not silently served the default.
    name = cfg['Default'][key]
    for race in ('Human', 'Orc', 'NightElf', 'Undead'):
        if cfg[race].get(key, name) != name:
            raise ValueError(f'{race} overrides {key}')
    return 'war3.w3mod:' + model_path(name)


def model_path(value):
    return str(Path(value.lower().replace('\\', '/')).with_suffix('.mdx'))


def chunk(blob, wanted):
    pos = 4
    while pos + 8 <= len(blob):
        tag, size = struct.unpack_from('<4sI', blob, pos)
        pos += 8
        if tag == wanted:
            return blob[pos:pos+size]
        pos += size
    raise ValueError(f'Missing {wanted!r} in confirmation model')


def coords(xyz, scale=SCALE):
    # UI geometry is map aligned. WC3 north is -Z in the field.
    x, y, z = xyz
    return [round(float(v)*scale, 7) for v in (x, z, -y)]


def track(blob, tag, dim, start):
    """Keep both tangents. MDX quaternion controls are rotations, not derivatives."""
    pos = blob.index(tag) + 4
    count, mode, global_id = struct.unpack_from('<IIi', blob, pos)
    if global_id != -1 or mode != (3 if dim == 1 else 2):
        raise ValueError(f'Unexpected interpolation in {tag!r}')
    pos += 12
    result = []
    for _ in range(count):
        ms, *values = struct.unpack_from(f'<I{3*dim}f', blob, pos)
        pos += 4 + 12*dim
        row = [(ms-start)/1000]
        for i in range(0, len(values), dim):
            v = values[i:i+dim]
            if dim == 4:
                row.extend([*coords(v[:3], 1), v[3]])
            elif tag == b'KGTR':
                row.extend(coords(v))
            elif tag == b'KGSC':
                row.extend([v[0], v[2], v[1]])
            else:
                row.extend(v)
        result.append(row)
    return result


def arrows(blob, parsed, geo, start):
    # Each vertex in Confirmation is rigidly bound to one of three
    # independent root joints. No skinning shader is needed for 30 vertices.
    if not np.all(geo['mtgc'] == 1):
        raise ValueError('Unsupported blended order arrow')
    bone = chunk(blob, b'BONE')
    owners = geo['mats'][geo['gndx']]
    joints = []
    pos = 0
    while pos < len(bone):
        size, = struct.unpack_from('<I', bone, pos)
        if size < 96 or pos+size+8 > len(bone):
            raise ValueError('Truncated order arrow')
        node = bone[pos:pos+size]
        pos += size+8
        index, parent = struct.unpack_from('<Ii', node, 84)
        if parent != -1:
            raise ValueError('Unexpected parent in order arrow rig')
        joints.append(dict(pivot=coords(parsed['pivots'][index]),
                           vertices=np.flatnonzero(owners == index).tolist(),
                           translation=track(node, b'KGTR', 3, start),
                           rotation=track(node, b'KGRT', 4, start),
                           scale=track(node, b'KGSC', 3, start)))
    _, visibility = parsed['geosetAlpha'][0]
    hide_at = next(ms for ms, value in visibility if ms > start and value == 0)
    return dict(duration=(hide_at-start)/1000, joints=joints)


def confirmation(path, source, point):
    blob = path.read_bytes()
    parsed = models.mdx.parse_mdx(blob)
    seq = next(s for s in parsed['sequences'] if s['name'] == 'Stand')
    start = seq['startMs']
    duration = (seq['endMs']-start)/1000
    geo, = parsed['geosets']
    layer, = parsed['materials'][geo['materialId']]['layers']
    texture = models.resolver.resolve_texture_casc(parsed['textures'][layer['textureId']]['path'], True)
    texture_file = models.resolver.ensure_extracted([texture])[texture]
    with Image.open(texture_file) as original:
        image = original.convert('RGBA')
    buffer = io.BytesIO()
    image.save(buffer, format='PNG')
    result = dict(source=source, texture=texture,
                  url='data:image/png;base64,'+base64.b64encode(buffer.getvalue()).decode('ascii'),
                  stand=duration, duration=duration, filter=layer['filterMode'],
                  vertices=[x for vertex in geo['vertices'] for x in coords(vertex)],
                  indices=geo['indices'].tolist(), uv=geo['uvs'].flatten().tolist())
    if point:
        result.update(arrows(blob, parsed, geo, start))
    else:
        result['alpha'] = track(chunk(blob, b'MTLS'), b'KMTA', 1, start)
        # Match the visible centre of the source ring to the current selection
        # radius. Do not count transparent pixels at the edge of the texture.
        alpha = np.asarray(image.getchannel('A'), dtype=float)
        y, x = np.indices(alpha.shape)
        distance = np.hypot((x+.5)*2/image.width-1, (y+.5)*2/image.height-1)
        result['ringFraction'] = round(float(np.average(distance, weights=alpha)), 7)
    return result


def selection_circles(settings):
    # All four skins use MiscData's small/medium/large HD pair.
    entries = []
    for tier in range(settings.getint('NumSizes')):
        for dotted in (False, True):
            key = ('TextureDotted' if dotted else 'Texture') + f'{tier:02}'
            name = models.resolver.resolve_texture_casc(settings[key], True)
            entries.append((name, settings.getint(f'Size{tier:02}', fallback=None), dotted))
    files = models.resolver.ensure_extracted([name for name, _, _ in entries])
    maps = []
    for name, limit, dotted in entries:
        with Image.open(files[name]) as original:
            image = original.convert('RGBA')
        # Register the luminous rim rather than the square texture boundary.
        alpha = np.asarray(image.getchannel('A'), dtype=float)
        y, x = np.indices(alpha.shape)
        distance = np.hypot((x+.5)*2/image.width-1, (y+.5)*2/image.height-1)
        bins = np.rint(distance*256).astype(int)
        profile = np.bincount(bins.ravel(), weights=alpha.ravel())/np.maximum(1, np.bincount(bins.ravel()))
        radius = int(np.argmax(profile))/256
        if not .5 < radius <= 1:
            raise ValueError(f'Invalid selection ring {name} ({radius})')
        buffer = io.BytesIO()
        image.save(buffer, format='PNG')
        maps.append(dict(source=name, maxSize=limit*SCALE if limit else None, hover=dotted,
                         fraction=radius, url='data:image/png;base64,'+base64.b64encode(buffer.getvalue()).decode('ascii')))
    return maps


def marker_info(source, file):
    # AttackMarker is a separate Human skin entry. Do not run its compiled
    # particle program or replace the universal TargetUnitConfirm with it.
    blob = file.read_bytes()
    node = chunk(blob, b'CORN')
    offset = struct.unpack_from('<I', node, 4)[0]+36
    path = node[offset:offset+260].split(b'\0')[0].decode().lower()
    graph = 'war3.w3mod:_hd.w3mod:' + str(Path(path).with_suffix('.pkb'))
    manifest = models.resolver.ensure_extracted([graph])[graph].read_bytes()
    textures = re.findall(rb'_HD\.w3mod/(Textures/FX/[\w/]+\.tif)', manifest)
    start, end = struct.unpack_from('<II', chunk(blob, b'SEQS'), 80)
    return dict(source=source, graph=graph, duration=(end-start)/1000,
                textures=[p.decode() for p in textures])


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    models.CACHE = OUT
    models.init_worker()
    cfg = configparser.ConfigParser(comment_prefixes=('//',), strict=False, interpolation=None)
    cfg.read(UI/'war3skins.txt', encoding='utf-8-sig')
    point, unit = skin('TargetPointConfirm', cfg), skin('TargetUnitConfirm', cfg)
    attack = 'war3.w3mod:_hd.w3mod:' + model_path(cfg['Human']['AttackMarker'])
    files = models.resolver.ensure_extracted([point, unit, attack])
    colors = {}
    cfg.read(UI/'miscdata.txt', encoding='utf-8-sig')
    for name in ('Friend', 'Enemy', 'Neutral'):
        alpha, *rgb = map(int, cfg['SelectionCircle']['Color'+name].split(','))
        colors[name.lower()] = rgb
    result = dict(version=2, colors=colors, circles=selection_circles(cfg['SelectionCircle']), point=confirmation(files[point], point, True),
                  unit=confirmation(files[unit], unit, False), attackMarker=marker_info(attack, files[attack]))
    with TemporaryDirectory(dir=OUT) as temp:
        index = Path(temp)/'index.json'
        index.write_text(json.dumps(result, separators=(',', ':'), allow_nan=False))
        index.replace(OUT/index.name)
    print('PLACEHOLDER_WC3 ·', len(result['point']['joints']), 'order arrows,',
          result['point']['duration'], 's visible · unit ring', result['unit']['duration'], 's')


if __name__ == '__main__':
    main()
