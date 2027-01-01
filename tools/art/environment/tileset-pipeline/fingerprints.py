"""Independently index the actual terrain packages without reading a previous run's checksum."""
from pathlib import Path
import sys,json,hashlib,argparse
SIZE=1024*1024

def fingerprint(root,entry):
    path=(root/entry['pack']).resolve()
    if not path.is_relative_to(root) or not path.is_file():raise ValueError('pack path')
    whole=hashlib.sha256();leaves=[]
    with path.open('rb') as f:
        while data:=f.read(SIZE):
            whole.update(data);leaves.append(hashlib.sha256(data).hexdigest())
    return dict(bytes=path.stat().st_size,sha256=whole.hexdigest(),blocks=leaves)

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('root',type=Path)
    cli.add_argument('lock',type=Path)
    cli.add_argument('output',type=Path)
    args=cli.parse_args()
    rows=json.loads(args.lock.read_text())['maps']
    index={entry['id']:fingerprint(args.root.resolve(),entry) for entry in rows}
    result={'blockSize':SIZE,'maps':index}
    with args.output.open('x') as f:json.dump(result,f,indent=2)
    print('read',sum(x['bytes'] for x in index.values()),'bytes from',len(index),'packs')
