"""Shared mesh and half-cell navigation survey in source (Y north) space."""
from scenery import pk
import numpy as np
from scipy.ndimage import minimum_filter, distance_transform_edt, label
import math,re,zlib

def surface(a):
    flags=a.s['flags']
    used=((flags>=0)&((flags&1)!=0)).repeat(2,0).repeat(2,1)
    def center(desc):
        return np.array([int(float(s)) for s in re.search(r'c=\(([^)]+)\)',desc).group(1).split(',')])
    for ramp in a.s['z'].find('rampList'):
        for side in ('leftLo','rightLo'):
            x,y=center(ramp.get(side))
            cx,cy=center(ramp.get('mid'))
            if int(ramp.get('dir'))<4:
                dx,dy=(2,1) if cx==x else (1,2)
                used[y-dy:y+dy,x-dx:x+dx]=True
            else:
                used[y-2:y+2,x-2:x+2]=True
                used[min(cy,y):max(cy,y),min(cx,x):max(cx,x)]=False
    # Some campaign lifts replace an 8x8 patch of solid terrain. Keep a
    # deep catch plane below the shaft; their t3cellflags remain blocked.
    apertures=np.zeros_like(used)
    for node in a.s['z'].findall('cliffDoodadList/cliffDoodad'):
        if node.get('name') not in a.spec.get('terrainSockets',{}):continue
        x,y,_=map(int,map(float,node.get('pos').split()))
        if not (4<=x<=a.w-4 and 4<=y<=a.h-4):raise ValueError('Terrain socket outside map')
        if not np.all(flags[y//2-2:y//2+2,x//2-2:x//2+2]==12):raise ValueError('Unexpected socket cell coverage')
        apertures[y-4:y+4,x-4:x+4]=True
    used|=apertures
    cap=np.choose(a.s['levels'],pk.native_terrain.tier_heights(a))+a.offset-.008
    tilt=np.zeros_like(cap,dtype=bool)
    for j,i in zip(*np.where((flags>=0)&((flags&2)!=0))):
        tilt[2*j:2*j+3,2*i:2*i+3]=True
    cap[tilt]=a.ground[tilt]
    y,x=np.mgrid[:a.h+1,:a.w+1]
    normals=lambda s:a.norm(np.column_stack([-s[1].ravel(),-s[0].ravel(),np.ones(x.size)]))
    n=normals(a.slope)
    n[tilt.ravel()]=normals(np.gradient(cap))[tilt.ravel()]
    floor=minimum_filter(cap,3)-.16
    if apertures.any():
        for j,i in zip(*np.where(apertures)):floor[j:j+2,i:i+2]=np.minimum(floor[j:j+2,i:i+2],-5)
    for mid,z in [(0,cap),(11,floor)]:
        i=np.arange(x.size).reshape(x.shape)[:-1,:-1]
        i=i[~used] if mid==0 else i.ravel()
        tri=np.vstack([np.stack([i,i+1,i+a.w+2],1),np.stack([i,i+a.w+2,i+a.w+1],1)])
        pts=np.column_stack((x.ravel(),y.ravel(),z.ravel()))
        pk.groups[mid].append((pts,n,np.zeros((x.size,2),'f'),None,tri,np.rint(a.ao.ravel()*255).astype('u1')))
    return cap

def crossing(a,z,levels,ramps,walk,marker):
    pos,theta,size,path=marker
    # Only the continuous deck is traversable. Approach cells blend into the
    # existing survey, and both shoulders remain unavailable for construction.
    res=pk.native_water.SAMPLES
    bed=np.full((a.h*res,a.w*res),-100,'f')
    for mid,p,n,uv,t,faces in pk.template('IceBridge',path):
        pk.native_water.raster(bed,(p*size)@a.rotation(theta)+pos,faces)
    y,x=np.indices(z.shape)*.5
    u,v=x-pos[0],y-pos[1]
    c,s=math.cos(theta),math.sin(theta)
    across,along=np.abs(u*c+v*s),np.abs(v*c-u*s)
    deck=(across<=1.45+.28*np.maximum(along-2,0))&(along<=10.5)
    raw=a.sample(bed,x[deck]*res-.5,y[deck]*res-.5)
    if (raw[along[deck]<6]<pos[2]-1.5).any():raise ValueError('Missing deck over void')
    weight=np.clip((10.5-along[deck])/2,0,1)
    z[deck]=np.maximum(z[deck],np.clip(raw,pos[2]-1.4,pos[2]+.85)*weight+z[deck]*(1-weight))
    axis=deck[:-1,:-1]&deck[1:,1:]&deck[1:,:-1]&deck[:-1,1:]
    levels[axis]=2
    walk[axis]=True
    ramps[axis]=True

def layout(a,cap,report):
    w,h=a.w,a.h
    def unpack(name,dt):return np.frombuffer(a.read(name),dt,offset=32).reshape(h,w).repeat(2,0).repeat(2,1)
    cliff=unpack('t3syncclifflevel','<u2')
    flags=unpack('t3cellflags','u1')
    z=np.empty((h*2+1,w*2+1),'<f4')
    z[::2,::2]=cap
    z[1::2,::2]=(cap[:-1]+cap[1:])*.5
    z[::2,1::2]=(cap[:,:-1]+cap[:,1:])*.5
    z[1::2,1::2]=(cap[:-1,:-1]+cap[1:,1:])*.5
    levels=cliff>>6
    ramps=(cliff&63)!=0
    walk=(levels>0)&(ramps|((flags&1)==0))
    for marker in a.crossings:crossing(a,z,levels,ramps,walk,marker)
    for axis in (0,1):
        low,high=(np.s_[:-1,:],np.s_[1:,:]) if axis==0 else (np.s_[:,:-1],np.s_[:,1:])
        seam=(np.diff(levels,axis=axis)!=0)&~(ramps[low]|ramps[high])
        walk[low]&=~seam
        walk[high]&=~seam
    spread=np.ptp([z[:-1,:-1],z[1:,:-1],z[:-1,1:],z[1:,1:]],axis=0)
    walk&=spread<.85
    plane=getattr(a,'water_plane',None)
    if plane is None:
        water=np.zeros_like(walk)
        water_heights=np.full_like(z,-256)
    else:
        if plane.shape!=z.shape or not np.isfinite(plane).all():
            raise ValueError('Water survey must be a finite, north-positive half-tile vertex lattice')
        water=(z[:-1,:-1]+z[1:,1:])<(plane[:-1,:-1]+plane[1:,1:])
        walk&=~water
        water_heights=(plane-6.5)*32
    build=walk&~ramps&(spread<.15)
    area,_=label(walk)
    clear=distance_transform_edt(build)
    starts=[(int(y*2),int(x*2)) for x,y in a.spec['starts']]
    report['startClearance']=[float(clear[pt])*16 for pt in starts]
    report['components']=[int(area[pt]) for pt in starts]
    report['bridges']=[]
    for pos,theta,size,path in a.crossings:
        points=[np.rint((pos[:2]+d*a.rotation(theta)[1,:2])*2).astype(int)for d in (-10,0,10)]
        parts=[int(area[y,x]) for x,y in points]
        report['bridges'].append(dict(pos=pos.tolist(),components=parts))
        if not all(parts) or len(set(parts))!=1:raise ValueError('Disconnected bridge '+str(parts))
    if not all(report['components']) or len(set(report['components']))!=1 or min(report['startClearance'])<65:
        raise ValueError('Check start sites '+str(report['components'])+str(report['startClearance']))
    def point(x,y):return dict(x=x*32,y=(h-y)*32)
    def points(*names):
        return [point(*list(map(float,o.get('Position').split(',')))[:2]) for o in a.obj.iter('ObjectUnit') if o.get('UnitType') in names]
    additions=a.spec.get('studyResources',{})
    def resources(kind,*names):
        pts=points(*names)
        for x,y in additions.get(kind,[]):
            if not (0<=x<w and 0<=y<h and walk[int(2*y),int(2*x)]):
                raise ValueError('Supplementary resource outside walking area '+str((x,y)))
            pts.append(point(x,y))
        return pts
    if additions:report['studyResources']=additions
    layers=(walk,np.maximum(levels,1)-1,ramps&walk,water,build)
    raw=b''.join(x[::-1].astype('u1').tobytes() for x in layers)
    raw+=((z[::-1]-6.5)*32).astype('<f4').tobytes()+water_heights[::-1].astype('<f4').tobytes()
    # Namespaced deposits are common in campaigns. Only infer when the
    # default type is absent, never promote mineral pickups to a field.
    names={o.get('UnitType','') for o in a.obj.iter('ObjectUnit')}
    def families(key,base,suffix):
        explicit=a.spec.get(key)
        if explicit is not None:
            if any(t not in names for t in explicit):raise ValueError('Resource type absent from source '+key)
            return tuple(dict.fromkeys((*base,*explicit)))
        if not names.isdisjoint(base):return base
        aliases=tuple(sorted(t for t in names if t.endswith(suffix)))
        if aliases:report.setdefault('inferredResourceTypes',{})[key]=aliases
        return base+aliases
    minerals=families('additionalMineralTypes',('MineralField',),'MineralField')
    vents=families('additionalVentTypes',('VespeneGeyser','Assimilator'),'Geyser')
    return dict(starts=[point(*p) for p in a.spec['starts']],columns=2*w,rows=2*h,minerals=resources('minerals',*minerals),
                vents=resources('vents',*vents),fields=pk.write(zlib.compress(raw)))
