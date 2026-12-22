"""Plant and rock chips in D52 drawing coordinates. No cutout planes."""
from math import sin,cos,pi,tau
from random import Random
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
import bpy
import numpy as np

UP=V((0,1,0))

def xyz(v):
    return V((v[0],-v[2],v[1]))

def art(v):
    return V((v[0],v[2],-v[1]))

class Surface:
    def __init__(self,objects):
        self.trees=[]
        for ob in objects:
            me=ob.data
            me.calc_loop_triangles()
            self.trees.append(BVHTree.FromPolygons([v.co for v in me.vertices],
                         [tuple(f.vertices) for f in me.loop_triangles],all_triangles=True))
    def hit(self,x,z,start=115,stop=-3,tilt=.48):
        best=None
        for tree in self.trees:
            p,n,i,d=tree.ray_cast((x,-z,start),(0,0,-1),start-stop)
            if p and n.z>tilt and (best is None or p.z>best.y):
                best=art(p)
        return best
    def plant(self,x,z,h,search=3.2):
        for i in range(35):
            r=search*(i/34)**.5
            p=self.hit(x+r*cos(i*2.4),z+r*sin(i*2.4),h+6,h-5,.44)
            if p:return p

def detail_map(leaf):
    name='Fern venation' if leaf else 'Fractured shale'
    if name in bpy.data.images:return bpy.data.images[name]
    import stone
    size=512
    im=bpy.data.images.new(name,width=size,height=size,alpha=False)
    y,x=np.meshgrid(np.arange(size,dtype='f')/size,np.arange(size,dtype='f')/size,indexing='ij')
    jitter=stone.noise(x*86,y*74,y*156,389)
    if leaf:
        u=np.abs(x-.5)
        w=y-.26*u-.06*u*u+.007*jitter
        stripe=stone.noise(7*x,57*w,3*w,966)
        main=np.exp(-u*u*3000)
        rib=np.maximum(0,np.cos(2*np.pi*(19*w+.18*np.sin(21*y))))**11
        edge=stone.fade(.34,.51,u)
        amt=.77+.108*stripe+.14*jitter+.1*rib+.22*main+.098*edge
        rgb=np.stack((amt+.09*main,amt+.01,amt*.86),axis=2)
    else:
        feldspar=stone.noise(x*8,y*15,y*14,148)
        fissure=stone.noise(x*19,y*29,x*7,614)
        jet=stone.fade(.19,.008,np.abs(fissure+.17*feldspar))*.25
        amt=.765+.14*feldspar+.17*jitter+.15*fissure-jet
        rgb=np.stack((amt+.05*feldspar,amt,amt-.05*feldspar),axis=2)
    rgba=np.ones((size,size,4),'f')
    rgba[:,:,:3]=np.clip(rgb,0,1)
    im.pixels.foreach_set(rgba.ravel());im.update();im.pack()
    return im


class Brush:
    def __init__(self):
        self.v=[];self.f=[];self.colors=[];self.uv=[]
    def point(self,v,c,uv=(.28,.52)):
        self.uv.append(uv)
        self.v.append(xyz(v));self.colors.append(c)
        return len(self.v)-1
    def join(self,prev,curr,loop=False):
        if prev:
            for i in range(0 if loop else 1,len(prev)):
                self.f.append((prev[i-1],prev[i],curr[i],curr[i-1]))
    def tube(self,points,widths,cols,steps=4):
        u=V((.1,.2,1)).normalized()
        prev=None
        for i,(p,w,c) in enumerate(zip(points,widths,cols)):
            d=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
            u=(u-d*u.dot(d)).normalized()
            a=d.cross(u)
            ring=[self.point(p+(cos(j*tau/steps)*u+sin(j*tau/steps)*a)*w,c) for j in range(steps)]
            self.join(prev,ring,True)
            prev=ring
    def finish(self,label,collection,leaf=False,stone=False):
        if not self.v:return
        mesh=bpy.data.meshes.new(label)
        mesh.from_pydata(self.v,[],self.f)
        mesh.update()
        ob=bpy.data.objects.new(label,mesh);collection.objects.link(ob)
        rgb=np.array(self.colors,dtype='f')
        color=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
        color.data.foreach_set('color',np.column_stack((np.clip(rgb,0,1),np.ones(len(rgb),'f'))).astype('f').ravel())
        mesh.color_attributes.active_color=color
        mat=bpy.data.materials.new(label+' pigment')
        if mat.node_tree is None:mat.use_nodes=True
        nd=mat.node_tree.nodes
        col=nd.new('ShaderNodeVertexColor');col.layer_name='Pigment';col.location=(-550,220)
        bs=nd.get('Principled BSDF')
        # Pigment and minor veins follow the individual bent lamina.
        uv=mesh.uv_layers.new(name='Blade UV' if leaf else 'Chip UV')
        coords=np.asarray(self.uv,dtype='f')
        if stone:
            co=np.asarray(self.v,dtype='f')
            coords=np.column_stack([co[:,0]+.54*co[:,2],co[:,1]-.36*co[:,2]])*.14
        indices=np.empty(len(mesh.loops),'i')
        mesh.loops.foreach_get('vertex_index',indices)
        uv.data.foreach_set('uv',coords[indices].astype('f').ravel())
        tex=nd.new('ShaderNodeTexImage')
        tex.location=(-876,-106)
        tex.image=detail_map(leaf)
        mult=nd.new('ShaderNodeMixRGB')
        mult.blend_type='MULTIPLY';mult.inputs[0].default_value=1
        mult.location=(-342,189)
        mat.node_tree.links.new(col.outputs[0],mult.inputs[1])
        mat.node_tree.links.new(tex.outputs['Color'],mult.inputs[2])
        mat.node_tree.links.new(mult.outputs[0],bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value=.48 if leaf else .8
        bs.inputs['Specular IOR Level'].default_value=.31 if leaf else .13
        if leaf:
            bs.inputs['Sheen Weight'].default_value=.075
            # A little transmitted colour in leaves under the shelf.
            mat.node_tree.links.new(mult.outputs[0],bs.inputs['Emission Color'])
            bs.inputs['Emission Strength'].default_value=.124
        mat.diffuse_color=tuple(rgb.mean(axis=0))+(1.,)
        mesh.materials.append(mat)
        if not stone:
            for f in mesh.polygons:f.use_smooth=True
        return ob

def blade(mesh,origin,d,side,width,bulge,col,tilt,style='leaf'):
    """Tapered lamina with a folded centre line, bowed edges and a pointed tip."""
    direction=d.normalized()
    cross=(side-direction*side.dot(direction)).normalized()
    n=cross.cross(direction)
    if n.y<0:cross=-cross;n=-n
    prev=None
    for i,(t,w) in enumerate(((0,.08),(.24,.84),(.55,1),(.82,.53),(1,.02))):
        off=sin(t*pi)
        offset=cross*(tilt*width*t*t)
        center=origin+d*t+n*(bulge*off)+offset
        rib=col*(.62+.46*t)
        row=[]
        for j in [-1,0,1]:
            q=center+cross*(w*width*j)+n*width*w*(.04 if not j else -.21+.14*tilt*j)
            row.append(mesh.point(q,rib*(1.14 if not j else .88+.07*j),(.5+.48*j,.012+.976*t)))
        mesh.join(prev,row);prev=row

def fern(mesh,ground,sz,count,seed):
    if ground is None:return
    rr=Random(seed).uniform
    start=ground-UP*(.045*sz)
    for i in range(count):
        a=i*2.39996+seed*2.21+rr(-.24,.24)
        t=i/(count-1)
        d=V((cos(a),0,sin(a)));s=V((-sin(a),0,cos(a)))
        reach=sz*rr(.76,1.15)
        stem=V((.013*cos(i*3),0,.017*sin(i*2.6)))*sz
        length=reach*(1.08-.67*t)
        top=reach*(.435+.61*t)
        sweep=rr(-.24,.24)*length
        def at(u):
            return start+stem+d*(length*(.33*u+.67*u*u))+s*(sweep*u*u)+UP*(top*(2.0*u-.92*u*u)-reach*(.35-.31*t)*u**4)
        col=V((.078,.254,.042)).lerp(V((.217,.395,.049)),rr(.08,.77)*t)
        col*=rr(.74,1.15)
        pairs=round(rr(7.4,10.6))
        q=[k/(pairs+1) for k in range(pairs+2)]
        mesh.tube([at(u) for u in q],[sz*(.013-.011*u) for u in q],
                  [col.lerp(V((.41,.456,.069)),u*.48)*(.52+.70*u) for u in q])
        for j in range(pairs):
            for sign in (-1,1):
                u=.18+.763*(j+.28*sign+.32)/pairs
                tang=(at(u+.01)-at(u-.01)).normalized()
                pos=at(u)
                fraction=sin(pi*((u-.1)/.91))**.69
                mid=reach*(.216*fraction+.021)*rr(.86,1.13)
                ray=(s*sign+tang*(.49+.61*u)+UP*(.21-.34*u+rr(-.11,.08))).normalized()*mid
                width=(.019+.025*fraction)*reach*rr(.88,1.14)
                blade(mesh,pos,ray,tang,width,mid*.12,col*(.89+.46*u)*rr(.88,1.14),rr(-.6,.6))
        blade(mesh,at(.92),(at(1)-at(.92))*1.8,s,reach*.026,reach*.013,col*1.26,.12)

def rosette(mesh,p,r,rand):
    a=rand.uniform(0,tau)
    col=V((.025,.123,.029)).lerp(V((.164,.298,.044)),rand.random())
    count=rand.randint(5,10)
    for i in range(count):
        t=i/count
        a+=rand.uniform(1.87,2.99)
        dx=V((cos(a),0,sin(a)));dz=V((-sin(a),0,cos(a)))
        sz=r*rand.uniform(.68,1.23)
        d=sz*(dx*(.98-.39*t)+UP*(.24+.68*t+rand.uniform(-.2,.19)))
        blade(mesh,p-UP*r*.165,d,dz,sz*rand.uniform(.099,.229),sz*rand.uniform(.12,.31),
              col*rand.uniform(.62,1.19),rand.uniform(-.94,.94))

def trail(mesh,x,y,z,long,seed):
    # A broken run of tiny paired leaves spills over the lip of a shelf.
    rng=Random(seed);rr=rng.uniform
    origin=V((x,y,z))
    pts=[origin+V((.41*sin(q*.7+seed),-q*long/9,.18*sin(.68*q))) for q in range(10)]
    c=V((.117,.18,.023))*rr(.6,1.08)
    mesh.tube(pts,[.11*(1-.08*q) for q in range(10)],[c]*10,3)
    for i in range(1,10):
        side=-1 if i%2 else 1
        blade(mesh,pts[i],V((side*rr(.45,.86),-.92,rr(.31,.88))),V((1,0,.34)),
              rr(.16,.38),.21,c*rr(.7,1.43),rr(-.5,.5))

def chip(mesh,p,r,rand):
    a=rand.uniform(-.81,.70)
    up=V((rand.uniform(-.34,.34),1,rand.uniform(-.30,.3))).normalized()
    d=V((cos(a),0,sin(a)));s=up.cross(d).normalized();d=s.cross(up)
    col=V((.047,.070,.088)).lerp(V((.17,.172,.149)),rand.random()**2)
    if rand.random()<.17:col=V((.22,.133,.065))*rand.uniform(.55,1.28)
    n=rand.randint(5,8);aspect=rand.uniform(.39,.88)
    high=rand.uniform(.33,.81)*r
    rays=[]
    for j in range(n):
        theta=tau*(j+rand.uniform(-.25,.25))/n
        rays.append((cos(theta)*d+aspect*sin(theta)*s)*r*rand.uniform(.7,1.12))
    prev=None
    for t,w in [(-.55,.74),(.17,1),(.73,.76),(1,.55)]:
        ring=[mesh.point(p+u*(w*rand.uniform(.92,1.04))+up*(t*high)+d*(.10*r*t),
                        col*(.9+.17*t)*rand.uniform(.88,1.07)) for u in rays]
        if not prev:mesh.f.append(tuple(ring[::-1]))
        mesh.join(prev,ring,True);prev=ring
    mesh.f.append(tuple(ring))

def detail(collection,slab):
    stone=Surface([slab])
    a=Brush();b=Brush();d=Brush();f=Brush()
    banks=[(-36,35,0,15.0,15),(-46,33,0,6.8,8),(-26,30,0,5.3,8),
        (73,29,0,12.9,14),(42,27,0,5.6,9),(31,29,0,4.9,8),
        (-36,-3,77,10.6,10),(33,-6,83,11.2,11),(60,3,78,9.2,10),
        (52,7,80,5.4,7),(-18,3,81,4.5,7),(-8,10,51,2.9,6),(42,7,54,3.9,7),(-27,7,80,6.5,9),(72,8,77,6.6,9),(-41,17,76,5.4,7),(34,36,0,4.66,9),(-28,33,0,7.55,9),(-43,30,0,8.9,9),(58,29,0,5.9,9),(23,-3,82,4.8,9),(69,16,78,6.0,9),(-23,4,81,5.8,8)]
    for i,(x,z,h,size,count) in enumerate(banks):
        fern(a,stone.plant(x,z,h,4.0),size,count,120+i*41)
    rng=Random(4521);rr=rng.uniform
    for x,z,h,span,depth,n,scale in [
      (-36,34,0,14,4,43,3.7),(-15,36,0,8,3,18,2.2),(71,32,0,9,4,29,3.6),
      (42,33,0,7,4,18,3.0),(4,29,0,12,4,26,2.8),(23,30,0,11,4,27,2.35),
      (-25,2,80,18,6,37,2.94),(30,-5,82,13,4,36,3.0),(59,7,79,15,7,40,2.95),
      (-40,18,73,10,5,15,2.1),(-2,12,50,12,7,25,1.55),(38,13,54,16,5,29,1.71),
      (12,17,21,15,3,15,1.36),(13,3,83,7,5,14,2.2)]:
        for j in range(n):
            g=stone.hit(x+rr(-span,span),z+rr(-depth,depth),h+6,h-6,.57)
            if g is not None:rosette(b,g,scale*rr(.35,1.14),rng)
    for x,z,h in [(-13,30,0),(60,35,0),(-3,27,0),(60,6,77),(-29,3,78),(43,7,80)]:
        for _ in range(13):
            g=stone.hit(x+rr(-8,8),z+rr(-1.7,2.6),h+5,h-5,.57)
            if g is not None:rosette(b,g,rr(.94,2.73),rng)
    for x,z,high,sz in [(-48,39,0,3.9),(-44,40,0,2.6),(-27,41,0,2.1),
      (9,41,0,1.9),(81,32,0,2.92),(34,36,0,2.39),(6,13,52,1.82),(40,-6,82,2.15)]:
        g=stone.plant(x,z,high)
        if g is not None:chip(d,g,sz,rng)
    for x,z,h,span,depth,n in [(-32,37,0,20,8,92),(21,35,0,18,9,145),(71,35,0,19,7,93),
         (2,10,52,32,9,68),(37,4,82,34,13,146),(-26,5,80,19,7,67)]:
        for j in range(n):
            g=stone.hit(x+rr(-span,span),z+rr(-depth,depth),h+5,h-5,.68)
            if g is not None:chip(d,g,.12+1.31*rng.random()**4,rng)
    for x,z,level in [(-39,37,0),(-31,37,0),(0,35,0),(9,33,0),(64,39,0),(40,2,82),
                          (65,12,78),(69,31,0),(-25,3,80),(-39,12,76)]:
        for j in range(25):
            p=stone.hit(x+rr(-7.4,7.4),z+rr(-3.7,3.4),level+6,level-5,.53)
            if p is not None:rosette(b,p,rr(.71,2.15),rng)
    for i,(x,y,z,h) in enumerate([(-12,50.7,17.7,3.9),(-10.8,50.8,17.5,6.4),(34,53.5,17.7,4.9),
            (35.1,53.6,17.6,7.5),(36.5,53.8,17.9,3.7),(46,83,9.4,5.3),(47,82,9.4,7.6)]):
        trail(f,x,y,z,h,220+i)
    return [o for o in (a.finish('D1_Ferns',collection,leaf=True),b.finish('D2_Understory',collection,leaf=True),
            d.finish('D3_Scree',collection,stone=True),f.finish('D4_Creepers',collection,leaf=True)) if o]

