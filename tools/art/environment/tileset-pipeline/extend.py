"""Create a new immutable input revision with additional original members."""
from pathlib import Path
import sys,json,tarfile,shutil,hashlib
src,add,out=map(Path,sys.argv[1:4])
if out.exists():raise ValueError('Use a new revision')
shutil.copytree(src,out)
for patch in sorted(add.glob('*-casc')):
 dst=out/'source'/patch.name
 files=json.loads((dst/'files.json').read_text())
 index=json.loads((patch/'files.json').read_text())
 with tarfile.open(dst/'source.tar','a') as f,tarfile.open(patch/'source.tar','r:') as inc:
  seen=set()
  for t in inc:
   if t.name in files or not t.isreg() or '..' in Path(t.name).parts or t.name.startswith('/') or t.name in seen:raise ValueError(t.name)
   data=inc.extractfile(t).read()
   if hashlib.sha256(data).hexdigest()!=index[t.name]:raise ValueError(t.name)
   import io
   f.addfile(t,io.BytesIO(data));seen.add(t.name)
  if seen!=set(index):raise ValueError('incomplete revision')
 files.update(index)
 (dst/'files.json').write_text(json.dumps(files,sort_keys=True,indent=2)+'\n')
 print(patch.name,len(files))
