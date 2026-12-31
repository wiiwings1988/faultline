"""PLACEHOLDER_WC3. Link field keys to literal CORN emitter references.

Only reads inert model data and local manifests. Unreferenced PKB files are
audited separately. A similar basename, including a teen replacement, is
never sufficient evidence to attach a particle graph.
"""
import collections
import json
from pathlib import Path
import re
import runpy
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
PK = ROOT/'.work/pkfx-all'
OUT = PK/'bindings'
WC = ROOT/'.work/wc3'
VFX = ROOT/'.work/wc3-vfx'
REF = ROOT/'参考'
HD = 'war3.w3mod:_hd.w3mod:'
SCRIPTS = ROOT/'scripts'
BIRTH = runpy.run_path(str(SCRIPTS/'wc3-birth.py'))
chunks = BIRTH['chunks']
records = BIRTH['records']
SCALE = .375
FOLDERS = [WC/'raw', WC/'hero-particles/source', VFX/'raw', WC/'hero-art/raw',
           WC/'hero-meshes/raw', WC/'moon-well/raw', WC/'impale/raw',
           WC/'order-clicks/raw', WC/'waypoints/raw', WC/'rally/raw',
           REF/'wc3-placeholder/raw', OUT/'mdx']


def read(path):
    return json.loads(path.read_text())


def mdx_files(paths):
    result = {}
    missing = []
    for path in sorted(set(paths)):
        hit = next((folder/path for folder in FOLDERS if (folder/path).is_file()), None)
        if hit:
            result[path] = hit
        else:
            missing.append(path)
    if missing:
        folder = OUT/'mdx'
        folder.mkdir(exist_ok=True)
        listing = OUT/'requests.txt'
        listing.write_text('\n'.join(missing)+'\n')
        subprocess.run([REF/'tools/casc_tool', 'batch', REF/'wc3-casc', listing, folder],
                       check=True, stdout=subprocess.DEVNULL)
        result.update((path, folder/path) for path in missing if (folder/path).is_file())
    return result


def xyz(values, scale=1):
    x, y, z = values[:3]
    return [round(v*scale, 6) for v in (y, z, x)]


def text(data):
    return data.split(b'\0')[0].decode('utf-8', errors='replace').strip()


def sequence_table(data):
    clips, once = {}, []
    buf = data.get(b'SEQS', b'')
    for i in range(0, len(buf), 132):
        raw, start, end, _, flags = struct.unpack_from('<80sIIfI', buf, i)
        if end <= start:
            continue
        name = text(raw)
        clips[name] = [start, end]
        if flags & 1:
            once.append(name)
    return clips, once


# Exactly the joint sequence in the local GLB converter (skin joints are
# sorted by ObjectId). The hidden joint names are for auditing, not matching.
def joints(data):
    names = {}
    for tag in (b'BONE', b'HELP', b'ATCH'):
        buf = data.get(tag, b'')
        i = 0
        while i+4 <= len(buf):
            size, = struct.unpack_from('<I', buf, i)
            if size < 96 or i+size > len(buf):
                raise ValueError('invalid skeleton node')
            name, oid = struct.unpack_from('<80sI', buf, i+(8 if tag == b'ATCH' else 4))
            names[oid] = text(name)
            i += size+(8 if tag == b'BONE' else 0)
    return {oid: (index, names[oid]) for index, oid in enumerate(sorted(names))}


def tracks(buf, periods):
    pos = 0
    while pos+16 <= len(buf):
        key, count, mode, gid = struct.unpack_from('<4sIIi', buf, pos)
        pos += 16
        dim = {b'KGTR': 3, b'KGRT': 4, b'KGSC': 3, b'KPPC': 3,
               b'KPPA': 1, b'KPPV': 1, b'KPPE': 1, b'KPPL': 1, b'KPPS': 1, b'KATV': 1}[key]
        rows = []
        for _ in range(count):
            frame, *value = struct.unpack_from(f'<i{dim}f', buf, pos)
            pos += 4 + dim*4*(3 if mode > 1 else 1)
            if key == b'KGRT':
                vector = xyz(value) + [round(value[3], 6)]
            elif key in (b'KGTR', b'KGSC'):
                vector = xyz(value, SCALE if key == b'KGTR' else 1)
            else:
                vector = [round(v, 6) for v in value]
            rows.append([frame, *vector])
        if rows:
            yield key.decode(), dict(period=periods[gid] if gid >= 0 else -1, mode=mode, keys=rows)


def model_binding(path, file, graphs, audit):
    data = chunks(file.read_bytes())
    if not data.get(b'CORN'):
        return
    clips, once = sequence_table(data)
    ids = joints(data)
    periods = [v for v, in struct.iter_unpack('<I', data.get(b'GLBS', b''))]
    def pivot(i):
        return xyz(struct.unpack_from('<3f', data[b'PIVT'], i*12), SCALE)
    nodes = []
    for raw in records(data[b'CORN']):
        _, inner, label, oid, parent, flags = struct.unpack_from('<II80sIiI', raw)
        fixed = 4 + inner
        life, rate, speed, r, g, b, alpha, replace = struct.unpack_from('<7fI', raw, fixed)
        fx = text(raw[fixed+32:fixed+292]).lower().replace('\\','/')
        rule = text(raw[fixed+292:fixed+552])
        name = text(label)
        # Use the model's mount when looking up the literal effect path.
        graph = path.rsplit(':', 1)[0]+':'+fx.removesuffix('.pkfx')+'.pkb'
        # One emitter carries the full graph path without an extension.
        if not fx or graph not in graphs:
            audit['missingGraphs'].append(dict(model=path, name=name, oid=oid, source=fx, path=graph))
            continue
        if parent >= 0 and parent not in ids:
            audit['missingParents'].append(dict(model=path, name=name, oid=oid, parent=parent))
            continue
        entry = dict(path=graphs[graph], name=name, oid=oid, parent=parent, pivot=pivot(oid),
                     rule=rule, flags=flags, rate=rate, life=life, speed=speed, alpha=alpha,
                     color=[r, g, b], replaceable=replace, gates=dict(tracks(raw[fixed+552:], periods)))
        if parent >= 0:
            entry['joint'], entry['parentName'] = ids[parent]
            entry['parentPivot'] = pivot(parent)
        for key, track in tracks(raw[100:fixed], periods):
            entry[{'KGTR':'translation','KGRT':'rotation','KGSC':'scaling'}[key]] = track
        nodes.append(entry)
    return dict(source=path, clips=clips, once=once, nodes=nodes)


def item_abilities():
    # Limit data to usable, equippable or automatically picked-up items.
    # The catalogue contains many more objects than this game implements.
    domain = ROOT/'src/domain/crosscraft'
    market = (domain/'hero-market.ts').read_text()
    tokens = market[market.index('const consumables ='):market.index('const supplies =')]
    use = (domain/'hero-items.ts').read_text().split('export const useTargets:',1)[1].split('export function',1)[0]
    orbs = (domain/'heroes.ts').read_text().split('const orbColors =',1)[1].split('])',1)[0]
    selected = set(re.findall(r"'(\w{4})'",tokens))
    selected.update(re.findall(r'^  (\w{4}):',use,re.M))
    selected.update(re.findall(r"\['(\w{4})'",orbs))
    source = (ROOT/'src/units/wc3-data.generated.ts').read_text().split('export const WC3_ITEMS:',1)[1]
    rows = {k:json.loads(row)['abilities'] for k,row in re.findall(r'^  "(\w{4})": (\{.*\}),?$',source,re.M)}
    return {k:rows[k] for k in sorted(selected) if k in rows}


def supplement(resolver, additional, metadata):
    cat = BIRTH['models']['catalog']
    skins = cat.parse_wc3_ini_files([cat.RAW/'abilityskin.txt'])
    rows = cat.parse_slk(cat.RAW/'abilitydata.slk')
    items = metadata['items'] = item_abilities()
    metadata['roles'] = {}
    for category, abilities in [
        ('revival', ['Arev','Aque','Aawa','AOre','AIrc','AHre']),
        ('worker', ['Abgm','Awha','Ahar','Ahrl']),
        ('upgrade', ['Atol']),
        ('moonWell', ['Ambt']),
        ('item', sorted({a for ids in items.values() for a in ids})),
    ]:
        for code in abilities:
            row = rows.get(code, {})
            refs = [code]
            for rank in range(1,int(row.get('levels',0))+1):
                for field in ('BuffID','EfctID'):
                    for ref in str(row.get(field+str(rank),'')).split(','):
                        if len(ref)==4 and ref not in refs:
                            refs.append(ref)
            roles = metadata['roles'].setdefault(code, {})
            for ref in refs:
                skin = skins.get(ref, {})
                for field in ('casterart','targetart','effectart','specialart','missileart','areaeffectart'):
                    value = skin.get(field+':hd',skin.get(field,''))
                    for item in value.split(','):
                        name = re.sub(r'\.mdl$', '.mdx', item.strip().lower().replace(chr(92),'/'))
                        if not name.endswith('.mdx'):
                            continue
                        path = resolver.by_lower.get(HD+name) or resolver.by_lower.get('war3.w3mod:'+name)
                        if path:
                            key = additional(category, path)
                            roles.setdefault(ref+'.'+field, []).append(key)


def attachments(file, resolver, additional):
    data = chunks(file.read_bytes())
    ids = joints(data)
    periods = [v for v, in struct.iter_unpack('<I', data.get(b'GLBS', b''))]
    result = []
    for raw in records(data.get(b'ATCH', b'')):
        _,inner,label,oid=struct.unpack_from('<II80sI',raw)
        off=4+inner
        name=text(raw[off:off+260]).replace(chr(92),'/').lower()
        if not name or not name.endswith(('.mdl','.mdx')):
            continue
        name=str(Path(name).with_suffix('.mdx'))
        path=resolver.by_lower.get(HD+name) or resolver.by_lower.get('war3.w3mod:'+name)
        if not path:
            continue
        gate = dict(tracks(raw[off+264:],periods)).get('KATV')
        if not gate or not any(v>0 for _,v in gate['keys']):
            continue
        key = additional('attachment', path)
        result.append(dict(key=key, label=text(label), oid=oid, joint=ids[oid][0], gate=gate))
    return result


def catalog_sources():
    catalog = {u['id']:u for u in read(REF/'wc3-placeholder/data/catalog.json')['units']}
    actors = {}
    effects = {}
    extra = collections.defaultdict(dict)
    metadata = {}
    def link(key, path):
        if not path or effects.setdefault(key, path) != path:
            raise ValueError('missing or ambiguous project key '+key)
    def additional(role, path):
        key = Path(path).stem.lower()
        if key in effects and effects[key] != path:
            key = Path(path).parent.name+'_'+key
        link(key, path)
        extra[role][key] = path
        return key

    models = read(WC/'models.json')
    for code, model in models.items():
        source = catalog[code]['assets']['modelHdMdxCasc']
        if source != catalog[model]['assets']['modelHdMdxCasc']:
            raise ValueError('field pack/source mismatch '+code)
        actors['wc3_'+code] = source
    art = read(WC/'hero-art/sources.json')
    for key, record in art['sources'].items():
        link(key, record['hd'] or record['sd'])
    projectiles = read(WC/'hero-particles/projectiles.json')
    for raw, key in projectiles['bindings'].items():
        if ':' in raw:
            code, slot = raw.split(':')
            weapon, = [w for w in catalog[code]['weapons'] if w['slot']==int(slot)]
            path = weapon['missileHdMdxCasc']
        else:
            row = art['ordinary'].get(raw) or art['spells'][raw]
            source, = row['art'][raw+'.missileart']
            path = art['sources'][source]['hd']
        if key != 'flight-'+Path(path).stem.lower():
            raise ValueError('flight key/source mismatch '+key)
        link(key, path)

    # wc3-vfx.py stores the exact source stem for each CombatModels key.
    # For spell anchors use the same HD spells directory and reject ambiguous
    # references. Weapon keys have a direct UnitWeapons slot or explicit override.
    resolver = BIRTH['models']['PrivateResolver']()
    for key, stem in read(VFX/'models.json').items():
        if key.startswith('wcfx_s'):
            path, = [p for p in resolver.by_stem[stem]
                     if p.startswith(HD+'abilities/spells/') and p.endswith('/'+stem+'.mdx')]
        elif key == 'wcfx_uhgyr':
            path = HD+'abilities/weapons/gyrocopter/gyrocoptermissile.mdx'
        else:
            path = next(w['missileHdMdxCasc'] for w in catalog[key[6:]]['weapons']
                        if w['weaponType'] not in ('normal','instant') and w['missileSpeed']>0
                        and w.get('missileHdMdxCasc'))
        if Path(path).stem != stem:
            raise ValueError('VFX key/source mismatch '+key)
        link(key, path)

    originals = mdx_files(actors.values())
    for code, form in read(WC/'birth/index.json')['forms'].items():
        if not form['model']:
            continue
        raw = chunks(originals[actors['wc3_'+code]].read_bytes())
        start, end = sequence_table(raw)[0][form['clip']]
        _, path = BIRTH['attachment'](raw, dict(startMs=start, endMs=end))
        if Path(path).stem != form['model']:
            raise ValueError('BirthLink mismatch '+code)
        additional('birth', path)
    moon = read(WC/'moon-well/index.json')
    for field in ('effect','caster'):
        additional('moonWell', HD+moon[field])
    for path in runpy.run_path(str(SCRIPTS/'wc3-worker-fx.py'))['SOURCES'].values():
        additional('worker', path)
    for key in ('miss','hit'):
        additional('impale', read(WC/'impale/index.json')[key]['source'])
    for key in ('point','unit','attackMarker'):
        additional('click', read(WC/'order-clicks/index.json')[key]['source'])
    for role in ('waypoints','rally'):
        for path in read(WC/(role+'/index.json'))['sources'].values():
            additional(role, path)
    additional('plague', catalog['uplg']['assets']['modelHdMdxCasc'])
    supplement(resolver, additional, metadata)
    metadata['attachments'] = {k:links for k,p in actors.items()
                               if (links:=attachments(originals[p],resolver,additional))}
    return actors, effects, extra, metadata


def attach_actor_emitters(bindings, actors, links, effects, files, extras):
    """Keep child and host clocks distinct. Terrain construction has its
    own BirthLink path, so only other positive KATV attachments belong here."""
    workers = read(WC/'worker-fx/index.json')
    wisps = workers['wisps']
    wisp = chunks(files[extras['worker']['entanglewisp']].read_bytes())
    root = wisp[b'BONE']
    size, = struct.unpack_from('<I', root)
    if struct.unpack_from('<Ii', root, 84)!=(0,-1):
        raise ValueError('changed entangled mine child rig')
    motion = dict(tracks(root[96:size], [v for v, in struct.iter_unpack('<I', wisp.get(b'GLBS', b''))]))
    children = set()
    for kind, refs in links.items():
        host = actors[kind]
        additions = []
        for ref in refs:
            if ref['key'] in extras['birth']:
                continue
            path = effects[ref['key']]
            child = bindings.get(path)
            if not child or not child['nodes']:
                continue
            slot = dict(**ref, clips=child['clips'], once=child['once'])
            for node in child['nodes']:
                if kind == 'wc3_egol' and path == extras['worker']['entanglewisp']:
                    # The existing worker export reads the same child bone
                    # directly from MDX. Its CORN pivot coincides with that bone.
                    if node['parent'] != 0 or node['parentPivot'] != node['pivot']:
                        raise ValueError('changed entangled mine emitter parent')
                    slot['wisp'] = wisps.index(ref['label'])
                    slot['motion'] = motion['KGTR']
                    slot['rotation'] = motion.get('KGRT')
                elif node['parent'] >= 0:
                    raise ValueError('new animated child attachment: '+path)
                additions.append(dict(node, attachment=slot))
                children.add(ref['key'])
        if not additions:
            continue
        if host not in bindings or not bindings[host]:
            data = chunks(files[host].read_bytes())
            clips,once = sequence_table(data)
            bindings[host] = dict(source=host, clips=clips, once=once, nodes=[])
        # Several unit forms share one host MDX. Never append the same
        # attachment twice or mutate another rawcode's independent binding.
        bindings[kind] = dict(bindings[host], nodes=bindings[host]['nodes']+additions)
    return sorted(children)


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    raw = PK/'raw'
    graphs = {s.lower():s for s in (raw/'files.txt').read_text().splitlines() if s and (raw/s).is_file()}
    actors, effects, extra, metadata = catalog_sources()
    sources = set(actors.values()) | set(effects.values())
    files = mdx_files(sources)
    audit = dict(missingModels=sorted(sources-set(files)), missingGraphs=[], missingParents=[])
    bindings = {p:model_binding(p, f, graphs, audit) for p, f in sorted(files.items())}
    index = dict(version=1, actors={}, effects={}, extra={})
    linked = attach_actor_emitters(bindings, actors, metadata['attachments'], effects, files, extra)
    index['extra']['actorAttachments'] = linked
    users = collections.defaultdict(lambda:collections.defaultdict(list))
    stats = dict(raw=len(graphs), sources=len(sources))
    for section, mapping in [('actors',actors),('effects',effects)]:
        for key, path in mapping.items():
            binding = bindings.get(key) if section == 'actors' else None
            binding = binding or bindings.get(path)
            if not binding or not binding['nodes']:
                continue
            index[section][key] = binding
            for graph in {n['path'] for n in binding['nodes']}:
                users[graph][section].append(key)
        stats[section] = dict(keys=len(mapping), bound=len(index[section]),
                              graphs=sum(section in groups for groups in users.values()))
    for role, values in extra.items():
        index['extra'][role] = [k for k in values if k in index['effects']]
    # Build the same base manifest on every run, then reconcile only the
    # additional hosts. The original set stays available for scope audits.
    audit.update(actors=actors,effects=effects,extras=extra,**metadata)
    audit['originalGraphs'] = sorted(users)
    beams=runpy.run_path(str(Path(__file__).with_name('build.py')))['lightning']()
    inputs=read(PK/'out/index.json')
    baseline=[dict(id=r['id'],path=r['path'],packed=bool(r['particles']),
                   references=r['path'] in users or r['path'] in beams.values()) for r in inputs]
    if sum(x['packed'] and not x['references'] for x in baseline)!=314:
        raise ValueError('Changed source scope for the 314 additional effects')
    audit['remaining']=[r['path'] for r in baseline if r['packed'] and not r['references']]
    for extension in ('hosts','actions','structures','casualties'):
        runpy.run_path(str(Path(__file__).with_name(extension+'.py')))['extend'](index,audit,list(graphs.values()))
    users.clear()
    for section in ('actors','effects'):
        for key,row in index[section].items():
            for node in row['nodes']:
                if node['path'] not in graphs:
                    raise ValueError('PKB outside the source manifest '+node['path'])
                if key not in users[node['path']][section]:
                    users[node['path']][section].append(key)
        stats[section].update(bound=len(index[section]),graphs=sum(section in groups for groups in users.values()))
    stats.update(linked=len(users), other=len(graphs)-len(users), missing=len(audit['missingGraphs']))
    index['stats'] = stats
    audit.update(stats=stats,
                 other=sorted(set(graphs.values())-set(users)), graphs=users)
    with TemporaryDirectory(dir=OUT) as tmp:
        for key, data in [('audit',audit),('index',index)]:
            path = Path(tmp)/(key+'.json')
            path.write_text(json.dumps(data, separators=(',', ':'), allow_nan=False, ensure_ascii=False))
            path.replace(OUT/path.name)
    print(stats)
    print('additional', {k:len(v) for k,v in index['extra'].items()})


if __name__ == '__main__':
    main()
