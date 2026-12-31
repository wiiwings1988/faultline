"""PLACEHOLDER_WC3. Local-only MDX spell geometry, after wc3-hero-art.py.
Reuses the supplied rig converter without editing it or the reference archive.
"""
import gzip
import importlib.util
import json
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory

import numpy as np

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('wc3_models', Path(__file__).with_name('wc3-models.py'))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
mdx = models.mdx
OUT = models.CACHE = models.ROOT / '.work/wc3/hero-meshes'
ART = OUT.parent / 'hero-art/sources.json'
EXISTING = models.ROOT / '.work/wc3-vfx/models.json'
SCALE = .375
DEDICATED = {'impalehittarget', 'impalemisstarget'}
# These are a solid dummy surface and a zero-alpha blur pass, respectively.
NO_DIFFUSE = {'black32', 'blur_effect_metal'}


def chunks(blob):
    pos = 4
    while pos < len(blob):
        tag, size = struct.unpack_from('<4sI', blob, pos)
        yield tag, blob[pos + 8:pos + 8 + size]
        pos += 8 + size


def records(blob):
    pos = 0
    while pos + 4 <= len(blob):
        size, = struct.unpack_from('<I', blob, pos)
        if size < 4 or pos + size > len(blob):
            raise ValueError('Invalid MDX record length')
        yield blob[pos:pos + size]
        pos += size


def track(blob, tag, dim, periods):
    start = blob.find(tag)
    if start < 0:
        return None
    count, mode, gid = struct.unpack_from('<IIi', blob, start + 4)
    if not count:
        return None
    # Retain the two tangents for each Hermite/Bezier material key.
    size = dim * (3 if mode >= 2 else 1)
    rows = [[t, *(round(x, 6) for x in values)] for t, *values in struct.iter_unpack(
        f'<i{size}f', blob[start + 16:start + 16 + count * (size + 1) * 4])]
    return dict(mode=mode, period=periods[gid] if gid >= 0 else -1, rows=rows)


def surfaces(raw, parsed, periods):
    geo = {}
    for r in records(raw.get(b'GEOA', b'')):
        alpha, flags, red, green, blue, gi = struct.unpack_from('<fI3fI', r, 4)
        geo[gi] = dict(alpha=alpha, rgb=[red, green, blue] if flags & 2 else [1, 1, 1],
                       fade=track(r, b'KGAO', 1, periods), tint=track(r, b'KGAC', 3, periods))
    txan = [dict(offset=track(r, b'KTAT', 3, periods), rotation=track(r, b'KTAR', 4, periods),
                 scale=track(r, b'KTAS', 3, periods)) for r in records(raw.get(b'TXAN', b''))]
    layers = []
    for r in records(raw[b'MTLS']):
        layer = next(records(r[r.index(b'LAYS') + 8:]))
        uv, = struct.unpack_from('<i', layer, 16)
        layers.append(dict(opacity=track(layer, b'KMTA', 1, periods), uv=txan[uv] if uv >= 0 else None))
    result = {}
    for gi, g in enumerate(parsed['geosets']):
        if g['lod'] != 0:
            continue
        mi = g['materialId']
        layer = parsed['materials'][mi]['layers'][0]
        tex = parsed['textures'][layer['textureId']]
        info = dict(mode=layer['filterMode'], flags=layer['shadingFlags'], wrap=tex['flags'],
                    layer=layer['alpha'], **layers[mi], **geo.get(gi, {}))
        result[gi] = {k: v for k, v in info.items() if v is not None}
    return result


def select_sequences(key, parsed):
    sequences = [s for s in parsed['sequences'] if s['endMs'] > s['startMs']]
    def first(name):
        matches = [s for s in sequences if s['name'].lower().startswith(name)]
        return next((s for s in matches if s['name'].lower() in (name, name + ' 1')), next(iter(matches), None))
    # Do not import inherited unit attack, decay and portrait cycles on missile rigs.
    phases = {'birth': first('birth'), 'stand': first('walk' if key == 'locust' else 'stand'),
              'death': first('death')}
    if not phases['birth'] and not phases['stand'] and sequences:
        phases['birth'] = sequences[0]
    parsed['sequences'] = [s for s in phases.values() if s]
    return {phase: dict(name=s['name'], start=s['startMs'], once=s['nonLooping'],
                        seconds=(s['endMs'] - s['startMs']) / 1000)
            for phase, s in phases.items() if s}


def add_global_tracks(builder, gltf, parsed, periods):
    """Global clocks (rotating runes, beam pulses) are independent of Birth/Stand/Death."""
    if not gltf.get('skins'):
        return
    groups = {}
    joints = gltf['skins'][0]['joints']
    for oid, index in zip(sorted(parsed['nodesByOid']), joints):
        node = parsed['nodesByOid'][oid]
        joint = gltf['nodes'][index]
        if node['flags'] & 8:
            joint.setdefault('extras', {})['wcBillboard'] = True
        for tag, (mode, gid, keys) in node['tracks'].items():
            if gid < 0 or not keys:
                continue
            if tag == 'KGTR':
                path = 'translation'
                values = [np.add(joint[path], mdx.wc3_vec3_to_gltf(v, SCALE)) for _, v in keys]
            elif tag == 'KGSC':
                path = 'scale'
                values = [mdx.wc3_scale_to_gltf(v) for _, v in keys]
            else:
                path = 'rotation'
                values = [mdx.wc3_quat_to_gltf(v) for _, v in keys]
            if not periods[gid] or len(values) == 1:
                joint[path] = list(values[0])
                continue
            group = groups.setdefault(gid, dict(name=f'Global_{gid}', samplers=[], channels=[]))
            times = np.array([t / 1000 for t, _ in keys], dtype=np.float32)
            group['channels'].append(dict(sampler=len(group['samplers']), target=dict(node=index, path=path)))
            group['samplers'].append(dict(
                input=builder.add_accessor(times, 'SCALAR', 5126, with_minmax=True),
                output=builder.add_accessor(np.array(values, dtype=np.float32), 'VEC4' if path == 'rotation' else 'VEC3', 5126),
                interpolation='LINEAR' if mode else 'STEP'))
    if groups:
        gltf.setdefault('animations', []).extend(groups.values())
    return {g['name']: periods[i] / 1000 for i, g in groups.items()}


def convert(source, key, tier, parsed, raw, resolver, output):
    phases = select_sequences(key, parsed)
    periods = [t for t, in struct.iter_unpack('<I', raw.get(b'GLBS', b''))]
    fx = surfaces(raw, parsed, periods)
    # A geoset can be fully transparent at rest and visible during Birth.
    # Preserve fractional opacity as an animated property instead of hiding it by scaling.
    parsed['geosetAlpha'] = {}
    original = mdx.parse_mdx, mdx.GlbBuilder, mdx.build_sd_albedo, mdx.build_hd_albedo_and_orm
    class SpellBuilder(mdx.GlbBuilder):
        def pack_glb(self, gltf):
            global_clips = add_global_tracks(self, gltf, parsed, periods)
            gltf['scenes'][0]['extras'] = dict(phases=phases, clocks=global_clips or {}, tier=tier)
            for node in gltf['nodes']:
                if 'mesh' not in node:
                    continue
                gi = int(node['name'].rsplit('_', 1)[1])
                mi = parsed['geosets'][gi]['materialId']
                if 'baseColorTexture' not in gltf['materials'][mi]['pbrMetallicRoughness']:
                    raise ValueError(f'{key} geoset {gi} has no resolved diffuse texture')
                node['extras'] = dict(wcSurface=fx[gi])
            return super().pack_glb(gltf)
    try:
        mdx.parse_mdx = lambda _: parsed
        mdx.GlbBuilder = SpellBuilder
        # The ordinary unit converter derives alpha from RGB for additive layers.
        # Real additive blending happens at draw time here. Keep each map's own alpha.
        mdx.build_sd_albedo = lambda path, mode, *a: original[2](path, 2 if mode in (3, 4) else mode, *a)
        mdx.build_hd_albedo_and_orm = lambda path, orm, mode, *a: original[3](path, orm, 2 if mode in (3, 4) else mode, *a)
        stats = mdx.convert_mdx_to_glb(source, key, output, resolver, tier == 'hd', None,
                                       unit_scale=SCALE, target_lod=0, max_tex_size=256)
    finally:
        mdx.parse_mdx, mdx.GlbBuilder, mdx.build_sd_albedo, mdx.build_hd_albedo_and_orm = original
    return dict(clips=[x['name'] for x in phases.values()], phases=phases, triangles=stats['triangles'],
                geosets=stats['geosets'], joints=stats['joints'], textures=stats['texturesEmbedded'])


def select_geometry(parsed, resolver, tier):
    removed, used = [], set()
    for g in parsed['geosets']:
        if g['lod'] != 0:
            continue
        mi = g['materialId']
        layers = parsed['materials'][mi]['layers']
        # AneuTarget has a replaceable team-colour underlay followed by
        # the actual MercArrow image. Exclude the blank placeholder.
        if len(layers)>1 and parsed['textures'][layers[0]['textureId']]['replaceableId']==1:
            first=next((i for i,l in enumerate(layers) if parsed['textures'][l['textureId']]['path']),0)
            if first: del layers[:first]
        layer = layers[0]
        tid = layer['textureId']
        tex = parsed['textures'][tid] if tid < len(parsed['textures']) else {}
        name = Path(tex.get('path', '').replace('\\', '/')).stem.lower()
        # Several HD entries (notably TornadoBound_Diffuse) reference
        # missing images. Keep valid layers or try the classic equivalent.
        if (not name or name in NO_DIFFUSE or not len(g['indices']) or
                not resolver.resolve_texture_casc(tex['path'], tier == 'hd')):
            removed.append(name or 'replaceable-only')
            g['lod'] = -1
        else:
            used.add(mi)
    for i, m in enumerate(parsed['materials']):
        if i not in used:
            m['layers'] = []
    return used, removed


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    sources = json.loads(ART.read_text())['sources']
    registry = json.loads(EXISTING.read_text()) if EXISTING.exists() else {}
    reuse = {stem: k for k, stem in registry.items() if k.startswith('wcfx_s') and stem in sources
             and (EXISTING.parent / (stem + '.glb.gz')).exists()}
    index = dict(version=1, meshes={}, reuse=reuse, skipped={})
    resolver = models.PrivateResolver()
    pending = {k: row for k, row in sources.items() if k not in reuse}
    files = resolver.ensure_extracted([row.get(tier) for row in pending.values() for tier in ('hd', 'sd')])
    with TemporaryDirectory(dir=OUT) as tmp:
        for key, row in pending.items():
            if key in DEDICATED:
                index['skipped'][key] = 'dedicated:AUim'
                continue
            reason = 'no triangles'
            for tier in ('hd', 'sd'):
                if not row.get(tier):
                    continue
                source = files[row[tier]]
                blob = source.read_bytes()
                raw = dict(chunks(blob))
                if not raw.get(b'GEOS'):
                    continue
                parsed = mdx.parse_mdx(blob)
                used, hidden = select_geometry(parsed, resolver, tier)
                if not used:
                    reason = 'helper surfaces only: ' + ','.join(hidden)
                    continue
                glb = Path(tmp) / (key + '.glb')
                stats = convert(source, key, tier, parsed, raw, resolver, glb)
                packed = glb.with_suffix('.glb.gz')
                packed.write_bytes(gzip.compress(glb.read_bytes(), compresslevel=6, mtime=0))
                entry = dict(file=packed.name, tier=tier, ids=row['ids'], bytes=packed.stat().st_size, **stats)
                if hidden:
                    entry['removed'] = hidden
                index['meshes'][key] = entry
                packed.replace(OUT / packed.name)
                break
            else:
                index['skipped'][key] = reason
        manifest = Path(tmp) / 'index.json'
        manifest.write_text(json.dumps(index, separators=(',', ':'), sort_keys=True) + '\n')
        manifest.replace(OUT / manifest.name)
    meshes = index['meshes']
    print(f"{len(meshes)} spell packs ({sum(v['tier'] == 'hd' for v in meshes.values())} HD), "
          f"{len(reuse)} shared, {len(index['skipped'])} skipped, {sum(v['bytes'] for v in meshes.values())} bytes")


if __name__ == '__main__':
    main()
