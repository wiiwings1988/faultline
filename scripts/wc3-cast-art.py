"""PLACEHOLDER_WC3. Build local-only targeting art from the supplied WC3 skin.

The PNGs retain the authored colours, alpha, orientation and transparent
margins. Calibration is in source pixels from the top-left of each texture.
"""
import base64
import configparser
from io import BytesIO
import json
from pathlib import Path
import struct
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.work/wc3/cast-art'
REF = ROOT / '参考'
DATA = REF / 'wc3-placeholder'
BASE = 'war3.w3mod:'
HD = BASE + '_hd.w3mod:'
SKINS = ('Human','Orc','NightElf','Undead')
MAPS = {'range':'RangeIndicator', 'hover':'HoverRangeIndicator', 'cone':'ConeRangeIndicator',
        'rectangle':'RectangleRangeIndicator', 'line':'MlineRangeIndicator', 'area':'PlacementCursor'}
# Fitted to the primary circular ink stroke of the supplied 1024px HD images.
# Exclude the exterior bloom and decorative horns from the gameplay radius.
AREA_RIMS = {'Human':[502.5,504.5,431.5], 'Orc':[514.5,512,413],
             'NightElf':[509,512,438], 'Undead':[509,512,428]}
# Range and hover are 1024px radial alpha rings. Cone is a *full* radial
# gradient to be clipped to the intended direction and angle. Mline points
# upwards (the first edge is its tip). Rectangle and line use x0,y0,x1,y1.
CALIBRATION = {'range':[512,512,500], 'hover':[512,512,502], 'cone':[512,512,512],
               'rectangle':[20,20,1004,1004], 'line':[5,10,251,509]}


def sources():
    skin = configparser.ConfigParser(comment_prefixes=('//',), strict=False, interpolation=None)
    skin.read(DATA/'raw/war3.w3mod:ui/war3skins.txt', encoding='utf-8-sig')
    master = (DATA/'data/casc_all_files.txt').read_text()
    available = {line.split(None,1)[1].lower() for line in master.splitlines()
                 if 'replaceabletextures/selection/' in line.lower() or 'ui/cursor/' in line.lower()}

    def asset(race, field, ext):
        path = Path(skin[race][field].lower().replace('\\','/')).with_suffix(ext).as_posix()
        for prefix in (HD,BASE):
            if prefix+path in available:
                return prefix+path
        raise FileNotFoundError(path)

    return {race:{**{k:asset(race,field,'.dds') for k,field in MAPS.items()},
                  'cursor':asset(race,'Cursor','.dds'), 'model':asset(race,'Cursor','.mdx')}
            for race in SKINS}


def png(image):
    output = BytesIO()
    image.save(output,format='PNG',compress_level=6)
    return 'data:image/png;base64,'+base64.b64encode(output.getvalue()).decode('ascii')


def chunks(blob):
    if blob[:4]!=b'MDLX':
        raise ValueError('Missing MDX cursor model')
    pos=4
    result={}
    while pos<len(blob):
        tag,size=struct.unpack_from('<4sI',blob,pos)
        result[tag]=blob[pos+8:pos+8+size]
        pos+=8+size
    return result


def records(blob):
    pos=0
    while pos<len(blob):
        size,=struct.unpack_from('<I',blob,pos)
        if size<4 or pos+size>len(blob):
            raise ValueError('Invalid cursor record size')
        yield blob[pos:pos+size]
        pos+=size


def cursor_art(path,sheet):
    # All four skin models use a centred targeting quad with a different
    # origin from the normal hand. Only the target, pulse and invalid target
    # have authored reticle art. There is no per-relation sprite in the MDX.
    model=chunks(path.read_bytes())
    times=model[b'SEQS']
    clips={times[p:p+80].split(b'\0')[0].decode():struct.unpack_from('<II',times,p+80)
           for p in range(0,len(times),132)}
    grids=list(records(model[b'GEOS']))
    quad=grids[3]
    if quad[4:8]!=b'VRTX' or struct.unpack_from('<I',quad,8)[0]!=4:
        raise ValueError('Unexpected WC3 targeting plane')
    x,y,_=zip(*(struct.unpack_from('<3f',quad,12+12*i) for i in range(4)))
    tracks=list(records(model[b'TXAN']))
    cols,rows=8,4
    width,height=sheet.width//cols,sheet.height//rows

    def uv(grid):
        start=grid.index(b'UVBS')+8
        return zip(*(struct.unpack_from('<2f',grid,start+8*i) for i in range(4)))

    def cell(grid,dx=0,dy=0):
        u,v=uv(grid)
        return int((sum(u)/4+dx)*cols),int((sum(v)/4+dy)*rows)

    # Project the origin through the inset UVs, then into the complete
    # atlas tile. Export 64px art for a 32px @2x CSS pointer.
    side=64
    u,v=uv(quad)
    left,top=cell(quad)
    tx=min(u)-min(x)/(max(x)-min(x))*(max(u)-min(u))
    ty=min(v)+max(y)/(max(y)-min(y))*(max(v)-min(v))
    hotspot=dict(x=round((tx*cols-left)*side),y=round((ty*rows-top)*side))

    def motion(index,clip):
        # Discrete KTAT offsets refer to cells of the same 8×4 atlas.
        layer=list(records(model[b'MTLS']))[index]
        track_id,=struct.unpack_from('<i',layer,layer.index(b'LAYS')+24)
        track=tracks[track_id]
        start=track.index(b'KTAT')
        count,mode,seq=struct.unpack_from('<IIi',track,start+4)
        if mode!=0 or seq!=-1:
            raise ValueError('Expected discrete cursor UV frames')
        first,last=clips[clip]
        points=[]
        for i in range(count):
            ms,dx,dy,_=struct.unpack_from('<I3f',track,start+16+16*i)
            if first<=ms<last:
                points.append(cell(grids[index],dx,dy))
        return points

    def frame(coord):
        col,row=coord
        if not (0<=col<cols and 0<=row<rows):
            raise ValueError(f'Invalid cursor tile {coord}')
        sprite=sheet.crop((col*width,row*height,(col+1)*width,(row+1)*height))
        return sprite.resize((side,side),Image.Resampling.LANCZOS)

    # Target is the default UV on the centred plane. The first TXAN track
    # supplies the full eight-frame TargetSelect cycle including its start.
    target=frame(cell(quad))
    invalid=frame(motion(3,'InvalidTarget')[0])
    selected=[frame(pos) for pos in motion(0,'TargetSelect')]
    first,last=clips['TargetSelect']
    values={'target':dict(url=png(target),**hotspot), 'invalid':dict(url=png(invalid),**hotspot),
            'select':dict(url=png(selected[0]),**hotspot,frames=[png(v) for v in selected],
                          frameMs=(last-first)/len(selected))}
    return values,(target,selected[len(selected)//2],invalid)


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    sources_by_race=sources()
    files={path for paths in sources_by_race.values() for path in paths.values()}
    sample=Image.new('RGBA',(1600,1040),(21,32,43,255))
    labels=ImageDraw.Draw(sample)
    for i,title in enumerate([*MAPS,'target / select / invalid']):
        labels.text((16+224*i,12),title,fill='#d1edff')
    packed={}
    with TemporaryDirectory(dir=OUT) as tmp:
        folder=Path(tmp)
        manifest=folder/'paths.txt'
        manifest.write_text('\n'.join(sorted(files))+'\n')
        subprocess.run([REF/'tools/casc_tool','batch',REF/'wc3-casc',manifest,folder],
                       check=True,stdout=subprocess.DEVNULL)
        for row,(race,paths) in enumerate(sources_by_race.items()):
            y=32+row*252
            labels.text((16,y),race,fill='#f1cd8d')
            maps={}
            for i,key in enumerate(MAPS):
                with Image.open(folder/paths[key]) as source:
                    image=source.convert('RGBA')
                expected=(256,512) if key=='line' else (1024,1024)
                if image.size!=expected:
                    raise ValueError(f'Uncalibrated {race} {key} image {image.size}')
                maps[key]=png(image)
                image.thumbnail((218,218),Image.Resampling.LANCZOS)
                sample.alpha_composite(image,(14+i*224+(218-image.width)//2,y+18))
            with Image.open(folder/paths['cursor']) as sheet:
                cursors,frames=cursor_art(folder/paths['model'],sheet.convert('RGBA'))
            for i,image in enumerate(frames):
                sample.alpha_composite(image,(1358+i*76,y+91))
            packed['wc_'+race.lower()]=dict(maps=maps,cursors=cursors,
                                            calibration={**CALIBRATION,'area':AREA_RIMS[race]})
        sample.save(folder/'sample.png')
        (folder/'index.json').write_text(json.dumps(packed,separators=(',',':'),allow_nan=False))
        (folder/'sample.png').replace(OUT/'sample.png')
        (folder/'index.json').replace(OUT/'index.json')
    print(f'PLACEHOLDER_WC3 · {len(packed)} faction skins, {len(MAPS)} targeting maps per race, '
          f'{(OUT/"index.json").stat().st_size/1048576:.2f} MiB')


if __name__=='__main__':
    main()
