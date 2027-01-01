"""One isolated working tree per batch. No network, uploads, game entry or publication."""
import argparse, sys, os, subprocess, traceback, time
from pathlib import Path
from bind import HERE,Library,sha,save,read

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,required=True)
    parser.add_argument('--atlas',type=Path,required=True,help='atlas data/ directory')
    parser.add_argument('--plan',type=Path,default=HERE/'jobs.json')
    parser.add_argument('--out',type=Path,required=True,help='new run directory')
    parser.add_argument('--build',action='store_true',help='register and build only in an isolated trial after every map passes')
    args=parser.parse_args()
    root,out,atlas=map(Path.resolve,(args.root,args.out,args.atlas))
    lib=Library(root,atlas,args.plan)
    if not lib.jobs:raise ValueError('Empty run')
    out.mkdir(parents=True,exist_ok=False)
    for sub in ('inputs','logs','audit'): (out/sub).mkdir()
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONHASHSEED='0')
    py=[sys.executable,'-B']
    sc=lib.tools/'sc2maps';wc=lib.tools/'wc3maps'
    def frozen():
        sources=[*HERE.glob('*.py'),*HERE.glob('sets/*.json'),HERE/'defaults.json']
        snapshot={str(p.relative_to(HERE)):sha(p)for p in sorted(sources)}
        snapshot['plan']=sha(args.plan)
        for tree in (sc,wc,lib.tools/'belshir'):
            for f in sorted(tree.iterdir()):
                if f.suffix in {'.py','.json','.mjs'}:snapshot[str(f.relative_to(root))]=sha(f)
        return snapshot
    def command(label,argv):
        with (out/'logs'/(label+'.log')).open('x') as stream:
            subprocess.run(argv,cwd=root,stdout=stream,stderr=subprocess.STDOUT,env=env,check=True)
    state={'phase':'pack','maps':[],'registered':False,'built':False}
    initial=frozen();save(out/'sources.json',initial);save(out/'plan.json',lib.jobs)
    def snapshot():save(out/'run.json',state)
    def failure(row):
        row.update(ok=False,error=traceback.format_exc().splitlines()[-1])
        (out/'logs'/(row.get('id','batch')+'.error.txt')).write_text(traceback.format_exc())
    for job in lib.jobs:
        key=job['id'];is_sc=job['game']=='SC2'
        row=dict(id=key,ok=False,stage='bind');state['maps'].append(row);snapshot()
        t=time.monotonic()
        try:
            if frozen()!=initial:raise ValueError('Unexpected source mutation')
            spec=lib.emit(job,out/'inputs')
            rec=read(out/'inputs'/(key+'.binding.json'))
            pack=root/'assets/environment'/('sc2-maps' if is_sc else 'wc3-maps')/key/(spec.get('version') or spec['revision'])/('scene.bin' if is_sc else 'terrain.bin')
            if not pack.resolve().is_relative_to(root):raise ValueError('External pack path')
            row.update(stage='pack',config=rec['config'],configSHA256=rec['configSHA256'],pack=str(pack.relative_to(root)),previous=sha(pack));snapshot()
            argv=[sc/'convert.py',key,'--pack-only'] if is_sc else [wc/'pack.py',lib.profile(job['game'],key)]
            command(key,py+argv)
            row.update(stage='source-audit',sha256=sha(pack));snapshot()
            native=read(root/'.work'/('sc2-maps/'+key+'-audit.json' if is_sc else 'terrain-benchmarks/'+key+'/audit.json'))
            save(out/'audit'/(key+'.native.json'),native)
            if is_sc:
                from check_sc import verify
                ledger=verify(root,rec,native,pack)
            else:
                sys.path.insert(0,str(root/'参考/tools'))
                from check_wc import verify
                ledger=verify(root,key,atlas.parent,out/'audit')
            if ledger['packSHA']!=row['sha256']:raise ValueError('Changed package')
            save(out/'audit'/(key+'.json'),ledger)
            row.update(stage='matched',ok=True)
        except Exception:failure(row)
        row['seconds']=round(time.monotonic()-t,2);snapshot()
        print(key,row['stage'],row.get('error','ok'),flush=True)
    last=frozen()
    state['changedInputs']=sorted(k for k in initial.keys()|last.keys() if initial.get(k)!=last.get(k))
    state['ok']=all(r['ok']for r in state['maps']) and not state['changedInputs']
    if args.build and state['ok']:
        try:
            games={j['game'] for j in lib.jobs}
            state['phase']='register';snapshot()
            if 'WC3' in games:command('register-wc',['node','--experimental-strip-types',wc/'register.mjs'])
            if 'SC2' in games:command('register-sc',py+[sc/'convert.py','--refresh'])
            state.update(registered=True,phase='build');snapshot()
            command('build',['npm','run','build'])
            state.update(built=True)
        except Exception:failure(state)
    state['phase']='complete' if state['ok'] else 'quarantine'
    snapshot()
    if not state['ok']:sys.exit(1)

if __name__=='__main__': main()
