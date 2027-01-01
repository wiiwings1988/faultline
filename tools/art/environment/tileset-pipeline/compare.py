"""Compare two independently read package inventories and decoded WC3 placements."""
from pathlib import Path
import argparse,hashlib,json,gzip,sys
def j(p):return json.loads(p.read_text())
def digest(data):return hashlib.sha256(data).hexdigest()
def summarize(baseline,candidate,expected,source_scenery,remote_scenery):
    left,right,lock=map(j,(baseline,candidate,expected))
    keys={r['id']for r in lock['maps']}
    if set(left['maps'])!=keys or set(right['maps'])!=keys or left['blockSize']!=right['blockSize']:
        raise ValueError('Package selections or block sizes differ')
    rows=[]
    for entry in lock['maps']:
        key=entry['id'];a,b=left['maps'][key],right['maps'][key]
        blocks=(a['bytes']+left['blockSize']-1)//left['blockSize']
        rows.append(dict(id=key,config=entry['config'],localSHA=a['sha256'],cloudSHA=b['sha256'],
            bytes=b['bytes'],blockCount=blocks,blockMatchCount=sum(x==y for x,y in zip(a['blocks'],b['blocks'])),
            ok=a==b and a['sha256']==entry['sha256'] and blocks==len(a['blocks']) and blocks>0))
    layers=[]
    if source_scenery or remote_scenery:
        if not source_scenery or not remote_scenery:raise ValueError('Supply both scenery directories')
        for remote in sorted(remote_scenery.glob('*.gz')):
            local=source_scenery/remote.name
            x,y=local.read_bytes(),remote.read_bytes()
            u,v=gzip.decompress(x),gzip.decompress(y)
            layers.append(dict(key=remote.name,compressedIdentical=x==y,bytes=len(v),
                localDecodedSHA=digest(u),cloudDecodedSHA=digest(v),ok=u==v))
        expected_count=sum(x['config'].startswith('WC3-')for x in rows)
        if len(layers)!=expected_count:raise ValueError('Wrong number of scenery sidecars')
    return dict(ok=bool(rows) and all(r['ok']for r in rows+layers),maps=rows,scenery=layers,
                blockSize=left['blockSize'],bytes=sum(x['bytes']for x in rows))
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    for name in ['local','cloud','lock','output']:ap.add_argument(name,type=Path)
    ap.add_argument('--local-scenery',type=Path)
    ap.add_argument('--cloud-scenery',type=Path)
    a=ap.parse_args()
    summary=summarize(a.local,a.cloud,a.lock,a.local_scenery,a.cloud_scenery)
    with a.output.open('x')as stream:json.dump(summary,stream,ensure_ascii=False,indent=2)
    for row in summary['maps']:print(row['id'],row['blockMatchCount'],'/',row['blockCount'],row['ok'])
    if not summary['ok']:sys.exit(1)
