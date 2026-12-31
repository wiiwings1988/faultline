"""PLACEHOLDER_WC3. Export local WaypointIndicator flags and MinimapWaypoint."""
import base64
import configparser
import gzip
import importlib.util
from io import BytesIO
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
from PIL import Image

spec = importlib.util.spec_from_file_location('wc3_models', Path(__file__).with_name('wc3-models.py'))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
OUT = models.CACHE / 'waypoints'
SKINS = models.REF / 'wc3-placeholder/raw/war3.w3mod:ui/war3skins.txt'


def sources():
    cfg = configparser.ConfigParser(comment_prefixes=('//',), strict=False, interpolation=None)
    cfg.read(SKINS, encoding='utf-8-sig')
    result = {}
    for race in ('Human', 'Orc', 'NightElf', 'Undead'):
        raw = cfg[race]['WaypointIndicator'].replace('\\', '/').lower()
        result['wc_'+race.lower()] = 'war3.w3mod:_hd.w3mod:' + Path(raw).with_suffix('.mdx').as_posix()
    minimap = cfg['Default']['MinimapWaypoint'].replace('\\', '/').lower()
    return result, 'war3.w3mod:' + Path(minimap).with_suffix('.mdx').as_posix()


def chunk(blob, key):
    offset = 4
    while offset + 8 <= len(blob):
        tag, size = struct.unpack_from('<4sI', blob, offset)
        offset += 8
        if tag == key:
            return blob[offset:offset+size]
        offset += size
    raise ValueError(f'Missing waypoint chunk {key}')


def bezier(blob, tag, dimensions, start):
    # The generic converter skips tangent data. Retain the two control
    # points of each segment so the HUD can sample the original pulse.
    pos = blob.index(tag) + 4
    count, mode, seq = struct.unpack_from('<IIi', blob, pos)
    if mode != 3 or seq != -1:
        raise ValueError(f'Expected a local Bézier curve for {tag}')
    pos += 12
    points = []
    for _ in range(count):
        ms, *values = struct.unpack_from(f'<I{3*dimensions}f', blob, pos)
        pos += 4 + 12*dimensions
        # Echo scale is uniform across all axes.
        points.append([(ms-start)/1000, *(round(v, 6) for v in values[::dimensions])])
    return points


def minimap_marker(source, file):
    blob = file.read_bytes()
    parsed = models.mdx.parse_mdx(blob)
    stand = next(s for s in parsed['sequences'] if s['name'] == 'Stand')
    start = stand['startMs']
    texture = models.resolver.resolve_texture_casc(parsed['textures'][0]['path'], False)
    image_path = models.resolver.ensure_extracted([texture])[texture]
    # Both quads use the same green GEOA tint and additive blend. The DDS
    # is opaque grayscale. Move its intensity into alpha for Canvas lighter.
    bgr = struct.unpack_from('<3f', chunk(blob, b'GEOA'), 12)
    color = list(reversed(bgr))
    with Image.open(image_path) as image:
        w, h = image.size
        output = Image.new('RGBA', image.size, tuple(round(x*255) for x in color))
        output.putalpha(image.getchannel('G'))
        buffer = BytesIO()
        output.save(buffer, format='PNG')
    layers = {}
    for geo in parsed['geosets']:
        xs = geo['vertices'][:, 0]
        u, v = geo['uvs'].min(axis=0)
        du, dv = geo['uvs'].max(axis=0) - (u, v)
        layers[geo['materialId']] = dict(width=round(float(xs.max()-xs.min()), 6),
            rect=[round(float(a)) for a in (u*w, v*h, du*w, dv*h)])
    layers[0]['alpha'] = bezier(chunk(blob, b'MTLS'), b'KMTA', 1, start)
    layers[0]['scale'] = bezier(chunk(blob, b'BONE'), b'KGSC', 3, start)
    return dict(source=source, texture=texture, color=color, core=layers[1], echo=layers[0],
                duration=(stand['endMs']-start)/1000, loop=not stand['nonLooping'],
                url='data:image/png;base64,'+base64.b64encode(buffer.getvalue()).decode('ascii'))


def birth_alpha(blob, birth):
    # Human flag and pole both have the same short linear KMTA fade. The
    # converter carries joint motion but glTF core has no opacity channel.
    blob = chunk(blob, b'MTLS')
    offset, end = 0, len(blob)
    curves = []
    while offset < end:
        size, = struct.unpack_from('<I', blob, offset)
        if size < 4 or offset+size > end:
            raise ValueError('Malformed waypoint material')
        material = blob[offset:offset+size]
        offset += size
        pos = material.find(b'KMTA')
        if pos < 0:
            curves.append([])
            continue
        mode, sequence, keys, _ = models.mdx.parse_mdx_anim_track(material, pos, 1)
        if mode != 1 or sequence != -1:
            raise ValueError('Unsupported waypoint opacity interpolation')
        curve = []
        for ms, (alpha,) in keys:
            if birth['startMs'] <= ms <= birth['endMs']:
                curve.extend([(ms-birth['startMs'])/1000, round(alpha, 6)])
        curves.append(curve)
    if not curves or any(curve != curves[0] for curve in curves):
        raise ValueError('Expected one opacity track shared by the waypoint mesh')
    return curves[0]


def with_alpha(glb, curve):
    if not curve:
        return glb
    size, = struct.unpack_from('<I', glb, 12)
    doc = json.loads(glb[20:20+size])
    doc['scenes'][doc['scene']].setdefault('extras', {})['wcWaypointBirthAlpha'] = curve
    header = json.dumps(doc, separators=(',', ':'), allow_nan=False).encode()
    header += b' ' * (-len(header) % 4)
    binary = glb[20+size:]
    return struct.pack('<4sIII4s', b'glTF', 2, 20+len(header)+len(binary), len(header), b'JSON') + header + binary


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # This import is private to the exporter. Keep the resolver's extracted
    # source models and textures inside the waypoint cache, never in 参考/.
    models.CACHE = OUT
    models.init_worker()
    paths, marker = sources()
    files = models.resolver.ensure_extracted([*paths.values(), marker])
    minimap = minimap_marker(marker, files[marker])
    clips = {}
    with TemporaryDirectory(dir=OUT) as directory:
        temp = Path(directory)
        for race, path in paths.items():
            raw = files[path].read_bytes()
            sequences = {s['name']:s for s in models.mdx.parse_mdx(raw)['sequences']}
            clips[race] = {name:(s['endMs']-s['startMs'])/1000 for name,s in sequences.items()}
            curve = birth_alpha(raw, sequences['Birth'])
            glb = temp/(race+'.glb')
            stats = models.mdx.convert_mdx_to_glb(files[path], race+'_waypoint', glb,
                                                   models.resolver, True, None,
                                                   unit_scale=.375, target_lod=0, max_tex_size=512)
            if (not stats['triangles'] or not stats['joints'] or not stats['texturesEmbedded']
                    or not {'Birth', 'Stand 1'}.issubset(stats['animations'])):
                raise ValueError(f'Incomplete waypoint indicator {race}: {stats}')
            payload = with_alpha(glb.read_bytes(), curve)
            (temp/(race+'.glb.gz')).write_bytes(gzip.compress(payload, compresslevel=3, mtime=0))
            print('PLACEHOLDER_WC3', race, Path(path).stem, stats['triangles'], 'triangles',
                  stats['joints'], 'joints', clips[race], 'Birth alpha', curve)
        index = temp/'index.json'
        index.write_text(json.dumps(dict(version=1, sources=paths, clips=clips, minimap=minimap),
                                    sort_keys=True, allow_nan=False))
        for race in paths:
            name = race+'.glb.gz'
            (temp/name).replace(OUT/name)
        index.replace(OUT/index.name)


if __name__ == '__main__':
    main()
