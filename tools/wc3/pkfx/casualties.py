"""PLACEHOLDER_WC3. Resolve fatal Specialart and timed SPN events offline.

Use the same local UnitFunc tables and model catalogue as the field. The
ordinary hit response does not own these models. SPL, SND and UBR events
are separate namespaces even when their last four characters match.
"""
import json
from pathlib import Path
import runpy
import struct

HERE = Path(__file__).resolve().parent
B = runpy.run_path(str(HERE/'bindings.py'))
C = runpy.run_path(str(B['SCRIPTS']/'wc3-catalog.py'))
HD, PK = B['HD'], B['PK']
FILES = PK/'reverse'
UNITS = C['RAW']  # The same UnitFunc text inputs as scripts/wc3-catalog.py
REPORT = PK/'casualties'


def model(name):
    path = name.lower().replace(chr(92), '/')
    return HD+path.removesuffix('.mdl').removesuffix('.mdx')+'.mdx'


def events(data):
    """Read only the original event timeline. Each key belongs to its clip."""
    buf = data.get(b'EVTS', b'')
    offset = 0
    while offset < len(buf):
        size, raw, oid, parent = struct.unpack_from('<I80sIi', buf, offset)
        offset += size
        tag, count, gid = struct.unpack_from('<4sIi', buf, offset)
        if tag != b'KEVT':
            raise ValueError('Missing KEVT at '+str(offset))
        offset += 12
        for t, in struct.iter_unpack('<I', buf[offset:offset+4*count]):
            yield B['text'](raw), oid, parent, gid, t
        offset += 4*count


def legacy_events(unit, data, clips, spawns):
    # Two HD models have a named SPN attachment with KATV=0 throughout
    # and no corresponding HD KEVT. Require the same rawcode, event ID,
    # exact child path and SD timeline. Never turn on arbitrary hidden ATCH.
    if unit['id'] not in ('hspt', 'Nbrn'):
        return
    source = unit['assets']['modelSdMdxCasc']
    sd = B['chunks']((FILES/source).read_bytes())
    death = B['sequence_table'](sd)[0]['Death']
    hd = clips['Death 1']
    for label, oid, parent, gid, tick in events(sd):
        if not label.startswith('SPN') or gid != -1 or parent != -1:
            continue
        fx = spawns.get(label[4:])
        if not fx:
            continue
        for raw in B['records'](data.get(b'ATCH', b'')):
            _, inner, name = struct.unpack_from('<II80s', raw)
            child = B['text'](raw[4+inner:4+inner+260])
            if B['text'](name) != label or not child or model(child) != fx:
                continue
            t = tick-death[0]
            if t < 0:
                # The Spell Breaker SPN is at 33 ms, outside every SD
                # clip. Both models put the fatal SNDXDSPB at Death+33.
                # Keep this repair distinct from a direct HD event.
                if unit['id'] != 'hspt' or not all(
                    any(n == 'SNDXDSPB' and at == start+tick for n, _, _, _, at in events(d))
                    for d, start in [(data, hd[0]), (sd, death[0])]):
                    continue
                t = tick
            if 0 <= t < hd[1]-hd[0]:
                pivot = B['xyz'](struct.unpack_from('<3f', sd[b'PIVT'], 12*oid), B['SCALE'])
                yield fx, dict(clip='Death 1', delay=t, pivot=pivot, label=label, adapted=source)


def undead_explosion(source, graphs):
    # UnitFunc points to this complete path. There is no stock HD MDX,
    # just the SD model and its HD PKB. Use the authored SD Birth duration
    # only if the graph is byte-identical to a stock, CORN-bound explosion.
    # Never substitute the separate _teen model or infer a node by basename.
    sd = source.replace(HD, 'war3.w3mod:')
    pkb = source[:-4]+'.pkb'
    ref = model('objects/spawnmodels/nightelf/nightelflargedeathexplode/nightelflargedeathexplode')
    reference = B['model_binding'](ref, FILES/ref, graphs, dict(missingParents=[], missingGraphs=[]))
    node, = reference['nodes']
    if pkb not in graphs or (PK/'raw'/pkb).read_bytes() != (PK/'raw'/node['path']).read_bytes():
        raise ValueError('Undead Specialart graph no longer matches reference')
    clips, once = B['sequence_table'](B['chunks']((FILES/sd).read_bytes()))
    return dict(source=sd, clips=clips, once=once, nodes=[dict(node, path=graphs[pkb],
                name='UndeadLargeDeathExplode')], adaptedFrom=ref)


def extend(index, audit, paths):
    graphs = {p.lower():p for p in paths}
    functions = C['parse_wc3_ini_files']([UNITS/(n+'unitfunc.txt') for n in
                                         ('human', 'orc', 'undead', 'nightelf', 'neutral', 'campaign')])
    spawns = {code.strip():model(r['Model']) for code,r in
              C['parse_slk'](FILES/'war3.w3mod:splats/spawndata.slk').items() if r.get('Model')}
    catalogue = {u['id']:u for u in C['read_table']('catalog')['units']}
    models, routes, effects, records = {}, {}, {}, {}
    active, ugc = set(), set()
    report = dict(overlaps=[], adaptations=[], skipped=[], models=records)
    actor_keys = set(audit['actors'])
    packs = B['read'](B['WC']/'ugc-base/index.json')['routes']
    stock = set(audit['actors'].values())
    report['unavailableHosts'] = []

    def resolve(source):
        if source in models:
            return models[source]
        binding = None
        if (FILES/source).is_file():
            binding = B['model_binding'](source, FILES/source, graphs, audit)
        elif source == model('objects/spawnmodels/undead/undeadlargedeathexplode/undeadlargedeathexplode'):
            binding = undead_explosion(source, graphs)
            report['adaptations'].append(dict(source=source, sd=binding['source'],
                                                template=binding['adaptedFrom'], reason='SD-Birth-HD-PKB'))
        if not binding or not binding['nodes'] or 'Birth' not in binding['clips']:
            models[source] = None
            return
        if any(n['parent'] != -1 for n in binding['nodes']):
            raise ValueError('Spawn effect requires child skeleton '+source)
        models[source] = binding
        return binding

    def register(source, binding):
        key = 'casualty-'+Path(source).stem
        if records.setdefault(key, source) != source:
            raise ValueError('Ambiguous casualty model '+key)
        effects[key] = binding
        (active if kind in actor_keys else ugc).add(key)
        return key

    for code, unit in sorted(catalogue.items()):
        kind = 'wc3_'+code
        host = unit['assets']['modelHdMdxCasc']
        if not host or not (FILES/host).is_file():
            continue
        if host not in stock and host.removeprefix(HD).removesuffix('.mdx').replace('/', chr(92)) not in packs:
            report['unavailableHosts'].append(code)
            continue
        if kind in actor_keys and audit['actors'][kind] != host:
            raise ValueError('Casualty host mismatch '+kind)
        row = {}
        special = functions.get(code, {}).get('specialart')
        if special:
            source = model(special)
            binding = resolve(source)
            if binding:
                row['special'] = register(source, binding)
                if unit['isStructure']:
                    row['site'] = True
            else:
                report['skipped'].append(dict(code=code, special=special, reason='no HD particle model'))
        data = B['chunks']((FILES/host).read_bytes())
        clips = B['sequence_table'](data)[0]
        existing = {n['path'] for n in index['actors'].get(kind, {}).get('nodes', [])}
        if code == 'uarb':
            # The same stock air barge is shipped with the classic skeleton.
            # SD SNDXDUAB and HD CORN start on the first tick of equally
            # long Death clips. Spawn once at the HD body pivot.
            sd = unit['assets']['modelSdMdxCasc']
            classic = B['chunks']((FILES/sd).read_bytes())
            a,b = clips['Death 1']
            x,y = B['sequence_table'](classic)[0]['Death']
            original = B['model_binding'](host, FILES/host, graphs, audit)
            node, = [n for n in original['nodes'] if n['name']=='UndeadAirBargeDeath']
            if b-a != y-x or node['pivot'] != node['parentPivot'] or not any(
                    name=='SNDXDUAB' and at==x for name, _, _, _, at in events(classic)):
                raise ValueError('Air barge death timeline changed')
            route = 'ugc:'+host.removeprefix(HD).removesuffix('.mdx').replace('/', chr(92))
            if not any(n['path']==node['path'] for n in index['actors'].get(route, {}).get('nodes', [])):
                binding = dict(source=host, clips={'Birth':[a,b]}, once=['Birth'],
                               nodes=[dict(node, parent=-1, rule='Always=on')])
                key = register(host, binding)
                row['events'] = [dict(key=key, clip='Death', delay=0, pivot=[0,0,0], label='SNDXDUAB')]
                report['adaptations'].append(dict(code=code, source=host, sd=sd, reason='SD rig, HD body pivot'))
        triggers = []
        for label, oid, parent, gid, t in events(data):
            if not label.startswith('SPN') or label[4:] not in spawns:
                continue
            source = spawns[label[4:]]
            for clip, (a,b) in clips.items():
                if not (a <= t <= b and clip.lower().startswith(('death','dissipate'))):
                    continue
                if not resolve(source):
                    continue
                if parent >= 0 or gid >= 0:
                    raise ValueError('Animated SPN origin requires sampling '+host)
                pivot = B['xyz'](struct.unpack_from('<3f', data[b'PIVT'], oid*12), B['SCALE'])
                triggers.append((source, dict(label=label, clip=clip, delay=t-a, pivot=pivot)))
        if not triggers:
            triggers.extend(legacy_events(unit, data, clips, spawns))
        for source, trigger in triggers:
            binding = resolve(source)
            if not binding:
                continue
            if any(n['path'] in existing for n in binding['nodes']):
                report['overlaps'].append(dict(code=code, source=source, **trigger))
                continue
            if 'adapted' in trigger:
                report['adaptations'].append(dict(code=code, source=source, **trigger))
            row.setdefault('events', []).append(dict(key=register(source, binding),
                clip=trigger['clip'], delay=trigger['delay'], pivot=trigger['pivot'], label=trigger['label']))
        if row:
            row['model'] = host.removeprefix(HD).removesuffix('.mdx')
            routes[kind] = row

    index['effects'].update(effects)
    index['casualties'] = routes
    index['extra']['casualties'] = sorted(active)
    index['extra']['casualtiesUGC'] = sorted(ugc-active)
    report['stats'] = dict(stock=len(set(routes) & actor_keys), mapOnly=len(set(routes)-actor_keys),
                           effects=len(effects), events=sum(len(r.get('events', [])) for r in routes.values()))
    audit['casualties'] = report
    REPORT.mkdir(parents=True, exist_ok=True)
    (REPORT/'audit.json').write_text(json.dumps(dict(**report, routes=routes), indent=2))
    print('Casualty bindings', report['stats'])
