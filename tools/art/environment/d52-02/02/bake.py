"""Rasterize procedural surfaces at the existing mesh UVs, in the artist's frame."""
from pathlib import Path
import numpy as np
import struct,zlib
import bpy
import stone


def length(a):return np.sqrt(np.sum(a*a,axis=-1))
def norm(a):return a/np.maximum(length(a)[...,None],1e-9)
def gather(items,key,count,dtype):
    a=np.empty(len(items)*count,dtype)
    items.foreach_get(key,a)
    return a.reshape(-1,count)


def png(path,src):
    # PNG uses a top-left origin while the UV raster starts at the lower left.
    buf=np.clip(src[::-1]*255.+.5,0,255).astype(np.uint8)
    h,w,c=buf.shape
    def block(tag,data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
    raw=np.zeros((h,w*c+1),np.uint8)
    raw[:,1:]=buf.reshape(h,-1)
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+block(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))
                     +block(b'IDAT',zlib.compress(raw.tobytes(),5))+block(b'IEND',b''))


def fragments(uv,idx,size):
    """Batched scan conversion. Iterate by footprint, not by the whole atlas."""
    tri=uv[idx]*size-.5
    lo=np.maximum(0,np.ceil(tri.min(1)).astype('i'))
    hi=np.minimum(size-1,np.floor(tri.max(1)).astype('i'))
    nx,ny=np.maximum(0,hi-lo+1).T
    offset=(nx*ny).cumsum(dtype=np.int64)
    start=0
    while start<len(tri):
        shift=offset[start-1] if start else 0
        end=np.searchsorted(offset,shift+410000,side='right')
        if end==start:end+=1
        t=np.arange(start,end)
        number=np.repeat(t,nx[t]*ny[t])
        local=np.arange(len(number))-(offset[number]-nx[number]*ny[number]-shift)
        x=lo[number,0]+local%nx[number]
        y=lo[number,1]+local//nx[number]
        a,b,c=tri[number].transpose(1,2,0)
        v=b-a;w=c-a
        det=v[0]*w[1]-v[1]*w[0]
        dx=x-a[0];dy=y-a[1]
        den=np.where(abs(det)>1.e-9,det,1.e-9)
        s=(dx*w[1]-dy*w[0])/den
        r=(v[0]*dy-v[1]*dx)/den
        take=(s>=-1.e-6)&(r>=-1.e-6)&(s+r<=1.000001)&(abs(det)>1.e-9)
        coef=np.stack((1-s-r,s,r),axis=1)[take].astype('f')
        if len(coef):yield y[take],x[take],number[take],coef
        start=end


def extend(values,mask,passes):
    # Duplicate each island edge into its own padding, preserving tangent normals.
    for k in range(passes):
        frontier=mask.copy()
        for axis,delta in [(0,1),(0,-1),(1,1),(1,-1)]:
            edge=(~frontier)&np.roll(mask,delta,axis)
            if axis==0:edge[0 if delta==1 else -1,:]=False
            else:edge[:,0 if delta==1 else -1]=False
            y,x=np.nonzero(edge)
            values[y,x]=values[y-(delta if axis==0 else 0),x-(delta if axis else 0)]
            frontier[y,x]=True
        mask=frontier
    return mask


def maps(ob,size,folder,kind):
    m=ob.data;m.calc_loop_triangles()
    f=gather(m.loop_triangles,'vertices',3,'i')
    loops=gather(m.loop_triangles,'loops',3,'i')
    pos=gather(m.vertices,'co',3,'f')[:,[0,2,1]].copy();pos[:,2]*=-1
    normals=gather(m.vertices,'normal',3,'f')[:,[0,2,1]].copy();normals[:,2]*=-1
    uv=gather(m.uv_layers.active.data,'uv',2,'f')
    if kind in ('wood','fibre'):
        import bark
        data=bark.charts(pos)
        if kind=='fibre':
            import shape
            # Continue the mother branch's colours just over the connection.
            dist=np.full(len(pos),1.e3,'f')
            for line in shape.axes+shape.toes:
                for xx,yy,zz,radius in shape.curve_samples(line):
                    dist=np.minimum(dist,length(pos-np.array([xx,yy,zz],'f'))-radius)
            inherit=stone.fade(2.8,.24,dist)
    # Match texture slopes to the UV metric of each triangle's tangent plane.
    ta,tb,tc=(uv[loops]*size).transpose(1,0,2)
    du=tb-ta;dv=tc-ta;det=du[:,0]*dv[:,1]-du[:,1]*dv[:,0]
    det=np.where(abs(det)>1.e-9,det,1.e-9)
    p,q,r=pos[f].transpose(1,0,2)
    U=((q-p)*dv[:,1:2]-(r-p)*du[:,1:2])/det[:,None]
    V=((r-p)*du[:,:1]-(q-p)*dv[:,:1])/det[:,None]
    ut=np.maximum(length(U),.012)
    vx=np.sum(V*norm(U),axis=-1)
    vy=np.maximum(np.sqrt(np.maximum(0,np.sum(V*V,axis=-1)-vx*vx)),.012)
    raw=np.zeros((size,size,7),'f')
    depth=np.zeros((size,size),'f');raw[:,:,6]=1
    index=np.full((size,size),-1,'i')
    for y,x,tri,coef in fragments(uv,loops,size):
        verts=f[tri]
        interp=lambda a:np.einsum('ij,ijk->ik',coef,a[verts])
        pt=interp(pos);n=norm(interp(normals))
        if kind=='wood':rgb,rough,h=bark.sample(pt,n,verts,coef,data)
        elif kind=='fibre':
            a,b,d=pt.T
            t=.52*stone.noise(a*.84,b*.75,d*.43,111)+.39*stone.noise(a*3,b*3,d*3,45)
            rgb=np.array([.586,.472,.334],'f')+t[:,None]*.24
            rough=.71+.14*t;h=t*.024
            adjacent=np.sum(inherit[verts]*coef,axis=1)
            dr,dq,dh=bark.sample(pt,n,verts,coef,data)
            rgb=stone.tint(rgb,dr,adjacent)
            rough+=(dq-rough)*adjacent
            h+=(dh-h)*adjacent
        else:rgb,rough,h=stone.sample(pt,n)
        raw[y,x,:3]=rgb;raw[y,x,3]=rough;depth[y,x]=h;index[y,x]=tri
    valid=index>=0
    print('baked',kind, size, 'px, uv area', round(float(valid.mean()),3),flush=True)
    # Do not introduce a ridge where the sampling chart has a boundary.
    def derivative(axis):
        fwd=np.roll(depth,-1,axis);back=np.roll(depth,1,axis)
        f=np.roll(valid,-1,axis);b=np.roll(valid,1,axis)
        return np.where(f&b,.5*(fwd-back),np.where(f,fwd-depth,np.where(b,depth-back,0)))
    dx=derivative(1)/ut[index]
    dy=(derivative(0)-dx*vx[index])/vy[index]
    raw[:,:,4:]=.5+.5*norm(np.stack((-dx,-dy,np.ones_like(dy)),axis=2))
    extend(raw,valid,8)
    folder.mkdir(parents=True,exist_ok=True)
    png(folder/(kind+'-base.png'),raw[:,:,:3])
    png(folder/(kind+'-normal.png'),raw[:,:,4:])
    # glTF metallic/roughness convention. R is unused and set to one.
    png(folder/(kind+'-orm.png'),np.stack((np.ones_like(dx),raw[:,:,3],np.zeros_like(dx)),axis=2))


def shader(kind,folder,wet=False):
    """Use actual texture nodes recognized by both Cycles and glTF."""
    mat=bpy.data.materials.new(kind+(' / rain' if wet else ' / dry'))
    if mat.node_tree is None:mat.use_nodes=True
    nodes=mat.node_tree.nodes;link=mat.node_tree.links.new
    bs=nodes.get('Principled BSDF')
    def tex(part,y):
        node=nodes.new('ShaderNodeTexImage')
        path=folder/(kind+'-'+part+'.png')
        image=node.image=bpy.data.images.load(str(path),check_existing=True)
        image.colorspace_settings.name='sRGB' if part=='base' else 'Non-Color'
        node.location=(-992,y);node.label=kind+' '+part
        return node.outputs[0]
    def node(kind,x,y):
        t=nodes.new(kind);t.location=(x,y);return t
    colour=tex('base',400)
    channels=node('ShaderNodeSeparateColor',-567,24)
    link(tex('orm',34),channels.inputs[0])
    rough=channels.outputs[1]
    tangent=node('ShaderNodeNormalMap',-538,-328)
    link(tex('normal',-314),tangent.inputs['Color'])
    if wet:
        dim=node('ShaderNodeVectorMath',-498,424);dim.operation='SCALE'
        dim.inputs['Scale'].default_value=.60 if kind=='stone' else .71
        link(colour,dim.inputs[0]);colour=dim.outputs[0]
        surface=node('ShaderNodeMath',-315,4);surface.operation='MULTIPLY'
        surface.inputs[1].default_value=.66 if kind=='stone' else .73
        link(rough,surface.inputs[0]);rough=surface.outputs[0]
        bs.inputs['Coat Weight'].default_value=.061 if kind=='stone' else .065
        bs.inputs['Coat Roughness'].default_value=.325
        link(tangent.outputs[0],bs.inputs['Coat Normal'])
    link(colour,bs.inputs['Base Color']);link(rough,bs.inputs['Roughness'])
    link(tangent.outputs[0],bs.inputs['Normal'])
    return mat

