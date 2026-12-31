"""PLACEHOLDER_WC3. Private, offline conversion of local PKB simulations into 3D tracks."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import gzip
import base64
import io
import json
from pathlib import Path
import runpy
import subprocess
import sys

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WORK = ROOT / '.work/pkfx-all'
PACK = WORK / 'packed'
OUT = WORK / 'out'
HD = 'war3.w3mod:_hd.w3mod:'
EDGE = 2048
WHITE = 'Popcorn/Library/PopcornFXCore/Materials/DefaultTextures/White.dds'
extract = runpy.run_path(str(ROOT/'scripts/wc3-birth-fx.py'))['extract']


def load(path):
    return json.loads(path.read_text())


def put(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, separators=(',', ':'), allow_nan=False))
    tmp.replace(path)


def sources():
    raw = WORK/'raw'
    raw.mkdir(parents=True, exist_ok=True)
    files = (ROOT/'参考/wc3-placeholder/data/casc_all_files.txt').read_text().splitlines()
    paths = sorted({line.split(maxsplit=1)[1].strip() for line in files if line.lower().endswith('.pkb')})
    if len(paths) != 833:
        raise ValueError(f'Expected 833 PKBs, got {len(paths)}')
    if any(not (raw/p).is_file() for p in paths) or (raw/'files.txt').read_text().splitlines() != paths:
        extract(raw, paths)
    if not (ROOT/'.work/bladestorm-pkfx/vm/PkRuntime.cs').exists():
        runpy.run_path(str(HERE.parent/'bladestorm/build.py'))['sources']()
    for script in (HERE/'compiler/compile.py', HERE/'references.py', HERE/'bindings.py'):
        subprocess.run([sys.executable, '-B', script], cwd=ROOT, check=True)


def lightning():
    path = HD+'splats/lightningdata.slk'
    base = WORK/'refs'
    base.mkdir(exist_ok=True)
    if not (base/path).exists():
        extract(base, [path])
    parse = runpy.run_path(str(ROOT/'scripts/wc3-catalog.py'))['parse_slk']
    return {key:HD+row['FxFile'].lower().replace('.pkfx','.pkb')
            for key,row in parse(base/path).items() if row.get('FxFile')}


def atlas(rows):
    # Original resolution. Pack power-of-two textures by descending height.
    # A half-texel inset is applied per source cell in the renderer.
    base = WORK/'textures'
    base.mkdir(exist_ok=True)
    freq = Counter(r['texture'] or WHITE for row in rows for r in row['renderers'])
    names = {k: 'war3.w3mod:'+k.lower().replace('_hd.w3mod/','_hd.w3mod:').rsplit('.',1)[0]+'.dds'
             for k in freq if k != WHITE}
    missing = [p for p in names.values() if not (base/p).is_file()]
    if missing:
        extract(base, missing)
    images = {WHITE:Image.new('RGBA',(4,4),(255,255,255,255))}
    for k,p in names.items():
        with Image.open(base/p) as source:
            images[k] = source.convert('RGBA')
            if '/distortion/' in k.lower():
                # Only this normal-like map is neutral grey. Retain its wave
                # envelope for the non-refractive material on both backends.
                rgb = np.asarray(images[k],dtype=np.int16)[:,:,:3]
                alpha = np.clip((np.abs(rgb-128).max(axis=2)-5)*2.8,0,255).astype(np.uint8)
                images[k] = Image.new('RGBA',source.size,'white')
                images[k].putalpha(Image.fromarray(alpha))
    pages, rects, shelves = [], {}, []
    for k in sorted(images, key=lambda k:(-images[k].height,-images[k].width,-freq[k],k)):
        im = images[k]
        w,h = im.size
        if max(im.size)>EDGE:
            raise ValueError(k)
        for shelf in shelves:
            if shelf[2]+w <= EDGE and h <= shelf[3]:
                break
        else:
            y = shelves[-1][1]+shelves[-1][3] if shelves else EDGE
            if y+h > EDGE:
                pages.append(Image.new('RGBA',(EDGE,EDGE)))
                y = 0
            shelf = [len(pages)-1,y,0,h]
            shelves.append(shelf)
        page,y,x,_ = shelf
        pages[page].paste(im,(x,y))
        rects[k] = dict(atlas=page,u0=x/EDGE,v0=y/EDGE,u1=(x+w)/EDGE,v1=(y+h)/EDGE)
        shelf[2] += w
    def save(i):
        pages[i].save(PACK/f'a{i}.png',compress_level=3)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(save,range(len(pages))))
    return rects


def track(row, rects):
    # Every row retains renderer slot and the successor index in the next
    # frame, including when particle compaction changes the order. Other
    # columns are binary16. Column 19 is world-space motion history in
    # frames. No pixel baking and no per-cast VM or frame-by-frame search.
    ident = row['id']
    data = np.fromfile(OUT/f'{ident}.bin',dtype='<f4').reshape(-1,20)
    counts = np.array(row['frames'],dtype=np.int64)
    if len(data) != counts.sum() or not np.isfinite(data).all() or counts.max()>=65535:
        raise ValueError(f'Invalid particles for {ident}')
    renderers = []
    for r in row['renderers']:
        state = {k:r[k] for k in ('mode','blend','nx','ny','flip','kind','hasU','follow','teamColor','movingOnly') if k in r}
        state.update(rects[r['texture'] or WHITE])
        renderers.append(state)
    slot = data[:,0].astype(np.int32)
    if slot.min()<0 or slot.max()>=len(renderers):
        raise ValueError(f'Unknown renderer on {ident}')
    offsets = np.cumsum(counts)-counts
    frame = np.repeat(np.arange(len(counts)),counts)
    order = np.lexsort((data[:,1],slot))
    left,right = order[:-1],order[1:]
    same = (slot[left]==slot[right]) & (data[left,1]==data[right,1]) & (frame[left]+1==frame[right])
    begin = np.maximum.accumulate(np.where(np.r_[True,~same],np.arange(len(order)),0))
    born = frame[order[begin]]
    delay = np.empty_like(frame)
    delay[order] = frame[order]-born
    if np.any(delay<0):
        raise ValueError(f'Negative motion delay on {ident}')
    # Ribbons sort by authored life ratio. Point/parent IDs are stored in
    # the axis fields for these renderers and do not use a motion offset.
    attached = np.array([r.get('follow',True) for r in renderers],dtype=bool)[slot]
    ribbon = np.array([r['kind']=='Ribbon' for r in renderers],dtype=bool)[slot]
    delay[attached] = 0
    data[~ribbon,19] = delay[~ribbon]
    data[:,:2] = 0
    if np.max(np.abs(data))>65504:
        raise ValueError(f'Particle attributes outside binary16 range on {ident}')
    packet = data.astype('<f2').view('<u2')
    packet[:,0] = slot
    packet[left[same],1] = right[same]-offsets[frame[right[same]]]+1
    raw = packet.tobytes()
    encoded = gzip.compress(raw,compresslevel=3,mtime=0)
    if gzip.decompress(encoded)!=raw:
        raise ValueError(f'Clip roundtrip failed for {ident}')
    (PACK/f't{ident}.gz').write_bytes(encoded)
    return dict(renderers=renderers, frames=row['frames'], fps=row['fps'], stop=row['stop'],
                loopStart=row.get('loopStart',0), target=row.get('target'), bytes=len(encoded))


def command_button(rows, bindings):
    # This HUD graph is a single fixed screen quad. Preserve its original
    # UI_Select map and opacity animation without creating another GPU canvas.
    slot = bindings['effects']['commandhighlight']['nodes'][0]['path']
    row = rows[slot]
    data = np.fromfile(OUT/f'{slot}.bin',dtype='<f4').reshape(-1,20)
    if len(row['renderers'])!=1 or max(row['frames'])!=1 or np.ptp(data[:,5])>0:
        raise ValueError('Command highlight no longer a single quad')
    page = row['renderers'][0]
    name = 'war3.w3mod:'+page['texture'].lower().replace('_hd.w3mod/','_hd.w3mod:').rsplit('.',1)[0]+'.dds'
    output = io.BytesIO()
    with Image.open(WORK/'textures'/name) as image:
        image.convert('RGBA').save(output,format='PNG')
    opacity = []
    cursor = 0
    for count in row['frames'][:row['stop']]:
        opacity.append(round(float(data[cursor,17]),4) if count else 0.)
        cursor += count
    return dict(png=base64.b64encode(output.getvalue()).decode(),fps=row['fps'],opacity=opacity,
                brightness=round(float(data[0,14]),3))


def package():
    PACK.mkdir(exist_ok=True,parents=True)
    rows = load(OUT/'index.json')
    raw = (WORK/'raw/files.txt').read_text().splitlines()
    if len(raw)!=833 or [row['path'] for row in rows]!=raw or [r['id'] for r in rows]!=list(range(len(raw))):
        raise ValueError('PKB row order or scope changed')
    good = [r for r in rows if r['status'] in ('ok','partial') and sum(r['frames'])>0]
    rects = atlas(good)
    ids = {r['path']:r['id'] for r in good}
    with ThreadPoolExecutor(5) as pool:
        tracks = dict(zip(ids.values(),pool.map(lambda r:track(r,rects),good)))
    data = load(WORK/'bindings/index.json')
    bindings = dict(actors={},effects={},beams={})
    for field in ('actions','structures','casualties'):
        if field in data:
            bindings[field] = data[field]
    refs = {k:[] for k in raw}
    for group in ('actors','effects'):
        for key,model in data[group].items():
            nodes = []
            for node in model['nodes']:
                path = node['path']
                if path in refs:
                    refs[path].append(group+'/'+key)
                if path in ids:
                    nodes.append({**node,'path':ids[path]})
            if nodes:
                bindings[group][key] = dict(clips=model['clips'],once=model.get('once',[]),nodes=nodes,complete=len(nodes)==len(model['nodes']))
    for role,path in lightning().items():
        if path in refs:
            refs[path].append('beams/'+role)
        if path in ids:
            bindings['beams'][role] = dict(path=ids[path])
    report = [dict(id=r['id'],path=r['path'],status=r['status'],packed=r['path'] in ids,
                   samples=sum(r.get('frames',[])),references=refs[r['path']]) for r in rows]
    put(WORK/'report.json',report)
    put(PACK/'button.json',command_button(rows,bindings))
    stats = dict(total=len(rows),packed=len(good),linked=sum(bool(refs[p]) for p in ids),
                 atlasCount=max(r['atlas'] for r in rects.values())+1,
                 **{g:len(bindings[g]) for g in ('actors','effects','beams')})
    put(PACK/'index.json',dict(version=1,stats=stats,bindings=bindings,tracks=tracks))
    print(stats)
    runpy.run_path(str(HERE/'coverage.py'))['audit']()


if __name__=='__main__':
    if '--package-only' not in sys.argv:
        sources()
    package()
