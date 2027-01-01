"""Link the actual user-supplied map survey to this build's local scene packs.
Keep the source census separate from the reviewed, time-coded visual evidence.
"""
import csv,hashlib,json
import numpy as np
from source_io import ROOT,HERE,config,catalog,PROFILES
from extended_layers import read_layers
from convert import target,read_header

ROOT_OUT=ROOT/'outputs/terrain-benchmarks'
CENSUS=ROOT_OUT/'coverage'

def conflicts(entry):
    a=read_layers(entry['scene'],require_sync=False)
    cells=[]
    def asset(tile,k):
        return catalog['tiles'][tile][k]['path']
    for x,y,authored,sim in a.sync_differences:
        diff=[i for i in range(8) if any(asset(a.tiles[authored*8+i],k)!=asset(a.tiles[sim*8+i],k)
                                    for k in ('Texture','Normalmap'))]
        samples=a.mask[:,8*y:8*y+8,8*x:8*x+8]
        # The sampler can interpolate across a texel edge. Include the 1-pixel
        # halo separately and never waive the runtime sync guard.
        halo=a.mask[:,max(0,8*y-1):8*y+9,max(0,8*x-1):8*x+9]
        cells.append(dict(x=x,y=y,editor=authored,sync=sim,changedSlotIndices=diff,
                          changedPixels=int(np.count_nonzero(samples[diff].sum(0))),
                          haloDifferences=int(np.count_nonzero(halo[diff].sum(0)))))
    return dict(scene=entry['scene'],status='source conflict; see per-map proof',cells=cells)

def review_index(features,matched):
    # Time codes locate specific views. They are deliberately separate from
    # manual inspection notes and the occurrence counts in the source corpus.
    timeline=ROOT_OUT/'sc2/timeline.json'
    if not timeline.exists():return
    entries=json.loads((HERE/'shots/benchmark/evidence.json').read_text())
    if sorted(k for k,*_ in entries)!=sorted(features):raise ValueError('Refresh coverage notes')
    frames=json.loads(timeline.read_text())
    parts=json.loads((HERE/'shots/benchmark/reel.json').read_text())['parts']
    shots={item.get('source',part['shot']):item for item,part in zip(frames,parts,strict=True)}
    with (CENSUS/'evidence.csv').open('w',encoding='utf-8-sig',newline='') as file:
        out=csv.writer(file)
        out.writerow(['输入特征','源图数量','对应样图','取景示例','机位','巡览秒数','观察与限制'])
        for signal,scene,view,note in entries:
            item=shots.get('film-'+scene+'/'+view)
            if not item:raise ValueError(f'No review shot for {scene} / {view}')
            out.writerow([signal,len(features[signal]),','.join(matched[signal]),
                          'meinhoff (zerg)' if scene=='organic' else scene,view,item['at'],note])

def main():
    sources=json.loads((CENSUS/'scenes.json').read_text())
    features=json.loads((CENSUS/'features.json').read_text())
    by_path={row['source']:row for row in sources}
    records=[]
    for path in sorted(PROFILES.glob('*.json')):
        spec=config(path.stem)
        row=by_path[spec['source']]
        pack=target(spec)
        header=read_header(pack)
        with pack.open('rb') as f:
            digest=hashlib.file_digest(f,'sha256').hexdigest()
        records.append(dict(id=spec['id'],name=spec['title'],source=row['scene'],tiers=header['terrain']['tiles'],
            views=spec['views'],size=spec['size'],starts=header['layout']['starts'],minerals=len(header['layout']['minerals']),
            vents=len(header['layout']['vents']),triangles=sum(entry[2]//3 for entry in header['chunks']),
            cliffGroups=len(header['terrain']['cliffs']),precision=header.get('precision',8),
            meshes=len(header['chunks']),materials=len(header['m3']),textures=len(header['textures']),
            bytes=pack.stat().st_size,sha256=digest))
    matched={name:[r['id'] for r in records if r['source']in paths]for name,paths in features.items()}
    summary=dict(sourceFiles=len(sources),signals=len(features),sampleCount=len(records),matched=sum(bool(v)for v in matched.values()),
                 notMatched=[k for k,v in matched.items()if not v],signalsBySample=matched,
                 mismatches=[conflicts(e) for e in sources if e['syncDifferences']],packages=records)
    (CENSUS/'assembled.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n')
    review_index(features,matched)
    print({k:v for k,v in summary.items()if k not in ['signalsBySample','packages','mismatches']})
    print('held',[(c['scene'],len(c['cells']),sum(x['changedPixels'] for x in c['cells']),
                  sum(x['haloDifferences']for x in c['cells'])) for c in summary['mismatches']])

if __name__=='__main__':main()
