"""Read every generated track back, including each frame boundary and ID."""
from pathlib import Path
from collections import Counter
from hashlib import sha256
import json
import os
import subprocess
import sys
from tempfile import TemporaryDirectory
import numpy as np

ROOT=Path(__file__).resolve().parent.parents[3]
WORK=ROOT/'.work/pkfx-all'
RESULT=WORK/'out'
REPORT=WORK/'compiler/validation.json'


def check(value, message):
    if not value:
        raise ValueError(message)


def verify(row, path, i):
    check(row['path']==path and row['id']==i, 'manifest mismatch')
    check(row['fps']==30 and row['ticks']==2*len(row['frames']), 'sampling clocks')
    check(0<row['stop']<len(row['frames']), 'gate outside clip')
    check(not row['tailClipped'] and row['frames'][-1]==0, 'tail not fully extinguished')
    check(row['invalid']==0 and not row.get('error'), 'compiler issue')
    check(row['peak']==max(row['frames']) and row['particles']==sum(row['frames']), 'frame sum')
    check(all(isinstance(v,int) and v>=0 for v in row['frames']), 'negative frame length')
    if row['looping']:
        check(0<=row['loopStart']<row['stop'],'invalid loop interval')
    source=WORK/'raw'/path
    binfile=RESULT/f'{i}.bin'
    check(binfile.stat().st_size==80*row['particles'], 'unexpected byte count')
    info=dict(id=i,path=path,status=row['status'],bytes=binfile.stat().st_size,
              sourceDigest=sha256(source.read_bytes()).hexdigest())
    renderers=row['renderers']
    if not renderers:
        check(not row['particles'] and row['status'] in ('partial','empty'), 'unrenderable graph reported as visible')
        return info
    check(row['status']=='ok' and row['particles'] and not row['unsupported'], 'unsupported or empty visual graph')
    raw=np.memmap(binfile,dtype='<f4',mode='r').reshape(-1,20)
    info['packetDigest']=sha256(raw).hexdigest()
    check(np.isfinite(raw).all(),'non-finite particle output')
    check((raw[:,5:7]>0).all(),'nonpositive extent')
    check(((raw[:,:2]>=0)&(raw[:,:2]==np.trunc(raw[:,:2]))).all(),'invalid particle ID')
    check(raw[:,0].max()<len(renderers),'renderer index outside table')
    counts=np.bincount(raw[:,0].astype('int32'),minlength=len(renderers))
    check(counts.tolist()==[r['rendered'] for r in renderers],'renderer count')
    for r in renderers:
        check(r['nx']>0 and r['ny']>0,'invalid atlas')
        check(r['kind'] in ('Billboard','Ribbon','Distortion'),'unknown renderer kind')
        check(0<=r['layer']<row['slots'],'orphaned renderer')
    # Knot records must stay contiguous by renderer, and particle IDs
    # increase within a layer apart from the start of a fresh frame.
    next_is_new=np.zeros(len(raw)+1,dtype=bool)
    next_is_new[np.cumsum(row['frames'])]=True
    broken=(raw[1:,0]<raw[:-1,0])|((raw[1:,0]==raw[:-1,0])&(raw[1:,1]<=raw[:-1,1]))
    check(not np.any(broken&~next_is_new[1:-1]),'particle order')
    info['peakPosition']=float(np.abs(raw[:,2:5]).max())
    info['peakSize']=float(raw[:,5:7].max())
    info['layersWithOutput']=int(np.count_nonzero(counts))
    return info


def repeat(report,items):
    build=WORK/'compiler'
    # Never replace the live export during the independent replay.
    with TemporaryDirectory(dir=build) as tmp:
        root=Path(tmp)
        (root/'raw').symlink_to(WORK/'raw',target_is_directory=True)
        (root/'out').mkdir()
        env=dict(os.environ,DOTNET_CLI_TELEMETRY_OPTOUT='1',DOTNET_CLI_HOME=str(build/'home'),
                 DOTNET_NOLOGO='1',DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE='1')
        subprocess.run([Path.home()/'.dotnet/dotnet',build/'bin/Release/net8.0/PkCompiler.dll'],
                       cwd=root,check=True,env=env)
        checksum=sha256((root/'out/index.json').read_bytes()).hexdigest()
        bad=[]
        for x in items:
            path=root/'out'/f"{x['id']}.bin"
            if x['bytes']!=path.stat().st_size or (x['bytes'] and x['packetDigest']!=sha256(path.read_bytes()).hexdigest()):
                bad.append(x['id'])
        result=dict(indexDigest=checksum,indexMatches=checksum==report['indexDigest'],files=len(items),bad=bad)
        (build/'repeat.json').write_text(json.dumps(result)+'\n')
        print(result)
        check(not bad and result['indexMatches'],'independent replay mismatch')


def main():
    paths=(WORK/'raw/files.txt').read_text().splitlines()
    manifest=(RESULT/'index.json').read_bytes()
    rows=json.loads(manifest)
    check(len(set(paths))==len(paths)==len(rows)==833,'833 distinct inputs required')
    items=[]
    failed=[]
    for i,(row,path) in enumerate(zip(rows,paths)):
        try:
            items.append(verify(row,path,i))
        except Exception as exc:
            failed.append(dict(id=i,path=path,error=str(exc)))
    report=dict(indexDigest=sha256(manifest).hexdigest(),inputs=len(rows),
        processed=len(items),status=Counter(x['status']for x in items),
        renderers=Counter(r['kind']for row in rows for r in row['renderers']),
        layersWithOutput=sum(x.get('layersWithOutput',0) for x in items),
        bytes=sum(x['bytes']for x in items),particles=sum(x['particles']for x in rows),
        samples=sum(len(x['frames'])for x in rows),dualSteps=sum(x['ticks']*2 for x in rows),
        unsupported=Counter(reason for x in rows for reason in x['unsupported']),failed=failed)
    print(json.dumps(report,ensure_ascii=False))
    report['inputsDetail']=items
    REPORT.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    check(not failed,'see '+str(REPORT))
    if '--repeat' in sys.argv:
        repeat(report,items)


if __name__=='__main__':
    main()
