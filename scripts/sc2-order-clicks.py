"""PLACEHOLDER_SC2. Local one-shot Confirmation rigs and unit selection flash.

These files do not belong to the persistent CommandUI waypoint actors.
The Ground/Air split and attack tint come from Core. Swarm supplies a
ground duration override. Resolve the racial art variants from local CASC.
"""
import json
import math
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET

import numpy as np

rally=runpy.run_path(str(Path(__file__).with_name('sc2-rally.py')))
m3io=rally['m3io']
OUT=rally['ROOT']/'.work/sc2-order-clicks'
VARIANTS={'terran':'_terran','protoss':'_void','zerg':'swarm'}


def xml(mod,table):
    return ET.parse(m3io.PLACEHOLDER_DIR/'raw/mods'/(mod+'.sc2mod')/'base.sc2data/gamedata'/(table+'.xml'))


def settings():
    core=xml('core','actordata')
    ui=xml('core','gameuidata')
    tint=set()
    for mode in ('Ground','Air'):
        key='ConfirmationLocal'+mode
        actor=core.find(f'CActorModel[@id="{key}Attack"]')
        if actor.find('Model').get('value')!=key:
            raise ValueError('Unexpected model for '+key)
        tint.add(actor.find('On[@Terms="ActorCreation"]').get('Send'))
    command,=tint
    if not command.startswith('SetTintColor '):
        raise ValueError(command)
    attack=[int(x) for x in command.split()[1].split(',')]
    duration=xml('swarm','actordata').find('CActorModel[@id="ConfirmationLocalGround"]/On[@Terms="ActorCreation"]')
    action=duration.get('Send').split()
    if action[-1]!='AsDuration':
        raise ValueError('Unknown ConfirmationLocalGround timing')
    flash=core.find('CActorSelection[@id="FlashingSelection"]')
    def num(key):
        return float(flash.find(key).get('value').split(',')[0])
    colors={}
    for name in ('Selected','Ally','Enemy'):
        color=ui.find(f'.//SelectionColors[@index="{name}"]')
        colors[name]=[int(v) for v in color.get('value').split(',')]
    selection=dict(alpha=num('Alpha'),inner=num('InnerWidth'),outer=num('OuterWidth'),
                   speed=num('RotationSpeed'),segments=int(num('SegmentCount')),
                   fraction=num('SegmentPercentSolid'),hold=num('HoldTime'),colors=colors)
    def attributes(actor, names):
        node=core.find(f'CActorSelection[@id="{actor}"]')
        return {key:float(node.find(key).get('value').split(',')[0]) for key in names}
    local=attributes('LocalSelection',['Alpha','OuterWidth','InnerBoundaryFallOffRatio',
                                       'InnerBoundaryRatio','InnerOffsetRatio'])
    hover=attributes('PreSelection',['Alpha','InnerWidth','OuterWidth','RotationSpeed',
                                     'SegmentCount','SegmentPercentSolid'])
    falloff=float(core.find('CActorSelection/FallOff').get('value'))
    return dict(attackTint=attack,groundSeconds=float(action[-2]),selection=selection,
                circles=dict(local=local,hover=hover,falloff=falloff))


def sources(resolver):
    # Only the Swarm pair is named as ConfirmationLocal in the data.
    # Explicitly select the corresponding alternate art by player race.
    catalog=xml('swarm','modeldata')
    result={}
    for mode in ('Ground','Air'):
        common=catalog.find(f'CModel[@id="ConfirmationLocal{mode}"]/Model').get('value').lower().replace('\\','/')
        for race,suffix in VARIANTS.items():
            path=common.replace(mode.lower()+'swarm',mode.lower()+suffix)
            key,=[prefix+'base.sc2assets/'+path for prefix in m3io.MOD_PRIORITY
                  if prefix+'base.sc2assets/'+path in resolver.by_lower_path]
            result[race,mode.lower()]=key
    return result


def integer_track(model,ref,kind):
    # The generic rally sampler handles TRS and float keys. One-shots also
    # carry binary bone visibility and discrete particle burst counts.
    for i in model.sequenceTransformationGroups[0].stcIndices:
        block=model.sequenceTransformationCollections[i]
        for key,loc in zip(block.animIds,block.animRefs):
            if key==ref.header.animId:
                data=getattr(block,kind)[loc&65535]
                return list(zip(data.frames,data.keys))
    return [(0,ref.initValue)]


def bones(model,channel):
    rows=[]
    for i,bone in enumerate(model.bones):
        if bone.parent>=i:
            raise ValueError('Non-topological click skeleton')
        rows.append(dict(name=bone.name,parent=bone.parent,
                         location=channel(bone.location,m3io.convert_vec3_m3_to_gltf),
                         rotation=channel(bone.rotation,m3io.convert_quat_m3_to_gltf),
                         scale=channel(bone.scale,m3io.convert_scale_m3_to_gltf),
                         visible=integer_track(model,bone.ar1,'sdfg')))
    return rows


def geometry(model):
    # Rigid vertices in joint space, batched according to the original
    # material groups. Hierarchical dummy joints remain in the exported rig.
    desc=m3io.m3.structures['VertexFormat'+hex(model.vFlags)].getVersion(0)
    verts=desc.createInstances(buffer=model.vertices,count=len(model.vertices)//desc.size)
    inverse=[np.array([[getattr(getattr(v.matrix,col),row) for col in 'xyzw'] for row in 'xyzw'])
             for v in model.absoluteInverseBoneRestPositions]
    parts=[]
    for div in model.divisions:
        for draw in div.objects:
            reg=div.regions[draw.regionIndex]
            first=reg.firstFaceVertexIndexIndex
            indices=list(div.faces[first:first+reg.numberOfFaceVertexIndices])
            uv_scale=getattr(reg,'uvwMult',16.0)/32768
            offset=getattr(reg,'uvwOffset',0.0)
            xyz,uv,joints=[],[],[]
            for i in range(reg.firstVertexIndex,reg.firstVertexIndex+reg.numberOfVertices):
                v=verts[i]
                if v.boneWeight0!=255:
                    raise ValueError('Blended click vertices unsupported')
                j=model.boneLookup[reg.firstBoneLookupIndex+v.boneLookupIndex0]
                x,y,z,_=inverse[j] @ [v.position.x,v.position.y,v.position.z,1]
                xyz.extend([x,z,-y])
                uv.extend([v.uv0.x*uv_scale+offset,v.uv0.y*uv_scale+offset])
                joints.append(j)
            parts.append(dict(vertices=xyz,uv=uv,joints=joints,indices=indices,layer=draw.materialReferenceIndex))
    return parts


def emissions(model,p,channel):
    if p.particleType!=7 or p.emissionAreaType or p.randomizeWithParticleSizes2 or p.randomizeWithColor2:
        raise ValueError('Unknown confirmation particle')
    # Integrate the linear rate once. Birth times in seconds produce the
    # same rings at any frame rate, without a frame counter or mutable clock.
    rate=channel(p.emissionRate)
    burst=integer_track(model,p.partEmit,'sds6')
    times=[ms/1000 for ms,n in burst for _ in range(n)]
    total=0
    for i in range(1,len(rate['times'])):
        a,b=rate['values'][i-1:i+1]
        start=rate['times'][i-1]/1000
        span=rate['times'][i]/1000-start
        end=total+(a+b)*span/2
        for count in range(math.floor(total)+1,math.floor(end)+1):
            amount=count-total
            t=2*amount/(a+math.sqrt(max(0,a*a+2*(b-a)*amount/span)))
            times.append(start+t)
        total=end
    size=p.particleSizes1.initValue
    opacity=[ref.initValue.alpha/255 for ref in (p.initialColor1,p.middleColor1,p.finalColor1)]
    return dict(layer=p.materialReferenceIndex,bone=p.boneIndex,births=sorted(times),
                life=p.lifespan1.initValue,speed=p.emissionSpeed1.initValue,
                sizes=[size.x,size.y,size.z],middle=p.sizeAnimationMiddle,
                alpha=opacity,alphaMiddle=p.alphaAnimationMiddle)


def layers(model,resolver):
    result=[]
    for i in range(len(model.materialReferences)):
        mat=m3io.resolve_standard_material(model,i)
        diffuse=m3io.layer_first(mat,'diffuseLayer')
        emission=m3io.layer_first(mat,'emissiveLayer')
        mask=m3io.layer_first(mat,'alphaMaskLayer')
        sources=set()
        gain=0
        for layer,k in [(diffuse,1),(emission,mat.emisMult)]:
            if not layer or not layer.imagePath:
                continue
            sources.add(resolver.resolve_texture_casc(layer.imagePath))
            gain+=k*layer.brightMult.initValue*layer.brightness.initValue
        source,=sources
        if mask and mask.imagePath and (mask.colorChannelSetting!=2 or resolver.resolve_texture_casc(mask.imagePath)!=source):
            raise ValueError('Unrecognised confirmation mask')
        result.append(dict(source=source,gain=gain,priority=mat.priority,blend=mat.blendMode))
    return result


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    resolver=m3io.CascAssetResolver()
    files=sources(resolver)
    config=settings()
    result={race:{**config,'textures':[]} for race in VARIANTS}
    with TemporaryDirectory(dir=OUT) as tmp:
        folder=Path(tmp)
        rally['extract'](folder,files.values())
        pages=set()
        for (race,mode),file in files.items():
            model=m3io.m3.loadModel(str(folder/file))
            duration,channel=rally['tracks'](model)
            if len(model.sequences)!=1 or model.sequences[0].name!='Stand' or model.sequences[0].animStartInMS:
                raise ValueError('Unexpected confirmation sequence '+file)
            item=dict(source=file,duration=duration,bones=bones(model,channel),
                      parts=geometry(model),layers=layers(model,resolver))
            if model.particles:
                p,=model.particles
                item['pulse']=emissions(model,p,channel)
            pages.update(rec['source'] for rec in item['layers'])
            result[race][mode]=item
        rally['extract'](folder,pages)
        for data in result.values():
            seen={}
            for mode in ('ground','air'):
                for layer in data[mode]['layers']:
                    source=layer['source']
                    if source not in seen:
                        seen[source]=len(data['textures'])
                        data['textures'].append(rally['image'](folder/source))
                    layer['texture']=seen[source]
        output=folder/'index.json'
        output.write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
        output.replace(OUT/'index.json')
    print(f'PLACEHOLDER_SC2 · {len(files)} click rigs, {len(pages)} textures, '
          f'{(OUT/"index.json").stat().st_size/1048576:.2f} MiB')


if __name__=='__main__':
    main()
