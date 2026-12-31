"""Reconcile PKB paths with original model nodes, including variant mounts."""
from pathlib import Path
from collections import defaultdict
import json
import runpy
import struct

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WORK = ROOT/'.work/pkfx-all'
BASE = WORK/'reverse'
READ = runpy.run_path(str(HERE/'bindings.py'))


def entries():
    for row in (ROOT/'参考/wc3-placeholder/data/casc_all_files.txt').read_text().splitlines():
        parts = row.split(maxsplit=1)
        if len(parts) == 2 and parts[1].endswith(('.mdx','.slk')):
            yield parts[1]


def owners():
    BASE.mkdir(parents=True,exist_ok=True)
    paths = sorted(set(entries()))
    missing = [p for p in paths if not (BASE/p).is_file()]
    if missing:
        runpy.run_path(str(ROOT/'scripts/wc3-birth-fx.py'))['extract'](BASE,missing)
    (BASE/'files.txt').write_text('\n'.join(paths)+'\n')
    graphs = (WORK/'raw/files.txt').read_text().splitlines()
    graph_set = set(graphs)
    result = defaultdict(list)
    records = READ['records']
    for path in paths:
        file = BASE/path
        blob = file.read_bytes()
        if path.endswith('.slk'):
            continue
        if b'CORN' not in blob or blob[:4]!=b'MDLX':
            continue
        for raw in records(READ['chunks'](blob).get(b'CORN',b'')):
            offset = 4+struct.unpack_from('<I',raw,4)[0]+32
            key = READ['text'](raw[offset:offset+260]).lower().replace('\\','/').removesuffix('.pkfx')+'.pkb'
            mount = path.rsplit(':',1)[0]+':'
            graph = mount+key
            if graph not in graph_set and '_teen.w3mod:' in mount:
                graph = mount.replace('_teen.w3mod:','')+key
            if graph in graph_set:
                result[graph].append(dict(model=path,node=READ['text'](raw[8:88])))
    details = {p:result[p] for p in graphs}
    (WORK/'owners.json').write_text(json.dumps(details,separators=(',',':')))
    print('Scanned',len(paths),'files,',sum(bool(v) for v in details.values()),'PKBs referenced by MDX')


if __name__=='__main__':
    owners()
