"""Stepped refinery retaining wall. Metres in the native Z-up yard frame.

The base is seated below the local drifting material and the exposed faces
are built in tangent, elevation and outward depth. No engine or game imports.
"""
import bpy
import numpy as np
from mathutils import Vector
from math import sin, cos, tau, pi, radians

X, Y, Z = [Vector(q) for q in ((1,0,0),(0,1,0),(0,0,1))]


def _texture():
    # Cyclic dirt fields, stretched mill marks, sparse chips and run-off.
    size = 512
    u, v = np.meshgrid(np.arange(size, dtype='f')/size, np.arange(size, dtype='f')/size)
    rng = np.random.default_rng(8439)

    def noise(nx,ny):
        seeds = rng.uniform(-1.,1.,(ny,nx)).astype('f')
        x,y = u*nx, v*ny
        i,j = np.floor(x).astype('i'), np.floor(y).astype('i')
        dx,dy = x-i,y-j
        dx*=dx*(3-2*dx);dy*=dy*(3-2*dy)
        return (((1-dx)*seeds[j%ny,i%nx]+dx*seeds[j%ny,(i+1)%nx])*(1-dy)
              + ((1-dx)*seeds[(j+1)%ny,i%nx]+dx*seeds[(j+1)%ny,(i+1)%nx])*dy)
    rust, stain, pits, streak = noise(8,12),noise(23,23),noise(113,136),noise(82,6)
    dust = noise(368,354)
    scuff = np.clip((pits*.53+stain*.4+rust*.31+dust*.27-.52)*4,0,1)
    patina = np.clip((rust+.36*pits+.44*streak-.5)*1.4,0.,1.)
    pigment = .756+.037*stain+.057*rust+.043*streak+.064*pits+.085*dust+.22*scuff
    pigment -= .011*np.cos(tau*233*v)
    rgba=np.ones((size,size,4),dtype='f')
    for i,k in enumerate((.015,-.064,-.132)):
        rgba[:,:,i]=np.clip(pigment+k*patina,.24,.997)**2.2
    return rgba


def _palette():
    wear=_texture()
    library={}
    def metal(key,rgb,rough=.46,metal=.58,power=0):
        m=bpy.data.materials.new('Foundry / '+key)
        if m.node_tree is None:m.use_nodes=True
        m.diffuse_color=(*rgb,1)
        tree=m.node_tree;bs=tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value=(*rgb,1)
        bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
        if power:
            bs.inputs['Emission Color'].default_value=(*rgb,1)
            bs.inputs['Emission Strength'].default_value=power
        else:
            tex=bpy.data.images.new("Foundry pigment / "+key,wear.shape[1],wear.shape[0],alpha=False)
            rgba=wear.copy()
            rgba[:,:,:3]=np.clip(rgba[:,:,:3]*np.array(rgb,'f'),0,1)**(1/2.2)
            tex.pixels.foreach_set(rgba.ravel());tex.update();tex.pack()
            im=tree.nodes.new('ShaderNodeTexImage');im.image=tex;im.location=(-850,210)
            tree.links.new(im.outputs[0],bs.inputs['Base Color'])
            bump=tree.nodes.new('ShaderNodeBump');bump.location=(-452,-130)
            bump.inputs['Strength'].default_value=.17;bump.inputs['Distance'].default_value=.035
            tree.links.new(im.outputs[0],bump.inputs['Height'])
            tree.links.new(bump.outputs[0],bs.inputs['Normal'])
        library[key]=m
    metal('void',(.009,.013,.021),.71,.09)
    metal('blackened',(.036,.048,.071),.5)
    metal('gunmetal',(.077,.105,.149),.52,.40)
    metal('steel',(.14,.18,.238),.49,.46)
    metal('satin',(.212,.256,.326),.43,.52)
    metal('edge',(.325,.35,.377),.34,.61)
    metal('iron',(.129,.119,.118),.42,.65)
    metal('oxide',(.225,.064,.037),.46,.47)
    metal('red',(.351,.093,.058),.46,.41)
    metal('ochre',(.454,.252,.062),.5,.34)
    metal('ember',(1.,.206,.039),.31,.13,4)
    metal('ice',(.48,.77,.94),.33,.06,2.1)
    return library


def _cut(w,h,corner):
    w*=.5;h*=.5;c=min(corner,w*.78,h*.78)
    if c<.001:return [(-w,-h),(w,-h),(w,h),(-w,h)]
    return [(-w+c,-h),(w-c,-h),(w,-h+c),(w,h-c),(w-c,h),(-w+c,h),(-w,h-c),(-w,-h+c)]


class _Batch:
    def __init__(self):
        self.v=[];self.f=[];self.m=[];self.smooth=[]

    def _face(self,loop,kind,smooth=False):
        self.f.append(loop);self.m.append(kind);self.smooth.append(smooth)

    def _rings(self,rings,kind,smooth=False):
        for i,row in enumerate(rings):
            n=len(self.v);self.v.extend(row);nr=len(row)
            if i==0:self._face(list(range(n,n+nr))[::-1],kind)
            else:
                for j in range(nr):
                    a=n+j;b=n+(j+1)%nr
                    self._face((a-nr,b-nr,b,a),kind,smooth)
        self._face(list(range(n,n+nr)),kind)

    def deck(self,poly,z0,z1,k):
        self._rings([[(x,y,h) for x,y in poly] for h in (z0,z1)],k)

    def box(self,x,y,z,w,d,h,k,c=.0):
        self.deck([(x+a,y+b) for a,b in _cut(w,d,c)],z-h*.5,z+h*.5,k)

    def drum(self,x,y,levels,k,n=20,phase=.0):
        angles=[(i+phase)*tau/n for i in range(n)]
        self._rings([[(x+r*cos(a),y+r*sin(a),z) for a in angles] for z,r in levels],k,True)

    def pipe(self,points,r,k,n=12):
        route=[Vector(p) for p in points]
        d0=(route[1]-route[0]).normalized()
        right=min((X,Y,Z),key=lambda a:abs(a.dot(d0))).copy()
        rings=[]
        for j,p in enumerate(route):
            d=(route[min(j+1,len(route)-1)]-route[max(j-1,0)]).normalized()
            right=(right-d*right.dot(d)).normalized()
            across=d.cross(right)
            rings.append([p+r*(right*cos(i*tau/n)+across*sin(i*tau/n)) for i in range(n)])
        self._rings(rings,k,True)

    def strip(self,a,b,w,d,k):
        a=Vector(a);b=Vector(b);along=(b-a).normalized();cross=Z.cross(along).normalized()
        self._rings([[p+cross*x+Z*y for x,y in _cut(w,d,0)] for p in [a,b]],k)

    def finish(self,name,col,palette,bevel):
        m=bpy.data.meshes.new(name);m.from_pydata(self.v,[],self.f);m.update()
        keys=list(dict.fromkeys(self.m))
        for k in keys:m.materials.append(palette[k])
        uv=[]
        for f,key,smooth in zip(m.polygons,self.m,self.smooth):
            f.material_index=keys.index(key);f.use_smooth=smooth
            axis=max(range(3),key=lambda i:abs(f.normal[i]))
            for vi in f.vertices:
                x,y,z=m.vertices[vi].co
                a,b=((y,z),(x,z),(x,y))[axis]
                uv.extend((a/37.+.45,b/37.+.23))
        layer=m.uv_layers.new(name='Shop paint')
        layer.data.foreach_set('uv',np.array(uv,dtype='f'))
        ob=bpy.data.objects.new(name,m);col.objects.link(ob)
        if bevel:
            # Bake worn arrises before export so the GLB has identical highlights.
            mod=ob.modifiers.new('Eased steel edges','BEVEL')
            mod.width=bevel;mod.segments=1;mod.limit_method='ANGLE'
            mod.angle_limit=radians(39);mod.harden_normals=True
            dg=bpy.context.evaluated_depsgraph_get();dg.update()
            mm=bpy.data.meshes.new_from_object(ob.evaluated_get(dg),depsgraph=dg)
            ob.modifiers.clear();ob.data=mm
            if m.users==0:bpy.data.meshes.remove(m)
        return ob


class _Face:
    def __init__(self,a,b):
        self.a=Vector((*a,0))
        tangent=Vector((*b,0))-self.a
        self.w=tangent.length;self.u=tangent.normalized();self.n=self.u.cross(Z)

    def p(self,x,h,out):
        return self.a+self.u*x+Z*h+self.n*out

    def plate(self,b,x,h,w,t,offset,dep,k,cut=0):
        b._rings([[self.p(x+u,h+v,d) for u,v in _cut(w,t,cut)]
                  for d in (offset-dep,offset)],k)

    def rib(self,b,x,w,levels,k):
        b._rings([[self.p(x+u,h,v+d*.5-.14) for u,v in _cut(w,d,.31)]
                   for h,d in levels],k)


def _facade(a,b,c,side,bays):
    span=side.w/bays
    plate=side.plate
    for i in range(bays):
        s=span*(i+.5)
        notch=(bays==1)
        gate=notch or (i==2 and bays==4)
        plate(a,s,12.65,span-.21,26.9,1.52,1.72,'gunmetal',.66)
        plate(a,s,24.68,span-.11,4.65,2.36,1.44,'steel',.65)
        plate(b,s,27.04,span-.13,.44,2.49,2.91,'satin',.21)
        plate(b,s,21.40,span-2.41,.75,1.69,.38,'blackened')
        plate(b,s,21.06,span-2.44,.29,1.86,.39,'satin')
        plate(a,s,1.45,span-.14,8.02,2.33,1.74,'steel',.71)
        if gate:
            w=min(16.4,span-4.2)
            plate(a,s,8.8,w+2.5,19.1,2.87,1.81,'blackened',1.45)
            plate(a,s,8.4,w+1.1,18.25,3.07,.52,'satin',1.17)
            plate(a,s,8.3,w,17.5,3.21,.36,'void',.97)
            for j in [-1,1]:
                t=s+j*w*.248
                plate(a,t,8.27,w*.48,16.76,3.43,.43,'gunmetal',.86)
                plate(b,t,10.31,w*.35,8.6,3.73,.46,'steel',.54)
                plate(b,t,5.28,w*.31,.7,3.79,.51,'ochre',.17)
                for dx in [-1,1]:
                    plate(c,t+dx*w*.139,10.2,.22,6.15,3.84,.16,'blackened')
            plate(a,s,18.96,w*.64,1.37,3.04,1.87,'blackened',.34)
            plate(c,s,18.84,w*.52,.51,3.23,.3,'ice',.15)
        else:
            w=span-5.23
            plate(a,s,13.8,w+1,11.6,1.97,1.,'blackened',.38)
            plate(a,s,13.8,w,10.37,2.,.24,'void')
            for j in range(8):
                plate(b,s,9.45+j*1.2,w-.12,.54,2.34,.47,'steel',.11)
            for j in [-1,1]:
                plate(b,s+j*w*.28,13.65,.33,10.32,2.52,.67,'gunmetal')
            plate(a,s,4,w+1.,6.43,2.54,.53,'blackened',.88)
            for j in range(-4,5):
                plate(c,s+j*w*.092,4,.34,4.27,2.82,.4,'steel')
        for j in (-1,1):
            plate(b,s+j*span*.31,24.73,span*.27,2.71,2.63,.4,'gunmetal',.31)
            plate(c,s+j*span*.41,26.52,.34,.35,2.7,.3,'edge')
        if i%2:
            plate(c,s,24.9,2.38,.38,2.7,.47,'ember')
    for i in range(bays+1):
        x=i*span
        side.rib(a,x,3.35,[(-2.6,5.1),(3.3,5.1),(7.55,4.02),(20.1,2.75),(23,3.67),(28.4,3.67)],'blackened')
        plate(a,x,12.74,2.6,25.72,4.32,2.83,'steel',.47)
        plate(b,x,14.17,1.54,15.79,4.58,.56,'gunmetal',.34)
        plate(a,x,1.81,3.73,9.48,5.45,1.63,'gunmetal',.42)
        plate(b,x,3.01,3.,.44,5.55,.56,'satin')
        for h in [7.49,19.81]:
            plate(b,x,h,2.04,1.12,4.74,.46,'satin',.18)
            for dx in (-.62,.62):plate(c,x+dx,h,.23,.34,4.85,.25,'blackened')
        plate(a,x,25.65,3.69,5.24,4.96,2.24,'steel',.53)
        plate(b,x,26.03,2.88,1.56,5.16,.51,'blackened',.28)


def _vessel(a,b,c,x,y,r,z,material,n=18):
    # Tank has a slope transition between cylindrical body and the access neck.
    top=z+2.2*r
    a.drum(x,y,[(z-1,1.06*r),(z+.17*r,1.06*r),(z+.34*r,.94*r),
                (top-.33*r,.94*r),(top-.11*r,.74*r),(top,.51*r)],material,n)
    for h in (z+.22*r,z+.48*r,top-.83*r,top-.31*r):
        b.drum(x,y,[(h-.38,1.*r),(h+.38,1.*r)],'blackened',n)
        b.drum(x,y,[(h-.09,1.016*r),(h+.09,1.016*r)],'satin',n)
    b.drum(x,y,[(top-.12,r*.53),(top+.88,r*.53)],'blackened',n)
    c.drum(x,y,[(top+.82,r*.468),(top+.97,r*.468)],'edge',n)
    c.drum(x,y,[(top+.96,r*.398),(top+1.22,r*.398)],'gunmetal',n)
    c.box(x,y,top+1.42,.39,r*.47,.57,'iron')
    for i in range(8):
        ang=tau*i/8.
        c.drum(x+cos(ang)*.44*r,y+sin(ang)*.44*r,[(top+.85,.14),(top+1.14,.14)],'blackened',6)


def _tube_elbow(x,y,z,orient,r,reach,drop):
    d=Vector((cos(orient),sin(orient),0))
    a=Vector((x,y,z))
    R=r*2.2
    b=a+d*(reach-R)
    knee=[b+(d*sin(t)+Z*(cos(t)-1))*R for t in [pi*i/14 for i in range(8)]]
    return [a,*knee,knee[-1]-Z*drop]


def create(collection):
    """Fixed yard placement. Returns only local wall objects for group export."""
    a,b,c,d=(_Batch() for _ in range(4))
    hull=[(-166,-38),(-86,-38),(-68,-20),(-68,81),(-73,86),(-166,86)]
    a.deck(hull,-3.,26.,'blackened')
    a.deck([(-164,-35),(-87,-35),(-71,-19),(-71,81),(-163,81)],25.6,26.58,'gunmetal')
    # Anchor piers at varied depth with a diagonal inspection hatch on the corner.
    for p0,p1,count in [((-166,-38),(-86,-38),3),((-86,-38),(-68,-20),1),
                        ((-68,-20),(-68,81),4)]:
        side=_Face(p0,p1)
        _facade(a,b,c,side,count)
        for h in [21.,27.]:
            for x in [side.w*.5]:
                side.plate(c,x,h,side.w-2,.17,2.36,.44,'edge')
    # Solid top covers span the mitre between two differently rotated ribs.
    for x,y in [(-85.2,-39.7),(-66.3,-20.8)]:
        b.box(x,y,28.48,4.83,4.83,.67,'satin',.88)
        c.box(x,y,28.97,3.81,3.81,.49,'gunmetal',.61)
        for sign in (-1,1):
            c.box(x+sign*1.09,y,29.31,.49,1.25,.21,'edge',.14)
    # Large elevated machinery plinth and gated fan housings behind the vessels.
    a.box(-136,30,33.8,54,98,15.6,'steel',3)
    a.box(-136,30,40.86,55,99,2.57,'blackened',3.21)
    a.box(-136,30,42.45,53,97,.99,'gunmetal',3.3)
    for i in range(3):
        b.box(-136,-1+i*30,43.14,46,28.8,.66,'steel',2.3)
        b.box(-136,-1+i*30,43.61,37,21,.56,'void',1.18)
        for j in range(-6,7):
            b.box(-136,-1+i*30+j*1.49,44,36,.66,.52,'gunmetal')
        for dx in (-13,0,13):
            b.box(-136+dx,-1+i*30,44.31,.46,22.55,.45,'edge')
    for y in [-16,-1,15,31,47,63,75]:
        b.box(-108.5,y,34.6,3.67,2.77,16.34,'gunmetal',.62)
        b.box(-107.8,y,40.6,4.1,3.45,4.5,'satin',.7)
    d.pipe([(-105,-13,35),(-105,72,35)],1.42,'oxide',16)
    for y in [-9,17,40,68]:
        d.pipe([(-105,y-.58,35),(-105,y+.58,35)],1.76,'iron',16)
    # Stepped cut-water corner, low maintenance deck and waste heat pipes.
    for x,y,r,m in [(-91,-18,7.3,'steel'),(-119,-28,6.4,'oxide'),
                    (-147,-29,6.4,'gunmetal'),(-84,15,8.8,'oxide'),
                    (-96,2,5.2,'red'),(-90,46,7.2,'steel'),
                    (-88,68,8.7,'gunmetal')]:
        _vessel(a,b,c,x,y,r,26.4,m)
    for x,y,z,ang,r,span,drop,m in [
            (-84,15,37,-pi/2,2.1,16,6.8,'red'),
            (-91,-18,35,pi,1.75,14,7,'iron'),
            (-119,-28,35,pi,1.6,15,6.65,'oxide'),
            (-147,-29,34,0,1.5,10,5,'iron'),
            (-90,46,34,-pi/2,1.25,12.5,5.25,'oxide'),
            (-88,68,35,-pi/2,1.4,12,7,'red')]:
        trace=_tube_elbow(x,y,z,ang,r,span,drop)
        d.pipe(trace,r,m,16)
        p=trace[-2]
        d.pipe([p-Z*.6,p-Z*1.41],r*1.16,'blackened',16)
        d.pipe([p-Z*.74,p-Z*.99],r*1.2,'satin',16)
        d.drum(p.x,p.y,[(26.35,r*1.5),(27.2,r*1.5)],'blackened',16)
    # Twin service lines along the road-facing parapet.
    for i,r in enumerate((1.04,1.68)):
        x=-70.3-i*2.91
        y0=-13.+i*2.9
        y1=69.-i*11.7
        h=28.+1.19*i
        bend=3.3
        route=[(x-bend-6.2,y0,h)]+[(x-bend+bend*sin(q),y0+bend-bend*cos(q),h)
                 for q in [pi*k/12 for k in range(7)]]
        route.extend([(x-bend+bend*cos(q),y1-bend+bend*sin(q),h)
                      for q in [pi*k/12 for k in range(7)]])
        route.append((x-12.9,y1,h))
        d.pipe(route,r,'red' if i else 'oxide',16)
        for y in (-3,7,26,35,49):
            d.pipe([(x,y-.67,h),(x,y+.67,h)],r+.27,'blackened',16)
            d.pipe([(x,y-.14,h),(x,y+.14,h)],r+.36,'satin',16)
            b.box(x,y,27,2*r+.86,2.11,1.53,'gunmetal',.25)
    # Anchor exposed pipe ends to the valve boxes rather than terminating in air.
    for x,y,w,box_depth in [(-81.1,-11.55,5.18,6.73),(-86.2,57.3,5.77,4.8),
                    (-105,-13,4.12,3.5),(-105,72,4.12,3.5)]:
        top=37.92 if x<-103 else 31.64
        a.box(x,y,(top+26)/2,w,box_depth,top-26,'gunmetal',.48)
        b.box(x,y,top,w+.29,box_depth+.29,.69,'steel',.44)
        b.box(x,y,top+.47,w*.69,box_depth*.73,.23,'blackened',.21)
        b.box(x,y,top+.65,w*.35,box_depth*.56,.26,'iron',.11)
    # Separate roof fan below the raised plinth.
    a.box(-96,22,29.64,12.64,17.5,7.34,'blackened',1.1)
    b.box(-96,22,33.26,11.9,16.3,.84,'steel',.95)
    b.box(-96,22,33.71,9.68,14,.44,'void',.61)
    for j in range(7):
        b.box(-96,16.35+j*1.9,34.13,8.9,.89,.58,'satin',.22)
    materials=_palette()
    return [batch.finish('Refinery_'+label,collection,materials,bevel)
            for batch,label,bevel in [(a,'load_bearing',.175),(b,'reinforcement',.065),
                                     (c,'fittings',.027),(d,'mains',.045)]]
