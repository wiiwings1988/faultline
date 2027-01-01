"""Compare local W3E source, catalogue, survey and compiled material pack. No game launch."""
import argparse
import base64
import math
from collections import Counter
import gzip
import hashlib
import io
import json
from pathlib import Path
import struct
import sys
import tempfile
import zlib
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True


def read(path):
    return json.loads(path.read_text())


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify(trial, scene, atlas, output):
    from w3x_inspect import strip_hm3w_wrapper_if_present, mpq_extract_bytes, parse_w3e
    from mdx_to_glb import build_normal_png
    profile = read(trial / 'tools/art/environment/wc3maps/profiles' / (scene+'.json'))
    survey = trial / '.work/wc3'
    bench = trial / '.work/terrain-benchmarks' / scene
    audit = read(bench / 'audit.json')
    row, = [r for r in read(survey / 'scenery/audit.json')['summary'] if r['file'] == profile['map']]
    entry, = [r for r in read(atlas / 'data/wc-maps.json')['maps'] if r['source'] == profile['map']]
    lib = read(atlas / 'data/wc-library.json')
    detail = read(atlas / entry['detail'])
    source = trial / 'map/wc3' / profile['map']
    require(sha(source.read_bytes()) == entry['sha256'], 'map digest')
    with tempfile.TemporaryDirectory(dir=output) as tmp:
        mpq, _ = strip_hm3w_wrapper_if_present(source, Path(tmp))
        land, doo, path = [mpq_extract_bytes(mpq, 'war3map.'+suffix, Path(tmp)) for suffix in ('w3e','doo','wpm')]
    require(sha(land) == entry['terrainSHA256'] and sha(doo) == entry['placementSHA256'], 'source chunks')
    require(land == gzip.decompress((atlas / detail['gridFile']).read_bytes()), 'catalogue W3E')
    info = parse_w3e(land)
    require(info['version'] == 11 and detail['stride'] == 7, 'currently supports W3E v11')
    pack = (trial / 'assets/environment/wc3-maps' / scene / profile['revision'] / 'terrain.bin').read_bytes()
    start = 4+struct.unpack_from('<I',pack)[0]
    head = json.loads(pack[4:start])
    def chunk(bounds):
        offset, size = bounds
        require(0 <= offset and 0 < size and start+offset+size <= len(pack), 'pack offsets')
        return pack[start+offset:start+offset+size]
    def unpack(bounds, dtype='u1'):
        return np.frombuffer(zlib.decompress(chunk(bounds)), dtype)

    pal, cliffs, tile = info['groundTileCodes'], info['cliffTileCodes'], info['mainTileset']
    w,h = info['tiles']
    require(profile['id'] == scene and tile == profile['tileset'], 'scene identity')
    require(row['key'] == audit['key'] == head['key'] and len(pack)-start == audit['size'], 'pack identity')
    require([head['w'],head['h']] == [w,h] and head['version']==1, 'grid or pack version')
    require(pal == head['tiles'] == row['palette'] == entry['ground'], 'brush order')
    require(set(pal) <= profile['ground'].keys(), 'missing brush response')
    grid = np.frombuffer(land,'u1',offset=37+4*(len(pal)+len(cliffs))).reshape(h+1,w+1,7)
    brush = grid[...,4]&15
    var = grid[...,5]&31
    level = (grid[...,6]&15).astype(float)
    kind = grid[...,6]>>4
    wet = (grid[...,4]&64)>0
    ramp = (grid[...,4]&16)>0
    bed = (grid[...,0]+256*grid[...,1].astype(float)-8192)/4 + (level-2)*128
    water = (grid[...,2]+256*(grid[...,3]&63).astype(float)-8192)/4 + lib['waters'][tile+'Sha']['height']*128
    depth = np.where(wet, water-bed, -1).astype('f')
    ix,iy = [(np.arange(n*3)+.5) for n in (w,h)]
    sample = depth[np.ix_((iy/3+.5).astype(int),(ix/3+.5).astype(int))]
    flags = np.frombuffer(path,'u1',offset=16).reshape(4*h,4*w)[np.ix_((iy*4/3).astype(int),(ix*4/3).astype(int))]
    flooded = sample>0
    shallow = flooded & (sample<=55) & ((flags&66)==0) & ((flags&8)!=0)
    require((depth>0).sum()==entry['aboveBed'], 'water bed')
    require(flooded.sum()==row['flooded']==audit['wetCells'] and shallow.sum()==row['shallow']==audit['shallow'], 'water survey')
    require(row['trees']==entry['liveTrees'] and struct.unpack_from('<I',doo,12)[0]==entry['objects'], 'placement counts')
    # Inspect the survey actually consumed by the runtime, not only its summary.
    scenery_bytes = (survey / 'scenery' / (row['key']+'.gz')).read_bytes()
    scenery = json.loads(gzip.decompress(scenery_bytes))
    require(scenery['tileset']==tile and scenery['palette']==pal, 'scenery key collision')
    require([scenery['columns'],scenery['rows']] == [3*w,3*h], 'scenery scale')
    # The W3E heights and brushes keep +Y north; the navigation field uses screen rows.
    packed_depth = np.where(depth>0, np.clip(np.floor(depth.astype(float)+.5),1,255),0)
    for key, expected in {'ground':brush,'cliffs':kind,'water':(flooded.astype('u1')+shallow)[::-1],
                          'depth':packed_depth}.items():
        require(base64.b64decode(scenery[key]) == expected.astype('u1').tobytes(), 'survey grid '+key)
    objects = json.loads(gzip.decompress((atlas/detail['objectFile']).read_bytes()))
    require(len(objects)==entry['objects'], 'placement catalogue')
    ox,oy = info['originOffset']
    placements = {'planted':[],'props':[]}
    omitted = Counter()
    for tag,variant,x,y,z,angle,sx,sy,sz,state,life,creation_id,skin in objects:
        x = math.floor((x-ox)*.375+.5)
        y = math.floor(48*h-(y-oy)*.375+.5)
        if not state or not life or not (0<=x<48*w and 0<=y<48*h):
            omitted['inactiveOrOutside'] += 1
            continue
        if tag.startswith(('YTp','YTf')):
            omitted[tag]+=1
            continue
        kind_id = 'planted' if detail['doodadTypes'][tag]['kind']=='tree' else 'props'
        placements[kind_id].append([tag,variant,x,y,*[math.floor(v*10000+.5)/10000 for v in (angle,sx,sy,sz)]])
    for key,records in placements.items():
        require(records == scenery[key], 'placement transform '+key)
    require(len(placements['planted'])==row['trees'] and len(placements['props'])==row['props'], 'survey counts')
    cells = unpack(head['cells']).reshape(h,w,4)
    tex = brush.copy()
    windows = lambda a: np.lib.stride_tricks.sliding_window_view(a,(2,2))
    stepped = np.ptp(windows(level),axis=(-1,-2))>0
    walls = stepped & ~windows(ramp).all((-1,-2)) & (kind[:-1,:-1]!=15)
    def cap(x,y,code):
        tag = cliffs[code]
        binding = audit['cliffBindings'][str(code)]
        ref = lib['cliffs'][tag]
        require(binding['tag']==tag and binding['cap']==ref['cap']==profile['cliffCaps'][code], 'cliff cap')
        require(binding['skin']==profile['cliffSkins'][code] and 'cliff'+str(binding['skin'])==ref['texFile'].lower(), 'cliff skin')
        require(binding['cliffs']==ref['family'] and binding['ramps']==ref['ramp'], 'cliff family')
        tex[y:y+2,x:x+2] = pal.index(ref['cap'])
    for y,x in np.argwhere(walls):
        cap(x,y,int(kind[y,x]))
    require(int(ramp.sum()) == sum(r[4] for r in audit['ramps']), 'ramp points')
    for x,y,u,v,_ in audit['ramps']:
        ends = ((x,y-1,2,1),(x,v,2,1)) if u-x==2 else ((x-1,y,1,2),(u,y,1,2))
        for left,bottom,dx,dy in ends:
            codes = kind[bottom:bottom+dy,left:left+dx]
            code = int(codes[codes<15][0])
            for j in range(bottom,bottom+dy):
                for i in range(left,left+dx):
                    walls[j,i]=True
                    cap(i,j,code)
    require(np.array_equal(cells[:,:,0]==0,walls) and not cells[walls].any(), 'cliff coverage')
    require(walls.sum()==audit['cliffCells'] and (~walls).sum()==audit['cells'], 'cell counts')
    geometry = []
    for group in head['cliffs']:
        vertices = unpack(group['vertices'],'<f4').reshape(-1,8)
        faces = unpack(group['indices'],'<u4').reshape(-1,3)
        require(np.isfinite(vertices).all() and faces.max()<len(vertices), 'geometry')
        geometry.append(dict(skin=group['skin'],pieces=group['pieces'],vertices=len(vertices),triangles=len(faces)))
    require([g['pieces'] for g in geometry]==audit['cliffs'] and sum(audit['cliffs'])==sum(audit['pieces'].values()), 'cliff pieces')

    require([pal[k] for k in np.unique(tex)] == audit['brushes'],'active brushes')
    ids, use = {}, Counter()
    for y,x in np.argwhere(~walls):
        corners = ((y,x),(y,x+1),(y+1,x+1),(y+1,x))
        codes = [int(tex[q]) for q in corners]
        layers = sorted(set(codes))
        require(not cells[y,x,len(layers):].any(), 'surplus layer')
        for layer,k in enumerate(layers):
            use[pal[k]]+=1
            if layer:
                mask = sum(b for b,c in zip((2,1,4,8),codes) if c==k)
                u,v = mask%4,mask//4
            else:
                wide = lib['tiles'][pal[k]]['dimensions'][0]==2048
                n = int(var[corners[codes.index(k)]])
                if wide and n<16:
                    u,v = 4+n%4,n//4
                else:
                    u,v = (0,0) if n==(16 if wide else 0) else (3,3)
            slot = int(cells[y,x,layer])
            require(ids.setdefault((pal[k],u,v),slot)==slot, 'chip inconsistency')
    require(set(ids.values())==set(range(1,len(ids)+1)) and len(ids)==audit['charts']==head['chipCount'], 'chip bijection')
    dirs = (survey / 'raw',trial / '参考/wc3-placeholder/raw',bench / 'raw')
    def image(data,channel):
        return np.asarray(Image.open(data).convert('RGBA' if channel=='diffuse' else 'RGB'))
    def pixels(ref,channel):
        filename = ref['texture' if channel=='diffuse' else channel]
        path = next((d/filename for d in dirs if (d/filename).is_file()),None)
        if not path:
            raise FileNotFoundError(filename)
        return image(io.BytesIO(build_normal_png(path,0)) if channel=='normal' else path,channel)
    retention = read(trial/'tools/art/environment/sc2maps/snow-materials.json')['ground']
    values = np.zeros(len(ids)+1,'f')
    weights = np.zeros((len(ids)+1,8,8),'f')
    for channel in ('diffuse','normal','orm'):
        baked = image(io.BytesIO(chunk(head['textures']['land'+channel])),channel)
        for name in use:
            original = pixels(lib['tiles'][name],channel)
            for (brush_id,u,v),slot in ids.items():
                if name!=brush_id:
                    continue
                j,i = divmod(slot,head['columns'])
                a,b = j*head['side'],i*head['side']
                expected = np.pad(original[v*256:v*256+256,u*256:u*256+256],((8,8),(8,8),(0,0)),mode='edge')
                require(np.array_equal(expected,baked[a:a+272,b:b+272]), f'{name} {channel} slot {slot}')
                if channel == 'diffuse':
                    values[slot] = retention[profile['ground'][name]]
                    weights[slot] = expected[8:-8,8:-8,3][::-1].reshape(8,32,8,32).mean(axis=(1,3))/255
        for binding in audit['cliffBindings'].values():
            key = 'cliff'+str(binding['skin'])+channel
            require(np.array_equal(pixels(lib['cliffs'][binding['tag']],channel), image(io.BytesIO(chunk(head['textures'][key])),channel)),key)
    snow = np.broadcast_to(values[cells[...,0],None,None],(h,w,8,8)).copy()
    for layer in (1,2,3):
        index = cells[...,layer]
        snow += (values[index,None,None]-snow)*weights[index]
    for y,x in np.argwhere(walls):
        snow[y,x] = retention[profile['ground'][pal[tex[y,x]]]]
    expected = np.rint(snow.transpose(0,2,1,3)*255).astype('u1')
    require(expected.tobytes()==unpack(head['snow']).tobytes(), 'snow retention')
    stats = {}
    for k,name in enumerate(pal):
        count = int((brush==k).sum())
        require(count == entry['groundUsage'].get(name,0), 'brush usage')
        stats[name] = dict(vertices=count,submerged=int(((brush==k)&(depth>0)).sum()),
                           cells=use[name], chips=sum(b==name for b,u,v in ids),response=profile['ground'][name])
    return dict(scene=scene,source=profile['map'],tileset=tile,sourceSHA=entry['sha256'],packSHA=sha(pack),
                w3eSHA=sha(land),dooSHA=sha(doo),wpmSHA=sha(path),key=row['key'],grid=[w,h],brushes=stats,
                nonlocalBrushes=entry['nonlocalBrushes'],chips=len(ids),pixelMatched=['diffuse','normal','orm'],
                cells=audit['cells'],cliffCells=audit['cliffCells'],cliffs=geometry,cliffBindings=audit['cliffBindings'],
                scenerySHA=sha(scenery_bytes),snowSamples=expected.size,waterSurveyExact=True,
                placementsMatched=['tag','variant','x','y','yaw','scaleX','scaleY','scaleZ'],
                omittedFromScenery=dict(omitted),trees=row['trees'],props=row['props'],objects=entry['objects'],waterVertices=entry['aboveBed'],
                floodedSamples=row['flooded'],shallowSamples=row['shallow'],status='source-pack-matched')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('trial', type=Path)
    parser.add_argument('scenes', nargs='+')
    root = Path(__file__).resolve().parents[1]
    parser.add_argument('--atlas',type=Path,default=root.parents[1]/'outputs/terrain-tilesets-01')
    parser.add_argument('--out',type=Path,default=root/'audit-wc')
    args = parser.parse_args()
    output = args.out
    output.mkdir(exist_ok=True)
    sys.path.insert(0,str(args.trial.resolve()/'参考/tools'))
    for scene in args.scenes:
        require(scene.replace('-','_').isidentifier(), 'invalid scene id')
        report = verify(args.trial.resolve(),scene,args.atlas,output)
        target = output/(scene+'.json')
        target.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
        print(target,report['status'],report['chips'],report['nonlocalBrushes'])
