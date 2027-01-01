"""Opt-in review for a completed isolated build. No extra game entry, no audio."""
import argparse,os,subprocess,sys
from pathlib import Path
from bind import read,save,sha

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    for flag in ('root','run','shots','out'):ap.add_argument('--'+flag,type=Path,required=True)
    args=ap.parse_args()
    root,run,shots,out=map(Path.resolve,(args.root,args.run,args.shots,args.out))
    if (root/'.git').exists() or (root/'.tileset-build').read_text().strip()!='isolated-tileset-v1':raise ValueError('Unmarked trial')
    state=read(run/'run.json')
    if not (state['ok'] and state['built'] and state['phase']=='complete'):raise ValueError('Require a complete batch build')
    plans=read(run/'plan.json')
    if not (root/'StarCraft3.html').samefile(root/'out/Faultline-Training-01.html'):raise ValueError('Unexpected game entry')
    todo=[]
    for job,row in zip(plans,state['maps'],strict=True):
        key=job['id']
        if key!=row['id'] or not row['ok'] or sha(root/row['pack'])!=row['sha256']:raise ValueError('Stale '+key)
        for mode in (['old','native'] if job['game']=='WC3' else ['native']):
            plan=shots/(key+('-native' if mode=='native' else '')+'.json')
            views=read(plan)
            if not views or len({v['name']for v in views})!=len(views):raise ValueError('Bad plan '+key)
            todo.append((key,mode,plan))
    out.mkdir(parents=True,exist_ok=False)
    for key,mode,plan in todo:
        dest=out/key/mode;dest.mkdir(parents=True)
        env=dict(os.environ,HD_TAKE='1')
        for k in ('TERRAIN_ART','KALDIR_ART','BENCH_RACE'):env.pop(k,None)
        if mode=='old':env['TERRAIN_ART']='1'
        with (dest/'capture.log').open('x') as log:
            proc=subprocess.run(['node',root/'tools/art/environment/sc2maps/record.mjs',key,dest,plan],cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT)
        (dest/'status').write_text(str(proc.returncode)+'\n')
        proc.check_returncode()
if __name__=='__main__':main()
