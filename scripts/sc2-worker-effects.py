"""PLACEHOLDER_SC2. Read the local SC2 worker, construction and cargo M3s.

The regular GLB exporter retains the emitter joints and animations but not
the M3 particle systems. Keep the source rates, burst keys and original
sprite sheets for the matching sequences. Cargo Death is a separate actor.
"""
import base64
from io import BytesIO
import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

from PIL import Image

helpers = runpy.run_path(str(Path(__file__).with_name('sc2-rally.py')))
m3io = helpers['m3io']
OUT = helpers['ROOT'] / '.work/sc2-worker-effects'
BASE = 'mods/liberty.sc2mod/base.sc2assets/assets/'
FILES = {
    'scv': 'units/terran/scv', 'mule': 'units/terran/mule', 'drone': 'units/zerg/drone',
    'gascube': 'buildings/resources/gascube',
    'terran_build': 'buildings/terran/terranbuild',
    'protoss_build': 'buildings/protoss/protossbuild',
    'zerg_build': 'buildings/zerg/zergbuild',
    'command_center': 'buildings/terran/commandcenter',
    'gateway': 'buildings/protoss/gateway', 'hatchery': 'buildings/zerg/hatchery',
}


def sources():
    files = {key: BASE + path + '/' + Path(path).name + '.m3' for key, path in FILES.items()}
    source = 'mods/void.sc2mod/'
    game = m3io.PLACEHOLDER_DIR / 'raw' / source / 'base.sc2data/gamedata'
    actors, models = (ET.parse(game / (name + '.xml')) for name in ('actordata', 'modeldata'))
    for resource in ('mineral', 'gas'):
        key = ('CarryMineralFieldMinerals' if resource == 'mineral' else 'CarryHarvestableVespeneGeyserGas')
        for suffix in ([''] if resource == 'mineral' else ['Terran', 'Zerg', 'Protoss']):
            actor = actors.find(f'CActorModel[@id="{key}{suffix}Death"]')
            ops = actor.find('HostSiteOps')
            behavior = key + (suffix if suffix != 'Terran' else '')
            assert actor.find(f'On[@Terms="Behavior.{behavior}.Off"][@Send="Create"]') is not None
            assert ops.get('Ops') == 'SOpAttachHardPoint' and ops.get('HoldPosition') == ops.get('HoldRotation') == '1'
            assert actor.find('Model') is None or actor.find('Model').get('value') == key + 'Death'
        raw = models.find(f'CModel[@id="{key}Death"]/Model').get('value')
        files[resource] = source + 'base.sc2assets/' + raw.lower().replace('\\', '/')
    return files


def tracks(model, index):
    clip = model.sequences[index]
    data = {}
    for i in model.sequenceTransformationGroups[index].stcIndices:
        c = model.sequenceTransformationCollections[i]
        for key, ref in zip(c.animIds, c.animRefs):
            array = {2: c.sd3v, 3: c.sd4q, 5: c.sdr3, 7: c.sds6}.get(ref >> 16)
            if array is not None:
                data[key] = array[ref & 65535]

    def sample(ref, convert=float):
        src = data.get(ref.header.animId)
        if not src:
            return dict(times=[0], values=[convert(ref.initValue)])
        return dict(times=[t - clip.animStartInMS for t in src.frames],
                    values=[convert(v) for v in src.keys])
    return sample


def vec(v):
    return [v.x, v.y, v.z]


def rgba(v):
    return [v.red / 255, v.green / 255, v.blue / 255, v.alpha / 255]


def emitter(model, p, texture):
    def pair(name, bit):
        a = getattr(p, name + '1').initValue
        randomized = getattr(p, 'randomizeWith' + name[0].upper() + name[1:] + '2',
                             getattr(p, 'additionalFlags', 0) & bit)
        return [a, getattr(p, name + '2').initValue if randomized else a]

    material = m3io.resolve_standard_material(model, p.materialReferenceIndex)
    cols, rows = max(1, p.numberOfColumns), max(1, p.numberOfRows)
    bone = model.bones[p.boneIndex]
    return dict(
        joint=bone.name, texture=texture(material, cols, rows),
        blend=material.blendMode, type=p.particleType, ratio=p.lengthWidthRatio,
        speed=pair('emissionSpeed', 1), life=pair('lifespan', 2), gravity=p.zAcceleration,
        spread=[p.emissionSpreadX.initValue, p.emissionSpreadY.initValue], direction=p.emissionType,
        area=p.emissionAreaType, radius=p.emissionAreaRadius.initValue, box=vec(p.emissionAreaSize.initValue),
        sizes=[vec(p.particleSizes1.initValue), vec(
            (p.particleSizes2 if p.randomizeWithParticleSizes2 else p.particleSizes1).initValue)],
        colors=[rgba(v.initValue) for v in (p.initialColor1, p.middleColor1, p.finalColor1)],
        middle=[p.sizeAnimationMiddle, p.colorAnimationMiddle, p.alphaAnimationMiddle],
        frames=[p.phase1StartImageIndex, p.phase1EndImageIndex, p.phase2StartImageIndex,
                p.phase2EndImageIndex, p.relativePhase1Length], randomStart=bool(p.flags & 0x10000),
        offset=m3io.convert_vec3_m3_to_gltf(bone.location.initValue), limit=p.maxParticles)


def include(key, name):
    if key in ('mineral', 'gas'):
        return name == 'Death'
    if key in ('scv', 'mule', 'drone'):
        return 'Work' in name
    if key == 'gascube':
        return name == 'Stand'
    if key.endswith('_build'):
        return 'Birth' in name or 'Build' in name
    return 'Morph' in name


def export_model(key, model, texture):
    emitters, clips, mapping = [], {}, {}
    result = dict(emitters=emitters, clips=clips)
    for i, clip in enumerate(model.sequences):
        if not include(key, clip.name):
            continue
        sample = tracks(model, i)
        duration = clip.animEndInMS - clip.animStartInMS
        if key == 'mineral':
            crystal, = helpers['geometry'](model, sample)
            material = m3io.resolve_standard_material(model, crystal['layer'])
            crystal['texture'] = texture(material, 1, 1)
            crystal['midtone'] = sample(material.alphaMaskLayer[0].midtoneOffset)
            crystal['light'] = sample(model.lights[0].lightIntensity)
            result['crystal'] = crystal
        events = []
        for pi, p in enumerate(model.particles):
            bone = model.bones[p.boneIndex].name
            # Leave thrusters, the existing warp arcs and view-dependent refraction to their own renderers.
            if key in ('mule', 'scv') and bone not in ('Star2Part01glows', 'Star2Part02sparks'):
                continue
            if key == 'protoss_build' and bone in (
                    'Star2Part01lightningzaps', 'Star2Part01troncubesin', 'Star2Part03warpDisp01birth'):
                continue
            rate = sample(p.emissionRate)
            burst = sample(p.partEmit)
            keys = [[t, n] for t, n in zip(burst['times'], burst['values']) if 0 <= t < duration and n > 0]
            if not keys and max(rate['values']) < .001:
                continue
            if pi not in mapping:
                mapping[pi] = len(emitters)
                emitters.append(emitter(model, p, texture))
            events.append(dict(emitter=mapping[pi], rate=rate, bursts=keys))
        if events:
            clips[clip.name] = dict(duration=duration, events=events)
    if not clips:
        raise ValueError('Missing emitter tracks for ' + key)
    return result


def atlas(folder, layers):
    sources = {path for entry in layers for path in entry[:2] if path}
    helpers['extract'](folder, sources)
    size = 1024
    sheet = Image.new('RGBA', (size, size))
    rects = [None] * len(layers)
    x = y = row = 0
    for index in sorted(range(len(layers)), key=lambda i: -layers[i][4]):
        image, mask, channel, cols, rows = layers[index]
        sprite = Image.open(folder / image).convert('RGBA')
        if mask:
            alpha = Image.open(folder / mask).convert('RGBA')
            coverage = alpha.getchannel('A') if channel == 2 else alpha.convert('L')
            sprite.putalpha(coverage.resize(sprite.size, Image.Resampling.LANCZOS))
        else:
            sprite.putalpha(255)
        w, h = min(128, 384 // cols, sprite.width // cols) * cols, min(128, 384 // rows, sprite.height // rows) * rows
        sprite = sprite.resize((w, h), Image.Resampling.LANCZOS)
        if x + w > size:
            x, y, row = 0, y + row, 0
        if y + h > size:
            raise ValueError('Worker atlas too large')
        sheet.paste(sprite, (x, y))
        rects[index] = dict(x=x, y=y, w=w, h=h, cols=cols, rows=rows, source=image, mask=mask)
        x += w
        row = max(row, h)
    buf = BytesIO()
    sheet.save(buf, format='PNG')
    return dict(url='data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('ascii'),
                size=size, rects=rects)


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    resolver = m3io.CascAssetResolver()
    files = sources()
    layers = []

    def texture(material, cols, rows):
        diffuse = m3io.layer_first(material, 'diffuseLayer')
        emissive = m3io.layer_first(material, 'emissiveLayer')
        mask = m3io.layer_first(material, 'alphaMaskLayer')
        layer = diffuse if diffuse and diffuse.imagePath else emissive
        entry = (resolver.resolve_texture_casc(layer.imagePath),
                 resolver.resolve_texture_casc(mask.imagePath) if mask and mask.imagePath else None,
                 mask.colorChannelSetting if mask else 0, cols, rows)
        if entry not in layers:
            layers.append(entry)
        return layers.index(entry)

    with TemporaryDirectory(dir=OUT) as tmp:
        folder = Path(tmp)
        helpers['extract'](folder, files.values())
        data = {}
        for key, path in files.items():
            model = m3io.m3.loadModel(str(folder / path))
            data[key] = dict(source=path, **export_model(key, model, texture))
        data['atlas'] = atlas(folder, layers)
        out = folder / 'index.json'
        out.write_text(json.dumps(data, separators=(',', ':'), allow_nan=False))
        print('PLACEHOLDER_SC2 work', len(files), 'models', len(layers), 'sprites', out.stat().st_size, 'bytes')
        out.replace(OUT / 'index.json')


if __name__ == '__main__':
    main()
