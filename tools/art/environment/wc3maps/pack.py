"""PLACEHOLDER_WC3. Convert the supplied W3E four-corner brushes and MDX cliff
profile into a local material pack for the battle stage. No map scripts are loaded.
The WC3 survey remains authoritative for walking, building, water and picking.
"""
import math, json, io, sys, subprocess, re, zlib, struct
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from PIL import Image

here=Path(__file__).resolve().parent
branch=here.parents[3]
ref=branch/'参考'
sys.path.insert(0,str(ref/'tools'))
sys.path.insert(0,str(here.parent/'sc2maps'))
from finishes import RULES
from w3x_inspect import strip_hm3w_wrapper_if_present,mpq_extract_bytes,parse_w3e
from extract_wc3_casc import parse_slk
import mdx_to_glb as md
profile=json.loads((Path(sys.argv[1]) if len(sys.argv)>1 else here/'glacial.json').read_text())
W=branch/'.work/terrain-benchmarks'/profile['id']
W.mkdir(exist_ok=True,parents=True)
cache=branch/'.work/wc3'
prefix='war3.w3mod:_hd.w3mod:'
source=branch/'map/wc3'/profile['map']
def regions(ramp):
    found=[];s=set(map(tuple,np.argwhere(ramp)))
    while s:
        queue=[s.pop()]
        for y,x in queue:
            for e in ((y+1,x),(y-1,x),(y,x+1),(y,x-1)):
                if e in s:s.remove(e);queue.append(e)
        y,x=zip(*queue)
        found.append(list(map(int,[min(x),min(y),max(x),max(y),len(queue)])))
    return sorted(found)

with TemporaryDirectory(dir=W) as tmp:
    mpq,_=strip_hm3w_wrapper_if_present(source,Path(tmp))
    land=mpq_extract_bytes(mpq,'war3map.w3e',Path(tmp))
info=parse_w3e(land)
pal=info['groundTileCodes']
nx,ny=info['gridPoints']
ox,oy=info['originOffset']
a=np.frombuffer(land,'u1',offset=37+4*(len(pal)+len(info['cliffTileCodes']))).reshape(ny,nx,7)
tex=a[...,4]&15
var=a[...,5]&31
cliffvar=a[...,5]>>5
level=(a[...,6]&15).astype(float)
kind=a[...,6]>>4
ramp=(a[...,4]&16)!=0
wet=(a[...,4]&64)!=0
raw=(a[...,0]+a[...,1].astype(float)*256-8192)/512
ramps=regions(ramp)
stage=level.copy()
for x,y,X,Y,n in ramps:
 if X-x==2:stage[y:Y+1,x+1]=(level[y:Y+1,x]+level[y:Y+1,X])*.5
 else:stage[y+1,x:X+1]=(level[y,x:X+1]+level[Y,x:X+1])*.5
height=raw+stage-2
def sample(H,x,y):
 i=np.clip(np.asarray(x,dtype=int),0,nx-2);j=np.clip(np.asarray(y,dtype=int),0,ny-2)
 u=x-i;v=y-j
 return (H[j,i]*(1-u)+H[j,i+1]*u)*(1-v)+(H[j+1,i]*(1-u)+H[j+1,i+1]*u)*v
def resources(keys):
 paths={}
 missing=[]
 for k in sorted(set(keys)):
  if not k: continue
  for folder in [cache/'raw',ref/'wc3-placeholder/raw',W/'raw']:
   if (folder/k).is_file():
    paths[k]=folder/k;break
  else: missing.append(k)
 if missing:
  req=W/'request.txt';req.write_text('\n'.join(missing)+'\n')
  subprocess.run([str(ref/'tools/casc_tool'),'batch',str(ref/'wc3-casc'),str(req),str(W/'raw')],check=True)
  for k in missing:
   if not (W/'raw'/k).is_file():raise FileNotFoundError(k)
   paths[k]=W/'raw'/k
 return paths
def readpic(p,layer,limit=0):
 if layer=='normal':
  return np.asarray(Image.open(io.BytesIO(md.build_normal_png(p,limit))).convert('RGB'))
 im=Image.open(p).convert('RGBA' if layer=='diffuse' else 'RGB')
 if limit:im.thumbnail((limit,limit),Image.Resampling.LANCZOS)
 return np.asarray(im)
def corners(Z):
 return (Z[0,0],Z[0,-1],Z[-1,-1],Z[-1,0])
def meshes():
 names=[l.split()[-1] for l in (ref/'wc3-placeholder/data/casc_all_files.txt').read_text().splitlines() if re.search(r'war3\.w3mod:_hd\.w3mod:doodads/terrain/(?:city)?(?:cliffs|clifftrans)/(?:city)?(?:cliffs|clifftrans)[abchl]{4}[0-9]+\.mdx$',l)]
 sheets=resources(names)
 db=defaultdict(list)
 for name,path in sheets.items():
  g=md.parse_mdx(path.read_bytes())['geosets'][0]
  v=g['vertices'].astype(float)/128
  v[:,:2]-=np.rint(v[:,:2].min(axis=0))
  width,tall=map(int,np.rint(v[:,:2].max(axis=0)))
  ids=[]
  for xx,yy in [(0,0),(width,0),(width,tall),(0,tall)]:
   idx=np.argmin((v[:,0]-xx)**2+(v[:,1]-yy)**2)
   ids.append(round(v[idx,2]))
  if 'trans' in name:
   mid=[]
   for xx,yy in ([(1,0),(1,1)] if width==2 else [(0,1),(1,1)]):
    mask=(np.abs(v[:,0]-xx)<.005)&(np.abs(v[:,1]-yy)<.005)
    mid.append(.5 if np.any(mask & (np.abs(v[:,2]-.5)<.04)) else None)
   ids.extend(mid)
  db[(path.parent.name.lower(),width,tall,*ids)].append((path.stem,v,g['indices'].reshape(-1,3),g['uvs'],g['normals']))
 return db

def terrain():
 db=meshes()
 rims=[[],[]];covered=set();log=Counter()
 if info['version']!=11 or not set(pal).issubset(profile['ground']):raise ValueError('Check W3E or palette')
 # The upper nibble indexes this W3E's cliff palette, not a mesh family.
 # Resolve only referenced entries. Unused slots can be empty sentinels.
 table=parse_slk(ref/'wc3-placeholder/raw/war3.w3mod:terrainart/clifftypes.slk')
 bindings={};shoulders={}
 def binding(code):
  if code in bindings:return bindings[code]
  if code>=len(info['cliffTileCodes']):raise ValueError(f'Invalid cliff palette index {code}')
  tag=info['cliffTileCodes'][code]
  if tag not in table:raise ValueError(f'Unknown cliff type {tag}')
  row=table[tag]
  if code>=len(profile['cliffCaps']) or code>=len(profile['cliffSkins']):
   raise ValueError(f'Missing profile binding for cliff {tag}')
  cap=profile['cliffCaps'][code];skin=profile['cliffSkins'][code]
  if cap!=row['groundTile'] or skin not in (0,1) or row['texFile'].lower()!=f'cliff{skin}':
   raise ValueError(f'Cliff profile disagrees with SLK for {tag}')
  bindings[code]=dict(tag=tag,cap=cap,skin=skin,cliffs=row['cliffModelDir'],ramps=row['rampModelDir'])
  return bindings[code]
 def wall(x,y,w,h):
  block=stage[y:y+h+1,x:x+w+1]
  lows=block.min()
  ll=list(corners(block-lows))
  if w*h>1:
   mids=block[:,1] if w==2 else block[1,:]
   ll.extend(.5 if z%1 else None for z in mids)
  cs=kind[y:y+h,x:x+w]
  if not (cs<15).any():raise ValueError(f'Unmarked ramp cliff at {x},{y}')
  code=int(cs[cs<15][0])
  spec=binding(code)
  family=spec['ramps' if w*h>1 else 'cliffs'].lower()
  items=db.get((family,w,h,*ll))
  if not items:raise ValueError((x,y,w,h,code,family,ll,block))
  keys=sorted(items,key=lambda item:item[0])
  name,v,tri,st,no=keys[min(int(cliffvar[y,x]),len(keys)-1)]
  verts=v.copy();verts[:,0]+=x;verts[:,1]+=y
  # Store relief relative to the bilinear tier surface. At runtime both
  # sides of each seam use the exact same local battle survey.
  # The W3E cliff tier at the centre of a ramp is an integer.
  # Its display tier is the half-step shared by both shoulder pieces.
  verts[:,2]+=lows-sample(stage,verts[:,0],verts[:,1])
  rims[spec['skin']].append((verts,tri,st,no))
  log[name]+=1
  for j in range(y,y+h):
   for i in range(x,x+w):
    covered.add((i,j))
    if w*h>1:shoulders[i,j]=code
 for x,y,u,v,n in ramps:
  if u-x==2:
   for j in [y-1,v]:wall(x,j,2,1)
  else:
   for i in [x-1,u]:wall(i,y,1,2)
 # A W3E none sentinel has no cliff mesh. At a flooded terrain step
 # keep the original shore bed and brushes, do not invent a dry wall.
 def has_wall(x,y):
  if ramp[y:y+2,x:x+2].all():return False
  if kind[y,x]!=15:return True
  if not wet[y:y+2,x:x+2].any():raise ValueError(f'Unresolved dry cliff at {x},{y}')
  return False
 # The ground border inherits the groundTile of the adjacent cliff.
 # All corners of a cliff piece must meet its cap material, including the two shoulders.
 for y,x in np.argwhere(np.ptp(np.lib.stride_tricks.sliding_window_view(level,(2,2)),axis=(-1,-2))>0):
  if has_wall(x,y):tex[y:y+2,x:x+2]=pal.index(binding(int(kind[y,x]))['cap'])
 for x,y in covered:
  tex[y:y+2,x:x+2]=pal.index(binding(shoulders[x,y])['cap'])
 for y in range(ny-1):
  for x in range(nx-1):
   if (x,y) in covered:continue
   if np.ptp(level[y:y+2,x:x+2]) and has_wall(x,y):
    wall(x,y,1,1); continue
 return rims,covered,log,bindings

def opaque_water(table,tileset):
    # Water IDs use the W3E tileset prefix and the common shallow suffix.
    # The source multiplies the texture by the four depth colours. Only
    # an opaque zero multiplier makes its sampled RGB immaterial at all
    # depths. Leave animated, passable and coloured water to the usual path.
    row=table.get(tileset+'Sha')
    if not row or row['numTex']!=1 or row['impassable']!=1:return None
    samples=[[row[f'{stop}_{c}'] for c in 'RGBA'] for stop in ('Smin','Smax','Dmin','Dmax')]
    if any(rgba!=[0,0,0,255] for rgba in samples):return None
    return dict(waterID=row['waterID'],rgba=samples[0],lighting=bool(row['lighting']))

def compile_pack():
    rims,covered,log,bindings=terrain()
    row=next(r for r in json.loads((cache/'scenery/audit.json').read_text())['summary'] if r['file']==profile['map'])
    if row['palette']!=pal:raise ValueError('Stale game brush list')
    codes=sorted(map(int,np.unique(tex)))
    table=parse_slk(ref/'wc3-placeholder/raw/war3.w3mod:terrainart/terrain.slk')
    sheets={k:prefix+table[pal[k]]['dir'].replace(chr(92),'/').lower()+'/'+table[pal[k]]['file'].lower() for k in codes}
    walls=[prefix+f"_tilesets/{profile['tileset'].lower()}.w3mod:replaceabletextures/cliff/cliff{i}" for i in range(2)]
    layers=['diffuse','normal','orm']
    files=resources([b+'_'+l+'.dds' for b in [*sheets.values(),*walls] for l in layers])
    shapes={k:Image.open(files[b+'_diffuse.dds']).size for k,b in sheets.items()}
    if any(wh not in [(2048,1024),(1024,1024)]for wh in shapes.values()):raise ValueError(shapes)
    packed=io.BytesIO()
    def add(data):
        pos=packed.tell();packed.write(data);return [pos,len(data)]
    def compressed(a):return add(zlib.compress(a.tobytes(),5))
    def webp(pix):
        b=io.BytesIO()
        Image.fromarray(pix).save(b,format='WEBP',lossless=True,method=2,exact=True)
        return add(b.getbuffer())

    # Index only the actual 256px source samples used by this edition.
    # Slot zero is transparent padding. No RGB is lost under an alpha mask.
    ids={}
    def chip(k,u,v):
        return ids.setdefault((k,u,v),len(ids)+1)
    cells=np.zeros((ny-1,nx-1,4),dtype=np.uint8)
    for y in range(ny-1):
        for x in range(nx-1):
            if (x,y)in covered:continue
            corners=[(y,x),(y,x+1),(y+1,x+1),(y+1,x)]
            brushes=[int(tex[q]) for q in corners]
            for slot,k in enumerate(sorted(set(brushes))):
                if slot==0:
                    sub=int(var[corners[brushes.index(k)]])
                    wide=shapes[k][0]==2048
                    if wide and sub<16:u,v=4+sub%4,sub//4
                    elif sub==(16 if wide else 0):u,v=0,0
                    else:u,v=3,3
                else:
                    mask=sum(bit for bit,t in zip((2,1,4,8),brushes) if t==k)
                    u,v=mask%4,mask//4
                cells[y,x,slot]=chip(k,u,v)
    count=np.count_nonzero(cells[:,:,0])
    if count+len(covered)!=(nx-1)*(ny-1):raise ValueError('Missing or duplicate cells')
    # Keep borders separate between mip levels. Accumulate retention from
    # each painted layer with precisely the same alpha composition as the GPU.
    columns=min(15,math.ceil(math.sqrt(len(ids)+1)))
    rows=math.ceil((len(ids)+1)/columns)
    side=272
    raw_retention=np.zeros((ny-1,nx-1,8,8),'f')
    textures={}
    for layer in layers:
        inputs={k:readpic(files[b+'_'+layer+'.dds'],layer) for k,b in sheets.items()}
        atlas=np.zeros((side*rows,side*columns,4 if layer=='diffuse' else 3),'u1')
        alpha=np.zeros((len(ids)+1,8,8),'f')
        retention=np.zeros(len(ids)+1,'f')
        for (k,u,v),slot in ids.items():
            tile=inputs[k][v*256:v*256+256,u*256:u*256+256]
            j,i=divmod(slot,columns)
            atlas[j*side:j*side+side,i*side:i*side+side]=np.pad(tile,((8,8),(8,8),(0,0)),mode='edge')
            if layer=='diffuse':
                alpha[slot]=tile[::-1,:,3].reshape(8,32,8,32).mean((1,3))/255
                retention[slot]=RULES['ground'][profile['ground'][pal[k]]]
        textures['land'+layer]=webp(atlas)
        if layer=='diffuse':
            for i in range(4):
                k=cells[:,:,i]
                a=alpha[k] if i else 1
                raw_retention+=(retention[k,None,None]-raw_retention)*a
            # The two cliff caps use their own stationary brush.
            for x,y in covered:raw_retention[y,x]=RULES['ground'][profile['ground'][pal[tex[y,x]]]]
        for j,b in enumerate(walls):textures[f'cliff{j}'+layer]=webp(readpic(files[b+'_'+layer+'.dds'],layer))
    fragments=[]
    for skin,group in enumerate(rims):
        if not group:continue
        n=0;vertices=[];indices=[]
        for v,tri,uv,normal in group:
            vertices.append(np.column_stack((v,normal,uv)).astype('<f4'))
            indices.append(tri.astype('<u4')+n);n+=len(v)
        fragments.append(dict(skin=skin,vertices=compressed(np.vstack(vertices)),indices=compressed(np.vstack(indices)),pieces=len(group)))
    packed_snow=np.rint(raw_retention.transpose(0,2,1,3)*255).astype('u1')
    data=dict(version=1,key=row['key'],w=nx-1,h=ny-1,scale=48,tiles=pal,
        cells=compressed(cells),snow=compressed(packed_snow),cliffs=fragments,
        columns=columns,rows=rows,side=side,chipCount=len(ids),textures=textures,
        finish=dict(seed=1881,crystals=[]))
    water=opaque_water(parse_slk(ref/'wc3-placeholder/raw/war3.w3mod:terrainart/water.slk'),info['mainTileset'])
    if water:data['opaqueWater']=water
    meta=json.dumps(data,separators=(',',':')).encode()
    root=branch/'assets/environment/wc3-maps'/profile['id']/profile['revision']
    root.mkdir(exist_ok=True,parents=True)
    temp=root/'terrain.tmp'
    temp.write_bytes(struct.pack('<I',len(meta))+meta+packed.getvalue())
    temp.replace(root/'terrain.bin')
    stepped=np.ptp(np.lib.stride_tricks.sliding_window_view(level,(2,2)),axis=(-1,-2))>0
    unmarked=(kind[:-1,:-1]==15)&stepped
    for x,y in covered:unmarked[y,x]=False
    wet_count=np.lib.stride_tricks.sliding_window_view(wet,(2,2)).sum(axis=(-1,-2))
    missing=Counter(int(n) for n in wet_count[unmarked])
    if count+len(covered)!=(nx-1)*(ny-1):raise ValueError('Incomplete W3E grid')
    stats=dict(cliffBindings=bindings,steppedGroundByWetCorners=dict(missing),key=row['key'],cells=int(count),cliffCells=len(covered),ramps=ramps,charts=len(ids),
              brushes=[pal[k] for k in codes],pieces=dict(log),cliffs=[r['pieces']for r in fragments],
              size=packed.tell(),wetCells=row['flooded'],shallow=row['shallow'])
    if water:stats['opaqueWater']=water
    (W/'audit.json').write_text(json.dumps(stats,ensure_ascii=False,indent=2))
    print({k:v for k,v in stats.items() if k!='pieces'})

if __name__=='__main__':compile_pack()
