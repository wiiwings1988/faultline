"""PLACEHOLDER_WC3. Animated ambient animals from the supplied HD archive."""
import base64
import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory

tools=runpy.run_path(str(Path(__file__).with_name('wc3-models.py')))
resolver=tools['PrivateResolver']()
cache=tools['CACHE']
animals={'AWfs':'ashenvale/water/fish/fish','ZWsf':'ruins/water/fishschool/fishschool',
         'AObd':'ashenvale/props/bird/bird','NWwh':'northrend/water/whale/whale',
         'ZWfs':'ruins/water/fishtropical/fishtropical'}
files={code:'war3.w3mod:_hd.w3mod:doodads/'+path+'.mdx' for code,path in animals.items()}
sources=resolver.ensure_extracted(files.values())
result={'version':2}
with TemporaryDirectory(dir=cache) as work:
    for code,src in files.items():
        target=Path(work)/(code+'.glb')
        tools['mdx'].convert_mdx_to_glb(sources[src],code,target,resolver,True,None,
                                     unit_scale=.375,target_lod=1,max_tex_size=256)
        result[code]=base64.b64encode(target.read_bytes()).decode()
        print(code,target.stat().st_size)
    out=Path(work)/'wildlife.json'
    out.write_text(json.dumps(result))
    out.replace(cache/'wildlife.json')

