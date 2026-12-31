"""PLACEHOLDER_WC3. Follow the Xf.. damage profiles and the host's real ATCHs.

UnitSkin/AbilitySkin are inert data. The building-local MoonWell MDXs are
alternate resources, not additional copies of the combat ability.
"""
from pathlib import Path
import json
import re
import runpy
import struct
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WORK = ROOT/'.work/pkfx-all'
REF = ROOT/'参考'
HD = 'war3.w3mod:_hd.w3mod:'
RACES = {'Human':'wc_human', 'Orc':'wc_orc', 'NightElf':'wc_nightelf', 'Undead':'wc_undead'}
LETTERS = {'wc_human':'h', 'wc_orc':'o', 'wc_nightelf':'n', 'wc_undead':'u'}
MARKER = re.compile(r'sprite (first|second|third|thrid|fourth|fifth|sixth)( alternate)? ref(\d*)$', re.I)


def sources(names):
    """Use the full model scan when present; a clean rebuild only needs this subset."""
    cache = WORK/'structures/mdx'
    found = {}
    for path in names:
        for root in (WORK/'reverse', ROOT/'.work/wc3/raw', cache):
            file = root/path
            if file.is_file():
                found[path] = file
                break
    missing = sorted(set(names) - found.keys())
    if missing:
        cache.mkdir(parents=True, exist_ok=True)
        req = cache.parent/'structure-inputs.txt'
        req.write_text('\n'.join(missing)+'\n')
        subprocess.run([REF/'tools/casc_tool','batch',REF/'wc3-casc',req,cache],
                       check=True, stdout=subprocess.DEVNULL)
        found.update((path,cache/path) for path in missing)
    return found


def fire_table():
    source = (REF/'wc3-placeholder/raw/war3.w3mod:units/abilityskin.txt').read_text()
    rows = {}
    for portion in source.split('\n['):
        key = portion.split(']', 1)[0]
        if not re.fullmatch(r'Xf[honu][sml]', key):
            continue
        rows[key] = {k.strip().lower():v.strip() for k,v in
                     (line.split('=',1) for line in portion.splitlines()[1:]
                      if '=' in line and not line.startswith('//'))}
    models,profiles = {},{}
    for race,letter in LETTERS.items():
        stages = []
        for suffix,count in (('s',2),('m',4),('l',6)):
            code = 'Xf'+letter+suffix
            row = rows[code]
            art = row['targetart'].split(',')
            if len(art)!=count or int(row['targetattachcount'])!=count:
                raise ValueError('Unexpected building damage profile '+code)
            slots = []
            for i,model in enumerate(art):
                path = HD+model.strip().lower().replace(chr(92),'/').removesuffix('.mdl')+'.mdx'
                key = 'damage-'+Path(path).stem
                if models.setdefault(key,path)!=path:
                    raise ValueError('Ambiguous damage model '+path)
                kind,label = row['targetattach'+(str(i) if i else '')].lower().split(',')
                if kind!='sprite' or not MARKER.fullmatch('sprite '+label+' ref'):
                    raise ValueError('Unsupported damage attachment in '+code)
                slots.append(dict(slot=label,key=key))
            stages.append(dict(code=code,slots=slots))
        profiles[race] = stages
    return models,profiles


def mounts(file,api):
    data = api['chunks'](file.read_bytes())
    periods = [i for i, in struct.iter_unpack('<I',data.get(b'GLBS',b''))]
    joints = api['joints'](data)
    slots = {}
    for raw in api['records'](data.get(b'ATCH',b'')):
        _,inner,name,oid = struct.unpack_from('<II80sI',raw)
        label = api['text'](name)
        match = MARKER.fullmatch(label)
        if not match:
            continue
        # Both Ancient of Lore and the Den use "thrid" in the shipped rig.
        slot = match[1].lower().replace('thrid','third')
        info = dict(name=label,joint=joints[oid][0])
        visibility = dict(api['tracks'](raw[inner+4+264:],periods)).get('KATV')
        if visibility:
            info['gate'] = visibility
        slots.setdefault(slot,[]).append(info)
    # Multiple variants of the same socket are alternatives, never more fires.
    for variants in slots.values():
        variants.sort(key=lambda v:v['name'][-1].isdigit())
    result = dict(slots=slots)
    if any('gate' in q for choices in slots.values() for q in choices):
        result['clips'] = api['sequence_table'](data)[0]
    return result


def extend(index,audit,paths):
    api = runpy.run_path(str(HERE/'bindings.py'))
    graphs = {p.lower():p for p in paths}
    models,profiles = fire_table()
    keys = {race:sorted({part['key'] for stage in stages for part in stage['slots']})
            for race,stages in profiles.items()}
    moon = {}
    for stem in ('moonwelltarget','moonwellcasterart'):
        key = 'building-'+stem
        moon[stem] = key
        models[key] = HD+'buildings/nightelf/moonwell/'+stem+'.mdx'
    catalogue = json.loads((REF/'wc3-placeholder/data/catalog.json').read_text())['units']
    live = json.loads((ROOT/'.work/wc3/models.json').read_text())
    buildings = {'wc3_'+u['id']:(u['assets']['modelHdMdxCasc'],RACES[u['race']])
                 for u in catalogue if u['id'] in live and u['isStructure'] and u['race'] in RACES}
    files = sources(set(models.values())|{p for p,race in buildings.values()})
    for key,path in models.items():
        row = api['model_binding'](path,files[path],graphs,audit)
        if not row or len(row['nodes'])!=1 or row['nodes'][0]['path']!=path[:-3]+'pkb':
            raise ValueError('Unexpected building graph in '+path)
        if key in index['effects'] and index['effects'][key]!=row:
            raise ValueError('Duplicate building effect '+key)
        index['effects'][key]=row
        audit.setdefault('effects',{})[key]=path
    actors,unmounted,used = {},[],set()
    for kind,(path,race) in sorted(buildings.items()):
        state = mounts(files[path],api)
        if not state['slots']:
            unmounted.append(kind)
            continue
        actors[kind] = dict(race=race,**state)
        for stage in profiles[race]:
            used.update(part['key'] for part in stage['slots'] if part['slot'] in state['slots'])
    unavailable = sorted(set(models)-set(moon.values())-used)
    index['structures'] = dict(fire=profiles,fireKeys=keys,actors=actors,moonFallback=moon,
                               fallbackOnly=sorted(moon.values()),missingSocket=unavailable)
    index.setdefault('extra',{})['structures'] = sorted(models)
    audit['structures'] = dict(source='units/abilityskin.txt',models=models,liveStructures=len(buildings),
                               withSockets=len(actors),withoutSockets=unmounted,
                               missingSocket=unavailable,fallbackOnly=sorted(moon.values()),
                               adaptation='Visible HP fractions .75 / .50 / .25 select Xf small, medium, large.')
