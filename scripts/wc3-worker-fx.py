"""PLACEHOLDER_WC3. Local worker FX art, author pivots and contact timing.

Read only inert MDX data and the texture names in PKB graphs. No embedded
program runs. The original combat rig and its clips stay in the field packs.
"""
import base64
from io import BytesIO
import json
from pathlib import Path
import struct
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'.work/wc3/worker-fx'
HD = 'war3.w3mod:_hd.w3mod:'
SD = 'war3.w3mod:'
LIB = ROOT/'参考/wc3-placeholder/data'
SCALE = .375
# All the animation pages share a 4 x 4 atlas with half-texel guards at draw time.
SHEETS = {
    'hand': ('flare/flare_bw', 1, 1),
    'lit': ('flare/flaresimple01_bw', 1, 1),
    'glow': ('flare/flaresimple02_bw', 1, 1),
    'cross': ('flare/flarecross_bw', 1, 1),
    'beam': ('gradient/softbeam_bw', 1, 1),
    'rune': ('rune/demonrune3_bw', 1, 1),
    'ring': ('shockwave/cleanwavesoft01_bw', 1, 1),
    'spiral': ('shockwave/shockwavewarp01_bw', 1, 1),
    'ghost': ('trail/ghost_trail_bw_flipped', 1, 1),
    'ember': ('flare/flareamber_bw_4x2', 4, 2),
    'wood': ('misc/woodshrapnel_2x2', 2, 2),
    'metal': ('misc/gearsnbolts_2x2', 2, 2),
    'dust': ('smoke/smoke_wispy_soft_2x2', 2, 2),
}
EXTRA = {
    'mine': HD+'textures/summonrune1.dds',
    'ribbon': HD+'textures/genericglow2.dds',
}
SOURCES = {
    'ribbon': HD+'abilities/spells/nightelf/targetartlumber/targetartlumber.mdx',
    'circle': SD+'abilities/spells/undead/undeadmine/undeadminecircle.mdx',
    'wisp': HD+'buildings/nightelf/entangledgoldmine/entanglewisp.mdx',
}
EMITTERS = {
    'uaco': ['Acolyte_Cast1','Acolyte_Cast','Acolyte_CastRune'],
    'ewsp': ['Wisp1','Wisp_Working'],
    'ugol': ['HauntedMine_Glow','CryptStand'],
    'ngol': ['GM_Working','ItemBookGlow'],
    'hlum': ['Lumber_Saw'],
    'usap': ['SacrificialPit_Working'],
}


def extract(folder, paths):
    request = folder/'source.txt'
    request.write_text('\n'.join(sorted(set(paths)))+'\n')
    subprocess.run([ROOT/'参考/tools/casc_tool','batch',ROOT/'参考/wc3-casc',request,folder],
                   check=True, stdout=subprocess.DEVNULL)


def chunks(path):
    data = path.read_bytes()
    if data[:4] != b'MDLX':
        raise ValueError(path.name)
    result = {}
    offset = 4
    while offset < len(data):
        key, size = struct.unpack_from('<4sI', data, offset)
        result[key] = data[offset+8:offset+8+size]
        offset += 8+size
    return result


def nodes(blob, extra=0):
    start = 0
    while start < len(blob):
        size, = struct.unpack_from('<I', blob, start)
        if size < 4 or start+size+extra > len(blob):
            raise ValueError('Invalid node size')
        yield blob[start:start+size]
        start += size+extra


def name(data):
    return data.split(b'\0')[0].decode()


def point(x,y,z):
    return [round(v*SCALE,5) for v in (y,z,x)]


def pivot(source, oid):
    return point(*struct.unpack_from('<3f',source[b'PIVT'],12*oid))


def sequence(source):
    data = source[b'SEQS']
    return [(name(data[i:i+80]),*struct.unpack_from('<II',data,i+80)) for i in range(0,len(data),132)]


def track(node, tag, dims, base=0):
    offset = node.index(tag)
    count, mode, seq = struct.unpack_from('<IIi',node,offset+4)
    if seq!=-1:
        raise ValueError('Unexpected global sequence')
    size = 4+4*dims*(3 if mode>1 else 1)
    frames = []
    for i in range(count):
        ms,*values=struct.unpack_from('<I'+str(dims)+'f',node,offset+16+size*i)
        frames.append([ms-base,*(point(*values) if dims==3 else values)])
    return frames


def bindings(source, wanted, graphs):
    bones = {struct.unpack_from('<I',b,84)[0]:name(b[4:84]) for b in nodes(source[b'BONE'],8)}
    result = {}
    for node in nodes(source[b'CORN']):
        key = name(node[8:88])
        if key not in wanted:
            continue
        oid,parent = struct.unpack_from('<Ii',node,88)
        size, = struct.unpack_from('<I',node,4)
        path = name(node[4+size+32:4+size+292]).replace('\\','/').lower()
        graphs.add(HD+path.removesuffix('.pkfx')+'.pkb')
        local = pivot(source,oid)
        if parent>=0:
            local = [round(a-b,5) for a,b in zip(local,pivot(source,parent))]
        clips = []
        if b'KPPV' in node:
            keys = track(node,b'KPPV',1)
            clips = [n for n,start,end in sequence(source) if any(start<=t<=end and v>0 for t,v in keys)]
        result[key] = dict(local=local,bone=bones.get(parent),clips=clips)
    if set(result)!=set(wanted):
        raise ValueError('Missing worker emitter '+str(set(wanted)-set(result)))
    return result


def contacts(source):
    events = source[b'EVTS']
    offset = events.index(b'KEVT',events.index(b'SNDXAREP'))
    count, = struct.unpack_from('<I',events,offset+4)
    hits = struct.unpack_from('<'+str(count)+'I',events,offset+12)
    return {n:(hit-start)/1000 for n,start,end in sequence(source) for hit in hits
            if n.startswith('Stand Work') and start<=hit<=end}


def ribbons(source):
    result = []
    for node in nodes(source[b'RIBB']):
        size,=struct.unpack_from('<I',node,4)
        oid,=struct.unpack_from('<I',node,88)
        up,down,alpha,b,g,r,life,_,rate=struct.unpack_from('<7fII',node,4+size)
        result.append(dict(at=pivot(source,oid),width=(up+down)*SCALE,alpha=alpha,
                           color=[r,g,b],life=life,rate=rate))
    return result


def circle(source):
    # The classic Abgm link is a single 4-vertex ground-aligned rune.
    geo=source[b'GEOS']
    count,=struct.unpack_from('<I',geo,8)
    verts=[point(*struct.unpack_from('<3f',geo,12+12*i)) for i in range(count)]
    return [round(max(v)-min(v),5) for v in zip(*verts)]


def atlas(folder, graphs):
    tile=128
    image=Image.new('RGBA',(4*tile,4*tile))
    sources=b'\n'.join((folder/p).read_bytes().lower() for p in graphs)
    pages={}
    for i,key in enumerate([*SHEETS,*EXTRA]):
        x,y=i%4*tile,i//4*tile
        if key in SHEETS:
            tag,cols,rows=SHEETS[key]
            if ('/textures/fx/'+tag+'.tif').encode() not in sources:
                raise ValueError('Missing FX texture '+tag)
            path=HD+'textures/fx/'+tag+'.dds'
        else:
            path=EXTRA[key]
            cols=rows=1
        with Image.open(folder/path) as src:
            scaled=src.convert('RGBA').resize((tile,tile), Image.Resampling.LANCZOS)
            image.paste(scaled,(x,y))
        pages[key]=[x,y,tile//cols,tile//rows,cols,rows]
    png=BytesIO()
    image.save(png,format='PNG')
    return dict(width=image.width,height=image.height,pages=pages,
                url='data:image/png;base64,'+base64.b64encode(png.getvalue()).decode())


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    catalogue={unit['id']:unit for unit in json.loads((LIB/'catalog.json').read_text())['units']}
    rigs={k:catalogue[k]['assets']['modelHdMdxCasc'] for k in [*EMITTERS,'hpea','hmil','opeo','ugho','egol']}
    with TemporaryDirectory(dir=OUT) as tmp:
        folder=Path(tmp)
        extract(folder,[*rigs.values(),*SOURCES.values()])
        data={k:chunks(folder/v) for k,v in {**rigs,**SOURCES}.items()}
        graphs={HD+'sharedfx/humanbuildingbirth/humanbuildingbirth.pkb'}
        points={k:bindings(data[k],names,graphs) for k,names in EMITTERS.items()}
        textures=[HD+'textures/fx/'+tag+'.dds' for tag,_,_ in SHEETS.values()]
        extract(folder,[*graphs,*textures,*EXTRA.values()])
        result=atlas(folder,graphs)
        result['points']=points
        result['contacts']={k:contacts(data[k]) for k in ['hpea','hmil','opeo']}
        result['chop']={k:next(w['dmgPointSec'] for w in catalogue[k]['weapons'] if w['slot']==2)
                        for k in ['hpea','opeo','ugho']}
        result['ribbons']=ribbons(data['ribbon'])
        result['circle']=circle(data['circle'])
        result['wisps']=[name(c[8:88]) for c in nodes(data['egol'][b'ATCH']) if b'EntangleWisp.mdl' in c]
        wisp=next(nodes(data['wisp'][b'BONE'],8))
        result['wispOffset']=dict(at=pivot(data['wisp'],0),frames=track(wisp,b'KGTR',3))
        target=folder/'index.json'
        target.write_text(json.dumps(result,allow_nan=False,separators=(',',':')))
        target.replace(OUT/'index.json')
        print(f'PLACEHOLDER_WC3 · 作业资源 {len(graphs)} 组原始粒子引用、{len(result["pages"])} 张贴图')


if __name__=='__main__':
    main()
