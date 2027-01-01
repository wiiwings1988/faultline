"""Build local terrain-only scene samples, leaving registration to the project."""
import argparse
import hashlib
import json
import struct
import zlib
from xml.etree import ElementTree as ET
from pathlib import Path

import numpy as np
from scipy.ndimage import label,distance_transform_edt
import source_io as io
import m3_visibility as visibility
from extended_layers import CACHE,read_layers,context,palette,locate,stage
from scenery import pk
from survey import surface,layout

PROFILES={
    'zchar02':dict(title='天火燎原 · 熔岩瀑',sourceTitle='Fire in the Sky',light='AiurFlashback',biome='volcanic',
        starts=[[33.5,65.5],[167.5,25.5]],
        views=[['base','西部主巢',33.5,65.5],['falls','西北熔岩瀑',32.3,94.6,5.4],
               ['vents','南侧热流',47.3,27.3,5.6],['cascade','西南双瀑',15.8,28.3,5.5],
               ['spout','小型热滴',35.84,19.19,4.33],['runoff','南岸流口',84.41,21.18,3.08]]),
    'ptaldarim02':dict(title='拉克希尔 · 双调色板',sourceTitle="Rak'Shir",light='Slayn',biome='twilight',
        starts=[[26.5,125.5],[164.5,80.5]],
        views=[['base','西北台地',26.5,125.5],['seam','两区交界',129,69],['grass','植被岩地',77,130],
               ['pass','双侧坡肩',106,46],['cliffs','人工与天然崖',86,78],['terrace','神殿岩台',138,36]]),
    'zchar03':dict(title='老兵战场 · 熔岩与三崖',sourceTitle='Old Soldiers',light='Char2',biome='volcanic',
        starts=[[38.5,70.5],[107.5,31.5]],
        views=[['base','西部台地',38.5,70.5],['triple','三崖交界',59,65,7],
               ['lava','熔岩峡口',52,85,7],['crust','熔岩滩岸',97,80,6],
               ['pass','双侧坡肩',112,84],['cliffs','工业边界',130,62,9]]),
}
MAGMA={'base':'lavabase','rock':'lavatoprock','normal':'lavatoprocknormal',
       'noise':'lavarandom_r1','emissive':'lavatoprockemissive'}

def make_lava(a,art,shift):
    from lava_catalog import resolve_pools
    pools=resolve_pools(a,art,shift)
    paths={key:'mods/liberty.sc2mod/base.sc2assets/assets/textures/'+stem+'.dds'for key,stem in MAGMA.items()}
    stage(paths.values(),'lava')
    charts={key:pk.chart(p,key=='normal')for key,p in paths.items()}
    return dict(pools=pools,scale=32,origin=6.5,maps=charts)

def cliff_texture(path):
    # Some emission maps have a 512 base and ten physical mip levels.
    d=locate(path).read_bytes()
    h,w=struct.unpack_from('<II',d,12)
    levels=struct.unpack_from('<I',d,28)[0]
    codec=d[84:88].decode()
    if d[:4]!=b'DDS 'or w!=h or w not in (512,1024) or levels!=w.bit_length()or codec not in ('DXT1','DXT5'):
        raise ValueError('Unknown cliff texture '+path)
    size=sum(max(1,(w>>i)//4)**2 for i in range(levels))*(8 if codec=='DXT1'else 16)
    # Some DXT5 normal streams carry a 4-byte SC2 _NXD trailer after the
    # final physical 4x4 block, outside the mip payload.
    if d[size+128:]==b'_NXD':d=d[:size+128]
    if len(d)!=size+128:raise ValueError('Cliff DDS size mismatch '+path)
    return dict(width=w,height=h,levels=levels,codec=codec,paths=[path],span=pk.write(zlib.compress(d[128:],5)))

def cliff_skins(art):
    result={}
    for i,name in enumerate(art.s['styles']):
        source=art.catalog['cliffs'][name]
        mat=art.mesh.m3.loadModel(str(locate(source['src'])),False).standardMaterials[0]
        channels={}
        paths={}
        for slot in ('diffuse','normal','specular','alphaMask','emissive'):
            obj=art.mesh.conv.layer_first(mat,slot+'Layer')
            if not obj or not obj.imagePath:
                if slot=='emissive':continue
                raise ValueError(f'Missing {slot} in {name}')
            def lookup(path,normal):
                return paths.setdefault(path,slot)
            channels[slot]=pk.layer(slot,obj,{},lookup)
        if channels['alphaMask']['channel']!=2 or mat.blendMode not in (0,1) or mat.specType not in (0,1):
            raise ValueError(f'Unsupported cliff layer in {name}')
        result[i+8]=dict(name=name,family=source['group'],source=source['src'],
            blend=mat.blendMode,specType=mat.specType,emisMult=mat.emisMult,
            specMult=mat.specMult,exponent=mat.specularity,flags=mat.flags,
            layers=channels,maps={key:cliff_texture(path)for path,key in paths.items()})
    return result

def liquid_survey(raw,head,report):
    # Coordinates in the engine survey are north to south. Authoring rectangles
    # are SW -> NE in SC2 cells, surface levels are SC2 elevations.
    nx,ny=head['w']*2,head['h']*2
    grid=nx*ny
    fields=np.frombuffer(raw,'u1',count=grid*5).reshape(5,ny,nx)
    z,level=np.frombuffer(raw,'<f4',offset=grid*5).reshape(2,ny+1,nx+1)
    for pool in head['lava']['pools']:
        for x0,y0,x1,y1 in pool['rects']:
            left,right=max(0,round(x0*2)),min(nx,round(x1*2))
            bottom,top=max(0,round(y0*2)),min(ny,round(y1*2))
            if left>=right or bottom>=top:continue
            rect=level[ny-top:ny-bottom+1,left:right+1]
            np.maximum(rect,(pool['Height']-6.5)*32,out=rect)
    wet=(z[1:,:-1]+z[:-1,1:])<(level[1:,:-1]+level[:-1,1:])
    walk,_,ramps,water,build=fields
    walk[wet]=0;ramps[wet]=0;water[wet]=1;build[wet]=0
    region,_=label(walk)
    clear=distance_transform_edt(build)
    starts=[(int(s['y']/16),int(s['x']/16))for s in head['layout']['starts']]
    report['components']=[int(region[pt])for pt in starts]
    report['startClearance']=[float(clear[pt])*16 for pt in starts]
    if not all(report['components'])or len(set(report['components']))!=1 or min(report['startClearance'])<65:
        raise ValueError('Blocked start after lava survey')
    report['inundatedHalfCells']=int(wet.sum())


from collections import Counter
from copy import copy
from functools import lru_cache
from types import SimpleNamespace
import math

SKIP={'SmokeMedium','SmokePillarsTall','CreepBlocker1x1Doodad','PathingBlocker1x1Doodad','CharAshWeather','LightOmniOrangeLarge','LightOmniRedLarge','SmokeEmbersMedium',
      'LightningBolt','ThunderLightning','WindRough','WindyAsh','InvisibleCurtain','PathingBlocker2x2Doodad'}
LEAVES={'Slayn_TallGrassWindy','Slayn_Weeds','Slayn_Brambles','DynamicGrassSlayn'}
GROUND={'RockMixChar2','RockMixSlayn'}

from source_io import unit_doodad_model

def art_files(a,types):
    files={}
    for typ in sorted(types-SKIP):
        source=[r for name,r in a.catalog['props'].items()if typ in r['actors'] or
                r['id']==typ or typ.lower()==name.split('/')[-1]]
        if len(source)==1:
            files[typ]=sorted(v[0]for v in source[0]['variants'])
        elif typ.startswith('DefensiveWall')and typ.removesuffix('Mirror').endswith('Doodad'):
            # These static wall records use the building family in Swarm.
            key=typ.removesuffix('Mirror').removesuffix('Doodad').lower()
            files[typ]=sorted(p for p in io.index if '/buildings/terran/'+key+'/'in p and p.endswith('.m3'))
        elif not source:
            path,scale=unit_doodad_model(typ)
            files[typ]=[path]
            a.resolvedCModels[typ]=dict(path=path,scale=scale)
        else:raise ValueError('Ambiguous object binding '+typ)
        if not files[typ]:raise ValueError('No model variants '+typ)
    paths=[p for rows in files.values()for p in rows]
    stage(paths,a.spec['id']+'-models')
    # Scope resolver changes to this dedicated command's Python process.
    class PrivateSource:
        def __truediv__(self,key):
            return locate(key)
    a.mesh.raw=io.inspect_models.raw=PrivateSource()
    for path in paths:
        if path not in a.mesh.meta:
            # Static sections can be surveyed without resolving unsupported
            # DMM destruction references in the campaign damage stream.
            if any(tag=='DMMN' for tag,*_ in a.mesh.sections(locate(path).read_bytes())):
                meta=a.mesh.compatible(path)
            else:
                _,meta=io.inspect_models.inspect(path)
                if 'error'in meta:meta=a.mesh.compatible(path)
            a.mesh.meta[path]=meta
    images={m[key]for p in paths for m in a.mesh.meta[p]['mats']for key in ('d','s','a','e','e2','n') if m.get(key)}
    stage(images,a.spec['id']+'-images')
    return files

def pick_variant(paths,index):
    return next((p for p in paths if Path(p).stem.endswith('_'+str(index).zfill(2))),paths[index%len(paths)])

def baked_splat(mat):
    # STBM has three texture slots and no independent opacity slot.
    # Carry the diffuse alpha and a layer-matched normal into a draped pass.
    mask=copy(mat.diffuseLayer[0]);mask.colorChannelSetting=2
    return SimpleNamespace(name=mat.name,diffuseLayer=mat.diffuseLayer,normalLayer=mat.normalLayer,
            specularLayer=mat.specularLayer,alphaMaskLayer=[mask],specType=0,specularity=pk.head['terrain']['exponent'],
            specMult=pk.head['terrain']['specMult'],emisMult=1,cutoutThresh=1,flags=40,
            blendMode=1,emisBlendType=0,layerBlendType=2)

def project_splats(a,model,path,pos,theta,size):
    emitted=0
    for b in getattr(model,'projections',[]):
        ref=model.materialReferences[b.materialReferenceIndex]
        mat=baked_splat(model.splatTerrainBakeMaterials[ref.materialIndex])if ref.materialType==9 else pk.standard(model,b.materialReferenceIndex)
        if mat is None:continue
        mid=pk.material(mat,pk.tracks(model),8,False,0,path,True)
        x0,x1,y0,y1=[getattr(b,'box'+k+'Offset').initValue for k in ('LeftX','RightX','FrontY','BackY')]
        n=max(4,min(24,math.ceil(max(x1-x0,y1-y0)*2)))
        v,u=np.mgrid[0:1:complex(0,n+1),0:1:complex(0,n+1)].astype('f').reshape(2,-1)
        box=np.column_stack((x0+(x1-x0)*u,y0+(y1-y0)*v,u*0))
        pts,tx,_=io.projected_frame(model,b,box,size,theta,pos)
        pts[:,2]=a.sample(a.ground,*pts[:,:2].T)+.035
        i=np.arange(len(u)).reshape(n+1,n+1)[:-1,:-1].ravel()
        tri=np.vstack((np.stack([i,i+1,i+n+2],1),np.stack([i,i+n+2,i+n+1],1)))
        tri=tri[np.ptp(pts[tri,2],axis=1)<.55]
        if not len(tri):continue
        uv=np.column_stack([u,1-v])
        if pk.passes[mid]['uv1']:uv=np.column_stack([uv,uv])
        pk.groups[mid].append((pts,np.tile([0,0,1],(len(u),1)),uv,tx,tri))
        emitted+=1
    return emitted

def dress(a,source,report):
    import scenery
    from scenery import bridge_model,stamp_floor
    scenery.locate=locate
    from PIL import Image
    counts=Counter();markers=Counter();deferred=Counter();excluded=Counter()
    recovered=Counter();shadows=Counter();light_volumes=Counter();lights=Counter();helpers=[]
    objects=list(a.obj.iter('ObjectDoodad'))
    a.resolvedCModels={}
    if source.id in PROFILES:
        landscape=set(a.spec.get('landscape',[])) or ({'DynamicGrassSlayn','RockMixSlayn'} if source.id=='ptaldarim02' else {'RockMixChar2'})
    else:
        landscape=set(a.spec.get('landscape',[]))
        if not landscape and len(source.read('t3fluffdoodad'))>28:
            landscape={q['model'] for k in source.slots if k for q in a.catalog['tiles'][k]['foliage']}
    a.files=art_files(a,{o.get('Type')for o in objects}|landscape)
    a.extended_materials=True
    a.inspect_models=io.material_resolver(a.spec)
    original_tex=a.inspect_models.tex
    bindings={}
    def resolve(value):
        if value.startswith('constant/'):return value
        if value not in bindings:bindings[value]=original_tex(value)
        return bindings[value]
    a.inspect_models=SimpleNamespace(tex=resolve)
    a.locate=lambda p:CACHE/p if p.startswith('constant/') else locate(p)
    @lru_cache(None)
    def model_for(path):
        if any(tag=='DMMN'for tag,*_ in a.mesh.sections(locate(path).read_bytes())):
            return bridge_model(path)
        return a.mesh.m3.loadModel(str(locate(path)),False)
    a.load_model=model_for
    def classify(typ,path,mi,mat,region):
        if mat is None:return None
        named='shadow' in mat.name.lower()
        if named and not visibility.named_surface(model_for(path),mi,mat):
            shadows[path+'#'+mat.name]+=1
            return None
        if mat.blendMode==3 and visibility.light_volume(model_for(path),mi,mat):
            light_volumes[path+'#'+mat.name]+=1
            return None
        selected=[]
        for key in pk.LAYER_NAMES:
            slots=getattr(mat,key+'Layer',[])
            if not slots:continue
            q=slots[0]
            if not q.imagePath and q.flags&0x400 and key in ('diffuse','emissive','specular'):
                color=q.color.initValue
                rgba=(color.red,color.green,color.blue,color.alpha)
                rel='constant/'+bytes(rgba).hex()+'.png'
                dst=CACHE/rel
                if not dst.is_file():
                    dst.parent.mkdir(exist_ok=True);Image.new('RGBA',(1,1),rgba).save(dst)
                q.imagePath=rel
            if q.imagePath:
                if typ=='GarageLarge_Warfield' and key=='specular' and q.uvSource==1:
                    # Both warfield garage variants use the diffuse image for
                    # this channel, but export only the first UV coordinates.
                    q.uvSource=0
                    excluded[Path(path).name+'#specular: missing uv1; used uv0']+=1
                if q.uvSource not in (0,1,4,5,12,15) or q.colorChannelSetting not in range(6) or not resolve(q.imagePath):
                    excluded[Path(path).name+'#'+mat.name+' '+key+' '+str(q.uvSource)]+=1
                    return None
                selected.append(key)
        if not any(k in selected for k in ('diffuse','emissive','emissive2')):
            excluded[Path(path).name+'#'+mat.name+' empty']+=1
            return None
        if named:recovered[path+'#'+mat.name]+=1
        if typ in LEAVES:return (4,True,120 if typ=='Slayn_TallGrassWindy' else 195)
        if typ in GROUND or typ in landscape:return (4,True,0)
        return (6 if mat.blendMode else 0,False,0)
    a.classify=classify
    # Resolve all actually requested variants first. Gloss, explicit splats
    # and campaign-only colour maps may not appear in the static atlas index.
    items=[]
    @lru_cache(None)
    def editor_only(typ,path):
        return typ in visibility.helper_actors() and visibility.hidden_helper(typ,model_for(path))
    for node in objects:
        typ=node.get('Type')
        if typ in SKIP:markers[typ]+=1;continue
        idx=int(node.get('Variation','0'))
        path=pick_variant(a.files[typ],idx)
        if editor_only(typ,path):
            base,footprint=visibility.helper_actors()[typ]
            helpers.append(dict(id=node.get('Id'),type=typ,position=node.get('Position'),model=path,
                                actor=base,footprint=footprint,rigidBodies=len(model_for(path).rigidBodies)))
            markers[typ]+=1
            continue
        items.append((typ,idx,path,node))
    use={path for _,_,path,_ in items}|{path for typ in landscape for path in a.files[typ]}
    images=set()
    for path in sorted(use):
        model=model_for(path)
        for mat in [*model.standardMaterials,*getattr(model,'splatTerrainBakeMaterials',[])]:
            for key in pk.LAYER_NAMES:
                q=a.mesh.conv.layer_first(mat,key+'Layer')
                if q and q.imagePath and (ref:=resolve(q.imagePath)):images.add(ref)
    stage(images,source.id+'-layers')
    print('M3 sources',len(use),'texture references',len(images),flush=True)
    for typ,idx,path,node in items:
        pos=io.vector(node.get('Position'))
        if node.find('Flag[@Index="HeightAbsolute"][@Value="1"]')is None:pos[2]+=a.sample(a.ground,*pos[:2])
        theta=float(node.get('Rotation','0'))
        size=io.vector(node.get('Scale','1,1,1'))
        if typ in a.resolvedCModels:size*=io.vector(a.resolvedCModels[typ]['scale'])
        if 'Mirror' in typ and typ.startswith('DefensiveWall'):size[0]*=-1
        if typ=='BrokenGroundEdgingWide' or (source.id=='zchar02' and typ in
            ('BrokenGroundEdging','MeinhoffCrater','MeinhoffCraterLarge','MeinhoffCraterSmall')):
            stamp_floor(a,path,pos,a.rotation(theta),size)
        elif not a.mesh.meta[path].get('count'):
            if not project_splats(a,model_for(path),path,pos,theta,size):
                model=model_for(path)
                if (not model.vertices and getattr(model,'lights',[]) and not getattr(model,'particles',[])
                        and not getattr(model,'projections',[])):
                    lights[typ]+=1;markers[typ]+=1;continue
                deferred[typ]+=1;continue
        elif pk.template(typ,path):
            pk.place(typ,idx,pos,size,theta)
        else:
            deferred[typ]+=1;continue
        counts[typ]+=1
    print('Doodads',sum(counts.values()),'markers',sum(markers.values()),'unavailable',dict(deferred),flush=True)
    # t3FluffDoodad stores a brush slot, not a variant number. Map brush
    # through its block palette, then choose an authored foliage family.
    foliage={k:{i:t['model'] for i,t in enumerate(a.catalog['tiles'][k]['foliage'])} for k in source.slots}
    texfile='base.sc2data/gamedata/terraintexdata.xml'
    if source.folder+'/'+texfile in io.index:
        for t in ET.fromstring(a.read(texfile)).findall('CTerrainTex'):
            if t.get('id')not in foliage:continue
            for row in t.findall('DoodadEntry'):
                model=row.find('Model')
                if model is not None:foliage[t.get('id')][int(row.get('index','0'))]=model.get('value')
    seed=np.random.default_rng(a.spec.get('seed',503221))
    raw=np.frombuffer(source.read('t3fluffdoodad'),[('x','<f4'),('y','<f4'),('t','u1')],offset=28)
    scatter=Counter();no_family=Counter()
    for x,y,slot in raw:
        block=source.blocks[min(a.h//8-1,max(0,int(y/8))),min(a.w//8-1,max(0,int(x/8)))]
        brush=source.slots[int(slot)+int(block)*8]
        options=list(foliage[brush].values())
        if not options:no_family[brush]+=1;continue
        typ=options[int(seed.integers(len(options)))]
        index=int(seed.integers(len(a.files[typ])))
        pos=np.array([x,y,a.sample(a.ground,x,y)])
        if not pk.template(typ,pick_variant(a.files[typ],index)):
            deferred[typ]+=1;continue
        pk.place(typ,index,pos,seed.uniform(*a.spec.get('scatterScale',(.78,1))),seed.uniform(0,math.tau))
        scatter[typ]+=1
    for mid,record in pk.passes.items():
        record['sources']=sorted(pk.origins[mid])
    report.update(resolvedCModels=a.resolvedCModels,scope='static scenery, projected splats, foliage, terrain and survey; no mission code or dynamic emitters',
        authoredDoodads=len(objects),instances=counts,markers=markers,missingStatic=deferred,
        staticVisibility=dict(recoveredNamedRegions=recovered,retainedShadowExclusions=shadows,
            deferredLightVolumeRegions=light_volumes,lightOnlyMarkers=lights,hiddenEditorHelpers=helpers),
        excludedMaterialBindings=excluded,scatter=scatter,unboundScatterByBrush=no_family,scatterAnchors=len(raw))
    print('scatter',dict(scatter),'without foliage entry',sum(no_family.values()),flush=True)


def lava_emitters(art):
    """Extract authored Stand emitter transforms; no scripted event replay.

    Vectors use the right-handed native east/north/up basis. Positions include
    bone hierarchy, instance scale, yaw and translation. Speeds, sizes and
    accelerations retain native simulation units and the scale is also recorded.
    """
    from scipy.spatial.transform import Rotation
    from scenery import load_model
    vec=pk.native_water.vec
    rgba=pk.native_water.color
    anchors=[]
    entries=[]
    for obj in art.obj.iter('ObjectDoodad'):
        typ=obj.get('Type','')
        if not typ.casefold().endswith('lavafall'):continue
        variant=int(obj.get('Variation','0'))
        files=getattr(art,'files',{}).get(typ)
        if not files:
            groups=[record for path,record in art.catalog['props'].items()
                    if typ in record['actors'] or typ==record['id'] or path.split('/')[-1]==typ.lower()]
            if len(groups)!=1:raise ValueError('Ambiguous lava fall model '+typ)
            files=sorted(v[0]for v in groups[0]['variants'])
        key=pick_variant(files,variant)
        model=getattr(art,'load_model',load_model)(key)
        xyz=io.vector(obj.get('Position'))
        if obj.find('Flag[@Index="HeightAbsolute"][@Value="1"]')is None:
            xyz[2]+=art.sample(art.ground,*xyz[:2])
        size=io.vector(obj.get('Scale','1,1,1'))
        theta=float(obj.get('Rotation','0'))
        rotation=art.rotation(theta).T
        stand=next((seq for seq in model.sequences if seq.name=='Stand'),None)
        if model.particles and stand is None:raise ValueError('No idle lava emitter track '+key)
        period=stand.animEndInMS-stand.animStartInMS if stand is not None else 0
        ident=int(obj.get('Id'))
        anchors.append(dict(id=ident,model=key,variation=variant,position=xyz.tolist(),scale=size.tolist(),
                            yaw=theta,emitters=len(model.particles),periodMs=period))
        @lru_cache(None)
        def frame(index):
            bone=model.bones[index]
            q=bone.rotation.initValue
            mat=Rotation.from_quat([q.x,q.y,q.z,q.w]).as_matrix()
            scale=np.asarray(vec(bone.scale.initValue))
            translation=np.asarray(vec(bone.location.initValue))
            if bone.parent!=-1:
                R,t,k=frame(bone.parent)
                return R@mat,t+R@(k*translation),k*scale
            return mat,translation,scale
        tracks=pk.tracks(model)
        for p in model.particles:
            R,t,s=frame(p.boneIndex)
            center=xyz+rotation@(size*t)
            axes=rotation@(size[:,None]*R)
            axes=axes/np.maximum(1e-6,np.linalg.norm(axes,axis=0))
            def pair(name,flag):
                first=getattr(p,name+'1').initValue
                enabled=getattr(p,flag) if hasattr(p,flag) else p.getNamedBit('additionalFlags',flag)
                return [first,getattr(p,name+'2').initValue if enabled else first]
            speed=pair('emissionSpeed','randomizeWithEmissionSpeed2')
            life=pair('lifespan','randomizeWithLifespan2')
            colors=[rgba(getattr(p,k+'Color1').initValue)for k in ('initial','middle','final')]
            mat=pk.standard(model,p.materialReferenceIndex)
            rate=tracks.get(p.emissionRate.header.animId)
            dims=np.array(vec(p.emissionAreaSize.initValue))*size*s
            entry=dict(id=ident,variation=variant,bone=model.bones[p.boneIndex].name,
                       position=center.tolist(),direction=axes[:,2].tolist(),axes=axes.T.tolist(),
                       boneScale=s.tolist(),instanceScale=size.tolist(),
                       area=dims.tolist(),shape=int(p.emissionAreaType),radius=p.emissionAreaRadius.initValue,
                       size=vec(p.particleSizes1.initValue),speed=float(np.mean(speed)),speedRange=speed,
                       gravity=-p.zAcceleration,rate=p.emissionRate.initValue,life=float(np.mean(life)),lifeRange=life,
                       spread=p.emissionSpreadX.initValue,spreadY=p.emissionSpreadY.initValue,
                       color=colors[0],colors=colors,alphaMiddle=p.alphaAnimationMiddle,
                       colorMiddle=p.colorAnimationMiddle,sizeMiddle=p.sizeAnimationMiddle,drag=p.drag,
                       maxParticles=p.maxParticles,periodMs=period,material=mat.name,
                       kind='droplet' if mat.name=='blood2' else 'spray')
            if rate:entry['rateTrack']=rate
            entries.append(entry)
    return dict(lavaFalls=entries,anchors=anchors,units=dict(position='SC2 cells east/north/up',
        speed='cells/s',gravity='cells/s^2 downward',rate='particles/s',spread='radians',
        life='seconds',color='RGBA 0-1',periodMs='ms',area='cells'))

def build(name,*,dressed=False,observation=False):
    # A profile id may be different from its source archive name.
    # Preserve legacy profiles while opening this path to data-only inputs.
    if name in PROFILES:
        a=read_layers(name)
        profile=dict(**PROFILES[name],id=name,version='01',source=a.folder,size=[a.w,a.h],tileset=a.z.get('tileSet'))
    else:
        profile=io.config(name)
        if profile.get('adapter')!='extended':
            raise ValueError('Map does not select the extended adapter')
        a=read_layers(Path(profile['source']).stem)
        if a.folder!=profile['source'] or profile['size']!=[a.w,a.h] or profile['tileset']!=a.z.get('tileSet'):
            raise ValueError('Profile and terrain metadata differ')
        if a.z.findall('cliffDoodadList/*'):
            raise ValueError('Unbound special terrain objects')
    art=context(a,profile)
    head=dict(version=5,id=name,revision=profile['version'],w=a.w,h=a.h,scale=32,
        materials=[[-1,-1,-1,-1,0,k]for k in ([1]*8+[2,3,3,9])])
    pk.configure(art,head)
    if name=='zchar02':
        # The map overrides scalar lighting values, while the key direction
        # is inherited from the Liberty campaign's AiurFlashback parent.
        path='campaigns/liberty.sc2campaign/base.sc2data/gamedata/lightdata.xml'
        stage([path],'aiur-light')
        if art.light.find('DirectionalLight[@index="Key"]') is None:
            art.light.append(ET.parse(locate(path)).find('CLight[@id="AiurFlashback"]/ToDInfoArray[@index="0"]/DirectionalLight[@index="Key"]'))
        if dressed:
            profile['effects']=lava_emitters(art)
            (CACHE/'zchar02-effects.json').write_text(json.dumps(profile['effects'],ensure_ascii=False,indent=2)+'\n')
    head['terrain']=palette(art,pk.write)
    head['terrain']['cliffs']=cliff_skins(art)
    pk.native_terrain.cliff_meshes(art,pk.describe,pk.groups)
    cap=surface(art)
    report=dict(name=name,palettes=np.bincount(a.blocks.ravel()).tolist(),tiles=a.tiles,
        wallsByCID=np.bincount(a.cid[a.cid>=0]).tolist(),ramps=len(a.ramps),
        aoInterpolatedCells=art.interpolatedAO,cliffVariantSubstitutions=art.variantSubstitutions,scope='terrain, cliffs, slopes, numeric survey; no mission, static props or triggered states')
    if a.water:
        from wet_scene import height_shift
        shift=height_shift(art)
        head['lava']=make_lava(a,art,shift)
        report.update(lavaPools=head['lava']['pools'],heightShift=shift)
        for obj in art.obj.iter('ObjectDoodad'):
            if obj.find('Flag[@Index="HeightAbsolute"][@Value="1"]') is not None:
                x,y,z=obj.get('Position').split(',')
                obj.set('Position',','.join([x,y,str(float(z)+shift)]))
    from observation import select_layout
    head['layout']=select_layout(art,cap,report,observation=observation)
    if 'observation' in report:
        head['observation']=report['observation']
        profile['title']+=' · 观测席'
        print('Observation',report['observation'],flush=True)
    if a.water:
        offset,count=head['layout']['fields']
        raw=bytearray(zlib.decompress(pk.blobs.getbuffer()[offset:offset+count]))
        liquid_survey(raw,head,report)
        pk.blobs.seek(offset);pk.blobs.truncate()
        head['layout']['fields']=pk.write(zlib.compress(raw))
    if dressed:
        dress(art,a,report)
        if a.water and 'effects' not in profile:
            effects=lava_emitters(art)
            if effects['anchors']:
                head['lava']['effects']=effects
                report.update(lavaFallAnchors=effects['anchors'],lavaEmitterCount=len(effects['lavaFalls']),
                              scope='static scenery, projected splats, foliage, lava fall Stand emitters and survey; no mission code')
    for mid,parts in pk.groups.items():pk.encode(mid,parts)
    head.update(m3=pk.passes,charts=pk.charts,textures=pk.textures,chunks=pk.chunks,
                geometry=pk.write(zlib.compress(pk.geometry.getbuffer(),5)))
    header=json.dumps(head,separators=(',',':'),allow_nan=False).encode()
    binary=struct.pack('<I',len(header))+header+pk.blobs.getvalue()
    report.update(triangles=sum(t[2] for t in pk.chunks)//3,sha256=hashlib.sha256(binary).hexdigest(),
                  bytes=len(binary),minerals=len(head['layout']['minerals']),vents=len(head['layout']['vents']))
    out=(CACHE/'dressed' if dressed else CACHE)/name
    out.mkdir(parents=True,exist_ok=True)
    temp=out/'scene.bin.new'
    temp.write_bytes(binary)
    temp.replace(out/'scene.bin')
    for file,data in [('profile',profile),('audit',report)]:
        (out/(file+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    print(out,report['bytes'],report['triangles'],len(report['aoInterpolatedCells']),flush=True)
    return out

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('name',help='Registered extended terrain profile id')
    parser.add_argument('--dressed',action='store_true')
    parser.add_argument('--observation',action='store_true',help='Try native StartLoc alternatives for preview only')
    opts=parser.parse_args()
    build(opts.name,dressed=opts.dressed,observation=opts.observation)

