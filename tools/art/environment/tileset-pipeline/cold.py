"""Linux, offline source pack -> fresh layouts + source-checked terrain binaries.
Run from an isolated directory. Existing directories are never recycled.
"""
from pathlib import Path
from time import time,monotonic
import os,subprocess,hashlib,json,sys,shutil,platform,argparse,traceback

def save(p,x):
    q=p.with_suffix('.tmp')
    q.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n');q.replace(p)
def read(p):return json.loads(p.read_text())
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def need(cond,msg):
    if not cond:raise ValueError(msg)
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('inputs',type=Path)
    ap.add_argument('dest',type=Path)
    a=ap.parse_args()
    src,dest=a.inputs.resolve(),a.dest.resolve()
    here=Path(__file__).resolve().parent
    need(platform.system()=='Linux','Run on Linux')
    need(not dest.exists() and not dest.is_relative_to(src),'Need fresh destination outside inputs')
    dest.mkdir(parents=True);start=monotonic()
    root=dest/'client';logs=dest/'evidence';logs.mkdir()
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONHASHSEED='0',OPENBLAS_NUM_THREADS='1',NODE_DISABLE_COMPILE_CACHE='1',OMP_NUM_THREADS='1')
    for k in ['TMPDIR','XDG_CACHE_HOME']:
        loc=dest/k.lower();loc.mkdir();env[k]=str(loc)
    state=dict(startUTC=time(),stage='prepare',ok=False,system=platform.uname()._asdict(),python=sys.version,commands=[])
    def record():save(logs/'cold.json',state)
    def command(tag,argv):
        state['stage']=tag;record();t=monotonic()
        with (logs/(tag+'.log')).open('x') as f:
            rc=subprocess.run(argv,cwd=root,env=env,stdout=f,stderr=subprocess.STDOUT).returncode
        state['commands'].append([tag,rc,round(monotonic()-t,3)]);record()
        print(tag,'exit',rc,flush=True)
        if rc:raise RuntimeError('see '+tag+'.log')
    try:
        need(not any(p.is_symlink()for p in src.rglob('*')),'symlinks are not portable inputs')
        skeleton=src/'skeleton'
        for name in ['assets','.git','.work','out','node_modules','参考/地貌/SC2-3.1.4/raw','参考/sc2-placeholder/raw','参考/wc3-placeholder/raw']:
            need(not (skeleton/name).exists(),'nonempty input '+name)
        need(not list(skeleton.rglob('*.bin')),'pre-existing binary package')
        lock=read(src/'plan-lock.json');pipe=src/'pipeline'
        for k,h in lock['sources'].items():
            f=pipe/'jobs.json' if k=='plan' else (skeleton if k.startswith('tools/') else pipe)/k
            need(sha(f)==h,'changed '+k)
        shutil.copytree(skeleton,root)
        ref=root/'参考';tools=ref/'tools'
        for k in ('mpq_tool','casc_tool'):
            shutil.copy2(here/'compat'/k,tools/k)
            (tools/k).chmod(0o700)
        (root/'.tileset-build').write_text('isolated-tileset-v1\n')
        state.update(cold=True,emptyOnEntry=['.work','assets','out','node_modules','terrain raw','placeholder raw','tmp','XDG cache'],
                     inputsSHA256=sha(src/'plan-lock.json'),adapterHashes={n:sha(tools/n)for n in ['mpq_tool','casc_tool']})
        record()
        command('python',[sys.executable,here/'compat/check_python.py'])
        command('node',['node','--version'])
        for game in ('sc2','wc3'):
            store=ref/(game+'-casc');original=src/'source'/store.name
            shutil.copytree(original,store)
            command('source-'+game,[tools/'casc_tool','batch',store,store/'bootstrap.txt',ref/(game+'-placeholder')/'raw'])
            if game=='sc2':
                # The native palette and cliff reader open library originals directly.
                # Rebuild that read-only library every run, before starting the packer.
                keys=sorted(read(store/'files.json'))
                request=store/'terrain-inputs.txt'
                request.write_text('\n'.join(keys)+'\n')
                command('source-terrain',[tools/'casc_tool','batch',store,request,ref/'地貌/SC2-3.1.4/raw'])
                state['terrainOriginalFiles']=len(keys)
        need(not (root/'.work').exists(),'stale survey or converter cache')
        command('survey',['node','--experimental-strip-types','scripts/wc3-scenery.mjs'])
        survey=read(root/'.work/wc3/scenery/audit.json')
        need(not survey['failures'],'scenery extraction failures')
        state['survey']=[r['key']for r in survey['summary']]
        command('convert',[sys.executable,'-B',pipe/'run.py','--root',root,'--out',logs/'run','--atlas',src/'atlas/data'])
        run=read(logs/'run/run.json');expected={m['id']:m for m in lock['maps']}
        need(run['ok'] and read(logs/'run/sources.json')==lock['sources'],'source or batch drift')
        need(set(m['id']for m in run['maps'])==set(expected),'selection mismatch')
        results=[]
        for row in run['maps']:
            ident=row['id'];base=expected[ident]
            need(row['previous'] is None and row['ok'] and row['stage']=='matched','stale package')
            actual=sha(root/row['pack'])
            need(actual==row['sha256'] and row['configSHA256']==base['configSHA256'],'pack or config drift')
            results.append(dict(id=ident,matchedBytes=actual==base['sha256'],linux=actual,local=base['sha256']))
        state.update(stage='compared',ok=True,byteIdentical=all(r['matchedBytes']for r in results),results=results)
    except Exception:
        state['error']=traceback.format_exc()
        raise
    finally:
        state['seconds']=round(monotonic()-start,3);record()
    print('final binary comparisons',[(x['id'],x['matchedBytes'])for x in results])
    if not state['byteIdentical']:sys.exit(2)
if __name__=='__main__':main()
