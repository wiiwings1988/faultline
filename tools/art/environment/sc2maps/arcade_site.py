"""PLACEHOLDER_SC2. Build only a terrain benchmark from supplied TArcade.
This dedicated scene has no start locations or melee resources. Never load its
arcade scripts, camera tracks or triggers. The two seats are for review only.
"""
from collections import Counter
from pathlib import Path
from types import SimpleNamespace
from xml.etree import ElementTree as ET
import copy,hashlib,json,struct,zlib
import numpy as np
import extended_layers as ext
from extended_sites import cliff_skins
from finishes import compile_finish
from scenery import pk,scenery
import scenery as models
from survey import surface,layout
import source_io as io

OUT=io.ROOT/'.work/terrain-arcade'
DATA=io.ROOT/'参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata'


def profile(a):
    return dict(id='tarcade',version='01',adapter='arcade',
        title='失落的维京战机 · 地表专项',sourceTitle='Lost Viking',
        source=a.folder,size=[a.w,a.h],tileset=a.z.get('tileSet'),biome='orbital',
        light='MarSara',seed=8272,starts=[[194.5,108.5],[241.5,110.5]],
        # Both platforms are review sites. The battle layout requires an
        # accessible rally mineral, which the arcade script never supplied.
        studyResources={'minerals':[[194.5,115.5],[241.5,117.5]]},
        views=[['base','西侧观测点',194.5,108.5],
               ['rail','轨道街区',209,99,11],['city','滨海街区',226,95,11],
               ['wharf','临海码头',216,82,9.1],['pass','双层钢台',213,120,11],
               ['rim','东界弯岸',246,85,9],['seam','砂地接缝',180,53,3],
               ['edge','西南边角',10,10,10]])


def static_art(a,art,spec):
    # Original object rotations already contain the actor facing offset.
    actor=ET.parse(DATA/'actordata.xml')
    table=ET.parse(DATA/'modeldata.xml')
    bindings={}
    for kind in {o.get('Type') for o in art.obj.iter('ObjectDoodad')}:
        if not kind.startswith('MonoTrack'):continue
        model=actor.find(f'CActorDoodad[@id="{kind}"]/Model').get('value')
        path=table.find(f'CModel[@id="{model}"]/Model').get('value')
        bindings[kind]=[io.mesh.paths[path.replace(chr(92),'/').lower()]]
    spec.update(objects=[],models=bindings,textureBindings={},
                projected=['Decal','TerranTarmac'],
                editorMarkers=['LightOmniBlueLarge','LightOmniWhiteLarge',
                               'Balloons','Fireworks','TickerTapeFX'])
    if len(a.read('t3fluffdoodad'))!=28:raise ValueError('Unknown arcade scatter')
    art.s['fluff']=[]
    return scenery(art)


def native_floor(a,art):
    # CliffMade6 has a seven-unit low/high discontinuity. Read the actual
    # base of each tier from the source file instead of reusing 0/8/10/12.
    vert=np.frombuffer(a.read('t3heightmap'),'<u2',offset=32).reshape(a.h+1,a.w+1,3)
    params=a.z.find('vertData')
    scale,bias=[float(params.get(k))for k in ('quantizeScale','quantizeBias')]
    heights=vert[:,:,0]*scale-bias+vert[:,:,1]*scale-bias
    tiers=art.s['levels']
    if a.ramps or np.any(tiers>2):raise ValueError('Unknown TArcade tier arrangement')
    if a.z.find('rampList') is None:ET.SubElement(a.z,'rampList')
    base=np.array([np.median(heights[tiers==i]-art.offset[tiers==i]) for i in range(3)])
    if not np.allclose(heights,base[tiers]+art.offset,atol=.004):
        raise ValueError('Unmodelled terrain deformation')
    if not np.allclose(np.diff(base),[7,2],atol=.004):
        raise ValueError('CliffMade6 span mismatch')
    art.ground=heights
    shifts=base-np.array([0,8,10])
    lower=art.s['corner'].min(axis=2)
    for tier in (0,1):
        view=copy.copy(art)
        view.s=dict(art.s,flags=np.where(lower==tier,art.s['flags'],-1))
        view.offset=art.offset+shifts[tier]
        pk.native_terrain.cliff_meshes(view,pk.describe,pk.groups)
    bed=copy.copy(art)
    bed.offset=art.offset+shifts[tiers]
    return surface(bed),base.tolist()


def dark_sea(a,art,report):
    # ZhakulDas uses the same two native shoreline emitters, not the lily
    # doodads. Read the State together with the map's ReceiveShadows override.
    if list(a.water)!=['ZhakulDas']:raise ValueError('Unexpected arcade sea')
    source=ET.fromstring(a.read('base.sc2data/gamedata/waterdata.xml'))
    state=source.find('CWater[@id="ZhakulDas"]')
    water=ET.parse(DATA/'waterdata.xml')
    parent=water.find('CWater[@id="ZhakulDas"]')
    base=water.find('CWater[@id="BelShir"]')
    for kind in ('BeachShoreline','CliffShoreline'):
        if base.find(kind).get('value')!=parent.find(kind).get('value'):
            raise ValueError('Incompatible native shoreline '+kind)
    view=copy.copy(art)
    view.files={**dict.fromkeys(pk.native_water.WATER_OBJECTS,()),**art.files}
    view.data=ext.CACHE/a.folder
    view.split=io.vector
    context=SimpleNamespace(**vars(pk))
    context.ROOT=OUT
    context.art=view
    coast=pk.native_water.prepare(context)
    [pool]=[p for p in coast['pools']if p['rects']]
    if pool['rects']!=a.water['ZhakulDas']:raise ValueError('Wrong pool rectangles')
    pool.update(id='ZhakulDas',shoreline=True,receiveShadow=state.find('ReceiveShadows').get('value')=='1')
    coast.update(pools=[pool],lily=[],pad={'Density':0.},pads=[])
    plane=np.full((a.h*2+1,a.w*2+1),-1.5,dtype='<f4')
    for x,y,X,Y in pool['rects']:
        plane[round(y*2):round(Y*2)+1,round(x*2):round(X*2)+1]=pool['Height']
    art.water_plane=plane
    report['water']=dict(name=pool['id'],height=pool['Height'],rectangles=pool['rects'],
                         color=pool['Color'],caustics=coast['caustics']['count'])
    return coast


def build():
    OUT.mkdir(parents=True,exist_ok=True)
    ext.CACHE=io.CACHE=models.CACHE=OUT/'input'
    a=ext.read_layers('tarcade')
    if (a.w,a.h)!=(256,256) or len(a.slots)!=8 or a.slots[-1] or sum(map(bool,a.slots))!=7:
        raise ValueError('Expected seven authored slots and one blank trailing slot')
    if np.any(a.mask[-1]):raise ValueError('The unnamed slot contributes to the image')
    spec=profile(a)
    art=ext.context(a,spec)
    def resolve(path):
        # Localised billboard and other non-primary M3 channels can be absent
        # from the atlas manifest. Fetch only an explicitly indexed dependency.
        file=io.locate(path)
        if not file.is_file() and path in io.index:io.stage([path],'tarcade-extra')
        return file
    art.locate=resolve
    art.ref=io.ROOT/'参考'
    _,snow=compile_finish(spec,a.tiles,io.catalog)
    head=dict(version=5,id=spec['id'],revision=spec['version'],w=a.w,h=a.h,scale=32,precision=4,
              materials=[[-1,-1,-1,-1,0,k]for k in [1]*8+[2,3,5,9]])
    pk.configure(art,head)
    head['terrain']=ext.palette(art,pk.write)
    head['terrain']['cliffs']=cliff_skins(art)
    cap,base=native_floor(a,art)
    report=dict(name=a.id,scope='terrain benchmark only; no arcade script, play loop or scripted shots',
        starts='Two viewing seats on the city platform; no source start points or resource nodes',
        size=[a.w,a.h],precision=head['precision'],tierElevations=base,slots=a.slots,
        channels=[dict(name=slot,nonzero=int(np.count_nonzero(mask)),weight=int(mask.sum()))
                  for slot,mask in zip(a.slots,a.mask)],
        blank=dict(index=7,texels=int(a.mask[7].size),nonzero=0,paddedTexture=a.tiles[7]),
        ramps=len(a.ramps),cliffs=int((a.cid>=0).sum()),aoInterpolatedCells=art.interpolatedAO,snow=snow[:7])
    report.update(static_art(a,art,spec))
    head['water']=dark_sea(a,art,report)
    head['layout']=layout(art,cap,report)
    for mid,parts in pk.groups.items():pk.encode(mid,parts)
    for mid,record in pk.passes.items():record['sources']=sorted(pk.origins[mid])
    pk.native_water.contact(pk,head['water'])
    report['water']['waves']=len(head['water']['waves'])
    head.update(m3=pk.passes,charts=pk.charts,textures=pk.textures,chunks=pk.chunks,
                geometry=pk.write(zlib.compress(pk.geometry.getbuffer(),5)))
    header=json.dumps(head,separators=(',',':'),allow_nan=False).encode()
    payload=struct.pack('<I',len(header))+header+pk.blobs.getvalue()
    report.update(triangles=sum(t[2]for t in pk.chunks)//3,bindings=len(pk.passes),charts=len(pk.charts),
                  sha256=hashlib.sha256(payload).hexdigest(),bytes=len(payload))
    tmp=OUT/'scene.bin.new'
    tmp.write_bytes(payload)
    tmp.replace(OUT/'scene.bin')
    for key,value in [('profile',spec),('audit',report)]:
        (OUT/(key+'.json')).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
    print(spec['title'],report['bytes'],report['triangles'],report['instances'])

if __name__=='__main__':build()
