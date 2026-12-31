"""PLACEHOLDER_WC3. Resolve local faction BirthLinks and their material tracks."""
import gzip
import json
import runpy
import struct
from pathlib import Path
from tempfile import TemporaryDirectory

models = runpy.run_path(str(Path(__file__).with_name('wc3-models.py')))
mdx = models['mdx']
out = models['CACHE'] / 'birth'
# Names follow the raw Animprops tags. The Tree of Life is rooted (Alternate)
# while the other five Ancients have just one unqualified Birth clip.
upgrades = {code:rank for rank, codes in (
    ('First', 'hkee hgtw ostr etoa unp1 uzg1'),
    ('Second', 'hcas hctw ofrt etoe unp2 uzg2'),
    ('Third', 'hatw'),
) for code in codes.split()}


def birth_name(code):
    words = ['Birth']
    if code in upgrades:
        words.append('Upgrade')
    if code in ('etol', 'etoa', 'etoe'):
        words.append('Alternate')
    if code in upgrades:
        words.append(upgrades[code])
    return ' '.join(words)


def records(data):
    pos = 0
    while pos < len(data):
        size, = struct.unpack_from('<I', data, pos)
        if size < 4 or pos + size > len(data):
            raise ValueError('Invalid MDX record')
        yield data[pos:pos+size]
        pos += size


def chunks(data):
    result = {}
    pos = 4
    while pos < len(data):
        key, size = struct.unpack_from('<4sI', data, pos)
        result[key] = data[pos+8:pos+8+size]
        pos += size+8
    return result


def curve(blob, tag, start, end, default, channel=None):
    pos = blob.find(tag)
    if pos < 0:
        return default
    mode, _, keys, _ = mdx.parse_mdx_anim_track(blob, pos, 1 if channel is None else 3)
    samples = [(t-start, round(v[channel or 0], 6)) for t, v in keys if start <= t <= end]
    if not samples:
        return default
    if all(v == samples[0][1] for t,v in samples):
        return samples[0][1]
    return {'step': mode == 0, 'keys': [x for point in samples for x in point]}


def layers(data, parsed, sequence):
    # Node suffixes are original geoset numbers, not material or GLB primitive indices.
    mats = list(records(data[b'MTLS']))
    tex = list(records(data.get(b'TXAN', b'')))
    start, end = sequence['startMs'], sequence['endMs']
    result = {}
    for i, geo in enumerate(parsed['geosets']):
        if geo['lod'] != 0:
            continue
        mat = mats[geo['materialId']]
        layer = mat[mat.index(b'LAYS')+8:]
        mode, flags, _, uv_id, _, alpha, emissive = struct.unpack_from('<IIIiIff',layer,4)
        values = dict(mode=mode, alpha=curve(layer,b'KMTA',start,end,alpha),
                      light=curve(layer,b'KMTE',start,end,emissive))
        if uv_id >= 0:
            values['scrollU'] = curve(tex[uv_id], b'KTAT', start, end, 0, 0)
            values['scroll'] = curve(tex[uv_id], b'KTAT', start, end, 0, 1)
        result[i] = values
    return result


def attachment(data, sequence):
    for entry in records(data.get(b'ATCH', b'')):
        node, offset = mdx.parse_mdx_node(entry,4)
        if 'BirthLink' not in node['name']:
            continue
        visible = curve(entry[offset+264:], b'KATV', sequence['startMs'], sequence['endMs'], 1)
        if not visible:
            continue
        path = entry[offset:offset+260].split(b'\0')[0].decode().lower().replace('\\','/')
        return node['name'], 'war3.w3mod:_hd.w3mod:' + str(Path(path).with_suffix('.mdx'))
    return None, None


def export_link(path, key, resolver, temp):
    raw = path.read_bytes()
    parsed = mdx.parse_mdx(raw)
    # Some files repeat the same 0..60000 interval under many names.
    # Keep the original Birth once, including its full bone and visibility tracks.
    sequence = next(s for s in parsed['sequences'] if s['name'] == 'Birth')
    parsed['sequences'] = [sequence]
    source = mdx.parse_mdx
    try:
        mdx.parse_mdx = lambda _: parsed
        file = temp / (key+'.glb')
        mdx.convert_mdx_to_glb(path, key, file, resolver, True, None,
                               unit_scale=.375, target_lod=0, max_tex_size=512)
    finally:
        mdx.parse_mdx = source
    glb = file.read_bytes()
    size, = struct.unpack_from('<I', glb, 12)
    doc = json.loads(glb[20:20+size])
    if not doc.get('animations') or any('baseColorTexture' not in m['pbrMetallicRoughness'] for m in doc['materials']):
        raise ValueError('Incomplete construction rig: ' + key)
    packed = file.with_suffix('.glb.gz')
    packed.write_bytes(gzip.compress(glb, compresslevel=3, mtime=0))
    return layers(chunks(raw), parsed, sequence)


def main():
    out.mkdir(parents=True, exist_ok=True)
    mdx.build_hd_albedo_and_orm = models['keep_team_mask']
    resolver = models['PrivateResolver']()
    units = {k:u['assets']['modelHdMdxCasc'] for k,u in models['catalog'].melee_units().items()
             if u['race'] in models['catalog'].BASES and u['isStructure'] and k!='ndfl'}
    originals = resolver.ensure_extracted(units.values())
    forms, links = {}, {}
    for code, path in units.items():
        raw = originals[path].read_bytes()
        data = chunks(raw)
        parsed = mdx.parse_mdx(raw)
        name = birth_name(code)
        seq = next(s for s in parsed['sequences'] if s['name']==name)
        anchor, link = attachment(data, seq)
        key = Path(link).stem if link else None
        if link:
            links[key] = link
        elif code not in ('uzg1','uzg2'):
            raise ValueError('Missing active BirthLink for ' + code)
        forms[code] = dict(clip=name, anchor=anchor, model=key, layers=layers(data,parsed,seq))
    files = resolver.ensure_extracted(links.values())
    with TemporaryDirectory(dir=out) as folder:
        temp = Path(folder)
        rigs = {key:export_link(files[path],key,resolver,temp) for key,path in links.items()}
        manifest = temp / 'index.json'
        manifest.write_text(json.dumps(dict(version=2,forms=forms,rigs=rigs), allow_nan=False, separators=(',',':')))
        for packed in temp.glob('*.glb.gz'):
            packed.replace(out / packed.name)
        manifest.replace(out / manifest.name)
    print(f'PLACEHOLDER_WC3 · 四族建筑 {len(forms)} 个形态，{len(links)} 套独立施工模型')


if __name__ == '__main__':
    main()
