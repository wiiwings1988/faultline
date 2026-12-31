"""PLACEHOLDER_SC2. Local-only M3 building ground projections.

Each DDS channel is an independent texture, never an RGB colour assembled
from neighbouring buildings. Crop neither the original quadrilateral nor
the host's contact silhouette. Only the outer texels fade at the UV seam.
"""
import base64
from io import BytesIO
import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.work/sc2-building-splats'
ORIGINAL = runpy.run_path(str(ROOT / 'tools/sc2/build_building_splats.py'))
LIB = runpy.run_path(str(ROOT / 'scripts/sc2-rally.py'))
m3io = LIB['m3io']
KIND_MAP = ORIGINAL['KIND_TO_SPLAT']
SOURCE = 'mods/liberty.sc2mod/base.sc2assets/'
GAME = ROOT / '参考/sc2-placeholder/raw/mods'
SCALE = 32
SIZE = 256
SLOTS = 16
ALTARS = {
    'scx_officer_corps': 'terran', 'scx_memory_spire': 'protoss', 'scx_brood_cradle': 'zerg',
}


def xml(mod, name):
    return ET.parse(GAME / (mod+'.sc2mod') / 'base.sc2data/gamedata' / (name+'.xml'))


def catalog():
    models = xml('liberty', 'modeldata')
    actors = xml('liberty', 'actordata')
    # Use the existing artist mapping for the 29 models, then check against
    # the actual ModelData definitions, including the shared CommandCenter.
    files = dict(ORIGINAL['OFFICIAL_SPLAT_M3'])
    known = {}
    for row in models.findall('CModel[@parent="Splat"]'):
        path = row.find('Model')
        if path is not None:
            known[row.get('id')] = SOURCE + path.get('value').lower().replace('\\', '/')
    files['vespene_geyser'] = known['VespeneGeyserSplat']
    if not set(files.values()) <= set(known.values()):
        raise ValueError('Splat model not found in Liberty ModelData')
    for name in ('OrbitalCommandSplat', 'PlanetaryFortressSplat'):
        assert known[name] == files['command_center']
    base = xml('core', 'actordata').find('CActorSplat[@id="BurrowedSplatBase"]')
    common = base.find('Model').get('value')
    count = int(models.find(f'CModel[@id="{common}"]/VariationCount').get('value'))
    for i in range(count):
        files[f'burrow{i}'] = known[common][:-3] + f'_{i:02d}.m3'
    crawlers = {}
    for key in ('spine_crawler', 'spore_crawler'):
        name = key.replace('_', ' ').title().replace(' ', '') + 'Splat'
        actor = actors.find(f'CActorSplat[@id="{name}"][@parent="BurrowedSplatBase"]')
        factor = actor.find('AutoScaleFactor')
        if factor is None:
            factor = base.find('AutoScaleFactor')
        crawlers[key] = float(factor.get('value'))
    return files, crawlers


def image_url(sheet):
    output = BytesIO()
    sheet.save(output, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(output.getvalue()).decode('ascii')


def mesh_mask(key, stem, altar=False):
    directory = ROOT / 'assets/placeholder-sc2/crosscraft' if altar else ORIGINAL['MODEL_DIR']
    path = directory / (stem+'.glb')
    if not path.is_file():
        raise FileNotFoundError(path)
    sil, width, depth = ORIGINAL['_rasterize_glb_ground_silhouette'](path, SIZE, key)
    # Do not use the old generator's circular emergency fallback.
    if np.count_nonzero(sil == 1) < 32:
        raise ValueError('No ground triangles for ' + key)
    return sil, width, depth


def soot(key, stem, race, tendrils, altar=False):
    sil, width, depth = mesh_mask(key, stem, altar)
    # Preserve individual feet and holes. A narrow transition on both sides
    # of the outline replaces the old filled silhouette and the two halos.
    near = ORIGINAL['_blur_mask'](sil, 2.0)
    inside = Image.fromarray((sil*255).astype('uint8')).filter(ImageFilter.MinFilter(9))
    outer = ORIGINAL['_blur_mask'](sil, 5.5)
    rim = np.clip(outer - ORIGINAL['_blur_mask'](np.asarray(inside)/255, 2.2), 0, 1)
    alpha = .40 * rim + .05 * near
    colour = {'zerg': (63, 34, 53), 'terran': (53, 47, 42), 'protoss': (45, 56, 69)}[race]
    if race == 'zerg':
        alpha *= .78 + .44 * tendrils
    sprite = Image.new('RGBA', (SIZE, SIZE), colour)
    sprite.putalpha(Image.fromarray(np.rint(255*alpha).astype('uint8')))
    return sprite, dict(w=round(width*SCALE, 2), d=round(depth*SCALE, 2), strength=.48, model=stem)


def projection(name, model, read):
    pr, = model.projections
    mat = m3io.resolve_standard_material(model, pr.materialReferenceIndex)
    layer = mat.alphaMaskLayer[0]
    mask = read(layer)
    opacity = ORIGINAL['_read_channel'](np.asarray(mask), layer.colorChannelSetting)
    alpha = Image.fromarray(opacity).resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    diffuse = mat.diffuseLayer[0]
    if diffuse.imagePath:
        sprite = read(diffuse).convert('RGB').resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    else:
        c = diffuse.color.initValue
        sprite = Image.new('RGB', (SIZE, SIZE), (c.red, c.green, c.blue))
    additive = mat.blendMode == 3
    if additive:
        # Pylon is an alpha-add blue emission ring. Its emissive intensity
        # and coverage come from Pylon_Emissive.A. Never imprint the hull.
        emission = mat.emissiveLayer[0]
        assert name == 'pylon' and emission.imagePath == layer.imagePath
        assert emission.colorChannelSetting == layer.colorChannelSetting == 2
        rgb = np.asarray(sprite).astype(float)/255
        linear = np.where(rgb < .04045, rgb/12.92, ((rgb+.055)/1.055)**2.4)
        linear = np.clip(linear + np.asarray(alpha)[:, :, None]/255 * mat.emisMult, 0, 1)
        sprite = Image.fromarray(np.rint((1.055*linear**(1/2.4)-.055).clip(0, 1)*255).astype('uint8'))
    else:
        assert mat.blendMode == 1
    sprite.putalpha(alpha)
    width = pr.boxRightXOffset.initValue - pr.boxLeftXOffset.initValue
    depth = pr.boxBackYOffset.initValue - pr.boxFrontYOffset.initValue
    # The field GLBs are raw M3 coordinates x32. Where SC2 applies identical
    # model and splat scales, applying the scale a second time would shrink
    # only the ground contact. The pylon has an unscaled splat and 0.85 body.
    scale = SCALE / .85 if name == 'pylon' else SCALE
    return sprite, dict(w=round(width*scale, 2), d=round(depth*scale, 2),
                        strength=.82 if additive else .42 if name == 'vespene_geyser' else .34,
                        additive=additive, channel=layer.colorChannelSetting, texture=Path(layer.imagePath).name)


def pack(sprites, kinds):
    entries, pages = {}, []
    # 4px soft border per tile, plus half a texel of UV inset. Three's
    # default TextureLoader flips V. Each host keeps its original facing.
    fade = ORIGINAL['_border_fade_mask'](SIZE, .017)
    for start in range(0, len(sprites), SLOTS):
        group = list(sprites.items())[start:start+SLOTS]
        rows = (len(group)+3)//4
        sheet = Image.new('RGBA', (SIZE*4, SIZE*rows))
        for i, (key, (image, entry)) in enumerate(group):
            x, y = i%4 * SIZE, i//4 * SIZE
            pixels = np.array(image)
            pixels[:, :, 3] = np.rint(pixels[:, :, 3] * fade)
            sheet.paste(Image.fromarray(pixels), (x, y))
            rect = [(x+.5)/sheet.width, 1-(y+SIZE-.5)/sheet.height,
                    (SIZE-1)/sheet.width, (SIZE-1)/sheet.height]
            entries[key] = dict(**entry, page=len(pages), rect=rect)
        pages.append(image_url(sheet))
    return dict(entries=entries, pages=pages, kinds=kinds)


def export(folder):
    resolver = m3io.CascAssetResolver()
    files, crawlers = catalog()
    LIB['extract'](folder, files.values())
    models = {k: m3io.m3.loadModel(str(folder/v)) for k, v in files.items()}
    textures = set()
    goo = resolver.resolve_texture_casc('Goosplat_2brown.dds')
    for m in models.values():
        mat = m3io.resolve_standard_material(m, m.projections[0].materialReferenceIndex)
        for layer in (mat.diffuseLayer[0], mat.alphaMaskLayer[0]):
            if layer.imagePath:
                textures.add(resolver.resolve_texture_casc(layer.imagePath))
    LIB['extract'](folder, textures | {goo})

    def read(layer):
        return Image.open(folder / resolver.resolve_texture_casc(layer.imagePath)).convert('RGBA')

    tendrils = Image.open(folder / goo).convert('RGBA').getchannel('A').resize((SIZE, SIZE))
    tendrils = np.asarray(tendrils, dtype=float)/255
    sprites = {k: projection(k, model, read) for k, model in models.items()}
    kinds = {}
    for kind, (key, stem, race) in KIND_MAP.items():
        if kind in ('sc2_auto_turret', 'sc2_greater_spire'):
            # A deployable auto turret has no MissileTurret splat binding.
            # The GreaterSpireEx1 base is available as its own GLB.
            key = stem = kind[4:]
        if key in crawlers:
            _, w, d = mesh_mask(key, stem)
            # AutoScaleFactor is relative to the host. Use its actual base
            # in field coordinates since these GLBs carry no XML scale.
            kinds[kind] = dict(variants=[k for k in sprites if k.startswith('burrow')],
                               span=round(max(w, d)*crawlers[key]*SCALE, 2))
        else:
            if key not in sprites:
                sprites[key] = soot(key, stem, race, tendrils)
            kinds[kind] = key
    for key, race in ALTARS.items():
        sprites[key] = soot(key, key, race, tendrils, True)
        kinds[key] = key
    return pack(sprites, kinds)


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=OUT) as tmp:
        data = export(Path(tmp))
        out = Path(tmp)/'index.json'
        out.write_text(json.dumps(data, separators=(',', ':'), allow_nan=False))
        print('PLACEHOLDER_SC2 projections:', len(data['kinds']), 'kinds,',
              len(data['entries']), 'tiles,', len(data['pages']), 'pages,', out.stat().st_size, 'bytes')
        out.replace(OUT/'index.json')


if __name__ == '__main__':
    main()
