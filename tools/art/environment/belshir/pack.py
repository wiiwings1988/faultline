"""PLACEHOLDER_SC2 — rebind the supplied local BelShir study's scenery to M3 passes.

The survey, water and terrain cutouts are invariant. Scenery
must be regrouped *before* spatial batching: even identical texture tuples can
have different lighting and animation parameters across adjacent model parts.
"""
import collections
import functools
import io
import json
import math
import struct
import subprocess
import sys
import zlib
from pathlib import Path

import native_terrain
import native_water
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[4]
LIB = (ROOT/'参考/地貌/SC2-3.1.4').resolve()
BASE = ROOT/'assets/environment/belshir/01/scene.bin'
OUT = ROOT/'assets/environment/belshir/05/scene.bin'
# The common encoder can also be driven by a map profile. Do not import
# the legacy study or read its separate v1 base when encoding other maps.
def configure(context, metadata):
    global art, conv, head, materials, SHAPE, SCALE
    art, head = context, metadata
    conv = context.mesh.conv
    materials = head['materials']
    SHAPE = (head['w'], head['h'])
    SCALE = head['scale']


def legacy_scene():
    global base, source_names
    sys.path.insert(0, str(LIB/'BelShir-HD/scripts'))
    import source
    # Keep the shared research cache read-only. Extra biome inputs are staged in
    # this worktree by the terrain-specific bindings, not by the old assembler.
    if not (source.cache/'poi.json').is_file():
        raise FileNotFoundError('BelShir-HD study cache is required')
    def existing_only(paths, label):
        for item in paths:
            if not (LIB/'raw'/item).is_file() and not (source.cache/item).is_file():
                raise FileNotFoundError(f'{label}: {item}')
    source.batch = existing_only
    import assemble as art
    conv = art.mesh.conv
    with BASE.open('rb') as f:
        head = json.loads(f.read(struct.unpack('<I', f.read(4))[0]))
        base = f.read()
    if (head['version'], head['w'], head['h'], head['scale']) != (1, 144, 168, 32):
        raise ValueError('Required TTosh02 v1 scene')
    materials = head['materials']
    source_names = json.loads((LIB/'BelShir-HD/来源与统计.json').read_text())['textures']
    configure(art,head)


blobs = io.BytesIO()
geometry = io.BytesIO()
textures, charts, passes, registry = {}, {}, {}, {}
chunks = []
groups = collections.defaultdict(list)
origins = collections.defaultdict(set)
LAYER_NAMES = ('diffuse', 'normal', 'specular', 'gloss', 'emissive', 'emissive2', 'alphaMask')
ORIGIN = 6.5


def write(data):
    begin = blobs.tell()
    blobs.write(data)
    return [begin, blobs.tell()-begin]


def source_blob(span):
    start, size = span
    return memoryview(base)[start:start+size]


@functools.lru_cache(None)
def chart(path, normal):
    # Decode the supplied DDS once. Keep every channel needed by lighting
    # and opacity, even when the same file is used with different semantics.
    source=art.locate(path)
    if source.suffix.lower()=='.ogv' and hasattr(art,'movieFrames'):
        # A static pass may display a supplied placard's first frame only.
        import subprocess
        art.movieFrames.add(path)
        # Use the scalar colour conversion for offline posters. SIMD kernels
        # round YUV to RGB differently across architectures.
        source=io.BytesIO(subprocess.check_output(['ffmpeg','-nostdin','-v','error','-cpuflags','0','-i',str(source),
              '-map','0:v:0','-an','-frames:v','1','-c:v','png','-f','image2pipe','-']))
    with Image.open(source) as im:
        rgba = np.asarray(im.convert('RGBA'))
    encoding = 'rgba'
    if normal:
        ag = np.mean(rgba[..., 2]) < 20.4 and np.std(rgba[..., 3]) > .51
        # Move AG or RG to opaque RG to protect gradients at alpha zero.
        x = rgba[..., 3 if ag else 0]
        rgba = np.stack([x, rgba[..., 1], np.zeros_like(x)], -1)
        encoding = 'ag' if ag else 'rg'
    data = io.BytesIO()
    Image.fromarray(rgba).save(data, format='WEBP', lossless=True, exact=True, method=3)
    key = 'm'+str(len(charts))
    textures[key] = write(data.getbuffer())
    charts[key] = dict(source=path, encoding=encoding, size=list(rgba.shape[1::-1]))
    return key


def xy(v):
    return [v.x, v.y]


def tracks(model):
    # Prefer an authored local loop; otherwise use the default idle take.
    # Death, triggered and alternate campaign states never run in a melee view.
    table = {}
    lengths = {s.name:s.animEndInMS-s.animStartInMS for s in model.sequences}
    for stc in model.sequenceTransformationCollections:
        if stc.name not in ('Stand_full', 'GLstand_Loop'):
            continue
        for aid, ref in zip(stc.animIds, stc.animRefs):
            channel = {1:stc.sd2v, 5:stc.sdr3}.get(ref >> 16)
            if channel is None:
                continue
            data = channel[ref & 65535]
            if len(data.frames) < 2 or len(data.frames) != len(data.keys):
                continue
            period = lengths.get(stc.name.split('_')[0]) or data.frames[-1]
            vals = [xy(v) for v in data.keys] if ref >> 16 == 1 else list(data.keys)
            if period > 0 and any(v != vals[0] for v in vals[1:]):
                table[aid] = dict(ms=period, times=list(data.frames), values=vals)
    return table


def layer(slot, obj, anim, resolve=chart):
    path = art.inspect_models.tex(obj.imagePath)
    if not path:
        raise FileNotFoundError(obj.imagePath)
    channel = obj.colorChannelSetting
    uv = obj.uvSource
    if uv not in (0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 18) or channel not in range(6):
        raise ValueError((path, uv, channel))
    item = dict(map=resolve(path, slot == 'normal'), uv=uv, channel=channel, flags=obj.flags,
                scale=xy(obj.uvTiling.initValue), angle=obj.uvAngle.initValue.z)
    if uv == 18:
        for field in ('triPlanarScale','triPlanarOffset'):
            q=getattr(obj,field).initValue
            item[field]=[q.x,q.y,q.z]
    for key, attr in [('gain','brightMult'), ('bias','midtoneOffset'), ('brightness','brightness'), ('offset','uvOffset')]:
        value = getattr(obj, attr)
        item[key] = xy(value.initValue) if key == 'offset' else value.initValue
        curve = anim.get(value.header.animId)
        if curve:
            item.setdefault('tracks', {})[key] = dict(curve, interpolation=value.header.interpolationType)
    return item


# PLACEHOLDER_SC2. Liberty declares a rocks_ texture swap on these four
# models. Resolve it at export, keeping the original M3 normal and masks.
ROCK_TYPES = {'Rock', 'RockLarge', 'RockSmall', 'RockWaterfall'}
rock_maps = {}
mix_stats = collections.Counter()


def prepare_rock_maps():
    cache = ROOT/'.work/belshir-tune/input'
    cache.mkdir(exist_ok=True, parents=True)
    for slot in ('diffuse', 'specular'):
        path = art.inspect_models.tex(f'Assets/Textures/rocks_{slot}_belshir.dds')
        if not path:
            raise FileNotFoundError(f'Missing BelShir rock {slot} binding')
        file = art.locate(path)
        if not file.is_file():
            file = cache/path
            if not file.is_file():
                manifest = cache.parent/'rock.txt'
                manifest.write_text(path+chr(10))
                subprocess.run([art.ref/'tools/casc_tool','batch',art.ref/'sc2-casc',manifest,cache],check=True)
        key = chart(path if art.locate(path).is_file() else str(file),False)
        charts[key]['source'] = path
        rock_maps[slot] = key


def foliage_variant(typ, variant, pos):
    # Keep all native anchors. In the original set, grass 03–05 have pale
    # flowers. Follow the local soil/grass mix rather than thinning all plants.
    if typ != 'DynamicGrassBelShir':
        return variant
    mix_stats['grass_sites'] += 1
    if variant < 3:
        return variant
    mix_stats['flower_before'] += 1
    x,y = map(float,pos[:2])
    ix = min(max(0,int(x*8)),art.w*8-1)
    iy = min(max(0,int(y*8)),art.h*8-1)
    grass = sum(int(art.s['mask'][i,iy,ix]) for i in (1,2,3))/15
    # A low-frequency field leaves groups on the same verge. Small independent
    # site noise breaks straight rows, without consuming the placement RNG.
    patch = math.sin(x*.91+y*.53)*math.cos(y*1.17-x*.38)
    keep = .12 + .37*grass + .26*patch
    salt = zlib.crc32(struct.pack('<ff',x,y))
    if (salt & 65535)/65536 < keep:
        mix_stats['flower_after'] += 1
        return variant
    return (salt >> 16)%3


def material(mat, anim, kind, plant, sway, path, decal=False, rock=False):
    layers = {}
    for name in LAYER_NAMES:
        l = conv.layer_first(mat, name+'Layer')
        if l and l.imagePath:
            def resolve(tex, normal):
                if rock and name in rock_maps and Path(tex).stem.lower() in ('rocks_diffuse','rocks_specular'):
                    mix_stats['rock_'+name] += 1
                    return rock_maps[name]
                return chart(tex, normal)
            layers[name] = layer(name, l, anim, resolve)
    if mat.specType not in (0,1) or (('gloss' in layers or mat.specType) and not getattr(art,'extended_materials',False)):
        raise ValueError(f'Unexpected gloss model in {path}')
    # The two native local projection modes must be evaluated before
    # per-instance placement. Preserve them when geometry is sector-batched.
    local_axes={l['uv'] for l in layers.values() if l['uv'] in (4,12)}
    if len(local_axes)>1 or (local_axes and any(l['uv']==1 for l in layers.values())):
        raise ValueError('Local projection conflicts with second UV set '+path)
    rec = dict(layers=layers, exponent=mat.specularity, specMult=mat.specMult,
               emisMult=mat.emisMult, specType=mat.specType, flags=mat.flags,
               cut=mat.cutoutThresh, blend=mat.blendMode, emisBlend=mat.emisBlendType,
               layerBlend=mat.layerBlendType, plant=plant, sway=sway, decal=decal,
               uv1=bool(local_axes) or any(l['uv']==1 for l in layers.values()),
               tangent='normal' in layers)
    if local_axes:rec['localAxis']=next(iter(local_axes))
    token = json.dumps([kind, rec], sort_keys=True)
    if token not in registry:
        mid = registry[token] = len(materials)
        materials.append([-1, -1, -1, -1, mat.cutoutThresh, kind])
        passes[mid] = rec
    mid = registry[token]
    origins[mid].add(Path(path).name+'#'+mat.name)
    return mid


def standard(model, mi):
    ref = model.materialReferences[mi]
    if ref.materialType == 3:
        # Terrain + stone composites. The terrain is already part of the
        # supplied study's ground mesh; keep the actual stone pass here.
        std = [conv.resolve_standard_material(model, s.materialReferenceIndex)
               for s in model.compositeMaterials[ref.materialIndex].sections]
        return next((m for m in std if m is not None), None)
    return conv.resolve_standard_material(model, mi)


def describe(model):
    desc = art.mesh.m3.structures['VertexFormat'+hex(model.vFlags)].getVersion(0)
    off = {}
    size = 0
    for field in desc.fields:
        off[field.name] = size
        size += field.size
    return np.frombuffer(model.vertices, 'u1').reshape(-1, size), off


@functools.lru_cache(None)
def template(typ, path):
    if not art.mesh.meta[path].get('count'):
        return []
    model = art.load_model(path) if hasattr(art,"load_model") else art.mesh.m3.loadModel(str(art.locate(path)), False)
    div = model.divisions[0]
    raw, off = describe(model)
    anim = tracks(model)
    parts = []
    for batch, part in zip(div.objects, art.geometry(path), strict=True):
        mi, p, n, uv, tri = part
        r = div.regions[batch.regionIndex]
        if batch.materialReferenceIndex != mi or r.numberOfVertices != len(p):
            raise ValueError('M3 region mismatch '+path)
        mat = standard(model, mi)
        if hasattr(art,'classify'):
            decision=art.classify(typ,path,mi,mat,r)
            if decision is None:
                continue
            kind,plant,sway=decision
        elif mat is None:
            if typ not in ('BrokenGroundEdgingWide', 'XelNagaTornPlates'):
                raise ValueError('Unknown material '+path)
            continue
        elif 'shadow' in mat.name.lower():
            continue
        # Actual transparent mesh passes on relics and shrines belong to the
        # landmark, unlike particle emitters, which have no static regions.
        elif typ in ('ProtossRelic','TerrazineNode') and mat.blendMode:
            kind = 6
            sway = 0
            plant = False
        else:
            legacy = art.setupPart(typ, path, mi)
            if legacy is None:
                continue
            kind = art.materials[legacy][-1]
            name = Path(art.texnames[art.materials[legacy][0]]).stem
            canopy = 'canopytree' in name
            grass = 'lushgrass' in name
            plant = kind == 4 or typ in ('BelShirTree','BelShirFoliage','BelShirCliffRoots') or canopy or grass or 'belshirtree' in name
            sway = (60 if canopy or 'belshirtree' in name else 280) if kind == 4 or canopy or grass else 0
        mid = material(mat, anim, kind, plant, sway, path, rock=typ in ROCK_TYPES)
        binding = passes[mid]
        sl = raw[r.firstVertexIndex:r.firstVertexIndex+len(p)]
        if binding.get('localAxis'):
            axis=1 if binding['localAxis']==4 else 2
            uv=np.column_stack([uv,p[:,0],-p[:,axis]])
        elif binding['uv1']:
            start = off['uv1']
            q = sl[:, start:start+4].copy().view('<i2').astype('f')/2048
            mult = float(getattr(r, 'uvwMult', 16) or 16)/16
            uv = np.column_stack([uv, q*mult+float(getattr(r, 'uvwOffset', 0) or 0)])
        tan = None
        if binding['tangent']:
            start = off['tangent']
            t = sl[:, start:start+3].astype('f')/127.5-1
            sign = np.where(sl[:, off['sign']] < 128, 1., -1.)
            tan = np.column_stack([t, sign]).astype('f')
        parts.append((mid, p, n, uv, tan, tri))
    return parts


def place(typ, variation, pos, scale, theta):
    if typ in ('MineralField', 'VespeneGeyser'):
        return
    variation = foliage_variant(typ, variation, pos)
    if typ=='TerrazineNode' and np.allclose(pos[:2], (29.3745,45.8164), rtol=0, atol=1e-4):
        # TTosh02 #35 alone has a measured ten-pixel offset. Seat this
        # decorative instance on the cell center without changing simulation.
        pos = pos.copy()
        pos[:2] = np.floor(pos[:2])+.5
        pos[2] = art.sample(art.ground,*pos[:2])
        mix_stats['altar_35'] += 1
    ps = art.files[typ]
    path = next((p for p in ps if Path(p).stem.endswith('_'+str(variation).zfill(2))), ps[variation%len(ps)])
    rotation = art.rotation(theta)
    scale = np.broadcast_to(scale, (3,))
    for mid, points, normals, uv, tangents, tri in template(typ, path):
        p = (points*scale)@rotation+pos
        n = art.norm((normals/np.where(scale==0, 1., scale))@rotation)
        t = None
        if tangents is not None:
            t = (tangents[:, :3]*scale)@rotation
            t = art.norm(t-n*np.sum(n*t, axis=1, keepdims=True))
            t = np.column_stack([t[:, 0], t[:, 2], -t[:, 1], tangents[:, 3]*np.sign(np.prod(scale))])
        if hasattr(art,'adjust'):
            art.adjust(typ,mid,p,pos)
        part=(p,n,uv,t,tri)
        if typ=='TempleSpout' and materials[mid][-1]==6:
            native_water.save_spout(sys.modules[__name__],mid,part,path,scale,rotation)
        else:
            groups[mid].append(part)


def encode(mid, parts, motion=None):
    w, h = SHAPE
    p, n, uv = [np.concatenate([part[i] for part in parts]) for i in range(3)]
    cliff = mid in (8,9) or (mid==10 and mid in head['terrain']['cliffs'])
    ground = mid in (0,11)
    has_tangent = cliff or (not ground and passes[mid]['tangent'])
    tan = np.concatenate([part[3] for part in parts]) if has_tangent else None
    first = 0
    faces = []
    for pts, _, _, _, triangles, *_ in parts:
        faces.append(triangles+first)
        first += len(pts)
    faces = np.concatenate(faces)
    detail = np.zeros((len(p), 3), 'u1')
    detail[:, 0] = np.concatenate([part[5] for part in parts]) if cliff or ground else 255
    if len(parts[0])>=7:
        detail[:, 1] = np.concatenate([part[6] for part in parts])
    sway = 0 if cliff or ground else passes[mid]['sway']
    if sway:
        height = p[:, 2]-map_coordinates(art.ground, [p[:, 1],p[:, 0]], order=1, mode='nearest')
        detail[:, 2] = np.clip(height*sway, 0, 255)
    positions = np.column_stack([p[:, 0]-w/2,p[:, 2]-ORIGIN,h/2-p[:, 1]])*(SCALE*head.get('precision',8))
    if np.max(abs(positions)) >= 32767:
        raise ValueError('Position overflow')
    attrs = [np.rint(positions).astype('<i2'),
             np.rint(np.clip(n[:, [0, 2, 1]]*[1, 1, -1],-1,1)*127).astype('i1'),
             detail, uv.astype('<f4')]
    if tan is not None:
        attrs.append(np.rint(np.clip(tan, -1, 1)*127).astype('i1'))
    cells = np.floor(p[faces, :2].mean(axis=1)/24).astype(int)
    ids = cells[:, 0]+64*cells[:, 1]
    order = np.argsort(ids, kind='stable')
    for ix in np.split(order, np.flatnonzero(np.diff(ids[order]))+1):
        for start in range(0, len(ix), 21000):
            ref, local = np.unique(faces[ix[start:start+21000]], return_inverse=True)
            if motion is not None:
                times,delta=motion
                head['water'].setdefault('ribbons',{})[len(chunks)]=dict(times=times,span=write(zlib.compress(delta[:,ref].tobytes())))
            chunks.append([mid, int(len(ref)), int(local.size)])
            for array in attrs:
                geometry.write(array[ref].tobytes())
            geometry.write(local.astype('<u2').tobytes())


def keep_terrain():
    head['layout']['fields'] = write(source_blob(head['layout']['fields']))
    for key in ('mask','color','normal'):
        head.pop(key)
    head['terrain'] = native_terrain.palette(art, write)
    head['terrain']['cliffs'] = native_terrain.skins(art, write, layer)
    native_terrain.cliff_meshes(art, describe, groups)
    head['water'] = native_water.prepare(sys.modules[__name__])
    decals = {}
    for path in art.files['DecalProtoss']:
        model = art.load_model(path) if hasattr(art,"load_model") else art.mesh.m3.loadModel(str(art.locate(path)), False)
        mat = model.standardMaterials[0]
        d = art.inspect_models.tex(mat.emissiveLayer[0].imagePath)
        decals[d] = material(mat, tracks(model), 8, False, 0, path, True)
    raw = memoryview(zlib.decompress(source_blob(head['geometry'])))
    pos = 0
    for mid,n,count in head['chunks']:
        size = n*(28 if mid==50 else 20)+count*2
        if mid in (0,11) or materials[mid][-1]==8:
            if materials[mid][-1]==8:
                mid = decals[source_names[materials[mid][0]]]
            chunks.append([mid,n,count])
            geometry.write(raw[pos:pos+size])
        pos += size
    if pos!=len(raw):
        raise ValueError('Unrecognized base mesh layout')


def run():
    legacy_scene()
    keep_terrain()
    prepare_rock_maps()
    art.object_at = place
    art.objects()
    for mid, parts in groups.items():
        encode(mid, parts)
    for mid, record in passes.items():
        record['sources'] = sorted(origins[mid])
    native_water.contact(sys.modules[__name__],head['water'])
    head.update(version=5, m3=passes, charts=charts, textures=textures, chunks=chunks,
                geometry=write(zlib.compress(geometry.getbuffer(), 5)))
    header = json.dumps(head, separators=(',', ':')).encode()
    OUT.parent.mkdir(exist_ok=True, parents=True)
    temp = OUT.with_suffix('.tmp')
    with temp.open('wb') as f:
        f.write(struct.pack('<I', len(header)))
        f.write(header)
        f.write(blobs.getbuffer())
    temp.replace(OUT)
    print('Palette',dict(mix_stats))
    print('BelShir v5', len(passes), 'bindings',len(charts),'lossless maps',len(chunks),'batches', OUT.stat().st_size,'bytes')
    for r in passes.values():
        print(r['sources'][0],len(r['sources']),r['exponent'],r['specMult'],r['emisMult'],list(r['layers']))


if __name__ == '__main__':
    run()
