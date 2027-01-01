"""PLACEHOLDER_SC2. Read HRDT v102 and drape the catalogued hard-tile strips.

The M3 here is a material carrier. Its preview cube is not map geometry.
The editor's tessellator isn't stored in the archive. Bezier sampling, strip
width and cap UVs below are an interpretation, reported separately from
the authored control points, flags, M3 material and CTile parameters.
"""
from collections import Counter
import math
import struct
from xml.etree import ElementTree as ET

import numpy as np

from source_io import index, stage, norm


def read(buf):
    magic, version, *reserved, count = struct.unpack_from('<4s6I',buf)
    if (magic,version)!=(b'HRDT',102) or any(reserved):
        raise ValueError('Unsupported hard tile header')
    splines=[]
    cursor=28
    for _ in range(count):
        size,=struct.unpack_from('<I',buf,cursor)
        cursor+=4
        if size<2 or size*58>len(buf)-cursor:
            raise ValueError('Bad hard tile control point count')
        nodes=np.array([struct.unpack_from('<14f2B',buf,cursor+58*k) for k in range(size)])
        cursor+=58*size
        if (not np.isfinite(nodes).all() or (nodes[:,12]<=0).any() or
            (nodes[:,13]!=1).any() or not np.allclose(nodes[:,6:9],-nodes[:,9:12]) or
            not np.allclose(np.linalg.norm(nodes[:,3:6],axis=1),1,atol=1e-4) or
            np.any(nodes[1:,14]) or np.any(nodes[:-1,15]) or nodes[:,14:].max()>1):
            raise ValueError('Unsupported hard tile controls or cap flags')
        if buf[cursor:cursor+3]!=bytes((0,1,0)):
            raise ValueError('Unsupported hard tile flags')
        end=buf.index(b'\0',cursor+3)
        name=buf[cursor+3:end].decode('ascii')
        token,=struct.unpack_from('<I',buf,end+1)
        cursor=end+5
        splines.append((name,nodes,token))
    if cursor!=len(buf):raise ValueError('Trailing hard tile bytes')
    return splines


def inspect_tiles(a):
    if a.spec['source']+'/t3hardtile' not in index:return dict(status='absent')
    records=read(a.read('t3hardtile'))
    return dict(status='present' if records else 'empty',format='HRDT 102',
                paths=len(records),controls=sum(len(nodes) for _,nodes,_ in records),
                tiles=dict(Counter(name for name,_,_ in records)))


def tile(a,pk,name):
    # These are the inherited CTile declarations for the Liberty catalogue.
    # Unknown tile families must supply their own catalogue and atlas layout.
    data=a.ref/'sc2-placeholder/raw/mods'
    def catalog(mod):
        return ET.parse(data/(mod+'.sc2mod/base.sc2data/gamedata/tiledata.xml'))
    base=catalog('core').find('CTile[@default="1"]')
    [entry]=[e for e in catalog('liberty').iter('CTile') if e.get('id')==name]
    values={e.tag:e.get('value') for row in (base,entry) for e in row if e.tag!='Flags'}
    flags={e.get('index'):e.get('value') for row in (base,entry) for e in row.findall('Flags')}
    params={key:float(values[key]) for key in ('TesselationDistance','TileWidthDistance','CapLength','TileHeightRepetitions')}
    if min(params.values())<=0 or flags!={'Conform':'1'} or params['TileHeightRepetitions']!=1:
        raise ValueError('Unsupported hard tile definition '+name)
    path='mods/liberty.sc2mod/base.sc2assets/'+values['Material'].lower().replace('\\','/')
    if '/assets/hardtiles/' not in path:raise ValueError('Unexpected hard tile reference '+path)
    label=a.spec['id']+'-hardtiles'
    stage([path],label+'-models')
    model=a.load_model(path)
    [mat]=model.standardMaterials
    layers={}
    for slot in pk.LAYER_NAMES:
        layer=a.mesh.conv.layer_first(mat,slot+'Layer')
        if layer and layer.imagePath:
            image=a.inspect_models.tex(layer.imagePath)
            if not image or layer.uvSource!=0 or not (layer.flags&4):
                raise ValueError('Unsupported hard tile layer '+layer.imagePath)
            layers[slot]=image
    if 'diffuse' not in layers:raise ValueError('Missing hard tile diffuse '+path)
    stage(layers.values(),label+'-textures')
    mid=pk.material(mat,pk.tracks(model),8,False,0,path,True)
    pk.passes[mid]['hardtile']=True
    return dict(mid=mid,model=path,layers=layers,params=params)


def align_wings(points,direction,offset):
    """Keep the inside of a tight bend from reversing over the previous face.

    Rotate only the offending cross sections. Keep centre, width, terminal
    joins and longitudinal UVs. A valid strip passes through unchanged.
    """
    delta=np.diff(points,axis=0)
    span=np.maximum(offset[:-1],offset[1:])
    def invalid(d):
        advance=np.minimum((d[:-1]*delta).sum(1),(d[1:]*delta).sum(1))
        turn=np.abs(d[:-1,0]*d[1:,1]-d[1:,0]*d[:-1,1])
        return np.flatnonzero(advance<=span*turn)
    bad=invalid(direction)
    if not len(bad):return direction
    out=direction.copy()
    for _ in range(32):
        for i in bad:
            j=i+1
            u,v=out[i],out[j]
            angle=math.atan2(cross(u,v),u@v)
            # Both inner vertices have to advance in the adjacent section's
            # direction. The turn consumes at most width * sin(angle).
            forward=min(delta[i]@u,delta[i]@v)
            if forward<=0 or abs(angle)>=math.pi/2:
                raise ValueError('Unsupported hard tile reversal')
            limit=math.asin(min(1.,.96*forward/span[i]))
            correction=angle-np.clip(angle,-limit,limit)
            if correction==0:continue
            if i>0 and j<len(out)-1:correction*=.5
            c,s=math.cos(correction),math.sin(correction)
            if i>0:out[i]=(u[0]*c-u[1]*s,u[1]*c+u[0]*s)
            if j<len(out)-1:out[j]=(v[0]*c+v[1]*s,v[1]*c-v[0]*s)
        bad=invalid(out)
        if not len(bad):return out
    raise ValueError('Could not unfold hard tile strip')


def strip(nodes,params,diagnostics=None):
    # Use the authored incoming/outgoing handles. Split at least every
    # TesselationDistance along the control polygon, including every knot.
    samples=[]
    for a,b in zip(nodes,nodes[1:]):
        p=a[:2];q=p+a[9:11];s=b[:2];r=s+b[6:8]
        length=sum(np.linalg.norm(v) for v in (q-p,r-q,s-r))
        count=max(1,math.ceil(length/params['TesselationDistance']))
        t=np.arange(count)[:,None]/count
        k=1-t
        xy=k**3*p+3*k*k*t*q+3*k*t*t*r+t**3*s
        direction=k*k*(q-p)+2*k*t*(r-q)+t*t*(s-r)
        samples.append(np.column_stack([xy,direction,k*a[12]+t*b[12]]))
    v=np.vstack([*samples,np.r_[nodes[-1,:2],nodes[-1,9:11],nodes[-1,12]]])
    step=np.linalg.norm(np.diff(v[:,:2],axis=0),axis=1)
    if np.any(step<1e-6) or np.any(np.linalg.norm(v[:,2:4],axis=1)<1e-6):
        raise ValueError('Degenerate hard tile direction')
    arc=np.r_[0,step.cumsum()]
    length=arc[-1]
    cap=params['CapLength']
    start,end=nodes[0,14]*cap,nodes[-1,15]*cap
    # Keep both caps inside the source endpoints, also for short paths.
    if start+end>length:
        scale=length/(start+end)
        start*=scale
        end=length-start
    stations=np.unique(np.r_[arc,start,length-end])
    data=np.column_stack([np.interp(stations,arc,x) for x in v.T])
    direction=norm(data[:,2:4])
    # The stored spline is the centreline. TileWidthDistance is the
    # lateral offset for each wing, scaled by that knot's width.
    offset=data[:,4]*params['TileWidthDistance']
    adjusted=align_wings(data[:,:2],direction,offset)
    if diagnostics is not None and adjusted is not direction:
        move=np.linalg.norm(adjusted-direction,axis=1)*offset
        diagnostics.update(correctedCrossSections=int(np.count_nonzero(move>1e-8)),
                           maximumEdgeShift=float(move.max()))
    direction=adjusted
    width=offset*2
    left=direction[:,::-1]*[-1,1]*offset[:,None]
    sides=data[:,None,:2]+np.array([1,-1])[None,:,None]*left[:,None,:]
    # Native atlas: paired start/end caps above, repeating through strip
    # below. A full repeat is twice as long as the strip is wide.
    u=np.r_[0,(np.diff(stations)/(width[1:]+width[:-1])).cumsum()]
    u-=np.interp(start,stations,u)
    quads=[]
    for i,(x,y) in enumerate(zip(stations,stations[1:])):
        if y<=start:
            low=0
            uv=np.array([x,y])*.5/start
        elif x>=length-end:
            low=0
            uv=1-(length-np.array([x,y]))*.5/end
        else:
            low=.5
            uv=u[i:i+2]
        # Counterclockwise strip in the original east/north coordinates.
        quad=np.empty((4,6))
        quad[:,:2]=sides[i:i+2].reshape(4,2)[[0,1,3,2]]
        quad[:,2]=uv[[0,0,1,1]]
        quad[:,3]=low+np.array([.0005,.4995,.4995,.0005])
        quad[:,4:]=direction[[i,i,i+1,i+1]]
        quads.append(quad)
    return quads,float(length),[float(width.min()),float(width.max())]


def cross(a,b):
    return a[0]*b[1]-a[1]*b[0]


def clip(poly,triangle):
    """Clip XY, UV and tangent together against one rendered terrain face."""
    for i in range(3):
        base=triangle[i-1,:2]
        edge=triangle[i,:2]-base
        prev=poly[-1]
        before=cross(edge,prev[:2]-base)
        out=[]
        for point in poly:
            now=cross(edge,point[:2]-base)
            if (now>=0)!=(before>=0):
                out.append(prev+(point-prev)*(before/(before-now)))
            if now>=0:out.append(point)
            prev,before=point,now
        if len(out)<3:return []
        poly=out
    return poly


def underlay(pk):
    # Clip to the actual rendered cap and ramp geometry. A collision-height
    # lookup can float over the cap or disappear beneath a sloped triangle.
    surfaces=[]
    for mid in (0,8,9):
        for pts,n,_,_,faces,*_ in pk.groups.get(mid,()):
            surfaces.append(np.column_stack((pts,n))[faces])
    tris=np.concatenate(surfaces)
    normal=np.cross(tris[:,1,:3]-tris[:,0,:3],tris[:,2,:3]-tris[:,0,:3])
    # Exclude vertical and downward-facing cliff faces.
    tris=tris[normal[:,2]>1e-8]
    return tris,tris[:,:,:2].min(axis=1),tris[:,:,:2].max(axis=1)


def drape(mesh,quads,elevations=None):
    tris,lo,hi=mesh
    footprint=np.vstack(quads)[:,:2]
    lower,upper=footprint.min(axis=0),footprint.max(axis=0)
    within=((lo<upper)&(hi>lower)).all(axis=1)
    if elevations is not None:
        # Tall facades have upward-facing rooftop and valley faces
        # in the same XY footprint as a road. Bound receivers by the path's
        # authored elevation range plus one terrain tier for local relief.
        z=tris[:,:,2]
        within&=(z.min(1)>=elevations.min()-2)&(z.max(1)<=elevations.max()+2)
    tris,lo,hi=tris[within],lo[within],hi[within]
    pieces=[];faces=[];vertices=0
    for quad in quads:
        x0,y0=quad[:,:2].min(axis=0)
        x1,y1=quad[:,:2].max(axis=0)
        ids=np.flatnonzero((hi[:,0]>x0)&(hi[:,1]>y0)&(lo[:,0]<x1)&(lo[:,1]<y1))
        for tri in tris[ids]:
            for section in (quad[[0,1,2]],quad[[0,2,3]]):
                poly=clip(section,tri)
                if not poly:continue
                fan=[]
                for i in range(1,len(poly)-1):
                    if cross(poly[i][:2]-poly[0][:2],poly[i+1][:2]-poly[0][:2])>1e-10:
                        fan.append((vertices,vertices+i,vertices+i+1))
                if not fan:continue
                row=np.array(poly)
                weights=np.column_stack([row[:,:2],np.ones(len(row))])
                basis=np.column_stack([tri[:,:2],np.ones(3)])
                projected=weights@np.linalg.solve(basis,tri[:,2:])
                pieces.append(np.column_stack((row,projected)))
                faces.extend(fan)
                vertices+=len(row)
    if not faces:raise ValueError('No terrain under hard tile')
    v=np.vstack(pieces)
    # Four packing increments above the receiver, plus decal depth bias.
    xyz=np.column_stack([v[:,:2],v[:,6]+.016])
    normal=norm(v[:,7:10])
    tangent=np.column_stack([v[:,4:6],np.zeros(len(v))])
    tangent=norm(tangent-normal*(tangent*normal).sum(axis=1,keepdims=True))
    t=np.column_stack([tangent[:,0],tangent[:,2],-tangent[:,1],-np.ones(len(v))])
    return xyz,normal,v[:,2:4],t,np.array(faces)


def attach(a,pk):
    if a.spec['source']+'/t3hardtile' not in index:return dict(status='absent')
    splines=read(a.read('t3hardtile'))
    if not splines:return dict(status='empty')
    definitions={name:tile(a,pk,name) for name in sorted({s[0] for s in splines})}
    from wet_scene import height_shift
    datum=height_shift(a)
    mesh=underlay(pk)
    report=[]
    for name,nodes,token in splines:
        info=definitions[name]
        diagnostics={}
        quads,length,width=strip(nodes,info['params'],diagnostics)
        part=drape(mesh,quads,nodes[:,2]+datum)
        diagnostics['surfaceZ']=[float(part[0][:,2].min()),float(part[0][:,2].max())]
        # Clip slivers can collapse when the shared encoder quantizes XY.
        # Keep only triangles with positive packed area. Report folded
        # control segments separately for art review on tight curves.
        units=pk.SCALE*pk.head.get('precision',8)
        xy=np.rint((part[0][:,:2]-np.array([a.w,a.h])*.5)*units).astype('i8')
        p0,p1,p2=xy[part[-1]].transpose(1,0,2)
        u,v=p1-p0,p2-p0
        area=u[:,0]*v[:,1]-u[:,1]*v[:,0]
        if not (area>0).any():raise ValueError('Degenerate paved strip')
        part=(*part[:-1],part[-1][area>0])
        folds=sum(int(min(cross(q[1,:2]-q[0,:2],q[2,:2]-q[0,:2]),
                          cross(q[2,:2]-q[0,:2],q[3,:2]-q[0,:2]))<=0) for q in quads)
        pk.groups[info['mid']].append(part)
        report.append(dict(name=name,token=token,controls=nodes.tolist(),length=length,
                           width=width,triangles=len(part[-1]),foldedSections=folds,**diagnostics,
                           quantizedSlivers=int((area<=0).sum()),area=float(area[area>0].sum()/(2*units**2))))
    return dict(status='attached',format='HRDT 102',tiles=definitions,paths=report,
                interpretation='Bezier handles, width multiplier and cap UVs inferred from source fields and native atlas. Heights and normals conformed to rendered terrain.')
