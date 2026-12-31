"""PLACEHOLDER_WC3. Resolve ability and attack events through the supplied
tables, matching the full CORN graph path. Do not generate triggers for an
unreferenced graph, campaign character or commented out AbilitySkin row.
"""
from collections import defaultdict
import json
from pathlib import Path
import re
import runpy
import struct
import sys
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
B = runpy.run_path(str(HERE/'bindings.py'))
ROOT, PK, HD = B['ROOT'], B['PK'], B['HD']
REV, OUT = PK/'reverse', PK/'actions'
CAT = B['BIRTH']['models']['catalog']
LIB = CAT.RAW
READ = B['read']
ART = ('missileart','effectart','targetart','casterart','specialart','areaeffectart')


def model_path(name):
    norm = name.strip().replace(chr(92),'/').lower()
    return HD+re.sub(r'\.mdl$', '.mdx', norm)


def reverse_links():
    """Read explicit graph strings from MDX, skipping all non-CORN chunks."""
    cache=OUT/'corn.json'
    if cache.exists() and cache.stat().st_mtime >= (REV/'files.txt').stat().st_mtime:
        return READ(cache)
    links = defaultdict(list)
    for path in (REV/'files.txt').read_text().splitlines():
        if not path.endswith('.mdx') or not (REV/path).is_file():
            continue
        with (REV/path).open('rb') as f:
            if f.read(4)!=b'MDLX':
                continue
            while len(header:=f.read(8))==8:
                tag,size=struct.unpack('<4sI',header)
                if tag != b'CORN':
                    f.seek(size,1)
                    continue
                for record in B['records'](f.read(size)):
                    offset=36+struct.unpack_from('<I',record,4)[0]
                    fx=B['text'](record[offset:offset+260]).lower().replace(chr(92),'/')
                    key=path.rsplit(':',1)[0]+':'+fx.removesuffix('.pkfx')+'.pkb'
                    links[key].append([path,B['text'](record[8:88])])
                break
    cache.write_text(json.dumps(links,separators=(',',':')))
    return links


def references():
    """Join every level's effect/buff alias before looking up the art."""
    skin=CAT.parse_wc3_ini_files([LIB/'abilityskin.txt'])
    abilities=CAT.parse_slk(LIB/'abilitydata.slk')
    buff=CAT.parse_slk(REV/'war3.w3mod:units/abilitybuffdata.slk')
    for code, row in abilities.items():
        refs=[code]
        for rank in range(1,int(row.get('levels',0))+1):
            for field in ('BuffID','EfctID'):
                for raw in str(row.get(field+str(rank),'')).split(','):
                    # This exact spelling mismatch occurs on four frenzy rows.
                    alias='Buhf' if raw=='BUhf' and raw not in buff and 'Buhf' in buff else raw
                    if alias in skin and alias not in refs:
                        refs.append(alias)
        if code=='Auns':
            # Auns has no BuffID column. The function table pairs its order
            # with Buns and both supplied SLKs identify it as Unsummon.
            func=(LIB/'undeadabilityfunc.txt').read_text(encoding='utf-8-sig')
            block=func.split('[Auns]',1)[1].split('[Buns]',1)[0]
            if ('Order=unsummon' in block and '[' not in block and
                row['comments'].strip()==buff['Buns']['comments'].strip()):
                refs.append('Buns')
        for alias in refs:
            desc=skin.get(alias,{})
            for field in ART:
                value=desc.get(field+':hd',desc.get(field,''))
                for i,raw in enumerate(value.split(',')):
                    path=model_path(raw)
                    if not path.endswith('.mdx'):
                        continue
                    slot=field[:-3]+'attach'+(str(i) if i else '')
                    attach=desc.get(slot+':hd',desc.get(slot,'')).strip().lower()
                    yield code,alias,field,attach,path


def weapon_sources():
    catalog=READ(B['REF']/'wc3-placeholder/data/catalog.json')['units']
    rows=CAT.parse_wc3_ini_files(sorted(LIB.glob('*unitfunc.txt')))
    for unit in catalog:
        code=unit['id']
        hd=rows.get(code,{}).get('missileart:hd','').split(',')
        for weapon in unit['weapons']:
            slot=weapon['slot']
            override=hd[slot-1] if len(hd)>=slot else ''
            path=model_path(override) if override else weapon.get('missileHdMdxCasc')
            if path:
                yield code,unit['assets'].get('modelHdMdxCasc'),slot,path,weapon['weaponType']


def extend(index, audit, paths):
    OUT.mkdir(parents=True,exist_ok=True)
    remaining=set(audit['remaining'])
    spectrum={path:i for i,path in enumerate(paths) if path in remaining}
    target={p:i for p,i in spectrum.items() if p.startswith(HD+'abilities/') and
            p!=HD+'abilities/spells/other/selectionmarker/selectionmarker.pkb'}
    bodies={p:i for p,i in spectrum.items() if p.startswith(HD+'units/') and
            not re.search(r'(?:air_blood|blood_pool|death|explosion)',p.split('/')[-1])}
    graphs={p.lower():p for p in paths}
    reverse=reverse_links()
    by_source={model:graph for graph in target for model,_ in reverse.get(graph,[])}
    evidence={p:dict(id=i,models=reverse.get(p,[]),uses=[]) for p,i in {**target,**bodies}.items()}
    actions=dict(spells={},weapons={},warm={})
    effects=index['effects']
    visited={}
    hosts=READ(B['WC']/'ugc-base/index.json')['routes']
    roster=READ(B['WC']/'models.json')
    owners=defaultdict(set)
    linked=READ(B['WC']/'hero-art/sources.json')
    for code,role in linked['ordinary'].items():
        owners[code].update(role['owners'])

    def register(model):
        if model not in visited:
            entry=B['model_binding'](model,REV/model,graphs,audit)
            graph=by_source[model]
            entry['nodes']=[n for n in entry['nodes'] if n['path']==graph]
            if not entry['nodes']:
                raise ValueError('Unresolved CORN on '+model)
            key='action-'+Path(model).stem
            if key in effects and effects[key]['source']!=model:
                raise ValueError('Conflicting ability model '+key)
            effects[key]=entry
            visited[model]=key
        return visited[model]

    def warm(trigger,key):
        keys=actions['warm'].setdefault(trigger,[])
        if key not in keys:
            keys.append(key)

    for code,alias,field,attach,source in references():
        if code=='AIg2' and field=='targetart':
            # Explicitly adapted. AbilitySkin supplies the entire directory
            # and model path. This build ships only the classic MDX (PRE2)
            # and the HD PKB at that exact virtual path, not an HD CORN.
            path=source[:-4]+'.pkb'
            if path not in target or path not in graphs:
                continue
            classic='war3.w3mod:'+source.removeprefix(HD)
            data=B['chunks']((REV/classic).read_bytes())
            clips,once=B['sequence_table'](data)
            key='ritualdaggertarget'
            effects[key]=dict(source=classic,clips=clips,once=once,nodes=[
                dict(path=path,oid=0,name='AIg2.Targetart',parent=-1,pivot=[0,0,0],gates={},rule='')])
            evidence[path]['adaptation']='AIg2.Targetart full virtual path + original SD Birth clock, no CORN'
            evidence[path]['uses'].append(dict(id=code,key=key,role=field,source=classic))
            warm(code,key)
            continue
        if source not in by_source:
            continue
        path=by_source[source]
        key=register(source)
        record=dict(key=key,role=field[:-3],attach=attach)
        roles=actions['spells'].setdefault(code,[])
        if record not in roles:
            roles.append(record)
        evidence[path]['uses'].append(dict(id=code,table=alias,**record))
        warm(code,key)
        for unit in sorted(owners[code]):
            warm('wc3_'+unit,key)

    for code,model,slot,source,kind in weapon_sources():
        if source not in by_source or not model:
            continue
        path=by_source[source]
        route=model.removeprefix(HD).removesuffix('.mdx').replace('/',chr(92)).lower()
        native=code in roster
        record=dict(code=code,slot=slot,host='ugc:'+route,source=source,mode=kind)
        evidence[path]['uses'].append(record)
        # A catalogue entry alone is insufficient. A campaign weapon
        # requires a stock source rig actually available to this client.
        if not native and route not in hosts:
            record['noHost']=True
            continue
        key=record['key']=register(source)
        trigger=code+':'+str(slot)
        actions['weapons'][trigger]=dict(key=key,impact=kind=='instant',host=record['host'],native=native)
        if native:
            warm('wc3_'+code,key)
        warm(record['host'],key)

    for path in bodies:
        info=evidence[path]
        for model,name in info['models']:
            aliases=[k for k,v in audit.get('hosts',{}).items() if v==model]
            if aliases:
                info['uses'].append(dict(model=model,hosts=aliases,node=name))
        info['owner']='hosts.py: original model/portrait path'
    # The build report records links. Keep a stricter distinction here:
    # a real table role need not have a currently spawnable melee producer.
    for path,info in evidence.items():
        uses=info['uses']
        if path in bodies:
            route='model-host' if uses else 'no-active-model'
        elif any('key' in u and (u.get('code') in roster or u.get('id') in
                linked['ordinary'] or u.get('id') in linked['spells'] or u.get('id')=='AIg2') for u in uses):
            route='standard-event'
        elif any('key' in u and u.get('host') for u in uses):
            route='stock-model-and-slot'
        elif any('key' in u and u.get('id') for u in uses):
            route='explicit-ability-id-only'
        elif uses:
            route='no-available-weapon-host'
        elif not info['models']:
            route='no-corn'
        else:
            route='no-current-table-trigger'
        info['route']=route
    index['actions']=actions
    audit['actionEvidence']=evidence
    with TemporaryDirectory(dir=OUT) as tmp:
        for name, data in [('audit',evidence),('routes',actions)]:
            f=Path(tmp)/(name+'.json')
            f.write_text(json.dumps(data,indent=1,ensure_ascii=False))
            f.replace(OUT/f.name)
    if __name__=='__main__':
        print('Action mappings',len(target),len(bodies),len(actions['spells']),len(actions['weapons']))
        print('Eligible', [v['id'] for p,v in evidence.items() if p in target and any('key'in u for u in v['uses'])])


if __name__=='__main__':
    current=PK/'bindings/audit.json'
    metadata=dict(missingGraphs=[],missingParents=[],hosts=READ(current).get('hosts',{}) if current.exists() else {})
    metadata['remaining']=READ(current)['remaining']
    extend({'effects':{}},metadata,(PK/'raw/files.txt').read_text().splitlines())
