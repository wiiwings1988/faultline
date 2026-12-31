"""PLACEHOLDER_SC2. Export the supplied Void CommandUIHarnessRally Stand sequences.

These M3s use two different pipelines. The two particle-only files have no
triangles. In the third, each triangle is rigidly bound to one root joint.
Store the original vertices in joint space and retain the animated material
channels that a plain GLB skeletal export would lose.
"""
import base64
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / '参考'
OUT = ROOT / '.work/sc2-rally'
SOURCE = 'mods/void.sc2mod/'
sys.path.insert(0, str(REF / 'tools'))
import m3_to_glb as m3io

RACES = ('terran','protoss','zerg')


def extract(folder, paths):
    request = folder / 'manifest.txt'
    paths = sorted(set(paths))
    request.write_text('\n'.join(paths)+'\n')
    subprocess.run([m3io.CASC_TOOL,'batch',m3io.CASC_DIR,request,folder],
                   check=True,stdout=subprocess.DEVNULL)
    for name in paths:
        if not (folder/name).is_file():
            raise FileNotFoundError(name)


def sources():
    game = m3io.PLACEHOLDER_DIR / 'raw' / SOURCE / 'base.sc2data/gamedata'
    actors = ET.parse(game/'actordata.xml')
    models = ET.parse(game/'modeldata.xml')
    files = {}
    for race in RACES:
        key = 'CommandUIHarnessRally'+race.title()
        actor = actors.find(f'CActorModel[@id="{key}"]')
        if not any(row.get('Send')=='$Stand PlayForever' for row in actor.findall('On')):
            raise ValueError('Unsupported rally sequence '+key)
        raw = models.find(f'CModel[@id="{key}"]/Model').get('value')
        files[race] = SOURCE+'base.sc2assets/'+raw.lower().replace('\\','/')
    return files


def route(resolver):
    # The current game exposes a single rally order per producer. Resolve
    # slot 0 through Liberty and Void, separately from the destination M3.
    def xml(mod,name):
        return ET.parse(m3io.PLACEHOLDER_DIR/'raw/mods'/(mod+'.sc2mod')/'base.sc2data/gamedata'/(name+'.xml'))
    ui = xml('core','gameuidata')
    colors = {}
    textures = set()
    for mod in ('liberty','void'):
        for ability in xml(mod,'abildata').findall('CAbilRally'):
            slot = ability.find('OrderArray[@index="0"]')
            if slot is None or slot.find('LineTexture') is None:
                continue
            textures.add(resolver.resolve_texture_casc(slot.find('LineTexture').get('value')))
            colors[ability.get('id')] = [int(c) for c in slot.find('Color').get('value').split(',')]
    source, = textures
    return dict(source=source,colors=colors,
                width=float(ui.find('.//WayPointLineWidth').get('value')),
                length=float(ui.find('.//WayPointTileLength').get('value')))


def tracks(model):
    seq = next(i for i,s in enumerate(model.sequences) if s.name=='Stand')
    clip = model.sequences[seq]
    data = {}
    for i in model.sequenceTransformationGroups[seq].stcIndices:
        block = model.sequenceTransformationCollections[i]
        for key,ref in zip(block.animIds,block.animRefs):
            values = {2:block.sd3v,3:block.sd4q,5:block.sdr3}.get(ref>>16)
            if values is not None:
                data[key] = values[ref&65535]

    def channel(ref,convert=float):
        source = data.get(ref.header.animId)
        if source:
            return dict(times=[t-clip.animStartInMS for t in source.frames],
                        values=[convert(v) for v in source.keys])
        return dict(times=[0],values=[convert(ref.initValue)])
    return clip.animEndInMS-clip.animStartInMS,channel


def image(path):
    buf = BytesIO()
    with Image.open(path) as im:
        im.convert('RGBA').save(buf,format='PNG')
    return 'data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode('ascii')


def layers(model,resolver,channel):
    result = []
    for i in range(len(model.materialReferences)):
        material = m3io.resolve_standard_material(model,i)
        diffuse = m3io.layer_first(material,'diffuseLayer')
        emissive = m3io.layer_first(material,'emissiveLayer')
        mask = m3io.layer_first(material,'alphaMaskLayer')
        layer = diffuse if diffuse and diffuse.imagePath else emissive
        if mask and mask.imagePath and (mask.imagePath!=layer.imagePath or mask.colorChannelSetting!=2):
            raise ValueError('Unsupported rally opacity mask')
        result.append(dict(source=resolver.resolve_texture_casc(layer.imagePath),
                           blend=material.blendMode,priority=material.priority,
                           emission=material.emisMult if layer is emissive else 1,
                           gain=channel(layer.brightMult),brightness=channel(layer.brightness)))
    return result


def geometry(model,channel):
    desc = m3io.m3.structures['VertexFormat'+hex(model.vFlags)].getVersion(0)
    verts = desc.createInstances(buffer=model.vertices,count=len(model.vertices)//desc.size)
    parts = []
    for div in model.divisions:
        for batch in div.objects:
            region = div.regions[batch.regionIndex]
            first = region.firstFaceVertexIndexIndex
            indices = div.faces[first:first+region.numberOfFaceVertexIndices]
            groups = {}
            for offset in range(0,len(indices),3):
                tri = [region.firstVertexIndex+i for i in indices[offset:offset+3]]
                joints = {model.boneLookup[region.firstBoneLookupIndex+verts[i].boneLookupIndex0] for i in tri}
                if len(joints)!=1 or any(verts[i].boneWeight0!=255 for i in tri):
                    raise ValueError('Rally triangle needs blended skinning')
                groups.setdefault(joints.pop(),[]).extend(tri)
            for index,faces in groups.items():
                bone = model.bones[index]
                if bone.parent!=-1:
                    raise ValueError('Unexpected rally hierarchy')
                matrix = model.absoluteInverseBoneRestPositions[index].matrix
                inverse = np.array([[getattr(getattr(matrix,col),row) for col in 'xyzw'] for row in 'xyzw'])
                ids = list(dict.fromkeys(faces))
                xyz,uv = [],[]
                for j in ids:
                    v = verts[j]
                    x,y,z,_ = inverse @ [v.position.x,v.position.y,v.position.z,1]
                    xyz.extend([x,z,-y])
                    uv.extend(k*region.uvwMult/32768+region.uvwOffset for k in (v.uv0.x,v.uv0.y))
                parts.append(dict(name=bone.name,layer=batch.materialReferenceIndex,vertices=xyz,uv=uv,
                                  indices=[ids.index(i) for i in faces],
                                  location=channel(bone.location,m3io.convert_vec3_m3_to_gltf),
                                  rotation=channel(bone.rotation,m3io.convert_quat_m3_to_gltf),
                                  scale=channel(bone.scale,m3io.convert_scale_m3_to_gltf)))
    return parts


def particle(model,channel):
    p, = model.particles
    bone = model.bones[p.boneIndex]
    rates = channel(p.emissionRate)['values']
    if p.particleType!=7 or len(set(rates))!=1 or p.emissionAreaType or p.randomizeWithParticleSizes2:
        raise ValueError('Unsupported rally emitter')
    sizes = p.particleSizes1.initValue
    colors = [v.initValue for v in (p.initialColor1,p.middleColor1,p.finalColor1)]
    return dict(location=m3io.convert_vec3_m3_to_gltf(bone.location.initValue),
                layer=p.materialReferenceIndex,rate=rates[0],life=p.lifespan1.initValue,
                speed=p.emissionSpeed1.initValue,sizes=[sizes.x,sizes.y,sizes.z],
                sizeMiddle=p.sizeAnimationMiddle,alphaMiddle=p.alphaAnimationMiddle,
                alpha=[c.alpha/255 for c in colors],limit=p.maxParticles)


def main():
    OUT.mkdir(exist_ok=True,parents=True)
    resolver = m3io.CascAssetResolver()
    files = sources()
    result = {}
    with TemporaryDirectory(dir=OUT) as tmp:
        folder = Path(tmp)
        extract(folder,files.values())
        for race,file in files.items():
            model = m3io.m3.loadModel(str(folder/file))
            duration,channel = tracks(model)
            data = dict(source=file,duration=duration,layers=layers(model,resolver,channel))
            if model.particles:
                data['emitter'] = particle(model,channel)
            if model.vertices:
                data['parts'] = geometry(model,channel)
            result[race] = data
        path = route(resolver)
        extract(folder,[path['source']]+[layer['source'] for data in result.values() for layer in data['layers']])
        path['url'] = image(folder/path['source'])
        for race,data in result.items():
            data['route'] = path
            for layer in data['layers']:
                layer['url'] = image(folder/layer['source'])
            print('PLACEHOLDER_SC2',race,'Stand',data['duration'],'ms',
                  'Star2Part' if 'emitter' in data else [part['name'] for part in data['parts']])
        out = folder/'index.json'
        out.write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
        out.replace(OUT/out.name)


if __name__=='__main__':
    main()
