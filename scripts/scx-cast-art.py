"""PLACEHOLDER_SC2. Project the supplied SC2 cursor layers into static RGBA decals.

The original terrain splats are additive M3 projections. The local renderer
uses a flat normal-blended map, so keep RGB emissions separately from masks.
"""
import base64
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT/'参考'
SC2 = REF/'sc2-placeholder'
OUT = ROOT/'.work/wc3/scx-cast-art'
RACES = ('terran','zerg','protoss')
AREA = {'terran':'terranaoecursor','zerg':'zergaoecursorex2','protoss':'protosscursorex2'}
LINE = {'terran':'ui_aoestretchline_terran','zerg':'ui_aoestretchline_zerg','protoss':'soa_aoestretchline'}
COLORS = {'terran':(255,77,49),'zerg':(117,102,255),'protoss':(47,176,255)}


def png(image):
    buf=BytesIO()
    image.save(buf,format='PNG')
    return 'data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode('ascii')


def xml(mod,key):
    path=SC2/'raw/mods'/(mod+'.sc2mod')/'base.sc2data/gamedata'/(key+'.xml')
    return ET.parse(path).getroot()


def pointers():
    # The expansion changes the invalid cursor, retaining the 15,15 hotspot.
    states={'TargetNormal':'target','TargetAllied':'allied','TargetEnemy':'enemy','TargetInvalid':'invalid'}
    out={}
    for mod in ('liberty','void'):
        for cursor in xml(mod,'cursordata').findall('CCursor'):
            key=states.get(cursor.get('id'))
            if key:
                def value(k):
                    return cursor.find(k).get('value')
                out[key]=(value('Texture').lower().split('\\')[-1],int(value('HotspotX')),int(value('HotspotY')))
    return out


def local_files(folder,cursors):
    locations={}
    for row in (SC2/'data/casc_all_files.txt').read_text().splitlines():
        if '[unavailable]' in row or '.sc2assets/assets/' not in row:
            continue
        file=row.split(None,1)[1]
        if re.match(r'mods/(core|liberty|swarm|void)\.sc2mod/',file):
            locations[file.split('/')[-1].lower()]=file

    def read(names):
        files={name:locations[name] for name in names}
        manifest=folder/'paths.txt'
        manifest.write_text('\n'.join(sorted(files.values()))+'\n')
        subprocess.run([REF/'tools/casc_tool','batch',REF/'sc2-casc',manifest,folder],
                       check=True,stdout=subprocess.DEVNULL)
        return {key:folder/path for key,path in files.items()}

    rigs=[*AREA.values(),'zergaoecone']
    for race in RACES:
        key='soa_ui_aoestretchline' if race=='protoss' else LINE[race]
        rigs.extend(key+'_'+part for part in ('start','mid','end'))
    files=read([rig+'.m3' for rig in rigs])
    textures={v[0] for v in cursors.values()}
    for path in files.values():
        for match in re.findall(rb'assets[\\/]textures[\\/]([a-z0-9_ -]+\.dds)',path.read_bytes().lower()):
            textures.add(match.decode())
    marker=xml('core','actordata').find('CActorRange').find('Icon').get('value')
    textures.add(marker.split('\\')[-1].lower())
    result={}
    for name,path in read(textures).items():
        with Image.open(path) as image:
            result[Path(name).stem]=image.convert('RGBA')
    return result


def pointer_maps(pages,cursors):
    result={}
    for key,(name,x,y) in cursors.items():
        image=pages[Path(name).stem]
        zoom=64/image.width
        result[key]=dict(url=png(image.resize((64,64),Image.Resampling.NEAREST)),
                         x=round(x*zoom),y=round(y*zoom))
    # SC2 has no separate pulsing TargetSelect atlas. Preserve its plain
    # point cursor where an actor's allegiance is not available.
    result['select']=result['target']
    return result


def rgb(source,size=(512,512)):
    return np.asarray(source.convert('RGB').resize(size,Image.Resampling.LANCZOS),dtype=np.float32)/255


def projected(light):
    # Convert black-backed emissive layers into a straight-alpha image.
    # Reusing the DDS alpha would remove most of the Protoss/Zerg contours.
    peak=light.max(axis=2,keepdims=True)
    color=light/np.maximum(.01,peak)
    alpha=np.clip(peak*1.24,0,1)
    return Image.fromarray(np.uint8(np.clip(np.concatenate([color,alpha],2)*255+.5,0,255)))


def circle(pages,race):
    def layer(key):
        return rgb(pages[key])
    if race=='terran':
        glow=(layer('targetterranringoutter1')+layer('targetterranring1')+
              layer('targetterranringinner1')+layer('targetterranarrows1'))
        radius=207
    elif race=='zerg':
        base=pages['zergtargetingcursor1ex2']
        mask=np.asarray(base.getchannel('A'),dtype=np.float32)[:,:,None]/255
        glow=1.5*layer('zergtargetingcursor1ex2')+layer('zergtargetingcursor1ex2_center')
        glow+=layer('aoe_splatterran2_green')*(.72+.28*mask)
        radius=214
    else:
        base=pages['targetingcursorprotossex2']
        mask=np.asarray(base.getchannel('A'),dtype=np.float32)[:,:,None]/255
        glow=layer('targetingcursorprotossex2')+layer('targetingcursorprotossex2_float1')
        glow+=layer('aoe_splatterran2_teal')*.8+layer('genericglowfaded_small_ring')*mask
        radius=214
    return projected(glow),[256,256,radius]


def range_map(marker,hover):
    # Core's RangeAbil uses a repeated RadarIcon1 around a 360-degree arc.
    # Our single decal approximates IconArcLength with a fixed marker count.
    y,x=np.indices((1024,1024),dtype=np.float32)-511.5
    r=np.hypot(x,y)
    angle=np.arctan2(y,x)
    u=np.floor(np.mod(angle*32/(2*np.pi),1)*64).astype(int)%64
    v=np.rint(57+(r-464)/(1.2 if hover else .91)).astype(int)
    mask=np.asarray(marker.getchannel('A'),dtype=np.float32)
    a=np.where((v>=0)&(v<64),mask[v.clip(0,63),u],0)
    # Continuous boundary keeps the centre-to-centre range unambiguous.
    a=np.maximum(a,np.clip(2.8-abs(r-464),0,1)*(170 if hover else 135))
    image=Image.new('RGBA',(1024,1024),'white')
    image.putalpha(Image.fromarray(a.astype('uint8')))
    return image.resize((512,512),Image.Resampling.LANCZOS)


def corridor(pages,race):
    # Original horizontal UV edges run along Y. Stack the authored end cap,
    # shaft and origin in top-to-bottom PNG order; positive travel points up.
    def layer(part):
        return rgb(pages[LINE[race]+'_'+part],(256,256))
    head,shaft,foot,cue=map(layer,('end','mid','start','scroll'))
    left,right={'terran':(46,210),'zerg':(38,218),'protoss':(47,209)}[race]
    # Keep the outer boundary independent: the stage also lays it under a
    # widening corridor. Its near and far edges mark the exact flat caps.
    column=shaft[:,left:right].mean(axis=0)
    rim=np.maximum(column[:12],column[-12:][::-1])
    mask=np.zeros((768,256,3),dtype=np.float32)
    mask[:,left:left+12]=rim
    mask[:,right-12:right]=rim[::-1]
    mask[:12,left:right]=rim[:,None,:]
    mask[-12:,left:right]=rim[::-1,None,:]
    strip=np.concatenate((head,shaft,foot),axis=0)
    strip[216:472]+=cue*.88
    strip[399:655]+=cue*.52
    return projected(strip),projected(mask*.87),[left,0,right,768]


def cone_map(pages,race):
    # The source ZergAOECone centre mask occupies a quadrant, with origin
    # bottom-left. Reproject the 45-degree axis to the forward half of the
    # radial UV space used by the stage. Real widths come from the rules.
    y,x=np.indices((512,512),dtype=np.float32)
    forward=(256-y)/256
    side=(x-256)/256
    u=np.rint((forward+side)*1023/np.sqrt(2)).astype(int)
    v=np.rint(1023-(forward-side)*1023/np.sqrt(2)).astype(int)
    source=np.asarray(pages['aoe_conecenter_greyscale'].getchannel('R'),dtype=np.float32)
    sample=source[v.clip(0,1023),u.clip(0,1023)]/255
    return projected(sample[:,:,None]*np.array(COLORS[race],dtype=np.float32)/255)


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    cursors=pointers()
    sample=Image.new('RGBA',(1540,796),(21,32,43,255))
    draw=ImageDraw.Draw(sample)
    for i,head in enumerate(('Range','Hover','Area','Boundary + direction','Boundary + cone','Targets')):
        draw.text((14+237*i,10),head,fill='#d1edff')
    packed={}
    with TemporaryDirectory(dir=OUT) as tmp:
        folder=Path(tmp)
        pages=local_files(folder,cursors)
        pointers_by_key=pointer_maps(pages,cursors)
        ranges=[range_map(pages['radaricon1'],hover) for hover in (False,True)]
        for row,race in enumerate(RACES):
            area,rim=circle(pages,race)
            line,border,rect=corridor(pages,race)
            cone=cone_map(pages,race)
            maps=dict(range=ranges[0],hover=ranges[1],area=area,rectangle=border,line=line,cone=cone)
            packed[race]=dict(maps={key:png(im) for key,im in maps.items()},
                              calibration=dict(range=[256,256,232],hover=[256,256,232],
                                               area=rim,line=rect,rectangle=rect,cone=[256,256,256]),
                              cursors=pointers_by_key)
            top=34+row*254
            draw.text((18,top),race.title(),fill='#f1cd8d')
            for col,im in enumerate([*ranges,area]):
                sample.alpha_composite(im.resize((220,220),Image.Resampling.LANCZOS),(16+237*col,top+18))
            merged=Image.alpha_composite(border,line)
            sample.alpha_composite(merged.crop((rect[0],0,rect[2],768)).resize((87,220),Image.Resampling.LANCZOS),(790,top+18))
            # Illustrate the same virtual-apex projection as the field mesh.
            y,x=np.indices((220,220))
            width=32+68*(219-y)/219
            u=np.rint(256+(x-110)*256/322).astype(int)
            v=np.rint(y*256/322).astype(int)
            clipped=np.array(cone)[v,u]
            clipped[np.abs(x-110)>width]=0
            outside=np.abs(x-110)>width-2
            clipped[((y<2)|(y>=218)|outside)&(abs(x-110)<=width)]=(*COLORS[race],170)
            sample.alpha_composite(Image.fromarray(clipped),(971,top+18))
            for i,state in enumerate(('target','allied','enemy','invalid')):
                color=pages[Path(cursors[state][0]).stem]
                sample.alpha_composite(color.resize((64,64),Image.Resampling.NEAREST),(1210+i*79,top+98))
        sample.save(folder/'sample.png')
        index=folder/'index.json'
        index.write_text(json.dumps(packed,separators=(',',':'),allow_nan=False))
        (folder/'sample.png').replace(OUT/'sample.png')
        index.replace(OUT/'index.json')
    print(f'PLACEHOLDER_SC2 · 3 racial spell guides, {len(maps)} layers each · '
          f'{(OUT/"index.json").stat().st_size/1048576:.2f} MiB')


if __name__=='__main__':
    main()
