"""Exact source links for HUD portraits, placed doodads and stock UGC rigs."""
from collections import Counter
import gzip
import json
from pathlib import Path
import re
import runpy
import struct

HERE = Path(__file__).resolve().parent
B = runpy.run_path(str(HERE/'bindings.py'))
WC, PK, HD = B['WC'], B['PK'], B['HD']
read = B['read']


def skeleton(path):
    with gzip.open(path) as f:
        size = struct.unpack_from('<I', f.read(20), 12)[0]
        doc = json.loads(f.read(size))
    joints = doc.get('skins', [{}])[0].get('joints', [])
    return {doc['nodes'][j].get('name','').lower():i for i,j in enumerate(joints)}, \
        [c['name'] for c in doc.get('animations', [])]


def props():
    art = runpy.run_path(str(B['SCRIPTS']/'wc3-doodads.py'))
    skins = art['skins']()
    used = Counter()
    for file in sorted((WC/'scenery').glob('*.gz')):
        with gzip.open(file) as source:
            used.update((p[0],p[1]) for p in json.load(source)['props'])
    for (code,v),count in sorted(used.items()):
        s = skins.get(code)
        if not s or 'file' not in s:
            continue
        name = s.get('file:hd',s['file']).lower().replace('\\','/')
        n = int(s.get('numvar:hd',s.get('numvar',1)))
        if n>1 and not 0<=v<n:
            continue
        yield f'{code}_{v}',HD+name+(str(v) if n>1 else '')+'.mdx',count


def norm(name):
    return re.sub(r'[\s_-]+','',name.lower()).removesuffix('1')


def extend(index, audit, paths):
    owners = read(PK/'owners.json')
    models = {r['model'] for records in owners.values() for r in records}
    graphs = {s.lower():s for s in paths}
    sources = {}
    def resolve(model):
        if model not in models:
            return
        if model not in sources:
            file = PK/'reverse'/model
            if not file.is_file():
                file = B['mdx_files']([model])[model]
            sources[model] = B['model_binding'](model,file,graphs,audit)
        return sources[model]
    def add(key, model, binding):
        if not binding or not binding['nodes']:
            return
        index['effects'][key] = binding
        audit['hosts'][key] = model

    audit['hosts'] = {}
    placed = {}
    for label,model,count in props():
        entry = resolve(model)
        if not entry:
            continue
        # Static world props cannot request cinematic, destructible-death
        # or Stand Work tracks. Keep just their actual idle interval.
        stand = next((k for k in entry['clips'] if k.lower() in ('stand','stand 1')),None)
        if not stand:
            continue
        lo,hi = entry['clips'][stand]
        def active(node):
            if re.search(r'always\s*=\s*off',node['rule'],re.I) and not re.search(
                    r'(?:^|,)\s*stand(?: 1)?\s*=\s*on',node['rule'],re.I):
                return False
            for name in ('KPPV','KPPE','KPPA'):
                tr = node['gates'].get(name)
                if tr and tr['period']<0:
                    vals = [k[1] for k in tr['keys'] if k[0]<=lo][-1:]
                    vals += [k[1] for k in tr['keys'] if lo<k[0]<=hi]
                    if vals and max(vals)<=0:
                        return False
            return True
        nodes = [n for n in entry['nodes'] if active(n)]
        if nodes:
            key = 'prop-'+label
            add(key,model,dict(entry,clips={stand:[lo,hi]},once=[],nodes=nodes))
            placed[label] = count
    audit['placements'] = placed
    portraits = read(WC/'portraits.json')
    catalog = {u['id']:u for u in read(B['REF']/'wc3-placeholder/data/catalog.json')['units']}
    for code,record in sorted(portraits['records'].items()):
        orig = catalog[code]['assets']['modelHdMdxCasc']
        model = orig[:-4].lower()+'_portrait.mdx'
        if Path(model).name!=record['source'].lower():
            raise ValueError('Portrait manifest mismatch '+code)
        entry = resolve(model)
        if entry:
            add('portrait-'+code,model,entry)
    # Only resolved stock packs, never an embedded model with the same
    # filename. SD skins have a different joint order from their HD twins.
    ugc = WC/'ugc-base/index.json'
    routes = read(ugc)['routes'] if ugc.exists() else {}
    for route,slug in sorted(routes.items()):
        if '\\' not in route:
            continue
        model = HD+route.replace('\\','/')+'.mdx'
        entry = resolve(model)
        if not entry:
            continue
        joints,clips = skeleton(WC/f'ugc-base/models/{slug}.glb.gz')
        remap = {clip:next((k for k in entry['clips'] if norm(k)==norm(clip)),None) for clip in clips}
        compatible = {k:entry['clips'][v] for k,v in remap.items() if v}
        nodes = []
        # Stock SD conversion keeps the named attachment sockets. Only
        # use the exact counterpart for missing HD control bones. Never
        # index the shorter SD rig using an HD joint number.
        sockets={'weapon_bind_jnt':'weapon ref','l_hand_bind_jnt':'hand left ref',
                 'r_hand_bind_jnt':'hand right ref','bone_chest':'chest ref'}
        for n in entry['nodes']:
            if n['parent']<0:
                nodes.append(n)
            elif n['parentName'].lower() in joints:
                nodes.append(dict(n,joint=joints[n['parentName'].lower()]))
            elif (socket:=sockets.get(n['parentName'].lower())) in joints:
                nodes.append(dict(n,joint=joints[socket],parentPivot=n['pivot'],stockSocket=socket))
        if compatible and nodes:
            key = 'ugc:'+route
            index['actors'][key] = dict(entry,clips=compatible,nodes=nodes)
            audit['hosts'][key] = model
    for key,model in [('selectionmarker','abilities/spells/other/selectionmarker/selectionmarker.mdx'),
                      ('commandhighlight','ui/feedback/commandbutton/uicommandbuttonhighlight.mdx')]:
        add(key,HD+model,resolve(HD+model))
    print('Map FX',len(placed),'variants at',sum(placed.values()),'placements; stock model and UI keys',len(audit['hosts']))
