"""Local review suite, run only for requested terrain captures.

Run from the WC/SC root. Reuse the production recorders, scene catalog and
camera manifests. Nothing this script generates is required by the game.
"""
from pathlib import Path
import argparse
import subprocess
import os
import json
import sys

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
WC=HERE.parent/'wc3maps'
PLANS=HERE/'shots/benchmark'
WORK=ROOT/'.work/terrain-benchmarks'
OUT=ROOT/'outputs/terrain-benchmarks'

def command(*args,**env):
    subprocess.run(args,check=True,cwd=ROOT,env={**os.environ,**env})

def record(source,output,plan,revision=2,race=''):
    command('node',HERE/'record.mjs',source,output,plan,TERRAIN_ART=str(revision),KALDIR_ART='',BENCH_RACE=race)

def verify(path):
    command('ffmpeg','-nostdin','-v','error','-xerror','-i',path,'-f','null','-')

def inspect():
    command(sys.executable,'-B',HERE/'convert.py','--refresh')
    command(sys.executable,'-B',HERE/'effect_inventory.py')
    command(sys.executable,'-B',HERE/'benchmark_audit.py')

def shoot(which):
    if which in ('wc3','both'):
        for rev,name in ((1,'wc-1'),(2,'wc-final')):
            record('glacial',WORK/name,WC/'glacial-shots.json',rev)
    if which in ('sc2','both'):
        seen=set()
        for part in json.loads((PLANS/'reel.json').read_text())['parts']:
            folder=part['shot'].split('/')[0]
            if folder in seen:continue
            seen.add(folder)
            source=folder.removeprefix('film-')
            organic=source=='organic'
            record('meinhoff' if organic else source,WORK/folder,PLANS/(source+'.json'),race='zerg' if organic else '')
        record('meinhoff',WORK/'weather-proof',PLANS/'lightning.json')

def edit(which):
    if which in ('wc3','both'):
        command('node',HERE/'pair.mjs',WC/'glacial.edit.json',WORK/'wc-1',WORK/'wc-final',OUT/'wc3')
        verify(OUT/'wc3/comparison.mp4')
    if which in ('sc2','both'):
        command('node',HERE/'reel.mjs',PLANS/'reel.json',WORK,WORK,OUT/'sc2')
        for suffix in ('','-clean'):verify(OUT/'sc2'/('terrain-benchmarks'+suffix+'.mp4'))
        meta=WORK/'weather-proof/storm.json'
        if json.loads(meta.read_text())['settings']['clip']['peakFlash']<.1:
            raise ValueError('No lightning pulse in storm capture')
        final=OUT/'sc2/storm.mp4'
        command('ffmpeg','-nostdin','-y','-v','error','-i',meta.with_suffix('.webm'),'-vf','fps=30',
                '-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-an','-movflags','+faststart',final)
        final.with_suffix('.json').write_bytes(meta.read_bytes())
        verify(final)

def move():
    command('node',WC/'traverse.mjs')
    folder=WORK/'walk-final'
    dst=OUT/'wc3'
    dst.mkdir(exist_ok=True,parents=True)
    for file in folder.glob('*.json'):(dst/file.name).write_bytes(file.read_bytes())
    command('ffmpeg','-nostdin','-v','error','-y','-i',folder/'east.webm','-i',folder/'return.webm',
            '-filter_complex','[0:v]setpts=PTS-STARTPTS,fps=30[a];[1:v]setpts=PTS-STARTPTS,fps=30[b];[a][b]concat=n=2:v=1:a=0[m]',
            '-map','[m]','-an','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',dst/'walk.mp4')
    verify(dst/'walk.mp4')
    for stem in ('east-cross','blocked','ford'):
        command('ffmpeg','-nostdin','-v','error','-y','-i',folder/(stem+'.png'),'-frames:v','1','-q:v','2',dst/(stem+'.jpg'))

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('mode',choices=['inspect','capture','edit','walk','review'])
    cli.add_argument('--set',choices=['sc2','wc3','both'],default='both')
    args=cli.parse_args()
    if args.mode in ('inspect','review'):inspect()
    if args.mode=='review':command('npm','run','build')
    if args.mode in ('capture','review'):shoot(args.set)
    if args.mode in ('edit','review'):edit(args.set)
    if args.mode=='walk' or args.mode=='review' and args.set!='sc2':move()
    if args.mode in ('edit','review') and args.set!='wc3':
        command(sys.executable,'-B',HERE/'benchmark_audit.py')
    if args.mode=='review' and args.set=='both':
        command(sys.executable,'-B',HERE/'review.py')
