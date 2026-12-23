"""PLACEHOLDER_SC2. Pack the original rigs with linear material masks and unclipped albedo."""
import argparse
from io import BytesIO
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory

from PIL import Image
from export import adapter, BASE, HERE, OUT, ROOT

SOURCE = ROOT / 'assets/placeholder-sc2/campaign'
MODELS = ROOT / 'assets/placeholder-sc2/terran/models'
COLOR = {
    'marine': 'marineportrait_diff',
    'hydra': 'hydraliskportrait_diffuse',
    'templar': 'hightemplarportrait_diff',
}


def encode(image):
    # 4:4:4 keeps blue/gold trim and tangent-space X/Y independent.
    stream = BytesIO()
    image.convert('RGB').save(stream, format='JPEG', quality=96, subsampling=0)
    return stream.getvalue()


def align(data, padding=b'\x00'):
    return data + padding * (-len(data) % 4)


def pack(key, textures):
    vehicle = key == 'medivac'
    raw = ((MODELS if vehicle else SOURCE) / (key+'.glb')).read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20+size])
    payload = memoryview(raw)[28+size:]
    data = bytearray()
    images = {im['bufferView']: im for im in doc['images']}
    color_name = COLOR.get(key, '') + '_baseColor'
    spec_name = ('hightemplarportrait_spec' if key=='templar' else COLOR.get(key, '')) + '_mr'
    found = set()
    for index, view in enumerate(doc['bufferViews']):
        off = view.get('byteOffset', 0)
        block = payload[off:off + view['byteLength']]
        if index in images:
            image = images[index]
            name = image['name']
            if vehicle:
                # The private campaign GLTFLoader has no battle mip streamer.
                # Package just the visible hull's HD maps for the entire fleet.
                uri = image.get('extras', {}).get('hdUri')
                if uri and name.startswith('medivac_'):
                    src = (MODELS / uri).resolve()
                    if src.parent != (MODELS / 'shared-tex').resolve():
                        raise ValueError('Unexpected image path: '+uri)
                    block = src.read_bytes()
                    image['mimeType'] = {'.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png'}[src.suffix]
                    image['extras'].pop('hdUri')
                    image['extras'].pop('hdPack',None)
            elif name == color_name:
                # Original DDS RGB was brightened by 1.7 before quantisation in
                # the preview. Restore the unclipped channels before lighting.
                with Image.open(textures/(COLOR[key]+'.dds')) as base:
                    block = encode(base)
                image['mimeType'] = 'image/jpeg'
                found.add('albedo')
            elif name == spec_name:
                block = (OUT/(key+'.webp')).read_bytes()
                image['mimeType'] = 'image/webp'
                image['extras'] = {'portraitMask': key}
                found.add('mask')
            elif name.endswith('_normal') or name == 'marineportrait_spec_mr':
                with Image.open(BytesIO(block)) as original:
                    block = encode(original)
                image['mimeType'] = 'image/jpeg'
        view.update(byteOffset=len(data), byteLength=len(block))
        data.extend(block)
        data.extend(bytes(-len(data) % 4))
    if not vehicle and found != {'albedo','mask'}:
        raise ValueError('Missing campaign surface data for '+key)
    doc['buffers'][0]['byteLength'] = len(data)
    description = align(json.dumps(doc, separators=(',',':')).encode(), b' ')
    out = struct.pack('<4sIIII', b'glTF', 2, 28+len(description)+len(data), len(description), 0x4E4F534A)
    out += description + struct.pack('<I4s', len(data), b'BIN\x00') + data
    (OUT / (key+'.glb')).write_bytes(out)
    print(key, len(raw), '->', len(out))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-cache', type=Path)
    args = parser.parse_args()
    with TemporaryDirectory(dir=HERE, prefix='.raw-') as temp:
        adapter.CACHE_DIR = args.source_cache or Path(temp)
        if not args.source_cache:
            adapter.CascAssetResolver().ensure_extracted([BASE+'textures/'+s+'.dds' for s in COLOR.values()])
        for key in COLOR:
            pack(key, adapter.CACHE_DIR / BASE / 'textures')
        pack('medivac', None)


if __name__ == '__main__':
    main()
