"""PLACEHOLDER_SC2. Prepare just the HUD rigs declared in roles.json from local project sources."""
from io import BytesIO
import json
import math
from pathlib import Path
import re
import struct
import sys
from tempfile import TemporaryDirectory

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
DEST = ROOT / 'assets/placeholder-sc2/hud-portraits'
PACKS = ROOT / 'src/presentation/sc2/packs'
sys.path.insert(0, str(ROOT / '参考/tools'))
import m3_to_glb as adapter
import closeups

ROLES = json.loads((DEST / 'roles.json').read_text())
WIRES = {'dark_templar': 'wireframe-protoss-darktemplar00.dds', 'medic': 'wireframe-terran-medic.dds'}


def write(file, data):
    if not file.exists() or file.read_bytes() != data:
        file.write_bytes(data)


def append_camera(doc, model):
    # M3 cameras point along local -Z with +Y up, before the converter's
    # basis change. Keep the animated joint, with the glTF correction below it.
    # Some rigs spell this CameraPortait or CameraPorrtait and put the
    # tighter Avatar camera first. The HUD uses the full portrait view.
    cam = next(c for c in model.cameras if 'avatar' not in c.name.lower())
    joint = doc['skins'][0]['joints'][cam.boneIndex]
    near = max(.0001, cam.nearClip.initValue)
    projection = dict(yfov=cam.fieldOfView.initValue, znear=near, zfar=cam.farClip.initValue)
    if not (0 < projection['yfov'] < math.pi and projection['zfar'] > near):
        raise ValueError(f'Invalid portrait camera: {projection}')
    doc['cameras'] = [dict(type='perspective', perspective=projection)]
    doc['nodes'][joint].setdefault('children', []).append(len(doc['nodes']))
    q = math.sqrt(.5)
    doc['nodes'].append(dict(name='HudCamera', camera=0, rotation=[-q, 0, 0, q]))
    return cam.name, round(math.degrees(projection['yfov']), 1)


def texture(image, blob):
    # Retain alpha on cutout and light cards. RGB-only normals need 4:4:4.
    out = BytesIO()
    with Image.open(image) as src:
        src.thumbnail((512, 512), Image.Resampling.LANCZOS)
        if 'A' in src.getbands() and src.getextrema()[3][0] < 255:
            src.save(out, format='PNG')
        else:
            src.convert('RGB').save(out, format='JPEG', quality=91, subsampling=0)
            blob['mimeType'] = 'image/jpeg'
    return out.getvalue()


def compact(doc, payload, key, model, resolver):
    original_size = len(payload)
    if key in closeups.SURFACES:
        payload = bytearray(payload)
        closeups.apply(key, model, doc, payload, resolver)
    images = {im['bufferView']: im for im in doc['images']}
    data = bytearray()
    for index, view in enumerate(doc['bufferViews']):
        off = view.get('byteOffset', 0)
        block = payload[off:off + view['byteLength']]
        if index in images and off < original_size:
            block = texture(BytesIO(block), images[index])
        view.update(byteOffset=len(data), byteLength=len(block))
        data.extend(block)
        data.extend(bytes(-len(data) % 4))
    doc['buffers'][0]['byteLength'] = len(data)
    description = json.dumps(doc, separators=(',', ':')).encode()
    description += b' ' * (-len(description) % 4)
    head = struct.pack('<4sIIII', b'glTF', 2, 28 + len(description) + len(data), len(description), 0x4E4F534A)
    return head + description + struct.pack('<I4s', len(data), b'BIN\x00') + data


def build(key, path, resolver):
    model = adapter.m3.loadModel(str(path))
    tmp = adapter.CACHE_DIR / (key + '.glb')
    adapter.convert_m3_file_to_glb(path, key, tmp, resolver, None, exposure=1.12)
    raw = tmp.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20 + size])
    camera = append_camera(doc, model)
    clips = [a['name'] for a in doc.get('animations', []) if re.match('^(stand|talk)', a['name'], re.I)]
    if not clips:
        raise ValueError('No animated portrait poses')
    data = compact(doc, memoryview(raw)[28 + size:], key, model, resolver)
    write(DEST / (key + '.glb'), data)
    module = (f'// PLACEHOLDER_SC2: HUD {key}\n'
              f"import bytes from '../../../../assets/placeholder-sc2/hud-portraits/{key}.glb'\n"
              'export default bytes\n')
    write(PACKS / f'radio-{key}.ts', module.encode())
    print(key, len(data), camera, ', '.join(clips), flush=True)


def main():
    # The volume pass has two variable uint32s in the portrait files.
    # This private import does not render the M3 volume pass.
    for field in adapter.m3.structures['VOL_'].getVersion(0).fields:
        if field.name in ('unknown2', 'unknown3'):
            field.expectedValue = None
    resolver = adapter.CascAssetResolver()
    wanted = set(ROLES.values()) if not sys.argv[1:] else {ROLES[unit] for unit in sys.argv[1:] if unit != '--stills'}
    paths = {}
    for key in wanted:
        matches = [p for p in resolver.by_filename[key + '.m3'] if '/portraits/' in p]
        if len(matches) != 1:
            raise ValueError(f'Ambiguous source for {key}: {matches}')
        paths[key] = matches[0]
    wires = {role: resolver.resolve_texture_casc(file) for role, file in WIRES.items()}
    wires['static'] = resolver.resolve_texture_casc('terranportraittransition_static.dds')
    with TemporaryDirectory(dir=HERE, prefix='.portrait-') as tmp:
        adapter.CACHE_DIR = Path(tmp)
        sources = resolver.ensure_extracted([*paths.values(), *wires.values()])
        for name, source in wires.items():
            buf = BytesIO()
            with Image.open(sources[source]) as img:
                img.save(buf, format='PNG')
            write(DEST / ('static.png' if name == 'static' else name + '-wire.png'), buf.getvalue())
        # Resolve the texture set once. The shared converter then reads it
        # from a private staging area without modifying the reference collection.
        textures = set()
        for source in sorted(paths.values()):
            model = adapter.m3.loadModel(str(sources[source]))
            for mat in model.standardMaterials:
                for field in ('diffuseLayer', 'normalLayer', 'specularLayer', 'emissiveLayer',
                              'emissive2Layer', 'alphaMaskLayer'):
                    layer = adapter.layer_first(mat, field)
                    if layer:
                        path = resolver.resolve_texture_casc(layer.imagePath)
                        if path:
                            textures.add(path)
        resolver.ensure_extracted(sorted(textures))
        for key in sorted(wanted):
            build(key, sources[paths[key]], resolver)


if __name__ == '__main__':
    main()
