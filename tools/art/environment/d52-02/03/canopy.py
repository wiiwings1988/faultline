"""Procedural jungle upper trunk and offset crown for D52-02.

Coordinates in this file follow 06b (Y up; +Z towards the main view).
The lower 02 object remains unchanged. Leaves are cambered individually,
not billboard impostors or alpha cards. No filesystem inputs are required.
"""
from math import pi, sin, cos, sqrt
from random import Random
from mathutils import Vector
import bpy
import numpy as np

UP = Vector((0., 1., 0.))
TAU = pi * 2


def unit(v):
    return v.normalized()


def rgb(r, g, b):
    return tuple((t/255.)**2.2 for t in (r,g,b))


def _material(name, rough, vertex=False):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Roughness"].default_value = rough
    bs.inputs["Specular IOR Level"].default_value = .29
    if vertex:
        # One colour attribute per point, also written to glTF COLOR_0.
        v = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        v.layer_name = "Color"
        v.location = -620,210
        mat.node_tree.links.new(v.outputs['Color'], bs.inputs['Base Color'])
        mat.diffuse_color = (*rgb(71,101,38),1.)
    else:
        mat.diffuse_color = (*rgb(148,122,88),1.)
    return mat


def _bark(cuff):
    """Circular grain follows the branch loft's longitudinal UV parameter."""
    mat = _material("D52 crown / upper bark", .62)
    shader = mat.node_tree.nodes.get("Principled BSDF")
    size = 1024
    u = np.arange(size, dtype='f')[None,:] * (TAU/size)
    v = np.arange(size, dtype='f')[:,None] * (TAU/size)
    rng = np.random.default_rng(762)
    def noise(nx,ny,warp=0):
        site = rng.uniform(-1.,1.,(ny,nx)).astype('f')
        x,y = (u+warp)*(nx/TAU), v*(ny/TAU)
        a,b = np.floor(x).astype('i'), np.floor(y).astype('i')
        dx,dy=x-a,y-b
        dx*=dx*(3-2*dx);dy*=dy*(3-2*dy)
        return (((1-dx)*site[b%ny,a%nx]+dx*site[b%ny,(a+1)%nx])*(1-dy)+
                ((1-dx)*site[(b+1)%ny,a%nx]+dx*site[(b+1)%ny,(a+1)%nx])*dy)
    def ramp(a):return np.clip(a,0.,1.)
    spiral = .095*np.sin(2*v+3*u)+.072*noise(9,5)+.018*noise(29,15)
    band,grain,thread = noise(12,4,spiral),noise(43,11,spiral),noise(169,26,spiral)
    dabs,small = noise(59,104),noise(329,466)
    seam = ramp((.217-np.abs(band+.22*grain+.044*thread))*6.1)*ramp(.72+grain)
    cross = ramp((.145-abs(noise(16,27,spiral)+.094*dabs))*8)*ramp(.15+grain+dabs)
    moss = ramp((noise(9,13)+.46*dabs+.31*small+.21*grain-.74)*5.4)
    value = band*21+grain*22+thread*14+dabs*10+small*14-54*seam-43*cross
    colour = np.stack([147+value,118+value,86+value*.86],axis=-1)
    colour += (np.array((67.,76.,32.))+value[:,:,None]*.7-colour)*moss[:,:,None]
    height = band*.078+grain*.061+thread*.016+dabs*.012+small*.008-seam*.143-cross*.082+moss*.083
    normal = np.stack([(np.roll(height,1,axis=1)-np.roll(height,-1,axis=1))*6,
                       (np.roll(height,1,axis=0)-np.roll(height,-1,axis=0))*5,
                       np.ones_like(height)],axis=-1)
    normal /= np.sqrt((normal*normal).sum(axis=-1,keepdims=True))
    colour/=255.
    if cuff is not None:
        # 1024 rows across ~140 drawing units. Pull the original pigments up
        # from the collar and let them break apart with the new grain.
        base_y=96.5+(v/TAU-.01)*140.
        f=ramp((base_y-98.6)/4.8)
        # Fold the last centimetres of the sampled grain back over the joint;
        # do not extrude a single horizontal texel row into a straight collar.
        continued_y=np.where(base_y<98.96,base_y,97.53+1.43*np.cos((base_y-98.96)*.76))
        yc=np.clip((continued_y-96.1)*2,0,6.999)
        xi=(np.arange(size)[None,:]*256/size+f*(spiral*14.+1.6*np.sin(v*32+u*6)))%256
        i=xi.astype('i');k=yc.astype('i')
        def row(index):
            return ((1-(xi-i))[:,:,None]*cuff[index,i,1:]
                     +(xi-i)[:,:,None]*cuff[index,(i+1)%256,1:])
        continued=(1-(yc-k))[:,:,None]*row(k)+(yc-k)[:,:,None]*row(k+1)
        amt=ramp((base_y-98.9)/9.5+.18*band+.10*grain)
        # Do not smear a high-frequency column through the entire trunk.
        blur=(np.roll(continued,6,axis=1)+np.roll(continued,-6,axis=1)+continued)/3.
        continued+=(blur-continued)*amt[:,:,None]*.65
        continued+=f[:,:,None]*(.054*grain+.042*thread+.056*dabs+.041*small-.22*seam-.22*cross)[:,:,None]
        colour=continued+(colour-continued)*amt[:,:,None]
    for name, data in [('bark',colour),('relief',normal*.5+.5)]:
        surface = bpy.data.images.new("D52crown-"+name,width=size,height=size,alpha=False)
        surface.colorspace_settings.name = 'Non-Color' if name=='relief' else 'sRGB'
        rgba=np.ones((size,size,4),'f');rgba[:,:,:3]=np.clip(data,0.,1.)
        surface.pixels.foreach_set(rgba.ravel()); surface.update()
        surface.pack()
        tex=mat.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image=surface;tex.location=(-830,330 if name=='bark' else -60)
        if name=='bark':
            mat.node_tree.links.new(tex.outputs[0],shader.inputs['Base Color'])
        else:
            tangent=mat.node_tree.nodes.new("ShaderNodeNormalMap")
            tangent.inputs['Strength'].default_value=.61
            tangent.location=-448,-64
            mat.node_tree.links.new(tex.outputs[0],tangent.inputs['Color'])
            mat.node_tree.links.new(tangent.outputs['Normal'],shader.inputs['Normal'])
    return mat


class _Part:
    def __init__(self):
        self.v=[];self.f=[];self.col=[];self.uv=[]

    def finish(self,collection,name,material):
        me=bpy.data.meshes.new(name)
        me.from_pydata([(p[0],-p[2],p[1]) for p in self.v],[],self.f)
        if self.uv:
            uv=me.uv_layers.new(name='UVMap')
            uv.data.foreach_set('uv',np.asarray(self.uv,'f').ravel())
        if self.col:
            ca=me.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
            ca.data.foreach_set('color',np.asarray(self.col,'f').ravel())
            me.color_attributes.active_color=ca
        else:
            me.polygons.foreach_set('use_smooth',np.ones(len(self.f),bool))
        me.materials.append(material);me.update()
        ob=bpy.data.objects.new(name,me)
        collection.objects.link(ob)
        ob['asset']='D52-02'
        return ob


def _rim():
    """Sample the collar from the finished buttress in memory.

    Sweep horizontally into the bark below the cut. Radius and base colour
    use the same hit, independent of which UV island it belongs to.
    """
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform
    ob=bpy.data.objects.get('B_Buttress')
    if ob is None:return None
    me=ob.data
    surface=next((n.image for n in me.materials[0].node_tree.nodes
                  if n.type=='TEX_IMAGE' and n.image and 'wood-base' in n.image.name),None)
    if surface is None:return None
    me.calc_loop_triangles()
    tri=[t for t in me.loop_triangles if all(me.vertices[i].co.z>89 for i in t.vertices)]
    tree=BVHTree.FromPolygons([v.co for v in me.vertices],[t.vertices[:] for t in tri],
                               all_triangles=True)
    pixels=np.empty(len(surface.pixels),'f')
    surface.pixels.foreach_get(pixels)
    W,H=surface.size
    pixels=pixels.reshape(H,W,4)
    uv=me.uv_layers.active.data
    profile=np.zeros((8,256,4),'f')
    for j in range(256):
        a=j*TAU/256
        ray=Vector((cos(a),sin(a),0))
        for k in range(8):
            hit,_,i,_=tree.ray_cast(21*ray+Vector((0.,0.,96.1+.5*k)),-ray,18.)
            if hit is None:continue
            t=tri[i]
            point=barycentric_transform(hit,*(me.vertices[m].co for m in t.vertices),
                        *(uv[m].uv.to_3d() for m in t.loops))
            u,v=int(point.x*W)%W,int(point.y*H)%H
            profile[k,j,0]=hit.dot(ray)
            profile[k,j,1:]=pixels[v,u,:3]
    if np.any(profile[:,:,0]<6.):return None
    return profile


def _collar(profile,t,y):
    """t is the angle around Blender Z at the trunk's lower end."""
    f=(t*256/TAU)%256
    j=int(f)%256
    h=max(0.,min(6.9999,2*(y-96.1)))
    k=int(h)
    r=(1-(f-j))*profile[k:k+2,j,0]+(f-j)*profile[k:k+2,(j+1)%256,0]
    return (1-h+k)*r[0]+(h-k)*r[1]


def _smooth(knots, count):
    points=[Vector(t) for t in knots]
    p=[2*points[0]-points[1],*points,2*points[-1]-points[-2]]
    L=[]
    for i in range(1,len(p)-2):
        a,b,c,d=p[i-1:i+3]
        for j in range(count):
            t=j/count
            L.append(b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a))))
    return L+[points[-1]]


def _limb(m,knots,sides,steps,seed,cuff=None):
    # Tuck the inner cut inside the parent limb. A daylight-facing flat
    # disk is otherwise visible at the insertion of a canted branch.
    if cuff is None and len(knots)>3:
        p=knots[0]
        knots=[(*p[:3],p[3]*.37),*knots[1:]]
    points=_smooth(knots,steps)
    origin=len(m.v)
    axis=Vector((1.,0.,0.))
    distance=0.
    length=sum((b.xyz-a.xyz).length for a,b in zip(points,points[1:]))
    for i,p in enumerate(points):
        here=p.xyz;n=unit(points[min(len(points)-1,i+1)].xyz-points[max(i-1,0)].xyz)
        if i==0 and abs(n.dot(axis))>.93:axis=Vector((0.,0.,1.))
        if i: distance+=(here-points[i-1].xyz).length
        if cuff is not None and here.y<108.:
            a=max(0.,min(1.,(here.y-101.5)/6.5))
            n=unit(UP*(1-a)+n*a)
        axis=unit(axis-n*axis.dot(n));side=n.cross(axis)
        arc=(distance/140.+.01 if cuff is not None
             else .26+.052*sin(seed)+distance/length*min(.66,max(.18,length/65.)))
        offset=len(m.v)
        for j in range(sides):
            phase=TAU*j/sides
            theta=phase+seed*3.71+.48*sin(.18*distance+seed)+distance*.028
            r=max(.042,p.w)*(1+.071*cos(5*theta)+.044*cos(9*theta-.1*distance)+.046*sin(2*theta+.7*seed))
            if cuff is not None and here.y<114.:
                a=max(0.,min((114.-here.y)/12.5,1.))
                a=a*a*(3.-2.*a)
                # Fit the lower ring nearly flush, then taper the original
                # lobes through the first bend instead of a circular splice.
                r0=_collar(cuff,phase,here.y)
                offset_r=max(-.28,min(.19,(here.y-97.77)*.22))
                r=(1.-a)*r+a*(r0+offset_r)
            m.v.append(here+(axis*cos(phase)+side*sin(phase))*r)
            if i:
                a=offset-sides+j;b=offset-sides+(j+1)%sides
                m.f.append((a,b,b+sides,a+sides))
                s=j/sides;t=(j+1)/sides
                m.uv.extend(((s,last),(t,last),(t,arc),(s,arc)))
        last=arc
    for cap,flip in [(origin,True),(offset,False)]:
        for j in range(1,sides-1):
            ids=(0,j+1,j) if flip else (0,j,j+1)
            m.f.append(tuple(cap+k for k in ids))
            m.uv.extend((.5+.43*cos(TAU*k/sides),.5+.43*sin(TAU*k/sides)) for k in ids)


def _leaf(m,base,facing,dist,width,bend,roll,tint):
    """Twelve triangles form a bent lanceolate leaf with a folded midrib."""
    d=Vector((cos(facing),0,sin(facing)))
    right=d.cross(UP)
    main=UP*cos(roll)+right*sin(roll)
    across=right*cos(roll)-UP*sin(roll)
    idx=len(m.v)
    def add(loc,k):
        m.v.append(loc)
        m.col.append((tint[0]*k,tint[1]*k,tint[2]*k*.96,1.))
    add(base,.44)
    for j,(f,g) in enumerate(((.24,.81),(.54,1.),(.81,.58))):
        center=base+d*(dist*f)+UP*(dist*(f*bend+.76*f*(1-f)))+across*(width*f*.14)
        add(center-(across+main*.31)*width*g,.91+.042*j)
        add(center,1.28+.04*j)
        add(center+(across-main*.39)*width*g,.79+.047*j)
    add(base+d*dist+UP*(dist*bend)+across*(width*.11),1.15)
    # Winding towards the lit side. Each half of the leaf catches light
    # at a different angle, even at the strategic zoom.
    for face in [(0,1,2),(0,2,3),(1,4,5,2),(2,5,6,3),(4,7,8,5),(5,8,9,6),(7,10,8),(8,10,9)]:
        m.f.append(tuple(idx+t for t in face))


def _spray(m,twigs,root,theta,span,height,shade,rng):
    """Alternate leaflets around a curved rachis rather than a flat card."""
    side=Vector((-sin(theta),0,cos(theta)))
    direct=Vector((cos(theta),0,sin(theta)))
    sweep=rng.uniform(-.21,.21)*span
    def at(t): return root+direct*(span*t)+UP*(height*t+.54*span*t*(1.-t))+side*(sweep*t*t)
    _limb(twigs,[(*at(t),.124-.091*t) for t in (0.,.49,1.)],3,1,theta)
    n=rng.randint(6,9)
    size=rng.uniform(4.6,7.0)
    spin=rng.uniform(-.27,.27)
    for j in range(n+1):
        t=.095+.905*j/n
        s=1 if j%2 else -1
        if j==n: s=0
        facing=theta+s*rng.uniform(.84,1.37)*(1.22-.49*t)+t*2*sweep/span
        scale=size*rng.uniform(.81,1.13)*(.79+.19*sin(t*pi))
        roll=s*rng.uniform(-.11,.48)+spin
        bend=rng.uniform(-.51,-.17)+height/span*.28
        if s==0: bend-=.07
        tint=tuple(k*rng.uniform(.92,1.07)*(.86+.26*t) for k in shade)
        _leaf(m,at(t),facing,scale,scale*rng.uniform(.166,.27),bend,roll,tint)


def _clump(leaves,twigs,point,rad,seed,rng):
    root=Vector(point)
    hue=rng.uniform(0.,1.)
    shade=rgb(58+33*hue,84+25*hue,28+9*hue)
    exposure=max(.54,min(1.26,((root.y-145)/22.)*.47+.67))*rng.uniform(.93,1.09)
    phi=seed*2.31
    count=round(rad*.41)
    for n in range(count):
        a=phi+n*2.39996+rng.uniform(-.29,.29)
        d=Vector((cos(a),0,sin(a)))
        l=rad*(.26+.50*(n/count)**.5)
        rise=rng.uniform(1.1,5.35)-4.2*n/count
        p=root+d*l+UP*rise
        elbow=root+d*(l*.57)+UP*(rise*.51+1.3)
        _limb(twigs,[(*root,.316),(*elbow,.225),(*p,.119)],4,1,seed+n)
        for j in range(3):
            point=p if j==1 else elbow
            heading=a+(j-1)*rng.uniform(.81,1.41)
            shape=rng.uniform(5.,8.4)
            light=exposure*rng.uniform(.82,1.27)
            _spray(leaves,twigs,point,heading,shape,rng.uniform(-1.,3.7),
                   [v*light for v in shade],rng)


def create(collection):
    """Return the crown's two independent objects with no scene changes."""
    rng=Random(520213)
    stem,leaves=_Part(),_Part()
    # A single asymmetric leader forks low. The outer limbs reach the
    # distant clumps first so the smaller inside sprays don't fill every gap.
    cuff=_rim()
    leader=[(0,96.5,0,7.7),(0,98.65,0,7.96),(0,100.2,0,7.96),(-.12,102.43,-.1,8.07),(-.74,106.3,-.68,7.78),
            (-4.31,112.76,-1.69,7.26),(-9.56,120.44,-5.18,6.61),
            (-11.13,128.52,-7.56,6.32),(-9.89,134.66,-8.4,5.46),
            (-5.26,141.88,-11.43,4.32),(-6.78,149.66,-14.2,3.88),
            (-14.34,156.4,-16.76,3.39),(-20.7,165.67,-17.61,2.54),
            (-28.14,170.85,-20.53,1.71),(-36.36,174.42,-18.73,.97),
            (-39.56,175.15,-17.86,.41)]
    _limb(stem,leader,54,4,.1,cuff)
    branches=[
      [(-9,124,-7,5.23),(-18,135,-6,4.7),(-29,141,-3,3.78),(-37,143,0,3.25),(-49,144,1,2.71),(-59,148,-2,1.69),(-68,153,-3,.62)],
      [(-26,140,-4,3.26),(-32,148,-7,2.63),(-34,154,-10,1.85),(-43,161,-7,.92),(-49,165,-6,.48)],
      [(-48,144,1,2.31),(-53,150,5,1.62),(-57,153,12,1.06),(-58,157,15,.37)],
      [(-56,146,-1,1.35),(-61,144,1,.76),(-68,147,6,.44)],
      [(-18,135,-6,2.9),(-19,141,4,2.32),(-26,148,11,1.7),(-27,155,17,1.12),(-32,160,22,.46)],
      [(-26,148,11,1.48),(-32,151,12,.92),(-41,151,12,.56),(-44,153,16,.23)],
      [(-32,148,-7,2.21),(-42,149,-18,1.63),(-47,154,-28,1.06),(-58,159,-36,.51)],
      [(-46,153,-26,.9),(-47,161,-30,.67),(-45,167,-37,.26)],
      [(-9,133,-8,4.74),(.5,141,-6,4.01),(11,144,-3,3.63),(18,146,-1,3.03),(24,152,0,2.38),(31,153,3,1.64),(37,159,6,.61)],
      [(17,146,-1,2.18),(21,152,-8,1.94),(22,161,-13,1.19),(30,166,-18,.37)],
      [(20,150,-6,1.68),(27,150,-16,.93),(36,155,-23,.37)],
      [(10,143,-3,2.64),(16,147,7,1.89),(14,151,12,.96),(19,153,17,.41)],
      [(15,145,5,1.3),(9,153,7,.83),(4,156,12,.54)],
      [(-6.78,149.66,-14.2,3.3),(1,153,-18,2.69),(12,155,-24,2.1),(17,163,-30,1.41),(17,169,-34,.64)],
      [(9,155,-23,1.72),(11,161,-19,1.02),(6,170,-16,.54)],
      [(-6.05,145.6,-13,2.49),(-9,149,-21,1.96),(-10,154,-32,1.31),(-4,158,-42,.53)],
      [(-14.34,156.4,-16.76,2.17),(-15,163,-25,1.88),(-18,167,-39,1.14),(-27,174,-42,.42)],
      [(-27,169.95,-19.3,1.62),(-31,164,-17,.9),(-37,161,-22,.42)],
      [(-14,157,-17,2.42),(-21,162,-8,1.88),(-20,169,1,1.34),(-13,173,5,.54)],
      [(-20,168,0,1.19),(-9,168,5,.79),(6,169,7,.31)],
      [(-27,170,-20,1.24),(-26,174,-12,.88),(-21,179,-6,.47)],
      [(-25,148,12,1.21),(-16,150,15,.97),(-10,156,21,.31)]]
    _clump(leaves,stem,leader[-1][:3],18.,0,rng)
    for i,branch in enumerate(branches):
        _limb(stem,branch,10 if branch[0][3]>2 else 7,3,i+.44)
        _clump(leaves,stem,branch[-1][:3],rng.uniform(12.2,18.2),i+1,rng)
    # A hanging spray partially shades the upright central fork.
    knee=Vector((-20.,164.,-5.))
    _limb(stem,[(*knee,.98),(-18.,166.,1.,.68),(-15.,167.,4.,.34)],6,3,1.17)
    for i,a in enumerate((.42,1.24,1.91,2.92,3.34)):
        _spray(leaves,stem,Vector((-15.,167.,4.)),a,rng.uniform(6.,8.),.31-i*.27,
               rgb(78,91,31),rng)
    trunk=stem.finish(collection,'D52_UpperBoughs',_bark(cuff))
    foliage=leaves.finish(collection,'D52_Crown',_material('D52 crown / leaf',.58,True))
    return [trunk,foliage]

