"""PLACEHOLDER_WC3. Convert local Reforged terrain sheets into per-brush atlas cells."""
import base64
import io
import json
from pathlib import Path
import runpy
import numpy as np
from PIL import Image

cache=Path(__file__).resolve().parents[1]/'.work/wc3'
models=runpy.run_path(str(Path(__file__).with_name('wc3-models.py')))
from extract_wc3_casc import parse_slk

def cell(img):
    # Extended sheets have a 4x4 bank of complete variations on their right.
    # Compact 4x4 sheets use the final (all corners filled) cell.
    w,h=img.size
    crop=(w//2,0,w,h) if w==h*2 else (3*w//4,3*h//4,w,h)
    return np.asarray(img.convert('RGB').crop(crop).resize((496,496),Image.Resampling.LANCZOS))

def packed(a):
    rgb=np.pad(np.uint8(np.clip(a,0,255)),((8,8),(8,8),(0,0)),mode='wrap')
    dest=io.BytesIO()
    Image.fromarray(rgb).save(dest,format='WEBP',quality=91,method=3)
    return 'data:image/webp;base64,'+base64.b64encode(dest.getvalue()).decode()

def main():
    table=parse_slk(models['REF']/'wc3-placeholder/raw/war3.w3mod:terrainart/terrain.slk')
    used={k for m in json.loads((cache/'scenery/audit.json').read_text())['summary'] for k in m['palette']}
    target=cache/'ground'
    target.mkdir(exist_ok=True)
    index={}
    resolver=models['PrivateResolver']()
    for code in sorted(used):
        row=table.get(code)
        if not row:continue
        stem=('war3.w3mod:_hd.w3mod:'+row['dir']+'/'+row['file']).replace(chr(92),'/').lower()
        key='display-'+stem.split(':')[-1].replace('/','-')
        out=target/(key+'.json')
        if not out.exists():
            paths=[stem+'_'+layer+'.dds' for layer in ['diffuse','normal','orm']]
            sources=resolver.ensure_extracted(paths)
            if not all(p in sources for p in paths):
                print('Incomplete terrain sheet',code)
                continue
            albedo,normal,orm=[cell(Image.open(sources[p])) for p in paths]
            # Atlas Land shares Coastal's display-space daylight gain. It
            # converts to linear once, at the end of the material. Preserve
            # the source pigment here, including shadow detail in dark rock.
            color=albedo*(.74+.26*orm[:,:,:1]/255.)
            mask=orm[:,:,[1,2,2]].copy()
            mask[:,:,2]=0
            payload=dict(color=packed(color),normal=packed(normal),mask=packed(mask))
            temp=out.with_suffix('.tmp')
            temp.write_text(json.dumps(payload))
            temp.replace(out)
        index[code]=key
    (cache/'ground.json').write_text(json.dumps(index))
    print('Reforged terrain',len(index),'brushes,',len(set(index.values())),'distinct materials')
if __name__=='__main__':
    main()
