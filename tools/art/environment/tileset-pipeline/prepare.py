"""Curate conversion inputs and the import closure. Exclude player captures, built packages and caches."""
import argparse,hashlib,json,shutil,subprocess,tarfile,re,tempfile
from pathlib import Path

def sha(p):
 with p.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
def j(p):return json.loads(p.read_text())
def put(p,x):
 p.parent.mkdir(parents=True,exist_ok=True)
 p.write_text((x if isinstance(x,str)else json.dumps(x,ensure_ascii=False,indent=2))+'\n')
def cp(p,q):q.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,q)
def safe(name):
 if not name or Path(name).is_absolute() or any(c in name for c in ('\n','\r','\0','\\')) or set(name.split('/'))&{'','.','..'}:raise ValueError('Unsafe input path')
 return name
old=Path(__file__).resolve().parent
cli=argparse.ArgumentParser(description=__doc__)
cli.add_argument('--root',required=True,type=Path,help='checkout with local source library, map folder and extraction tool')
cli.add_argument('--atlas',required=True,type=Path,help='directory containing data/')
cli.add_argument('--requests',required=True,type=Path,help='private directory of sc2.txt and wc3.txt source requests')
cli.add_argument('--baseline',type=Path,default=old/'mac-reference.json')
cli.add_argument('--out',required=True,type=Path)
opts=cli.parse_args()
i=opts.root.resolve();a=opts.atlas.resolve();b=opts.out.resolve()
ref=i/'参考';lib=ref/'地貌/SC2-3.1.4'
b.mkdir(parents=True,exist_ok=False)
lock=j(opts.baseline)

jobs=j(old/'pipeline/jobs.json')
t=b/'skeleton'; atlas=b/'atlas/data'
for code,game in [('sc','SC2'),('wc','WC3')]:
 subset={k['record']for k in jobs if k['game']==game}
 rows=j(a/f'data/{code}-maps.json')
 selected=[m for m in rows['maps']if m['id']in subset]
 if {m['id']for m in selected}!=subset:raise ValueError('Missing records for '+game)
 put(atlas/f'{code}-maps.json',dict(maps=selected))
 cp(a/f'data/{code}-library.json',atlas/f'{code}-library.json')
 for m in selected:
  details=a/safe(m['detail']);cp(details,b/'atlas'/m['detail'])
  if game=='WC3':
   for attr in ('gridFile','objectFile'):
    rel=safe(j(details)[attr]);cp(a/rel,b/'atlas'/rel)
   p=Path('map/wc3')/safe(m['source']);cp(i/p,t/p)
for p in (old/'pipeline').rglob('*'):
 if p.is_file() and p.suffix in {'.py','.json'} and p.name!='patch-identity.json':
  cp(p,b/p.relative_to(old))
for rel in lock['sources']:
 safe(rel)
 if rel.startswith('tools/'):
  if sha(i/rel)!=lock['sources'][rel]:raise ValueError(rel)
  cp(i/rel,t/rel)
 else:
  path='jobs.json' if rel=='plan' else rel
  if sha(b/'pipeline'/path)!=lock['sources'][rel]:raise ValueError('Frozen pipeline differs '+path)
for rel in ('package.json','参考/tools/extract_wc3_casc.py','参考/tools/m3_to_glb.py','参考/tools/mdx_to_glb.py','参考/tools/w3x_inspect.py','参考/tools/m3lib/LICENSE','参考/tools/m3lib/m3.py','参考/tools/m3lib/structures.xml','参考/sc2-placeholder/data/casc_all_files.txt','参考/wc3-placeholder/data/casc_all_files.txt'):
 cp(i/rel,t/rel)
for rel in ('catalog.js','sources.js','scripts/extract.py','scripts/mesh.py','scripts/inspect_models.py','inventory/static.jsonl','inventory/model-meta.jsonl','inventory/campaign-meta.json'):
 cp(lib/rel,t/lib.relative_to(i)/rel)
def node_closure(files):
 seen=set()
 while files:
  f=files.pop().resolve()
  if f in seen:continue
  if not f.is_relative_to(i):raise ValueError(str(f))
  seen.add(f);cp(f,t/f.relative_to(i))
  src=re.sub(r'(?m)^import type\b[^\n]*','',f.read_text())
  for m in re.finditer(r'''(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.[^'"\s]+?)['"]''',src):
   q=(f.parent/m[1]).resolve()
   if q.is_file():files.append(q)
   else:raise FileNotFoundError(q)
 print('TS closure',len(seen))
node_closure([i/'scripts/wc3-scenery.mjs',i/'tools/art/environment/sc2maps/layout-check.mjs'])
for g in ('sc2','wc3'):
 path=b/'source'/(g+'-casc')
 paths=sorted({safe(k)for k in (opts.requests/(g+'.txt')).read_text().splitlines() if k})
 if not paths:raise ValueError('Empty request list '+g)
 if not all(k.startswith(('mods/','campaigns/') if g=='sc2' else 'war3.w3mod:')for k in paths):raise ValueError('Unexpected source namespace')
 path.mkdir(parents=True)
 with tempfile.TemporaryDirectory(dir=b)as stage:
  temp=Path(stage);req=temp/'members.txt';put(req,'\n'.join(paths))
  native=temp/'original';native.mkdir()
  subprocess.run([ref/'tools/casc_tool','batch',ref/(g+'-casc'),req,native],check=True)
  files={}
  with tarfile.open(path/'source.tar','w',format=tarfile.PAX_FORMAT) as out:
   for key in paths:
    current=native/key
    if not current.resolve().is_relative_to(native) or not current.is_file():raise ValueError(key)
    files[key]=sha(current)
    entry=tarfile.TarInfo(key);entry.size=current.stat().st_size
    with current.open('rb')as f:out.addfile(entry,f)
 put(path/'files.json',files)
 bootstrap=[k for k in sorted(files)if (g=='sc2' and k.startswith('mods/') and k.endswith('.xml')) or (g=='wc3' and k.endswith('.slk'))]
 put(path/'bootstrap.txt','\n'.join(bootstrap))
 print(g,'bootstrap',len(bootstrap))
put(b/'plan-lock.json',lock)
if any(x.is_symlink() or x.suffix in {'.bin','.webm','.mp4','.pem','.key','.env','.pyc'} or x.name in ['.work','.git']for x in b.rglob('*')):raise ValueError('Unexpected stage output')
print('Ready for private transfer',b)
