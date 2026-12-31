"""Produce a private per-source decision log. No client originals in Git."""
from collections import Counter, defaultdict
import csv
from hashlib import sha256
import json
from pathlib import Path

WORK = Path(__file__).resolve().parents[3]/'.work/pkfx-all'
read = lambda key: json.loads((WORK/key).read_text())


def audit():
    source = read('bindings/audit.json')
    owners = read('owners.json')
    report = read('report.json')
    expected = set(source['remaining'])
    assert len(report)==833 and sum(r['packed'] for r in report)==823 and len(expected)==314
    mapped = [r for r in report if r['packed'] and r['references']]
    by_hash = defaultdict(list)
    def digest(r):
        return sha256((WORK/'raw'/r['path']).read_bytes()).hexdigest()
    for r in mapped:
        by_hash[digest(r)].append(r['id'])
    def group(r):
        path,refs = r['path'],r['references']
        if refs:
            keys = {item.split('/',1)[1] for item in refs}
            if keys.issubset(source['structures']['missingSocket']):
                return '缺指定挂点'
            if keys.issubset(source['structures']['fallbackOnly']):
                return '月井备用'
            route = source['actionEvidence'].get(path,{}).get('route')
            if route=='explicit-ability-id-only':
                return '仅原技能编号'
            if route=='stock-model-and-slot' or all(k.startswith('ugc:') for k in keys):
                return '仅原地图模型'
            if all(k.startswith('prop-') for k in keys):
                return '地图摆件'
            if all(k.startswith('portrait-') for k in keys):
                return '通讯头像'
            return '战场与界面'
        if by_hash[digest(r)]:
            return '与已绑定原件相同'
        if '_teen.w3mod:' in path or '_china.' in path:
            return '独立地区变体'
        if ':environment/weather/' in path:
            return '无对应原地图天气事件'
        if not owners[path]:
            return '未找到引用此图的原始节点'
        if path in source['actionEvidence'] and ':abilities/' in path:
            return '无有效技能事件或射手'
        return '无对应载入模型或动作'
    rows = []
    for r in report:
        path = r['path']
        if path not in expected:
            continue
        rows.append([r['id'],path,group(r),' | '.join(sorted(set(r['references']))),
                     ' | '.join(sorted({n['model'] for n in owners[path]})),
                     ','.join(str(i) for i in by_hash[digest(r)] if i!=r['id'])])
    assert len(rows)==314 and len(mapped)-509==sum(bool(row[3]) for row in rows)
    with (WORK/'coverage.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(['编号','PKB 原路径','处理结果','当前版本绑定','原始模型引用','相同原件编号'])
        writer.writerows(rows)
    stats=dict(linked=len(mapped),added=len(mapped)-509,unbound=823-len(mapped),
               decisions=Counter(r[2] for r in rows))
    (WORK/'coverage.json').write_text(json.dumps(stats,ensure_ascii=False,indent=2))
    print(stats)


if __name__=='__main__':
    audit()
