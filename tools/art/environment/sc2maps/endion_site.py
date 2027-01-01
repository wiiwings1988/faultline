"""PLACEHOLDER_SC2. Endion terrain and native static placement benchmark.
No map scripts or inherited campaign events run. The general sync check stays
strict. This single-map adapter can accept the known conflict only after a
complete, per-texel zero-contribution proof for the differing source slots.
"""
from pathlib import Path
from types import SimpleNamespace
from xml.etree import ElementTree as ET
import copy,hashlib,json,struct,zlib
import numpy as np
import source_io as io
import extended_layers as ext
import extended_sites as sites
import scenery
from scenery import pk
from finishes import compile_finish
from survey import surface,layout

OUT=io.ROOT/'.work/terrain-endion'
NAME='ppurifier02'
GAMEDATA=io.ROOT/'参考/sc2-placeholder/raw/mods'
LIGHT='base.sc2data/gamedata/lightdata.xml'
WATER='base.sc2data/gamedata/waterdata.xml'

def checked_layers():
    # Keep extended_layers.read_layers(require_sync=True) unchanged for
    # every other map. No disagreement is accepted merely by its count.
    a=ext.read_layers(NAME,require_sync=False)
    expected=[[x,56,1,0] for x in range(152,160)]
    if (a.z.get('tileSet'),a.w,a.h,a.sync,a.sets)!=('Endion',200,184,101,2) or a.sync_differences!=expected:
        raise ValueError('Unexpected Endion editor/simulation mapping; stop for review')
    evidence=[]
    for x,y,editor,sync in a.sync_differences:
        slots=[]
        for channel in range(8):
            left,right=(a.slots[s*8+channel]for s in (editor,sync))
            if any(io.catalog['tiles'][left][k]['path']!=io.catalog['tiles'][right][k]['path']
                   for k in ('Texture','Normalmap')):
                slots.append(channel)
        if slots!=[4,7]:
            raise ValueError('Unexpected Endion source texture substitution')
        # Bilinear filtering can sample one neighbour across all four edges,
        # including the four diagonals. Check every channel independently.
        halo=a.mask[slots,y*8-1:y*8+9,x*8-1:x*8+9]
        if halo.shape!=(2,10,10) or np.any(halo):
            raise ValueError(f'Palette mismatch contributes at {x},{y} or filter neighbour')
        evidence.append(dict(x=x,y=y,editor=editor,sync=sync,changedSlotIndices=slots,
            cellSums=halo[:,1:-1,1:-1].sum((1,2)).tolist(),
            haloInclusiveSums=halo.sum((1,2)).tolist(),haloInclusiveMaximum=halo.max((1,2)).tolist()))
    digest={key:hashlib.sha256(a.read(key)).hexdigest()
            for key in ('t3texturemasks','t3synctextureinfo','t3terrain.xml')}
    return a,dict(decision='Retain author block indices; identical sampled slots in 8 exact cells plus one-texel halo',
                  sourceHashes=digest,cells=evidence)

def profile(a):
    # Roles below derived from the ten local brush plates. They are the
    # fusion renderer's coating classes, not source physics declarations.
    return dict(id='endion',version='01',adapter='endion',size=[a.w,a.h],
        title='尘封揭密 · 恩迪昂密林',sourceTitle='Unsealing the Past',source=a.folder,
        biome='jungle',tileset='Endion',light='Endion',seed=14252,
        landscape=['DynamicGrassEndionSmall','RockMixEndion'],
        snow=dict(tiles=dict(Endion1='darkSoil',Endion2='grass',Endion3='soil',Endion4='brush',
            Endion5='lightMetal',Endion6='rock',Endion7='paving',Endion8='slab',
            EndionAiurProtoss1='paving',EndionAiurProtoss2='heavyMetal'),
            prefixes={'purifier_wall':'metal','purifier_ground':'metal','purifier_trees':'plant',
                      'purifier_foliage':'plant','purifier_city':'metal','purifier_central':'metal'}),
        starts=[[78.5,84.5],[108.5,132.5]],additionalVentTypes=['Extractor'],
        views=[['base','南侧林地',78.5,84.5],['north','北侧矿区',108.5,132.5],
               ['shore','高池水岸',34,84,8.4],['basin','低地深潭',75,117,4],
               ['lake','林下河湾',32,140,3],['temple','星灵遗迹',163,123,9],
               ['forest','密林坡口',86,130,10],['pass','岩壁坡道',119,94,10],
               ['seam','双材交界',169,69,9],['sync','零权重接缝',156,56,8],
               ['platform','金属铺装',113,16,10],['court','西侧平台',29,112,11]])

def original_context(a,spec):
    # Endion is an empty map-level alias. Use the complete inherited Void
    # preset rather than the unrelated DesertWorldNight also in the same file.
    light=ET.fromstring(a.read(LIGHT)).find('CLight[@id="Endion"]')
    if light is None or len(light) or set(light.attrib)!={'id'}:
        raise ValueError('Endion no longer uses a plain light alias')
    source=copy.copy(a)
    source.read=lambda k:(GAMEDATA/'void.sc2mod'/LIGHT).read_bytes() if k==LIGHT else a.read(k)
    art=ext.context(source,spec)
    art.ref=io.ROOT/'参考'
    art.read=a.read
    # The original terrain offset is not exactly zero. Retain the physical
    # datum of the placed doodads and both waters, shifting the terrain once.
    v=a.z.find('vertData')
    grid=np.frombuffer(a.read('t3heightmap'),'<u2',offset=32).reshape(a.h+1,a.w+1,3)
    z=float(np.median(grid[:,:,0]))*float(v.get('quantizeScale'))-float(v.get('quantizeBias'))
    dz=z-float(v.get('standardHeight'))
    art.offset+=dz
    art.ground+=dz
    return art,dz

def pools(art,a,report,cap):
    # Only the map's referenced Default and Haven definitions are active.
    # Haven's cliff spray uses the same model as the BelShir shoreline.
    if {k:len(rects)for k,rects in a.water.items()}!={'Default':14,'Haven':3}:
        raise ValueError('Unexpected Endion pools')
    data=ET.fromstring(a.read(WATER))
    mod=ET.parse(GAMEDATA/'liberty.sc2mod'/WATER)
    if mod.find('CWater[@id="Haven"]/CliffShoreline').get('value')!=mod.find('CWater[@id="BelShir"]/CliffShoreline').get('value'):
        raise ValueError('Haven shoreline emitter changed')
    view=copy.copy(art)
    view.data=ext.CACHE/a.folder
    view.locate=io.locate
    view.files=dict.fromkeys(pk.native_water.WATER_OBJECTS,())
    view.split=io.vector
    bindings=SimpleNamespace(**vars(pk))
    bindings.ROOT=OUT
    bindings.art=view
    previous=pk.art
    try:
        pk.art=view
        coast=pk.native_water.prepare(bindings)
    finally:
        pk.art=previous
    coast['pools']=[pool for pool in coast['pools'] if pool['rects']]
    if len(coast['pools'])!=2:raise ValueError('Wrong active pool count')
    # Preserve both native levels. A dry sentinel must also lie below the
    # deepest (negative) sculpted part of the authored terrain.
    plane=np.full((a.h*2+1,a.w*2+1),min(-1.5,float(cap.min())-1.),dtype='<f4')
    rows=[]
    for pool in coast['pools']:
        [key]=[k for k,rects in a.water.items() if pool['rects']==rects]
        setting=data.find(f'CWater[@id="{key}"]')
        pool.update(id=key,shoreline=key=='Haven',
                    receiveShadow=setting.find('ReceiveShadows').get('value')=='1')
        for x,y,X,Y in pool['rects']:
            patch=plane[round(y*2):round(Y*2)+1,round(x*2):round(X*2)+1]
            np.maximum(patch,pool['Height'],out=patch)
        rows.append(dict(id=key,rectangles=len(pool['rects']),height=pool['Height'],
                         color=pool['Color'],specular=pool['SpecularScaler'],shore=pool['shoreline']))
    coast.update(pad={'Density':0.},lily=[],pads=[])
    report['water']=dict(pools=rows,causticFrames=coast['caustics']['count'],
        shoreline='Haven cliff spray; no separate beach emitter or triggered water particles')
    art.water_plane=plane
    return coast

def dress(art,a,report):
    sites.SKIP.update(('Fog_Aiur_Thick','Sunrays','TerrainObjectStarshipFloraPodDoodadA'))
    sites.LEAVES.update(('DynamicGrassEndionSmall','Purifier_Foliage_Clumps','Purifier_Foliage','HavenUnderbrush'))
    sites.GROUND.update(('RockMixEndion','Purifier_Trees_Tall','Purifier_Trees_Giant','Purifier_Trees_Regular','Aiur_GroundCover'))
    sites.dress(art,a,report)

def build():
    OUT.mkdir(parents=True,exist_ok=True)
    sites.CACHE=ext.CACHE=io.CACHE=scenery.CACHE=OUT/'input'
    a,proof=checked_layers()
    spec=profile(a)
    _,rows=compile_finish(spec,a.tiles,io.catalog)
    art,dz=original_context(a,spec)
    head=dict(version=5,id=spec['id'],revision=spec['version'],w=a.w,h=a.h,scale=32,
              materials=[[-1,-1,-1,-1,0,k]for k in [1]*8+[2,3,5,9]])
    pk.configure(art,head)
    report=dict(name=spec['id'],sourceScene=NAME,size=spec['size'],syncProof=proof,
        palettes=np.bincount(a.blocks.ravel()).tolist(),tiles=a.tiles,ramps=len(a.ramps),
        cliffs=len(art.wallAO),aoInterpolatedCells=art.interpolatedAO,terrainDatumShift=dz,snow=rows,
        sourceBases=['Nexus','Lair'],gasSources=['VespeneGeyser','Extractor'])
    head['terrain']=ext.palette(art,pk.write)
    head['terrain']['cliffs']=sites.cliff_skins(art)
    pk.native_terrain.cliff_meshes(art,pk.describe,pk.groups)
    cap=surface(art)
    head['water']=pools(art,a,report,cap)
    head['layout']=layout(art,cap,report)
    print('Ground and water ready',report['components'],report['startClearance'],flush=True)
    dress(art,a,report)
    for mid,parts in pk.groups.items():pk.encode(mid,parts)
    pk.native_water.contact(pk,head['water'])
    report['water']['waveAnchors']=len(head['water']['waves'])
    head.update(m3=pk.passes,charts=pk.charts,textures=pk.textures,chunks=pk.chunks,
                geometry=pk.write(zlib.compress(pk.geometry.getbuffer(),5)))
    header=json.dumps(head,separators=(',',':'),allow_nan=False).encode()
    binary=struct.pack('<I',len(header))+header+pk.blobs.getvalue()
    report.update(triangles=sum(t[2]for t in pk.chunks)//3,bindings=len(pk.passes),charts=len(pk.charts),
                  sha256=hashlib.sha256(binary).hexdigest(),bytes=len(binary),
                  minerals=len(head['layout']['minerals']),vents=len(head['layout']['vents']))
    temp=OUT/'scene.bin.new'
    temp.write_bytes(binary)
    temp.replace(OUT/'scene.bin')
    for key,value in [('profile',spec),('audit',report)]:
        (OUT/(key+'.json')).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
    print(spec['title'],report['bytes'],report['triangles'],report['minerals'],report['vents'])

if __name__=='__main__':build()
