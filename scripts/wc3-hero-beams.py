"""PLACEHOLDER_WC3. Resolve the nine LightningEffect roles from LightningData."""
from pathlib import Path
import base64
import importlib.util
import io
import json
from PIL import Image

spec=importlib.util.spec_from_file_location('wc3_models',Path(__file__).with_name('wc3-models.py'))
models=importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
out=models.CACHE/'hero-art'
models.CACHE=out


def main():
    out.mkdir(parents=True,exist_ok=True)
    references=json.loads((out/'sources.json').read_text())
    spells={**references['spells'],**references['ordinary']}
    codes=sorted({k for s in spells.values() for k in s.get('lightning',[])})
    table=models.catalog.parse_slk(models.catalog.RAW.parent/'war3.w3mod:splats/lightningdata.slk')
    resolver=models.PrivateResolver()
    paths={k:resolver.resolve_texture_casc(table[k]['Dir']+'/'+table[k]['file'],True) for k in codes}
    files=resolver.ensure_extracted(paths.values())
    keys=sorted(files)
    atlas=Image.new('RGBA',(512,128*len(keys)))
    for index,name in enumerate(keys):
        with Image.open(files[name]) as image:
            tile=image.convert('RGBA').resize((512,124),Image.Resampling.LANCZOS)
            atlas.paste(tile,(0,index*128+2))
    data={}
    for key,path in paths.items():
        row=table[key]
        data[key]=dict(page=keys.index(path),width=row['Width']*.375,step=row['AvgSegLen']*.375,
                       noise=row['NoiseScale'],repeat=row['TexCoordScale'],duration=row['Duration'],
                       color=[row[c]/255 for c in 'RGBA'])
    buf=io.BytesIO()
    atlas.save(buf,format='PNG')
    temp=out/'beams.tmp'
    temp.write_text(json.dumps(dict(roles=data,rows=len(keys),
        url='data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode()),separators=(',',':')))
    temp.replace(out/'beams.json')


if __name__=='__main__':
    main()
