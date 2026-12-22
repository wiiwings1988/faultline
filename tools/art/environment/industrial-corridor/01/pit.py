"""E08-03 · an independent octagonal repair shaft, in the industrial road set.

Native Z-up. Input opening in the grade occupies [52,136] x [-52,32].
The only runtime outputs are Blender meshes and the embedded local luminaires.
"""
from math import pi, sin, cos

import bpy
import numpy as np
from mathutils import Vector as V

CENTER = (94, -10, 0)
U = V((1, 0, 0))
Y = V((0, 1, 0))
Z = V((0, 0, 1))


def _finish(name, color, metal, rough, seed, emit=0):
    """One small wear map per alloy. No embedded illumination in the base."""
    mat = bpy.data.materials.new('Shaft / '+name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bs = mat.node_tree.nodes.get('Principled BSDF')
    rgb = np.array(color, dtype='f')/255
    mat.diffuse_color = (*rgb**2.2, 1.)
    bs.inputs['Base Color'].default_value = mat.diffuse_color
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metal
    if emit:
        bs.inputs['Emission Color'].default_value = (*rgb**2.2,1)
        bs.inputs['Emission Strength'].default_value = emit
        return mat
    rng = np.random.default_rng(seed)
    size = 256
    u, v = np.meshgrid(np.arange(size, dtype='f')/size, np.arange(size, dtype='f')/size)
    def field(w,h):
        tex = rng.normal(size=(h,w)).astype('f')
        x,y = u*w,v*h
        i,j = x.astype(int),y.astype(int)
        a,b = x-i,y-j
        return ((tex[j,i]*(1-a)+tex[j,(i+1)%w]*a)*(1-b)
              +(tex[(j+1)%h,i]*(1-a)+tex[(j+1)%h,(i+1)%w]*a)*b)
    patina = field(6,5)
    streak = field(7,97)
    mottled = field(40,49)
    dust = field(size,size)
    scratch = np.clip(streak+patina*.63+mottled*.39+dust*.75-2.31,0,1)
    value = 1+.067*patina+.041*streak+.046*mottled+.063*dust
    pix = np.ones((size,size,4),'f')
    pix[:,:,:3] = np.clip(value[:,:,None]*rgb+scratch[:,:,None]*np.array([.16,.146,.12]),0,1)
    image=bpy.data.images.new('Shaft-'+name, width=size,height=size,alpha=False)
    image.colorspace_settings.name='sRGB'
    image.pixels.foreach_set(pix.ravel());image.update();image.pack()
    slot=mat.node_tree.nodes.new('ShaderNodeTexImage')
    slot.image=image;slot.location=(-395,220)
    mat.node_tree.links.new(slot.outputs[0],bs.inputs['Base Color'])
    return mat


def _oct(a,b,c):
    return [(-a+c,-b),(a-c,-b),(a,-b+c),(a,b-c),
            (a-c,b),(-a+c,b),(-a,b-c),(-a,-b+c)]


class _Set:
    """Batch extrusions by assembly. Bevels are physical geometry."""
    def __init__(self, mats):
        self.mats=mats
        self.verts=[];self.faces=[];self.colors=[]

    def face(self,corners,paint):
        self.faces.append(tuple(corners));self.colors.append(paint)

    def stack(self, sections, paint, border=None, closed=True):
        last=None
        for r,ring in enumerate(sections):
            k=len(self.verts)
            self.verts.extend(tuple(q) for q in ring)
            ids=list(range(k,len(self.verts)))
            if last is None:
                if closed:self.face(ids[::-1],paint)
            else:
                for i in range(len(ids)):
                    self.face((last[i-1],last[i],ids[i],ids[i-1]),
                              border if border and r==len(sections)-1 else paint)
            last=ids
        if closed:self.face(last,paint)

    def prism(self, points, z0,z1,paint,edge=0,border=None):
        points=[(p[0],p[1]) for p in points]
        if edge>0:
            n=len(points)
            u0=sum(a for a,b in points)/n;v0=sum(b for a,b in points)/n
            def reduced(a,b):
                f=min(.22,edge/max(abs(a-u0),abs(b-v0),.02))
                return a+(u0-a)*f,b+(v0-b)*f
            steps=[[(x,y,z0) for x,y in points],
                   [(x,y,z1-edge) for x,y in points],
                   [(*reduced(x,y),z1) for x,y in points]]
        else:
            steps=[[(x,y,z0) for x,y in points],[(x,y,z1) for x,y in points]]
        self.stack(steps,paint,border)

    def slab(self,x,y,z,sx,sy,sz,paint,cut=0,bevel=0,axis=U,border=None):
        a,b=sx*.5,sy*.5
        e=min(bevel,sz*.42,min(a,b)*.4)
        c=min(cut,min(a,b)*.8)
        def ring(inset):
            coords=(_oct(a-inset,b-inset,max(.0001,c-.44*inset)) if c>0
                    else [(-a+inset,-b+inset),(a-inset,-b+inset),(a-inset,b-inset),(-a+inset,b-inset)])
            return [(x+s*axis.x-t*axis.y,y+s*axis.y+t*axis.x) for s,t in coords]
        zh=z+sz*.5
        steps=[[(a,b,z-sz*.5) for a,b in ring(0)]]
        if e:steps.append([(a,b,zh-e) for a,b in ring(0)])
        steps.append([(a,b,zh) for a,b in ring(e)])
        self.stack(steps,paint,border)

    def cylinder(self,a,b,r,paint,sides=12,r2=None):
        a,b=V(a),V(b)
        n=(b-a).normalized();u=(Y if abs(n.y)<.94 else U).cross(n).normalized()
        v=n.cross(u)
        if r2 is None:r2=r
        arm=[u*cos(pi*2*j/sides)+v*sin(pi*2*j/sides) for j in range(sides)]
        self.stack([[a+t*r for t in arm],[b+t*r2 for t in arm]],paint)

    def pipe(self,points,r,paint,sides=16):
        # Ports and elbows align with their tangent direction at a join.
        seq=[V(q) for q in points];rings=[]
        u=U.copy()
        for i,p in enumerate(seq):
            d=(seq[min(len(seq)-1,i+1)]-seq[max(0,i-1)]).normalized()
            if abs(d.dot(u))>.98:u=Y.copy()
            u=(u-d*u.dot(d)).normalized()
            v=d.cross(u)
            rings.append([p+r*(u*cos(2*pi*k/sides)+v*sin(2*pi*k/sides)) for k in range(sides)])
        self.stack(rings,paint)

    def finish(self, name, collection):
        me=bpy.data.meshes.new(name)
        me.from_pydata(self.verts,[],self.faces)
        keys=list(dict.fromkeys(self.colors))
        for k in keys:me.materials.append(self.mats[k])
        idx={v:i for i,v in enumerate(keys)}
        me.polygons.foreach_set('material_index',np.array([idx[k] for k in self.colors],dtype='i'))
        me.update()
        uv=me.uv_layers.new(name='Shaft wear')
        tex=np.empty((len(me.loops),2),'f')
        xyz=np.asarray(self.verts,'f')
        for f in me.polygons:
            axis=max(range(3),key=lambda i:abs(f.normal[i]))
            points=xyz[f.vertices[:],:]
            tex[f.loop_start:f.loop_start+f.loop_total]=points[:,((1,2),(0,2),(0,1))[axis]]/18.53
        uv.data.foreach_set('uv',tex.ravel())
        obj=bpy.data.objects.new(name,me)
        obj.location=CENTER
        collection.objects.link(obj)
        return obj


# The outside deck remains flush. Three concentric rebates lead to the opening.
def _curb(deck):
    def loop(pad):
        return [V((x,y,0)) for x,y in _oct(26+pad,31+pad,9+.586*pad)]
    def chain(inset,offset,z0,z1,m,trim):
        a,b=loop(inset),loop(offset)
        for i in range(8):
            deck.prism([b[i-1],b[i],a[i],a[i-1]],z0,z1,m,trim,'nickel')
    chain(0,8,-2.1,-.27,'joint',0)
    chain(.01,1.24,-.74,.27,'edge',.10)
    chain(1.31,3.08,-.64,.24,'rim',.11)
    chain(3.32,3.86,-.4,.025,'edge',.08)
    # Splay the eight sloped shoulder plates out into a rectangular receiver.
    outer=[V((*v,0)) for v in _oct(42,42,13)]
    inside=loop(3.94)
    for i in range(8):
        d0=outer[i]-outer[i-1];d1=inside[i]-inside[i-1]
        n=3 if i in [1,3,5,7] else 1
        for j in range(n):
            a,b=(j/n),(j+1)/n
            p=[outer[i-1]+d0*a,outer[i-1]+d0*b,inside[i-1]+d1*b,inside[i-1]+d1*a]
            deck.prism(p,-1.75,-.14,'joint')
            avg=sum(p,V((0,0,0)))/4
            deck.prism([avg+(v-avg)*.992 for v in p],-.16,0,'deck',.057,'rim')
    for sx in (-1,1):
        for sy in (-1,1):
            p=[(42*sx,29*sy),(42*sx,42*sy),(29*sx,42*sy)]
            if sx*sy<0:p.reverse()
            deck.prism(p,-1.75,0,'deck',.08,'rim')
    for i,v in enumerate(loop(2.1)):
        deck.cylinder((v.x,v.y,.21),(v.x,v.y,.48),1.48,'rim',8)
        deck.cylinder((v.x,v.y,.48),(v.x,v.y,.5),.57,'joint',8)
        deck.cylinder((v.x,v.y,.5),(v.x,v.y,.57),.31,'edge',6)
    mid=loop(2.18)
    for i in range(8):
        a=mid[i-1];b=mid[i];u=(b-a).normalized()
        for part in (.26,.75):
            v=a.lerp(b,part)
            deck.slab(v.x,v.y,.25,1.28,1.82,.26,'edge',.14,.08,u)
        if (b-a).length>20:
            v=a.lerp(b,.5)
            deck.slab(v.x,v.y,.255,8.5,1.02,.14,'joint',.12,.04,u)
            for j in (-1,0,1):
                x=v+u*j*2.06
                deck.slab(x.x,x.y,.38,1.29,.61,.13,'mark',0,.025,u)
    for x in (-35.9,35.9):
        for y in (-15.7,15.7):
            deck.slab(x,y,.032,5.95,5.4,.10,'joint',.42,.03)
            deck.slab(x,y,.11,5.54,5.08,.1,'rim',.34,.04)
            for j in range(7):
                deck.slab(x,y+(j-3)*.54,.18,4.44,.36,.08,'joint')


def _well(w):
    v=[V((*p,0)) for p in _oct(26,31,9)]
    w.prism(_oct(26,31,9),-48,-47,'joint')
    for i,o in enumerate(v):
        a=v[i-1]
        axis=(o-a).normalized()
        inward=V((-axis.y,axis.x,0))
        span=(o-a).length
        def block(t,dep,level,l,d,h,mat,cut=.1,bev=.1):
            p=a+axis*t+inward*dep
            w.slab(p.x,p.y,level,l,d,h,mat,cut,bev,axis)
        block(span/2,-.72,-24,span+2,1.52,47.8,'joint')
        for y in (-2.46,-18.2,-35.2):
            block(span*.5,.29,y,span,1.16,1.56,'rim',.17,.22)
            block(span*.5,.72,y+.49,span-.64,1.08,.29,'edge')
        n=3 if span>40 else 2 if span>24 else 1
        width=span/n
        for j in range(n):
            t=width*(j+.5)
            block(t,.19,-9.84,width-1.34,.96,13.4,'blue')
            block(t,.19,-26.45,width-1.34,.96,14.6,'deep')
            block(t,.11,-41,width-1.42,.75,10,'deep')
            block(t,.69,-5.13,width-1.98,.39,2.53,'rim',.16,.18)
            block(t,.68,-14.5,width-2.2,.39,3.21,'dark')
            block(t,.91,-13,width-2.28,.22,.28,'edge')
            block(t,.83,-9.5,.18,.27,5.36,'dark')
            if j==n//2 and i in (5,6,7,0):
                block(t,1.1,-8.3,5.7,1.7,1.69,'joint',.3,.25)
                block(t,1.61,-7.68,6.2,1.65,.47,'rim')
                block(t,1.94,-8.43,4.31,.36,.57,'glow')
                block(t,1.37,-24.7,4.7,1.56,1.38,'dark')
                block(t,2.11,-24.7,3.21,.38,.48,'glow')
            # Twin flanges surround a black expansion gap.
            block(t-width*.5+.45,.79,-15.8,1.65,2.48,31.3,'dark',.33,.2)
            block(t-width*.5+.45,1.27,-6.84,2.06,2.29,9.7,'rim',.24,.19)
            block(t-width*.5+.45,1.14,-14.42,2.,2.11,4.54,'rim',.21,.21)
            block(t-width*.5+.45,1.94,-10.24,.71,.55,15.8,'edge')
            block(t-width*.5+.45,1.3,-27.2,1.42,2.31,14.5,'blue')
    # L-shaped catwalk. Open treads, two rails at torso and knee level.
    path=[V((-19,-17,-20)),V((-19,18.8,-20)),V((-13.3,24.5,-20)),V((1.6,24.5,-20))]
    for p,q in zip(path,path[1:]):
        axis=(q-p).normalized();cross=V((-axis.y,axis.x,0));n=(q-p).length
        for displacement in (-2.19,2.19):
            a,b=p+cross*displacement,q+cross*displacement
            m=(a+b)*.5
            w.slab(m.x,m.y,m.z-.58,n+1.55,.55,.98,'rim',0,.13,axis)
            for pos in range(0,int(n)+1,7):
                t=a+axis*pos
                w.cylinder(t,t+Z*2.69,.13,'mark',6)
            for dh in (1.29,2.64):
                w.cylinder(a+Z*dh,b+Z*dh,.10,'mark',6)
        for j in range(round(n/.71)):
            t=p.lerp(q,j/round(n/.71))
            w.slab(t.x,t.y,-20,.43,4.6,.35,'edge',0,0,axis)


def _pipe_bank(c):
    # A return loop embedded in the far shaft wall.
    for i,(x,d,r,lay) in enumerate([(-8,22,2.02,-36),(.25,23.6,2.62,-33),
                                   (9.5,23.08,2.43,-31),(16.5,20.9,1.38,-28)]):
        mat='oxide' if i in (1,2) else 'blue'
        # Feed descends from the wall and sweeps forward into the well.
        path=[(x,32,-7.4)]
        def elbow(y,z,rad,lo,hi):
            for j in range(8):
                theta=lo+(hi-lo)*j/7
                path.append((x,y+rad*cos(theta),z+rad*sin(theta)))
        elbow(d+4,-11.4,4.,pi/2,pi)
        elbow(d-5,lay+5,5.,0,-pi/2)
        elbow(-7,lay-5,5.,pi/2,pi)
        path.append((x,-12,-47))
        c.pipe(path,r,mat)
        for a,b in [((x,d,-16),(x,d,-14.65)),((x,d,-25.5),(x,d,-24.1)),
                    ((x,d-8.4,lay),(x,d-7,lay)),((x,1,lay),(x,2.41,lay)),
                    ((x,27,-7.4),(x,30.5,-7.4))]:
            c.cylinder(a,b,r*1.25,'dark')
            t1=V(a).lerp(V(b),.24);t2=V(a).lerp(V(b),.68)
            c.cylinder(t1,t2,r*1.32,'edge')
    for y in (2.,-8.3,-15.):
        # Dark feeder lines on the right wall.
        c.cylinder((20,y,-46),(20,y,-2),1.48,'rim')
        c.cylinder((21,y,-46),(21,y,-2),.90,'dark')
        for z in (-7,-22,-36):
            c.slab(22,y,z,5.3,5.6,2.5,'dark',.45,.24)
            c.slab(19,y,z,2.1,5.,2.6,'edge',.4,.19)


def _davit(c):
    # Counterweighted slide with exposed jib, its cable passing through
    # the stand-off slot. The load line hangs clear of the walk.
    x,y=14.,7.2
    c.slab(18.11,y,-8.3,14.,8.3,5.58,'dark',1.22,.27)
    c.slab(18.11,y,-5.4,14.3,8.55,.77,'rim',1.25,.185)
    c.cylinder((x,y,-18),(x,y,-5.4),2.38,'edge',12)
    for z,r,h,paint in [(-5.2,4.16,1.15,'joint'),(-4.1,3.64,1.04,'mark'),(-3.08,2.91,2.9,'rim')]:
        c.cylinder((x,y,z),(x,y,z+h),r,paint,16)
    vec=V((-.905,-.425,0)).normalized()
    across=V((-vec.y,vec.x,0))
    start=V((x,y,-1.18));end=start+vec*25
    def block(at,off,z,sx,sy,sz,m,cut=.1,bev=.1):
        a=start+vec*at+across*off
        c.slab(a.x,a.y,z,sx,sy,sz,m,cut,bev,vec)
    block(-1.,0,-2.2,7.,5.2,4.24,'dark',.58,.16)
    block(-1.4,0,-.18,6.92,5.39,.52,'mark',.63,.08)
    block(-1.4,0,.14,4.74,4.74,.43,'dark',.61,.1)
    for k in (-1,1):
        block(13.71,k*1.54,-1.98,24.25,.69,2.83,'mark',.12,.15)
        block(13.71,k*1.55,-.59,24.25,.86,.4,'edge')
        for j in range(5):
            block(4.8+4.5*j,k*1.87,-1.79,.42,.43,2.34,'dark')
    block(13.64,0,-2.37,23.2,2.69,1,'joint')
    for j in range(15):
        block(3.4+1.38*j,0,-1.72,.47,2.72,.38,'rim',0,0)
    block(24.6,0,-1.9,3.92,4.24,3.66,'mark',.66,.26)
    a=end+Z*.93
    c.cylinder(a-across*2.52,a+across*2.52,.71,'dark')
    for i in (-1,1):
        c.cylinder(end+across*(.33*i),end+across*(.33*i)-Z*11.5,.107,'joint',6)
    block(25,0,-12.7,1.58,1.52,2.12,'mark',.25,.26)
    block(25,0,-12.3,1.71,1.61,.43,'joint')
    hook=end-Z*13.7
    c.pipe([end-Z*12,hook,hook-Z*.7+vec*.6, hook-Z*.5+vec*1.27,hook+Z*.25+vec*1.34],.264,'edge',8)


def create(collection):
    """Return grouped meshes and real local lamps, all in the supplied collection."""
    mats={}
    palette=[
        ('joint',(21,26,36),.39,.72),('deep',(32,40,55),.43,.58),('dark',(43,54,72),.49,.57),
        ('deck',(70,83,105),.34,.64),('blue',(58,73,96),.41,.56),('rim',(90,105,128),.49,.51),
        ('edge',(129,141,154),.59,.44),('nickel',(154,162,169),.66,.41),
        ('oxide',(133,56,37),.46,.49),('mark',(187,128,54),.35,.63),('glow',(255,90,34),0,.5)]
    for j,(name,clr,mt,rough) in enumerate(palette):
        mats[name]=_finish(name,clr,mt,rough,72210+j,10 if name=='glow' else 0)
    objects=[]
    for key,draw in [('Flange',_curb),('Inner structure',_well),
                     ('Service loop',_pipe_bank),('Jib and hoist',_davit)]:
        kit=_Set(mats);draw(kit)
        ob=kit.finish('E08-03 / '+key,collection)
        ob['terrain_role']='Independent machinery well, design depth 47'
        objects.append(ob)
    for i,(x,y,z,w) in enumerate([(-20,0,-10,840.),(-20,0,-23.5,1300.),
                                 (-6,25,-9,705.),(2,17,-25,1550.)]):
        data=bpy.data.lights.new('Service amber %02d'%i,'POINT')
        data.color=(1,.134,.042);data.energy=w;data.shadow_soft_size=1.52
        lamp=bpy.data.objects.new(data.name,data)
        lamp.location=V(CENTER)+V((x,y,z));collection.objects.link(lamp);objects.append(lamp)
    return objects

