"""Local, read-only SC2 block palette and cliff survey for benchmark assembly.

Source coordinates increase east and north. A block spans 8x8 source cells and
contains 64x64 mask texels, each with eight 4-bit weights. A second palette
changes the bindings of those same eight weights, not the number of channels.
"""
from collections import defaultdict
from pathlib import Path
from types import SimpleNamespace
from xml.etree import ElementTree as ET
import struct
import subprocess
import zlib

import numpy as np
import source_io as io

CACHE = io.ROOT / '.work/terrain-coverage'
FIELDS = ('t3texturemasks', 't3water', 't3hardtile', 't3fluffdoodad',
          't3syncclifflevel', 't3synctextureinfo', 't3heightmap', 't3cellflags',
          'base.sc2data/gamedata/waterdata.xml', 'base.sc2data/gamedata/terraindata.xml',
          'base.sc2data/gamedata/lightdata.xml', 'base.sc2data/gamedata/terraintexdata.xml')
MAPS = {Path(path).parent.stem: path.rsplit('/',1)[0]
        for path in sorted(io.index) if path.endswith('.sc2map/t3terrain.xml')}

def locate(path):
    if not path or path not in io.index:
        raise ValueError(f'Not a local asset: {path}')
    if (CACHE/path).is_file():
        return CACHE/path
    return io.locate(path)

def stage(paths, label):
    missing=sorted({p for p in paths if not locate(p).is_file()})
    if not missing:
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    manifest=CACHE/(label+'-assets.txt')
    manifest.write_text('\n'.join(missing)+'\n')
    subprocess.run([io.ROOT/'参考/tools/casc_tool','batch',io.ROOT/'参考/sc2-casc',manifest,CACHE],check=True)
    for path in missing:
        if not locate(path).is_file():
            raise FileNotFoundError(path)

def stage_maps(names, fields=FIELDS):
    # Do not write to the raw terrain library, any other map's package or its cache.
    stage((MAPS[key]+'/'+name for key in names for name in ('t3terrain.xml',*fields)
           if MAPS[key]+'/'+name in io.index), 'survey')

def read_layers(map_id, *, require_sync=True):
    folder=MAPS[map_id]
    stage_maps([map_id])
    def read(leaf):
        return locate(folder+'/'+leaf).read_bytes()
    z=ET.parse(locate(folder+'/t3terrain.xml')).find('heightMap')
    w,h=(int(n)-1 for n in z.get('dim').split())
    if min(w,h)<=0 or w%8 or h%8:
        raise ValueError(f'{map_id}: unsupported dimensions {w}x{h}')
    entries=sorted(z.findall('textureList/*'), key=lambda x:int(x.get('i')))
    if [int(t.get('i')) for t in entries] != list(range(len(entries))):
        raise ValueError(f'{map_id}: invalid palette indices')
    mask_file=read('t3texturemasks')
    if len(mask_file)!=64+w*h*256 or struct.unpack_from('<II',mask_file,12)!=(w*8,h*8):
        raise ValueError(f'{map_id}: mask dimensions')
    b=np.frombuffer(mask_file,'u1',offset=64).reshape(8,-1)
    mask=np.stack([b>>4,b&15],axis=-1).reshape(8,h//8,w//8,64,64)
    mask=mask.transpose(0,1,3,2,4).reshape(8,h*8,w*8)
    if np.any(mask.sum(0,dtype=np.uint16)!=15):
        raise ValueError(f'{map_id}: malformed paint weight')
    assignments=z.findall('blockTextureSetList/*')
    blocks=np.zeros((h//8,w//8),'u1')
    if assignments:
        ids={int(x.get('i')):int(x.get('tileSet')) for x in assignments}
        if len(ids)!=len(assignments) or sorted(ids)!=list(range(blocks.size)):
            raise ValueError(f'{map_id}: block grid mismatch')
        if min(ids.values())<0 or max(ids.values())>=len(entries)//8:
            raise ValueError(f'{map_id}: palette index outside texture list')
        blocks.ravel()[:]=[ids[i] for i in range(blocks.size)]
    sets=int(blocks.max())+1
    slots=[x.get('name','') for x in entries[:sets*8]]
    if len(slots)!=sets*8 or any(x.get('name','') for x in entries[sets*8:]):
        raise ValueError(f'{map_id}: unaccounted palette')
    tiles=list(slots)
    # Preserve slot numbering even for a missing brush. Padding is valid only
    # where there is no possible contribution from that brush in its own set.
    for i,tile in enumerate(slots):
        if not tile:
            plane=mask[i%8].reshape(h//8,64,w//8,64).transpose(0,2,1,3)
            if plane[blocks==i//8].any():
                raise ValueError(f'{map_id}: blank slot {i} is painted')
            tiles[i]=next(t for t in slots if t)
    sync=read('t3synctextureinfo')
    if sync[:4]!=b'RTXT' or struct.unpack_from('<II',sync,8)!=(w,h):
        raise ValueError(f'{map_id}: unrecognized sync grid')
    version=struct.unpack_from('<I',sync,4)[0]
    sync_differences=[]
    if version==101:
        if struct.unpack_from('<I',sync,16)[0]!=sets:
            raise ValueError(f'{map_id}: sync palette count')
        synced=np.frombuffer(sync,'<u4',offset=len(sync)-w*h*8).reshape(h,w,2)[:,:,1]
        source_sets=blocks.repeat(8,0).repeat(8,1)
        sync_differences=[[int(x),int(y),int(source_sets[y,x]),int(synced[y,x])]
                          for y,x in np.argwhere(synced!=source_sets)]
        if require_sync and sync_differences:
            raise ValueError(f'{map_id}: {len(sync_differences)} terrain cells differ from t3synctextureinfo')
    elif version!=100 or sets!=1:
        raise ValueError(f'{map_id}: unrecognized sync palette layout {version}')
    styles=[c.get('name') for c in z.findall('cliffSetList/*')]
    cells=np.full((3,w*h//4),-1,dtype=np.int32)
    for node in z.findall('cliffCellList/*'):
        cells[:,int(node.get('i'))]=[int(node.get(key)) for key in ('f','cid','cvar')]
    flags,skin,var=cells.reshape(3,h//2,w//2)
    cid=np.where((flags>=0)&((flags&1)!=0),skin,-1)
    if np.any(cid>=len(styles)):
        raise ValueError(f'{map_id}: unbound cliff')
    rects=defaultdict(list)
    for raw,*rect in struct.iter_unpack('<40s4f',read('t3water')[32:]):
        rects[raw.split(b'\0')[0].decode()].append(rect)
    return SimpleNamespace(id=map_id,folder=folder,w=w,h=h,z=z,read=read,tiles=tiles,slots=slots,
        mask=mask,blocks=blocks,styles=styles,cid=cid,skin=skin,flags=flags,var=var,
        ramps=z.findall('rampList/*'),water=dict(rects),sync=version,sets=sets,sync_differences=sync_differences)

def context(layers,spec):
    """Attach source geometry and AO records without running mission code."""
    a=layers
    stage([a.folder+'/'+leaf for leaf in ('t3vertcol','objects')],a.id)
    wh=(a.h+1,a.w+1)
    raw=np.frombuffer(a.read('t3heightmap'),'<u2',offset=32).reshape(*wh,3)
    params=a.z.find('vertData')
    scale,bias=(float(params.get(k)) for k in ('quantizeScale','quantizeBias'))
    heights=raw[:,:,0]*scale-bias
    offset=heights-np.median(heights)
    ground=offset+raw[:,:,1]*scale-bias+float(params.get('standardHeight'))
    levels=raw[:,:,2]
    q=levels[::2,::2]
    corners=np.stack((q[:-1,:-1],q[:-1,1:],q[1:,1:],q[1:,:-1]),axis=2)
    ao=np.ones(wh,'f')
    wall,special={},{}
    buf=a.read('t3vertcol')
    i=32
    while i<len(buf):
        _,kind,x,y,X,Y,_,_,n=struct.unpack_from('<IIffffIII',buf,i)
        values=np.frombuffer(buf,'u1',n,i+36).astype('f')/255
        if kind==1 and n==25:ao[round(y):round(Y)+1,round(x):round(X)+1]=values.reshape(5,5)
        elif kind==2:wall[round((y+Y-2)/4),round((x+X-2)/4)]=values
        elif kind==8:special[round((x+X)/2),round((y+Y)/2)]=values
        i+=36+n
    refs=[io.catalog['cliffs'][t]['group'].lower() for t in a.styles]
    faces=set(zip(*np.where(a.cid>=0)))
    if set(wall)-faces:
        raise ValueError(f'{a.id}: vertex colour assigned to nonexistent cliff')
    # Some maps omit wall colours. Interpolate only the missing records.
    # Never reuse vertex colours on a mesh with another vertex layout.
    holes=sorted(faces-set(wall))
    variants=a.var.copy()
    substitutions=[]
    if holes:
        paths={ref:{Path(p).stem[len(ref)+1:]:p for p,_ in io.modelindex['modules'][ref]} for ref in refs}
        for j,i in holes:
            order=io.rotations(''.join('abcd'[v] for v in corners[j,i]))
            code=min(order)
            cid=int(a.cid[j,i])
            family=refs[cid]
            requested=int(a.var[j,i])
            shapes=paths[family]
            token=f'{code}_{requested:02}'
            if token not in shapes:
                # An unavailable editor variation can only be represented by
                # the identical four-corner pattern in the same mesh family.
                # Keep the map's own material (cid) and placement rotation.
                choices=[(int(name[len(code)+1:]),name) for name in shapes
                         if name.startswith(code+'_') and name[len(code)+1:].isdigit()]
                if not choices:
                    raise ValueError(f'No matching {family} cliff shape {code} at {i},{j}')
                chosen,token=min(choices,key=lambda item:(abs(item[0]-requested),item[0]))
                substitutions.append(dict(x=int(i),y=int(j),family=family,
                    material=a.styles[cid],pattern=code,requested=requested,actual=chosen))
                variants[j,i]=chosen
            path=shapes[token]
            turn=io.rotation(order.index(code)*np.pi/2)
            pts=np.concatenate([v for _,v,*_ in io.mesh.geometry(path)])@turn
            wall[j,i]=io.sample(ao,pts[:,0]+2*i+1,pts[:,1]+2*j+1)
    source=dict(z=a.z,mask=a.mask,textures=a.tiles,styles=a.styles,refs=refs,flags=a.flags,
                corner=corners,skin=a.skin,var=variants,levels=levels)
    key=spec['light']
    lamp=ET.fromstring(a.read('base.sc2data/gamedata/lightdata.xml')).find(f'CLight[@id="{key}"]/ToDInfoArray[@index="0"]')
    if lamp is None:raise ValueError(f'{a.id}: light source {key} unavailable')
    return SimpleNamespace(w=a.w,h=a.h,read=a.read,s=source,spec=spec,blocks=a.blocks,slots=a.slots,
        variantSubstitutions=substitutions,
        obj=ET.parse(locate(a.folder+'/objects')).getroot(),interpolatedAO=[[int(i),int(j)]for j,i in holes],ao=ao,offset=offset,slope=np.gradient(offset),
        ground=ground,wallAO=wall,special=special,catalog=io.catalog,modelindex=io.modelindex,light=lamp,
        mesh=io.mesh,inspect_models=io.inspect_models,locate=locate,rotation=io.rotation,sample=io.sample,
        rotations=io.rotations,norm=io.norm,geometry=io.mesh.geometry,crossings=[])

def palette(art,write):
    from scenery import pk
    z=art.s['z']
    light=art.light
    key=light.find('DirectionalLight[@index="Key"]')
    direction=key.get('Direction') or key.find('Direction').get('value')
    dx,dy,dz=map(float,direction.split(','))
    def prop(tag):return float(light.find(f'Param[@index="{tag}"]').get('value'))
    names=art.s['textures']
    def layers(kind):
        paths=[art.catalog['tiles'][name][kind]['path'] for name in names]
        return pk.native_terrain.compressed_layers(art,paths,write)
    planes=b''.join(np.moveaxis(art.s['mask'][i:i+4],0,-1).tobytes()for i in (0,4))
    out=dict(tiles=names,noonSun=[-dx,-dz,dy],uv=list(map(float,z.get('uvtiling').split())),
             mask=write(zlib.compress(planes)),exponent=prop('TerrainSpecularExp'),
             specMult=prop('TerrainHDRSpecular'),color=layers('Texture'),normal=layers('Normalmap'))
    if len(names)>8:
        out['blockSets']=dict(columns=art.w//8,rows=art.h//8,span=write(zlib.compress(art.blocks.tobytes())))
    if '' in art.slots:out['emptySlots']=[i for i,t in enumerate(art.slots)if not t]
    return out

