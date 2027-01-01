"""Read back packed ground weights independently and reconcile the native source ledger."""
import struct,sys,zlib,json
from collections import Counter
from bind import read,sha
import numpy as np

def need(check,msg):
    if not check:raise ValueError(msg)

def verify(root,receipt,audit,pack):
    from source_io import locate
    with pack.open('rb') as f:
        n,=struct.unpack('<I',f.read(4))
        head=json.loads(f.read(n))
        ground=head['terrain']; start,count=ground['mask']
        f.seek(4+n+start); data=zlib.decompress(f.read(count))
    w,h=receipt['size']
    need(sha(pack)==audit['sha256'] and head['id']==receipt['id'] and [head['w'],head['h']]==[w,h],'pack identity')
    need(ground['tiles']==receipt['sourceOrder'] and audit['snow']==receipt['roles'],'ground sequence or response')
    # Four-bit samples in 64x64 source pages, two interleaved RGBA planes in the runtime.
    src=locate(receipt['source']+'/t3texturemasks').read_bytes()
    a=np.frombuffer(src,dtype=np.uint8,offset=64).reshape(8,h//8,w//8,64,32)
    src4=np.empty((*a.shape[:-1],64),dtype=np.uint8)
    src4[...,::2],src4[...,1::2]=a//16,a%16
    raw=src4.swapaxes(2,3).reshape(8,h*8,w*8)
    masks=np.frombuffer(data,dtype=np.uint8).reshape(2,h*8,w*8,4).transpose(0,3,1,2).reshape(8,h*8,w*8)
    need(np.array_equal(raw,masks) and np.all(masks.sum(0)==15),'mask differs from source')
    need([v['name']for v in ground['cliffs'].values()]==audit['styles'],'cliffs')
    starts=[(v['x']/32,h-v['y']/32) for v in head['layout']['starts']]
    need(not head.get('observation') and np.allclose(starts,receipt['sourceStarts'],rtol=0,atol=1e-5),'seat substitution')
    need(audit['scatterAnchors']==receipt['scatter'] and not audit['unboundScatterByBrush'],'scatter mismatch')
    ledger=Counter(audit['instances']);ledger.subtract(audit['scatter']);ledger.pop('terrain-object',None)
    for group in ('deferredEffects','weatherMarkers','editorMarkers'):ledger.update(audit[group])
    need(ledger==Counter(receipt['types']),'unreconciled doodad types')
    if audit['wet']:
        water=audit['wetSurvey']
        need(water['rectangles']==audit['water']['rectangles'] and water['sourceRectangles']==water['rectangles']+sum(r.get('reason')=='outside' for r in water['normalized']),'unexplained water count')
    return dict(packSHA=audit['sha256'],tiles=ground['tiles'],maskSamples=masks.size,cliffTypes=audit['styles'],starts=starts,scatter=receipt['scatter'],
                placementsByTypeMatched=True,weatherMarkers=audit['weatherMarkers'],deferredEffects=audit['deferredEffects'],moviePosters=audit['moviePosters'],
                inheritedImages=audit.get('localizedImages',{}),water=audit.get('wetSurvey'),status='source-pack-matched')
