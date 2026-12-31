"""PLACEHOLDER_WC3. Local Reforged rally destinations, including skin and Stand tracks."""
import base64
import configparser
from io import BytesIO
import gzip
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image

spec = importlib.util.spec_from_file_location('wc3_models',Path(__file__).with_name('wc3-models.py'))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
OUT = models.CACHE / 'rally'
SKINS = models.REF / 'wc3-placeholder/raw/war3.w3mod:ui/war3skins.txt'


def main():
    cfg = configparser.ConfigParser(comment_prefixes=('//',),strict=False,interpolation=None)
    cfg.read(SKINS,encoding='utf-8-sig')
    sources,buttons = {},{}
    for name in ('Human','Orc','NightElf','Undead'):
        raw = cfg[name]['RallyIndicatorDst'].lower().replace('\\','/')
        sources['wc_'+name.lower()] = 'war3.w3mod:_hd.w3mod:'+Path(raw).with_suffix('.mdx').as_posix()
        icon = cfg[name].get('CommandRally',cfg['Default']['CommandRally']).lower().replace('\\','/')
        buttons['wc_'+name.lower()] = 'war3.w3mod:_hd.w3mod:'+Path(icon).with_suffix('.dds').as_posix()
    OUT.mkdir(parents=True,exist_ok=True)
    models.init_worker()
    files = models.resolver.ensure_extracted([*sources.values(),*buttons.values()])
    icons = {}
    with TemporaryDirectory(dir=OUT) as folder:
        tmp = Path(folder)
        for race,source in sources.items():
            icon = BytesIO()
            with Image.open(files[buttons[race]]) as image:
                image.convert('RGBA').save(icon,format='PNG')
            icons[race] = 'data:image/png;base64,'+base64.b64encode(icon.getvalue()).decode('ascii')
            glb = tmp/(race+'.glb')
            stats = models.mdx.convert_mdx_to_glb(files[source],race+'_rally',glb,models.resolver,True,None,
                                                  unit_scale=.375,target_lod=0,max_tex_size=512)
            if not stats['triangles'] or not stats['texturesEmbedded'] or not stats['animations']:
                raise ValueError(f'Incomplete rally destination {race}: {stats}')
            print('PLACEHOLDER_WC3',race,Path(source).stem,stats['triangles'],stats['animations'])
            packed = tmp/(race+'.glb.gz')
            packed.write_bytes(gzip.compress(glb.read_bytes(),compresslevel=3,mtime=0))
            packed.replace(OUT/packed.name)
        index = tmp/'index.json'
        index.write_text(json.dumps(dict(sources=sources,icons=icons),sort_keys=True))
        index.replace(OUT/index.name)


if __name__=='__main__':
    main()
