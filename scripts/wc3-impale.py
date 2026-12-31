"""PLACEHOLDER_WC3. Convert the two local AUim rigid rigs, including BUim's rider."""
import base64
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
OUT = models.CACHE / 'impale'
SKIN = models.REF / 'wc3-placeholder/raw/war3.w3mod:units/abilityskin.txt'
HD = 'war3.w3mod:_hd.w3mod:'
SD = 'war3.w3mod:'
SCALE = .375


def sources():
    text = SKIN.read_text(encoding='utf-8-sig')
    paths = {}
    for kind, section, field in [('miss','AUim','Specialart'), ('hit','BUim','Effectart')]:
        block = text.split('['+section+']',1)[1].split('[',1)[0]
        value = next(line.split('=',1)[1] for line in block.splitlines() if line.startswith(field+'='))
        paths[kind] = str(Path(value.replace('\\','/').lower()).with_suffix('.mdx'))
    return paths


def webp(image):
    out = io.BytesIO()
    image.save(out,format='WEBP',lossless=True,exact=True,method=3)
    return 'data:image/webp;base64,' + base64.b64encode(out.getvalue()).decode()


def chunk(data, wanted):
    pos = 4
    while pos+8 <= len(data):
        tag, size = struct.unpack_from('<4sI',data,pos)
        pos += 8
        if tag == wanted:
            return data[pos:pos+size]
        pos += size
    raise ValueError(f'No {wanted} on Impale')


def material(parsed, resolver):
    layer = parsed['materials'][0]['layers'][0]
    names = {}
    for i, role in enumerate(('diffuse','normal','orm','emissive')):
        texture = parsed['textures'][layer['texSlots'][i]]['path']
        if 'Black32' in texture:
            continue
        names[role] = resolver.resolve_texture_casc(texture,True)
    files = resolver.ensure_extracted(names.values())
    urls = {}
    for role, path in names.items():
        file = files[path]
        if role == 'normal':
            file = io.BytesIO(models.mdx.build_normal_png(file))
        with Image.open(file) as image:
            urls[role] = webp(image.convert('RGBA'))
    return dict(filter=layer['filterMode'], textures=urls)


def track(node, tag, start):
    mode, global_id, points = node['tracks'][tag]
    if mode != 1 or global_id != -1:
        raise ValueError('Expected local linear Impale joint tracks')
    values = []
    for ms, value in points:
        v = models.mdx.wc3_quat_to_gltf(value) if tag == 'KGRT' else models.mdx.wc3_vec3_to_gltf(value,SCALE)
        values.append([(ms-start)/1000,*v])
    return values


def rigid_parts(parsed, geo, start):
    # Every triangle has one full-weight joint. Partition only by that
    # original binding. Static mesh points are expressed around each pivot.
    ids = geo['skinJoints'][:,0]
    if not np.all(geo['skinWeights'][:,0] == 255):
        raise ValueError('Unexpected blended Impale skin')
    faces = geo['indices'].reshape(-1,3)
    if not np.all(ids[faces] == ids[faces[:,0],None]):
        raise ValueError('Impale triangle spans several joints')
    for index in np.unique(ids):
        node = parsed['nodesByOid'][index]
        if node['parentId'] != -1 or 'KGSC' in node['tracks']:
            raise ValueError('Impale requires independent rigid roots')
        subset = np.flatnonzero(ids == index)
        indices = np.searchsorted(subset,faces[ids[faces[:,0]] == index].flatten())
        pivot = parsed['pivots'][index]
        v = (geo['vertices'][subset]-pivot)[:,[1,2,0]] * SCALE
        normals = geo['normals'][subset][:,[1,2,0]]
        yield dict(name=node['name'],pivot=models.mdx.wc3_vec3_to_gltf(pivot,SCALE),
                   vertices=v.flatten().tolist(),normal=normals.flatten().tolist(),
                   uv=geo['uvs'][subset].flatten().tolist(),indices=indices.tolist(),
                   position=track(node,'KGTR',start),rotation=track(node,'KGRT',start))


def emitter(data, parsed, geo):
    # The original classic PRE2 windows and speeds drive a bounded
    # approximation. The HD particle executable is never loaded at runtime.
    seq = chunk(data,b'SEQS')
    start,end = struct.unpack_from('<II',seq,80)
    raw = chunk(data,b'PRE2')
    size, node = struct.unpack_from('<II',raw)
    raw = raw[:size]
    oid, parent = struct.unpack_from('<Ii',raw,88)
    pivot = struct.unpack_from('<3f',chunk(data,b'PIVT'),oid*12)
    if parent != -1:
        # The classic contact emitter sits just below the tip. Map its
        # relative height to the shorter HD spike, then follow that bone.
        old = models.mdx.parse_mdx(data)['geosets'][0]['vertices'][:,2]
        new = geo['vertices'][:,2]
        fraction = (pivot[2]-old.min()) / np.ptp(old)
        base = new.min() + fraction*np.ptp(new)
        motion = parsed['nodesByOid'][parent]['tracks']['KGTR'][2]
        times, heights = zip(*[(ms,v[2]) for ms,v in motion])
    offset = node+4
    speed, variance, angle, gravity, life, _, width, length = struct.unpack_from('<8f',raw,offset)
    split, = struct.unpack_from('<f',raw,offset+52)
    alpha = [v/255 for v in struct.unpack_from('<3B',raw,offset+92)]
    sizes = [v*SCALE for v in struct.unpack_from('<3f',raw,offset+95)]

    def scalar(tag, default, ms):
        if tag not in raw:
            return default
        mode, _, keys, _ = models.mdx.parse_mdx_anim_track(raw,raw.index(tag),1)
        if not mode:
            return next((v[0] for t,v in reversed(keys) if t <= ms), default)
        return float(np.interp(ms,[t for t,v in keys],[v[0] for t,v in keys]))

    births = []
    credit = 0
    for ms in range(start,end):
        if not scalar(b'KP2V',1,ms):
            continue
        credit += scalar(b'KP2E',0,ms)/1000
        if credit >= 1:
            z = pivot[2] if parent == -1 else base + np.interp(ms-start,times,heights)
            births.append([(ms-start)/1000,scalar(b'KP2S',speed,ms)*SCALE,float(z)*SCALE])
            credit -= 1
    return dict(life=life, variance=variance, spread=float(np.deg2rad(angle)), gravity=gravity*SCALE,
                width=width*SCALE, length=length*SCALE, split=split, alpha=alpha, size=sizes, births=births)


def export(source, resolver):
    base = source[:-4]
    files = resolver.ensure_extracted([HD+source,SD+source,HD+base+'.pkb'])
    parsed = models.mdx.parse_mdx(files[HD+source].read_bytes())
    birth = next(s for s in parsed['sequences'] if s['name']=='Birth')
    start = birth['startMs']
    geo, = [g for g in parsed['geosets'] if g['lod']==0]
    rig = dict(source=HD+source,clip=birth['name'],duration=(birth['endMs']-start)/1000,
               material=material(parsed,resolver),joints=list(rigid_parts(parsed,geo,start)),
               emitter=emitter(files[SD+source].read_bytes(),parsed,geo))
    for node in parsed['nodesByOid'].values():
        if node['name']=='Sprite First Ref':
            rig['lift'] = [[t,y] for t,x,y,z in track(node,'KGTR',start)]
    return rig, files[HD+base+'.pkb'].read_bytes().lower()


def fx_atlas(graphs, resolver):
    pages = {
        'dust':('flipbooks/fb_smokeblur_bw_8x8',0,0,512,8),
        'wispy':('smoke/smoke_wispy_soft_2x2',512,0,256,2),
        'liquid':('liquid/liquid_bw_2x2',768,0,256,2),
        'flash':('flare/flaresimple_bw',512,256,128,1),
    }
    atlas = Image.new('RGBA',(1024,512))
    paths = [HD+'textures/fx/'+v[0]+'.dds' for v in pages.values()]
    files = resolver.ensure_extracted(paths)
    rects = {}
    for path,(name,(ref,x,y,size,cells)) in zip(paths,pages.items()):
        if ('textures/fx/'+ref+'.tif').encode() not in graphs:
            raise ValueError('Missing Impale particle binding '+ref)
        with Image.open(files[path]) as im:
            atlas.paste(im.convert('RGBA').resize((size,size),Image.Resampling.LANCZOS),(x,y))
        rects[name] = [x,y,size//cells,cells]
    return dict(url=webp(atlas),pages=rects)


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    models.CACHE = OUT
    resolver = models.PrivateResolver()
    payload = dict(version=1)
    graphs = []
    for kind, path in sources().items():
        rig, graph = export(path,resolver)
        payload[kind] = rig
        graphs.append(graph)
        print('PLACEHOLDER_WC3',path,len(rig['joints']),'joints,',
              sum(len(j['indices'])//3 for j in rig['joints']),'triangles,',rig['duration'],'s')
    if not payload['hit'].get('lift'):
        raise ValueError('Missing BUim Sprite First Ref')
    payload['particles'] = fx_atlas(b'\n'.join(graphs),resolver)
    with TemporaryDirectory(dir=OUT) as tmp:
        file = Path(tmp)/'index.json'
        file.write_text(json.dumps(payload,allow_nan=False,separators=(',',':')))
        file.replace(OUT/file.name)


if __name__ == '__main__':
    main()
