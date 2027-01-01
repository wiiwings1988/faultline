"""Compile authored material response and optional map-local accents.

Identifiers come from map XML, not from an assumed order of terrain slots.
Physics tags are provisional defaults. Unlabelled brushes must be assigned
before export. A scene is allowed to have no landmark additions.
"""
import json
import math
from pathlib import Path

RULES=json.loads(Path(__file__).with_name('snow-materials.json').read_text())

def factor(value,label):
    if type(value) not in (float,int) or not 0<=value<=1:
        raise ValueError(f'{label} must be between 0 and 1')
    return value

def resolve_tiles(tiles,catalog,options):
    override=options.get('tiles',{})
    stale=override.keys()-set(tiles)
    if stale:raise ValueError('Unknown texture overrides '+str(sorted(stale)))
    rows=[]
    for name in tiles:
        physics=catalog['tiles'].get(name,{}).get('physics','')
        if name in override:role,source=override[name],'profile'
        elif name in RULES['tiles']:role,source=RULES['tiles'][name],'brush'
        elif physics in RULES['physics']:role,source=RULES['physics'][physics],'physics'
        else:role,source=None,'unassigned'
        if role is not None and role not in RULES['ground']:raise ValueError('Unknown material '+str(role))
        rows.append(dict(name=name,physics=physics,role=role,source=source,
                         retention=factor(RULES['ground'][role],role) if role else None))
    return rows

def compile_finish(spec,tiles,catalog):
    cfg=spec.get('snow',{})
    if cfg.keys()-{'tiles','cliff','seed','objects','prefixes'}:raise ValueError('Unknown snow setting '+spec['id'])
    rows=resolve_tiles(tiles,catalog,cfg)
    missing=[v['name']for v in rows if not v['role']]
    if missing:raise ValueError('Assign snow.tiles for '+', '.join(missing))
    if len(tiles) not in ((8,16) if spec.get('adapter') in ('extended','endion') else (8,)):
        raise ValueError('Incompatible ground palette')
    overrides=cfg.get('objects',{})
    if overrides.keys()-RULES['objects'].keys():raise ValueError('Unknown snow object role')
    objects={k:factor(v,k) for k,v in (RULES['objects']|overrides).items()}
    prefixes=RULES['prefixes']|cfg.get('prefixes',{})
    for prefix,role in prefixes.items():
        if not prefix or prefix.lower()!=prefix or role not in objects:raise ValueError('Invalid source binding '+prefix)
    seed=cfg.get('seed',spec.get('seed',8843))
    if type(seed)!=int or not 0<=seed<2**32:raise ValueError('Invalid snow seed')
    accents=spec.get('crystals',[])
    w,h=spec['size']
    for row in accents:
        if len(row)!=4 or not all(type(v) in (float,int) and math.isfinite(v) for v in row):
            raise ValueError('Invalid crystal placement')
        x,y,z,r=row
        if not (0<=x<w and 0<=y<h and 0<=z<=16 and 0<r<=3):raise ValueError('Crystal outside survey '+str(row))
    return dict(revision=RULES['version'],seed=seed,ground={v['name']:v['retention']for v in rows},
                cliff=factor(cfg.get('cliff',.82),'cliff'),objects=objects,
                prefixes=sorted(prefixes.items(),key=lambda t:-len(t[0])),crystals=accents,
                legacyQuery=spec.get('legacyArtQuery')),rows

def check_anchors(finish,layout,raw):
    # Raw layout is a row-major 16 world-unit half-tile lattice, north first.
    w,h=layout['columns'],layout['rows']
    for x,y,_,_ in finish['crystals']:
        if raw[(h-1-int(y*2))*w+int(x*2)]:
            raise ValueError(f'Crystal on a walking cell at {x}, {y}')

