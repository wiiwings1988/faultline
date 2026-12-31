"""PLACEHOLDER_SC2. Supplement the existing SC2 spell skin with the dedicated
3.1.4 projection textures and the expansion's RadarIcon2 range marker."""
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('cast', Path(__file__).with_name('scx-cast-art.py'))
cast = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cast)
sys.path.insert(0, str(cast.REF/'tools'))
import m3_to_glb as m3io
OUT = cast.ROOT / '.work/sc2-ability-guide'
# Each special targeting splat is named after its CActorSplat. The later
# expansion replaces PsiStorm's original ProtossCursor1 projection.
MODELS = {
    'terran': ('liberty', 'TerranAOECursorSplat'),
    'zerg': ('void', 'ZergAOECursorSplat'),
    'protoss': ('void', 'ProtossAOECursorSplat'),
    'scScan': ('liberty', 'ScannerSweepCursorSplat'),
    'scLiberator': ('void', 'LiberatorAGTargetCursorSplat'),
    'scStorm': ('void', 'PsiStormCursorSplat'),
}


def read_sources(folder):
    sources = {}
    for key, (mod, name) in MODELS.items():
        element = cast.xml(mod, 'modeldata').find(f"CModel[@id='{name}']/Model")
        sources[key] = element.get('value').replace('\\', '/').lower()
    range_actor = cast.xml('swarm', 'actordata').find("CActorRange[@id='EMPRange']")
    icon = range_actor.find('Icon').get('value').replace('\\', '/').lower()
    paths = {}
    for row in (cast.SC2/'data/casc_all_files.txt').read_text().splitlines():
        if '[unavailable]' in row or '.sc2assets/assets/' not in row:
            continue
        file = row.split(None, 1)[1]
        if re.match(r'mods/(core|liberty|swarm|void)\.sc2mod/', file):
            paths[file.split('.sc2assets/')[-1].lower()] = file

    def extract(names):
        manifest = folder/'paths.txt'
        manifest.write_text('\n'.join(sorted(paths[n] for n in names)) + '\n')
        subprocess.run([cast.REF/'tools/casc_tool', 'batch', cast.REF/'sc2-casc', manifest, folder],
                       check=True, stdout=subprocess.DEVNULL)
        return {n: folder/paths[n] for n in names}

    files = extract(sources.values())
    references = {
        key: {p.decode().replace('\\', '/') for p in re.findall(
            rb'assets[\\/]textures[\\/][a-z0-9_ -]+\.dds', files[path].read_bytes().lower())}
        for key, path in sources.items()
    }
    pages = {Path(p).stem: Image.open(file).convert('RGBA')
             for p, file in extract({icon}.union(*references.values())).items()}
    rigs = {key: m3io.m3.loadModel(str(files[path])) for key, path in sources.items()}
    return pages, pages[Path(icon).stem], rigs


def active_clocks(model):
    # The Protoss actor's GlobalLoopMacro plays GLstand alongside Stand.
    # ComSat's GLstand has no such actor binding and is not concurrent.
    channels = {}
    for i, seq in enumerate(model.sequences):
        if seq.name not in ('Birth', 'Stand', 'GLstand'):
            continue
        for j in model.sequenceTransformationGroups[i].stcIndices:
            block = model.sequenceTransformationCollections[j]
            if seq.name == 'GLstand' and not block.runsConcurrent:
                continue
            for key, ref in zip(block.animIds, block.animRefs):
                data = {1: block.sd2v, 2: block.sd3v, 5: block.sdr3}.get(ref >> 16)
                if data is not None:
                    channels[key] = seq, data[ref & 65535]

    def channel(ref, component=None):
        def scalar(x):
            return round(float(getattr(x, component) if component else x), 7)
        if ref.header.animId not in channels:
            return scalar(ref.initValue)
        seq, source = channels[ref.header.animId]
        frames = [[t - seq.animStartInMS, scalar(x)] for t, x in zip(source.frames, source.keys)]
        if not frames:
            return scalar(ref.initValue)
        if all(v == frames[0][1] for _, v in frames):
            return frames[0][1]
        return dict(ms=seq.animEndInMS - seq.animStartInMS, keys=frames,
                    step=not ref.header.interpolationType)
    return channel


def projection_motion(pages, rigs, keys):
    textures, decals = {}, {}
    for name, source in keys.items():
        model = rigs[source]
        sample = active_clocks(model)

        def layer_info(layer, as_mask=False):
            stem = Path(layer.imagePath.replace(chr(92), '/')).stem.lower()
            channel = layer.colorChannelSetting
            key = stem + ('_mask' if as_mask else '')
            if key not in textures:
                image = pages[stem]
                if channel in (2, 3):
                    single = image.getchannel('A' if channel == 2 else 'R')
                    if as_mask:
                        image = single
                    else:
                        # Liberator crosshair intensity is stored in A.
                        image = Image.merge('RGBA', (single, single, single, single))
                if not as_mask:
                    image = cast.projected(cast.rgb(image, image.size))
                textures[key] = cast.png(image)
            return dict(image=key, wrap=layer.flags & 12, angle=sample(layer.uvAngle, 'z'),
                        sx=sample(layer.uvTiling, 'x'), sy=sample(layer.uvTiling, 'y'),
                        tx=sample(layer.uvOffset, 'x'), ty=sample(layer.uvOffset, 'y'),
                        gain=sample(layer.brightMult), brightness=sample(layer.brightness))

        indices = []
        for projector in model.projections:
            ref = model.materialReferences[projector.materialReferenceIndex]
            if ref.materialType == 3:
                indices.extend(part.materialReferenceIndex for part in model.compositeMaterials[ref.materialIndex].sections)
            else:
                indices.append(projector.materialReferenceIndex)
        layers = []
        for index in indices:
            material = m3io.resolve_standard_material(model, index)
            alpha = m3io.layer_first(material, 'alphaMaskLayer')
            diffuse = m3io.layer_first(material, 'diffuseLayer')
            for slot in ('diffuseLayer', 'emissiveLayer', 'emissive2Layer'):
                layer = m3io.layer_first(material, slot)
                if not layer or not layer.imagePath:
                    continue
                entry = layer_info(layer)
                # A diffuse decal's mask gates the base, independent of the
                # separate emissive crosshair. Flash-only sections mask glow.
                if alpha and alpha.imagePath and (slot == 'diffuseLayer' or not diffuse or not diffuse.imagePath):
                    entry['mask'] = layer_info(alpha, True)
                if slot != 'diffuseLayer':
                    entry['emission'] = material.emisMult
                layers.append(entry)
        decals[name] = layers
    return dict(textures=textures, decals=decals)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=OUT) as tmp:
        folder = Path(tmp)
        pages, icon, rigs = read_sources(folder)
        def layer(name):
            return cast.rgb(pages[name])

        # Keep the model-specific inner scanner ring, placement crosshairs
        # and small Storm rune. Combine black-backed emissions, not DDS alpha.
        scanner = cast.projected(layer('targetterranringoutter1') + layer('targetterranringinner3') +
                                 layer('targetterranring1') + layer('targetterranarrows1'))
        liberator = cast.projected(layer('terrangroundtargetaoeui4_crosshairs') +
                                   layer('terrangroundtargetaoeui4_rings1tc2red') +
                                   layer('terrangroundtargetaoeui4_rings1tc2') * .4)
        mask = np.asarray(pages['targetingcursorprotossex2'].getchannel('A'), dtype=np.float32)[:, :, None]/255
        storm = cast.projected(layer('targetingcursorprotossex2_small') +
                               layer('targetingcursorprotossex2_float1') +
                               layer('aoe_splatterran2_teal') * .8 + layer('genericglowfaded_small_ring') * mask)

        common = dict(scRadar=cast.png(cast.range_map(icon, False)), scRadarHover=cast.png(cast.range_map(icon, True)))
        for race in cast.RACES:
            maps = common.copy()
            # Radius of the outer lit rim on each 512px projection.
            radii = dict(scRadar=232, scRadarHover=232)
            if race == 'terran':
                maps.update(scScan=cast.png(scanner), scLiberator=cast.png(liberator))
                radii.update(scScan=208, scLiberator=227)
            elif race == 'protoss':
                maps.update(scStorm=cast.png(storm))
                radii.update(scStorm=214)
            pack = dict(maps=maps, calibration={k: [256, 256, r] for k, r in radii.items()})
            keys = {'area': race}
            keys.update({k: k for k in maps if k in rigs})
            pack['sc2Motion'] = projection_motion(pages, rigs, keys)
            output = folder/(race + '.json')
            output.write_text(json.dumps(pack, separators=(',', ':')))
            output.replace(OUT/output.name)
            print('PLACEHOLDER_SC2', race, *maps)


if __name__ == '__main__':
    main()
