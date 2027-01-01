"""PLACEHOLDER_SC2. Resolve water from the local TTosh02 archive, plus its shoreline and cascade emitters."""
import functools
import math
from pathlib import Path
import struct
import subprocess
import zlib
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial.transform import Rotation

SAMPLES = 12
WATER_OBJECTS = ('Waterfall', 'RockWaterfall', 'TempleSpout')


def vec(v):
    return [v.x,v.y,v.z]


def color(c):
    return [v/255 for v in (c.red,c.green,c.blue,c.alpha)]


def prepare(pk):
    art=pk.art
    directory=pk.ROOT/'.work/bel-water'
    cache=directory/'input'
    cache.mkdir(exist_ok=True,parents=True)
    def data(mod,filename):
        return ET.parse(art.ref/'sc2-placeholder/raw/mods'/f'{mod}.sc2mod/base.sc2data/gamedata'/filename)
    core=data('core','waterdata.xml').find('CWater[@default="1"]')
    bel=data('liberty','waterdata.xml').find('CWater[@id="BelShir"]')
    models=data('liberty','modeldata.xml')
    config=ET.parse(art.data/'base.sc2data/gamedata/waterdata.xml')
    def lookup(name):
        key=name.replace(chr(92),'/').lower()
        return art.mesh.paths[key]
    def model(mid):
        return lookup(models.find(f'CModel[@id="{mid}"]/Model').get('value'))
    def existing(path):
        f=art.locate(path)
        return f if f.is_file() else cache/path
    def stage(paths):
        missing=sorted({p for p in paths if not existing(p).is_file()})
        if missing:
            manifest=directory/'local-materials.txt'
            manifest.write_text(''.join(p+'\n' for p in missing))
            subprocess.run([art.ref/'tools/casc_tool','batch',art.ref/'sc2-casc',manifest,cache],check=True)
            for path in missing:
                if not existing(path).is_file():raise FileNotFoundError(path)
    key=core.find('TextureKey').get('value')[:-4]
    normals=[lookup(key+'Normal'+str(i)+'.dds') for i in (0,1)]
    frames=[lookup(key+f'Caustics_{i:03}.dds') for i in range(1,33)]
    if hasattr(art,'shore_bindings'):
        shores=list(dict.fromkeys(path for b in art.shore_bindings for path in b['shoreFiles'] if path))
    else:
        shores=[model(bel.find(name+'Shoreline').get('value')) for name in ('Cliff','Beach')]
    use_pads=not hasattr(art,'shore_bindings') or any(b['pads'] for b in art.shore_bindings)
    lily=model(bel.find('Doodads/Model').get('value')) if use_pads else None
    stage([*normals,*frames,*shores]+([lily] if lily else []))
    @functools.lru_cache(None)
    def read(path):
        return art.mesh.m3.loadModel(str(existing(path)),False)
    def textures(path):
        for m in read(path).standardMaterials:
            for slot in pk.LAYER_NAMES:
                obj=pk.conv.layer_first(m,slot+'Layer')
                if obj and obj.imagePath:yield art.inspect_models.tex(obj.imagePath)
    dependencies=set(shores) | {p for kind in WATER_OBJECTS for p in art.files[kind]}
    if lily:dependencies.add(lily)
    stage(p for name in sorted(dependencies) for p in textures(name))

    def chart(path,is_normal=False):
        tex=pk.chart(path if art.locate(path).is_file() else str(existing(path)),is_normal)
        pk.charts[tex]['source']=path
        return tex

    def number(t):
        v=[float(q) for q in t.get('value').split(',')]
        return v if len(v)>1 else v[0]
    def state(t):
        return {prop.tag:number(prop) for prop in t.find('State') if prop.tag!='Name'}
    coast={k:number(core.find(k)) for k in ('TilingFreq','CausticsFPS','CausticsTilingFreq','ScrollVectors')}
    pools={}
    for node in config.findall('CWater'):
        inherits=node.get('parent')=='BelShir'
        params=state(core)
        if inherits:params.update(state(bel))
        params.update(state(node))
        pools[node.get('id')]=dict(**params,receiveShadow=inherits and bel.find('ReceiveShadows').get('value')=='1',
                                   shoreline=inherits,rects=[])
    for raw,*rect in struct.iter_unpack('<40s4f',(art.data/'t3water').read_bytes()[32:]):
        pools[raw.split(b'\0')[0].decode()]['rects'].append(rect)
    coast['pools']=list(pools.values())
    coast['normal']=[chart(p,True) for p in normals]
    atlas=np.stack([np.asarray(Image.open(existing(p)).convert('RGB')) for p in frames])
    coast['caustics']=dict(count=len(frames),size=atlas.shape[1],data=pk.write(zlib.compress(atlas.tobytes(),6)))
    coast['pad']={'Density':0.}
    if lily:
        coast['pad']={k.tag:number(k) for k in bel.find('Doodads') if k.tag!='Model'}
        coast['pad']['model']=lily
    coast['shoreModels']=shores
    coast['effects']={}
    coast['objects']=[]
    coast['scale']=pk.SCALE
    coast['origin']=pk.ORIGIN

    def layers(m):
        out={}
        for k in pk.LAYER_NAMES:
            t=pk.conv.layer_first(m,k+'Layer')
            if t and t.imagePath:
                out[k]=pk.layer(k,t,{},chart)
        return out

    def emitters(path):
        if path in coast['effects']:return
        model=read(path)
        @functools.lru_cache(None)
        def bone(idx):
            b=model.bones[idx]
            q=b.rotation.initValue
            rotation=Rotation.from_quat([q.x,q.y,q.z,q.w]).as_matrix()
            xyz=np.array(vec(b.location.initValue))
            if b.parent!=-1:
                r,c=bone(b.parent)
                rotation,xyz=r@rotation,c+r@xyz
            return rotation,xyz
        params=[]
        for p in model.particles:
            m=pk.standard(model,p.materialReferenceIndex)
            rotation,xyz=bone(p.boneIndex)
            def rand(key,switch):
                first=getattr(p,key+'1').initValue
                # PAR_ v17 moved speed/lifetime switches into additionalFlags.
                enabled=(getattr(p,switch) if hasattr(p,switch) else
                         p.getNamedBit('additionalFlags',switch))
                second=getattr(p,key+'2').initValue if enabled else first
                return [first,second]
            def curve(key,switch):
                return [vec(t) for t in rand(key,switch)]
            colors=[color(getattr(p,k+'Color1').initValue) for k in ['initial','middle','final']]
            clip={}
            for st in model.sequenceTransformationCollections:
                if not st.name.lower().startswith('stand'):continue
                for name in ['emissionRate','partEmit']:
                    aid=getattr(p,name).header.animId
                    if aid not in st.animIds:continue
                    key=st.animRefs[list(st.animIds).index(aid)]
                    sd={5:st.sdr3,7:st.sds6,8:st.sdu6,10:st.sdu3}[key>>16][key&65535]
                    clip.setdefault(st.name,{})[name]=list(zip(sd.frames,sd.keys))
            params.append(dict(name=model.bones[p.boneIndex].name,kind=p.particleType,
                position=xyz.tolist(),axes=rotation.T.tolist(),size=curve('particleSizes','randomizeWithParticleSizes2'),
                angle=curve('rotationValues','randomizeWithRotationValues2'),speed=rand('emissionSpeed','randomizeWithEmissionSpeed2'),
                life=rand('lifespan','randomizeWithLifespan2'),rate=p.emissionRate.initValue,maxParticles=p.maxParticles,
                ratio=p.lengthWidthRatio,drag=p.drag,accel=p.zAcceleration,wind=p.windMultiplier,
                middle=[p.sizeAnimationMiddle,p.alphaAnimationMiddle,p.colorAnimationMiddle,p.rotationAnimationMiddle],
                area=vec(p.emissionAreaSize.initValue),shape=p.emissionAreaType,spread=[p.emissionSpreadX.initValue,p.emissionSpreadY.initValue],
                clips=clip,colors=colors,
                alternate=[color(getattr(p,k+'Color2').initValue) for k in ['initial','middle','final']] if p.randomizeWithColor2 else None,
                material=m.name,blend=m.blendMode,layers=layers(m),emisMult=m.emisMult,
                specMult=m.specMult,spec=m.specularity))
        coast['effects'][path]=params
    for path in shores:
        emitters(path)
        if not coast['effects'][path]:
            raise ValueError('Shoreline model has no particle emitters '+path)
    def pool_volume(path,pos):
        # Ambient stationary cylinder emitters have no BAT_ surface.
        # Do not turn scripted bursts or sprite sheets into a permanent loop.
        if not any(abs(pool['Height']-pos[2])<2 and
                   any(u<=pos[0]<=U and v<=pos[1]<=V for u,v,U,V in pool['rects'])
                   for pool in pools.values()):return False
        model=read(path)
        if not model.particles or len(model.sequences)!=1 or not model.sequences[0].name.lower().startswith('stand'):return False
        for p in model.particles:
            mat=pk.standard(model,p.materialReferenceIndex)
            if (p.particleType!=0 or p.emissionAreaType!=4 or p.numberOfColumns or p.numberOfRows
                    or p.emissionRate.initValue<=0 or p.emissionAreaRadius.initValue<=0
                    or p.emissionSpeed1.initValue!=0 or not mat or mat.blendMode not in (2,3)):
                return False
            if not any(layer.imagePath for layer in mat.emissiveLayer):return False
        return True
    for o in art.obj.iter('ObjectDoodad'):
        typ=o.get('Type')
        if typ not in WATER_OBJECTS and typ not in getattr(art,'ambient_candidates',()):continue
        variation=int(o.get('Variation','0'))
        paths=art.files[typ]
        path=next((p for p in paths if Path(p).stem.endswith(f'_{variation:02}')),paths[variation%len(paths)])
        pos=art.split(o.get('Position'))
        if o.find('Flag[@Index="HeightAbsolute"]') is None:
            pos[2]+=float(art.sample(art.ground,*pos[:2]))
        if typ not in WATER_OBJECTS:
            if not pool_volume(path,pos):continue
            stage(textures(path))
        emitters(path)
        if typ not in WATER_OBJECTS:
            for params,emitter in zip(coast['effects'][path],read(path).particles,strict=True):
                params['volumeRadius']=emitter.emissionAreaRadius.initValue
        coast['objects'].append(dict(model=path,kind=typ,at=pos.tolist(),id=int(o.get('Id')),
                                     size=art.split(o.get('Scale','1,1,1')).tolist(),angle=float(o.get('Rotation','0'))))
    coast['lily']=[]
    if not lily:return coast
    model=read(lily)
    raw,off=pk.describe(model)
    div=model.divisions[0]
    for batch in div.objects:
        region=div.regions[batch.regionIndex]
        start=region.firstVertexIndex
        v=raw[start:start+region.numberOfVertices]
        p=v[:,:12].copy().view('<f4')
        uv=v[:,off['uv0']:off['uv0']+4].copy().view('<i2')/2048
        n=v[:,off['normal']:off['normal']+3].astype('f')/127.5-1
        tr=np.array(div.faces[region.firstFaceVertexIndexIndex:region.firstFaceVertexIndexIndex+region.numberOfFaceVertexIndices])
        if region.structureDescription.structureVersion<=2:tr-=start
        m=pk.standard(model,batch.materialReferenceIndex)
        coast['lily'].append(dict(p=p.tolist(),uv=uv.tolist(),n=n.tolist(),tri=tr.tolist(),cut=m.cutoutThresh,
                                  flags=m.flags,exponent=m.specularity,specMult=m.specMult,layers=layers(m)))
    return coast


def raster(bed,points,faces):
    """Highest actual rendered triangle at texel centers, including cliff overhangs."""
    for start in range(0,len(faces),4096):
        tri=points[faces[start:start+4096]]
        x=tri[:,:,0]*SAMPLES-.5
        y=tri[:,:,1]*SAMPLES-.5
        z=tri[:,:,2]
        left=np.maximum(0,np.ceil(x.min(1)).astype(int))
        top=np.maximum(0,np.ceil(y.min(1)).astype(int))
        width=np.minimum(bed.shape[1],np.floor(x.max(1)).astype(int)+1)-left
        height=np.minimum(bed.shape[0],np.floor(y.max(1)).astype(int)+1)-top
        counts=np.maximum(width,0)*np.maximum(height,0)
        i=np.repeat(np.arange(len(tri)),counts)
        if not len(i):continue
        n=np.arange(len(i))-(np.cumsum(counts)-counts)[i]
        u=left[i]+n%width[i]
        v=top[i]+n//width[i]
        dx=x[:,1:]-x[:,:1]
        dy=y[:,1:]-y[:,:1]
        det=dx[:,0]*dy[:,1]-dx[:,1]*dy[:,0]
        det[abs(det)<1e-9]=np.nan
        a=((u-x[i,0])*dy[i,1]-(v-y[i,0])*dx[i,1])/det[i]
        b=((v-y[i,0])*dx[i,0]-(u-x[i,0])*dy[i,0])/det[i]
        ok=(a>=-1e-5)&(b>=-1e-5)&(a+b<=1.00001)
        level=z[i,0]*(1-a-b)+z[i,1]*a+z[i,2]*b
        np.maximum.at(bed,(v[ok],u[ok]),level[ok])


def contact(pk,coast):
    w,h=pk.SHAPE
    bed=np.full((h*SAMPLES,w*SAMPLES),-100,'f')
    # Distinct beach and cliff emitters use the visible mesh at the
    # waterline. The cliff groups include their ramp shoulders. A terrain
    # cap or large rock above a buried cliff should still win the survey.
    split=any('shorePair' in pool for pool in coast['pools'])
    cliff_bed=np.full_like(bed,-100) if split else None
    raw=pk.geometry.getbuffer()
    pos=0
    for mid,n,count in pk.chunks:
        binding=pk.passes.get(mid,{})
        size=20+8*bool(binding.get('uv1'))+4*(mid in (8,9) or bool(binding.get('tangent')))
        if mid in (0,8,9,11) or any(k in name for name in binding.get('sources',[]) for k in ('rocklarge','rocksmall','rockwaterfall','templewall','templecliff')):
            pts=np.frombuffer(raw,'<i2',3*n,pos).reshape(n,3).astype('f')/(pk.head.get('precision',8)*pk.SCALE)
            points=np.column_stack([pts[:,0]+w/2,h/2-pts[:,2],pts[:,1]+pk.ORIGIN])
            faces=np.frombuffer(raw,'<u2',count,pos+size*n).reshape(-1,3)
            raster(bed,points,faces)
            if split and mid in (8,9):raster(cliff_bed,points,faces)
        pos+=size*n+count*2
    if pos!=len(raw):raise ValueError('Water survey: mesh stride mismatch')
    if split:
        exposed=(cliff_bed>-80)&(cliff_bed>=bed)
        del cliff_bed
    surface=np.full_like(bed,-100)
    # Equal-height pools can have distinct water/foam/pad bindings.
    # Match the layout's highest elevation at overlaps and keep the owner.
    owner=np.full(surface.shape,-1,'i4')
    for i,pool in enumerate(coast['pools']):
        for x,y,X,Y in pool['rects']:
            bounds=np.s_[int(y*SAMPLES):int(Y*SAMPLES),int(x*SAMPLES):int(X*SAMPLES)]
            level=np.float32(pool['Height'])
            higher=surface[bounds]<level
            owner[bounds][higher]=i
            surface[bounds][higher]=level
    active=(surface>-90)&(bed<surface)&(bed>-80)
    # Ignore rectangle boundaries when connecting waves to actual dry ground.
    dry=(surface>-90)&(bed>=surface)
    waves=[]
    pads=[]
    rng=np.random.default_rng(83413)
    shoreChart=np.zeros((*bed.shape,4),'u1')
    for i,pool in enumerate(coast['pools']):
        level=pool['Height']
        wet=active&(owner==i)
        bank=dry&(owner==i)
        pair=pool.get('shorePair')
        if not bank.any():
            # Cropping a water rectangle at the field edge creates no beach.
            distance=np.full_like(bed,math.hypot(w,h))
        elif pair:
            dist,nearest=ndimage.distance_transform_edt(~bank,return_indices=True)
            distance=dist.astype('f')/SAMPLES
            del dist
        else:
            distance=ndimage.distance_transform_edt(~bank).astype('f')/SAMPLES
        depth=np.maximum(level-bed,0)
        shoreChart[:,:,0][wet]=np.clip(distance[wet]*64,0,255)
        shoreChart[:,:,1][wet]=np.clip(depth[wet]*32,0,255)
        shoreChart[:,:,2][wet]=255
        # Radial distance from the model's splash contacts supplies local
        # surface turbulence. Never create impact rings on a different pool.
        for instance in coast['objects']:
            for p in coast['effects'][instance['model']]:
                if p['kind'] not in (5,7):continue
                xyz=np.array(p['position'])*instance['size']
                center=xyz@pk.art.rotation(instance['angle'])+instance['at']
                x,y,z=center
                if abs(z-level)>2.4:continue
                r=2.0*instance['size'][0]
                j0,j1=max(0,int((y-r)*SAMPLES)),int((y+r)*SAMPLES)+1
                i0,i1=max(0,int((x-r)*SAMPLES)),int((x+r)*SAMPLES)+1
                yy,xx=np.mgrid[j0:j1,i0:i1]
                weight=np.maximum(0,1-np.hypot((xx+.5)/SAMPLES-x,(yy+.5)/SAMPLES-y)/r)
                patch=shoreChart[j0:j1,i0:i1,3]
                np.maximum(patch,np.rint(weight*255*wet[j0:j1,i0:i1]).astype('u1'),out=patch)
        if not pool['shoreline'] or not bank.any():continue
        gy,gx=np.gradient(ndimage.gaussian_filter(np.minimum(distance,3),2))
        cells=np.column_stack(np.where(wet&(distance>.31)&(distance<.46)&(depth>.04)))
        taken=np.zeros_like(wet)
        for y,x in rng.permutation(cells):
            if taken[y,x]:continue
            model=pool.get('shoreModel')
            if pair:
                # Follow the nearest dry texel of this pool, not its
                # rectangular water boundary or another pool's edge.
                bank_y,bank_x=nearest[:,y,x]
                model=pair[int(exposed[bank_y,bank_x] or exposed[y,x])]
                if model is None:continue
            radius=int(SAMPLES*rng.uniform(.85,1.4))
            taken[max(0,y-radius):y+radius+1,max(0,x-radius):x+radius+1]=True
            angle=math.atan2(-gy[y,x],-gx[y,x])
            anchor=[round((x+.5)/SAMPLES,4),round((y+.5)/SAMPLES,4),level,round(angle,4)]
            if model is not None:anchor.append(model)
            waves.append(anchor)
        if not pool.get('floatingPads',True):continue
        candidates=np.column_stack(np.where(wet&(distance>.85)&(depth>.18)))
        remaining=round(wet.sum()/SAMPLES**2*coast['pad']['Density'])
        for y,x in rng.permutation(candidates):
            if remaining==0:break
            if any((x/SAMPLES-o['at'][0])**2+(y/SAMPLES-o['at'][1])**2<2.2**2 for o in coast['objects']):continue
            if any((x/SAMPLES-p[0])**2+(y/SAMPLES-p[1])**2<1.05**2 for p in pads):continue
            remaining-=1
            pads.append([(x+.5)/SAMPLES,(y+.5)/SAMPLES,level,rng.uniform(0,math.tau),rng.uniform(coast['pad']['MinSize'],coast['pad']['MaxSize'])])
    coast['contact']=dict(res=SAMPLES,span=pk.write(zlib.compress(shoreChart.tobytes(),6)))
    coast['waves']=waves
    coast['pads']=pads
    print('Water: pools, quads, falls, shoreline anchors, lily pads:',len(coast['pools']),sum(len(p['rects']) for p in coast['pools']),len(coast['objects']),len(waves),len(pads),flush=True)


@functools.lru_cache(None)
def spout_pose(pk,path):
    """Skin the authored Stand water ribbon in model space, preserving bone timing."""
    from scipy.spatial.transform import Slerp
    model=pk.art.mesh.m3.loadModel(str(pk.art.locate(path)),False)
    div=model.divisions[0]
    batch=next(b for b in div.objects if pk.standard(model,b.materialReferenceIndex).name=='Water')
    region=div.regions[batch.regionIndex]
    raw,offsets=pk.describe(model)
    sl=raw[region.firstVertexIndex:region.firstVertexIndex+region.numberOfVertices]
    pts=sl[:, :12].copy().view('<f4')
    weight=sl[:,12:16]/255
    lookup=sl[:,16:20].astype(int)+region.firstBoneLookupIndex
    duration=next(s.animEndInMS-s.animStartInMS for s in model.sequences if s.name=='Stand')
    st=next(t for t in model.sequenceTransformationCollections if t.name=='Stand_full')
    tracks={}
    keys={0,duration}
    for aid,ref in zip(st.animIds,st.animRefs):
        if ref>>16 not in (2,3):continue
        channel=(st.sd3v if ref>>16==2 else st.sd4q)[ref&65535]
        if not channel.frames:continue
        tracks[aid]=channel
        keys.update(t for t in channel.frames if 0<=t<=duration)
    times=sorted(keys)
    delta=np.zeros((len(times),len(pts),3))
    for index in np.unique(lookup[weight>0]):
        boneId=model.boneLookup[index]
        bone=model.bones[boneId]
        if bone.parent!=0:raise ValueError('Unexpected spout hierarchy')
        tr=tracks.get(bone.location.header.animId)
        rot=tracks.get(bone.rotation.header.animId)
        coeff=np.sum(weight*(lookup==index),axis=1)
        if tr:
            for j,axis in enumerate('xyz'):
                values=np.interp(times,tr.frames,[getattr(p,axis) for p in tr.keys])
                delta[:,:,j]+=(values-getattr(bone.location.initValue,axis))[:,None]*coeff
        if rot:
            def quat(q):return [q.x,q.y,q.z,q.w]
            rotation=Slerp(rot.frames,Rotation.from_quat([quat(q) for q in rot.keys]))
            relative=rotation(np.clip(times,rot.frames[0],rot.frames[-1]))*Rotation.from_quat(quat(bone.rotation.initValue)).inv()
            arm=pts-np.array(vec(bone.location.initValue))
            delta+=(arm@np.transpose(relative.as_matrix(),(0,2,1))-arm)*coeff[:,None]
    return times,delta


def save_spout(pk,mid,part,path,scale,rotation):
    times,offset=spout_pose(pk,path)
    if len(part[0])!=offset.shape[1]:raise ValueError('Mismatched spout region')
    world=(offset*scale)@rotation
    delta=np.rint(world[:,:,[0,2,1]]*[1,1,-1]*pk.SCALE*256).astype('<i2')
    # Keep each ribbon's animated corners together. Batches on either side
    # of a spatial boundary still use identical displacements for shared vertices.
    pk.encode(mid,[part],(times,delta))
