"""PLACEHOLDER_SC2. Resolve the queued-order lines and persistent Stand markers.

The model on the command UI actor is selected by display type and player
race. This is independent of both the order colour and the one-shot click.
"""
import base64
from io import BytesIO
import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET

from PIL import Image

rally = runpy.run_path(str(Path(__file__).with_name('sc2-rally.py')))
m3io = rally['m3io']
OUT = rally['ROOT']/'.work/sc2-order-waypoints'


def table(mod, name):
    return ET.parse(m3io.PLACEHOLDER_DIR/'raw/mods'/(mod+'.sc2mod')/'base.sc2data/gamedata'/(name+'.xml'))


def routes(resolver):
    ui = table('core','gameuidata')
    abilities = table('void','abildata')
    moves = table('core','abildata').find('CAbilMove[@default="1"]')
    if moves.find('CmdButtonArray[@index="Patrol"]') is None:
        raise ValueError('Move does not expose patrol')
    order = {
        'move':abilities.find('CAbilMove[@id="move"]/OrderArray[@index="0"]'),
        'patrol':abilities.find('CAbilMove[@id="move"]/OrderArray[@index="1"]'),
        'attack':abilities.find('CAbilAttack[@id="attack"]/OrderArray[@index="0"]'),
    }
    texture, = {row.find('LineTexture').get('value') for row in order.values()}
    displays = {key:row.find('DisplayType').get('value').lower() for key,row in order.items()}
    colors = {key:[int(v) for v in row.find('Color').get('value').split(',')] for key,row in order.items()}

    def setting(name):
        return float(ui.find('.//WayPoint'+name).get('value'))

    # These use the minimap's own coordinate system, not SC2 world units.
    minimap={key:float(ui.find(f'.//DefaultPath{tag}[@index="Minimap"]').get('value'))
             for key,tag in (('width','LineWidth'),('length','TileLength'))}
    return dict(source=resolver.resolve_texture_casc(texture), colors=colors, displays=displays,
                width=setting('LineWidth'), length=setting('TileLength'),
                multiUnitFadePoint=setting('MultiUnitFadePoint'),multiUnitFadeAlpha=setting('MultiUnitFadeAlpha'),
                minimap=minimap)


def sources(resolver, types):
    actors = table('void','actordata')
    models = table('void','modeldata')
    paths = {}
    for race in rally['RACES']:
        for display in sorted(set(types)):
            key = 'CommandUIHarness'+display.title()+race.title()
            actor = actors.find(f'CActorModel[@id="{key}"]')
            commands = {row.get('Terms'):row.get('Send') for row in actor.findall('On')}
            trigger = f'CommandUI.*.Birth; OrderDisplayType {display.title()}; ValidatePlayer PlayerIs{race.title()}'
            if commands.get(trigger)!='Create' or commands.get('ActorCreation')!='$Stand PlayForever':
                raise ValueError('Unsupported command UI sequence '+key)
            reference = models.find(f'CModel[@id="{key}"]/Model').get('value').lower().replace('\\','/')
            # Void names the three actors, but two models come from Swarm.
            source, = [resolver.by_lower_path[prefix+'base.sc2assets/'+reference]
                       for prefix in m3io.MOD_PRIORITY if prefix+'base.sc2assets/'+reference in resolver.by_lower_path]
            paths[race,display] = source
    return paths


def channels(model,resolver,channel):
    layers=[]
    for i in range(len(model.materialReferences)):
        mat=m3io.resolve_standard_material(model,i)
        diffuse=m3io.layer_first(mat,'diffuseLayer')
        emission=m3io.layer_first(mat,'emissiveLayer')
        mask=m3io.layer_first(mat,'alphaMaskLayer')
        base=bool(diffuse and diffuse.imagePath)
        if not emission or not emission.imagePath or (base and diffuse.imagePath!=emission.imagePath):
            raise ValueError('Unexpected emitter colour channels')
        layer=dict(source=resolver.resolve_texture_casc(emission.imagePath),
                   blend=mat.blendMode,priority=mat.priority,emission=mat.emisMult,
                   gain=channel(emission.brightMult),brightness=channel(emission.brightness))
        if base:
            layer.update(diffuseGain=channel(diffuse.brightMult),diffuseBrightness=channel(diffuse.brightness))
        if mask and mask.imagePath:
            if mask.colorChannelSetting!=2:
                raise ValueError('Expected opacity from the mask alpha channel')
            layer['mask']=resolver.resolve_texture_casc(mask.imagePath)
        layers.append(layer)
    return layers


def surface(folder,layer):
    with Image.open(folder/layer['source']) as image:
        rgba=image.convert('RGBA')
    # Attack_Terran uses Con_Red_Terran for colour and Con_Terran for alpha.
    if layer.get('mask'):
        with Image.open(folder/layer['mask']) as mask:
            rgba.putalpha(mask.convert('RGBA').getchannel('A'))
    elif layer['blend']==2:
        # One + One additive RGB, implemented via the stage's SrcAlpha + One.
        rgba.putalpha(255)
    buf=BytesIO()
    rgba.save(buf,format='PNG')
    return 'data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode('ascii')


def main():
    OUT.mkdir(exist_ok=True,parents=True)
    resolver=m3io.CascAssetResolver()
    route=routes(resolver)
    files=sources(resolver,route['displays'].values())
    result={race:{'route':route} for race in rally['RACES']}
    with TemporaryDirectory(dir=OUT) as tmp:
        folder=Path(tmp)
        rally['extract'](folder,files.values())
        textures={route['source']}
        for (race,display),source in files.items():
            model=m3io.m3.loadModel(str(folder/source))
            duration,channel=rally['tracks'](model)
            if model.particles or not model.vertices:
                raise ValueError('Expected rigid waypoint meshes')
            for div in model.divisions:
                for region in div.regions:
                    # Pre-v5 REGN has an implicit 1/2048 UV conversion.
                    if not hasattr(region,'uvwMult'):
                        region.uvwMult=16.0
                        region.uvwOffset=0.0
            layers=channels(model,resolver,channel)
            for layer in layers:
                textures.add(layer['source'])
                if layer.get('mask'):
                    textures.add(layer['mask'])
            result[race][display]=dict(source=source, duration=duration, layers=layers,
                                       parts=rally['geometry'](model,channel))
        rally['extract'](folder,textures)
        route['url']=rally['image'](folder/route['source'])
        for race,display in files:
            for layer in result[race][display]['layers']:
                layer['url']=surface(folder,layer)
        target=folder/'index.json'
        target.write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
        target.replace(OUT/'index.json')
    print(f'PLACEHOLDER_SC2 · {len(files)} Stand waypoint models, {len(textures)} textures, '
          f'{(OUT/"index.json").stat().st_size/1048576:.2f} MiB')


if __name__=='__main__':
    main()
