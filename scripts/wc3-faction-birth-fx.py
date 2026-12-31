"""PLACEHOLDER_WC3. Recover the active Birth emitters of all three living factions.

Only use the supplied PKB files as asset manifests. Animation timing and
construction surfaces come from the actual parent and BirthLink MDX records.
"""
import base64
import json
import math
from pathlib import Path
import re
import runpy
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

birth = runpy.run_path(str(Path(__file__).with_name('wc3-birth.py')))
fx = runpy.run_path(str(Path(__file__).with_name('wc3-birth-fx.py')))
models = birth['models']
mdx = models['mdx']
out = models['CACHE'] / 'faction-birth-fx'
# Square frame regions. Keep individual edges separate, including all 64 smoke frames.
sheets = {
    'smoke': ('flipbooks/fb_smokeblur_softgray_8x8', 0, 0, 24, 8),
    'wisp': ('smoke/smoke_wispy_soft_2x2', 192, 0, 48, 2),
    'wood': ('misc/woodshrapnel_2x2', 288, 0, 48, 2),
    'gears': ('misc/gearsnbolts_2x2', 192, 96, 48, 2),
    'flare': ('flare/flaresimple_bw', 288, 96, 96, 1),
    'iron': ('misc/goblindebrissculpted_3x3', 0, 192, 48, 3),
    'stone': ('misc/stonedebrissculpted_3x3', 144, 192, 48, 3),
    'point': ('flare/flaresimple01_bw', 288, 192, 96, 1),
    'halo': ('flare/flaresimple02_bw', 288, 288, 96, 1),
}


def atlas(folder, graphs):
    fx['extract'](folder, graphs)
    resources = set()
    for path in graphs:
        resources.update(v.decode() for v in re.findall(rb'_hd.w3mod/textures/fx/([a-z0-9_/]+)\.tif',
                                                        (folder/path).read_bytes().lower()))
    if resources != {source for source, *_ in sheets.values()}:
        raise ValueError('Construction particle textures changed: ' + repr(sorted(resources)))
    paths = {k: fx['HD']+'textures/fx/'+v+'.dds' for k, (v,*_) in sheets.items()}
    fx['extract'](folder, paths.values())
    image = Image.new('RGBA', (384,384))
    pages = {}
    for key, path in paths.items():
        _,x,y,size,count = sheets[key]
        with Image.open(folder/path) as texture:
            sheet = texture.convert('RGBA').resize((size*count,)*2, Image.Resampling.LANCZOS)
        image.paste(sheet, (x,y))
        pages[key]=[x,y,size,count]
    return dict(width=image.width, height=image.height, pages=pages, rgba=base64.b64encode(image.tobytes()).decode())


def emitters(chunks, seq):
    # On the Lumber Mill KP2V is zero throughout Birth. The arcane tower's
    # idle glow has no KPPV, but KPPE is zero during every construction clip.
    def enabled(node, tag):
        track = birth['curve'](node, tag, seq['startMs'], seq['endMs'], 1)
        return any(track['keys'][1::2]) if isinstance(track, dict) else bool(track)

    for node in birth['records'](chunks.get(b'PRE2', b'')):
        if enabled(node,b'KP2V'):
            raise ValueError('Unexpected active PRE2 emitter')
    for node in birth['records'](chunks.get(b'CORN', b'')):
        if enabled(node,b'KPPV') and enabled(node,b'KPPE'):
            yield node


def scaffold_stages(parsed):
    # Surface points on the top half of each authored section. The emitter
    # stays at its MDX pivot; its working area follows the changing footprint.
    stages = {}
    for i, geo in enumerate(parsed['geosets']):
        if geo['lod']!=0:
            continue
        name=geo['lodName'].split(':')[-1]
        if name=='buildup_geo':
            at=0
        elif name.startswith('birth_'):
            _, keys=parsed['geosetAlpha'].get(i,(1,None))
            at=next((t for t,v in keys or [] if v>0 and t<=60000),0)
        else:
            continue
        stages.setdefault(at,[]).append(geo['vertices'])
    result=[]
    for at, meshes in sorted(stages.items()):
        vertices=np.concatenate(meshes,axis=0)[:,[1,2,0]]*.375
        upper=vertices[vertices[:,1]>=max(1,float(np.percentile(vertices[:,1],55)))]
        if not len(upper):
            continue
        directions=np.arange(8)*math.pi/4
        indices=np.argmax(upper[:,0:1]*np.cos(directions)+upper[:,2:3]*np.sin(directions),axis=0)
        result.append([at,*np.round(upper[indices].astype(float),3).flatten().tolist()])
    if not result:
        raise ValueError('Construction mesh contains no exposed surfaces')
    return result


def main():
    out.mkdir(parents=True,exist_ok=True)
    catalog=models['catalog'].melee_units()
    sources={k:u['assets']['modelHdMdxCasc'] for k,u in catalog.items()
             if u['race'] in ('Human','Orc','NightElf') and u['isStructure'] and k!='ndfl'}
    resolver=models['PrivateResolver']()
    paths=resolver.ensure_extracted(sources.values())
    graphs=set()
    forms={}
    for code,path in sources.items():
        raw=paths[path].read_bytes()
        main_data=birth['chunks'](raw)
        seq=next(s for s in mdx.parse_mdx(raw)['sequences'] if s['name']==birth['birth_name'](code))
        _,link=birth['attachment'](main_data,seq)
        child=resolver.ensure_extracted([link])[link].read_bytes()
        link_data=birth['chunks'](child)
        rig=mdx.parse_mdx(child)
        clip=next(s for s in rig['sequences'] if s['name']=='Birth')
        enabled=[(d,node) for d,anim in ((main_data,seq),(link_data,clip)) for node in emitters(d,anim)]
        if len(enabled)!=1:
            raise ValueError('Unexpected active Birth emitters on '+code)
        data, emitter=enabled[0]
        graph=fx['graph'](emitter)
        graphs.add(graph)
        node,_=mdx.parse_mdx_node(emitter,4)
        # All active emitters are fixed relative to model space. The
        # Beastiary has an authored yaw, the Great Hall family a lowered origin.
        rot=node['tracks'].get('KGRT')
        yaw=2*math.atan2(rot[2][0][1][2],rot[2][0][1][3]) if rot else 0
        form=dict(graph=Path(graph).stem, pivot=fx['pivot'](data,emitter), yaw=round(yaw,6),
                  duration=seq['endMs']-seq['startMs'])
        if form['graph']!='teamcolor_nbirth':
            form['stages']=scaffold_stages(rig)
        forms[code]=form
    with TemporaryDirectory(dir=out) as tmp:
        folder=Path(tmp)
        result=atlas(folder,graphs)
        result['forms']=forms
        target=folder/'index.json'
        target.write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
        target.replace(out/'index.json')
    print(f'PLACEHOLDER_WC3 · 施工特效 {len(forms)} 个形态，{len(graphs)} 组发射器，{len(sheets)} 张原贴图')


if __name__=='__main__':
    main()
