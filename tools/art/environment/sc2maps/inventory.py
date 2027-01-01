"""Survey the supplied collection without loading game code or publishing maps."""
from collections import Counter
import csv
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import numpy as np
from source_io import ROOT,LIB,PROFILES,active_tiles,catalog,config,index,locate,stage
from finishes import resolve_tiles

def dds_status(tile,channel):
    path=catalog['tiles'].get(tile,{}).get(channel,{}).get('path')
    if not path or not locate(path).is_file():return 'missing'
    with locate(path).open('rb') as f:header=f.read(128)
    if len(header)!=128 or header[:4]!=b'DDS ':return 'invalid'
    shape=struct.unpack_from('<II',header,12)
    levels=struct.unpack_from('<I',header,28)[0]
    codec=header[84:88]
    if shape!=(1024,1024) or levels!=11 or codec not in (b'DXT1',b'DXT5'):return 'unsupported'
    return codec.decode()

def cached_mask(name,w,h,additional):
    # Work in a temporary, read-only survey cache when full mask checks were requested.
    file=locate(name)
    if not file.is_file():file=LIB.parents[2]/'.work/sc2-biome-study/inspect'/name
    if not file.is_file() and additional:file=additional/name
    if not file.is_file():return '未取样'
    with file.open('rb') as f:head=f.read(64)
    if len(head)!=64 or struct.unpack_from('<II',head,12)!=(w*8,h*8) or file.stat().st_size!=64+w*h*256:
        return '尺寸异常'
    words=np.memmap(file,mode='r',dtype='u1',offset=64,shape=(8,w*h*32))
    total=np.zeros(words.shape[1],'u1')
    for shift in (0,4):
        total.fill(0)
        for plane in words:total+=(plane>>shift)&15
        if np.any(total!=15):return '权重异常'
    return '权重和为15'

def inspect_map(folder,files,profile,additional):
    z=ET.parse(locate(folder+'/t3terrain.xml')).find('heightMap')
    w,h=[int(x)-1 for x in z.get('dim').split()]
    slots=z.findall('textureList/*')
    tiles=[t.get('name') for t in sorted(slots,key=lambda t:int(t.get('i'))) if t.get('name')]
    cliffs=[c.get('name') for c in z.findall('cliffSetList/*')]
    brush=resolve_tiles(tiles,catalog,profile.get('snow',{}))
    unknown=[t['name']for t in brush if t['source']=='unassigned']
    inherited=[t['name']for t in brush if t['source']=='physics']
    mask_name=folder+'/t3texturemasks'
    water=files.get(folder+'/t3water')
    active=bool(tiles)
    surface=[]
    try:active_tiles(z)
    except ValueError:surface.append('槽序或层数')
    if min(w,h)<=0 or w%8 or h%8:surface.append('非标准块尺寸')
    if files.get(mask_name)!=64+w*h*256:surface.append('遮罩长度')
    status=cached_mask(mask_name,w,h,additional) if not surface else '未解析'
    if status.endswith('异常'):surface.append('遮罩数据')
    for key in ['Texture','Normalmap']:
        codecs={dds_status(tile,key)for tile in tiles}
        if len(codecs)!=1 or not codecs.issubset({'DXT1','DXT5'}):surface.append(key+'格式')
    if unknown:surface.append('待标材质')
    remaining=[]
    if not 1<=len(cliffs)<=2 or any(k not in catalog['cliffs']for k in cliffs):remaining.append('崖组')
    if max(w,h)>248:remaining.append('尺寸上限')
    if water!=32:remaining.append('水体适配' if water else '缺水体记录')
    for item in ('t3vertcol','t3heightmap','t3syncclifflevel','t3cellflags','t3fluffdoodad','objects'):
        if folder+'/'+item not in index:remaining.append('缺'+item)
    foliage={row['model']for k in tiles for row in catalog['tiles'].get(k,{}).get('foliage',[])}
    if files.get(folder+'/t3fluffdoodad',0)>28 and len(foliage)!=1:remaining.append('散布绑定')
    # A local override's presence alone does not establish a usable light.
    own_light=folder+'/base.sc2data/gamedata/lightdata.xml' in index
    if not own_light:remaining.append('查找光照预设')
    if z.findall('cliffDoodadList/*'):remaining.append('地形物件复核')
    if not active:batch='无地表'
    elif profile:batch='已登记'
    elif surface:batch='材质或格式复核'
    elif water!=32:batch='地表候选·另核水体'
    else:batch='地表候选·干图'
    row={'场景':Path(folder).stem,'地貌':z.get('tileSet'),'尺寸':f'{w}×{h}',
         '声明槽':len(slots),'有名层':len(tiles),'崖组':len(cliffs),'坡道':len(z.findall('rampList/*')),
         '水体字节':water,'遮罩取样':status,'地表初筛':int(active and not surface),
         '分组':batch,'待标材质':','.join(unknown),'按物理标签初配':','.join(inherited),
         '地表限制':' / '.join(surface),'整图额外检查':' / '.join(remaining) if not profile else '见已登记配置与专项记录',
         '源路径':folder}
    return row,brush

def survey(additional):
    files={parts[1]:int(parts[0]) for line in (ROOT/'参考/sc2-placeholder/data/casc_all_files.txt').read_text().splitlines()
           if len(parts:=line.split())==2 and parts[0].isdigit()}
    paths=sorted(p for p in index if p.endswith('.sc2map/t3terrain.xml'))
    stage(paths,'terrain-inventory')
    if additional:
        masks=[]
        for path in paths:
            try:active_tiles(ET.parse(locate(path)).find('heightMap'))
            except ValueError:continue
            name=path.rsplit('/',1)[0]+'/t3texturemasks'
            if name in index and not locate(name).is_file() and not (LIB.parents[2]/'.work/sc2-biome-study/inspect'/name).is_file():
                masks.append(name)
        if masks:
            listing=additional/'masks.txt'
            listing.write_text('\n'.join(masks)+'\n')
            subprocess.run([ROOT/'参考/tools/casc_tool','batch',ROOT/'参考/sc2-casc',listing,additional],check=True)
            if any(not (additional/m).is_file()for m in masks):raise FileNotFoundError('Incomplete survey')
    profiles={s['source']:s for s in (config(p.stem)for p in PROFILES.glob('*.json'))}
    rows=[];materials={}
    for path in paths:
        folder=path.rsplit('/',1)[0]
        row,brush=inspect_map(folder,files,profiles.get(folder,{}),additional)
        rows.append(row)
        for item in brush:
            token=item['name'],item['role'],item['source']
            materials.setdefault(token,dict(**item,scenes=[]))['scenes'].append(row['场景'])
    summary=dict(records=len(rows),painted=sum(bool(r['有名层']) for r in rows),
        passed=sum(r['地表初筛']for r in rows),batches=Counter(r['分组']for r in rows),
        samples=Counter(r['遮罩取样']for r in rows),roles=Counter(t['source']for t in materials.values()),
        limits=Counter(s for r in rows if r['有名层'] for s in r['地表限制'].split(' / ') if s),
        waterRecords=sum((r['水体字节'] or 0)>32 for r in rows if r['有名层']))
    out=ROOT/'outputs/terrain-rollout'
    out.mkdir(parents=True,exist_ok=True)
    for table,entries in [('sc2-maps',rows),('sc2-materials',list(materials.values()))]:
        with (out/(table+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
            writer=csv.DictWriter(f,fieldnames=list(entries[0].keys()))
            writer.writeheader()
            for row in entries:
                if 'scenes'in row:row['scenes']=','.join(sorted(set(row['scenes'])))
                writer.writerow(row)
    text=json.dumps(summary,ensure_ascii=False,indent=2)
    (out/'summary.json').write_text(text+'\n')
    print(text)


def run(check_masks=False):
    if check_masks:
        with tempfile.TemporaryDirectory(prefix='sc2-inventory-')as folder:
            survey(Path(folder))
    else:survey(None)
