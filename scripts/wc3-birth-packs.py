"""PLACEHOLDER_WC3. Keep standalone GLBs for art work. Share identical PNGs for play."""
import gzip
import json
from pathlib import Path
import runpy
import struct
from tempfile import TemporaryDirectory

birth = runpy.run_path(str(Path(__file__).with_name('wc3-birth.py')))
Builder = birth['mdx'].GlbBuilder
source = birth['out']


def read(path):
    blob = gzip.decompress(path.read_bytes())
    size, = struct.unpack_from('<I',blob,12)
    doc = json.loads(blob[20:20+size])
    data = blob[28+size:]
    def buffer(view):
        start = view.get('byteOffset',0)
        return data[start:start+view['byteLength']]
    return doc, [buffer(v) for v in doc['bufferViews']]


def textures(doc, views):
    for i, texture in enumerate(doc['textures']):
        image = doc['images'][texture['source']]
        yield i, (image['name'],views[image['bufferView']])


def write(path, data):
    path.write_bytes(gzip.compress(data,compresslevel=3,mtime=0))


def main():
    data = json.loads((source/'index.json').read_text())
    host = json.loads((source.parent/'models.json').read_text())
    output = source / 'packs'
    output.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=output) as tmp:
        folder = Path(tmp)
        for race, (id_,_,_) in birth['models']['catalog'].BASES.items():
            codes = {k for k,u in birth['models']['catalog'].melee_units().items() if u['race']==race}
            forms = {c:f for c,f in data['forms'].items() if c in codes}
            rigs = {f['model']:data['rigs'][f['model']] for f in forms.values() if f['model']}
            sheet = Builder()
            shared = {}
            for key in rigs:
                hosts = {host[c] for c,f in forms.items() if f['model']==key}
                # Only a link with one unambiguous parent can borrow that
                # parent's textures. The NE and Undead portals have many.
                parent = {}
                if len(hosts)==1:
                    doc,views = read(source.parent/'models'/(next(iter(hosts))+'.glb.gz'))
                    parent = {pair:i for i,pair in textures(doc,views)}
                doc,views = read(source/(key+'.glb.gz'))
                images = []
                for i,pair in textures(doc,views):
                    label,png = pair
                    if pair in parent:
                        pool,slot = 'host',parent[pair]
                    else:
                        if pair not in shared:
                            shared[pair] = sheet.add_png_texture(png,label)
                        pool,slot = 'sheet',shared[pair]
                    images.append(dict(name=label,uri=f'{pool}-{slot}.png',extras=dict(pool=pool,slot=slot)))
                    doc['textures'][i]['source'] = i
                # The converter emits tightly packed, non-sparse accessors.
                # Keep their original ordering, interpolation and skin weights.
                mesh = Builder()
                for a in doc['accessors']:
                    old = a['bufferView']
                    a['bufferView'] = mesh.add_bytes(views[old],doc['bufferViews'][old].get('target'))
                mesh.accessors = doc['accessors']
                doc['images'] = images
                write(folder/(key+'.glb.gz'),mesh.pack_glb(doc))
            gallery = dict(asset={'version':'2.0'}, scenes=[{'nodes':[]}],nodes=[],scene=0)
            write(folder/(id_+'.glb.gz'),sheet.pack_glb(gallery))
            (folder/(id_+'.json')).write_text(json.dumps(dict(forms=forms,rigs=rigs),separators=(',',':')))
        summary = {f.stem:list(json.loads(f.read_text())['rigs']) for f in sorted(folder.glob('*.json'))}
        size = sum(f.stat().st_size for f in folder.glob('*.glb.gz'))
        for file in folder.iterdir():
            file.replace(output/file.name)
        (output/'index.json').write_text(json.dumps(summary))
        print(f'PLACEHOLDER_WC3 · 四族施工模型及独立贴图 {size/1048576:.1f} MiB')


if __name__=='__main__':
    main()
