"""Read back the private input directory and all source archive members. No map outputs are read."""
import hashlib, json, sys, tarfile
from pathlib import Path
def digest(stream):
    return hashlib.file_digest(stream,'sha256').hexdigest()
def collect(folder):
    result={}
    for p in sorted(folder.rglob('*')):
        if p.is_symlink():raise ValueError('Unexpected link')
        if not p.is_file():continue
        if p.name=='source.tar':
            members={}
            with tarfile.open(p,'r:')as t:
                for x in t:
                    if not x.isreg() or x.name in members:raise ValueError(x.name)
                    members[x.name]=digest(t.extractfile(x))
            if not members or members!=json.loads(p.with_name('files.json').read_text()):
                raise ValueError('Source archive verification failed '+str(p))
        else:
            with p.open('rb')as f:
                result[p.relative_to(folder).as_posix()]=digest(f)
    return result
if __name__=='__main__':
    print(json.dumps(collect(Path(sys.argv[1])),sort_keys=True,indent=2))
