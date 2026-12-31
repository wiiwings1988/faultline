"""PLACEHOLDER_WC3. Ambt supplies the field water separately from the emow building."""
import base64
import importlib.util
from io import BytesIO
import json
import math
from pathlib import Path
import re
import runpy
import struct
from tempfile import TemporaryDirectory

from PIL import Image

spec = importlib.util.spec_from_file_location('wc3_models', Path(__file__).with_name('wc3-models.py'))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
OUT = models.CACHE / 'moon-well'
ART = models.REF / 'wc3-placeholder/raw/war3.w3mod:units/abilityskin.txt'
HD = 'war3.w3mod:_hd.w3mod:'
SD = 'war3.w3mod:'
PARTICLES = runpy.run_path(str(Path(__file__).with_name('wc3-emitters.py')))['particle_layers']
PAGES = {
    'beam':'gradient/softbeam_bw', 'spark':'flare/flaresimple01_bw',
    'ring':'shockwave/wavering_bw', 'corona':'shockwave/cleanwavesoft_bw',
    'glow':'flare/flaresimple_bw', 'wave':'shockwave/shockwavesoft_bw',
}


def chunk(data, name):
    i = 4
    while i < len(data):
        tag, size = struct.unpack_from('<4sI',data,i)
        i += 8
        if tag == name:
            return data[i:i+size]
        i += size
    raise ValueError(f'Missing {name} on moon well')


def art_paths():
    section = ART.read_text(encoding='utf-8-sig').split('[Ambt]',1)[1].split('[',1)[0]
    fields = dict(row.split('=',1) for row in section.splitlines() if '=' in row)
    def path(key):
        entry = fields[key].split(',')[0].strip().replace('\\','/').lower()
        return str(Path(entry).with_suffix('.mdx'))
    return path('Effectart'), path('Casterart')


def frame_tracks(blob):
    # The HD layer interleaves an animation after each texture slot. A
    # fixed-stride slot reader loses the entire normal map sequence.
    mats = chunk(blob,b'MTLS')
    tracks = []
    for m in re.finditer(b'KMTF',mats):
        count, mode, sequence = struct.unpack_from('<IIi',mats,m.start()+4)
        if mode or sequence != 0:
            raise ValueError('Expected discrete globally timed moon water frames')
        tracks.append([struct.unpack_from('<II',mats,m.start()+16+i*8) for i in range(count)])
    diffuse, normal = tracks
    if [t for t,_ in diffuse] != [t for t,_ in normal]:
        raise ValueError('Water and normal keys are out of sync')
    return diffuse, normal


def image_url(image):
    stream = BytesIO()
    image.save(stream,format='WEBP',lossless=True,exact=True,method=3)
    return 'data:image/webp;base64,'+base64.b64encode(stream.getvalue()).decode()


def atlas(frames,columns):
    first = frames[0]
    w,h = first.size
    sheet = Image.new(first.mode,(w*columns,h*math.ceil(len(frames)/columns)))
    for i,image in enumerate(frames):
        if image.size != first.size:
            raise ValueError('Mismatched moon well frame size')
        sheet.paste(image,((i%columns)*w,(i//columns)*h))
    return image_url(sheet)


def mesh(g):
    # The two planar geosets share one unanimated joint at the origin.
    vec = models.mdx.wc3_vec3_to_gltf
    return dict(name=g['lodName'],vertices=[x for v in g['vertices'] for x in vec(v,.375)],
                uv=g['uvs'].flatten().tolist(),indices=g['indices'].tolist())


def particles(resolver, files, effect, caster):
    # Read the native atlas references from HD CORN dependencies; do not
    # load or evaluate any compiled PopcornFX code in the game.
    graphs = b'\n'.join(files[HD+f[:-4]+'.pkb'].read_bytes().lower() for f in (effect,caster))
    pages = [HD+'textures/fx/'+path+'.dds' for path in PAGES.values()]
    sheets = resolver.ensure_extracted(pages)
    images = []
    for key,path in zip(pages,PAGES.values()):
        if ('textures/fx/'+path+'.tif').encode() not in graphs:
            raise ValueError('Unbound moon well effect texture '+path)
        with Image.open(sheets[key]) as im:
            images.append(im.convert('RGBA').resize((128,128),Image.Resampling.LANCZOS))
    idle, = PARTICLES(files[SD+effect].read_bytes())
    released = files[SD+caster].read_bytes()
    cast, = PARTICLES(released)
    start, = struct.unpack_from('<I',chunk(released,b'SEQS'),80)
    layer = chunk(released,b'PRE2')
    _,_,rates,_ = models.mdx.parse_mdx_anim_track(layer,layer.index(b'KP2E'),1)
    cast['start'] = (rates[0][0]-start)/1000
    cast['end'] = (next(ms for ms,v in rates if v[0]==0)-start)/1000
    cast['rate'] = rates[0][1][0]
    return dict(url=atlas(images,3),pages=list(PAGES),idle=idle,cast=cast)


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    models.CACHE = OUT
    resolver = models.PrivateResolver()
    effect,caster = art_paths()
    paths = [prefix+source for source in (effect,caster) for prefix in (HD,SD)]
    paths += [HD+source[:-4]+'.pkb' for source in (effect,caster)]
    files = resolver.ensure_extracted(paths)
    raw = files[HD+effect].read_bytes()
    source = models.mdx.parse_mdx(raw)
    diffuse, normal = frame_tracks(raw)
    period, = struct.unpack('<I',chunk(raw,b'GLBS'))
    ids = {i for _,i in diffuse+normal} | {2,9}
    names = {i:resolver.resolve_texture_casc(source['textures'][i]['path'],True) for i in ids}
    media = resolver.ensure_extracted(names.values())
    def texture(i):
        return media[names[i]]
    def color(i):
        with Image.open(texture(i)) as image:
            return image.convert('RGBA')
    def normal_map(i):
        # Decode the original two-channel normals using the same handedness
        # as the existing field material converter.
        return Image.open(BytesIO(models.mdx.build_normal_png(texture(i)))).convert('RGB')
    water, rim = map(mesh,source['geosets'])
    cols = 8
    payload = dict(version=1,effect=effect,caster=caster,water=water,rim=rim,
                   period=period,keys=[ms for ms,_ in diffuse],cols=cols,
                   diffuse=atlas([color(i) for _,i in diffuse],cols),
                   normal=atlas([normal_map(i) for _,i in normal],cols),
                   roughness=color(2).getpixel((0,0))[1]/255,edge=image_url(color(9)),
                   particles=particles(resolver,files,effect,caster))
    with TemporaryDirectory(dir=OUT) as temp:
        path = Path(temp)/'index.json'
        path.write_text(json.dumps(payload,separators=(',',':'),allow_nan=False))
        path.replace(OUT/'index.json')
    print('PLACEHOLDER_WC3 · MoonWellTarget',len(diffuse),'paired frames,',
          period,'ms · MoonWellCasterArt ·',len(PAGES),'effect pages')


if __name__=='__main__':
    main()
