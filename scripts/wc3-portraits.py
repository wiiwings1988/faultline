"""PLACEHOLDER_WC3: convert the user's local HD portrait models, never the field poses."""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import gzip
import io
from PIL import Image
import json
import os
import runpy
import struct
import sys

sys.dont_write_bytecode = True
field = runpy.run_path(str(Path(__file__).with_name('wc3-models.py')))
mdx = field['mdx']
CACHE = field['CACHE']
PACKS = CACHE / 'portraits'
SCALE = .375
VERSION = 2
parse_model = mdx.parse_mdx


def camera_data(raw):
    offset = 4
    while offset + 8 <= len(raw):
        tag, size = struct.unpack_from('<4sI', raw, offset)
        offset += 8
        if tag == b'CAMS':
            break
        offset += size
    else:
        return None
    end = offset + size
    choices = []
    while offset < end:
        length, = struct.unpack_from('<I', raw, offset)
        if length < 120 or offset + length > end:
            raise ValueError('Malformed portrait camera')
        name = raw[offset+4:offset+84].split(b'\0')[0].decode('utf-8')
        values = struct.unpack_from('<9f', raw, offset+84)
        camera = dict(name=name, eye=mdx.wc3_vec3_to_gltf(values[:3], SCALE),
                      target=mdx.wc3_vec3_to_gltf(values[6:], SCALE),
                      fov=values[3], far=values[4]*SCALE, near=values[5]*SCALE)
        pos = offset + 120
        while pos < offset + length:
            key = {b'KCTR': 'eyeTrack', b'KTTR': 'targetTrack', b'KCRL': 'roll'}[raw[pos:pos+4]]
            interp, _, keys, pos = mdx.parse_mdx_anim_track(raw, pos, 1 if key == 'roll' else 3)
            if keys:
                camera[key] = dict(step=not interp, keys=[
                    [ms, *(value if key == 'roll' else mdx.wc3_vec3_to_gltf(value, SCALE))]
                    for ms, value in keys])
        choices.append(camera)
        offset += length
    return next((cam for cam in choices if 'portrait' in cam['name'].lower()), choices[0])


def portrait_only(data):
    parsed = parse_model(data)
    seqs = parsed['sequences']
    parsed['sequences'] = [s for s in seqs if s['name'].lower().startswith('portrait')] or seqs
    return parsed


class PortraitBuilder(mdx.GlbBuilder):
    # Keep native-sized face textures at up to 512. WebP keeps alpha lossless
    # for the cutout, hair and team channels while reducing on-demand transfer.
    def add_png_texture(self, png_bytes, name):
        with Image.open(io.BytesIO(png_bytes)) as image:
            stream = io.BytesIO()
            image.save(stream, format="WEBP", quality=93, method=3, exact=True)
        view = self.add_bytes(stream.getvalue())
        self.images.append(dict(bufferView=view, mimeType="image/webp", name=name))
        self.textures.append(dict(sampler=0, extensions={"EXT_texture_webp": {"source":len(self.images)-1}}))
        return len(self.textures)-1

    def pack_glb(self, document):
        if self.images:
            document['extensionsUsed'] = ['EXT_texture_webp']
            document['extensionsRequired'] = ['EXT_texture_webp']
        return super().pack_glb(document)


def init_worker():
    global resolver
    field['init_worker']()
    resolver = field['init_worker'].__globals__['resolver']
    mdx.parse_mdx = portrait_only
    mdx.GlbBuilder = PortraitBuilder


def with_camera(glb, info):
    # glTF scene extras travel in the same lazy module as the face and bones.
    # A clip's MDX starting time is needed for absolute camera keys.
    n, = struct.unpack_from('<I', glb, 12)
    document = json.loads(glb[20:20+n])
    document['scenes'][0]['extras'] = {'wcPortrait': info}
    metadata = json.dumps(document, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    metadata += b' ' * (-len(metadata) % 4)
    tail = glb[20+n:]
    return struct.pack('<4sIII4s', b'glTF', 2, 20+len(metadata)+len(tail), len(metadata), b'JSON') + metadata + tail


def convert(job):
    code, path = job
    dest = PACKS / (code+'.glb.gz')
    record = PACKS / (code+'.json')
    if record.is_file() and dest.is_file():
        entry = json.loads(record.read_text())
        if entry['version'] == VERSION and entry['source'] == path.name:
            return code, entry
    raw = path.read_bytes()
    camera = camera_data(raw)
    seqs = portrait_only(raw)['sequences']
    starts = {s['name']:s['startMs'] for s in seqs}
    with TemporaryDirectory(dir=PACKS) as working:
        output = Path(working) / (code+'.glb')
        stats = mdx.convert_mdx_to_glb(path, code, output, resolver, True, None,
            unit_scale=SCALE, target_lod=0, max_tex_size=512)
        info = dict(camera=camera, starts=starts)
        binary = with_camera(output.read_bytes(), info)
        packed = output.with_suffix('.gz')
        packed.write_bytes(gzip.compress(binary, compresslevel=3, mtime=0))
        packed.replace(dest)
        entry = dict(version=VERSION, source=path.name, clips=stats['animations'],
                     camera=camera and camera['name'], moving=bool(camera and ('eyeTrack' in camera or 'targetTrack' in camera)),
                     meshes=stats['geosets'], vertices=stats['vertices'], textures=stats['texturesEmbedded'])
        tmp = output.with_suffix('.json')
        tmp.write_text(json.dumps(entry))
        tmp.replace(record)
    return code, entry


def main():
    PACKS.mkdir(parents=True, exist_ok=True)
    source = field['PrivateResolver']()
    unique, mapping, missing = {}, {}, []
    for code, unit in field['catalog'].melee_units().items():
        model = unit['assets']['modelHdMdxCasc']
        portrait = source.by_lower.get(model[:-4].lower() + '_portrait.mdx') if model else None
        if portrait:
            mapping[code] = unique.setdefault(portrait, code)
        else:
            missing.append(code)
    paths = source.ensure_extracted(unique)
    jobs = [(code, paths[path]) for path,code in unique.items()]
    # Read texture references in batches so parallel actors never race to
    # extract the same material into the worktree.
    textures = set()
    for code,path in jobs:
        if (PACKS / (code+'.glb.gz')).is_file():
            continue
        for texture in parse_model(path.read_bytes())['textures']:
            if texture['path']:
                key = source.resolve_texture_casc(texture['path'], prefer_hd=True)
                if key:
                    textures.add(key)
    if textures:
        source.ensure_extracted(textures)
    records = {}
    with ProcessPoolExecutor(max_workers=min(3,os.cpu_count() or 1),initializer=init_worker) as pool:
        for code, record in pool.map(convert, jobs):
            records[code] = record
            if len(records)%20 == 0:
                print('WC3 portrait',len(records),'/',len(jobs),flush=True)
    index = dict(version=VERSION, mapping=mapping, records=records, missing=missing)
    with TemporaryDirectory(dir=CACHE) as work:
        manifest = Path(work)/'portraits.json'
        manifest.write_text(json.dumps(index,sort_keys=True,indent=2))
        manifest.replace(CACHE/'portraits.json')
    talk = sum(any('talk' in clip.lower() for clip in record['clips']) for record in records.values())
    print('PLACEHOLDER_WC3:',len(mapping),'kinds,',len(records),'portraits,',talk,'with speech; no portrait:',missing)


if __name__ == '__main__':
    main()
