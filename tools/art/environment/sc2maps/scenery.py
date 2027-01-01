"""Static M3 regions, projected ground splats and authored scatter."""
from source_io import *
sys.path.insert(0,str(HERE.parent/'belshir'))
import pack as pk

def bridge_model(path):
    # Read only known static regions. The optional DMM destruction stream is
    # irrelevant to a permanent crossing and is unsupported by the M3 library.
    buf=locate(path).read_bytes()
    sections=mesh.sections(buf)
    def only(tag):
        [idx]=[i for i,e in enumerate(sections) if e[0]==tag]
        return idx
    def records(i,tag):
        name,o,n,v=sections[i]
        if name!=tag:raise ValueError('Unexpected bridge reference '+name)
        return mesh.record(name,v)[0].createInstances(buffer=buf[o:], count=n,checkExpectedValue=False)
    def string(ref):
        if not ref.entries:return ''
        name,o,n,v=sections[ref.index]
        if name!='CHAR':raise ValueError(name)
        return buf[o:o+n].split(b'\0')[0].decode()
    mats=records(only('MAT_'),'MAT_')
    for m in mats:
        m.name=string(m.name)
        for key in pk.LAYER_NAMES:
            ref=getattr(m,key+'Layer')
            layers=records(ref.index,'LAYR') if ref.entries else []
            for layer in layers:layer.imagePath=string(layer.imagePath)
            setattr(m,key+'Layer',layers)
    # DMM clips may have their own auxiliary byte streams. Read only
    # the vertex buffer referenced by MODL, as the static mesh decoder does.
    _,mod,_,_=sections[only('MODL')]
    n,vertexIndex=struct.unpack_from('<II',buf,mod+100)
    kind,o,available,_=sections[vertexIndex]
    if kind!='U8__' or n>available:raise ValueError('Broken M3 vertex stream '+path)
    division=SimpleNamespace(objects=records(only('BAT_'),'BAT_'),regions=records(only('REGN'),'REGN'))
    return SimpleNamespace(vFlags=int(mesh.meta[path]['fmt'],16),vertices=buf[o:o+n],standardMaterials=mats,
        materialReferences=records(only('MATM'),'MATM'),divisions=[division],sequences=[],sequenceTransformationCollections=[])

@lru_cache(None)
def load_model(path):
    if any(s[0]=='DMMN'for s in mesh.sections(locate(path).read_bytes())):
        return bridge_model(path)
    return mesh.m3.loadModel(str(locate(path)),False)

def literal_layers(mat):
    # In several Liberty shop signs / landing lights the colour and
    # emissive slots are literal M3 COL values (LAYR 0x400), not files.
    # Materialise one texel per unique colour for the shared layer encoder.
    from PIL import Image
    for attr in ('diffuseLayer','emissiveLayer','specularLayer'):
        layers=getattr(mat,attr,[])
        if not layers or layers[0].imagePath or not (layers[0].flags&0x400):continue
        layer=layers[0]
        color=layer.color.initValue
        rgba=(color.red,color.green,color.blue,color.alpha)
        rel='generated/'+pk.art.spec['id']+'/constant-'+bytes(rgba).hex()+'.png'
        dst=CACHE/rel
        if not dst.is_file():
            dst.parent.mkdir(parents=True,exist_ok=True)
            Image.new('RGBA',(1,1),rgba).save(dst)
        layer.imagePath=rel

def classify(typ,path,mi,mat,region):
    if not mat or 'shadow' in mat.name.lower():return None
    # Discard collision-only splats and inactive shatter / debris regions.
    # The BAT_ order and material index differ even between drift variants.
    selected=pk.art.spec.get('staticRegions',{}).get(typ)
    if selected is not None and mi not in selected:return None
    if typ=='DestructibleIce6x6' and mi==6 and region.numberOfVertices<1000:return None
    if typ in ('SnowDriftsLarge','ProtossTarmacDockingBay') and mat.name=='Splats':return None
    if typ in ('StoreFrontNeonSigns','StoreFrontNeonTubes','LandingLights'):
        literal_layers(mat)
    if typ in ('BelShirTree','AiurTempleBuildings'):
        leaf=any(token in mat.name.lower() for token in ('leaf','leaves'))
        if leaf or typ=='BelShirTree':return (4,True,60 if leaf else 0)
    if typ in ('RockMixIceWorld','RockMixMeinhoff','RockMixUlaan'):return (4,True,0)
    if typ=='IceBridge' and mi in (0,6):return None
    return (6 if mat.blendMode else 0,False,0)

def stamp_floor(a,path,pos,turn,size,ao=None,socket=False):
    start=0
    for mi,v,n,uv,tri in a.geometry(path):
        if socket and load_model(path).materialReferences[mi].materialType!=4:
            # The full-face additive helper occupies vertex paint slots,
            # but is not opaque terrain. Keep the authored centre opening.
            start+=len(v)
            continue
        pts=(v*size)@turn+pos
        pts[:,2]+=sample(a.offset,*pts[:,:2].T) if ao is not None else 0
        shade=ao[start:start+len(pts)] if ao is not None else sample(a.ao,*pts[:,:2].T)
        pk.groups[0].append((pts,norm((n/size)@turn),uv,None,tri,np.rint(shade*255).astype('u1')))
        start+=len(pts)
    if ao is not None and start!=len(ao):raise ValueError('Terrain object/vertex mismatch')

def project(a,path,pos,theta,size):
    model=load_model(path)
    if not model.projections:raise ValueError('No projected decal '+path)
    for b in model.projections:
        ref=model.materialReferences[b.materialReferenceIndex]
        if ref.materialType==9:
            from extended_sites import baked_splat
            mat=baked_splat(model.splatTerrainBakeMaterials[ref.materialIndex])
            stage([a.inspect_models.tex(t.imagePath) for k in ('diffuse','normal','specular')
                   if (t:=a.mesh.conv.layer_first(mat,k+'Layer')) and t.imagePath],a.spec['id']+'-projections')
        else:mat=pk.standard(model,b.materialReferenceIndex)
        if mat is None:raise ValueError('Unsupported projected material '+path)
        mid=pk.material(mat,pk.tracks(model),8,False,0,path,True)
        x0,x1,y0,y1=[getattr(b,'box'+k+'Offset').initValue for k in ('LeftX','RightX','FrontY','BackY')]
        v,u=np.mgrid[0:1:13j,0:1:13j].astype('f').reshape(2,-1)
        box=np.column_stack((x0+(x1-x0)*u,y0+(y1-y0)*v,u*0))
        pts,t,rest=projected_frame(model,b,box,size,theta,pos)
        stats=a.projectors.setdefault(path,dict(draws=0,nonIdentity=0))
        stats['draws']+=1
        if not np.allclose(rest,np.eye(4),atol=1e-5):stats['nonIdentity']+=1
        pts[:,2]=sample(a.ground,*pts[:,:2].T)+.034
        i=np.arange(len(u)).reshape(13,13)[:-1,:-1].ravel()
        tri=np.vstack((np.stack([i,i+1,i+14],1),np.stack([i,i+14,i+13],1)))
        uv=np.column_stack([u,1-v])
        pk.groups[mid].append((pts,np.tile([0,0,1],(len(u),1)),uv,t,tri))

def scenery(a):
    a.extended_materials=True
    a.files=assets(a)
    # The M3 metadata catalogue omits gloss and projection references.
    additional=set()
    for path in {p for files in a.files.values() for p in files}:
        for mat in load_model(path).standardMaterials:
            for name in pk.LAYER_NAMES:
                layer=a.mesh.conv.layer_first(mat,name+'Layer')
                if layer and layer.imagePath:
                    image=a.inspect_models.tex(layer.imagePath)
                    if image:additional.add(image)
    stage(additional,a.spec['id']+'-additional')
    a.projectors={}
    a.movieFrames=set()
    a.load_model=load_model
    a.classify=classify
    def adjust(typ,mid,pts,pos):
        if typ=='ProtossTarmac':
            pts[:,2]=sample(a.ground,*pts[:,:2].T)+.022
    a.adjust=adjust
    count=Counter();skipped=Counter();editor=Counter();a.crossings=[]
    socketAngles={};deferred=Counter();decorativeBridges=[]
    for node in a.s['z'].findall('cliffDoodadList/cliffDoodad'):
        x,y,tier=map(int,map(float,node.get('pos').split()))
        [path]=[p for p in a.files['_terrain'] if node.get('name').lower().rstrip('0123456789') in p]
        theta=int(node.get('rot'))*math.pi/2
        socket=a.spec.get('terrainSockets',{}).get(node.get('name'))
        if socket:
            # Some level-B sockets store a zero third component in XML.
            # The actual terrain tier comes from the aligned vertex grid.
            tier=a.s['levels'][y,x]
            socketAngles[(socket,x,y)]=theta
        stamp_floor(a,path,[x,y,[0,8,10,12][tier]],rotation(theta),1,a.special[x,y],bool(socket))
        count['terrain-object']+=1
    for el in a.obj:
        unit=el.tag=='ObjectUnit'
        typ=el.get('UnitType') if unit else el.get('Type')
        if (unit and typ not in a.spec['objects']) or el.tag not in ('ObjectUnit','ObjectDoodad'):continue
        if typ in a.spec.get('weatherObjects',[]):skipped[typ]+=1;continue
        if typ in a.spec.get('editorMarkers',[]) or typ in a.invisibleActors:editor[typ]+=1;continue
        pos=vector(el.get('Position'))
        if unit or el.find('Flag[@Index="HeightAbsolute"][@Value="1"]') is None:
            pos[2]+=sample(a.ground,*pos[:2])
        theta=float(el.get('Rotation','0'))
        if unit:
            theta=socketAngles.pop((typ,round(pos[0]),round(pos[1])),theta)
        size=vector(el.get('Scale','1,1,1'))
        if typ in a.resolvedCModels:size*=vector(a.resolvedCModels[typ]['scale'])
        var=int(el.get('Variation','0'))
        ps=a.files[typ]
        path=next((p for p in ps if Path(p).stem.endswith('_'+str(var).zfill(2))),ps[var%len(ps)])
        if typ in ('IceBrokenGroundEdging','BrokenGroundEdging','XelNagaTornPlates'):stamp_floor(a,path,pos,rotation(theta),size)
        elif not mesh.meta[path].get('count') and (typ in a.spec.get('projected',[]) or load_model(path).projections):
            # PRJT-only models describe a ground decal, not a missing mesh.
            project(a,path,pos,theta,size)
        else:
            if not mesh.meta[path].get('count'):
                model=load_model(path)
                if model.particles or getattr(model,'ribbons',[]) or getattr(model,'lights',[]):
                    deferred[typ]+=1
                    continue
            if not pk.template(typ,path):raise ValueError('No renderable regions '+typ+' '+path)
            pk.place(typ,var,pos,size,theta)
        if typ in a.spec.get('bridgeTypes',[]):
            if el.find('Flag[@Index="NoDoodadFootprint"][@Value="1"]') is not None:
                decorativeBridges.append(dict(type=typ,id=el.get('Id'),reason='NoDoodadFootprint'))
            else:a.crossings.append((pos,theta,size,path))
        count[typ]+=1
    if socketAngles:raise ValueError('Missing physical landmark for terrain sockets '+str(socketAngles))
    rng=np.random.default_rng(a.spec['seed'])
    by_slot=[sorted({r['model'] for r in a.catalog['tiles'][brush]['foliage']}) for brush in a.s['textures']]
    placed=Counter();unbound=Counter()
    for x,y,slot in a.s['fluff']:
        slot=int(slot)
        # t3FluffDoodad selects the terrain texture slot even when just
        # one brush has a DoodadEntry. Never plant that brush on every tile.
        if slot>=len(by_slot):raise ValueError('Invalid scatter brush index')
        candidates=by_slot[slot]
        if not candidates:
            unbound[a.s['textures'][slot]]+=1
            continue
        typ=candidates[int(rng.integers(len(candidates)))]
        variant=int(rng.integers(len(a.files[typ])))
        pk.place(typ,variant,np.array([x,y,sample(a.ground,x,y)]),rng.uniform(*a.spec['scatterScale']),rng.uniform(0,2*math.pi))
        count[typ]+=1;placed[typ]+=1
    from hardtiles import attach
    return dict(instances=count,weatherMarkers=skipped,editorMarkers=editor,hardtiles=attach(a,pk),
                projectors=a.projectors,localizedImages=dict(sorted(a.inspect_models.localized.items())),decorativeBridges=decorativeBridges,invisibleActors=a.invisibleActors,moviePosters=sorted(a.movieFrames),deferredEffects=deferred,resolvedModels=a.resolvedCModels,scatter=placed,
                scatterAnchors=len(a.s['fluff']),unboundScatterByBrush=unbound)
