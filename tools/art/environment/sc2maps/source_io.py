"""Read the project's local SC2 terrain library. No mission code is executed."""
from pathlib import Path
from collections import Counter
from types import SimpleNamespace
from functools import lru_cache
import json, re, sys, struct, subprocess, math
import xml.etree.ElementTree as ET
import numpy as np
from scipy.ndimage import map_coordinates

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
LIB=(ROOT/'参考/地貌/SC2-3.1.4').resolve()
CACHE=ROOT/'.work/sc2-maps/input'
PROFILES=HERE/'profiles'
sys.path.insert(0,str(LIB/'scripts'))
import mesh
import inspect_models
mesh.load_meta()
mesh.meta.update(json.loads((LIB/'inventory/campaign-meta.json').read_text()))
def catalog_file(name):
    return json.loads((LIB/name).read_text().partition('=')[2].strip().rstrip(';'))
catalog=catalog_file('catalog.js')
modelindex=catalog_file('sources.js')
index={p[1] for l in (ROOT/'参考/sc2-placeholder/data/casc_all_files.txt').read_text().splitlines()
       if len(p:=l.split())==2 and p[0].isdigit()}

def locate(p):
    if not p:raise ValueError('Empty local asset reference')
    raw=LIB/'raw'/p
    return raw if raw.is_file() else CACHE/p

def stage(paths,label):
    missing=sorted({p for p in paths if p and not locate(p).is_file()})
    if not missing:return
    for p in missing:
        if p not in index or p.startswith('/') or '..' in p.split('/'):raise ValueError('Unavailable local file '+p)
    CACHE.mkdir(parents=True,exist_ok=True)
    file=CACHE.parent/(label+'.txt')
    file.write_text(''.join(p+'\n' for p in missing))
    subprocess.run([ROOT/'参考/tools/casc_tool','batch',ROOT/'参考/sc2-casc',file,CACHE],check=True)
    failed=[p for p in missing if not locate(p).is_file()]
    if failed:raise FileNotFoundError(str(failed[:5]))

class Resolver:
    def __truediv__(self,p):return locate(p)
mesh.raw=inspect_models.raw=Resolver()
def vector(s):return np.asarray([float(x)for x in s.split(',')],dtype='f')
def rotation(a):
    c,s=math.cos(a),math.sin(a)
    return np.array([[c,s,0],[-s,c,0],[0,0,1]],'f')
def projected_frame(model,projector,points,size,theta,pos):
    """SC2 orthographic splat box is local to the projector bone (row vectors)."""
    joint=model.absoluteInverseBoneRestPositions[projector.boneIndex].matrix
    rest=np.linalg.inv(np.array([[getattr(getattr(joint,row),col) for col in 'xyzw'] for row in 'xyzw']))
    if not np.isfinite(rest).all() or not np.allclose(rest[:,3],[0,0,0,1],atol=1e-5):
        raise ValueError('Invalid projector bind matrix')
    # Local box -> bone -> nonuniform instance scale -> map yaw and translation.
    world=rotation(theta)
    basis=(rest[:3,:3]*size)@world
    result=points@basis+(rest[3,:3]*size)@world+pos
    ux,uy=basis[0,:2]
    area=np.linalg.det(basis[:2,:2])
    if abs(area)<1e-8:raise ValueError('Edge-on terrain projector')
    tangent=np.array([ux,0.,-uy])/math.hypot(ux,uy)
    return result,np.tile([*tangent,-np.sign(area)],(len(points),1)),rest

def norm(a):return a/np.maximum(np.linalg.norm(a,axis=1,keepdims=True),.00001)
def sample(grid,x,y):
    xy=np.stack(np.broadcast_arrays(y,x),axis=0)
    return map_coordinates(grid,xy.reshape(2,-1),order=1,mode='nearest').reshape(xy.shape[1:])
def rotations(seq):return [seq[j:]+seq[:j]for j in range(4)]

def config(name):
    if not re.fullmatch('[a-z][a-z0-9-]{1,39}',name):raise ValueError('Invalid map id')
    spec=json.loads((PROFILES/(name+'.json')).read_text())
    if spec['id']!=name or not re.fullmatch(r'[0-9]+',spec['version']):raise ValueError('Bad map id or version')
    if spec.get('adapter') not in (None,'extended','arcade','endion'):raise ValueError('Unknown terrain adapter')
    if name in ('training','local','storm','lab','coastal','ashes','glacial') or spec.get('profile') not in (None,'belshir'):
        raise ValueError('Reserved map id or unsupported adapter')
    if (name=='belshir')!=(spec.get('profile')=='belshir'):raise ValueError('Legacy adapter is exclusive to TTosh02')
    if spec['biome'] not in ['glacier','jungle','desert','badlands','twilight','orbital','volcanic','facility']:raise ValueError('Unknown biome')
    if not 2<=len(spec['starts'])<=8:raise ValueError('2–8 start positions required')
    if not spec['views'] or not any(p[0]=='base' for p in spec['views']):raise ValueError('Missing base camera')
    if any(len(v) not in (4,5) or not re.fullmatch('[a-z][a-z0-9_-]*',v[0])for v in spec['views']):raise ValueError('Invalid camera')
    if len(set(p[0]for p in spec['views']))!=len(spec['views']):raise ValueError('Duplicate camera')
    if spec['source']+'/t3terrain.xml' not in index:raise ValueError('Map not present in local archive')
    return spec

def active_tiles(z):
    entries=sorted(z.findall('textureList/*'),key=lambda row:int(row.get('i')))
    # Later editors reserve 64 slots. Only empty trailing slots may be ignored.
    if len(entries) not in (8,64) or [int(row.get('i'))for row in entries]!=list(range(len(entries))):
        raise ValueError('Unexpected terrain slot sequence')
    names=[row.get('name','')for row in entries]
    if not all(names[:8]) or any(names[8:]):raise ValueError('Unsupported terrain slot assignment')
    return names[:8]

def source(spec):
    folder=spec['source']
    wanted=['t3terrain.xml','objects','t3heightmap','t3texturemasks','t3fluffdoodad','t3syncclifflevel',
        't3syncheightmap','t3cellflags','t3vertcol','t3water','t3hardtile','paintedpathinglayer','mapinfo',
        'enus.sc2data/localizeddata/gamestrings.txt','zhtw.sc2data/localizeddata/gamestrings.txt',
        'base.sc2data/gamedata/lightdata.xml','base.sc2data/gamedata/waterdata.xml','base.sc2data/gamedata/terraindata.xml']
    stage([folder+'/'+p for p in wanted if folder+'/'+p in index],spec['id']+'-map')
    data=CACHE/folder
    z=ET.parse(locate(folder+'/t3terrain.xml')).find('heightMap')
    w,h=(int(i)-1 for i in z.get('dim').split())
    if z.get('tileSet')!=spec['tileset'] or w%8 or h%8 or max(w,h)>248:raise ValueError('Unsupported dimensions or tileset')
    if any(not (0<=x<w and 0<=y<h)for x,y,*_ in [*spec['starts'],*[v[2:]for v in spec['views']]]):raise ValueError('Point outside map')
    obj=ET.parse(locate(folder+'/objects')).getroot()
    names=active_tiles(z)
    styles=[e.get('name')for e in z.find('cliffSetList')]
    if len(names)!=8 or not 1<=len(styles)<=2:raise ValueError('Expected eight layers and one or two cliff skins')
    refs=[catalog['cliffs'][style]['group'].lower() for style in styles]
    def read(p):return locate(folder+'/'+p).read_bytes()
    buf=read('t3texturemasks')
    if len(buf)!=64+w*h*256 or struct.unpack_from('<II',buf,12)!=(w*8,h*8):raise ValueError('Bad mask grid')
    b=np.frombuffer(buf,'u1',offset=64).reshape(8,-1)
    mask=np.stack([b>>4,b&15],-1).reshape(8,h//8,w//8,64,64).transpose(0,1,3,2,4).reshape(8,h*8,w*8)
    a=np.frombuffer(read('t3heightmap'),'<u2',offset=32).reshape(h+1,w+1,3)
    v=z.find('vertData');coeff=float(v.get('quantizeScale'));bias=float(v.get('quantizeBias'))
    heights=a[:,:,0]*coeff-bias
    offset=heights-np.median(heights)
    ground=offset+a[:,:,1]*coeff-bias+float(v.get('standardHeight'))
    levels=a[:,:,2]
    q=levels[::2,::2]
    corners=np.stack((q[:-1,:-1],q[:-1,1:],q[1:,1:],q[1:,:-1]),axis=2)
    cells=np.full((3,w*h//4),-1,dtype=int)
    for row in z.find('cliffCellList'):
        cells[:,int(row.get('i'))]=[int(row.get(k))for k in ('f','cid','cvar')]
    flags,skin,var=cells.reshape(3,h//2,w//2)
    ao=np.ones((h+1,w+1),'f');wall={};special={}
    buf=read('t3vertcol');i=32
    while i<len(buf):
        uid,t,x,y,X,Y,_,_,n=struct.unpack_from('<IIffffIII',buf,i)
        values=np.frombuffer(buf,'u1',n,i+36).astype('f')/255
        if t==1 and n==25:ao[round(y):round(Y)+1,round(x):round(X)+1]=values.reshape(5,5)
        if t==2:wall[round((y+Y-2)/4),round((x+X-2)/4)]=values
        if t==8:special[round((x+X)/2),round((y+Y)/2)]=values
        i+=36+n
    if len(wall)!=np.count_nonzero((flags>=0)&((flags&1)==1)):raise ValueError('Cliff vertex count mismatch')
    buf=read('t3fluffdoodad')
    fluff=np.frombuffer(buf,[('x','<f4'),('y','<f4'),('t','u1')],offset=28)
    s=dict(w=w,h=h,z=z,mask=mask,textures=names,styles=styles,refs=refs,flags=flags,corner=corners,skin=skin,var=var,levels=levels,fluff=fluff)
    return SimpleNamespace(spec=spec,lib=LIB,ref=ROOT/'参考',data=data,read=read,s=s,obj=obj,w=w,h=h,ao=ao,offset=offset,
        slope=np.gradient(offset),ground=ground,wallAO=wall,special=special,catalog=catalog,modelindex=modelindex,
        mesh=mesh,inspect_models=inspect_models,locate=locate,rotation=rotation,sample=sample,rotations=rotations,
        norm=norm,geometry=mesh.geometry)

def material_resolver(spec):
    # Campaign-only image paths are not included in the base DDS catalogue.
    # Prefer existing bindings. Accept campaign images only by full relative
    # path in the installed campaign lineage, never by filename similarity.
    root=spec['source'].split('/base.sc2maps/',1)[0]+'/base.sc2assets/'
    aliases=spec.get('textureBindings',{})
    lineage=['liberty','swarm','void']
    origin=root.partition('/')[2].split('.',1)[0]
    parents=lineage[:lineage.index(origin)+1] if origin in lineage else []
    localized={}
    locales=('base','zhcn','zhtw','enus')
    @lru_cache(None)
    def localized_path(key):
        if not key.startswith('assets/') or not key.endswith(('.dds','.ogv')) or '..' in key.split('/'):return ''
        for campaign in reversed(parents):
            for locale in locales:
                path=f'campaigns/{campaign}.sc2campaign/{locale}.sc2assets/{key}'
                if path in index:
                    localized[key]=path
                    return path
        return ''
    def texture(name):
        if not name:return ''
        key=name.lower().replace(chr(92),'/')
        if key.startswith('generated/'+spec['id']+'/constant-'):return key
        mapped=aliases.get(key.split('/')[-1])
        if mapped:return mapped
        resolved=inspect_models.tex(name)
        if resolved:return resolved
        candidate=root+key
        return candidate if candidate in index else localized_path(key)
    return SimpleNamespace(tex=texture,localized=localized)

@lru_cache(None)
def unit_doodad_model(typ):
    # Some CActorDoodads reference same-id unit/building models not indexed
    # under the terrain catalogue. Accept only a single explicit local model.
    found=set()
    root=ROOT/'参考/sc2-placeholder/raw/mods'
    for folder in sorted(root.glob('*.sc2mod/base.sc2data/gamedata')):
        if not (folder/'modeldata.xml').is_file():continue
        for rec in ET.parse(folder/'modeldata.xml').iter('CModel'):
            if rec.get('id')!=typ:continue
            model=rec.find('Model')
            if model is None or not model.get('value'):continue
            path=model.get('value').replace(chr(92),'/').lower()
            lo=rec.find('ScaleMin');hi=rec.find('ScaleMax')
            scale=lo.get('value') if lo is not None and hi is not None and lo.get('value')==hi.get('value') else '1,1,1'
            for p in index:
                if p.endswith('/'+path) and p.endswith('.m3'):found.add((p,scale))
    if len(found)!=1:raise ValueError('Missing or ambiguous CModel for '+typ)
    return next(iter(found))

@lru_cache(None)
def actor_bindings(source):
    # Overlays update only fields they declare. In particular an editor
    # preview model does not replace the in-game Invisible model.
    actors={}
    for mod in ['core','liberty','swarm','void']:
        path=ROOT/'参考/sc2-placeholder/raw/mods'/(mod+'.sc2mod/base.sc2data/gamedata/actordata.xml')
        if path.is_file():
            for node in ET.parse(path).iter('CActorDoodad'):
                tag=node.get('id')
                if not tag:continue
                props=actors.setdefault(tag,{})
                for e in node:
                    if e.tag in ('Model','EditorModel','Footprint') and e.get('value'):props[e.tag]=e.get('value')
        if source.startswith('campaigns/'+mod+'.'):break
    return actors


def exact_family(tag):
    # Only an exact directory and basename (optionally numbered)
    # form a family. Do not silently merge variants across archives.
    key=tag.casefold()
    if not re.fullmatch('[a-z0-9_]+',key):return []
    pattern=re.compile(r'/assets/(?:doodads|splats)/'+key+'/'+key+r'(?:_\d+)?\.m3$')
    found=sorted(p for p in index if pattern.search(p))
    if len({p.rsplit('/',1)[0] for p in found})!=1:return []
    return found


def assets(art):
    art.resolvedCModels={}
    art.invisibleActors={}
    actors=actor_bindings(art.spec['source'])
    types=set(o.get('Type') for o in art.obj.iter('ObjectDoodad'))|set(art.spec['objects'])
    types.difference_update(art.spec.get('weatherObjects',[]),art.spec.get('editorMarkers',[]))
    for t in art.s['textures']:types.update(row['model']for row in catalog['tiles'][t]['foliage'])
    files={}
    for name in sorted(types):
        if name in art.spec.get('models',{}):
            files[name]=art.spec['models'][name];continue
        hits=[v for k,v in catalog['props'].items() if name in v['actors'] or v['id']==name or k.split('/')[-1]==name.lower()]
        if len(hits)>1:
            # Alias lists can be shared across mods. Only accept a unique
            # exact directory and variant set, preserving punctuation.
            expected=exact_family(actors.get(name,{}).get('Model',name))
            if expected:
                hits=[v for v in hits if sorted(row[0] for row in v['variants'])==expected]
        if not hits:
            actor=actors.get(name,{})
            if actor.get('Model')=='Invisible' and actor.get('EditorModel') and actor.get('Footprint'):
                art.invisibleActors[name]=actor
                continue
            paths=exact_family(actor.get('Model',name))
            if paths:
                files[name]=paths
                art.resolvedCModels[name]=dict(variants=paths,scale='1,1,1')
                continue
            model,scale=unit_doodad_model(actor.get('Model',name))
            files[name]=[model]
            art.resolvedCModels[name]=dict(path=model,scale=scale)
            continue
        if len(hits)!=1:raise ValueError('Supply an explicit model binding for '+name)
        files[name]=[v[0] for v in sorted(hits[0]['variants'],key=lambda v:v[0])]
    extra=[p for p in index if p.endswith('.m3') and '/terrainobjects/' in p and any(n.get('name').lower().rstrip('0123456789') in p for n in art.s['z'].findall('cliffDoodadList/cliffDoodad'))]
    if extra:files['_terrain']=sorted(extra)
    paths=[p for ps in files.values()for p in ps]
    stage(paths,art.spec['id']+'-models')
    missing=[p for p in paths if p not in mesh.meta]
    for p in missing:
        _,meta=inspect_models.inspect(p)
        if 'error'in meta: meta=mesh.compatible(p)
        mesh.meta[p]=meta
    images={m[k]for p in paths for m in mesh.meta[p]['mats'] for k in ('d','s','a','e','e2','n') if m.get(k)}
    # Generated single-texel M3 colours use the same resolver as bound
    # textures, even when the profile has no explicit image aliases.
    art.inspect_models=material_resolver(art.spec)
    images.update(art.spec.get('textureBindings',{}).values())
    for name in art.s['styles']:
        for m in mesh.m3.loadModel(str(locate(catalog['cliffs'][name]['src'])),False).standardMaterials:
            for k in ['diffuse','normal','alphaMask','specular','emissive']:
                t=mesh.conv.layer_first(m,k+'Layer')
                if t and t.imagePath:images.add(inspect_models.tex(t.imagePath))
    stage(images,art.spec['id']+'-textures')
    return files
